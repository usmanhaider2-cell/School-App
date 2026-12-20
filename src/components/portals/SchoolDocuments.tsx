import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, FileText } from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { isFullAccessAdmin } from '../../utils/adminPermissions.ts';
import { formatPakistanDate, getPakistanDate } from '../../utils/localization.ts';
import { examRows, register, reportRows, roster, type Pupil } from '../../utils/schoolDocuments.ts';
import { SchoolLogo } from '../ui/SchoolLogo.tsx';
import './schoolDocuments.css';

const templates = {
  id: 'Student ID card',
  report: 'Report card',
  character: 'Character certificate',
  leaving: 'School leaving certificate',
  admission: 'Admission form',
  schedule: 'Date sheet',
  slip: 'Roll number slip',
  attendance: 'Attendance register',
};
type Kind = keyof typeof templates;
const date = (value?: string) => (value ? formatPakistanDate(value) : '____________');

function groups<T>(items: T[], count: number) {
  return Array.from({ length: Math.ceil(items.length / count) }, (_, i) =>
    items.slice(i * count, (i + 1) * count),
  );
}

export default function SchoolDocuments() {
  const { currentUser, state } = useERP();
  const [kind, setKind] = useState<Kind>('id');
  const [classId, chooseClass] = useState('');
  const [sectionId, chooseSection] = useState('');
  const [selection, select] = useState('');
  const [termId, chooseTerm] = useState('');
  const [type, chooseType] = useState('');
  const [issued, issue] = useState(getPakistanDate());
  const [month, setMonth] = useState(getPakistanDate().slice(0, 7));
  const [leaving, setLeaving] = useState('');
  const [note, setNote] = useState('');
  const [slot, setSlot] = useState('');
  const [room, setRoom] = useState('');
  const [page, setPage] = useState(0);
  if (!isFullAccessAdmin(currentUser)) return null;

  const school = state.schoolSettings;
  const classInfo = state.classes.find((c) => c.id === classId);
  const sections = state.sections.filter((s) => s.classId === classId);
  const section = sections.find((s) => s.id === sectionId);
  const sectionName = classInfo && section ? classInfo.name + ' / ' + section.name : '';
  const year = state.academicYears.find((y) => y.id === classInfo?.academicYearId);
  const terms = state.academicTerms.filter((t) => t.academicYearId === year?.id);
  const term = terms.find((t) => t.id === termId);
  const academic = ['schedule', 'slip', 'report'].includes(kind);
  const timed = kind === 'schedule' || kind === 'slip';
  const blank = kind === 'admission' && selection === 'blank';
  const pupils = roster(state, classId, sectionId);
  const active = pupils.filter((s) => s.active);
  const chosen = selection === 'all' ? active : pupils.filter((s) => s.userId === selection);
  const exams = examRows(state, classId, sectionId, year?.id || '', termId, type, kind === 'report');
  const types = [
    ...new Set(
      state.assessments
        .filter((a) => a.classId === classId && a.sectionId === sectionId && a.termId === termId)
        .map((a) => a.type),
    ),
  ];
  const issueText = date(issued);
  const schoolName = school.name || 'Hussain High School';
  const classLine = [sectionName && 'Class ' + sectionName, year?.name, academic && term?.name]
    .filter(Boolean)
    .join('   ·   ');
  const problem = !issued
    ? 'Choose an issue date.'
    : !blank && !section
      ? 'Choose a class and section to preview the document.'
      : academic && !term
        ? 'Select an academic term linked to this class.'
        : academic && !exams.length
          ? kind === 'report'
            ? 'No approved or locked results for this selection.'
            : 'No scheduled assessments for this selection.'
          : kind === 'attendance' && !month
            ? 'Choose a month.'
            : !blank && kind !== 'schedule' && !chosen.length
              ? 'Choose a student or all active students.'
              : kind === 'leaving' &&
                  leaving &&
                  chosen.some((p) => p.admissionDate > leaving || leaving > issued)
                ? 'The leaving date must fall between admission and issue.'
                : '';

  function sheet(content: React.ReactNode, pupil?: Pupil) {
    return (
      <article className="sd-sheet">
        <header>
          <SchoolLogo />
          <div>
            <strong>{schoolName}</strong>
            <small>{[school.address, school.phone].filter(Boolean).join(' · ')}</small>
          </div>
          <span>
            Issued
            <br />
            {issueText}
          </span>
        </header>
        <h2>{templates[kind]}</h2>
        {!blank && <p className="sd-sub">{classLine}</p>}
        {pupil && (
          <div className="sd-identity">
            <b>{pupil.name}</b>
            <span>Admission # {pupil.admissionNo}</span>
            <span>Roll # {pupil.rollNo || '—'}</span>
          </div>
        )}
        {content}
        <footer>
          <span>{kind === 'admission' ? 'Parent / guardian' : 'Class teacher'}</span>
          <span>Principal / school stamp</span>
        </footer>
      </article>
    );
  }

  function individual(p?: Pupil, offset = 0) {
    if (kind === 'admission') {
      const entries = [
        ['Full name', p?.name],
        ['Date of birth', p && date(p.dateOfBirth)],
        ['Gender', p?.gender],
        ['Class / section', p && sectionName],
        ['Admission number', p?.admissionNo],
        ['Admission date', p && date(p.admissionDate)],
        ['Parent / guardian', p?.guardianName],
        ['Relationship', p?.guardianRelation],
        ['Contact number', p?.guardianPhone],
        ['Email', p?.guardianEmail],
        ['Home address', p?.address],
        ['Previous school', ''],
      ];
      return sheet(
        <>
          <dl>
            {entries.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>I confirm that the details provided on this form are correct.</p>
        </>,
      );
    }
    if (!p && kind !== 'schedule') return null;
    if (p && (kind === 'character' || kind === 'leaving'))
      return sheet(
        <>
          <p className="sd-letter">
            This is to certify that <strong>{p.name}</strong> was admitted to {schoolName} on{' '}
            {date(p.admissionDate)}. The recorded class and section are {sectionName}.
          </p>
          <dl>
            <div>
              <dt>Parent / guardian</dt>
              <dd>{p.guardianName}</dd>
            </div>
            <div>
              <dt>Date of birth</dt>
              <dd>{date(p.dateOfBirth)}</dd>
            </div>
            {kind === 'leaving' && (
              <div>
                <dt>Date of leaving</dt>
                <dd>{date(leaving)}</dd>
              </div>
            )}
            <div>
              <dt>{kind === 'character' ? 'Character and conduct' : 'Reason for leaving'}</dt>
              <dd>{note}</dd>
            </div>
            <div>
              <dt>Certificate number</dt>
              <dd />
            </div>
          </dl>
          <p>Valid only with the principal’s signature and school stamp.</p>
        </>,
        p,
      );
    const report = kind === 'report' && p ? reportRows(state, p.userId, exams) : null;
    const rows = exams.slice(offset, offset + 15);
    return sheet(
      <>
        {timed && (
          <p>
            Reporting time &nbsp; {slot || '________'} &emsp; Venue &nbsp; {room || '________________'}
          </p>
        )}
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Subject</th>
              <th>Assessment</th>
              {kind === 'report' && (
                <>
                  <th>Marks</th>
                  <th>Grade</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((a, i) => (
              <tr key={a.id}>
                <td>{date(a.scheduledDate)}</td>
                <td>{a.subject}</td>
                <td>{a.title}</td>
                {report && (
                  <>
                    <td>
                      {report.rows[offset + i].score} / {a.maxMarks}
                    </td>
                    <td>{report.rows[offset + i].grade}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {offset + rows.length < exams.length && <p>Continued on next page</p>}
        {report && offset + rows.length === exams.length && (
          <p className="sd-sum">Total marks &nbsp; {report.summary}</p>
        )}
      </>,
      kind === 'schedule' ? undefined : p,
    );
  }

  function buildPages(): React.ReactNode[] {
    if (problem) return [];
    if (blank) return [individual()];
    if (academic) {
      const pagesFor = (student?: Pupil) => groups(exams, 15).map((_, i) => individual(student, 15 * i));
      return kind === 'schedule' ? pagesFor() : chosen.flatMap(pagesFor);
    }
    if (kind === 'id')
      return groups(chosen, 8).map((batch) => (
        <div className="sd-cards">
          {batch.map((p) => (
            <div key={p.userId} className="sd-card">
              <div>
                <SchoolLogo size="sm" />
                <strong>{schoolName}</strong>
              </div>
              <section>
                <div>
                  <small>Student ID · {year?.name}</small>
                  <b>{p.name}</b>
                  <span>
                    Class {sectionName} · Roll {p.rollNo || '—'}
                  </span>
                  <span>Admission # {p.admissionNo}</span>
                </div>
                <QRCodeSVG value={p.userId} level="M" marginSize={4} size={76} />
              </section>
            </div>
          ))}
        </div>
      ));
    if (kind === 'attendance') {
      const { days, code } = register(state, classId, sectionId, month);
      return groups(chosen, 12).map((batch) =>
        sheet(
          <>
            <p>
              {month} &emsp; P Present · A Absent · L Late · LV Approved leave · Blank cells have no finalized
              record
            </p>
            {[days.slice(0, 16), days.slice(16)].map((part) => (
              <table className="sd-register" key={part[0]}>
                <thead>
                  <tr>
                    <th>Roll / name</th>
                    {part.map((d) => (
                      <th key={d}>{d.slice(8)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {batch.map((p) => (
                    <tr key={p.userId}>
                      <td>
                        {p.rollNo} · {p.name}
                      </td>
                      {part.map((d) => (
                        <td key={d}>{code(p.userId, d)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </>,
        ),
      );
    }
    return chosen.map((p) => individual(p));
  }
  const pages = buildPages();
  const index = Math.min(page, pages.length - 1);
  const input =
    'block w-full mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-normal';
  return (
    <div className="space-y-5" onChange={() => setPage(0)}>
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Preview school records and print on A4. Choose Save as PDF for a combined file.
          </p>
        </div>
        <button
          type="button"
          disabled={!pages.length}
          onClick={() => window.print()}
          className="inline-flex gap-2 items-center rounded-xl bg-[#174a3b] text-white px-5 py-3 text-sm font-semibold disabled:opacity-50"
        >
          <Printer size={17} />
          Print / Save PDF
        </button>
      </div>
      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <section className="h-fit space-y-4 bg-white rounded-2xl border border-slate-200 p-5 text-sm font-semibold dark:bg-slate-900 dark:border-slate-800">
          <label className="block">
            Document
            <select
              className={input}
              value={kind}
              onChange={(e) => {
                const next = e.target.value as Kind;
                setKind(next);
                setNote('');
                setLeaving('');
                select(next === 'admission' ? 'blank' : '');
              }}
            >
              {Object.entries(templates).map(([key, title]) => (
                <option value={key} key={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          {kind === 'admission' && (
            <label className="block">
              Form
              <select
                className={input}
                value={blank ? 'blank' : 'filled'}
                onChange={(e) => select(e.target.value === 'blank' ? 'blank' : '')}
              >
                <option value="blank">Blank</option>
                <option value="filled">From student record</option>
              </select>
            </label>
          )}
          {!blank && (
            <>
              <label className="block">
                Class
                <select
                  className={input}
                  value={classId}
                  onChange={(e) => {
                    chooseClass(e.target.value);
                    chooseSection('');
                    chooseTerm('');
                    chooseType('');
                    select('');
                    setNote('');
                  }}
                >
                  <option value="">Select class</option>
                  {state.classes.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name} {c.status === 'Archived' ? '(archived)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                Section
                <select
                  className={input}
                  value={sectionId}
                  onChange={(e) => {
                    chooseSection(e.target.value);
                    select('');
                    setNote('');
                    chooseType('');
                  }}
                >
                  <option value="">Select section</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              {kind !== 'schedule' && (
                <label className="block">
                  Student
                  <select
                    className={input}
                    value={selection}
                    onChange={(e) => {
                      select(e.target.value);
                      setNote('');
                      setLeaving('');
                    }}
                  >
                    <option value="">Select student</option>
                    <option value="all">All active students ({active.length})</option>
                    {pupils.map((p) => (
                      <option key={p.userId} value={p.userId}>
                        {p.rollNo} · {p.name} · {p.admissionNo}
                        {!p.active && ' (inactive)'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {academic && (
            <>
              <label className="block">
                Term
                <select
                  className={input}
                  value={termId}
                  onChange={(e) => {
                    chooseTerm(e.target.value);
                    chooseType('');
                  }}
                >
                  <option value="">Choose term</option>
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                Assessment type
                <select className={input} value={type} onChange={(e) => chooseType(e.target.value)}>
                  <option value="">All types</option>
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <p className="text-xs font-normal text-slate-500">
                {timed
                  ? 'Includes scheduled assessments at all workflow stages. Check dates before printing.'
                  : 'Only approved or locked marks. Totals use raw marks.'}
              </p>
            </>
          )}
          {timed && (
            <>
              <label className="block">
                Reporting time
                <input className={input} type="time" value={slot} onChange={(e) => setSlot(e.target.value)} />
              </label>
              <label className="block">
                Venue
                <input
                  className={input}
                  maxLength={60}
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                />
              </label>
            </>
          )}
          {kind === 'attendance' && (
            <label className="block">
              Month
              <input className={input} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
            </label>
          )}
          {kind === 'leaving' && (
            <label className="block">
              Leaving date
              <input
                type="date"
                className={input}
                value={leaving}
                onChange={(e) => setLeaving(e.target.value)}
              />
            </label>
          )}
          {(kind === 'leaving' || kind === 'character') && (
            <label className="block">
              {kind === 'character' ? 'Conduct remarks' : 'Reason for leaving'}
              <textarea
                className={input}
                maxLength={250}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <small className="text-slate-500 font-normal">
                Applies to every selected student. Leave blank to fill by hand.
              </small>
            </label>
          )}
          <label className="block">
            Issue date
            <input className={input} type="date" value={issued} onChange={(e) => issue(e.target.value)} />
          </label>
          {kind === 'id' && (
            <p className="text-xs font-normal text-slate-500">
              The QR code contains only the internal student ID. Print at 100% scale.
            </p>
          )}
        </section>
        <div className="min-w-0 rounded-2xl bg-slate-200/70 p-4 dark:bg-slate-800">
          {problem ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-sm text-center">
              <FileText size={34} />
              {problem}
            </div>
          ) : (
            <>
              <div className="flex justify-between items-center text-xs font-semibold mb-4">
                <button
                  disabled={index <= 0}
                  onClick={() => setPage(index - 1)}
                  className="disabled:opacity-40"
                >
                  Previous
                </button>
                Preview {index + 1} of {pages.length}
                <button
                  disabled={index >= pages.length - 1}
                  onClick={() => setPage(index + 1)}
                  className="disabled:opacity-40"
                >
                  Next
                </button>
              </div>
              <div className="sd-preview">
                <div className="sd-paper">{pages[index]}</div>
              </div>
              {createPortal(
                <div className="sd-print">
                  {pages.map((item, i) => (
                    <div key={i} className="sd-paper">
                      {item}
                    </div>
                  ))}
                </div>,
                document.body,
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
