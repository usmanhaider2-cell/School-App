import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyERPState } from '../data/emptyState.ts';
import type { AttendanceRecord, StudentProfile, User } from '../types/erp.ts';
import { attendanceRegister } from '../utils/attendanceRegister.ts';
import { prepareFeeStructure } from './feeStructure.ts';

const admin = { role: 'Admin', permissions: ['ALL_MODULES'] } as User;
const fees = {
  name: '  Class   fees ', classId: 'c1', frequency: 'Monthly',
  tuitionFee: '500.25', technologyFee: 0, libraryFee: 0, laboratoryFee: '0', sportsFee: 50,
};

function school() {
  const erp = createEmptyERPState();
  erp.classes.push({
    id: 'c1', name: 'Grade 10', gradeLevel: 10, roomNumber: '1', capacity: 35,
    academicYearId: 'year', status: 'Active',
  });
  return erp;
}

test('fee setup requires full administrator access', () => {
  const erp = school();
  for (const role of ['Student', 'Teacher', 'Admin']) {
    const viewer = { role, moduleAccess: { 'student-profiles': 'view' } } as User;
    const result = prepareFeeStructure(erp, viewer, fees);
    assert.ok('error' in result && result.status === 403);
  }
  assert.equal(erp.feeStructures.length, 0);
});

test('fee setup derives the year and ID on the server and rejects an active duplicate', () => {
  const erp = school();
  const result = prepareFeeStructure(erp, admin, { ...fees, id: 'bad', academicYearId: 'other' });
  assert.ok('structure' in result);
  const row = result.structure;
  assert.notEqual(row.id, 'bad');
  assert.equal(row.academicYearId, 'year');
  assert.equal(row.name, 'Class fees');
  assert.equal(row.tuitionFee, 500.25);
  assert.equal(row.status, 'Active');
  erp.feeStructures.push(row);
  const duplicate = prepareFeeStructure(erp, admin, { ...fees, name: 'CLASS fees' });
  assert.ok('error' in duplicate && duplicate.status === 409);
  row.status = 'Archived';
  assert.ok('structure' in prepareFeeStructure(erp, admin, fees));
});

test('fee setup rejects invalid terms, classes and amounts, including a zero total', () => {
  const erp = school();
  for (const changes of [
    { name: '   ' }, { frequency: 'Weekly' }, { classId: 'missing' },
    { libraryFee: -1 }, { sportsFee: NaN }, { tuitionFee: '0.001' }, { laboratoryFee: false },
    { tuitionFee: 0, sportsFee: '0' }, { tuitionFee: Number.MAX_SAFE_INTEGER },
  ]) {
    const result = prepareFeeStructure(erp, admin, { ...fees, ...changes });
    assert.ok('error' in result && result.status === 400);
  }
  erp.classes[0].status = 'Archived';
  assert.ok('error' in prepareFeeStructure(erp, admin, fees));
});

const date = '2026-09-01';
const students = [
  { userId: 's1', sectionId: 'A' }, { userId: 's2', sectionId: 'A' },
  { userId: 's3', sectionId: 'B' },
] as StudentProfile[];
const row: AttendanceRecord = {
  id: 'r1', studentId: 's1', classId: 'c1', sectionId: 'A', date, status: 'Late',
  sessionState: 'Finalized', remarks: 'Bus', recordedBy: 'teacher', updatedAt: date,
};

test('a register never claims an empty or partially recorded date is saved', () => {
  const outside = [{ ...row, date: '2026-08-31' }, { ...row, sectionId: 'B' }, { ...row, studentId: 's3' }];
  const empty = attendanceRegister(outside, students, 'A', date);
  assert.equal(empty.rows.size, 0);
  assert.match(empty.status, /Unmarked/);
  assert.match(attendanceRegister([...outside, row, row], students, 'A', date).status, /Partially/);
  assert.match(attendanceRegister([], students, 'C', date).status, /No students/);
  assert.match(attendanceRegister([], students, 'A', '').status, /Select/);
});

test('complete attendance distinguishes mixed, draft, saved and finalized registers', () => {
  const other = { ...row, id: 'r2', studentId: 's2' };
  const mixed = attendanceRegister([row, { ...other, sessionState: 'Draft' }], students, 'A', date);
  assert.match(mixed.status, /Mixed/);
  for (const sessionState of ['Draft', 'Saved', 'Finalized'] as const) {
    const entries = [row, other].map(record => ({ ...record, sessionState }));
    const register = attendanceRegister(entries, students, 'A', date);
    assert.equal(register.rows.get('s1')?.remarks, 'Bus');
    assert.equal(register.rows.size, 2);
    assert.match(register.status, new RegExp('^' + (sessionState === 'Draft' ? 'Draft saved' : 'Attendance ' + sessionState), 'i'));
  }
});
