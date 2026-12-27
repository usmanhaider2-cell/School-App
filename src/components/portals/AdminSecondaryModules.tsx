import { AcademicCalendar } from './AcademicCalendar.tsx';
import React, { useEffect, useRef, useState } from 'react';
import {
  User as UserIcon,
  UserRound,
  UsersRound,
  MoreVertical,
  ContactRound,
  GraduationCap,
  CalendarDays,
  Award,
  WalletCards,
  MessageSquareText,
  MessageSquare,
  Megaphone,
  Bell,
  FileSpreadsheet,
  ShieldAlert,
  Settings,
  Lock,
  Download,
  Printer,
  CheckCircle2,
  Plus,
  Send,
  Search,
  SlidersHorizontal,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import {
  calculateAttendanceStats,
  calculateChallanSummary,
  calculateGrade,
  FeeChallan,
} from '../../types/erp.ts';
import {
  PrintableChallanModal,
  PrintableReportCardModal,
  StatusIndicator,
} from '../ui/PrintDocuments.tsx';
import { formatPKR, getPakistanDate } from '../../utils/localization.ts';
import {
  canAccessAdminModule,
  isFullAccessAdmin,
} from '../../utils/adminPermissions.ts';

interface SecondaryProps {
  activeTab: string;
  selectedStudentId: string;
  setSelectedStudentId: (id: string) => void;
}

export const AdminSecondaryModules: React.FC<SecondaryProps> = ({
  activeTab,
  selectedStudentId,
  setSelectedStudentId,
}) => {
  const { state, currentUser, mutate, changePassword, exportCSV } = useERP();
  const canViewAttendance = canAccessAdminModule(currentUser, 'attendance');
  const canViewExams = canAccessAdminModule(currentUser, 'exams');
  const hasFullAdminAccess = isFullAccessAdmin(currentUser);
  const studentRecordTabs = [
    ...(canViewAttendance ? [{ id: 'attendance' as const, label: 'Attendance', Icon: CalendarDays }] : []),
    ...(canViewExams ? [{ id: 'results' as const, label: 'Examination results', Icon: Award }] : []),
    ...(hasFullAdminAccess ? [{ id: 'finance' as const, label: 'Fees & payments', Icon: WalletCards }] : []),
    ...(hasFullAdminAccess ? [{ id: 'feedback' as const, label: 'Submitted feedback', Icon: MessageSquareText }] : []),
  ];

  // Modal states for printing from Student Profile or Reports
  const [printChallan, setPrintChallan] = useState<FeeChallan | null>(null);
  const [showReportCardForStudent, setShowReportCardForStudent] = useState<string | null>(null);

  // Student 360 Profile active tab
  const [profileSubTab, setProfileSubTab] = useState<
    'overview' | 'personal' | 'guardian' | 'enrollment' | 'attendance' | 'results' | 'finance' | 'feedback'
  >('overview');
  const [studentSearch, setStudentSearch] = useState('');
  const [debouncedStudentSearch, setDebouncedStudentSearch] = useState('');
  const [studentClassFilter, setStudentClassFilter] = useState('');
  const [studentSectionFilter, setStudentSectionFilter] = useState('');
  const [showStudentFilters, setShowStudentFilters] = useState(false);
  const [showStudentSearchResults, setShowStudentSearchResults] = useState(false);
  const [showStudentActions, setShowStudentActions] = useState(false);
  const studentSearchRef = useRef<HTMLDivElement>(null);
  const studentActionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedStudentSearch(studentSearch.trim().toLocaleLowerCase());
    }, 150);
    return () => window.clearTimeout(timeoutId);
  }, [studentSearch]);

  useEffect(() => {
    if (!showStudentActions) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!studentActionsRef.current?.contains(event.target as Node)) {
        setShowStudentActions(false);
      }
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [showStudentActions]);

  useEffect(() => {
    if (!showStudentSearchResults) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!studentSearchRef.current?.contains(event.target as Node)) {
        setShowStudentSearchResults(false);
      }
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [showStudentSearchResults]);

  // Feedback response form state
  const [selectedFeedbackId, setSelectedFeedbackId] = useState<string>(
    state.feedbackSubmissions[0]?.id || ''
  );
  const [feedbackReply, setFeedbackReply] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState<'Submitted' | 'Under Review' | 'Resolved'>('Resolved');

  // Announcement creation state
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annAudience, setAnnAudience] = useState<'All' | 'Teachers' | 'Students' | 'Class'>('All');
  const [annClassId, setAnnClassId] = useState(state.classes[0]?.id || '');
  const [annPinned, setAnnPinned] = useState(false);
  const [annExpiry, setAnnExpiry] = useState(() => getPakistanDate(16));

  // School settings form state
  const [schoolForm, setSchoolForm] = useState(state.schoolSettings);

  // Password change state
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Audit search
  const [auditSearch, setAuditSearch] = useState('');

  // ---------------------------------------------------------------------------
  // 7. STUDENT 360 PROFILES
  // ---------------------------------------------------------------------------
  if (activeTab === 'student-profiles') {
    const activeStudentId = selectedStudentId || state.studentProfiles[0]?.userId || '';
    const sp = state.studentProfiles.find((p) => p.userId === activeStudentId);
    const canManageStudents = canAccessAdminModule(currentUser, 'student-profiles', 'manage');
    const studentUser = state.users.find((u) => u.id === sp?.userId);
    const cls = state.classes.find((c) => c.id === sp?.classId);
    const sec = state.sections.find((s) => s.id === sp?.sectionId);

    const studentAtt = state.attendanceRecords.filter((r) => r.studentId === sp?.userId);
    const attStats = calculateAttendanceStats(
      studentAtt,
      state.schoolSettings.approvedLeaveCountsAsPresent
    );

    const studentChallans = state.feeChallans.filter((c) => c.studentId === sp?.userId);
    const studentPayments = state.payments.filter((p) => p.studentId === sp?.userId);
    const studentFines = state.fines.filter((f) => f.studentId === sp?.userId);
    const totalOutstanding = studentChallans.reduce((acc, c) => {
      return acc + calculateChallanSummary(c, state.payments, state.fines).remainingBalance;
    }, 0);

    const studentMarks = state.studentMarks.filter((m) => m.studentId === sp?.userId);
    const studentHistory = state.enrollmentHistory.filter((eh) => eh.studentId === sp?.userId);
    const studentFeedback = state.feedbackSubmissions.filter((fb) => fb.submittedBy === sp?.userId);
    const filteredStudents = state.studentProfiles.filter((profile) => {
      const name = state.users.find((user) => user.id === profile.userId)?.fullName || '';
      const classMatches = !studentClassFilter || profile.classId === studentClassFilter;
      const sectionMatches = !studentSectionFilter || profile.sectionId === studentSectionFilter;
      const queryMatches =
        !debouncedStudentSearch ||
        [name, profile.userId, profile.admissionNo, profile.rollNo].some((value) =>
          value.toLocaleLowerCase().includes(debouncedStudentSearch)
        );
      return classMatches && sectionMatches && queryMatches;
    });
    const activeSearchQuery = studentSearch.trim().toLocaleLowerCase();
    const hasStudentFilters = Boolean(studentClassFilter || studentSectionFilter);
    const canShowStudentResults = Boolean(activeSearchQuery || hasStudentFilters);

    const openStudentSection = (
      section: typeof profileSubTab
    ) => {
      setProfileSubTab(section);
      setShowStudentActions(false);
    };

    return (
      <div className="space-y-6">
        <section className="ui-panel p-4 sm:p-5 space-y-4" aria-label="Student profile selector">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--color-text-muted)]">Student profile</p>
              {sp && studentUser ? (
                <>
                  <h2 className="ui-page-title mt-1">{studentUser.fullName}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-text-secondary)]">
                    <span className="font-mono">{sp.admissionNo}</span>
                    <span aria-hidden="true">·</span>
                    <span>{cls?.name || 'Class not assigned'} · {sec?.name || 'Section not assigned'}</span>
                    <StatusIndicator status={studentUser.status} />
                  </div>
                </>
              ) : (
                <>
                  <h2 className="ui-page-title mt-1">Student profiles</h2>
                  <p className="ui-page-description mt-1">
                    {selectedStudentId ? 'This student record is unavailable. Search for another student.' : 'No student records are available.'}
                  </p>
                </>
              )}
            </div>
            {sp && studentUser && (
              <div className="flex items-center gap-2">
                {canViewExams && (
                  <button
                    onClick={() => setShowReportCardForStudent(sp.userId)}
                    className="inline-flex min-h-10 items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4" />
                    Report card
                  </button>
                )}
                <div className="relative" ref={studentActionsRef}>
                  <button
                    type="button"
                    onClick={() => setShowStudentActions((open) => !open)}
                    aria-label="Student actions"
                    aria-haspopup="menu"
                    aria-expanded={showStudentActions}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                  {showStudentActions && (
                    <div
                      role="menu"
                      aria-label={`Actions for ${studentUser.fullName}`}
                      className="absolute right-0 top-12 z-30 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--bg-surface)] p-2 shadow-xl"
                    >
                      <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                        Student record
                      </div>
                      {[
                        { id: 'personal', label: 'Personal details & account status', Icon: UserRound },
                        { id: 'guardian', label: 'Guardian & emergency contacts', Icon: ContactRound },
                        { id: 'enrollment', label: 'Enrollment & academic history', Icon: GraduationCap },
                      ].map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          role="menuitem"
                          onClick={() => openStudentSection(id as typeof profileSubTab)}
                          className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[var(--color-text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
                          {label}
                        </button>
                      ))}
                      <div className="my-1.5 border-t border-[var(--color-border-subtle)]" />
                      <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                        Student records
                      </div>
                      {studentRecordTabs.map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          role="menuitem"
                          onClick={() => openStudentSection(id as typeof profileSubTab)}
                          className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[var(--color-text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
                          {label}
                        </button>
                      ))}
                      {canViewExams && <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowStudentActions(false);
                          setShowReportCardForStudent(sp.userId);
                        }}
                        className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[var(--color-text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Printer className="h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
                        Print report card
                      </button>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="relative min-w-0 flex-1" ref={studentSearchRef}>
              <label htmlFor="student-profile-search" className="sr-only">
                Search students by name or ID
              </label>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]" />
              <input
                id="student-profile-search"
                type="search"
                autoComplete="off"
                value={studentSearch}
                onFocus={() => setShowStudentSearchResults(true)}
                onChange={(event) => {
                  setStudentSearch(event.target.value);
                  setShowStudentSearchResults(true);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setShowStudentSearchResults(false);
                }}
                placeholder="Search by student name, admission no. or ID"
                className="min-h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)]"
              />
              {showStudentSearchResults && canShowStudentResults && (
                <div
                  className="absolute left-0 right-0 top-11 z-20 max-h-72 overflow-y-auto rounded-xl border border-[var(--color-border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
                  onMouseDown={(event) => event.preventDefault()}
                >
                  {activeSearchQuery !== debouncedStudentSearch ? (
                    <p className="px-3 py-3 text-xs text-[var(--color-text-muted)]">Searching students…</p>
                  ) : filteredStudents.length > 0 ? (
                    filteredStudents.slice(0, 8).map((profile) => {
                      const user = state.users.find((candidate) => candidate.id === profile.userId);
                      const className = state.classes.find((candidate) => candidate.id === profile.classId)?.name;
                      const sectionName = state.sections.find((candidate) => candidate.id === profile.sectionId)?.name;
                      return (
                        <button
                          key={profile.userId}
                          type="button"
                          onClick={() => {
                            setSelectedStudentId(profile.userId);
                            setStudentSearch('');
                            setShowStudentSearchResults(false);
                          }}
                          className={`w-full rounded-lg px-3 py-2.5 text-left hover:bg-[var(--bg-subtle)] cursor-pointer ${
                            profile.userId === sp?.userId ? 'bg-[var(--bg-subtle)]' : ''
                          }`}
                        >
                          <span className="flex items-center justify-between gap-3">
                            <span className="truncate text-sm font-semibold text-[var(--color-text-primary)]">
                              {user?.fullName || 'Unnamed student'}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-[var(--color-text-muted)]">
                              {profile.admissionNo}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-[var(--color-text-muted)]">
                            {className || 'Class not assigned'} · {sectionName || 'Section not assigned'}
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <p className="px-3 py-3 text-xs text-[var(--color-text-secondary)]">
                      No students match this search. Try a different name or ID, or clear the filters.
                    </p>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              aria-expanded={showStudentFilters}
              onClick={() => setShowStudentFilters((open) => !open)}
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--color-border-subtle)] px-3 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filters
              {hasStudentFilters && <span className="h-2 w-2 rounded-full bg-[var(--color-interactive-blue)]" />}
            </button>
          </div>

          {showStudentFilters && (
            <div className="grid grid-cols-1 gap-3 border-t border-[var(--color-border-subtle)] pt-4 sm:grid-cols-2">
              <div>
                <label htmlFor="student-class-filter" className="mb-1.5 block text-xs font-medium text-[var(--color-text-secondary)]">
                  Class (optional)
                </label>
                <select
                  id="student-class-filter"
                  value={studentClassFilter}
                  onChange={(event) => {
                    setStudentClassFilter(event.target.value);
                    setStudentSectionFilter('');
                    setShowStudentSearchResults(true);
                  }}
                  className="min-h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--color-text-primary)]"
                >
                  <option value="">All classes</option>
                  {state.classes.map((schoolClass) => (
                    <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="student-section-filter" className="mb-1.5 block text-xs font-medium text-[var(--color-text-secondary)]">
                  Section (optional)
                </label>
                <select
                  id="student-section-filter"
                  value={studentSectionFilter}
                  onChange={(event) => {
                    const sectionId = event.target.value;
                    const section = state.sections.find((candidate) => candidate.id === sectionId);
                    setStudentSectionFilter(sectionId);
                    if (sectionId && section) setStudentClassFilter(section.classId);
                    setShowStudentSearchResults(true);
                  }}
                  className="min-h-10 w-full rounded-xl border border-[var(--color-border-subtle)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--color-text-primary)]"
                >
                  <option value="">All sections</option>
                  {state.sections
                    .filter((section) => !studentClassFilter || section.classId === studentClassFilter)
                    .map((section) => (
                      <option key={section.id} value={section.id}>
                        {state.classes.find((schoolClass) => schoolClass.id === section.classId)?.name} · {section.name}
                      </option>
                    ))}
                </select>
              </div>
              {(hasStudentFilters || studentSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setStudentSearch('');
                    setStudentClassFilter('');
                    setStudentSectionFilter('');
                    setShowStudentSearchResults(false);
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 justify-self-start text-xs font-medium text-[var(--color-interactive-blue)] hover:underline cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear search and filters
                </button>
              )}
            </div>
          )}
        </section>

        {sp && studentUser && (
          <>
            {(canViewAttendance || hasFullAdminAccess || canViewExams) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {canViewAttendance && (
                  <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Attendance Rate</div>
                    <div className="text-lg font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {attStats.percentage}%
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 font-mono">
                      {attStats.totalDays} recorded days
                    </div>
                  </div>
                )}
                {hasFullAdminAccess && (
                  <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Outstanding balance</div>
                    <div className="text-lg font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {formatPKR(totalOutstanding)}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {studentChallans.length} challans · {studentPayments.length} payments
                    </div>
                  </div>
                )}
                {canViewExams && (
                  <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Assessment records</div>
                    <div className="text-lg font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {studentMarks.length}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">Enrollment history: {studentHistory.length}</div>
                  </div>
                )}
              </div>
            )}

            {/* Segmented Profile Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg overflow-x-auto" role="tablist" aria-label="Student profile sections">
              {[
                { id: 'overview', label: 'Overview' },
                { id: 'personal', label: 'Personal details' },
                { id: 'guardian', label: 'Guardian & contacts' },
                { id: 'enrollment', label: 'Enrollment' },
                ...studentRecordTabs.map(({ id, label }) => ({ id, label })),
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={profileSubTab === t.id}
                  onClick={() => openStudentSection(t.id as typeof profileSubTab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    profileSubTab === t.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {profileSubTab === 'overview' && (
              <div className="ui-panel p-5 sm:p-6">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Student at a glance</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Essential enrollment details and record counts. Open a section above or use the actions menu to view full records.
                </p>
                <div className="mt-5 grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
                  <div>
                    <div className="text-slate-500">Roll number</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-white">{sp.rollNo}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Admission date</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-white">{sp.admissionDate}</div>
                  </div>
                  {hasFullAdminAccess && <div>
                    <div className="text-slate-500">Submitted feedback</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-white">{studentFeedback.length} record(s)</div>
                  </div>}
                </div>
                <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--color-border-subtle)] pt-4">
                  {studentRecordTabs.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => openStudentSection(id as typeof profileSubTab)}
                      className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--color-border-subtle)] px-3 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <Icon className="h-3.5 w-3.5" />
                      View {label.toLowerCase()}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {profileSubTab === 'personal' && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Personal details
                  </h3>
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-slate-500">Full Name</dt>
                      <dd className="font-medium text-slate-900 dark:text-white mt-0.5">{studentUser.fullName}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Institutional Email</dt>
                      <dd className="font-mono text-slate-900 dark:text-white mt-0.5 break-words">{studentUser.email}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Date of Birth & Gender</dt>
                      <dd className="font-mono text-slate-900 dark:text-white mt-0.5">
                        {sp.dateOfBirth} · {sp.gender}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Blood Group</dt>
                      <dd className="font-mono text-slate-900 dark:text-white mt-0.5">{sp.bloodGroup}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-slate-500">Residential Address</dt>
                      <dd className="text-slate-900 dark:text-white mt-0.5">{sp.address}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-slate-500">Medical / Health Notes</dt>
                      <dd className="text-slate-900 dark:text-white mt-0.5">
                        {sp.medicalNotes || 'No medical restrictions on record.'}
                      </dd>
                    </div>
                  </dl>
                </div>
                <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Account status
                  </h3>
                  {canManageStudents ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {(['Active', 'Inactive', 'Archived'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() =>
                            mutate(
                              'UPDATE_USER_STATUS',
                              { userId: studentUser.id, status: st },
                              `Account marked ${st}`
                            )
                          }
                          className={`min-h-9 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                            studentUser.status === st
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Set {st}
                        </button>
                      ))}
                    </div>
                  ) : <StatusIndicator status={studentUser.status} />}
                  <p className="text-xs leading-relaxed text-slate-500">
                    Deactivating or archiving an account blocks portal login while preserving all historical attendance, assessment marks, and fee challan transactions.
                  </p>
                </div>
              </div>
            )}

            {profileSubTab === 'guardian' && (
              <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Primary Guardian & Emergency Contact
                  </h3>
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-slate-500">Guardian Name</dt>
                      <dd className="font-medium text-slate-900 dark:text-white mt-0.5">{sp.guardianName}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Relationship</dt>
                      <dd className="text-slate-900 dark:text-white mt-0.5">{sp.guardianRelation}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Guardian Phone</dt>
                      <dd className="font-mono text-slate-900 dark:text-white mt-0.5">{sp.guardianPhone}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Guardian Email</dt>
                      <dd className="font-mono text-slate-900 dark:text-white mt-0.5 break-words">{sp.guardianEmail}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-slate-500">Occupation</dt>
                      <dd className="text-slate-900 dark:text-white mt-0.5">{sp.guardianOccupation}</dd>
                    </div>
                  </dl>
              </div>
            )}

            {profileSubTab === 'enrollment' && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-3 px-4 font-semibold">Date</th>
                      <th className="py-3 px-4 font-semibold">Action Type</th>
                      <th className="py-3 px-4 font-semibold">Destination Class / Section</th>
                      <th className="py-3 px-4 font-semibold">Administrative Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {studentHistory.map((eh) => {
                      const toCls = state.classes.find((c) => c.id === eh.toClassId);
                      const toSec = state.sections.find((s) => s.id === eh.toSectionId);
                      return (
                        <tr key={eh.id}>
                          <td className="py-3 px-4 font-mono">{eh.recordedAt.slice(0, 10)}</td>
                          <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{eh.actionType}</td>
                          <td className="py-3 px-4">
                            {toCls?.name} · {toSec?.name}
                          </td>
                          <td className="py-3 px-4 text-slate-500">{eh.notes}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {profileSubTab === 'attendance' && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-3 px-4 font-semibold">Date</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold">Session State</th>
                      <th className="py-3 px-4 font-semibold">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {studentAtt.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 px-4 font-mono">{r.date}</td>
                        <td className="py-2.5 px-4">
                          <StatusIndicator status={r.status} />
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">{r.sessionState}</td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{r.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {profileSubTab === 'results' && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-3 px-4 font-semibold">Assessment</th>
                      <th className="py-3 px-4 font-semibold">Workflow Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Score</th>
                      <th className="py-3 px-4 font-semibold">Grade</th>
                      <th className="py-3 px-4 font-semibold">Teacher Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {studentMarks.map((m) => {
                      const ass = state.assessments.find((a) => a.id === m.assessmentId);
                      return (
                        <tr key={m.id}>
                          <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                            {ass?.title || m.assessmentId}
                          </td>
                          <td className="py-3 px-4">
                            <StatusIndicator status={ass?.workflowStatus || 'Draft'} />
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                            {ass?.maxMarks
                              ? `${m.obtainedMarks} / ${ass.maxMarks}`
                              : `${m.obtainedMarks} / —`}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold">{m.grade}</td>
                          <td className="py-3 px-4 text-slate-500">{m.teacherRemarks || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {profileSubTab === 'finance' && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-xs">
                    Issued Fee Challans
                  </div>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2.5 px-4 font-semibold">Challan No.</th>
                        <th className="py-2.5 px-4 font-semibold">Period & Due Date</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Net Payable</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Paid</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Balance</th>
                        <th className="py-2.5 px-4 font-semibold">Status</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Voucher</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {studentChallans.map((c) => {
                        const sum = calculateChallanSummary(c, state.payments, state.fines);
                        return (
                          <tr key={c.id}>
                            <td className="py-2.5 px-4 font-mono font-medium">{c.challanNo}</td>
                            <td className="py-2.5 px-4">
                              {c.feePeriod} · <span className="font-mono text-slate-500">Due {c.dueDate}</span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono">{formatPKR(sum.netPayable)}</td>
                            <td className="py-2.5 px-4 text-right font-mono text-emerald-700 dark:text-emerald-400">
                              {formatPKR(sum.amountPaid)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold">
                              {formatPKR(sum.remainingBalance)}
                            </td>
                            <td className="py-2.5 px-4">
                              <StatusIndicator status={sum.computedStatus} />
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                onClick={() => setPrintChallan(c)}
                                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                View / Print
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {studentFines.length > 0 && (
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-xs">
                      Fines & Adjustments
                    </div>
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2.5 px-4 font-semibold">Category</th>
                          <th className="py-2.5 px-4 font-semibold">Reason</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                          <th className="py-2.5 px-4 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {studentFines.map((f) => (
                          <tr key={f.id}>
                            <td className="py-2.5 px-4 font-medium">{f.category}</td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{f.reason}</td>
                            <td className="py-2.5 px-4 text-right font-mono">{formatPKR(f.amount)}</td>
                            <td className="py-2.5 px-4">
                              <StatusIndicator status={f.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {profileSubTab === 'feedback' && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                {studentFeedback.length === 0 ? (
                  <p className="text-xs text-slate-500">No feedback submissions from this student.</p>
                ) : (
                  studentFeedback.map((fb) => (
                    <div
                      key={fb.id}
                      className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-white">{fb.subject}</span>
                        <StatusIndicator status={fb.status} />
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{fb.message}</p>
                      {fb.adminResponse && (
                        <div className="pt-2 text-emerald-700 dark:text-emerald-400">
                          <span className="font-semibold">Admin Response:</span> {fb.adminResponse}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}

        {printChallan && sp && studentUser && (
          <PrintableChallanModal
            challan={printChallan}
            studentUser={studentUser}
            studentProfile={sp}
            classObj={cls}
            sectionObj={sec}
            payments={state.payments}
            fines={state.fines}
            schoolSettings={state.schoolSettings}
            onClose={() => setPrintChallan(null)}
          />
        )}

        {showReportCardForStudent && sp && studentUser && (
          <PrintableReportCardModal
            studentUser={studentUser}
            studentProfile={sp}
            classObj={cls}
            sectionObj={sec}
            assessments={state.assessments}
            marks={state.studentMarks}
            subjects={state.subjects}
            schoolSettings={state.schoolSettings}
            academicYearName={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.name}
            academicYearStartDate={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.startDate}
            academicYearEndDate={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.endDate}
            evaluations={state.studentEvaluations}
            onClose={() => setShowReportCardForStudent(null)}
          />
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 8. FEEDBACK CENTER & PERMISSIONS
  // ---------------------------------------------------------------------------
  if (activeTab === 'feedback') {
    const activeFb =
      state.feedbackSubmissions.find((f) => f.id === selectedFeedbackId) ||
      state.feedbackSubmissions[0];

    const handleRespond = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!activeFb) return;
      await mutate(
        'RESPOND_FEEDBACK',
        {
          feedbackId: activeFb.id,
          status: feedbackStatus,
          adminResponse: feedbackReply || activeFb.adminResponse,
        },
        'Feedback Resolution Updated'
      );
      setFeedbackReply('');
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Confidential Feedback Queue ({state.feedbackSubmissions.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Private student & faculty submissions with strict visibility governance.
            </p>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {state.feedbackSubmissions.map((fb) => (
              <button
                key={fb.id}
                onClick={() => {
                  setSelectedFeedbackId(fb.id);
                  setFeedbackReply(fb.adminResponse || '');
                  setFeedbackStatus(fb.status);
                }}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  activeFb?.id === fb.id
                    ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {fb.subject}
                  </span>
                  <StatusIndicator status={fb.status} />
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {fb.submitterName} ({fb.submitterRole}) · {fb.category} · {fb.confidentiality}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
          {activeFb ? (
            <div className="space-y-5">
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">
                    {activeFb.category} · Visibility: {activeFb.confidentiality}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">
                    {activeFb.subject}
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Submitted by <span className="font-medium text-slate-800 dark:text-slate-200">{activeFb.submitterName}</span> on{' '}
                    <span className="font-mono">{activeFb.createdAt.slice(0, 10)}</span>
                  </div>
                </div>
                <StatusIndicator status={activeFb.status} />
              </div>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {activeFb.message}
              </div>

              <form onSubmit={handleRespond} className="space-y-4 pt-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Update Resolution Status
                  </label>
                  <select
                    value={feedbackStatus}
                    onChange={(e) => setFeedbackStatus(e.target.value as any)}
                    className="w-full sm:w-64 px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="Submitted">Submitted</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Official Administrative Response (Visible only to {activeFb.submitterName})
                  </label>
                  <textarea
                    rows={4}
                    value={feedbackReply}
                    onChange={(e) => setFeedbackReply(e.target.value)}
                    placeholder="Enter official resolution notes or instructions for the student..."
                    className="w-full p-3 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Save Response &amp; Update Status
                </button>
              </form>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Select a feedback item to review.</p>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 9. ANNOUNCEMENTS MANAGEMENT
  // ---------------------------------------------------------------------------
  if (activeTab === 'announcements') {
    const handleCreateAnnouncement = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!annTitle.trim() || !annMessage.trim()) return;
      const res = await mutate(
        'CREATE_ANNOUNCEMENT',
        {
          title: annTitle,
          message: annMessage,
          audienceType: annAudience,
          targetClassId: annAudience === 'Class' ? annClassId : null,
          isPinned: annPinned,
          publishDate: getPakistanDate(),
          expiryDate: annExpiry,
          status: 'Published',
        },
        'Announcement Published'
      );
      if (res.ok) {
        setAnnTitle('');
        setAnnMessage('');
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
            Publish Institutional Announcement
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Target all users, faculty only, students only, or specific academic classes.
          </p>
          <form onSubmit={handleCreateAnnouncement} className="space-y-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Announcement Title
              </label>
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="e.g. Winter Term Registration Schedule"
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Audience
                </label>
                <select
                  value={annAudience}
                  onChange={(e) => setAnnAudience(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="All">All Users (School-Wide)</option>
                  <option value="Teachers">Teachers & Faculty Only</option>
                  <option value="Students">All Students</option>
                  <option value="Class">Specific Class</option>
                </select>
              </div>
              {annAudience === 'Class' ? (
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Select Class
                  </label>
                  <select
                    value={annClassId}
                    onChange={(e) => setAnnClassId(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {state.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={annExpiry}
                    onChange={(e) => setAnnExpiry(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Announcement Message
              </label>
              <textarea
                rows={4}
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                placeholder="Write clear official communication..."
                className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                required
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={annPinned}
                onChange={(e) => setAnnPinned(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Pin announcement to top of recipient dashboards</span>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-[#1e5b48] hover:bg-[#174a3b] text-white font-semibold rounded-xl cursor-pointer"
            >
              Publish Announcement
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {state.announcements.map((ann) => {
            const cls = state.classes.find((c) => c.id === ann.targetClassId);
            return (
              <div
                key={ann.id}
                className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-500">
                    Audience: <span className="font-semibold text-slate-800 dark:text-slate-200">{ann.audienceType}</span>
                    {cls ? ` (${cls.name})` : ''} · Published <span className="font-mono">{ann.publishDate}</span>
                    {ann.isPinned ? ' · Pinned' : ''}
                  </div>
                  <StatusIndicator status={ann.status} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{ann.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{ann.message}</p>
                <div className="text-[11px] text-slate-400">
                  Author: {ann.authorName} ({ann.authorRole})
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 10. NOTIFICATIONS CENTER
  // ---------------------------------------------------------------------------
  if (activeTab === 'notifications') {
    const myNotifs = state.notifications.filter((n) => n.userId === currentUser?.id);
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Notification Center ({myNotifs.filter((n) => !n.isRead).length} unread)
            </h2>
            <p className="text-xs text-slate-500">
              System alerts for submitted marks, fee payments, and confidential feedback.
            </p>
          </div>
          <button
            onClick={() => mutate('MARK_NOTIFICATIONS_READ', {}, 'All notifications marked read')}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Mark All as Read
          </button>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {myNotifs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No notifications on record.</div>
          ) : (
            myNotifs.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-4 ${
                  !n.isRead ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                }`}
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{n.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                    {n.category} · {n.createdAt.slice(0, 16).replace('T', ' ')}
                  </div>
                </div>
                <span className="text-xs text-slate-500">{n.isRead ? 'Read' : 'Unread'}</span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 11. REPORTS & EXPORTS
  // ---------------------------------------------------------------------------
  if (activeTab === 'reports') {
    const exportStudentRoster = () => {
      const rows = state.studentProfiles.map((sp) => {
        const u = state.users.find((usr) => usr.id === sp.userId);
        const cls = state.classes.find((c) => c.id === sp.classId);
        const sec = state.sections.find((s) => s.id === sp.sectionId);
        return [
          sp.admissionNo,
          u?.fullName || '',
          cls?.name || '',
          sec?.name || '',
          sp.guardianName,
          sp.guardianPhone,
          u?.status || 'Active',
        ];
      });
      exportCSV(
        'northstar_student_enrollment_report.csv',
        ['Admission No', 'Student Name', 'Class', 'Section', 'Guardian', 'Guardian Phone', 'Status'],
        rows
      );
    };

    const exportFinancialReport = () => {
      const rows = state.feeChallans.map((c) => {
        const u = state.users.find((usr) => usr.id === c.studentId);
        const sum = calculateChallanSummary(c, state.payments, state.fines);
        return [
          c.challanNo,
          u?.fullName || '',
          c.feePeriod,
          c.dueDate,
          sum.netPayable.toFixed(2),
          sum.amountPaid.toFixed(2),
          sum.remainingBalance.toFixed(2),
          sum.computedStatus,
        ];
      });
      exportCSV(
        'northstar_fee_reconciliation_report.csv',
        ['Challan No', 'Student', 'Period', 'Due Date', 'Net Payable', 'Amount Paid', 'Remaining Balance', 'Status'],
        rows
      );
    };

    const exportAttendanceReport = () => {
      const rows = state.studentProfiles.map((sp) => {
        const u = state.users.find((usr) => usr.id === sp.userId);
        const recs = state.attendanceRecords.filter((r) => r.studentId === sp.userId);
        const stats = calculateAttendanceStats(recs, state.schoolSettings.approvedLeaveCountsAsPresent);
        return [
          sp.admissionNo,
          u?.fullName || '',
          stats.totalDays,
          stats.present,
          stats.absent,
          stats.late,
          stats.approvedLeave,
          `${stats.percentage}%`,
        ];
      });
      exportCSV(
        'northstar_attendance_summary_report.csv',
        ['Admission No', 'Student Name', 'Total Sessions', 'Present', 'Absent', 'Late', 'Approved Leave', 'Attendance %'],
        rows
      );
    };

    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Reports &amp; CSV Exports
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Download clean spreadsheet reports for student rosters, fee payments, and attendance records.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Student Roster Report
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                List of {state.studentProfiles.length} enrolled students with admission numbers, classes, and parent contacts.
              </p>
            </div>
            <button
              onClick={exportStudentRoster}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Students CSV
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Fee Collection &amp; Balances Report
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Summary of all {state.feeChallans.length} fee bills, recorded payments, and remaining balances.
              </p>
            </div>
            <button
              onClick={exportFinancialReport}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Fees CSV
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Attendance Summary Report
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Student-by-student breakdown of Present, Absent, Late, and Approved Leave counts.
              </p>
            </div>
            <button
              onClick={exportAttendanceReport}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Attendance CSV
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 12. IMMUTABLE AUDIT LOGS
  // ---------------------------------------------------------------------------
  if (activeTab === 'audit') {
    const filteredLogs = state.auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(auditSearch.toLowerCase()) ||
        l.actorName.toLowerCase().includes(auditSearch.toLowerCase()) ||
        l.module.toLowerCase().includes(auditSearch.toLowerCase()) ||
        l.details.toLowerCase().includes(auditSearch.toLowerCase())
    );

    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Security & Operational Audit Trail ({filteredLogs.length})
            </h2>
            <p className="text-xs text-slate-500">
              Chronological record of administrative, grading, attendance amendment, and financial events.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter by actor, module, or action..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-3 px-4 font-semibold">Timestamp (UTC)</th>
                <th className="py-3 px-4 font-semibold">Actor & Role</th>
                <th className="py-3 px-4 font-semibold">Module</th>
                <th className="py-3 px-4 font-semibold">Action</th>
                <th className="py-3 px-4 font-semibold">Target Reference</th>
                <th className="py-3 px-4 font-semibold">Audit Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {log.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                    {log.actorName} <span className="text-slate-400">· {log.actorRole}</span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">{log.module}</td>
                  <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{log.action}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{log.targetRef}</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 13. SCHOOL SETTINGS & INSTITUTIONAL CONFIGURATION
  // ---------------------------------------------------------------------------
  if (activeTab === 'school-settings') {
    const handleSaveSettings = async (e: React.FormEvent) => {
      e.preventDefault();
      const result = await mutate('UPDATE_SCHOOL_SETTINGS',
        { ...schoolForm, expectedAt: schoolForm.updatedAt }, 'Institutional Settings Saved');
      const savedAt = result.savedAt;
      if (result.ok && savedAt) setSchoolForm(previous => ({ ...previous, updatedAt: savedAt }));
    };

    return (
      <>
      <AcademicCalendar />
      <form
        onSubmit={handleSaveSettings}
        className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 space-y-6 max-w-4xl"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Institutional Branding, Academic Policies & Permission Rules
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Changes update school branding, printed challans, attendance calculations, and teacher fee visibility immediately. Add only verified contact and banking details.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">School Name</label>
            <input
              type="text"
              value={schoolForm.name}
              onChange={(e) => setSchoolForm({ ...schoolForm, name: e.target.value })}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Institutional Motto</label>
            <input
              type="text"
              value={schoolForm.motto}
              onChange={(e) => setSchoolForm({ ...schoolForm, motto: e.target.value })}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Official Email</label>
            <input
              type="email"
              value={schoolForm.email}
              onChange={(e) => setSchoolForm({ ...schoolForm, email: e.target.value })}
              placeholder="Add verified school email"
              className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Official Phone</label>
            <input
              type="text"
              value={schoolForm.phone}
              onChange={(e) => setSchoolForm({ ...schoolForm, phone: e.target.value })}
              placeholder="Add verified school phone"
              className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Campus Address</label>
            <input
              type="text"
              value={schoolForm.address}
              onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })}
              placeholder="Street address (optional)"
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Verified Bank Name (optional)</label>
            <input
              type="text"
              value={schoolForm.bankName}
              onChange={(e) => setSchoolForm({ ...schoolForm, bankName: e.target.value })}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Verified Bank Account / IBAN (optional)</label>
            <input
              type="text"
              value={schoolForm.bankAccountNo}
              onChange={(e) => setSchoolForm({ ...schoolForm, bankAccountNo: e.target.value })}
              className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="font-semibold text-slate-900 dark:text-white">
            Academic & Privacy Governance Policies
          </div>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={schoolForm.approvedLeaveCountsAsPresent}
              onChange={(e) =>
                setSchoolForm({ ...schoolForm, approvedLeaveCountsAsPresent: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Count Approved Leave toward positive student attendance percentage calculations</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={schoolForm.allowDecimalMarks}
              onChange={(e) => setSchoolForm({ ...schoolForm, allowDecimalMarks: e.target.checked })}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Permit decimal marks (e.g. 87.5) in faculty assessment score sheets</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={schoolForm.teacherCanViewFeeStatus}
              onChange={(e) =>
                setSchoolForm({ ...schoolForm, teacherCanViewFeeStatus: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Authorize Class Teachers to view summary student fee status indicator (paid/overdue)</span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={schoolForm.teacherFeeCollectionEnabled}
              onChange={(e) =>
                setSchoolForm({ ...schoolForm, teacherFeeCollectionEnabled: e.target.checked })
              }
              className="mt-0.5 rounded border-slate-300 text-indigo-600"
            />
            <span>
              Authorize teachers to record cash received from students in their assigned sections and submit cash handovers. Administrators retain verification and reconciliation authority.
            </span>
          </label>
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 bg-[#1e5b48] hover:bg-[#174a3b] text-white text-xs font-semibold rounded-xl cursor-pointer"
        >
          Save School Settings
        </button>
      </form>
      </>
    );
  }

  // ---------------------------------------------------------------------------
  // 14. PROFILE & SECURITY (PASSWORD CHANGE)
  // ---------------------------------------------------------------------------
  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (
      newPwd.length < 8 ||
      !/[a-z]/.test(newPwd) ||
      !/[A-Z]/.test(newPwd) ||
      !/\d/.test(newPwd)
    ) {
      setPwdMsg({
        type: 'err',
        text: 'Password must be at least 8 characters and include uppercase, lowercase, and numeric characters.',
      });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMsg({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    const res = await changePassword(currentPwd, newPwd);
    if (!res.ok) {
      setPwdMsg({ type: 'err', text: res.error || 'Password update failed.' });
    } else {
      setPwdMsg({ type: 'ok', text: 'Your password has been updated successfully.' });
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
    }
  };

  return (
    <div className="max-w-xl bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 space-y-5">
      <div>
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Account Security & Password Verification
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Signed in as <span className="font-semibold">{currentUser?.fullName}</span> (
          <span className="font-mono">{currentUser?.email}</span> · {currentUser?.role})
        </p>
      </div>

      {pwdMsg && (
        <div
          className={`p-3 rounded-lg text-xs border ${
            pwdMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {pwdMsg.text}
        </div>
      )}

      <form onSubmit={handlePasswordChange} className="space-y-4 text-xs">
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Current Password
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={currentPwd}
            onChange={(e) => setCurrentPwd(e.target.value)}
            autoComplete="current-password"
            className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            required
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            New Password
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={newPwd}
            onChange={(e) => setNewPwd(e.target.value)}
            autoComplete="new-password"
            className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            required
          />
          <p className="mt-1 text-[11px] text-slate-500">
            At least 8 characters, including uppercase, lowercase, and a number.
          </p>
        </div>
        <div>
          <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
            Confirm New Password
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={confirmPwd}
            onChange={(e) => setConfirmPwd(e.target.value)}
            autoComplete="new-password"
            className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            required
          />
        </div>
        <button
          type="button"
          onClick={() => setShowPasswords((visible) => !visible)}
          aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        >
          {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {showPasswords ? 'Hide passwords' : 'Show passwords'}
        </button>
        <button
          type="submit"
          className="px-4 py-2.5 bg-[#1e5b48] hover:bg-[#174a3b] text-white font-semibold rounded-xl cursor-pointer"
        >
          Update Password
        </button>
      </form>
    </div>
  );
};
