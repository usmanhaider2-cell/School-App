import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyERPState } from '../data/emptyState.ts';
import type { Assessment, StudentMark, AttendanceRecord } from '../types/erp.ts';
import { examRows, reportRows, register } from './schoolDocuments.ts';

test('report cards isolate section, term and year and include only published results', () => {
  const state = createEmptyERPState();
  const exam = {
    id: 'A',
    classId: '10',
    sectionId: 's',
    academicYearId: 'y',
    termId: 't',
    workflowStatus: 'Approved',
    scheduledDate: '2026-09-05',
  } as Assessment;
  state.assessments = [
    exam,
    { ...exam, id: 'B', workflowStatus: 'Draft' },
    { ...exam, id: 'C', workflowStatus: 'Locked' },
    { ...exam, sectionId: 'other' },
    { ...exam, termId: 'other' },
    { ...exam, academicYearId: 'other' },
    { ...exam, classId: '11' },
  ];
  assert.deepEqual(
    examRows(state, '10', 's', 'y', 't', '', true).map((a) => a.id),
    ['A', 'C'],
  );
  assert.equal(examRows(state, '10', 's', 'y', 't', '', false).length, 3);
});

test('a zero is graded, a missing mark prevents a misleading total', () => {
  const state = createEmptyERPState();
  const exams = [
    { id: 'A', maxMarks: 10 },
    { id: 'B', maxMarks: 10 },
  ] as Assessment[];
  state.studentMarks = [
    { assessmentId: 'A', studentId: 's', obtainedMarks: 0 },
    { assessmentId: 'B', studentId: 'other', obtainedMarks: 8 },
  ] as StudentMark[];
  const report = reportRows(state, 's', exams);
  assert.equal(report.rows[0].grade, 'F');
  assert.equal(report.rows[1].score, '—');
  assert.match(report.summary, /Incomplete/);
  assert.match(reportRows(state, 's', exams.slice(0, 1)).summary, /0%/);
});

test('register includes leap days and leaves draft, other sections and absent records without data blank', () => {
  const state = createEmptyERPState();
  const record = {
    studentId: 's',
    classId: '10',
    sectionId: 'A',
    date: '2024-02-29',
    status: 'Approved Leave',
    sessionState: 'Finalized',
  } as AttendanceRecord;
  state.attendanceRecords = [
    record,
    { ...record, date: '2024-02-28', sessionState: 'Draft' },
    { ...record, sectionId: 'B', date: '2024-02-27' },
  ];
  const { days, code } = register(state, '10', 'A', '2024-02');
  assert.equal(days.length, 29);
  assert.equal(code('s', days[28]), 'LV');
  assert.equal(code('s', days[27]), '');
  assert.equal(code('s', days[26]), '');
  assert.equal(code('other', days[28]), '');
});
