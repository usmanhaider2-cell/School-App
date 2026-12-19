import type { ERPDatabaseState } from '../types/erp.ts';

export function activePeriod(state: ERPDatabaseState) {
  const year = state.academicYears.find(
    (y) => y.id === state.schoolSettings.currentAcademicYearId && y.isCurrent && y.status === 'Active',
  );
  const term = state.academicTerms.find((t) => t.isActive && t.academicYearId === year?.id);
  return { year, term };
}

export function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000'))
    return false;
  const day = new Date(value);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

export function assessmentCalendarError(
  state: ERPDatabaseState,
  classId: string,
  start: unknown,
  end: unknown,
) {
  const { term } = activePeriod(state);
  if (!term) return 'Configure an active academic term before creating assessments.';
  const group = state.classes.find((c) => c.id === classId);
  if (group?.status !== 'Active' || group.academicYearId !== term.academicYearId)
    return 'Select an active class linked to the current year in School Settings → Academic Calendar.';
  if (!validDay(start) || !validDay(end) || start > end || start < term.startDate || end > term.endDate)
    return 'Choose dates within the active term, in chronological order.';
}
