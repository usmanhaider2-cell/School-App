import type { ERPDatabaseState } from '../types/erp.ts';

// Compare the saved sheet the editor actually saw, including empty seats.
// Do not use array order or locale-dependent timestamp formatting.
function roster(state: ERPDatabaseState, sectionId: string) {
  return state.studentProfiles.filter(p => p.sectionId === sectionId).map(p => p.userId).sort();
}

export function attendanceVersion(state: ERPDatabaseState, sectionId: string, date: string) {
  const records = state.attendanceRecords.filter(r => r.sectionId === sectionId && r.date === date)
    .map(r => JSON.stringify([r.studentId, r.id, Date.parse(r.updatedAt), r.status, r.remarks, r.sessionState])).sort();
  return JSON.stringify([sectionId, date, roster(state, sectionId), records]);
}

export function marksVersion(state: ERPDatabaseState, id: string) {
  const exam = state.assessments.find(a => a.id === id);
  if (!exam) return '';
  const students = roster(state, exam.sectionId);
  const enrolled = new Set(students);
  const records = state.studentMarks.filter(m => m.assessmentId === id && enrolled.has(m.studentId))
    .map(m => JSON.stringify([m.studentId, m.id, Date.parse(m.updatedAt), m.obtainedMarks,
      m.teacherRemarks, m.remarksVisibleToStudent])).sort();
  return JSON.stringify([id, exam.sectionId, exam.workflowStatus, exam.maxMarks, students, records]);
}

export const conflictMessage = 'This sheet changed. Copy any unsaved edits, refresh and review the latest records before saving.';

// Keep individual fields within the API's 16k JSON string limit.
export function versionParts(version: string) {
  return version.match(/[\s\S]{1,8000}/g) ?? [];
}

export function matchesVersion(expected: unknown, current: string) {
  return current.length > 0 && Array.isArray(expected) &&
    expected.every(part => typeof part === 'string') && expected.join('') === current;
}
