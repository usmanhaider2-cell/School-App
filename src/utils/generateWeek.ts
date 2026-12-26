import { cellKey, roomKey, unavailable, type Course } from './planning.ts';
import { weekdays, type Week, type Cover, type Lesson, type Planning } from './timetable.ts';

export interface GenerationInput {
  week: Week;
  rules: Planning;
  courses: Course[];
  // Only upcoming cover in the current academic year.
  covers: Cover[];
  publishedDays: Week['days'];
}

export type GenerationResult = { week: Week; fixed: number } | { error: string };

const teacherKey = (id: string) => 'T' + id;
const resources = (l: Pick<Lesson, 'teacherId' | 'sectionId' | 'room'>) => [
  teacherKey(l.teacherId),
  'S' + l.sectionId,
  'R' + roomKey(l.room),
];
const indexOf = (day: number, slot: number) => day * 30 + slot;
const location = (l: Lesson) => weekdays[l.day] + ' · ' + l.group + ' · ' + l.subject;

export function generateWeek(input: GenerationInput): GenerationResult {
  const { week, rules, courses, covers, publishedDays } = input;
  const slots = week.days.flatMap((d) =>
    d.periods.flatMap((p, slot) =>
      p.kind === 'Lesson' ? [{ day: d.day, slot, id: indexOf(d.day, slot), period: p }] : []
    )
  );
  const byId = new Map(courses.map((c) => [c.assignmentId, c]));
  const targets = new Map(rules.targets.map((t) => [t.assignmentId, t]));
  if (!targets.size) return { error: 'Enter a weekly period count for at least one subject.' };
  if (!slots.length) return { error: 'Add teaching periods in School timings first.' };
  if (!rules.blocks.every((b) => b.start && b.end && b.start < b.end))
    return { error: 'Check teacher availability times.' };

  // Keep manual courses outside the requested set, and every locked lesson.
  const fixed = week.lessons.filter((l) => l.locked || !targets.has(l.assignmentId));
  const held = new Map(fixed.map((l) => [cellKey(l), l]));
  const reserved = new Map<string, Set<number>>();
  for (const c of covers) {
    const l = c.lesson;
    const k = cellKey(l);
    const current = held.get(k);
    const p = week.days.find((d) => d.day === l.day)?.periods[l.slot];
    const old = publishedDays.find((d) => d.day === l.day)?.periods[l.slot];
    if (
      !p ||
      p.kind !== 'Lesson' ||
      p.start !== old?.start ||
      p.end !== old.end ||
      (current && (current.assignmentId !== l.assignmentId || current.room !== l.room)) ||
      unavailable(rules.blocks, c.teacherId, l.day, p)
    ) {
      return {
        error:
          'Review the substitution on ' +
          c.date +
          ' before generating. Its time, room and teachers must stay available.',
      };
    }
    if (!current) {
      if (!targets.has(l.assignmentId))
        return {
          error:
            'Keep the lesson covered on ' + c.date + ' in the draft or include its subject in the targets.',
        };
      const kept = { ...l, locked: false };
      held.set(k, kept);
      fixed.push(kept);
    }
    const key = teacherKey(c.teacherId);
    if (!reserved.has(key)) reserved.set(key, new Set());
    reserved.get(key)!.add(indexOf(l.day, l.slot));
  }
  if (fixed.length !== held.size) return { error: 'Two fixed lessons share a section period.' };

  const free = new Map<string, Set<number>>();
  const used = new Map<string, number[]>();
  const fixedCount = new Map<string, number>();
  const teacherSlots = new Map<string, typeof slots>();
  function available(id: string) {
    if (!teacherSlots.has(id)) {
      const blocks = rules.blocks.filter((b) => b.teacherId === id);
      teacherSlots.set(
        id,
        slots.filter((s) => !unavailable(blocks, id, s.day, s.period))
      );
    }
    return teacherSlots.get(id)!;
  }
  function init(key: string) {
    if (free.has(key)) return;
    const possible = key.startsWith('T') ? available(key.slice(1)) : slots;
    free.set(key, new Set(possible.map((s) => s.id).filter((i) => !reserved.get(key)?.has(i))));
    used.set(key, Array(7).fill(0));
  }
  for (const l of fixed) {
    const course = byId.get(l.assignmentId);
    if (!course || course.teacherId !== l.teacherId || course.sectionId !== l.sectionId)
      return { error: location(l) + ' has an outdated assignment. Review this lesson in Weekly timetable.' };
    const keys = resources(l);
    for (const key of keys) {
      init(key);
      if (!free.get(key)!.delete(indexOf(l.day, l.slot)))
        return {
          error:
            location(l) +
            ' is fixed but conflicts with availability, cover or another lesson. Review the period or unlock it.',
        };
      used.get(key)![l.day]++;
    }
    fixedCount.set(l.assignmentId, (fixedCount.get(l.assignmentId) ?? 0) + 1);
  }
  const demand = new Map<string, number>();
  const names = new Map<string, string>();
  const jobs: { course: Course; keys: string[]; count: number; perDay: number[]; options: typeof slots }[] =
    [];
  let total = fixed.length;
  for (const target of rules.targets) {
    const c = byId.get(target.assignmentId);
    if (!c || target.teacherId !== c.teacherId)
      return { error: 'A teacher assignment changed. Review the weekly targets.' };
    const label = c.group + ' · ' + c.subject;
    if (!Number.isInteger(target.count) || target.count < 1 || target.count > slots.length)
      return { error: label + ' needs a whole number from 1 to ' + slots.length + '.' };
    const room = target.room.trim().replace(/\s+/g, ' ');
    if (!room || room.length > 60) return { error: 'Enter a room for ' + label + '.' };
    const count = target.count - (fixedCount.get(c.assignmentId) ?? 0);
    if (count < 0) return { error: label + ' has more locked or covered periods than requested.' };
    total += count;
    if (total > 5000) return { error: 'The timetable exceeds 5,000 lessons. Reduce weekly targets.' };
    if (!count) continue;
    const course = { ...c, room };
    const keys = resources(course);
    keys.forEach((key, i) => {
      init(key);
      demand.set(key, (demand.get(key) ?? 0) + count);
      names.set(key, [c.teacher, c.group, 'Room ' + room][i]);
    });
    const options = available(c.teacherId).filter((s) => keys.every((k) => free.get(k)!.has(s.id)));
    if (options.length < count)
      return {
        error:
          label +
          ' · ' +
          c.teacher +
          ' needs ' +
          count +
          ' more periods but only ' +
          options.length +
          ' fit the teacher, section and room.',
      };
    const perDay = Array(7).fill(0);
    for (const l of fixed) if (l.assignmentId === c.assignmentId) perDay[l.day]++;
    jobs.push({ course, keys, count, perDay, options });
  }
  for (const [key, count] of demand) {
    const capacity = free.get(key)!.size;
    if (count > capacity)
      return {
        error: names.get(key) + ' needs ' + count + ' more periods but only ' + capacity + ' are free.',
      };
  }

  // Bounded, deterministic retries. Schedule tight resources first, one lesson per
  // course each round. Scores spread a subject and the teacher's load across days.
  let seed = 17;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  let budget = 8_000_000;
  let obstacle = '';
  attempts: for (let attempt = 0; attempt < 48 && budget > 0; attempt++) {
    const open = new Map([...free].map(([k, v]) => [k, new Set(v)]));
    const loads = new Map([...used].map(([k, v]) => [k, [...v]]));
    const result = [...fixed];
    let left = jobs.map((j) => ({ ...j, perDay: [...j.perDay], rank: 0 }));
    const booked = new Map<string, Map<number, Lesson>>();
    for (const k of free.keys()) booked.set(k, new Map());
    const subjectDays = new Map(left.map((j) => [j.course.assignmentId, j.perDay]));
    function mark(l: Lesson, place: boolean) {
      const id = indexOf(l.day, l.slot);
      for (const k of resources(l)) {
        if (place) {
          open.get(k)!.delete(id);
          booked.get(k)!.set(id, l);
        } else {
          open.get(k)!.add(id);
          booked.get(k)!.delete(id);
        }
        loads.get(k)![l.day] += place ? 1 : -1;
      }
      subjectDays.get(l.assignmentId)![l.day] += place ? 1 : -1;
    }
    // Exchange a connected set of lessons between two periods. Only generated
    // lessons can move. Check every destination before committing the exchange.
    function repair(keys: string[], options: typeof slots) {
      for (const dest of options) {
        const conflicts = keys.map((k) => booked.get(k)!.get(dest.id)).filter((l): l is Lesson => !!l);
        if (!conflicts.length) return dest;
        if (conflicts.length === keys.length) continue;
        pairs: for (const other of slots) {
          if (--budget < 0) return;
          if (other.id === dest.id) continue;
          const moving = new Map<Lesson, typeof dest>();
          for (const l of conflicts) moving.set(l, other);
          for (const [lesson, to] of moving) {
            if (--budget < 0) return;
            for (const k of resources(lesson)) {
              if (!free.get(k)!.has(to.id) || (to === dest && keys.includes(k))) continue pairs;
              const hit = booked.get(k)!.get(to.id);
              if (hit) moving.set(hit, to === dest ? other : dest);
            }
          }
          for (const l of moving.keys()) mark(l, false);
          for (const [l, to] of moving) {
            l.day = to.day;
            l.slot = to.slot;
            mark(l, true);
          }
          return dest;
        }
      }
    }
    while (left.length) {
      for (const j of left) {
        budget -= j.options.length;
        const availableCount = j.options.filter((s) => j.keys.every((k) => open.get(k)!.has(s.id))).length;
        const pressure = Math.max(...j.keys.map((k) => demand.get(k)! / free.get(k)!.size));
        j.rank =
          (availableCount - j.count) / j.options.length - pressure + random() * (attempt === 0 ? 0.001 : 0.7);
      }
      left.sort((a, b) => a.rank - b.rank);
      for (const j of left) {
        const [teacher, section] = j.keys;
        let best: (typeof slots)[number] | undefined;
        let score = Infinity;
        for (const s of j.options) {
          if (!j.keys.every((k) => open.get(k)!.has(s.id))) continue;
          const cost =
            j.perDay[s.day] * 100 +
            loads.get(teacher)![s.day] * 8 +
            loads.get(section)![s.day] * 5 +
            s.slot * 0.08 +
            random() * (attempt === 0 ? 0.07 : attempt < 8 ? 3 : 28);
          if (cost < score) {
            score = cost;
            best = s;
          }
        }
        best ??= repair(j.keys, j.options);
        if (!best) {
          obstacle = j.course.group + ' · ' + j.course.subject + ' · ' + j.course.teacher;
          continue attempts;
        }
        const lesson = { ...j.course, day: best.day, slot: best.slot };
        mark(lesson, true);
        j.count--;
        result.push(lesson);
      }
      left = left.filter((j) => j.count > 0);
    }
    return { week: { ...week, lessons: result, planning: rules }, fixed: fixed.length };
  }
  return {
    error:
      'No complete week found within the search limit. Last conflict near ' +
      obstacle +
      '. Try another room, unlock a period or adjust availability.',
  };
}
