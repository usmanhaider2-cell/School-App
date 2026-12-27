import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyERPState } from '../data/emptyState.ts';
import type { Assessment, StudentProfile, StudentMark } from '../types/erp.ts';
import { mergeSave } from '../utils/compactSave.ts';
import { attendanceVersion, marksVersion, matchesVersion, versionParts } from '../utils/editVersion.ts';
import { financeActions, writeScope } from './writeScope.ts';
import { validJSON } from './httpSafety.ts';

const date = '2026-09-01';
function sample() {
  const state = createEmptyERPState();
  state.studentProfiles = ['a','b'].map(userId => ({ userId, sectionId: 'S' } as StudentProfile));
  state.attendanceRecords.push({
    id:'one', studentId:'a', sectionId:'S', classId:'C', date, sessionState:'Saved',
    status:'Late', remarks:'', updatedAt:'2026-09-01T03:00:00Z', recordedBy:'teacher',
  });
  return state;
}

test('attendance revisions detect edits, first inserts and roster changes but ignore ordering and other dates', () => {
  const state = sample();
  const version = () => attendanceVersion(state,'S',date);
  const initial = version();
  state.studentProfiles.reverse();
  state.attendanceRecords.push({...state.attendanceRecords[0],date:'2026-08-31'});
  assert.equal(initial,version());
  state.attendanceRecords[0].remarks = 'Updated';
  assert.notEqual(initial,version());
  const updated = version();
  state.attendanceRecords.push({...state.attendanceRecords[0],id:'two',studentId:'b'});
  assert.notEqual(updated,version());
  const complete = version();
  state.studentProfiles.pop();
  assert.notEqual(complete,version());
});

test('marks revision tracks grade inputs, private feedback and publication status', () => {
  const state = sample();
  state.assessments.push({id:'X',sectionId:'S',maxMarks:10,workflowStatus:'Draft'} as Assessment);
  const version = () => marksVersion(state,'X');
  const blank = version();
  state.studentMarks.push({assessmentId:'X',studentId:'a',obtainedMarks:0} as StudentMark);
  const zero = version();
  assert.notEqual(blank,zero);
  state.studentMarks[0].teacherRemarks = 'Note';
  const note = version();
  assert.notEqual(zero,note);
  state.assessments[0].workflowStatus = 'Approved';
  assert.notEqual(note,version());
});

test('missing, malformed and stale versions fail closed, long versions pass the request validator', () => {
  const version = 'x'.repeat(40000);
  const parts = versionParts(version);
  assert.ok(validJSON({payload:{expected:parts}}));
  assert.ok(matchesVersion(parts,version));
  for (const value of [null, undefined, [], [version,42], [version+'!']]) assert.ok(!matchesVersion(value,version));
  assert.ok(!matchesVersion([], ''));
});

test('only explicitly supported saves use partial snapshots and sheet filters bind values separately', () => {
  assert.equal(writeScope('UNKNOWN',{},'a'),undefined);
  assert.equal(writeScope('SAVE_ATTENDANCE_BATCH',{sectionId:'s',date:'2026-02-31'},'a'),undefined);
  const scope = writeScope('SAVE_ATTENDANCE_BATCH',{sectionId:'south',date},'a')!;
  assert.deepEqual(scope.filter?.args,['south',date]);
  assert.ok(!scope.filter?.where.includes('south'));
  assert.ok(scope.tables.includes('teacher_assignments'));
  assert.ok(!scope.tables.includes('payments'));
  assert.deepEqual(writeScope('MARK_NOTIFICATIONS_READ',{userId:'other'},'a')?.filter?.args,['a']);
});

test('compact writes exclude audit history and all password and verification tables', () => {
  for (const action of [...financeActions,'CREATE_CLASS','CREATE_SECTION','CREATE_SUBJECT',
    'MARK_NOTIFICATIONS_READ','SAVE_ATTENDANCE_BATCH','SAVE_ASSESSMENT_MARKS']) {
    const scope = writeScope(action,{sectionId:'s',date,assessmentId:'x'},'a')!;
    assert.ok(scope.tables.includes('user_module_access'));
    for (const table of ['user_credentials','signup_verifications','audit_logs'] as const)
      assert.ok(!scope.tables.includes(table));
  }
});

test('replayed save responses do not duplicate rows or reset unrelated data', () => {
  const state = sample();
  const delta = { attendanceRecords:[{...state.attendanceRecords[0],remarks:'corrected'},
    {...state.attendanceRecords[0],id:'second',studentId:'b'}] };
  const result = mergeSave(mergeSave(state,delta,true),delta,true);
  assert.equal(result.attendanceRecords.length,2);
  assert.equal(result.attendanceRecords[0].remarks,'corrected');
  assert.equal(result.studentProfiles,state.studentProfiles);
  assert.equal(state.attendanceRecords[0].remarks,'');
});
