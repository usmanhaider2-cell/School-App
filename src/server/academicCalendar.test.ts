import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyERPState } from '../data/emptyState.ts';
import type { Assessment, User } from '../types/erp.ts';
import { activePeriod, assessmentCalendarError } from '../utils/academicCalendar.ts';
import { changeCalendar } from './academicCalendar.ts';
import { createMigrationPlan } from '../../scripts/import-json-to-postgres.ts';

const admin = { role: 'Admin', permissions: ['ALL_MODULES'] } as User;
const year = { operation: 'year', name: 'Year', startDate: '2026-04-01', endDate: '2027-03-31' };

function setup() {
  const state = createEmptyERPState();
  Object.assign(state.schoolSettings, {
    id: 'school',
    name: 'Test',
    code: 'TEST',
    updatedAt: new Date().toISOString(),
  });
  const apply = (data: Record<string, unknown>) => changeCalendar(state, admin, data);
  assert.equal(apply(year), undefined);
  const yearId = state.academicYears[0].id;
  assert.equal(apply({ operation: 'current', yearId }), undefined);
  const first = {
    operation: 'term',
    name: 'First',
    yearId,
    startDate: year.startDate,
    endDate: '2026-12-31',
  };
  assert.equal(apply(first), undefined);
  const id = state.academicTerms[0].id;
  assert.equal(apply({ operation: 'activate', yearId, id }), undefined);
  return { state, apply, yearId, first, id };
}

test('only settings managers can edit the calendar', () => {
  const state = createEmptyERPState();
  for (const role of ['Student', 'Teacher', 'Admin']) {
    const actor = { role, moduleAccess: { 'school-settings': 'view' } } as User;
    assert.ok(changeCalendar(state, actor, year));
  }
  assert.equal(state.academicYears.length, 0);
});

test('prevents duplicates, impossible dates, overlaps and exclusions', () => {
  const { apply, first, yearId } = setup();
  assert.ok(apply(year));
  assert.ok(apply({ ...first, endDate: '2026-04-31', name: 'Invalid' }));
  assert.ok(apply({ ...first, name: 'Outside', startDate: '2027-04-01', endDate: '2027-05-01' }));
  assert.ok(apply({ ...first, name: 'Overlap', startDate: first.endDate, endDate: year.endDate }));
  assert.ok(apply({ ...year, id: yearId, startDate: '2026-12-01' }));
  assert.ok(apply({ operation: 'archive', yearId }));
});

test('switches terms, protects assessment dates and retains archived records', () => {
  const { state, apply, first, yearId, id } = setup();
  state.assessments.push({ termId: id, scheduledDate: '2026-12-19', dueDate: '2026-12-19' } as Assessment);
  assert.ok(apply({ ...first, id, endDate: '2026-12-18' }));
  assert.equal(
    apply({ ...first, name: 'Second', startDate: '2027-01-01', endDate: year.endDate }),
    undefined,
  );
  const second = state.academicTerms[1].id;
  assert.equal(apply({ operation: 'activate', yearId, id: second }), undefined);
  assert.equal(activePeriod(state).term?.id, second);
  assert.equal(state.academicTerms.filter((t) => t.isActive).length, 1);
  assert.equal(apply({ operation: 'deactivate', yearId, id: second }), undefined);
  assert.equal(activePeriod(state).term, undefined);
  assert.equal(apply({ ...year, name: 'Next', startDate: '2027-04-01', endDate: '2028-03-31' }), undefined);
  assert.equal(apply({ operation: 'current', yearId: state.academicYears[1].id }), undefined);
  assert.equal(state.academicYears[0].status, 'Archived');
  assert.equal(state.assessments[0].termId, id);
  assert.ok(apply({ operation: 'activate', yearId, id }));
});

test('class linking requires academic access and creates valid PostgreSQL rows', () => {
  const { state, apply, yearId, id } = setup();
  state.classes.push({
    id: 'c',
    name: '11',
    academicYearId: '',
    status: 'Active',
    gradeLevel: 11,
    capacity: 30,
    roomNumber: '1',
  });
  const link = { operation: 'link', yearId, id: 'c' };
  assert.ok(
    changeCalendar(state, { role: 'Admin', moduleAccess: { 'school-settings': 'manage' } } as User, link),
  );
  assert.ok(assessmentCalendarError(state, 'c', '2026-12-19', '2026-12-19'));
  assert.equal(apply(link), undefined);
  assert.equal(assessmentCalendarError(state, 'c', '2026-12-19', '2026-12-19'), undefined);
  assert.ok(assessmentCalendarError(state, 'c', '2026-12-19', '2027-01-01'));
  assert.ok(assessmentCalendarError(state, 'c', '2026-12-19', '2026-12-18'));
  assert.ok(apply(link));
  const { rows } = createMigrationPlan({ erp: state, credentials: {}, signupLinks: {} }, '0'.repeat(64));
  assert.equal(rows.schools[0].current_academic_year_id, yearId);
  assert.equal(rows.academic_terms[0].id, id);
  assert.equal(rows.academic_terms[0].is_active, true);
  assert.equal(rows.classes[0].academic_year_id, yearId);
});
