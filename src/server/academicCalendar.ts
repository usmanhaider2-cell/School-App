import { randomUUID } from 'node:crypto';
import type { ERPDatabaseState, User } from '../types/erp.ts';
import { canAccessAdminModule } from '../utils/adminPermissions.ts';
import { activePeriod, validDay } from '../utils/academicCalendar.ts';

export function changeCalendar(erp: ERPDatabaseState, actor: User, input: Record<string, unknown>) {
  if (!canAccessAdminModule(actor, 'school-settings', 'manage'))
    return 'School settings management access required.';
  const { operation, id, yearId, startDate, endDate } = input;
  const years = erp.academicYears;
  const terms = erp.academicTerms;
  const year = years.find((y) => y.id === yearId);
  const term = terms.find((t) => t.id === id && t.academicYearId === yearId);
  const current = activePeriod(erp).year;

  if (operation === 'year' || operation === 'term') {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 100) return 'Enter a name of up to 100 characters.';
    if (!validDay(startDate) || !validDay(endDate) || startDate > endDate)
      return 'Enter valid dates in order.';
    const fields = { name, startDate, endDate };
    const siblings = operation === 'year' ? years : terms.filter((t) => t.academicYearId === yearId);
    if (siblings.some((row) => row.id !== id && row.name.toLowerCase() === name.toLowerCase()))
      return 'This name is already in use.';
    if (siblings.some((row) => row.id !== id && row.startDate <= endDate && row.endDate >= startDate))
      return 'These dates overlap another ' + operation + '.';
    if (operation === 'year') {
      const existing = years.find((y) => y.id === id);
      if (id && (!existing || existing.status === 'Archived')) return 'Select an editable year.';
      if (
        existing &&
        terms.some((t) => t.academicYearId === id && (t.startDate < startDate || t.endDate > endDate))
      )
        return 'The year must include all its terms.';
      if (existing) Object.assign(existing, fields);
      else years.push({ ...fields, id: randomUUID(), isCurrent: false, status: 'Upcoming' });
      return;
    }
    if (!year || year.status === 'Archived' || (id && !term)) return 'Select an editable year and term.';
    if (startDate < year.startDate || endDate > year.endDate)
      return 'Term dates must fall within the academic year.';
    if (
      term &&
      erp.assessments.some(
        (a) => a.termId === term.id && (a.scheduledDate < startDate || a.dueDate > endDate),
      )
    )
      return 'The term must include existing assessments.';
    if (term) Object.assign(term, fields);
    else terms.push({ ...fields, id: randomUUID(), academicYearId: year.id, isActive: false });
    return;
  }

  if (!year || year.status === 'Archived') return 'Choose an available academic year.';
  if (operation === 'archive') {
    if (year.isCurrent || year.id === erp.schoolSettings.currentAcademicYearId)
      return 'Select another current year first.';
    year.status = 'Archived';
    terms
      .filter((t) => t.academicYearId === year.id)
      .forEach((t) => {
        t.isActive = false;
      });
    return;
  }
  if (operation === 'current') {
    for (const y of years) {
      if (y.isCurrent && y !== year) y.status = y.endDate < year.startDate ? 'Archived' : 'Upcoming';
      y.isCurrent = y === year;
    }
    year.status = 'Active';
    erp.schoolSettings.currentAcademicYearId = year.id;
    erp.schoolSettings.updatedAt = new Date().toISOString();
    for (const t of terms) if (t.academicYearId !== year.id) t.isActive = false;
    return;
  }
  if (year !== current) return 'Make this year current first.';
  if (operation === 'link') {
    if (!canAccessAdminModule(actor, 'academics', 'manage')) return 'Class management access required.';
    const target = erp.classes.find((c) => c.id === id && !c.academicYearId && c.status === 'Active');
    if (!target) return 'Choose an active class without a year.';
    target.academicYearId = year.id;
    return;
  }
  if (!term) return 'Choose an existing term.';
  if (operation === 'activate') {
    for (const t of terms) t.isActive = t === term;
  } else if (operation === 'deactivate') term.isActive = false;
  else return 'Unknown calendar operation.';
}
