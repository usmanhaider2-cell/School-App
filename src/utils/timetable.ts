import type { ERPDatabaseState, TeacherAssignment } from '../types/erp.ts';
import { getPakistanDate } from './localization.ts';

export const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const seasons = ['Regular', 'Summer', 'Winter'] as const;
export type Season = (typeof seasons)[number];
export const kinds = ['Lesson', 'Assembly', 'Break', 'Dismissal'] as const;
export interface Period {
  label: string;
  start: string;
  end: string;
  kind: (typeof kinds)[number];
}
export interface SchoolDay {
  day: number;
  open: string;
  close: string;
  periods: Period[];
}
export interface TeachingTarget {
  assignmentId: string;
  teacherId: string;
  count: number;
  room: string;
}
export interface Unavailable {
  teacherId: string;
  day: number;
  start: string;
  end: string;
}
export interface Planning {
  targets: TeachingTarget[];
  blocks: Unavailable[];
}
export interface Lesson {
  locked?: boolean;
  day: number;
  slot: number;
  assignmentId: string;
  sectionId: string;
  teacherId: string;
  group: string;
  subject: string;
  teacher: string;
  room: string;
}
export interface Week {
  planning?: Planning;
  season: Season;
  days: SchoolDay[];
  lessons: Lesson[];
  minimum: number;
  maximum: number;
}
export interface Cover {
  date: string;
  lesson: Lesson;
  teacherId: string;
  teacher: string;
}
export interface Programme {
  yearId: string;
  revision: number;
  drafts: Week[];
  published?: Week;
  publishedAt?: string;
  covers: Cover[];
}
export const programme = (state: ERPDatabaseState) =>
  state.timetables?.find((x) => x.yearId === state.schoolSettings.currentAcademicYearId);

export function weekday(date: string) {
  return (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
}
export function weekDate(date: string, day: number) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + day - weekday(date));
  return d.toISOString().slice(0, 10);
}
export function pakistanClock(now = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}
export function clock(value: string) {
  const h = Number(value.slice(0, 2));
  return (h % 12 || 12) + value.slice(2) + (h >= 12 ? ' pm' : ' am');
}
export function interval(p: Period) {
  return clock(p.start) + ' – ' + clock(p.end);
}
export const sameCell = (a: Lesson, b: Pick<Lesson, 'day' | 'slot' | 'sectionId'>) =>
  a.day === b.day && a.slot === b.slot && a.sectionId === b.sectionId;

export function lessonsOn(plan: Programme, date: string) {
  const day = weekday(date);
  const regular = plan.published?.lessons.filter((l) => l.day === day) ?? [];
  for (const c of plan.covers.filter((c) => c.date === date)) {
    const i = regular.findIndex((l) => sameCell(l, c.lesson));
    if (i >= 0) regular.splice(i, 1);
    // An incoming substitute has no access to the regular teacher's other classes.
    if (c.teacherId) regular.push({ ...c.lesson, teacher: c.teacher, teacherId: c.teacherId });
  }
  return regular.sort((a, b) => a.slot - b.slot);
}
export function periodOf(week: Week, lesson: Lesson) {
  return week.days.find((d) => d.day === lesson.day)!.periods[lesson.slot];
}
export function legacyToday(slot: string, date = getPakistanDate()) {
  const name = weekdays[weekday(date)];
  return slot.split(/[^a-z]+/i).some((s) => s.slice(0, 3).toLowerCase() === name.toLowerCase());
}
export function assignmentTime(state: ERPDatabaseState, a: TeacherAssignment) {
  const w = programme(state)?.published;
  if (!w) return a.scheduleSlot || 'Not scheduled';
  return (
    w.lessons
      .filter((l) => l.assignmentId === a.id)
      .map((l) => weekdays[l.day] + ' ' + clock(periodOf(w, l).start))
      .join(' · ') || 'Not scheduled'
  );
}
export function weeklyLoad(w: Week, teacherId: string) {
  const count = w.lessons.filter((l) => l.teacherId === teacherId).length;
  return { count, status: count > w.maximum ? 'Overloaded' : count < w.minimum ? 'Underloaded' : 'Normal' };
}

// Editable starting times. These are never written until an admin saves them.
export function initialDay(day: number): SchoolDay {
  const periods: Period[] = [{ label: 'Assembly', kind: 'Assembly', start: '08:00', end: '08:15' }];
  let start = 495;
  const at = (minutes: number) =>
    String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
  for (let n = 1; n <= (day === 4 ? 5 : 7); n++) {
    if (n === 5) {
      periods.push({ label: 'Break', kind: 'Break', start: at(start), end: at(start + 20) });
      start += 20;
    }
    periods.push({ label: 'Period ' + n, kind: 'Lesson', start: at(start), end: at(start + 40) });
    start += 40;
  }
  const close = day === 4 ? '12:00' : '13:30';
  periods.push({ label: 'Dismissal', kind: 'Dismissal', start: at(start), end: close });
  return { day, open: '08:00', close, periods };
}
export function initialWeek(season: Season): Week {
  return { season, minimum: 20, maximum: 32, days: [0, 1, 2, 3, 4, 5].map(initialDay), lessons: [] };
}
