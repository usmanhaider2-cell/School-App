import React, { useEffect, useState } from 'react';
import { useERP } from '../../context/ERPContext.tsx';
import { getPakistanDate } from '../../utils/localization.ts';
import { interval, lessonsOn, pakistanClock, programme, weekday } from '../../utils/timetable.ts';

export function usePakistanTime() {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 15000);
    return () => clearInterval(timer);
  }, []);
  return { today: getPakistanDate(), now: pakistanClock() };
}

export function TodaySchedule({ open }: { open?: () => void }) {
  const { state, currentUser: user } = useERP();
  const { today, now } = usePakistanTime();
  const plan = programme(state);
  if (!plan?.published || !user) return null;
  const day = plan.published.days.find((d) => d.day === weekday(today));
  const lessons = lessonsOn(plan, today).filter((l) => user.role !== 'Teacher' || l.teacherId === user.id);
  const next = day && lessons.find((l) => day.periods[l.slot].start > now);
  return (
    <section className="ui-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-semibold">Today’s Schedule</h2>
        {open && (
          <button className="text-sm font-semibold underline" onClick={open}>
            Weekly timetable
          </button>
        )}
      </div>
      {!day ? (
        <p className="text-sm">No school periods today.</p>
      ) : (
        <div className="grid md:grid-cols-2 gap-2">
          {day.periods.map((p, i) => {
            const lesson = lessons.find((l) => l.slot === i);
            const current = p.start <= now && now < p.end;
            return (
              <div
                key={i}
                className={
                  'p-3 rounded-xl text-sm border ' +
                  (current
                    ? 'bg-emerald-50 text-emerald-950 border-emerald-600'
                    : 'border-slate-200 dark:border-slate-700')
                }
              >
                <div className="text-xs mb-1">
                  {p.label} · {interval(p)}{' '}
                  <strong>
                    {current
                      ? ' · Current'
                      : p.end <= now
                        ? ' · Completed'
                        : next?.slot === i
                          ? ' · Next class'
                          : ' · Upcoming'}
                  </strong>
                </div>
                {lesson ? (
                  <strong>
                    {lesson.subject} · {user.role === 'Teacher' ? lesson.group : lesson.teacher} ·{' '}
                    {lesson.room}
                  </strong>
                ) : p.kind === 'Lesson' ? (
                  'Free period'
                ) : (
                  p.kind
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
