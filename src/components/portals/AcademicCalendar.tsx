import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext.tsx';
import { canAccessAdminModule } from '../../utils/adminPermissions.ts';
import { activePeriod } from '../../utils/academicCalendar.ts';

type Draft = {
  operation: 'year' | 'term';
  yearId?: string;
  id?: string;
  name: string;
  startDate: string;
  endDate: string;
};
const blank = { name: '', startDate: '', endDate: '' };
const button =
  'rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50';
const primary =
  'rounded-lg bg-[#1e5b48] px-4 py-2 font-semibold text-white hover:bg-[#174a3b] disabled:opacity-50';
const field =
  'mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2';

export function AcademicCalendar() {
  const { state, currentUser, mutate } = useERP();
  const manage = canAccessAdminModule(currentUser, 'school-settings', 'manage');
  const { year, term } = activePeriod(state);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const available = state.classes.filter((c) => !c.academicYearId && c.status === 'Active');
  const parent = state.academicYears.find((y) => y.id === draft?.yearId);
  async function save(data: Record<string, unknown>, confirmText?: string) {
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(true);
    try {
      const result = await mutate('UPDATE_CALENDAR', data, 'Academic calendar updated');
      if (result.ok) setDraft(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-5 max-w-4xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">Academic Calendar</h2>
          <p className="mt-1 text-slate-500">
            {year ? year.name : 'No current year'} · {term?.name || 'No active term'}
          </p>
        </div>
        {manage && !draft && (
          <button
            className={primary}
            disabled={busy}
            onClick={() => setDraft({ ...blank, operation: 'year' })}
          >
            Add academic year
          </button>
        )}
      </div>
      {!term && <p>Make a year current, then add and activate a term before creating assessments.</p>}
      {draft && manage && (
        <form
          className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950"
          onSubmit={(e) => {
            e.preventDefault();
            void save(draft);
          }}
        >
          <h3 className="font-bold">
            {draft.id ? 'Edit' : 'Add'} {parent ? 'term for ' + parent.name : 'academic year'}
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              Name
              <input
                autoFocus
                required
                maxLength={100}
                className={field}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Start date
              <input
                type="date"
                required
                min={parent?.startDate}
                max={parent?.endDate}
                className={field}
                value={draft.startDate}
                onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
              />
            </label>
            <label>
              End date
              <input
                type="date"
                required
                min={draft.startDate || parent?.startDate}
                max={parent?.endDate}
                className={field}
                value={draft.endDate}
                onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
              />
            </label>
          </div>
          <button className={primary} disabled={busy}>
            Save {draft.operation}
          </button>{' '}
          <button type="button" className={button} disabled={busy} onClick={() => setDraft(null)}>
            Cancel
          </button>
        </form>
      )}
      <fieldset disabled={busy || !!draft} className="min-w-0 space-y-4">
        {state.academicYears
          .slice()
          .sort((a, b) => b.startDate.localeCompare(a.startDate))
          .map((y) => {
            const editable = manage && y.status !== 'Archived';
            const current = year?.id === y.id;
            return (
              <div key={y.id} className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="mr-auto">
                    <strong>
                      {y.name} · {current ? 'Current' : y.status}
                    </strong>
                    <p className="mt-1 text-slate-500">
                      {y.startDate} – {y.endDate}
                    </p>
                  </div>
                  {editable && (
                    <>
                      <button className={button} onClick={() => setDraft({ ...y, operation: 'year' })}>
                        Edit year
                      </button>
                      {!current && (
                        <>
                          <button
                            className={button}
                            onClick={() =>
                              save(
                                { operation: 'current', yearId: y.id },
                                'Make ' +
                                  y.name +
                                  ' current? This clears the previous active term and archives the previous year if it precedes this one. Existing classes keep their year.',
                              )
                            }
                          >
                            Make current
                          </button>
                          <button
                            className={button}
                            onClick={() =>
                              save(
                                { operation: 'archive', yearId: y.id },
                                'Archive ' + y.name + '? Its calendar will become read-only.',
                              )
                            }
                          >
                            Archive
                          </button>
                        </>
                      )}
                      <button
                        className={button}
                        onClick={() => setDraft({ ...blank, yearId: y.id, operation: 'term' })}
                      >
                        Add term
                      </button>
                    </>
                  )}
                </div>
                {state.academicTerms
                  .filter((t) => t.academicYearId === y.id)
                  .sort((a, b) => a.startDate.localeCompare(b.startDate))
                  .map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-950"
                    >
                      <span className="mr-auto">
                        {t.name} {t.isActive && <strong className="text-emerald-600">· Active</strong>}
                        <br />
                        {t.startDate} – {t.endDate}
                      </span>
                      {editable && (
                        <button
                          className={button}
                          onClick={() => setDraft({ ...t, yearId: y.id, operation: 'term' })}
                        >
                          Edit term
                        </button>
                      )}
                      {editable && current && (
                        <button
                          className={button}
                          onClick={() =>
                            save(
                              { operation: t.isActive ? 'deactivate' : 'activate', yearId: y.id, id: t.id },
                              t.isActive
                                ? 'Pause new assessments by deactivating this term?'
                                : 'Use ' + t.name + ' for all new assessments?',
                            )
                          }
                        >
                          {t.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            );
          })}
        {year &&
          manage &&
          canAccessAdminModule(currentUser, 'academics', 'manage') &&
          available.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">
              <h3 className="font-semibold">Classes without an academic year</h3>
              <p>Link each class that belongs to {year.name} before creating its assessments.</p>
              <div className="flex flex-wrap gap-2">
                {available.map((c) => (
                  <button
                    key={c.id}
                    className={button}
                    onClick={() =>
                      save(
                        { operation: 'link', yearId: year.id, id: c.id },
                        'Link class ' +
                          c.name +
                          ' to ' +
                          year.name +
                          '? This assignment cannot be changed here.',
                      )
                    }
                  >
                    Link class {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}
      </fieldset>
    </section>
  );
}
