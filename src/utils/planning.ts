import type { ERPDatabaseState } from '../types/erp.ts';
import type { Lesson, Period, Planning, Unavailable, Week } from './timetable.ts';

export type Course = Omit<Lesson, 'day' | 'slot' | 'locked'>;

export function currentCourses(state: ERPDatabaseState): Course[] {
  const year = state.schoolSettings.currentAcademicYearId;
  const teachers = new Map(
    state.users.filter((u) => u.role === 'Teacher' && u.status === 'Active').map((u) => [u.id, u.fullName])
  );
  const groups = new Map(
    state.classes.filter((c) => c.academicYearId === year && c.status === 'Active').map((c) => [c.id, c])
  );
  const sections = new Map(state.sections.map((s) => [s.id, s]));
  const subjects = new Map(state.subjects.filter((s) => s.status === 'Active').map((s) => [s.id, s.name]));
  const courses: Course[] = [];
  for (const a of state.teacherAssignments) {
    const teacher = teachers.get(a.teacherId);
    const group = groups.get(a.classId);
    const section = sections.get(a.sectionId);
    const subject = subjects.get(a.subjectId);
    if (
      !teacher ||
      !group ||
      !section ||
      section.classId !== group.id ||
      !subject ||
      (a.academicYearId && a.academicYearId !== year)
    )
      continue;
    courses.push({
      assignmentId: a.id,
      sectionId: section.id,
      teacherId: a.teacherId,
      group: group.name + ' · ' + section.name,
      teacher,
      subject,
      room: section.room || group.roomNumber || '',
    });
  }
  return courses;
}

export const roomKey = (room: string) => room.normalize('NFKC').toLowerCase().replace(/\s/g, '');
export const cellKey = (l: Pick<Lesson, 'day' | 'slot' | 'sectionId'>) =>
  JSON.stringify([l.day, l.slot, l.sectionId]);
export function unavailable(blocks: Unavailable[], teacherId: string, day: number, p: Period) {
  return blocks.some((b) => b.teacherId === teacherId && b.day === day && b.start < p.end && p.start < b.end);
}

export function targetErrors(week: Pick<Week, 'lessons' | 'planning'>, courses: Course[]) {
  const counts = new Map<string, number>();
  for (const l of week.lessons) counts.set(l.assignmentId, (counts.get(l.assignmentId) ?? 0) + 1);
  const labels = new Map(courses.map((c) => [c.assignmentId, c.group + ' · ' + c.subject]));
  const issues: string[] = [];
  for (const t of week.planning?.targets ?? []) {
    const actual = counts.get(t.assignmentId) ?? 0;
    if (actual !== t.count)
      issues.push(
        (labels.get(t.assignmentId) ?? 'Subject') +
          ' needs ' +
          t.count +
          ' periods. Scheduled ' +
          actual +
          '.'
      );
  }
  return issues;
}

export function preservesLocks(previous: Week, next: Week) {
  const cells = new Map(next.lessons.map((l) => [cellKey(l), l]));
  return previous.lessons
    .filter((l) => l.locked)
    .every((l) => {
      const saved = cells.get(cellKey(l));
      const oldPeriod = previous.days.find((d) => d.day === l.day)?.periods[l.slot];
      const now = next.days.find((d) => d.day === l.day)?.periods[l.slot];
      return (
        saved?.locked &&
        saved.assignmentId === l.assignmentId &&
        saved.room === l.room &&
        saved.teacherId === l.teacherId &&
        oldPeriod &&
        now &&
        oldPeriod.start === now.start &&
        oldPeriod.end === now.end
      );
    });
}

export function planningFor(week: Week): Planning {
  return week.planning ?? { targets: [], blocks: [] };
}
