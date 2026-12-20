import type { AttendanceRecord, StudentProfile } from '../types/erp.ts';

// Only rows for current students can establish that the whole register was saved.
export function attendanceRegister(
  records: AttendanceRecord[],
  students: StudentProfile[],
  sectionId: string,
  date: string
) {
  const roster = new Set(students.filter(s => s.sectionId === sectionId).map(s => s.userId));
  const rows = new Map<string, AttendanceRecord>();
  for (const record of records) {
    if (record.sectionId === sectionId && record.date === date && roster.has(record.studentId)) {
      rows.set(record.studentId, record);
    }
  }
  if (!roster.size) return { rows, status: 'No students enrolled in this section.' };
  if (!date) return { rows, status: 'Select an attendance date.' };
  if (!rows.size) return { rows, status: 'Unmarked. Review the default selections before saving.' };
  if (rows.size < roster.size) {
    return { rows, status: 'Partially marked. Review unmarked students before saving.' };
  }
  const states = new Set(Array.from(rows.values(), row => row.sessionState));
  if (states.size > 1) return { rows, status: 'Mixed attendance states. Review this register before saving.' };
  if (states.has('Draft')) return { rows, status: 'Draft saved. Attendance has not been finalized.' };
  if (states.has('Finalized')) return { rows, status: 'Attendance finalized.' };
  return { rows, status: 'Attendance saved.' };
}
