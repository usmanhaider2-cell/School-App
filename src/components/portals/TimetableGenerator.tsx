import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Plus, WandSparkles } from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { getPakistanDate } from '../../utils/localization.ts';
import { currentCourses, planningFor } from '../../utils/planning.ts';
import {
  weekdays,
  weeklyLoad,
  type Week,
  type Programme,
  type Planning,
  type Unavailable,
} from '../../utils/timetable.ts';
import type { GenerationInput, GenerationResult } from '../../utils/generateWeek.ts';

type Props = {
  plan: Programme;
  week: Week;
  dirty: React.MutableRefObject<boolean>;
  save: (next: Week, generated: boolean) => Promise<boolean>;
};
type Preview = Extract<GenerationResult, { week: Week }>;
type Teacher = { id: string; fullName: string };

export function TimetableGenerator({ plan, week, dirty, save }: Props) {
  const { state, isMutating } = useERP();
  const courses = useMemo(
    () =>
      currentCourses(state).sort(
        (a, b) =>
          a.group.localeCompare(b.group, 'en', { numeric: true }) || a.subject.localeCompare(b.subject)
      ),
    [state]
  );
  const teachers = useMemo(
    () => state.users.filter((t) => t.role === 'Teacher' && t.status === 'Active'),
    [state]
  );
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const l of week.lessons) result.set(l.assignmentId, (result.get(l.assignmentId) ?? 0) + 1);
    return result;
  }, [week]);
  const [entries, setEntries] = useState(() =>
    courses.map((c) => {
      const saved = week.planning?.targets.find((t) => t.assignmentId === c.assignmentId);
      return {
        assignmentId: c.assignmentId,
        teacherId: c.teacherId,
        count: saved ? String(saved.count) : '',
        room: saved?.room ?? week.lessons.find((l) => l.assignmentId === c.assignmentId)?.room ?? c.room,
      };
    })
  );
  const [blocks, setBlocks] = useState(planningFor(week).blocks);
  const [search, setSearch] = useState('');
  const [problem, setProblem] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [running, setRunning] = useState(false);
  const task = useRef<Worker | null>(null);
  const panel = useRef<HTMLElement>(null);
  const coursesChanged = week.planning?.targets.some(
    (t) => !courses.some((c) => c.assignmentId === t.assignmentId && c.teacherId === t.teacherId)
  );
  const selected = entries.filter((e) => Number(e.count) > 0);
  const total = selected.reduce((a, b) => a + Number(b.count), 0);
  const capacity = week.days.reduce(
    (sum, day) => sum + day.periods.filter((p) => p.kind === 'Lesson').length,
    0
  );
  const today = getPakistanDate();
  const covers = plan.covers.filter((c) => c.date >= today);
  useEffect(() => () => task.current?.terminate(), []);
  function changed() {
    dirty.current = true;
    setProblem('');
  }
  function update(i: number, patch: Partial<{ room: string; count: string }>) {
    changed();
    setEntries((prev) => prev.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  }
  function cancel() {
    task.current?.terminate();
    task.current = null;
    setRunning(false);
  }
  function run(generate: boolean) {
    setProblem('');
    const bad = entries.findIndex(
      (r) =>
        !Number.isInteger(Number(r.count)) ||
        Number(r.count) < 0 ||
        Number(r.count) > capacity ||
        (Number(r.count) > 0 && !r.room.trim())
    );
    if (bad >= 0) {
      setProblem(
        courses[bad].group +
          ' · ' +
          courses[bad].subject +
          ' needs a whole number from 0 to ' +
          capacity +
          ' and a room for any requested periods.'
      );
      return;
    }
    const rules: Planning = {
      blocks,
      targets: selected.map((e) => ({ ...e, room: e.room.trim(), count: Number(e.count) })),
    };
    if (!generate) {
      void save({ ...week, planning: rules }, false);
      return;
    }
    cancel();
    const fail = () => {
      cancel();
      setProblem('The generator could not start. Reload the portal and try again.');
    };
    try {
      const worker = new Worker(new URL('../../utils/timetable.worker.ts', import.meta.url), {
        type: 'module',
      });
      task.current = worker;
      worker.onerror = fail;
      worker.onmessage = ({ data }: MessageEvent<GenerationResult>) => {
        cancel();
        if ('error' in data) setProblem(data.error);
        else {
          changed();
          setPreview(data);
        }
        panel.current?.scrollIntoView({ block: 'start' });
      };
      setRunning(true);
      worker.postMessage({
        week,
        rules,
        courses,
        covers,
        publishedDays: plan.published?.days ?? [],
      } satisfies GenerationInput);
    } catch {
      fail();
    }
  }
  const emptySections = state.sections.filter(
    (s) =>
      state.classes.some(
        (c) => c.id === s.classId && c.status === 'Active' && c.academicYearId === plan.yearId
      ) && !courses.some((c) => c.sectionId === s.id)
  );
  const filtered = courses
    .map((c, i) => ({ c, i }))
    .filter(({ c }) =>
      (c.group + ' ' + c.subject + ' ' + c.teacher).toLowerCase().includes(search.toLowerCase().trim())
    );
  return (
    <section ref={panel} className="tt-gen ui-panel p-4 sm:p-5 space-y-4">
      {preview ? (
        <Review
          result={preview}
          teachers={teachers}
          back={() => setPreview(undefined)}
          apply={() => save(preview.week, true)}
          disabled={isMutating}
        />
      ) : (
        <>
          <div className="tt-row">
            <div className="mr-auto">
              <h2>Weekly timetable generator</h2>
              <small>
                {week.season} · {capacity} teaching periods per section ·{' '}
                {week.lessons.filter((l) => l.locked).length} locked
              </small>
            </div>
            <button disabled={running || isMutating} onClick={() => run(false)}>
              Save rules
            </button>
            {running ? (
              <button onClick={cancel}>Cancel generation</button>
            ) : (
              <button
                className="tt-primary"
                disabled={isMutating || !courses.length}
                onClick={() => run(true)}
              >
                <WandSparkles size={16} /> Generate preview
              </button>
            )}
          </div>
          {problem && (
            <p role="alert" className="tt-error">
              {problem}
            </p>
          )}
          {running && <p role="status">Checking available periods…</p>}
          {coursesChanged && (
            <p className="tt-note">
              Some assignments changed. Check the current teachers below. Saving replaces outdated targets.
            </p>
          )}
          {!courses.length ? (
            <p className="tt-note">
              Assign an active subject teacher to a section in Classes &amp; Subjects first.
            </p>
          ) : (
            <p>
              Enter weekly totals including locked periods. Blank or zero keeps that subject’s existing
              lessons in place. Generation can move or replace unlocked lessons for the selected subjects.
            </p>
          )}
          {covers.length > 0 && (
            <p>Upcoming substitutions reserve their original lessons and substitute teachers.</p>
          )}
          <fieldset disabled={running || isMutating} className="space-y-4 min-w-0">
            <div className="tt-row">
              <label className="mr-auto">
                Find a section, subject or teacher
                <input
                  type="search"
                  value={search}
                  placeholder="Search assignments"
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              {week.lessons.length > 0 && (
                <button
                  onClick={() => {
                    if (!window.confirm('Replace all weekly targets with the current draft counts?')) return;
                    changed();
                    setEntries(
                      entries.map((r) => ({ ...r, count: String(counts.get(r.assignmentId) ?? '') }))
                    );
                  }}
                >
                  Use draft counts
                </button>
              )}
              <button
                disabled={!selected.length}
                onClick={() => {
                  if (!window.confirm('Clear all weekly targets? Lessons in the draft will stay in place.'))
                    return;
                  changed();
                  setEntries(entries.map((r) => ({ ...r, count: '' })));
                }}
              >
                Clear targets
              </button>
            </div>
            <div className="tt-targets">
              <div className="tt-target tt-heading">
                <span>Class &amp; subject</span>
                <span>Assigned teacher</span>
                <span>Room</span>
                <span>Per week</span>
              </div>
              {filtered.map(({ c, i }) => (
                <div className="tt-target" key={c.assignmentId}>
                  <div>
                    <strong>{c.group}</strong>
                    <small>
                      {c.subject} · {counts.get(c.assignmentId) ?? 0} in draft
                    </small>
                  </div>
                  <span>{c.teacher}</span>
                  <label>
                    <span>Room</span>
                    <input
                      aria-label={c.group + ' ' + c.subject + ' room'}
                      value={entries[i].room}
                      maxLength={60}
                      onChange={(e) => update(i, { room: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Per week</span>
                    <input
                      type="number"
                      min="0"
                      max={capacity}
                      placeholder="0"
                      aria-label={c.group + ' ' + c.subject + ' per week'}
                      value={entries[i].count}
                      onChange={(e) => update(i, { count: e.target.value })}
                    />
                  </label>
                </div>
              ))}
              {!filtered.length && !!courses.length && <p className="p-3">No matching assignments.</p>}
            </div>
            <p role="status">
              <strong>{total} requested periods</strong> across {selected.length} assignments, including any
              hidden by search.
            </p>
            {!!emptySections.length && (
              <small>
                {emptySections.length} sections have no active subject assignments. They cannot be scheduled
                automatically.
              </small>
            )}
            <Availability
              week={week}
              blocks={blocks}
              teachers={teachers}
              update={(b) => {
                changed();
                setBlocks(b);
              }}
            />
          </fieldset>
          <small>
            Save rules to keep settings without generating. Save the preview as a draft to review or edit
            lessons before publishing.
          </small>
        </>
      )}
    </section>
  );
}

function Availability({
  week,
  teachers,
  blocks,
  update,
}: {
  week: Week;
  teachers: Teacher[];
  blocks: Unavailable[];
  update: (b: Unavailable[]) => void;
}) {
  const [teacherId, choose] = useState(teachers[0]?.id ?? '');
  const [day, pick] = useState(week.days[0].day);
  const [start, from] = useState(week.days[0].open);
  const [end, to] = useState(week.days[0].close);
  const [error, setError] = useState('');
  function fullDay(d: number) {
    const hours = week.days.find((row) => row.day === d)!;
    from(hours.open);
    to(hours.close);
    setError('');
  }
  function add() {
    if (!start || !end || start >= end) return setError('Choose an end time after the start time.');
    if (blocks.some((b) => b.teacherId === teacherId && b.day === day && b.start < end && start < b.end))
      return setError('This time overlaps a saved restriction. Remove the old range first.');
    setError('');
    update([...blocks, { teacherId, day, start, end }]);
  }
  return (
    <div className="tt-blocks space-y-3">
      <h2>Teacher availability</h2>
      <p>
        Teachers are available by default. Add a recurring time when a teacher cannot teach. Times use
        Pakistan time.
      </p>
      <div className="tt-row">
        <label>
          Teacher
          <select
            value={teacherId}
            onChange={(e) => {
              choose(e.target.value);
              setError('');
            }}
          >
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </select>
        </label>
        <label>
          Day
          <select
            value={day}
            onChange={(e) => {
              pick(Number(e.target.value));
              fullDay(Number(e.target.value));
            }}
          >
            {week.days.map((d) => (
              <option key={d.day} value={d.day}>
                {weekdays[d.day]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Unavailable from
          <input type="time" value={start} onChange={(e) => from(e.target.value)} />
        </label>
        <label>
          Until
          <input type="time" value={end} onChange={(e) => to(e.target.value)} />
        </label>
        <button onClick={() => fullDay(day)}>School hours</button>
        <button onClick={add} disabled={!teacherId}>
          <Plus size={15} /> Add restriction
        </button>
      </div>
      {error && (
        <p role="alert" className="tt-error">
          {error}
        </p>
      )}
      {blocks.map((b, i) => (
        <div key={i} className="tt-row">
          <span className="mr-auto">
            {teachers.find((t) => t.id === b.teacherId)?.fullName ?? 'Previous teacher'} · {weekdays[b.day]} ·{' '}
            {b.start}–{b.end}
          </span>
          <button
            onClick={() => {
              setError('');
              update(blocks.filter((_, j) => i !== j));
            }}
          >
            Remove restriction
          </button>
        </div>
      ))}
    </div>
  );
}

function Review({
  result,
  teachers,
  back,
  apply,
  disabled,
}: {
  result: Preview;
  teachers: Teacher[];
  back: () => void;
  apply: () => void;
  disabled: boolean;
}) {
  const { week, fixed } = result;
  const [key, setKey] = useState('');
  const groups = new Map(week.lessons.map((l) => [l.sectionId, l.group]));
  const lessons = week.lessons.filter((l) => !key || l.sectionId === key);
  const loads = teachers.filter((t) => week.lessons.some((l) => l.teacherId === t.id));
  return (
    <>
      <div className="tt-row">
        <div className="mr-auto">
          <h2>Preview · {week.season}</h2>
          <small>
            {week.lessons.length - fixed} generated · {fixed} kept · {groups.size} sections
          </small>
        </div>
        <button disabled={disabled} onClick={back}>
          <ArrowLeft size={15} /> Back to rules
        </button>
        <button disabled={disabled} className="tt-primary" onClick={apply}>
          <Check size={16} /> Save generated draft
        </button>
      </div>
      <p role="status">
        All weekly targets met. Saving replaces the {week.season} draft. The published timetable stays
        unchanged until you publish.
      </p>
      <div className="tt-row">
        <label>
          Preview section
          <select value={key} onChange={(e) => setKey(e.target.value)}>
            <option value="">All scheduled sections</option>
            {[...groups].map(([id, group]) => (
              <option key={id} value={id}>
                {group}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="tt-scroll">
        <table className="tt-grid">
          <thead>
            <tr>
              {week.days.map((d) => (
                <th key={d.day}>{weekdays[d.day]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(...week.days.map((d) => d.periods.length)) }, (_, slot) => (
              <tr key={slot}>
                {week.days.map((d) => {
                  const period = d.periods[slot];
                  if (!period) return <td key={d.day}>—</td>;
                  const here = lessons.filter((l) => l.day === d.day && l.slot === slot);
                  return (
                    <td key={d.day} className={period.kind === 'Lesson' ? '' : 'tt-rest'}>
                      <small>
                        {period.label} · {period.start}–{period.end}
                      </small>
                      {here.map((l) => (
                        <div key={l.sectionId}>
                          <strong>
                            {l.group} · {l.subject}
                          </strong>
                          <span>
                            {l.teacher} · {l.room}
                          </span>
                          {l.locked && <b>Locked</b>}
                        </div>
                      ))}
                      {!here.length && period.kind === 'Lesson' && '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Teacher workload</h2>
      <p>
        Weekly target {week.minimum}–{week.maximum} periods. Adjust the weekly counts or teacher assignments
        if needed.
      </p>
      <div className="tt-scroll">
        <table>
          <thead>
            <tr>
              <th>Teacher</th>
              {week.days.map((d) => (
                <th key={d.day}>{weekdays[d.day]}</th>
              ))}
              <th>Week</th>
              <th>Load</th>
            </tr>
          </thead>
          <tbody>
            {loads.map((t) => {
              const load = weeklyLoad(week, t.id);
              return (
                <tr key={t.id}>
                  <td>{t.fullName}</td>
                  {week.days.map((d) => (
                    <td key={d.day}>
                      {week.lessons.filter((l) => l.teacherId === t.id && l.day === d.day).length}
                    </td>
                  ))}
                  <td>{load.count}</td>
                  <td>
                    <strong className={load.status === 'Overloaded' ? 'tt-error' : ''}>{load.status}</strong>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
