import { programme, lessonsOn, legacyToday } from '../../utils/timetable.ts';
import { TodaySchedule, usePakistanTime } from './TodaySchedule.tsx';
import { assignmentTime } from '../../utils/timetable.ts';
import React from 'react';
import {
  Award,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  GraduationCap,
  Users,
  UserPlus,
  Plus,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import {
  calculateAttendanceStats,
  calculateGrade,
} from '../../types/erp.ts';
import { formatPakistanDate, getPakistanDate } from '../../utils/localization.ts';
import { canAccessAdminModule } from '../../utils/adminPermissions.ts';

interface DashboardProps {
  setActiveTab: (tab: string) => void;
}

const panelClass =
  'rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6';

const MetricCard: React.FC<{
  label: string;
  value: string | number;
  detail?: string;
  icon: React.FC<{ className?: string }>;
}> = ({ label, value, detail, icon: Icon }) => (
  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
    <div className="flex items-center justify-between gap-2 text-xs text-[#475569] dark:text-slate-300">
      <span className="font-medium">{label}</span>
      <Icon className="h-4 w-4 shrink-0 text-[#1e5b48] dark:text-emerald-300" />
    </div>
    <div className="mt-2 break-words text-xl sm:text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
      {value}
    </div>
    {detail && <p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-300">{detail}</p>}
  </div>
);

type Shortcut = { label: string; tab: string; icon: LucideIcon };

const DashboardHeader: React.FC<DashboardProps & { actions: Shortcut[] }> = ({ actions, setActiveTab }) => {
  const { currentUser } = useERP();
  const today = getPakistanDate();
  return (
    <section className="ui-panel workspace-banner flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
      <div className="min-w-0">
        <h1 className="ui-page-title break-words">Welcome{currentUser?.fullName && `, ${currentUser.fullName}`}</h1>
        <time dateTime={today} className="mt-1 block text-sm text-slate-600 dark:text-slate-300">{formatPakistanDate(today)}</time>
      </div>
      {actions.length > 0 && (
        <div role="group" aria-label="Quick actions" className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {actions.map(({ label, tab, icon: Icon }, index) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold sm:text-sm ${index === 0
                ? 'col-span-2 bg-[#1e5b48] text-white hover:bg-[#174a3b]'
                : 'border border-slate-300 bg-white text-[#173b31] hover:bg-emerald-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700'}`}
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

const countLabel = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;

const metricsClass = 'grid grid-cols-2 gap-3 xl:grid-cols-4';

const SectionHeading: React.FC<{ title: string; onViewAll?: () => void }> = ({
  title,
  onViewAll,
}) => (
  <div className="mb-3 flex items-center justify-between gap-2">
    <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">{title}</h2>
    {onViewAll && (
      <button
        type="button"
        aria-label={`View all: ${title}`}
        onClick={onViewAll}
        className="text-xs font-semibold text-[#1e5b48] hover:underline dark:text-emerald-300"
      >
        View all
      </button>
    )}
  </div>
);

const EmptyState: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="py-4 text-xs text-[#64748B]">{children}</p>
);

export const AdminDashboard: React.FC<DashboardProps> = ({ setActiveTab }) => {
  const { state, currentUser } = useERP();
  const today = getPakistanDate();
  const attendanceToday = state.attendanceRecords.filter((record) => record.date === today);
  const attendanceStats = calculateAttendanceStats(
    attendanceToday,
    state.schoolSettings.approvedLeaveCountsAsPresent
  );
  const summary = state.adminDashboardSummary;
  const hasAttendance = (summary?.attendanceToday.total ?? attendanceToday.length) > 0;
  const canViewStudents = canAccessAdminModule(currentUser, 'student-profiles');
  const canViewAnnouncements = canAccessAdminModule(currentUser, 'announcements');
  const quickActions = [
    ...(canAccessAdminModule(currentUser, 'users', 'manage') &&
    canAccessAdminModule(currentUser, 'student-profiles', 'manage')
      ? [{ label: 'Add Student', tab: 'create-student', icon: UserPlus }]
      : []),
    ...(canAccessAdminModule(currentUser, 'users', 'manage') &&
    canAccessAdminModule(currentUser, 'teachers', 'manage')
      ? [{ label: 'Add Teacher', tab: 'create-teacher', icon: UserPlus }]
      : []),
    ...(canAccessAdminModule(currentUser, 'academics', 'manage')
      ? [{ label: 'Create Class', tab: 'academics', icon: Plus }]
      : []),
  ];
  const usersById = new Map(state.users.map(u => [u.id, u]));
  const recentStudents = state.studentProfiles
    .map((profile) => ({
      profile,
      user: usersById.get(profile.userId),
    }))
    .filter((entry) => entry.user)
    .sort((a, b) => b.user!.createdAt.localeCompare(a.user!.createdAt))
    .slice(0, 4);
  const recentAnnouncements = [...state.announcements]
    .filter((announcement) => announcement.status === 'Published')
    .sort((a, b) => b.publishDate.localeCompare(a.publishDate))
    .slice(0, 4);
  return (
    <div className="space-y-5 sm:space-y-6">
      <DashboardHeader setActiveTab={setActiveTab} actions={quickActions} />
      <div className={metricsClass}>
        <MetricCard label="Total Students" value={summary?.totalStudents ?? state.studentProfiles.length} icon={GraduationCap} />
        <MetricCard label="Total Teachers" value={summary?.totalTeachers ?? state.teacherProfiles.length} icon={Users} />
        <MetricCard label="Total Classes" value={summary?.totalClasses ?? state.classes.length} detail={countLabel(summary?.totalSections ?? state.sections.length, 'section')} icon={BookOpen} />
        <MetricCard
          label="Today’s Attendance"
          value={hasAttendance ? `${summary?.attendanceToday.percentage ?? attendanceStats.percentage}%` : '—'}
          detail={hasAttendance
            ? `${summary?.attendanceToday.present ?? attendanceStats.present} present · ${summary?.attendanceToday.absent ?? attendanceStats.absent} absent`
            : 'Not marked yet'}
          icon={CalendarCheck}
        />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {canViewStudents && (
          <section className={panelClass}>
            <SectionHeading title="Recent Student Registrations" onViewAll={() => setActiveTab('student-profiles')} />
            {recentStudents.length ? (
              <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {recentStudents.map(({ profile, user }) => (
                  <div key={profile.userId} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-white">{user?.fullName}</p>
                      <p className="mt-0.5 text-slate-500">{profile.admissionNo} · {state.classes.find((item) => item.id === profile.classId)?.name}</p>
                    </div>
                    <time className="shrink-0 text-[11px] text-slate-500">{formatPakistanDate(user!.createdAt)}</time>
                  </div>
                ))}
              </div>
            ) : <EmptyState>No student registrations yet.</EmptyState>}
          </section>
        )}
        {canViewAnnouncements && (
          <section className={panelClass}>
            <SectionHeading title="Recent Announcements" onViewAll={() => setActiveTab('announcements')} />
            {recentAnnouncements.length ? (
              <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {recentAnnouncements.map((announcement) => (
                  <article key={announcement.id} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{announcement.title}</p>
                      <time className="shrink-0 text-[11px] text-slate-500">{formatPakistanDate(announcement.publishDate)}</time>
                    </div>
                    <p className="mt-1 line-clamp-2 text-slate-600 dark:text-slate-400">{announcement.message}</p>
                  </article>
                ))}
              </div>
            ) : <EmptyState>No published announcements.</EmptyState>}
          </section>
        )}
      </div>
    </div>
  );
};

export const TeacherDashboard: React.FC<DashboardProps> = ({ setActiveTab }) => {
  const { state, currentUser } = useERP();
  const assignments = state.teacherAssignments.filter(
    (assignment) => assignment.teacherId === currentUser?.id
  );
  const sections = state.sections.filter(
    (section) =>
      assignments.some((assignment) => assignment.sectionId === section.id) ||
      section.classTeacherId === currentUser?.id
  );
  const homeroomSections = sections.filter(
    (section) =>
      section.classTeacherId === currentUser?.id &&
      !assignments.some((assignment) => assignment.sectionId === section.id)
  );
  const sectionIds = new Set(sections.map((section) => section.id));
  const students = state.studentProfiles.filter((profile) => sectionIds.has(profile.sectionId));
  const myAssessments = state.assessments.filter(
    (assessment) => sectionIds.has(assessment.sectionId) || assessment.createdBy === currentUser?.id
  );
  const {today} = usePakistanTime();
  const plan = programme(state);
  const todaysClasses = assignments.filter(a=>legacyToday(a.scheduleSlot,today));
  const todayCount = plan?.published ? lessonsOn(plan,today).filter(l=>l.teacherId===currentUser?.id).length : todaysClasses.length;
  const quickActions = [
    { label: 'Mark Attendance', tab: 'attendance', icon: CalendarCheck },
    { label: 'Manage Assignments', tab: 'assessments', icon: ClipboardList },
    { label: 'Enter Results', tab: 'marks', icon: Award },
  ];
  const todaysAssignments = myAssessments
    .filter((assessment) => assessment.type === 'Assignment')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 4);
  const announcements = [...state.announcements]
    .filter((announcement) => announcement.status === 'Published')
    .sort((a, b) => b.publishDate.localeCompare(a.publishDate))
    .slice(0, 3);
  const assignedClasses = new Set([
    ...assignments.map((assignment) => assignment.classId),
    ...homeroomSections.map((section) => section.classId),
  ]);
  const pendingAssignments = myAssessments
    .filter((assessment) => assessment.type === 'Assignment')
    .filter((assessment) => {
    const enrolled = students.filter((profile) => profile.sectionId === assessment.sectionId);
    return enrolled.some(
      (profile) => !state.studentMarks.some((mark) => mark.assessmentId === assessment.id && mark.studentId === profile.userId)
    );
  });
  return (
    <div className="space-y-5 sm:space-y-6">
      <DashboardHeader setActiveTab={setActiveTab} actions={quickActions} />
      <div className={metricsClass}>
        <MetricCard label="Assigned Classes" value={assignedClasses.size} detail={countLabel(sections.length, 'section')} icon={BookOpen} />
        <MetricCard label="Total Students" value={students.length} icon={Users} />
        <MetricCard label="Today’s Classes" value={todayCount} icon={CalendarCheck} />
        <MetricCard label="Assignments to mark" value={pendingAssignments.length} icon={ClipboardList} />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className={panelClass}>
          <SectionHeading title="My Classes" onViewAll={() => setActiveTab('my-classes')} />
          {assignments.length || homeroomSections.length ? (
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {assignments.slice(0, 5).map((assignment) => {
                const className = state.classes.find((item) => item.id === assignment.classId)?.name;
                const sectionName = state.sections.find((item) => item.id === assignment.sectionId)?.name;
                const subject = state.subjects.find((item) => item.id === assignment.subjectId)?.name;
                return (
                  <div key={assignment.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">{className} · {sectionName}</p>
                      <p className="mt-0.5 text-slate-500">{subject}</p>
                    </div>
                    <span className="shrink-0 text-right text-[11px] text-slate-500">{assignmentTime(state, assignment)}</span>
                  </div>
                );
              })}
              {homeroomSections.slice(0, Math.max(0, 5 - assignments.length)).map((section) => (
                <div key={section.id} className="py-3">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {state.classes.find((item) => item.id === section.classId)?.name} · {section.name}
                  </p>
                  <p className="mt-0.5 text-slate-500">Class teacher</p>
                </div>
              ))}
            </div>
          ) : <EmptyState>No classes have been assigned to this account.</EmptyState>}
        </section>
        {plan?.published ? <TodaySchedule open={()=>setActiveTab('timetable')}/> : <section className={panelClass}>
          <SectionHeading title="Today’s Schedule"  />
          {todaysClasses.length ? (
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {todaysClasses.map((assignment) => (
                <div key={assignment.id} className="flex justify-between gap-3 py-3">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {state.classes.find((item) => item.id === assignment.classId)?.name} · {state.subjects.find((item) => item.id === assignment.subjectId)?.name}
                  </span>
                  <span className="shrink-0 text-slate-500">{assignmentTime(state, assignment)}</span>
                </div>
              ))}
            </div>
          ) : <EmptyState>No classes are scheduled for today.</EmptyState>}
        </section>}
        <section className={panelClass}>
          <SectionHeading title="Recent Assignments" onViewAll={() => setActiveTab('assessments')} />
          {todaysAssignments.length ? (
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {todaysAssignments.map((assessment) => (
                <div key={assessment.id} className="flex justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{assessment.title}</p>
                    <p className="mt-0.5 text-slate-500">{state.classes.find((item) => item.id === assessment.classId)?.name} · {state.subjects.find((item) => item.id === assessment.subjectId)?.name}</p>
                  </div>
                  <time className="shrink-0 text-slate-500">{formatPakistanDate(assessment.dueDate)}</time>
                </div>
              ))}
            </div>
          ) : <EmptyState>No assignments have been created.</EmptyState>}
        </section>
        <section className={panelClass}>
          <SectionHeading title="Recent Announcements" onViewAll={() => setActiveTab('announcements')} />
          {announcements.length ? (
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {announcements.map((announcement) => (
                <article key={announcement.id} className="py-3">
                  <p className="font-semibold text-slate-900 dark:text-white">{announcement.title}</p>
                  <p className="mt-1 line-clamp-2 text-slate-600 dark:text-slate-400">{announcement.message}</p>
                </article>
              ))}
            </div>
          ) : <EmptyState>No published announcements.</EmptyState>}
        </section>
      </div>
    </div>
  );
};

export const StudentDashboard: React.FC<DashboardProps> = ({ setActiveTab }) => {
  const { state, currentUser } = useERP();
  const profile = state.studentProfiles.find((item) => item.userId === currentUser?.id);
  const classInfo = state.classes.find((item) => item.id === profile?.classId);
  const section = state.sections.find((item) => item.id === profile?.sectionId);
  const attendanceStats = calculateAttendanceStats(
    state.attendanceRecords.filter((record) => record.studentId === currentUser?.id),
    state.schoolSettings.approvedLeaveCountsAsPresent
  );
  const publishedAssessments = state.assessments.filter(
    (assessment) => assessment.workflowStatus === 'Approved' || assessment.workflowStatus === 'Locked'
  );
  const publishedMarks = state.studentMarks.filter((mark) =>
    publishedAssessments.some((assessment) => assessment.id === mark.assessmentId)
  );
  const latestMark = [...publishedMarks].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const latestAssessment = publishedAssessments.find((assessment) => assessment.id === latestMark?.assessmentId);
  const pendingAssignments = state.assessments.filter(
    (assessment) =>
      assessment.type === 'Assignment' &&
      !state.studentMarks.some(
        (mark) => mark.assessmentId === assessment.id && mark.studentId === currentUser?.id
      )
  );
  const subjects = state.teacherAssignments
    .filter((assignment) => assignment.sectionId === profile?.sectionId)
    .map((assignment) => state.subjects.find((subject) => subject.id === assignment.subjectId))
    .filter((subject): subject is NonNullable<typeof subject> => Boolean(subject));
  const recentAssignments = [...pendingAssignments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 4);
  const announcements = [...state.announcements]
    .filter((announcement) => announcement.status === 'Published')
    .sort((a, b) => b.publishDate.localeCompare(a.publishDate))
    .slice(0, 3);
  const profileAction = { label: 'My Profile', tab: 'profile', icon: UserRound };
  const quickActions = [
    { label: 'View Assignments', tab: 'assignments', icon: ClipboardList },
    { label: 'View Results', tab: 'results', icon: Award },
    profileAction,
  ];
  if (!profile) {
    return (
      <div className="space-y-5">
        <DashboardHeader setActiveTab={setActiveTab} actions={[profileAction]} />
        <section className={panelClass}>
          <h2 className="font-semibold">{currentUser?.emailVerifiedAt && 'Email verified. '}Enrollment pending.</h2>
          <p className="mt-1 text-sm">Contact the school office to link your account to your class and student record.</p>
        </section>
      </div>
    );
  }
  const latestGrade = latestMark && latestAssessment
    ? calculateGrade(latestMark.obtainedMarks, latestAssessment.maxMarks)
    : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      <DashboardHeader setActiveTab={setActiveTab} actions={quickActions} />
      <div className={metricsClass}>
        <MetricCard label="My Class" value={classInfo?.name || '—'} detail={section ? `Section ${section.name}` : 'Section not assigned'} icon={GraduationCap} />
        <MetricCard label="Attendance" value={attendanceStats.totalDays ? `${attendanceStats.percentage}%` : '—'} detail={attendanceStats.totalDays ? `${countLabel(attendanceStats.totalDays, 'day')} recorded` : 'No records yet'} icon={CalendarCheck} />
        <MetricCard label="Latest Result" value={latestGrade ? `${latestGrade.percentage}% · ${latestGrade.grade}` : '—'} detail={latestAssessment?.title || 'No result published yet'} icon={Award} />
        <MetricCard label="Pending Assignments" value={pendingAssignments.length} icon={ClipboardList} />
      </div>
      <TodaySchedule open={() => setActiveTab('timetable')} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className={panelClass}>
          <SectionHeading title="My Academic Performance" onViewAll={() => setActiveTab('results')} />
          {latestMark && latestAssessment ? (
            <div className="rounded-xl bg-[#F6F8FC] p-4 text-xs dark:bg-slate-800/60">
              <p className="font-semibold text-slate-900 dark:text-white">{latestAssessment.title}</p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                {state.subjects.find((subject) => subject.id === latestAssessment.subjectId)?.name} · {latestMark.obtainedMarks} of {latestAssessment.maxMarks} marks · Grade {latestGrade?.grade}
              </p>
            </div>
          ) : <EmptyState>Your published academic results will appear here.</EmptyState>}
          <div className="mt-4">
            <SectionHeading title="My Class & Subjects" onViewAll={() => setActiveTab('class-subjects')} />
            {subjects.length ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">{subjects.map((subject) => subject?.name).join(' · ')}</p>
            ) : <EmptyState>No subjects are listed for this class.</EmptyState>}
          </div>
        </section>
        <section className={panelClass}>
          <SectionHeading title="Upcoming Assignments" onViewAll={() => setActiveTab('assignments')} />
          {recentAssignments.length ? (
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {recentAssignments.map((assignment) => (
                <div key={assignment.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{assignment.title}</p>
                    <p className="mt-0.5 text-slate-500">{state.subjects.find((subject) => subject.id === assignment.subjectId)?.name}</p>
                  </div>
                  <time className="shrink-0 text-slate-500">Due {formatPakistanDate(assignment.dueDate)}</time>
                </div>
              ))}
            </div>
          ) : <EmptyState>You have no pending assignments.</EmptyState>}
        </section>
        <section className={panelClass}>
          <SectionHeading title="Recent Announcements" onViewAll={() => setActiveTab('announcements')} />
          {announcements.length ? (
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {announcements.map((announcement) => (
                <article key={announcement.id} className="py-3">
                  <p className="font-semibold text-slate-900 dark:text-white">{announcement.title}</p>
                  <p className="mt-1 line-clamp-2 text-slate-600 dark:text-slate-400">{announcement.message}</p>
                </article>
              ))}
            </div>
          ) : <EmptyState>No published announcements.</EmptyState>}
        </section>
        <section className={panelClass}>
          <SectionHeading title="Attendance Summary" onViewAll={() => setActiveTab('attendance')} />
          <div className="grid grid-cols-2 gap-3 text-xs">
            {[
              ['Present', attendanceStats.present],
              ['Absent', attendanceStats.absent],
              ['Late', attendanceStats.late],
              ['Approved Leave', attendanceStats.approvedLeave],
            ].map(([label, count]) => (
              <div key={label} className="rounded-xl bg-[#F6F8FC] p-3 dark:bg-slate-800/60">
                <p className="text-slate-500">{label}</p>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">{count}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export const AccountProfile: React.FC = () => {
  const { currentUser, state } = useERP();
  const teacherProfile = state.teacherProfiles.find((profile) => profile.userId === currentUser?.id);
  const studentProfile = state.studentProfiles.find((profile) => profile.userId === currentUser?.id);
  const studentClass = state.classes.find((item) => item.id === studentProfile?.classId);
  const studentSection = state.sections.find((item) => item.id === studentProfile?.sectionId);

  const details = [
    ['Full name', currentUser?.fullName],
    ['Role', currentUser?.role],
    ['Email', currentUser?.email],
    ['Username', currentUser?.username],
    ['Phone', currentUser?.phone || 'Not provided'],
    ...(teacherProfile
      ? [
          ['Employee ID', teacherProfile.employeeId],
          ['Department', teacherProfile.department],
          ['Qualification', teacherProfile.qualification],
        ]
      : []),
    ...(studentProfile
      ? [
          ['Admission number', studentProfile.admissionNo],
          ['Class & section', `${studentClass?.name || '—'} · ${studentSection?.name || '—'}`],
          ['Guardian', studentProfile.guardianName],
        ]
      : []),
  ];

  return (
    <section className={`${panelClass} max-w-3xl`}>
      <h2 className="text-sm font-bold text-slate-900 dark:text-white">My Profile</h2>
      <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {details.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-[#F6F8FC] p-3 dark:bg-slate-800/60">
            <dt className="text-[11px] text-slate-500">{label}</dt>
            <dd className="mt-1 break-words text-xs font-semibold text-slate-900 dark:text-white">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};
