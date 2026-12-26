import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyERPState } from '../data/emptyState.ts';
import type { User } from '../types/erp.ts';
import { changeTimetable, visibleTimetables, checkedWeek } from './timetable.ts';
import {
  initialWeek,
  programme,
  legacyToday,
  lessonsOn,
  weekDate,
  weeklyLoad,
  pakistanClock,
  type Lesson,
} from '../utils/timetable.ts';

const admin = { role: 'Admin', permissions: ['ALL_MODULES'] } as User;
const monday = '2026-12-21';
function setup() {
  const s = createEmptyERPState();
  s.schoolSettings.currentAcademicYearId = 'Y';
  s.academicYears = [
    {
      id: 'Y',
      name: 'Year',
      isCurrent: true,
      status: 'Active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    },
  ];
  for (const id of ['A', 'B', 'C']) {
    s.users.push({ id, fullName: 'Teacher ' + id, status: 'Active', role: 'Teacher' } as User);
    s.teacherProfiles.push({ userId: id } as (typeof s.teacherProfiles)[number]);
    s.sections.push({ id, name: id, classId: '10', capacity: 40, classTeacherId: '', room: id });
    s.teacherAssignments.push({
      id,
      classId: '10',
      academicYearId: 'Y',
      teacherId: id,
      subjectId: 'subject',
      sectionId: id,
      scheduleSlot: '',
    });
  }
  s.classes.push({
    id: '10',
    name: 'Grade 10',
    gradeLevel: 10,
    status: 'Active',
    academicYearId: 'Y',
    roomNumber: '',
    capacity: 100,
  });
  s.subjects.push({
    id: 'subject',
    name: 'Maths',
    code: 'M',
    department: '',
    maxMarks: 100,
    passMarks: 40,
    isElective: false,
    status: 'Active',
  });
  s.studentProfiles.push({ sectionId: 'A', userId: 'student' } as (typeof s.studentProfiles)[number]);
  const week = initialWeek('Regular');
  week.lessons = ['A', 'B'].map(
    (id) =>
      ({ sectionId: id, day: 0, slot: 1, assignmentId: id, teacherId: id, room: 'Room ' + id }) as Lesson
  );
  const apply = (operation: string, extra: Record<string, unknown> = {}, actor = admin) =>
    changeTimetable(
      s,
      actor,
      {
        operation,
        yearId: 'Y',
        revision: programme(s)?.revision ?? 0,
        season: week.season,
        week,
        ...extra,
      },
      monday
    );
  const publish = () => {
    apply('draft');
    apply('publish');
  };
  const cover = { date: monday, sectionId: 'A', slot: 1, teacherId: 'C' };
  return { s, week, apply, publish, cover };
}
test('academic managers edit, read-only admins only see the published week', () => {
  const { s, apply } = setup();
  const manager = { role: 'Admin', moduleAccess: { academics: 'manage' } } as User;
  const viewer = { role: 'Admin', moduleAccess: { academics: 'view' } } as User;
  for (const u of [viewer, s.users[0], { role: 'Student' } as User])
    assert.throws(() => apply('draft', {}, u), /access/);
  apply('draft', {}, manager);
  assert.deepEqual(visibleTimetables(s, viewer), []);
  apply('publish', {}, manager);
  assert.deepEqual(visibleTimetables(s, viewer)?.[0].drafts, []);
  assert.deepEqual(visibleTimetables(s, { role: 'Admin' } as User), []);
});
test('slot times must be ordered, non-overlapping and inside open hours', () => {
  const { s, week } = setup();
  for (const start of ['06:00', '08:14', '09:59', '28:00', '9:30']) {
    week.days[0].periods[1].start = start;
    assert.throws(() => checkedWeek(s, week), /periods/);
  }
});
test('closed days, assemblies, breaks and dismissal cannot host lessons', () => {
  const { s, week } = setup();
  for (const [day, slot] of [
    [6, 1],
    [0, 0],
    [0, 5],
    [4, 7],
    [4, 9],
  ]) {
    Object.assign(week.lessons[0], { day, slot });
    assert.throws(() => checkedWeek(s, week), /teaching/);
  }
});
test('conflicts cover section, teacher and normalized rooms', () => {
  const { s, week } = setup();
  week.lessons[1].room = '  ROOM   a ';
  assert.throws(() => checkedWeek(s, week), /Room conflict/);
  week.lessons[1] = { ...week.lessons[0], room: 'Elsewhere' };
  assert.throws(() => checkedWeek(s, week), /Section conflict/);
  week.lessons[1].assignmentId = 'B';
  week.lessons[1].sectionId = 'B';
  s.teacherAssignments[1].teacherId = 'A';
  assert.throws(() => checkedWeek(s, week), /Teacher conflict/);
  week.lessons[1].slot = 2;
  assert.equal(checkedWeek(s, week).lessons.length, 2);
});
test('server ignores fake labels and rejects changed assignment, archived class and wrong year', () => {
  const { s, week } = setup();
  week.lessons[0].teacher = 'Fake';
  assert.equal(checkedWeek(s, week).lessons[0].teacher, 'Teacher A');
  s.teacherAssignments[0].teacherId = 'B';
  assert.throws(() => checkedWeek(s, week), /changed/);
  s.teacherAssignments[0].teacherId = 'A';
  s.classes[0].status = 'Archived';
  assert.throws(() => checkedWeek(s, week), /active/);
  s.classes[0].status = 'Active';
  s.classes[0].academicYearId = 'other';
  assert.throws(() => checkedWeek(s, week), /active/);
});
test('draft and year isolation, stale revision protection, private student and teacher views', () => {
  const { s, apply, publish, week } = setup();
  publish();
  const viewer = { id: 'student', role: 'Student' } as User;
  assert.throws(() => apply('draft', { revision: 0 }), /changed/);
  week.lessons[0].room = 'Draft only';
  week.season = 'Summer';
  apply('draft');
  for (const u of [viewer, s.users[0]]) {
    const view = visibleTimetables(s, u)![0];
    assert.equal(view.published?.lessons.length, 1);
    assert.equal(view.published?.lessons[0].room, 'Room A');
    assert.equal(view.drafts.length, 0);
  }
  assert.equal(programme(s)?.drafts.length, 2);
  s.studentProfiles[0].sectionId = 'B';
  assert.equal(visibleTimetables(s, viewer)![0].published?.lessons[0].room, 'Room B');
  s.schoolSettings.currentAcademicYearId = 'other';
  assert.deepEqual(visibleTimetables(s, viewer), []);
});
test('one-day substitution changes only the chosen date, not additional sections or regular staff access', () => {
  const { s, apply, publish, cover } = setup();
  publish();
  apply('cover', cover);
  assert.deepEqual(s.notifications.map((n) => n.userId).sort(), ['A', 'C']);
  const incoming = visibleTimetables(s, s.users[2])![0];
  assert.equal(incoming.published?.lessons.length, 0);
  assert.equal(lessonsOn(incoming, monday)[0].teacherId, 'C');
  assert.equal(lessonsOn(incoming, '2026-12-28').length, 0);
  assert.equal(lessonsOn(programme(s)!, '2026-12-28')[0].teacherId, 'A');
  assert.equal(visibleTimetables(s, s.users[1])![0].covers.length, 0);
  apply('cancel', cover);
  assert.equal(s.notifications.length, 4);
  assert.equal(programme(s)?.covers.length, 0);
});
test('invalid, duplicate, out-of-year and busy substitutions have no side effects', () => {
  const { s, apply, publish, cover } = setup();
  publish();
  for (const x of [
    { date: '2026-12-20' },
    { date: '2026-02-31' },
    { date: '2027-01-04' },
    { slot: 0 },
    { teacherId: 'B' },
    { teacherId: 'A' },
  ]) {
    assert.throws(() => apply('cover', { ...cover, ...x }));
  }
  assert.equal(s.notifications.length, 0);
  apply('cover', cover);
  assert.throws(() => apply('cover', cover), /Cancel/);
  assert.throws(() => apply('cover', { ...cover, sectionId: 'B' }), /conflict/);
  assert.equal(s.notifications.length, 2);
});
test('moving an upcoming substitution requires cancellation before publishing', () => {
  const { apply, publish, cover, week, s } = setup();
  publish();
  apply('cover', cover);
  week.lessons[0].slot = 3;
  apply('draft');
  assert.throws(() => apply('publish'), /Cancel/);
  assert.equal(programme(s)?.published?.lessons[0].slot, 1);
});
test('Pakistan clock and multi-day legacy schedules work across midnight and week boundaries', () => {
  const schedule = 'Mon / Wed / Fri · 09:00 AM';
  assert.deepEqual(
    weekdaysForTest().map((date) => legacyToday(schedule, date)),
    [true, false, true, false, true, false, false]
  );
  function weekdaysForTest() {
    return Array.from({ length: 7 }, (_, i) => weekDate('2026-12-27', i));
  }
  assert.equal(pakistanClock(new Date('2026-12-20T19:00:00Z')), '00:00');
  assert.equal(weekDate('2027-01-01', 0), '2026-12-28');
});
test('weekly workload uses inclusive limits and counts scheduled classes only', () => {
  const { week } = setup();
  week.minimum = week.maximum = 1;
  assert.equal(weeklyLoad(week, 'A').status, 'Normal');
  assert.equal(weeklyLoad(week, 'C').status, 'Underloaded');
  week.lessons.push({ ...week.lessons[0], day: 1 });
  assert.equal(weeklyLoad(week, 'A').status, 'Overloaded');
});

import { generateWeek } from '../utils/generateWeek.ts';
import { currentCourses, targetErrors, roomKey } from '../utils/planning.ts';

function sample() {
  const { s, week, apply } = setup();
  week.lessons[0].locked = true;
  const courses = currentCourses(s);
  const rules = {
    targets: courses.map((c) => ({
      assignmentId: c.assignmentId,
      teacherId: c.teacherId,
      room: 'Shared lab',
      count: 5,
    })),
    blocks: [{ teacherId: 'A', day: 1, start: '08:00', end: '15:00' }],
  };
  const input = { week, rules, courses, covers: [], publishedDays: [] };
  return { s, apply, input };
}
test('preview respects availability, locks, rooms, teacher load and exact targets without writing', () => {
  const { s, apply, input } = sample();
  const before = structuredClone(input);
  const result = generateWeek(input);
  assert.deepEqual(input, before);
  assert.ok('week' in result);
  const { week } = result;
  assert.deepEqual(targetErrors(week, input.courses), []);
  assert.equal(week.lessons.length, 15);
  assert.deepEqual(week.lessons[0], input.week.lessons[0]);
  const a = week.lessons.filter((l) => l.teacherId === 'A');
  assert.equal(new Set(a.map((l) => l.day)).size, 5);
  assert.ok(!a.some((l) => l.day === 1));
  apply('generate', { week });
  assert.equal(programme(s)?.published, undefined);
  apply('publish');
  for (const user of [
    ...s.users,
    { role: 'Student', id: 'student' } as User,
    { role: 'Admin', moduleAccess: { academics: 'view' } } as User,
  ]) {
    const view = visibleTimetables(s, user)?.[0];
    assert.ok(view?.published);
    assert.ok(!view.published.planning && !view.published.lessons.some((l) => l.locked));
    assert.deepEqual(view.drafts, []);
  }
});
test('capacity and locked time conflicts never yield partial drafts', () => {
  const { input } = sample();
  input.rules.targets[0].count = 39;
  assert.ok('error' in generateWeek(input));
  input.rules.targets[0].count = 5;
  input.rules.blocks[0].day = 0;
  assert.ok('error' in generateWeek(input));
  input.rules.blocks = [];
  for (const t of input.rules.targets) t.count = 20;
  assert.ok('error' in generateWeek(input));
});
test('server protects locks, requires explicit unlock and blocks incomplete publication', () => {
  const { input, apply } = sample();
  const week = { ...input.week, planning: input.rules };
  apply('draft', { week });
  assert.throws(() => apply('generate', { week }), /needs/);
  assert.throws(() => apply('publish'), /needs/);
  assert.throws(() => apply('draft', { week: { ...week, lessons: [] } }), /Unlock/);
  apply('unlock', { day: 0, slot: 1, sectionId: 'A' });
  apply('draft', { week: { ...week, lessons: [] } });
});
test('server rejects invalid targets, inactive teachers and unavailable periods', () => {
  const { input, s } = sample();
  const week = { ...input.week, planning: input.rules };
  const t = input.rules.targets[0];
  for (const count of [0, -1, 3.2, 211]) {
    t.count = count;
    assert.throws(() => checkedWeek(s, week), /weekly/);
  }
  t.count = 5;
  input.rules.blocks[0].day = 0;
  assert.throws(() => checkedWeek(s, week), /unavailable/);
  input.rules.blocks[0].end = '08:15';
  checkedWeek(s, week);
  input.rules.targets.push(t);
  assert.throws(() => checkedWeek(s, week), /repeated/);
  input.rules.targets.pop();
  s.users[0].status = 'Inactive' as User['status'];
  assert.throws(() => checkedWeek(s, week), /assignment/);
});
test('upcoming cover is protected and unavailable substitutes are refused', () => {
  const { s, week, cover, apply } = setup();
  week.planning = { targets: [], blocks: [{ teacherId: 'C', day: 0, start: '08:10', end: '08:20' }] };
  apply('draft');
  apply('publish');
  assert.throws(() => apply('cover', cover), /unavailable/);
  week.planning.blocks = [];
  apply('draft');
  apply('publish');
  apply('cover', cover);
  const courses = currentCourses(s);
  const result = generateWeek({
    week,
    courses,
    covers: programme(s)!.covers,
    publishedDays: week.days,
    rules: { blocks: [], targets: courses.map((c) => ({ ...c, count: 5 })) },
  });
  assert.ok('week' in result);
  assert.ok(result.week.lessons.some((l) => l.assignmentId === 'A' && l.day === 0 && l.slot === 1));
  assert.ok(!result.week.lessons.some((l) => l.teacherId === 'C' && l.day === 0 && l.slot === 1));
});
test('fully booked multi-section weeks have no repeated teacher, room or section', () => {
  const week = initialWeek('Regular');
  const courses = Array.from({ length: 80 }, (_, i) => ({
    assignmentId: 'a' + i,
    sectionId: 's' + Math.floor(i / 8),
    teacherId: 't' + ((Math.floor(i / 8) + (i % 8)) % 10),
    room: 'r' + Math.floor(i / 8),
    teacher: 'T',
    group: 'G',
    subject: 'M',
  }));
  const result = generateWeek({
    week,
    courses,
    covers: [],
    publishedDays: [],
    rules: { blocks: [], targets: courses.map((c) => ({ ...c, count: 5 })) },
  });
  assert.ok('week' in result);
  assert.equal(result.week.lessons.length, 400);
  assert.deepEqual(targetErrors(result.week, courses), []);
  for (const key of ['teacherId', 'sectionId', 'room'] as const) {
    assert.equal(
      new Set(result.week.lessons.map((l) => [l.day, l.slot, roomKey(l[key])].join('/'))).size,
      400
    );
  }
});
