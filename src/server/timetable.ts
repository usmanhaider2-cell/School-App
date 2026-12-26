import { currentCourses, preservesLocks, roomKey, targetErrors, unavailable } from '../utils/planning.ts';
import { randomUUID } from 'node:crypto';
import type { ERPDatabaseState as State, User } from '../types/erp.ts';
import { activePeriod, validDay } from '../utils/academicCalendar.ts';
import { canAccessAdminModule } from '../utils/adminPermissions.ts';
import { getPakistanDate } from '../utils/localization.ts';
import {
  kinds,
  periodOf,
  programme,
  sameCell,
  seasons,
  weekday,
  weekdays,
  type Cover,
  type Lesson,
  type Planning,
  type Programme,
  type SchoolDay,
  type Week,
} from '../utils/timetable.ts';

export class TimetableError extends Error {}
function requireValue(value: unknown, message: string): asserts value {
  if (!value) throw new TimetableError(message);
}
function label(value: unknown, field: string) {
  requireValue(
    typeof value === 'string' && value.trim() && value.length <= 60 && !/[\x00-\x1f]/.test(value),
    'Enter a ' + field + ' of 1–60 characters.'
  );
  return value.trim().replace(/\s+/g, ' ');
}
const time = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const within = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n < max;
function checkedDay(d: SchoolDay): SchoolDay {
  requireValue(
    d &&
      within(d.day, 7) &&
      time(d.open) &&
      time(d.close) &&
      d.open < d.close &&
      Array.isArray(d.periods) &&
      d.periods.length &&
      d.periods.length <= 30,
    'Check school hours and enter 1–30 periods per working day.'
  );
  let last = d.open;
  const periods = d.periods.map((p) => {
    requireValue(
      p &&
        kinds.includes(p.kind) &&
        time(p.start) &&
        time(p.end) &&
        p.start < p.end &&
        p.start >= last &&
        p.end <= d.close,
      weekdays[d.day] + ': periods must be in order, within school hours and must not overlap.'
    );
    last = p.end;
    return { label: label(p.label, 'period name'), kind: p.kind, start: p.start, end: p.end };
  });
  return { day: d.day, open: d.open, close: d.close, periods };
}

function checkedPlanning(s: State, rules: Planning, staff: Map<string, User>): Planning {
  requireValue(
    rules &&
      Array.isArray(rules.targets) &&
      rules.targets.length <= 5000 &&
      Array.isArray(rules.blocks) &&
      rules.blocks.length <= 5000,
    'Invalid generator settings.'
  );
  const courses = new Map(currentCourses(s).map((c) => [c.assignmentId, c]));
  const seen = new Set<string>();
  let total = 0;
  const targets = rules.targets.map((t) => {
    const course = courses.get(t?.assignmentId);
    requireValue(
      course && course.teacherId === t.teacherId && !seen.has(course.assignmentId),
      'A weekly target is repeated or its teacher assignment changed. Review the generator settings.'
    );
    seen.add(course.assignmentId);
    requireValue(within(t.count, 211) && t.count > 0, 'Choose 1–210 weekly periods per target.');
    total += t.count;
    return {
      assignmentId: course.assignmentId,
      teacherId: course.teacherId,
      count: t.count,
      room: label(t.room, 'room'),
    };
  });
  requireValue(total <= 5000, 'Limit weekly targets to 5,000 lessons.');
  const blocks = rules.blocks.map((b) => {
    requireValue(
      b && staff.has(b.teacherId) && within(b.day, 7) && time(b.start) && time(b.end) && b.start < b.end,
      'Check the unavailable teacher, day and time range.'
    );
    return { teacherId: b.teacherId, day: b.day, start: b.start, end: b.end };
  });
  return { targets, blocks };
}

// Derive every name and relationship from school records. Never accept client labels.
export function checkedWeek(s: State, w: Week): Week {
  const { year } = activePeriod(s);
  requireValue(
    year &&
      w &&
      seasons.includes(w.season) &&
      within(w.minimum, 211) &&
      within(w.maximum, 211) &&
      w.maximum >= w.minimum &&
      Array.isArray(w.days) &&
      w.days.length > 0 &&
      w.days.length <= 7 &&
      Array.isArray(w.lessons) &&
      w.lessons.length <= 5000,
    'Check working days and weekly workload limits.'
  );
  const days = w.days.map(checkedDay).sort((a, b) => a.day - b.day);
  requireValue(new Set(days.map((d) => d.day)).size === days.length, 'Repeated working day.');
  const staff = new Map(
    s.users.filter((u) => u.role === 'Teacher' && u.status === 'Active').map((u) => [u.id, u])
  );
  const planning = w.planning === undefined ? undefined : checkedPlanning(s, w.planning, staff);
  const links = new Map(s.teacherAssignments.map((a) => [a.id, a]));
  const occupied = new Map<string, string>();
  const lessons = w.lessons.map((l) => {
    const day = days.find((d) => d.day === l?.day);
    requireValue(
      day && within(l.slot, day.periods.length) && day.periods[l.slot].kind === 'Lesson',
      'Select a teaching period on a working day. Breaks, assembly and dismissal are reserved.'
    );
    const a = links.get(l.assignmentId);
    requireValue(
      a &&
        a.sectionId === l.sectionId &&
        a.teacherId === l.teacherId &&
        (!a.academicYearId || a.academicYearId === year.id),
      'Teaching assignment changed. Select the assigned subject and teacher again.'
    );
    const c = s.classes.find(
      (c) => c.id === a.classId && c.status === 'Active' && c.academicYearId === year.id
    );
    const section = s.sections.find((x) => x.id === a.sectionId && x.classId === a.classId);
    const subject = s.subjects.find((x) => x.id === a.subjectId && x.status === 'Active');
    const teacher = staff.get(a.teacherId);
    requireValue(
      c && section && subject && teacher,
      'Select an active teacher, class, section and subject for this year.'
    );
    requireValue(l.locked === undefined || typeof l.locked === 'boolean', 'Invalid lesson lock.');
    requireValue(
      !unavailable(planning?.blocks ?? [], teacher.id, l.day, day.periods[l.slot]),
      teacher.fullName + ' is unavailable on ' + weekdays[day.day] + ' at ' + day.periods[l.slot].start + '.'
    );
    const room = label(l.room, 'room');
    const group = c.name + ' · ' + section.name;
    const when = weekdays[day.day] + ' ' + day.periods[l.slot].start;
    // Periods are school-wide and nonoverlapping, so day + slot defines the time.
    for (const [kind, id, name] of [
      ['Section', section.id, group],
      ['Teacher', teacher.id, teacher.fullName],
      ['Room', roomKey(room), room],
    ]) {
      const key = JSON.stringify([day.day, l.slot, kind, id]);
      requireValue(
        !occupied.has(key),
        kind + ' conflict on ' + when + '. ' + name + ' already booked for ' + occupied.get(key) + '.'
      );
      occupied.set(key, group + ' · ' + subject.name);
    }
    return {
      ...(l.locked ? { locked: true } : {}),
      assignmentId: a.id,
      teacherId: teacher.id,
      teacher: teacher.fullName,
      sectionId: section.id,
      group,
      subject: subject.name,
      room,
      day: day.day,
      slot: l.slot,
    };
  });
  return {
    ...(planning ? { planning } : {}),
    days,
    lessons,
    season: w.season,
    minimum: w.minimum,
    maximum: w.maximum,
  };
}

function checkCover(
  s: State,
  w: Week,
  others: Cover[],
  date: string,
  lesson: Lesson,
  teacherId: string
): Cover {
  const t = s.users.find((u) => u.id === teacherId && u.status === 'Active' && u.role === 'Teacher');
  requireValue(
    t && teacherId !== lesson.teacherId && s.teacherProfiles.some((p) => p.userId === teacherId),
    'Choose another active teacher.'
  );
  requireValue(
    !w.lessons.some((l) => l.day === lesson.day && l.slot === lesson.slot && l.teacherId === teacherId) &&
      !others.some((c) => c.date === date && c.lesson.slot === lesson.slot && c.teacherId === teacherId),
    'Teacher conflict. This teacher already has a class or substitution at that time.'
  );
  requireValue(
    !unavailable(w.planning?.blocks ?? [], teacherId, lesson.day, periodOf(w, lesson)),
    'The substitute is unavailable at that time.'
  );
  return { date, lesson, teacherId, teacher: t.fullName };
}
function notify(s: State, c: Cover, cancel: boolean, w: Week) {
  for (const userId of [c.teacherId, c.lesson.teacherId]) {
    s.notifications.unshift({
      id: randomUUID(),
      userId,
      category: 'Announcement',
      isRead: false,
      linkTab: 'timetable',
      title: cancel ? 'Substitution cancelled' : 'Substitution scheduled',
      message: [
        c.date,
        periodOf(w, c.lesson).start,
        c.lesson.group,
        c.lesson.subject,
        c.lesson.room,
        cancel ? 'Regular teacher: ' + c.lesson.teacher : 'Cover: ' + c.teacher,
      ].join(' · '),
      createdAt: new Date().toISOString(),
    });
  }
}

export function changeTimetable(
  s: State,
  user: User,
  input: Record<string, unknown>,
  today = getPakistanDate()
) {
  requireValue(canAccessAdminModule(user, 'academics', 'manage'), 'Academic management access required.');
  requireValue(
    s.timetables !== null,
    'Run database/timetable-phase1.sql in the school database before saving.'
  );
  const { year } = activePeriod(s);
  requireValue(year && input.yearId === year.id, 'Select the current academic year and refresh.');
  const old = programme(s);
  requireValue(input.revision === (old?.revision ?? 0), 'Timetable changed. Refresh before editing again.');
  const plan: Programme = {
    yearId: year.id,
    drafts: [],
    covers: [],
    ...old,
    revision: (old?.revision ?? 0) + 1,
  };
  const { operation } = input;
  let details = '';
  if (operation === 'unlock') {
    const draft = plan.drafts.find((d) => d.season === input.season);
    const match = draft?.lessons.find(
      (l) => l.locked && l.sectionId === input.sectionId && l.day === input.day && l.slot === input.slot
    );
    requireValue(draft && match, 'Select a locked draft lesson.');
    const lessons = draft.lessons.map((l) => (l === match ? { ...l, locked: false } : l));
    plan.drafts = plan.drafts.map((d) => (d === draft ? { ...draft, lessons } : d));
    details = draft.season + ' · ' + match.group + ' · ' + match.subject;
  } else if (operation === 'draft' || operation === 'generate') {
    const week = checkedWeek(s, input.week as Week);
    const previous = plan.drafts.find((d) => d.season === week.season);
    requireValue(
      !previous || preservesLocks(previous, week),
      'Unlock the affected lesson before changing its time, room or assignment.'
    );
    if (operation === 'generate') {
      requireValue(week.planning?.targets.length, 'Set weekly targets before generating.');
      const issues = targetErrors(week, currentCourses(s));
      requireValue(!issues.length, issues[0]);
    }
    plan.drafts = [...plan.drafts.filter((d) => d.season !== week.season), week];
    details = week.season + ' · ' + week.lessons.length + ' lessons';
  } else if (operation === 'publish') {
    const draft = plan.drafts.find((d) => d.season === input.season);
    requireValue(draft, 'Save a draft first.');
    const w = checkedWeek(s, draft);
    const issues = targetErrors(w, currentCourses(s));
    requireValue(!issues.length, issues[0] + ' Review your targets in Generator.');
    requireValue(w.lessons.length || input.confirmEmpty === true, 'Confirm publishing an empty timetable.');
    const covers: Cover[] = [];
    for (const c of plan.covers.filter((c) => c.date >= today)) {
      const next = w.lessons.find((l) => sameCell(c.lesson, l));
      const before = periodOf(plan.published!, c.lesson);
      requireValue(
        next &&
          next.assignmentId === c.lesson.assignmentId &&
          next.teacherId === c.lesson.teacherId &&
          next.room === c.lesson.room &&
          periodOf(w, next).start === before.start &&
          periodOf(w, next).end === before.end,
        'Cancel the substitution for ' + c.date + ' before moving or changing its lesson.'
      );
      covers.push(checkCover(s, w, covers, c.date, next, c.teacherId));
    }
    plan.published = w;
    plan.covers = covers;
    plan.publishedAt = new Date().toISOString();
    details = w.season + ' · ' + w.lessons.length + ' lessons';
  } else {
    const { date, sectionId, slot } = input;
    const w = plan.published;
    requireValue(
      w && validDay(date) && date >= today && date >= year.startDate && date <= year.endDate,
      'Choose today or a future date within the published academic year.'
    );
    const lesson = w.lessons.find(
      (l) => l.day === weekday(date) && l.slot === slot && l.sectionId === sectionId
    );
    requireValue(lesson, 'Choose a published lesson for this date.');
    const existing = plan.covers.find((c) => c.date === date && sameCell(c.lesson, lesson));
    if (operation === 'cancel') {
      requireValue(existing, 'No substitution exists for this lesson.');
      plan.covers = plan.covers.filter((c) => c !== existing);
      notify(s, existing, true, w);
      details = existing.teacher;
    } else {
      requireValue(
        operation === 'cover' && !existing,
        'Cancel the existing substitution before assigning another.'
      );
      const c = checkCover(s, w, plan.covers, date, lesson, input.teacherId as string);
      plan.covers = [...plan.covers, c];
      notify(s, c, false, w);
      details = c.teacher;
    }
    details +=
      ' · ' + date + ' · ' + lesson.group + ' · ' + lesson.subject + ' · ' + periodOf(w, lesson).start;
  }
  s.timetables = [...(s.timetables ?? []).filter((p) => p.yearId !== year.id), plan];
  return details;
}

// Availability and draft locks belong to academic managers only.
function publicLesson({ locked, ...lesson }: Lesson): Lesson {
  return lesson;
}
function publicWeek({ planning, ...week }: Week): Week {
  return { ...week, lessons: week.lessons.map(publicLesson) };
}
const publicCover = (c: Cover) => ({ ...c, lesson: publicLesson(c.lesson) });

export function visibleTimetables(s: State, user: User): Programme[] | null {
  const plan = programme(s);
  if (user.role === 'Admin') {
    if (!canAccessAdminModule(user, 'academics')) return [];
    if (s.timetables === null) return null;
    if (canAccessAdminModule(user, 'academics', 'manage')) return plan ? [plan] : [];
    return plan?.published
      ? [{ ...plan, drafts: [], published: publicWeek(plan.published), covers: plan.covers.map(publicCover) }]
      : [];
  }
  if (!plan?.published) return [];
  const profile = s.studentProfiles.find((p) => p.userId === user.id);
  if (user.role === 'Student' && !profile?.sectionId) return [];
  const mine = (l: Lesson) =>
    user.role === 'Teacher' ? l.teacherId === user.id : l.sectionId === profile?.sectionId;
  const published = publicWeek({ ...plan.published, lessons: plan.published.lessons.filter(mine) });
  const covers = plan.covers.filter(
    (c) => mine(c.lesson) || (user.role === 'Teacher' && c.teacherId === user.id)
  );
  return [{ ...plan, drafts: [], published, covers: covers.map(publicCover) }];
}
