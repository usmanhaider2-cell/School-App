import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, CalendarDays, Clock3, Users, ArrowLeftRight, WandSparkles } from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { canAccessAdminModule } from '../../utils/adminPermissions.ts';
import { activePeriod } from '../../utils/academicCalendar.ts';
import { formatPakistanDate } from '../../utils/localization.ts';
import {
  weekdays,
  weekday,
  weekDate,
  initialDay,
  initialWeek,
  kinds,
  programme,
  lessonsOn,
  periodOf,
  seasons,
  interval,
  sameCell,
  weeklyLoad,
  type SchoolDay,
  type Lesson,
  type Period,
  type Week,
  type Programme,
  type Season,
} from '../../utils/timetable.ts';
import { SchoolLogo } from '../ui/SchoolLogo.tsx';
import { TodaySchedule, usePakistanTime } from './TodaySchedule.tsx';
import { currentCourses, targetErrors, unavailable } from '../../utils/planning.ts';
import { TimetableGenerator } from './TimetableGenerator.tsx';
import './timetable.css';

type Save = (changes: Record<string, unknown>, title: string) => Promise<boolean>;
type Target = { day: number; slot: number; sectionId: string };
type Props = { attendance: (section: string) => void };
const tabs = [
  ['Weekly timetable', CalendarDays],
  ['School timings', Clock3],
  ['Substitutes', ArrowLeftRight],
  ['Workload', Users],
  ['Generator', WandSparkles],
] as const;

export default function Timetable({ attendance }: Props) {
  const { state, currentUser, mutate, isMutating } = useERP();
  const user = currentUser!;
  const { today, now } = usePakistanTime();
  const { year } = activePeriod(state);
  const admin = user.role === 'Admin';
  const manager = canAccessAdminModule(user, 'academics', 'manage');
  const latest: Programme = programme(state) ?? { yearId: year?.id ?? '', revision: 0, covers: [], drafts: [] };
  // Keep the revision an editor actually saw. A background refresh must
  // never silently rebase their save onto another administrator's work.
  const [editing, pin] = useState<Programme | null>(null);
  const plan = manager && editing && editing.yearId === year?.id ? editing : latest;
  const live = plan?.published;
  const [tab, setTab] = useState(0);
  const [season, chooseSeason] = useState<Season>(live?.season ?? 'Regular');
  const [draft, setDraft] = useState(manager && !live);
  const [view, setView] = useState(admin ? 'Class' : user.role === 'Teacher' ? 'Teacher' : 'Class');
  const [section, selectSection] = useState('');
  const [teacher, selectTeacher] = useState('');
  const [chosenDate, pickDate] = useState('');
  const date = chosenDate || today;
  React.useEffect(() => {
    if (manager && [1, 2, 4].includes(tab) && !editing) pin(latest);
    if (!manager && editing) pin(null);
  }, [manager, tab, editing, latest]);
  const [target, edit] = useState<Target | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const stored = plan.drafts.find((w) => w.season === season);
  const defaults = React.useMemo(() => initialWeek(season), [season]);
  const week = draft ? (stored ?? defaults) : live;
  const classes = state.classes.filter((c) => c.academicYearId === year?.id && c.status === 'Active');
  const sections = state.sections.filter((s) => classes.some((c) => c.id === s.classId));
  const className = (id: string) => {
    const s = sections.find((s) => s.id === id);
    return s ? classes.find((c) => c.id === s.classId)?.name + ' · ' + s.name : 'No section';
  };
  const teachers = state.users.filter((u) => u.role === 'Teacher' && u.status === 'Active');
  const sectionId = admin ? section || sections[0]?.id : state.studentProfiles[0]?.sectionId;
  const teacherId = admin ? teacher || teachers[0]?.id : user.id;
  const title =
    view === 'Class'
      ? className(sectionId)
      : view === 'Teacher'
        ? teachers.find((u) => u.id === teacherId)?.fullName
        : 'School master timetable';
  const dirty = React.useRef(false);
  const canLeave = () => {
    if (!dirty.current) return true;
    if (!window.confirm('Discard the unsaved generator settings or preview?')) return false;
    dirty.current = false;
    return true;
  };
  const reset = () => {
    pin(null);
    edit(null);
    setConfirm(false);
    setError('');
  };
  const save: Save = async (changes, title) => {
    const result = await mutate(
      'UPDATE_TIMETABLE',
      { yearId: year?.id, revision: plan?.revision ?? 0, ...changes },
      title
    );
    if (result.ok) reset();
    else setError(result.error ?? 'Could not save.');
    return result.ok;
  };
  const saveDraft = (w: Week) => save({ operation: 'draft', week: w }, 'Draft saved');
  if (user.role === 'Student' && !state.studentProfiles.length)
    return <p className="ui-panel p-5">Enrollment pending. Your timetable will appear after placement.</p>;
  if (!year)
    return (
      <p className="ui-panel p-5">
        {manager
          ? 'Select a current academic year in Settings → Academic calendar.'
          : 'No active academic year.'}
      </p>
    );
  if (!week) return <p className="ui-panel p-5">No timetable has been published for {year.name} yet.</p>;
  const issues =
    manager && draft && week.planning?.targets.length ? targetErrors(week, currentCourses(state)) : [];
  const weeksLessons = draft
    ? week.lessons
    : week.days.flatMap((d) => lessonsOn(plan, weekDate(date, d.day)));
  const visible = weeksLessons.filter((l) =>
    view === 'Class' ? l.sectionId === sectionId : view === 'Teacher' ? l.teacherId === teacherId : true
  );
  const covers = draft ? [] : plan.covers.filter((c) => c.date === weekDate(date, c.lesson.day));
  const weekLabel = draft
    ? 'Draft · ' + season
    : week.season + ' · Week of ' + formatPakistanDate(weekDate(date, 0));
  const canEdit = draft && view === 'Class' && !!sectionId && manager;
  const table = (printing: boolean) => (
    <table className="tt-grid">
      <thead>
        <tr>
          {week.days.map((d) => (
            <th key={d.day}>
              {weekdays[d.day]}
              <small>
                {d.open} – {d.close}
              </small>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: Math.max(...week.days.map((d) => d.periods.length)) }, (_, slot) => (
          <tr key={slot}>
            {week.days.map((d) => {
              const p = d.periods[slot];
              if (!p) return <td key={d.day}>—</td>;
              const lessons = visible.filter((l) => l.day === d.day && l.slot === slot);
              const current = !draft && weekDate(date, d.day) === today && now >= p.start && now < p.end;
              const editable = canEdit && p.kind === 'Lesson' && !printing;
              const content = (
                <>
                  <small>
                    {p.label} · {p.start}–{p.end}
                  </small>
                  {p.kind === 'Lesson' &&
                    (lessons.length
                      ? lessons.map((l) => (
                          <div key={l.sectionId}>
                            {draft && l.locked && <b>Locked</b>}
                            <strong>{l.subject}</strong>
                            {view !== 'Class' && <span>{l.group}</span>}
                            {view !== 'Teacher' && <span>{l.teacher}</span>}
                            <span>{l.room}</span>
                            {covers.some((c) => sameCell(c.lesson, l)) && <b>Substitute</b>}
                          </div>
                        ))
                      : editable
                        ? '+ Add lesson'
                        : view === 'Teacher'
                          ? 'Free period'
                          : '—')}
                  {current && !printing && <b>Current</b>}
                </>
              );
              return (
                <td key={d.day} className={current ? 'tt-current' : p.kind === 'Lesson' ? '' : 'tt-rest'}>
                  {editable ? (
                    <button
                      aria-label={
                        weekdays[d.day] + ' ' + p.label + ' ' + (lessons[0]?.subject ?? 'Add lesson')
                      }
                      onClick={() => {
                        reset();
                        pin(plan);
                        edit({ day: d.day, slot, sectionId });
                      }}
                    >
                      {content}
                    </button>
                  ) : (
                    content
                  )}
                  {!printing &&
                    user.role === 'Teacher' &&
                    current &&
                    lessons[0] &&
                    state.teacherAssignments.some(
                      (a) => a.teacherId === user.id && a.sectionId === lessons[0].sectionId
                    ) && <button onClick={() => attendance(lessons[0].sectionId)}>Attendance →</button>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <div className="tt space-y-5">
      {!admin && <TodaySchedule />}
      <div className="ui-panel p-4 sm:p-5 space-y-4">
        <div className="tt-row">
          <div className="mr-auto">
            <strong>{year.name}</strong>
            <small>
              {live
                ? 'Published · ' +
                  live.season +
                  ' · ' +
                  new Date(plan.publishedAt!).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi' })
                : 'No published timetable'}{' '}
              · Pakistan time
            </small>
          </div>
          {manager && (
            <div className="tt-row">
              <button
                aria-pressed={draft}
                onClick={() => {
                  if (!canLeave()) return;
                  reset();
                  setDraft(true);
                  setTab(0);
                }}
              >
                Draft
              </button>
              <button
                disabled={!live}
                aria-pressed={!draft}
                onClick={() => {
                  if (!canLeave()) return;
                  reset();
                  setDraft(false);
                  setTab(0);
                }}
              >
                Published
              </button>
            </div>
          )}
        </div>
        {manager && plan.revision !== latest.revision && (
          <div className="tt-note" role="alert">
            Timetable changed in another session. Close this editor and reopen it to load the latest version.
          </div>
        )}
        {admin && (
          <div className="tt-row">
            {tabs.map(
              ([label, Icon], i) =>
                ((i !== 1 && i !== 4) || manager) &&
                (i !== 2 || !!live) && (
                  <button
                    key={label}
                    aria-pressed={tab === i}
                    onClick={() => {
                      if (i === tab || !canLeave()) return;
                      reset();
                      setTab(i);
                      if (i === 1 || i === 4) setDraft(true);
                      if (i === 2) setDraft(false);
                    }}
                  >
                    <Icon size={16} />
                    {label}
                  </button>
                )
            )}
          </div>
        )}
        {draft && (
          <div className="tt-row">
            <label>
              Draft schedule
              <select
                value={season}
                onChange={(e) => {
                  if (!canLeave()) return;
                  reset();
                  chooseSeason(e.target.value as Season);
                }}
              >
                {seasons.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <div className="mr-auto">
              {stored ? week.lessons.length + ' lessons saved' : 'Editable starting hours · not saved'}
              <small>Only academic managers can see drafts.</small>
            </div>
            {tab !== 1 && tab !== 4 && (
              <>
                {stored && (
                  <button
                    disabled={isMutating}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Clear unlocked lessons in this ' +
                            season +
                            ' draft? Published lessons will stay unchanged.'
                        )
                      )
                        saveDraft({ ...week, lessons: week.lessons.filter((l) => l.locked) });
                    }}
                  >
                    Clear draft lessons
                  </button>
                )}
                {!stored && live && (
                  <button disabled={isMutating} onClick={() => saveDraft({ ...live, season })}>
                    Copy published week
                  </button>
                )}
                {!stored && (
                  <button disabled={isMutating} onClick={() => saveDraft(week)}>
                    Save draft
                  </button>
                )}
                <button
                  className="tt-primary"
                  disabled={!stored || isMutating || issues.length > 0}
                  onClick={() => { pin(plan); setConfirm(true); }}
                >
                  Publish timetable
                </button>
              </>
            )}
          </div>
        )}
        {issues.length > 0 && tab !== 4 && (
          <div className="tt-note" role="status">
            {issues[0]} {issues.length > 1 && 'Plus ' + (issues.length - 1) + ' more. '}
            Adjust the lessons or the targets in Generator before publishing.
          </div>
        )}
        {confirm && (
          <div className="tt-note" role="alert">
            Publish {season} for the entire school? This replaces the displayed week for every section.
            <p>
              {week.lessons.length} lessons · {new Set(week.lessons.map((l) => l.sectionId)).size} of{' '}
              {sections.length} sections scheduled.
            </p>
            {!week.lessons.length && <strong>This will clear all published lessons.</strong>}
            <div className="tt-row mt-3">
              <button onClick={reset}>Go back</button>
              <button
                className="tt-primary"
                disabled={isMutating}
                onClick={async () => {
                  if (
                    await save(
                      { operation: 'publish', season, confirmEmpty: !week.lessons.length },
                      'Timetable published'
                    )
                  ) {
                    setDraft(false);
                    setTab(0);
                  }
                }}
              >
                Confirm publish
              </button>
            </div>
          </div>
        )}
        {error && !target && (
          <p role="alert" className="tt-error">
            {error}
          </p>
        )}
      </div>
      {tab === 0 && (
        <div className="ui-panel p-4 sm:p-5 space-y-4">
          <div className="tt-row">
            {admin && (
              <>
                <label>
                  View
                  <select
                    value={view}
                    onChange={(e) => {
                      reset();
                      setView(e.target.value);
                    }}
                  >
                    {['Class', 'Teacher', 'Master'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {view === 'Class' && (
                  <label>
                    Class &amp; section
                    <select value={sectionId || ''} onChange={(e) => selectSection(e.target.value)}>
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {className(s.id)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {view === 'Teacher' && (
                  <label>
                    Teacher
                    <select value={teacherId || ''} onChange={(e) => selectTeacher(e.target.value)}>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            {!draft && (
              <label>
                Week containing
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value && e.target.value.length === 10) pickDate(e.target.value);
                  }}
                />
              </label>
            )}
            <button className="ml-auto" onClick={() => window.print()}>
              <Printer size={16} /> Print / Save PDF
            </button>
          </div>
          <div>
            <strong>{title}</strong> · {weekLabel}
            {draft && (
              <small>
                {canEdit
                  ? 'Select a teaching cell to add, change or remove a lesson. Each save updates the draft.'
                  : sections.length
                    ? 'Edit lessons in the Class view.'
                    : 'Add sections for the current academic year in Classes & Subjects.'}
              </small>
            )}
          </div>
          <div className="tt-scroll">{table(false)}</div>
          {createPortal(
            <article className="tt-paper">
              <header>
                <SchoolLogo size="md" />
                <div>
                  <h1>{state.schoolSettings.name}</h1>
                  <strong>{title}</strong> · {year.name} · {weekLabel}
                </div>
              </header>
              {table(true)}
              <footer>
                Pakistan time <span>Principal signature ______________________</span>
              </footer>
            </article>,
            document.body
          )}
        </div>
      )}
      {tab === 4 && manager && draft && (
        <TimetableGenerator
          key={year.id + '-' + season + '-' + plan.revision}
          week={week}
          plan={plan}
          dirty={dirty}
          save={async (next, generated) => {
            const ok = await save(
              { operation: generated ? 'generate' : 'draft', week: next },
              generated ? 'Generated draft saved' : 'Planning rules saved'
            );
            if (ok) {
              dirty.current = false;
              if (generated) {
                setView('Class');
                selectSection(next.lessons[0]?.sectionId || '');
                setTab(0);
              }
            }
            return ok;
          }}
        />
      )}
      {target && (
        <LessonEditor
          unlock={() => save({ operation: 'unlock', season, ...target }, 'Lesson unlocked')}
          target={target}
          week={week}
          close={reset}
          save={saveDraft}
          error={error}
        />
      )}
      {tab === 1 && <Timings key={season + '-' + (plan?.revision ?? 0)} week={week} save={saveDraft} />}
      {tab === 2 && <Substitutes key={plan.revision} plan={plan} save={save} />}
      {tab === 3 && (
        <section className="ui-panel p-5 space-y-4">
          <h2>
            Weekly teaching load · {draft ? 'Draft' : 'Published'} · {week.season}
          </h2>
          <p>
            Target {week.minimum}–{week.maximum} periods. One-day substitutions are excluded.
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
                {teachers.map((t) => {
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
                        <strong className={load.status === 'Overloaded' ? 'tt-error' : ''}>
                          {load.status}
                        </strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function LessonEditor({
  unlock,
  target,
  week,
  close,
  save,
  error,
}: {
  unlock: () => Promise<boolean>;
  target: Target;
  week: Week;
  close: () => void;
  save: (w: Week) => Promise<boolean>;
  error: string;
}) {
  const { state, isMutating } = useERP();
  const d = week.days.find((d) => d.day === target.day)!;
  const before = week.lessons.find((l) => sameCell(l, target));
  const section = state.sections.find((s) => s.id === target.sectionId)!;
  const group = state.classes.find((c) => c.id === section.classId)!;
  const choices = currentCourses(state)
    .filter((c) => c.sectionId === section.id)
    .map((c) => ({ ...c, id: c.assignmentId }));
  const [locked, setLocked] = useState(false);
  const [choice, setChoice] = useState(before?.assignmentId || choices[0]?.id || '');
  const [room, setRoom] = useState(before?.room || section.room || group.roomNumber || '');
  const others = week.lessons.filter((l) => l !== before);
  const link = choices.find((a) => a.id === choice);
  const dialog = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={dialog} onCancel={close} className="tt-dialog ui-panel">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (link && !before?.locked)
            save({
              ...week,
              lessons: [
                ...others,
                {
                  ...target,
                  locked,
                  room,
                  teacherId: link.teacherId,
                  assignmentId: choice,
                  teacher: '',
                  group: '',
                  subject: '',
                },
              ],
            });
        }}
      >
        <h2>
          {group.name} · {section.name} · {weekdays[target.day]}
        </h2>
        <p>
          {d.periods[target.slot].label} · {interval(d.periods[target.slot])}
        </p>
        {before?.locked ? (
          <>
            <p>
              {before.subject} · {before.teacher} · {before.room}
            </p>
            <p>This period is locked. Unlock it before editing or removing the lesson.</p>
            {error && (
              <p role="alert" className="tt-error">
                {error}
              </p>
            )}
            <div className="tt-row">
              <button type="button" onClick={close}>
                Cancel
              </button>
              <button type="button" disabled={isMutating} onClick={unlock}>
                Unlock lesson
              </button>
            </div>
          </>
        ) : (
          <>
            {choices.length ? (
              <>
                <label>
                  Subject and assigned teacher
                  <select required value={choice} onChange={(e) => setChoice(e.target.value)}>
                    {choices.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.subject} · {a.teacher}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Room
                  <input required maxLength={60} value={room} onChange={(e) => setRoom(e.target.value)} />
                </label>
                <label className="tt-lock">
                  <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />{' '}
                  Lock this lesson during generation
                </label>
              </>
            ) : (
              <p>Assign a subject teacher in Classes &amp; Subjects first.</p>
            )}
            {error && (
              <p role="alert" className="tt-error">
                {error}
              </p>
            )}
            <div className="tt-row">
              {before && (
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => save({ ...week, lessons: others })}
                >
                  Remove lesson
                </button>
              )}
              <button type="button" onClick={close}>
                Cancel
              </button>
              <button className="tt-primary" disabled={isMutating || !link}>
                Save lesson
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}

function Timings({ week, save }: { week: Week; save: (w: Week) => Promise<boolean> }) {
  const { isMutating } = useERP();
  const [w, set] = useState(week);
  const [failure, setFailure] = useState(false);
  const [day, pick] = useState(week.days[0]?.day ?? 0);
  const d = w.days.find((x) => x.day === day);
  const busy = (n: number) => w.lessons.some((l) => l.day === n);
  const update = (row: SchoolDay) =>
    set({ ...w, days: [...w.days.filter((x) => x.day !== row.day), row].sort((a, b) => a.day - b.day) });
  function patch(i: number, changes: Partial<Period>) {
    if (!d) return;
    update({ ...d, periods: d.periods.map((p, j) => (i === j ? { ...p, ...changes } : p)) });
  }
  function changeRows(index: number, insert: boolean) {
    if (!d) return;
    const periods = [...d.periods];
    if (insert)
      periods.splice(index, 0, {
        kind: 'Lesson',
        label: 'Period ' + (index + 1),
        start: periods[index - 1]?.end || d.open,
        end: periods[index]?.start || d.close,
      });
    else periods.splice(index, 1);
    set({
      ...w,
      days: w.days.map((x) => (x.day === day ? { ...d, periods } : x)),
      lessons: w.lessons.map((l) =>
        l.day === day && l.slot >= index ? { ...l, slot: l.slot + (insert ? 1 : -1) } : l
      ),
    });
  }
  return (
    <section className="ui-panel p-4 sm:p-5 space-y-4">
      <h2>Working days &amp; period times</h2>
      <div className="tt-row">
        {weekdays.map((name, i) => (
          <button key={name} aria-pressed={day === i} onClick={() => pick(i)}>
            {name}
            {!w.days.some((x) => x.day === i) ? ' · Off' : ''}
          </button>
        ))}
      </div>
      {!d ? (
        <button onClick={() => update(initialDay(day))}>Make {weekdays[day]} a working day</button>
      ) : (
        <>
          <div className="tt-row">
            <label>
              Opens
              <input type="time" value={d.open} onChange={(e) => update({ ...d, open: e.target.value })} />
            </label>
            <label>
              Closes
              <input type="time" value={d.close} onChange={(e) => update({ ...d, close: e.target.value })} />
            </label>
            <button
              disabled={busy(day)}
              onClick={() => set({ ...w, days: w.days.filter((x) => x.day !== day) })}
            >
              Mark day off
            </button>
            <button
              disabled={!w.days.some((x) => x.day !== day && !busy(x.day))}
              onClick={() =>
                set({
                  ...w,
                  days: w.days.map((x) => (x.day !== day && !busy(x.day) ? { ...d, day: x.day } : x)),
                })
              }
            >
              Copy hours to other empty days
            </button>
          </div>
          <small>
            All sections share the same periods. Remove scheduled lessons before closing a day or deleting an
            occupied period. Times use the 24-hour clock in Pakistan.
          </small>
          {d.periods.map((p, i) => {
            const used = w.lessons.some((l) => l.day === day && l.slot === i);
            return (
              <div key={i} className="tt-fields">
                <label>
                  Period name
                  <input
                    value={p.label}
                    maxLength={60}
                    onChange={(e) => patch(i, { label: e.target.value })}
                  />
                </label>
                <label>
                  Type
                  <select
                    disabled={used}
                    value={p.kind}
                    onChange={(e) => patch(i, { kind: e.target.value as Period['kind'] })}
                  >
                    {kinds.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Start
                  <input type="time" value={p.start} onChange={(e) => patch(i, { start: e.target.value })} />
                </label>
                <label>
                  End
                  <input type="time" value={p.end} onChange={(e) => patch(i, { end: e.target.value })} />
                </label>
                <button disabled={d.periods.length >= 30} onClick={() => changeRows(i, true)}>
                  Insert before
                </button>
                <button disabled={used} onClick={() => changeRows(i, false)}>
                  Remove
                </button>
              </div>
            );
          })}
          <button disabled={d.periods.length >= 30} onClick={() => changeRows(d.periods.length, true)}>
            Add period
          </button>
        </>
      )}
      <h2>Weekly teaching load</h2>
      <div className="tt-row">
        <label>
          Minimum periods
          <input
            type="number"
            min={0}
            max={210}
            value={w.minimum}
            onChange={(e) => set({ ...w, minimum: Number(e.target.value) })}
          />
        </label>
        <label>
          Maximum periods
          <input
            type="number"
            min={0}
            max={210}
            value={w.maximum}
            onChange={(e) => set({ ...w, maximum: Number(e.target.value) })}
          />
        </label>
        <button
          className="tt-primary"
          disabled={isMutating}
          onClick={async () => setFailure(!(await save(w)))}
        >
          Save timings to draft
        </button>
      </div>
      {failure && <p className="tt-error">Check the timing error above before saving again.</p>}
      {week !== w && <p role="status">Unsaved timing changes. Save before switching tabs or seasons.</p>}
    </section>
  );
}

function Substitutes({ plan, save }: { plan: Programme; save: Save }) {
  const { state, isMutating } = useERP();
  const { today } = usePakistanTime();
  const year = activePeriod(state).year!;
  const [date, setDate] = useState(today < year.startDate ? year.startDate : today);
  const [index, pick] = useState(0);
  const [id, choose] = useState('');
  const w = plan.published!;
  const lessons = w.lessons.filter((l) => l.day === weekday(date)).sort((a, b) => a.slot - b.slot);
  const lesson = lessons[index];
  const existing = lesson && plan.covers.find((c) => c.date === date && sameCell(c.lesson, lesson));
  const busy = new Set(lessons.filter((l) => l.slot === lesson?.slot).map((l) => l.teacherId));
  plan.covers
    .filter((c) => c.date === date && c.lesson.slot === lesson?.slot)
    .forEach((c) => busy.add(c.teacherId));
  const blocked = (teacher: string) =>
    !!lesson && unavailable(w.planning?.blocks ?? [], teacher, lesson.day, periodOf(w, lesson));
  const staff = state.users.filter(
    (u) =>
      u.role === 'Teacher' && u.status === 'Active' && state.teacherProfiles.some((t) => t.userId === u.id)
  );
  const future = plan.covers.filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <section className="ui-panel p-5 space-y-4">
      <h2>One-day substitution</h2>
      <p>
        The weekly timetable stays the same. Both teachers receive an in-app notification. Cover does not
        grant access to student records.
      </p>
      <div className="tt-row">
        <label>
          Cover date
          <input
            type="date"
            min={today < year.startDate ? year.startDate : today}
            max={year.endDate}
            value={date}
            onChange={(e) => {
              if (e.target.value) {
                setDate(e.target.value);
                pick(0);
                choose('');
              }
            }}
          />
        </label>
        {lesson ? (
          <label>
            Published lesson
            <select
              value={index}
              onChange={(e) => {
                pick(+e.target.value);
                choose('');
              }}
            >
              {lessons.map((l, i) => (
                <option key={i} value={i}>
                  {interval(periodOf(w, l))} · {l.group} · {l.subject} · {l.teacher}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>No published lessons on this day.</p>
        )}
        {lesson && !existing && (
          <>
            <label>
              Substitute teacher
              <select value={id} onChange={(e) => choose(e.target.value)}>
                <option value="">Choose a teacher</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id} disabled={busy.has(u.id) || blocked(u.id)}>
                    {u.fullName}
                    {busy.has(u.id) ? ' · Busy' : blocked(u.id) ? ' · Unavailable' : ' · Available'}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="tt-primary"
              disabled={!id || isMutating}
              onClick={() =>
                save(
                  { operation: 'cover', date, sectionId: lesson.sectionId, slot: lesson.slot, teacherId: id },
                  'Substitute assigned'
                )
              }
            >
              Assign substitute
            </button>
          </>
        )}
        {existing && <p>Covered by {existing.teacher}</p>}
      </div>
      <h2>Upcoming cover</h2>
      {!future.length && <p>No substitutions scheduled.</p>}
      {future.map((c) => (
        <div key={c.date + c.lesson.sectionId + '-' + c.lesson.slot} className="tt-row">
          <div className="mr-auto">
            <strong>
              {formatPakistanDate(c.date)} · {interval(periodOf(w, c.lesson))}
            </strong>
            <small>
              {c.lesson.group} · {c.lesson.subject} · {c.lesson.teacher} → {c.teacher}
            </small>
          </div>
          <button
            disabled={isMutating}
            onClick={() =>
              save(
                { operation: 'cancel', date: c.date, sectionId: c.lesson.sectionId, slot: c.lesson.slot },
                'Substitution cancelled'
              )
            }
          >
            Cancel substitution
          </button>
        </div>
      ))}
    </section>
  );
}
