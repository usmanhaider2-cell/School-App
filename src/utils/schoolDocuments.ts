import { calculateGrade, type ERPDatabaseState, type StudentProfile, type Assessment } from '../types/erp.ts';

export type Pupil = StudentProfile & { name: string; active: boolean };

export function roster(state: ERPDatabaseState, classId: string, sectionId: string) {
  const students = new Map(state.users.filter((u) => u.role === 'Student').map((u) => [u.id, u]));
  return state.studentProfiles
    .flatMap((profile) => {
      const user = students.get(profile.userId);
      if (!user || profile.classId !== classId || profile.sectionId !== sectionId) return [];
      return [{ ...profile, name: user.fullName, active: user.status === 'Active' }];
    })
    .sort((a, b) => a.rollNo.localeCompare(b.rollNo, 'en', { numeric: true }));
}

export function examRows(
  state: ERPDatabaseState,
  classId: string,
  sectionId: string,
  year: string,
  term: string,
  type: string,
  report: boolean,
) {
  const subjects = new Map(state.subjects.map((s) => [s.id, s.name]));
  return state.assessments
    .filter(
      (a) =>
        a.classId === classId &&
        a.sectionId === sectionId &&
        a.academicYearId === year &&
        a.termId === term &&
        (!type || a.type === type) &&
        (!report || a.workflowStatus === 'Approved' || a.workflowStatus === 'Locked'),
    )
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
    .map((a) => ({ ...a, subject: subjects.get(a.subjectId) || '—' }));
}

export function reportRows(state: ERPDatabaseState, studentId: string, exams: Assessment[]) {
  const marks = new Map(
    state.studentMarks.filter((m) => m.studentId === studentId).map((m) => [m.assessmentId, m]),
  );
  let total = 0,
    max = 0;
  const rows = exams.map((a) => {
    const score = marks.get(a.id)?.obtainedMarks;
    if (score == null) return { score: '—', grade: '—' };
    total += score;
    max += a.maxMarks;
    return { score: String(score), grade: calculateGrade(score, a.maxMarks).grade };
  });
  const complete = rows.length > 0 && rows.every((row) => row.score !== '—');
  return {
    rows,
    summary: complete
      ? `${Number(total.toFixed(2))} / ${Number(max.toFixed(2))}  ·  ${calculateGrade(total, max).percentage}%`
      : 'Incomplete · missing marks',
  };
}

export function register(state: ERPDatabaseState, classId: string, sectionId: string, month: string) {
  const [year, number] = month.split('-').map(Number);
  const days = Array.from(
    { length: new Date(Date.UTC(year, number, 0)).getUTCDate() },
    (_, i) => month + '-' + String(i + 1).padStart(2, '0'),
  );
  const records = new Map(
    state.attendanceRecords
      .filter(
        (r) =>
          r.classId === classId &&
          r.sectionId === sectionId &&
          r.sessionState === 'Finalized' &&
          r.date.startsWith(month + '-'),
      )
      .map((r) => [r.studentId + '/' + r.date, r.status]),
  );
  const codes = { Present: 'P', Absent: 'A', Late: 'L', 'Approved Leave': 'LV' };
  return {
    days,
    code(id: string, date: string) {
      const status = records.get(id + '/' + date);
      return status ? codes[status] : '';
    },
  };
}
