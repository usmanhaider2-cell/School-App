# Weekly timetables

## Install

This change builds on commit `e61c2d2`. It adds no npm dependencies. Demo mode (`npm run dev`) is isolated and changes reset when its process stops.

For an existing PostgreSQL school, use the database owner's SQL editor to apply **only** `database/timetable-phase1.sql` before saving a timetable in School mode. It adds one JSONB column with an empty array default to the existing school row. It preserves existing settings and row-level security. Schedule this short ALTER TABLE outside busy hours. Keep the schools table server-only. Do not run the entire schema on an existing school. Fresh installations already include the column.

Verify the migration without reading private school data.

```sql
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'schools'
  AND column_name = 'weekly_plans';
```

Expect one row with weekly_plans, jsonb and NO. Before the migration the existing portals can still load, but the server rejects timetable saves. If reverting the app, retain the column and its data. Use the regular PostgreSQL backup procedure to protect published schedules and drafts.

## Set up a school week

1. Under Settings, select a current academic year. Link each active class to that year. Assign a subject teacher to each section in Classes & Subjects.
2. Open Timetable with full access or Classes & Subjects management permission. Choose Draft and a schedule (Regular, Summer or Winter). School timings has separate working hours and periods for each day. Review the starting hours, including Friday, set the weekly load limits, then save. The copy option replaces hours on other enabled days that have no lessons. Save before leaving the timings tab.
3. Choose Weekly timetable, Class and the section. Select a teaching cell, pick the subject and assigned teacher, and enter the room. Each successful save updates a private draft. Period times are shared across sections. Only teaching periods accept lessons. Class, teacher and room collisions are blocked. Use Workload for regular weekly period counts. The limits are advisory.
4. Check Teacher and Master views before publishing. **Publish replaces the entire school's active week**, including sections with no lessons. The confirmation shows the section count. Seasons switch manually at publication. Use Copy published week to start an unused season. Clear draft lessons affects that season only.
5. Use Substitutes on a published week for a dated replacement. Availability reflects lessons and recorded cover. Both teachers receive an in-app notification. Cover does not grant attendance, marks or student access. Cancel upcoming cover before moving the affected lesson. To change the underlying assigned teacher, remove the affected lessons and publish first, then reassign and reschedule.

A view-only academic administrator can inspect and print published schedules. Students see their enrolled section. Teachers see their assigned periods and dated cover. The dashboard and timetable use Asia/Karachi time. Student and teacher views refresh on timetable entry, on returning to the visible tab and about once per minute while either screen is visible. Refresh manually after a network interruption. Completed means the period end has passed.

For printing, open the weekly view and select Print / Save PDF. Choose the week for dated cover. The school master, teacher and section prints use A4 landscape with a signature line. Large schedules may need multiple sheets. The week selector projects the current published pattern onto a date. It is not a historical archive. Old free-text schedule hints remain available until first publication. They do not reserve rooms or periods.

If a different administrator saved changes first, refresh and review their version before re-entering your change. Keep published assignments current when a staff member leaves.

## Generator

An administrator with academic management access can open Timetable → Generator.
Choose the year and working hours first. Each season keeps its own rules in the existing weekly_plans column. No additional database migration is needed after Phase 1.

1. Enter the weekly total and a room for each assigned section and subject. Blank or zero leaves its existing lessons in place. Use draft counts fills in the existing totals. Lock a lesson in the weekly editor to preserve its room, time and assignment. Unlock before changing it.
2. Add recurring periods of teacher unavailability in Pakistan time. A restriction excludes any overlapping teaching period and applies to substitutions once published. Save rules stores the settings on the draft without moving lessons. If current lessons conflict, generate a new preview first.
3. Generate preview runs locally. It keeps locked lessons and upcoming cover commitments. Other requested lessons can move. Check all sections and daily loads. A teacher assignment fixes the weekly total, so changing the teacher or total is an administrative decision. Workload limits give warnings.
4. Save generated draft replaces the season draft only. Adjust individual lessons in Weekly timetable. Meet or update the saved targets before publishing. Publication still replaces the whole school week.

The bounded search tries alternative arrangements and can miss a feasible solution. It never saves an incomplete result automatically. Review unavailable times, shared rooms and locks if a full week cannot be found. Save changes before leaving the module.
