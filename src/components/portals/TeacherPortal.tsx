import { useSheet } from '../ui/useSheet.tsx';
import { attendanceVersion, marksVersion } from '../../utils/editVersion.ts';
import { assignmentTime } from '../../utils/timetable.ts';
import { activePeriod } from '../../utils/academicCalendar.ts';
import { attendanceRegister } from '../../utils/attendanceRegister.ts';
import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Users,
  CalendarCheck,
  FileSpreadsheet,
  Megaphone,
  CheckCircle2,
  Plus,
  Search,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import {
  AttendanceStatus,
  calculateAttendanceStats,
  calculateChallanSummary,
  calculateGrade,
} from '../../types/erp.ts';
import { StatusIndicator } from '../ui/PrintDocuments.tsx';
import { formatPKR, getPakistanDate } from '../../utils/localization.ts';

interface TeacherPortalProps {
  initialSection?: string;
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

const formatTeacherMoney = (amount: number, _currency: string) => formatPKR(amount);

export const TeacherPortal: React.FC<TeacherPortalProps> = ({ activeTab, setActiveTab, initialSection }) => {
  const { state, currentUser, mutate, changePassword, exportCSV, isMutating } = useERP();

  const myAssignments = state.teacherAssignments.filter((ta) => ta.teacherId === currentUser?.id);
  const mySectionIds = Array.from(new Set(myAssignments.map((ta) => ta.sectionId)));
  const mySections = state.sections.filter(
    (s) => mySectionIds.includes(s.id) || s.classTeacherId === currentUser?.id
  );

  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    mySections.find(s=>s.id===initialSection)?.id || mySections[0]?.id || ''
  );
  const [classDetailTab, setClassDetailTab] = useState<
    'overview' | 'students' | 'attendance' | 'assessments' | 'results' | 'announcements'
  >('overview');
  const [rosterSearch, setRosterSearch] = useState('');

  // Attendance Recording State
  const [attDate, setAttDate] = useState(() => getPakistanDate());
  const [attEdits, setAttEdits] = useState<
    Record<string, { status: AttendanceStatus; remarks: string }>
  >({});
  const [attendanceError, setAttendanceError] = useState('');
  const hasUnsavedAttendance = !!attendanceError || Object.keys(attEdits).length > 0;
  const [marksSavedBanner, setMarksSavedBanner] = useState<string | null>(null);

  const enrolledInSelectedSection = state.studentProfiles.filter(
    (sp) => sp.sectionId === selectedSectionId
  );

  const register = useMemo(
    () => activeTab === 'attendance'
      ? attendanceRegister(state.attendanceRecords, state.studentProfiles, selectedSectionId, attDate)
      : null,
    [activeTab, state.attendanceRecords, state.studentProfiles, selectedSectionId, attDate]
  );

  // Assessment Creation State
  const [quizTitle, setQuizTitle] = useState('');
  const [quizType, setQuizType] = useState<
    'Quiz' | 'Assignment' | 'CP' | 'Midterm Exam' | 'Final Exam' | 'Lab Practical'
  >('Quiz');
  const [quizAssignmentId, setQuizAssignmentId] = useState(myAssignments[0]?.id || '');
  const [quizMaxMarks, setQuizMaxMarks] = useState(0);
  const [quizDueDate, setQuizDueDate] = useState(() => getPakistanDate(7));
  const [quizInstructions, setQuizInstructions] = useState('');

  // Spreadsheet Marks Entry State
  const myAssessments = state.assessments.filter(
    (a) => mySectionIds.includes(a.sectionId) || a.createdBy === currentUser?.id
  );
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string>(
    myAssessments[0]?.id || ''
  );
  const [marksSheet, setMarksSheet] = useState<
    Record<
      string,
      { obtainedMarks: string; teacherRemarks: string; remarksVisibleToStudent: boolean }
    >
  >({});

  const activeAssessment =
    myAssessments.find((a) => a.id === selectedAssessmentId) || myAssessments[0];

  const attendance = useSheet(JSON.stringify([selectedSectionId, attDate]),
    useMemo(() => attendanceVersion(state, selectedSectionId, attDate),
      [selectedSectionId, attDate, state.studentProfiles, state.attendanceRecords]));
  const examId = activeAssessment?.id ?? '';
  const scores = useSheet(examId, useMemo(() => marksVersion(state, examId),
    [examId, state.studentProfiles, state.assessments, state.studentMarks]));
  const editScores = (next: typeof marksSheet) => {
    scores.edit();
    setMarksSavedBanner(null);
    setMarksSheet(next);
  };
  // Live updates to other sections must not clear this in-progress sheet.
  const sheetSnapshot = React.useRef('');
  useEffect(() => {
    if (scores.dirty) return;
    if (!activeAssessment) { sheetSnapshot.current = ''; return; }
    const students = state.studentProfiles.filter(
      (sp) =>
        sp.classId === activeAssessment.classId && sp.sectionId === activeAssessment.sectionId
    );
    const nextMarks: Record<
      string,
      { obtainedMarks: string; teacherRemarks: string; remarksVisibleToStudent: boolean }
    > = {};
    students.forEach((sp) => {
      const existing = state.studentMarks.find(
        (m) => m.assessmentId === activeAssessment.id && m.studentId === sp.userId
      );
      nextMarks[sp.userId] = {
        obtainedMarks: existing ? String(existing.obtainedMarks) : '',
        teacherRemarks: existing?.teacherRemarks || '',
        remarksVisibleToStudent: existing ? existing.remarksVisibleToStudent : true,
      };
    });
    const snapshot = JSON.stringify([activeAssessment.id, nextMarks]);
    if (sheetSnapshot.current === snapshot) return;
    sheetSnapshot.current = snapshot;
    setMarksSheet(nextMarks);
  }, [activeAssessment?.id, state.studentMarks, state.studentProfiles, scores.dirty]);

  // Student Evaluation State
  const [evalStudentId, setEvalStudentId] = useState(
    state.studentProfiles[0]?.userId || ''
  );
  const [evalCategory, setEvalCategory] = useState<
    'Academic Progress' | 'Strengths & Growth' | 'Participation' | 'Classroom Observation'
  >('Academic Progress');
  const [evalNote, setEvalNote] = useState('');
  const [evalStrengths, setEvalStrengths] = useState('');
  const [evalImprovements, setEvalImprovements] = useState('');
  const [evalVisible, setEvalVisible] = useState(true);

  // Teacher Class Announcement State
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annSectionId, setAnnSectionId] = useState(mySections[0]?.id || '');

  // Password State
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdStatus, setPwdStatus] = useState<string | null>(null);
  const [feeCollectionSearch, setFeeCollectionSearch] = useState('');
  const [feeCollectionStudentId, setFeeCollectionStudentId] = useState('');
  const [feeCollectionChallanId, setFeeCollectionChallanId] = useState('');
  const [feeCollectionAmount, setFeeCollectionAmount] = useState('');
  const [teacherCashRequestKey, setTeacherCashRequestKey] = useState(
    () => `teacher-cash-${currentUser?.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const [feeCollectionDate, setFeeCollectionDate] = useState(() => getPakistanDate());
  const [feeCollectionNotes, setFeeCollectionNotes] = useState('');
  const [selectedCashPaymentIds, setSelectedCashPaymentIds] = useState<string[]>([]);
  const [cashHandoverAmount, setCashHandoverAmount] = useState('');
  const [cashHandoverNote, setCashHandoverNote] = useState('');
  const [cashHandoverRequestKey, setCashHandoverRequestKey] = useState(
    () => `cash-handover-${currentUser?.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  // ---------------------------------------------------------------------------
  // 1. TEACHER WORKSPACE OVERVIEW
  // ---------------------------------------------------------------------------
  if (activeTab === 'overview') {
    const tp = state.teacherProfiles.find((p) => p.userId === currentUser?.id);
    const draftAssessmentsCount = myAssessments.filter(
      (a) =>
        a.workflowStatus === 'Draft' ||
        a.workflowStatus === 'Returned' ||
        a.workflowStatus === 'Submitted'
    ).length;
    const publishedAssessmentsCount = myAssessments.filter(
      (a) => a.workflowStatus === 'Approved' || a.workflowStatus === 'Locked'
    ).length;

    return (
      <div className="space-y-6">
        {/* Calm Task-Focused Faculty Header */}
        <div className="ui-panel workspace-banner p-5 sm:p-7 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#64748B] font-mono">
              Teacher Dashboard · {tp?.employeeId || 'EMP'} · {tp?.department || 'Academic Faculty'}
            </div>
            <h1 className="ui-page-title mt-0.5">
              Welcome, {currentUser?.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              Manage your {myAssignments.length} assigned classes, daily attendance, and student marks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab('attendance')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl transition-colors cursor-pointer"
            >
              Take Attendance
            </button>
            <button
              onClick={() => setActiveTab('assessments')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#F6F8FC] hover:bg-slate-200/70 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl cursor-pointer"
            >
              Create Quiz or Assignment
            </button>
            <button
              onClick={() => setActiveTab('marks')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#F6F8FC] hover:bg-slate-200/70 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl cursor-pointer"
            >
              Enter Marks
            </button>
            <button
              onClick={() => setActiveTab('announcements')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#F6F8FC] hover:bg-slate-200/70 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl cursor-pointer"
            >
              Post Class Announcement
            </button>
          </div>
        </div>

        {/* Today's Tasks + Assigned Classes Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Today's Tasks Queue (5 Cols) */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Today&apos;s Tasks
                </h2>
                <p className="text-xs text-[#64748B]">
                  Priority classroom and grading actions for today
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#1e5b48]">4 items</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-[#0F172A] dark:text-white">
                    Attendance to Submit
                  </div>
                  <div className="text-[#64748B] mt-0.5">
                    Verify and finalize today&apos;s attendance for your {mySections.length} assigned section(s).
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('attendance')}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-[#1e5b48] shrink-0 cursor-pointer"
                >
                  Open
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-amber-950 dark:text-amber-200">
                    Draft Marks to Finalize ({draftAssessmentsCount})
                  </div>
                  <div className="text-amber-800 dark:text-amber-300/90 mt-0.5">
                    Complete marks and publish results directly to students when ready.
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('marks')}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 font-semibold text-amber-900 shrink-0 cursor-pointer"
                >
                  Grade
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-[#0F172A] dark:text-white">
                    Published Results ({publishedAssessmentsCount})
                  </div>
                  <div className="text-[#64748B] mt-0.5">
                    Review published marks or update them if a correction is needed.
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('marks')}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
                >
                  Inspect
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-[#0F172A] dark:text-white">
                    Student Evaluations &amp; Feedback Notes
                  </div>
                  <div className="text-[#64748B] mt-0.5">
                    Record structured academic progress and classroom participation observations.
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('evaluations')}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-[#1e5b48] shrink-0 cursor-pointer"
                >
                  Review
                </button>
              </div>
            </div>
          </div>

          {/* Assigned Classes & Teaching Schedule (7 Cols) */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Assigned Classes &amp; Teaching Schedule
                </h2>
                <p className="text-xs text-[#64748B]">
                  Select any class cohort to open its 6-tab classroom workspace
                </p>
              </div>
              <button
                onClick={() => setActiveTab('my-classes')}
                className="text-xs font-semibold text-[#1e5b48] hover:underline cursor-pointer"
              >
                All Class Rosters →
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              {myAssignments.map((ta) => {
                const cls = state.classes.find((c) => c.id === ta.classId);
                const sec = state.sections.find((s) => s.id === ta.sectionId);
                const sub = state.subjects.find((s) => s.id === ta.subjectId);
                const stdCount = state.studentProfiles.filter(
                  (sp) => sp.sectionId === ta.sectionId
                ).length;
                return (
                  <div
                    key={ta.id}
                    className="p-4 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#1e5b48]">
                          {sub?.code}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {stdCount} students
                        </span>
                      </div>
                      <div className="text-sm font-bold text-[#0F172A] dark:text-white mt-1">
                        {sub?.name}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 mt-0.5 font-medium">
                        {cls?.name} · {sec?.name} ({sec?.room})
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 mt-1">
                        {assignmentTime(state, ta)}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2">
                      <button
                        onClick={() => {
                          setSelectedSectionId(ta.sectionId);
                          setClassDetailTab('overview');
                          setActiveTab('my-classes');
                        }}
                        className="font-semibold text-[#1e5b48] hover:underline cursor-pointer"
                      >
                        Open Class Detail
                      </button>
                      <button
                        onClick={() => {
                          setSelectedSectionId(ta.sectionId);
                          setActiveTab('attendance');
                        }}
                        className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
                      >
                        Attendance →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. CLASS DETAIL WORKSPACE (6 TABS: OVERVIEW, STUDENTS, ATTENDANCE, ASSESSMENTS, RESULTS, ANNOUNCEMENTS)
  // ---------------------------------------------------------------------------
  if (activeTab === 'my-classes') {
    const activeSec = mySections.find((s) => s.id === selectedSectionId) || mySections[0];
    const activeCls = state.classes.find((c) => c.id === activeSec?.classId);
    const sectionAssignments = myAssignments.filter((ta) => ta.sectionId === activeSec?.id);
    const sectionAssessments = myAssessments.filter((a) => a.sectionId === activeSec?.id);
    const sectionAnnouncements = state.announcements.filter(
      (ann) => ann.targetClassId === activeCls?.id || ann.audienceType === 'All'
    );

    const filteredRoster = enrolledInSelectedSection.filter((sp) => {
      const u = state.users.find((usr) => usr.id === sp.userId);
      return (
        u?.fullName.toLowerCase().includes(rosterSearch.toLowerCase()) ||
        sp.admissionNo.toLowerCase().includes(rosterSearch.toLowerCase())
      );
    });

    const sectionAttRecords = state.attendanceRecords.filter((r) => r.sectionId === activeSec?.id);
    const sectionAttStats = calculateAttendanceStats(
      sectionAttRecords,
      state.schoolSettings.approvedLeaveCountsAsPresent
    );

    return (
      <div className="space-y-5">
        {/* Class Detail Header & Section Switcher */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono text-[#1e5b48]">
              CLASS DETAIL WORKSPACE · {activeSec?.room}
            </div>
            <h1 className="text-lg font-bold text-[#0F172A] dark:text-white mt-0.5">
              {activeCls?.name} · {activeSec?.name}
            </h1>
            <p className="text-xs text-[#64748B]">
              {enrolledInSelectedSection.length} Enrolled Students · Overall Section Attendance:{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                {sectionAttStats.percentage}%
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedSectionId}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className="px-3.5 py-2 text-xs font-medium bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
            >
              {mySections.map((sec) => {
                const cls = state.classes.find((c) => c.id === sec.classId);
                return (
                  <option key={sec.id} value={sec.id}>
                    {cls?.name} · {sec.name}
                  </option>
                );
              })}
            </select>
            <button
              onClick={() => setActiveTab('attendance')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer"
            >
              Take Attendance
            </button>
          </div>
        </div>

        {/* 6 Clean Class Detail Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl overflow-x-auto">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'students', label: `Students (${enrolledInSelectedSection.length})` },
            { id: 'attendance', label: 'Attendance' },
            { id: 'assessments', label: `Assessments (${sectionAssessments.length})` },
            { id: 'results', label: 'Results' },
            { id: 'announcements', label: 'Announcements' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setClassDetailTab(t.id as any)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                classDetailTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {classDetailTab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-2">
              <div className="text-slate-500">Subjects Taught in This Section</div>
              {sectionAssignments.map((sa) => {
                const sub = state.subjects.find((s) => s.id === sa.subjectId);
                return (
                  <div key={sa.id} className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {sub?.name} ({sub?.code})
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {assignmentTime(state, sa)}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-2">
              <div className="text-slate-500">Attendance Standing</div>
              <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {sectionAttStats.percentage}%
              </div>
              <div className="font-mono text-slate-500">
                {sectionAttStats.present} Present · {sectionAttStats.absent} Absent ·{' '}
                {sectionAttStats.late} Late
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-2">
              <div className="text-slate-500">Section Assessments</div>
              <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {sectionAssessments.length}
              </div>
              <button
                onClick={() => setActiveTab('assessments')}
                className="text-xs font-semibold text-[#1e5b48] hover:underline cursor-pointer"
              >
                + Create New Assessment
              </button>
            </div>
          </div>
        )}

        {classDetailTab === 'students' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Search student by name or admission ID..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
                />
              </div>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F6F8FC] dark:bg-slate-800/60 border-b border-[#E2E8F0] dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Roll / Admission No.</th>
                  <th className="py-3 px-4 font-semibold">Student Name</th>
                  <th className="py-3 px-4 font-semibold">Attendance Rate</th>
                  <th className="py-3 px-4 font-semibold">Guardian Contact</th>
                  {state.schoolSettings.teacherCanViewFeeStatus && (
                    <th className="py-3 px-4 font-semibold">Authorized Fee Standing</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRoster.map((sp) => {
                  const u = state.users.find((usr) => usr.id === sp.userId);
                  const recs = state.attendanceRecords.filter((r) => r.studentId === sp.userId);
                  const att = calculateAttendanceStats(
                    recs,
                    state.schoolSettings.approvedLeaveCountsAsPresent
                  );
                  const challans = state.feeChallans.filter((c) => c.studentId === sp.userId);
                  const hasOverdue = challans.some(
                    (c) =>
                      calculateChallanSummary(c, state.payments, state.fines).computedStatus ===
                      'Overdue'
                  );

                  return (
                    <tr key={sp.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {sp.rollNo} · <span className="text-slate-500">{sp.admissionNo}</span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {u?.fullName}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold tabular-nums">
                        {att.percentage}%
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                        {sp.guardianName} · <span className="font-mono">{sp.guardianPhone}</span>
                      </td>
                      {state.schoolSettings.teacherCanViewFeeStatus && (
                        <td className="py-3 px-4">
                          <StatusIndicator status={hasOverdue ? 'Overdue' : 'Paid'} />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {classDetailTab === 'attendance' && (
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-slate-900 dark:text-white">
                Recent Section Attendance Sessions
              </div>
              <button
                onClick={() => setActiveTab('attendance')}
                className="font-semibold text-[#1e5b48] hover:underline cursor-pointer"
              >
                Open Full Attendance Register →
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sectionAttRecords.slice(0, 8).map((r) => {
                const stUser = state.users.find((u) => u.id === r.studentId);
                return (
                  <div key={r.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-medium text-slate-900 dark:text-white">
                        {stUser?.fullName}
                      </span>{' '}
                      · <span className="font-mono text-slate-500">{r.date}</span>
                    </div>
                    <StatusIndicator status={r.status} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {classDetailTab === 'assessments' && (
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-slate-900 dark:text-white">
                Section Assessments &amp; Quizzes
              </div>
              <button
                onClick={() => setActiveTab('assessments')}
                className="font-semibold text-[#1e5b48] hover:underline cursor-pointer"
              >
                + Create Assessment
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sectionAssessments.map((ass) => (
                <div key={ass.id} className="py-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{ass.title}</div>
                    <div className="text-slate-500 font-mono mt-0.5">
                      {ass.type} · Max {ass.maxMarks} · Due {ass.dueDate}
                    </div>
                  </div>
                  <StatusIndicator status={ass.workflowStatus} />
                </div>
              ))}
            </div>
          </div>
        )}

        {classDetailTab === 'results' && (
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-slate-900 dark:text-white">
                Section Grading &amp; Results Summary
              </div>
              <button
                onClick={() => setActiveTab('marks')}
                className="font-semibold text-[#1e5b48] hover:underline cursor-pointer"
              >
                Open Marks Spreadsheet →
              </button>
            </div>
            <p className="text-slate-500">
              Select any assessment in the Marks &amp; Gradebook tab to enter scores or export CSV grade sheets.
            </p>
          </div>
        )}

        {classDetailTab === 'announcements' && (
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-slate-900 dark:text-white">
                Class Notices &amp; Reminders
              </div>
              <button
                onClick={() => setActiveTab('announcements')}
                className="font-semibold text-[#1e5b48] hover:underline cursor-pointer"
              >
                + Post Class Notice
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sectionAnnouncements.map((ann) => (
                <div key={ann.id} className="py-3">
                  <div className="font-semibold text-slate-900 dark:text-white">{ann.title}</div>
                  <p className="text-slate-500 mt-0.5">{ann.message}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (activeTab === 'my-students') {
    const assignedStudents = state.studentProfiles.filter((profile) =>
      mySections.some((section) => section.id === profile.sectionId)
    );
    const filteredStudents = assignedStudents.filter((profile) => {
      const student = state.users.find((user) => user.id === profile.userId);
      const query = rosterSearch.trim().toLocaleLowerCase();
      return (
        !query ||
        student?.fullName.toLocaleLowerCase().includes(query) ||
        profile.admissionNo.toLocaleLowerCase().includes(query) ||
        profile.rollNo.toLocaleLowerCase().includes(query)
      );
    });

    return (
      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-[#E2E8F0] p-4 dark:border-slate-800">
          <label className="relative block w-full sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={rosterSearch}
              onChange={(event) => setRosterSearch(event.target.value)}
              placeholder="Search assigned students"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F6F8FC] py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left text-xs">
            <thead className="bg-[#F6F8FC] text-slate-500 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Admission No.</th>
                <th className="px-4 py-3 font-semibold">Class</th>
                <th className="px-4 py-3 font-semibold">Section</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredStudents.map((profile) => (
                <tr key={profile.userId}>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                    {state.users.find((user) => user.id === profile.userId)?.fullName}
                  </td>
                  <td className="px-4 py-3 font-mono">{profile.admissionNo}</td>
                  <td className="px-4 py-3">{state.classes.find((item) => item.id === profile.classId)?.name}</td>
                  <td className="px-4 py-3">{state.sections.find((item) => item.id === profile.sectionId)?.name}</td>
                </tr>
              ))}
              {!filteredStudents.length && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No students are assigned to your classes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. CLASSROOM ATTENDANCE RECORDING (FAST WORKSPACE + UNSAVED INDICATOR)
  // ---------------------------------------------------------------------------
  if (activeTab === 'attendance' && register) {
    const activeSec = mySections.find((s) => s.id === selectedSectionId);
    const canSave = !!activeSec && !!attDate && enrolledInSelectedSection.length > 0;
    const entry = (id: string) => attEdits[id] ?? register.rows.get(id) ?? { status: 'Present' as const, remarks: '' };
    const switchRegister = (change: () => void) => {
      if (hasUnsavedAttendance && !window.confirm('Discard unsaved attendance changes?')) return;
      attendance.clear();
      setAttEdits({});
      setAttendanceError('');
      change();
    };

    const markAllPresent = () => {
      const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
      enrolledInSelectedSection.forEach((sp) => {
        next[sp.userId] = {
          status: 'Present',
          remarks: entry(sp.userId).remarks,
        };
      });
      attendance.edit();
      setAttEdits(next);
      setAttendanceError('');
    };

    const handleSaveAttendance = async (sessionState: 'Draft' | 'Saved' | 'Finalized') => {
      if (!activeSec || !canSave || isMutating) return;
      setAttendanceError('');
      const entries = enrolledInSelectedSection.map((sp) => ({
        studentId: sp.userId,
        status: entry(sp.userId).status,
        remarks: entry(sp.userId).remarks,
      }));
      const res = await mutate(
        'SAVE_ATTENDANCE_BATCH',
        {
          classId: activeSec.classId,
          sectionId: activeSec.id,
          date: attDate,
          expected: attendance.expected(),
          sessionState,
          entries,
        },
        `Attendance ${sessionState} for ${attDate}`
      );
      if (res.ok) {
        attendance.clear();
        setAttEdits({});
      } else {
        setAttendanceError(res.error || 'Attendance could not be saved.');
      }
    };

    const draftCounts = enrolledInSelectedSection.reduce(
      (acc, sp) => {
        const st = entry(sp.userId).status;
        if (st === 'Present') acc.present++;
        else if (st === 'Absent') acc.absent++;
        else if (st === 'Late') acc.late++;
        else acc.leave++;
        return acc;
      },
      { present: 0, absent: 0, late: 0, leave: 0 }
    );

    return (
      <fieldset disabled={isMutating} aria-busy={isMutating} className="min-w-0 space-y-5">
        {attendance.warning}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Classroom Attendance Register
              </h2>
              {hasUnsavedAttendance && (
                <span className="text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-400">
                  · Unsaved changes
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Live Summary: <span className="font-mono font-semibold text-emerald-700">{draftCounts.present} Present</span> ·{' '}
              <span className="font-mono font-semibold text-red-700">{draftCounts.absent} Absent</span> ·{' '}
              <span className="font-mono font-semibold text-amber-700">{draftCounts.late} Late</span> ·{' '}
              <span className="font-mono font-semibold text-slate-600">{draftCounts.leave} Leave</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <select
              value={selectedSectionId}
              aria-label="Attendance section"
              onChange={(e) => switchRegister(() => setSelectedSectionId(e.target.value))}
              className="px-3 py-2 bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
            >
              {mySections.map((sec) => {
                const cls = state.classes.find((c) => c.id === sec.classId);
                return (
                  <option key={sec.id} value={sec.id}>
                    {cls?.name} · {sec.name}
                  </option>
                );
              })}
            </select>
            <input
              type="date"
              value={attDate}
              aria-label="Attendance date"
              onChange={(e) => switchRegister(() => setAttDate(e.target.value))}
              className="px-3 py-2 font-mono bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
            />
            <button
              type="button"
              disabled={!canSave}
              onClick={markAllPresent}
              className="px-3.5 py-2 font-semibold text-slate-700 dark:text-slate-200 bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl hover:bg-slate-200/70 cursor-pointer"
            >
              Mark All Present
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6F8FC] dark:bg-slate-800/60 border-b border-[#E2E8F0] dark:border-slate-800 text-slate-500">
                <th className="py-3 px-4 font-semibold">Roll No.</th>
                <th className="py-3 px-4 font-semibold">Student Name</th>
                <th className="py-3 px-4 font-semibold">Attendance Status</th>
                <th className="py-3 px-4 font-semibold">Classroom Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {enrolledInSelectedSection.map((sp) => {
                const u = state.users.find((usr) => usr.id === sp.userId);
                const current = entry(sp.userId);
                return (
                  <tr key={sp.userId} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono tabular-nums">{sp.rollNo}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                      {u?.fullName}
                    </td>
                    <td className="py-3 px-4">
                      <div className="inline-flex items-center gap-1 p-1 bg-[#F6F8FC] dark:bg-slate-800 rounded-xl border border-[#E2E8F0] dark:border-slate-700">
                        {(['Present', 'Absent', 'Late', 'Approved Leave'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            aria-pressed={current.status === st}
                            onClick={() => {
                              attendance.edit();
                              setAttEdits({
                                ...attEdits,
                                [sp.userId]: { ...current, status: st },
                              });
                              setAttendanceError('');
                            }}
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                              current.status === st
                                ? 'bg-[#1e5b48] text-white font-semibold'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="text"
                        value={current.remarks}
                        onChange={(e) => {
                          attendance.edit();
                          setAttEdits({
                            ...attEdits,
                            [sp.userId]: { ...current, remarks: e.target.value },
                          });
                          setAttendanceError('');
                        }}
                        placeholder="Optional note..."
                        className="w-full px-3 py-1.5 bg-[#F6F8FC] dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="p-4 bg-[#F6F8FC] dark:bg-slate-800/40 border-t border-[#E2E8F0] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div role="status" className="text-xs text-slate-600 dark:text-slate-300">
              {attendanceError && <p className="text-red-700 dark:text-red-300">{attendanceError}</p>}
              {isMutating ? 'Saving…' : hasUnsavedAttendance
                ? 'You have unsaved attendance changes for this class.'
                : register.status}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={!canSave}
                onClick={() => handleSaveAttendance('Draft')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-xl hover:bg-white cursor-pointer"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={!canSave}
                onClick={() => handleSaveAttendance('Finalized')}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer"
              >
                Save Attendance
              </button>
            </div>
          </div>
        </div>
      </fieldset>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. CREATE QUIZZES & ASSIGNMENTS
  // ---------------------------------------------------------------------------
  if (activeTab === 'assessments') {
    const { year, term } = activePeriod(state);
    const handleCreateQuiz = async (e: React.FormEvent) => {
      e.preventDefault();
      const ta = myAssignments.find((a) => a.id === quizAssignmentId) || myAssignments[0];
      if (!ta) return;
      const res = await mutate(
        'CREATE_ASSESSMENT',
        {
          title: quizTitle,
          type: quizType,
          classId: ta.classId,
          sectionId: ta.sectionId,
          subjectId: ta.subjectId,
          maxMarks: quizMaxMarks,
          passMarks: Math.round(quizMaxMarks * 0.4),
          scheduledDate: quizDueDate,
          dueDate: quizDueDate,
          instructions: quizInstructions,
        },
        `${quizType} Created`
      );
      if (res.ok) {
        setQuizTitle('');
        setQuizInstructions('');
        setActiveTab('marks');
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleCreateQuiz}
          className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4 text-xs h-fit"
        >
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Create Quiz, Assignment, CP, Midterm or Final Marks
          </h2>
          <p>{term ? year?.name + ' · ' + term.name + ' · ' + term.startDate + ' – ' + term.endDate
            : 'Ask a school administrator to activate an academic term before creating assessments.'}</p>
          <div>
            <label className="block font-medium mb-1">Assigned Class & Subject</label>
            <select
              value={quizAssignmentId}
              onChange={(e) => setQuizAssignmentId(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {myAssignments.map((ta) => {
                const cls = state.classes.find((c) => c.id === ta.classId);
                const sec = state.sections.find((s) => s.id === ta.sectionId);
                const sub = state.subjects.find((s) => s.id === ta.subjectId);
                return (
                  <option key={ta.id} value={ta.id}>
                    {cls?.name} ({sec?.name}) — {sub?.name}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Title</label>
            <input
              type="text"
              value={quizTitle}
              onChange={(e) => setQuizTitle(e.target.value)}
              placeholder="e.g. Rotational Kinematics Problem Set #5"
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-medium mb-1">Category</label>
              <select
                value={quizType}
                onChange={(e) => setQuizType(e.target.value as any)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Quiz">Quiz</option>
                <option value="Assignment">Assignment</option>
                <option value="CP">CP</option>
                <option value="Midterm Exam">Midterm Exam</option>
                <option value="Final Exam">Final Exam</option>
                <option value="Lab Practical">Lab Practical</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Max Marks</label>
              <input
                type="number"
                min={5}
                value={quizMaxMarks}
                onChange={(e) => setQuizMaxMarks(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Due Date</label>
              <input
                type="date"
                min={term?.startDate} max={term?.endDate} value={quizDueDate}
                onChange={(e) => setQuizDueDate(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                required
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Student Instructions</label>
            <textarea
              rows={3}
              value={quizInstructions}
              onChange={(e) => setQuizInstructions(e.target.value)}
              placeholder="Specify submission format, allowed calculators, or rubric criteria..."
              className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <button
            type="submit" disabled={!term}
            className="w-full py-2.5 bg-[#1e5b48] hover:bg-[#174a3b] text-white font-semibold rounded-xl cursor-pointer disabled:opacity-50"
          >
            Create Assessment &amp; Open Marks Sheet
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {myAssessments.map((ass) => {
            const cls = state.classes.find((c) => c.id === ass.classId);
            const sec = state.sections.find((s) => s.id === ass.sectionId);
            const sub = state.subjects.find((s) => s.id === ass.subjectId);
            return (
              <div
                key={ass.id}
                className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">
                    {ass.type} · {cls?.name} ({sec?.name}) · {sub?.name}
                  </span>
                  <StatusIndicator status={ass.workflowStatus} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{ass.title}</h3>
                <p className="text-slate-600 dark:text-slate-400">{ass.instructions}</p>
                <div className="flex items-center justify-between pt-2">
                  <span className="font-mono text-slate-500">
                    Max Marks: {ass.maxMarks} · Due: {ass.dueDate}
                  </span>
                  <button
                    onClick={() => {
                      if (scores.dirty && examId !== ass.id) {
                        if (!window.confirm('Discard unsaved marks?')) return;
                        scores.clear();
                      }
                      setSelectedAssessmentId(ass.id);
                      setActiveTab('marks');
                    }}
                    className="font-semibold text-[#1e5b48] hover:underline cursor-pointer"
                  >
                    Enter / Review Marks →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 5. SPREADSHEET MARKS ENTRY
  // ---------------------------------------------------------------------------
  if (activeTab === 'marks') {
    const studentsInAss = activeAssessment
      ? state.studentProfiles.filter(
          (sp) =>
            sp.classId === activeAssessment.classId &&
            sp.sectionId === activeAssessment.sectionId
        )
      : [];

    const saveMarks = async (publishResults: boolean) => {
      if (!activeAssessment) return;
      const filled = studentsInAss.filter(sp => marksSheet[sp.userId]?.obtainedMarks.trim());
      if (!filled.length) return window.alert('Enter at least one mark. Use 0 for a zero score.');
      if (filled.length < studentsInAss.length && !window.confirm(
        'Blank rows will stay unchanged. Continue with only the entered marks?'
      )) return;
      const marksEntries = filled.map((sp) => ({
        studentId: sp.userId,
        obtainedMarks: Number(marksSheet[sp.userId].obtainedMarks),
        teacherRemarks: marksSheet[sp.userId]?.teacherRemarks || '',
        remarksVisibleToStudent: marksSheet[sp.userId]?.remarksVisibleToStudent !== false,
      }));
      const res = await mutate(
        'SAVE_ASSESSMENT_MARKS',
        {
          assessmentId: activeAssessment.id,
          expected: scores.expected(),
          marksEntries,
          publishResults,
        },
        publishResults ? 'Marks Published to Students' : 'Draft Marks Saved'
      );
      if (res.ok) {
        scores.clear();
        setMarksSavedBanner(
          publishResults
            ? 'Marks published directly to students.'
            : 'Draft marks saved.'
        );
      }
    };

    return (
      <fieldset disabled={isMutating} className="min-w-0 space-y-5">
        {scores.warning}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Enter Student Marks
            </h2>
            <p className="text-xs text-slate-500">
              {activeAssessment
                ? `Enter marks up to the maximum score (${activeAssessment.maxMarks}) and add optional feedback notes.`
                : 'Select an assessment to enter marks.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={activeAssessment?.id || ''}
              onChange={(e) => {
                if (scores.dirty && !window.confirm('Discard unsaved marks?')) return;
                scores.clear();
                setSelectedAssessmentId(e.target.value);
                setMarksSavedBanner(null);
              }}
              className="px-3.5 py-2 text-xs bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
            >
              {myAssessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({a.workflowStatus})
                </option>
              ))}
            </select>
            {activeAssessment && <StatusIndicator status={activeAssessment.workflowStatus} />}
          </div>
        </div>

        {activeAssessment && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Admission / Roll</th>
                  <th className="py-3 px-4 font-semibold">Student Name</th>
                  <th className="py-3 px-4 font-semibold w-36">
                    Obtained (Max {activeAssessment.maxMarks})
                  </th>
                  <th className="py-3 px-4 font-semibold">Computed Grade</th>
                  <th className="py-3 px-4 font-semibold">Subject Remarks</th>
                  <th className="py-3 px-4 font-semibold">Student Visible</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {studentsInAss.map((sp) => {
                  const u = state.users.find((usr) => usr.id === sp.userId);
                  const row = marksSheet[sp.userId] || {
                    obtainedMarks: '',
                    teacherRemarks: '',
                    remarksVisibleToStudent: true,
                  };
                  const numVal = Number(row.obtainedMarks || 0);
                  const isInvalid = numVal < 0 || numVal > activeAssessment.maxMarks;
                  const calc = calculateGrade(numVal, activeAssessment.maxMarks);

                  return (
                    <tr key={sp.userId}>
                      <td className="py-2.5 px-4 font-mono">
                        {sp.rollNo} · <span className="text-slate-400">{sp.admissionNo}</span>
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                        {u?.fullName}
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          min={0}
                          max={activeAssessment.maxMarks}
                          step={state.schoolSettings.allowDecimalMarks ? '0.5' : '1'}
                          value={row.obtainedMarks}
                          onChange={(e) =>
                            editScores({
                              ...marksSheet,
                              [sp.userId]: { ...row, obtainedMarks: e.target.value },
                            })
                          }
                          className={`w-28 px-2.5 py-1.5 font-mono text-right rounded-lg border ${
                            isInvalid
                              ? 'border-red-500 bg-red-50 text-red-900'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono">
                        {row.obtainedMarks.trim() ? <><span className="font-bold">{calc.grade}</span> ({calc.percentage}%)</> : '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          value={row.teacherRemarks}
                          onChange={(e) =>
                            editScores({
                              ...marksSheet,
                              [sp.userId]: { ...row, teacherRemarks: e.target.value },
                            })
                          }
                          placeholder="Feedback note..."
                          className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          checked={row.remarksVisibleToStudent}
                          onChange={(e) =>
                            editScores({
                              ...marksSheet,
                              [sp.userId]: {
                                ...row,
                                remarksVisibleToStudent: e.target.checked,
                              },
                            })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="p-4 bg-[#F6F8FC] dark:bg-slate-800/40 border-t border-[#E2E8F0] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  {marksSavedBanner && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      {marksSavedBanner}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={activeAssessment.workflowStatus === 'Locked' || activeAssessment.workflowStatus === 'Approved'}
                    onClick={() => saveMarks(false)}
                    className="disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl hover:bg-white cursor-pointer"
                  >
                    Save Draft Marks
                  </button>
                  <button
                    type="button"
                    disabled={activeAssessment.workflowStatus === 'Locked'}
                    onClick={() => saveMarks(true)}
                    className="disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer"
                  >
                    Publish Results
                  </button>
                </div>
            </div>
          </div>
        )}
      </fieldset>
    );
  }

  // ---------------------------------------------------------------------------
  // 6. STUDENT EVALUATION & REMARKS
  // ---------------------------------------------------------------------------
  if (activeTab === 'evaluations') {
    const handleAddEval = async (e: React.FormEvent) => {
      e.preventDefault();
      const res = await mutate(
        'ADD_STUDENT_EVALUATION',
        {
          studentId: evalStudentId,
          subjectId: myAssignments[0]?.subjectId || '',
          category: evalCategory,
          note: evalNote,
          strengths: evalStrengths,
          improvementAreas: evalImprovements,
          isVisibleToStudent: evalVisible,
        },
        'Student Evaluation Saved'
      );
      if (res.ok) {
        setEvalNote('');
        setEvalStrengths('');
        setEvalImprovements('');
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleAddEval}
          className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs h-fit"
        >
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Record Student Academic Evaluation
          </h2>
          <p className="text-slate-500">
            Separate private internal faculty notes from evaluations visible on the student portal.
          </p>
          <div>
            <label className="block font-medium mb-1">Select Assigned Student</label>
            <select
              value={evalStudentId}
              onChange={(e) => setEvalStudentId(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {state.studentProfiles.map((sp) => {
                const u = state.users.find((usr) => usr.id === sp.userId);
                return (
                  <option key={sp.userId} value={sp.userId}>
                    {u?.fullName} ({sp.admissionNo})
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Evaluation Category</label>
            <select
              value={evalCategory}
              onChange={(e) => setEvalCategory(e.target.value as any)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="Academic Progress">Academic Progress</option>
              <option value="Strengths & Growth">Strengths & Growth</option>
              <option value="Participation">Participation</option>
              <option value="Classroom Observation">Classroom Observation</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Observation / Progress Summary</label>
            <textarea
              rows={3}
              value={evalNote}
              onChange={(e) => setEvalNote(e.target.value)}
              placeholder="Detailed evaluation note..."
              className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Key Strengths</label>
            <input
              type="text"
              value={evalStrengths}
              onChange={(e) => setEvalStrengths(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Areas for Improvement</label>
            <input
              type="text"
              value={evalImprovements}
              onChange={(e) => setEvalImprovements(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={evalVisible}
              onChange={(e) => setEvalVisible(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Make visible to Student & Guardian (Uncheck for Private Internal Note)</span>
          </label>
          <button
            type="submit"
            className="w-full py-2.5 bg-[#1e5b48] hover:bg-[#174a3b] text-white font-semibold rounded-xl cursor-pointer"
          >
            Save Student Note
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {state.studentEvaluations.map((ev) => {
            const stu = state.users.find((u) => u.id === ev.studentId);
            return (
              <div
                key={ev.id}
                className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {stu?.fullName} · {ev.category}
                  </span>
                  <span className="font-mono text-slate-500">
                    {ev.isVisibleToStudent ? 'Student Visible' : 'Private Faculty Note'}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">{ev.note}</p>
                {ev.strengths && (
                  <div className="text-emerald-700 dark:text-emerald-400">
                    <strong>Strengths:</strong> {ev.strengths}
                  </div>
                )}
                {ev.improvementAreas && (
                  <div className="text-amber-700 dark:text-amber-400">
                    <strong>Focus Areas:</strong> {ev.improvementAreas}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 7. TEACHER CLASS ANNOUNCEMENTS
  // ---------------------------------------------------------------------------
  if (activeTab === 'announcements') {
    const handlePostAnn = async (e: React.FormEvent) => {
      e.preventDefault();
      const sec = mySections.find((s) => s.id === annSectionId) || mySections[0];
      if (!sec) return;
      const res = await mutate(
        'CREATE_ANNOUNCEMENT',
        {
          title: annTitle,
          message: annMessage,
          audienceType: 'Class',
          targetClassId: sec.classId,
          targetSectionId: sec.id,
          status: 'Published',
        },
        'Class Announcement Published'
      );
      if (res.ok) {
        setAnnTitle('');
        setAnnMessage('');
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handlePostAnn}
          className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs h-fit"
        >
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Post Classroom Announcement or Reminder
          </h2>
          <div>
            <label className="block font-medium mb-1">Target Assigned Section</label>
            <select
              value={annSectionId}
              onChange={(e) => setAnnSectionId(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {mySections.map((sec) => {
                const cls = state.classes.find((c) => c.id === sec.classId);
                return (
                  <option key={sec.id} value={sec.id}>
                    {cls?.name} · {sec.name}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Title</label>
            <input
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="e.g. Lab Notebook Submission Reminder"
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Message</label>
            <textarea
              rows={4}
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 bg-[#1e5b48] hover:bg-[#174a3b] text-white font-semibold rounded-xl cursor-pointer"
          >
            Post Class Announcement
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {state.announcements.map((ann) => (
            <div
              key={ann.id}
              className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between text-slate-500">
                <span>
                  {ann.authorRole === 'Admin' ? 'School-Wide Admin Notice' : 'Faculty Class Notice'} ·{' '}
                  {ann.authorName}
                </span>
                <span className="font-mono">{ann.publishDate}</span>
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{ann.title}</h3>
              <p className="text-slate-600 dark:text-slate-300">{ann.message}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 8. CLASS FEE CLEARANCE (FINANCE GROUP) & NOTIFICATIONS & SECURITY
  // ---------------------------------------------------------------------------
  if (activeTab === 'fee-standing') {
    const canViewFees = state.schoolSettings.teacherCanViewFeeStatus;
    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Assigned Class Fee Clearance
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Read-only exam and term fee clearance status for students in your assigned sections.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            Policy: {canViewFees ? 'Authorized by Administration' : 'Restricted by Administration'}
          </span>
        </div>

        {!canViewFees ? (
          <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 text-center text-xs text-slate-500">
            Fee status visibility for faculty is currently disabled in institutional settings.
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="py-3.5 px-4">Student</th>
                  <th className="py-3.5 px-4">Admission / Roll</th>
                  <th className="py-3.5 px-4">Class &amp; Section</th>
                  <th className="py-3.5 px-4">Latest Challan</th>
                  <th className="py-3.5 px-4 text-right">Clearance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {state.studentProfiles
                  .filter((sp) => mySections.some((section) => section.id === sp.sectionId))
                  .map((sp) => {
                  const u = state.users.find((usr) => usr.id === sp.userId);
                  const cls = state.classes.find((c) => c.id === sp.classId);
                  const sec = state.sections.find((s) => s.id === sp.sectionId);
                  const challans = state.feeChallans.filter((fc) => fc.studentId === sp.userId);
                  const latestChallan = challans[0];
                  const hasOverdue = challans.some(
                    (c) => c.status === 'Overdue' || c.status === 'Issued' || c.status === 'Partially Paid'
                  );

                    return (
                      <tr
                        key={sp.userId}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {u?.fullName}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {sp.admissionNo} · #{sp.rollNo}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {cls?.name} ({sec?.name})
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {latestChallan
                          ? `${latestChallan.challanNo} (${latestChallan.feePeriod})`
                          : 'No Challans Issued'}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">
                        {hasOverdue ? (
                          <span className="text-amber-600 dark:text-amber-400">
                            Pending Dues
                          </span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Cleared
                          </span>
                        )}
                      </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (activeTab === 'fee-collection') {
    const enabled = state.schoolSettings.teacherFeeCollectionEnabled;
    const assignedSectionIds = new Set(mySections.map((section) => section.id));
    const query = feeCollectionSearch.trim().toLocaleLowerCase();
    const matchingStudents = query
      ? state.studentProfiles
          .filter((profile) => assignedSectionIds.has(profile.sectionId))
          .map((profile) => ({
            profile,
            user: state.users.find((user) => user.id === profile.userId),
          }))
          .filter(
            ({ profile, user }) =>
              [user?.fullName, user?.id, profile.admissionNo]
                .filter(Boolean)
                .some((value) => value!.toLocaleLowerCase().includes(query))
          )
      : [];
    const selectedStudent = state.studentProfiles.find(
      (profile) => profile.userId === feeCollectionStudentId
    );
    const openChallans = selectedStudent
      ? state.feeChallans.filter(
          (challan) =>
            challan.studentId === selectedStudent.userId &&
            assignedSectionIds.has(challan.sectionId) &&
            calculateChallanSummary(challan, state.payments, state.fines).remainingBalance > 0
        )
      : [];
    const outstandingCollections = state.payments.filter(
      (payment) =>
        payment.recordedBy === currentUser?.id &&
        payment.collectionSource === 'Teacher' &&
        payment.cashHandoverStatus === 'Handover Pending'
    );
    const selectedHandoverPayments = outstandingCollections.filter((payment) =>
      selectedCashPaymentIds.includes(payment.id)
    );
    const selectedHandoverTotal = selectedHandoverPayments.reduce(
      (sum, payment) => sum + payment.amount,
      0
    );

    return (
      <div className="space-y-4">
        <section className="ui-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Finance · Assigned sections only</p>
            <h1 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">Teacher cash collections</h1>
            <p className="mt-1 text-xs text-slate-500">Record cash received from a parent and track the separate office handover.</p>
          </div>
          <span className={`w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold ${enabled ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
            {enabled ? 'Authorized by administration' : 'Collection disabled'}
          </span>
        </section>

        {!enabled ? (
          <section className="ui-panel p-6 text-center text-xs text-slate-500">
            Teacher fee collection is disabled in school settings. Contact an administrator if this access is required.
          </section>
        ) : (
          <>
            <section className="ui-panel space-y-3 p-4 sm:p-5">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Record cash from a parent</h2>
                <p className="mt-1 text-[11px] text-slate-500">The payment is applied to the student’s fee balance once. The cash handover remains a separate reconciliation task.</p>
              </div>
              <label className="grid gap-1 text-xs font-medium">Step 1 · Search your assigned students
                <input
                  className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  value={feeCollectionSearch}
                  onChange={(event) => {
                    setFeeCollectionSearch(event.target.value);
                    setFeeCollectionStudentId('');
                    setFeeCollectionChallanId('');
                  }}
                  placeholder="Student name, student ID, or admission number"
                />
              </label>
              {feeCollectionSearch.trim() && (
                <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  {matchingStudents.length ? matchingStudents.slice(0, 40).map(({ profile, user }) => (
                    <button
                      key={profile.userId}
                      type="button"
                      onClick={() => {
                        setFeeCollectionStudentId(profile.userId);
                        setFeeCollectionChallanId('');
                      }}
                      className={`flex min-h-11 w-full flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left last:border-0 dark:border-slate-800 ${feeCollectionStudentId === profile.userId ? 'bg-blue-50 dark:bg-blue-950/30' : ''}`}
                    >
                      <span className="text-xs font-semibold">{user?.fullName}</span>
                      <span className="text-[10px] text-slate-500">{profile.admissionNo} · {state.classes.find((item) => item.id === profile.classId)?.name} · {state.sections.find((item) => item.id === profile.sectionId)?.name}</span>
                    </button>
                  )) : <p className="p-3 text-xs text-slate-500">No students in your assigned sections match.</p>}
                </div>
              )}

              {selectedStudent && (
                <form
                  className="grid gap-3 border-t border-slate-200 pt-3 dark:border-slate-800 sm:grid-cols-2 xl:grid-cols-4"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (!feeCollectionChallanId || !feeCollectionAmount) return;
                    const result = await mutate('RECORD_TEACHER_CASH', {
                      challanId: feeCollectionChallanId,
                      amount: Number(feeCollectionAmount),
                      paymentDate: feeCollectionDate,
                      notes: feeCollectionNotes,
                      idempotencyKey: teacherCashRequestKey,
                    }, 'Teacher Cash Collection Recorded');
                    if (result.ok) {
                      setFeeCollectionChallanId('');
                      setFeeCollectionAmount('');
                      setFeeCollectionNotes('');
                      setFeeCollectionSearch('');
                      setFeeCollectionStudentId('');
                      setTeacherCashRequestKey(`teacher-cash-${currentUser?.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
                    }
                  }}
                >
                  <label className="grid gap-1 text-xs font-medium sm:col-span-2">Step 2 · Select an outstanding challan
                    <select
                      className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                      value={feeCollectionChallanId}
                      onChange={(event) => {
                        const challan = openChallans.find((item) => item.id === event.target.value);
                        setFeeCollectionChallanId(event.target.value);
                        setFeeCollectionAmount(challan ? calculateChallanSummary(challan, state.payments, state.fines).remainingBalance.toFixed(2) : '');
                      }}
                      required
                    >
                      <option value="">Choose a challan</option>
                      {openChallans.map((challan) => {
                        const summary = calculateChallanSummary(challan, state.payments, state.fines);
                        return <option key={challan.id} value={challan.id}>{challan.challanNo} · {challan.feePeriod} · due {challan.dueDate} · balance {formatPKR(summary.remainingBalance)}</option>;
                      })}
                    </select>
                  </label>
                  {!openChallans.length && <p className="text-xs text-slate-500 sm:col-span-2">No outstanding challans for this student.</p>}
                  {feeCollectionChallanId && (
                    <>
                      <label className="grid gap-1 text-xs font-medium">Amount received
                        <input className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" type="number" min="0.01" step="0.01" max={calculateChallanSummary(openChallans.find((item) => item.id === feeCollectionChallanId)!, state.payments, state.fines).remainingBalance} value={feeCollectionAmount} onChange={(event) => setFeeCollectionAmount(event.target.value)} required />
                      </label>
                      <label className="grid gap-1 text-xs font-medium">Collection date
                        <input className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950" type="date" value={feeCollectionDate} onChange={(event) => setFeeCollectionDate(event.target.value)} required />
                      </label>
                      <label className="grid gap-1 text-xs font-medium sm:col-span-2">Notes <input className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950" value={feeCollectionNotes} onChange={(event) => setFeeCollectionNotes(event.target.value)} placeholder="Optional collection note" /></label>
                      <div className="rounded-lg bg-blue-50 p-3 text-xs text-blue-950 dark:bg-blue-950/30 dark:text-blue-100 sm:col-span-2">
                        <b>Review:</b> {formatPKR(Number(feeCollectionAmount || 0))} cash received from {state.users.find((user) => user.id === feeCollectionStudentId)?.fullName}. This is attributed to your teacher account and appears once on the student’s balance.
                      </div>
                      <button type="submit" disabled={!feeCollectionAmount || Number(feeCollectionAmount) <= 0 || Number(feeCollectionAmount) > calculateChallanSummary(openChallans.find((item) => item.id === feeCollectionChallanId)!, state.payments, state.fines).remainingBalance} className="min-h-10 rounded-lg bg-[#1e5b48] px-4 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 xl:col-span-1">Confirm cash collection</button>
                    </>
                  )}
                </form>
              )}
            </section>

            <section className="ui-panel overflow-hidden">
              <div className="border-b border-slate-200 p-4 dark:border-slate-800">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">My recorded collections</h2>
                <p className="mt-1 text-[11px] text-slate-500">Collections are already reflected in student balances. Select pending items to submit a cash handover.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Handover</th><th className="px-4 py-3">Student · challan</th><th className="px-4 py-3">Collection date</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Receipt · status</th></tr></thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {state.payments.filter((payment) => payment.recordedBy === currentUser?.id && payment.collectionSource === 'Teacher').map((payment) => (
                      <tr key={payment.id}>
                        <td className="px-4 py-3">{payment.cashHandoverStatus === 'Handover Pending' ? <input aria-label={`Select ${payment.receiptNo} for cash handover`} type="checkbox" checked={selectedCashPaymentIds.includes(payment.id)} onChange={(event) => setSelectedCashPaymentIds((current) => event.target.checked ? [...current, payment.id] : current.filter((id) => id !== payment.id))} /> : payment.cashHandoverStatus}</td>
                        <td className="px-4 py-3 font-semibold">{state.users.find((user) => user.id === payment.studentId)?.fullName}<span className="mt-0.5 block font-normal text-slate-500">{state.feeChallans.find((challan) => challan.id === payment.challanId)?.challanNo}</span></td>
                        <td className="px-4 py-3 font-mono">{payment.paymentDate}</td>
                        <td className="px-4 py-3 text-right font-mono">{formatTeacherMoney(payment.amount, state.schoolSettings.currency)}</td>
                        <td className="px-4 py-3 font-mono">{payment.receiptNo}<span className="mt-0.5 block font-sans text-slate-500">{payment.cashHandoverStatus}</span></td>
                      </tr>
                    ))}
                    {!state.payments.some((payment) => payment.recordedBy === currentUser?.id && payment.collectionSource === 'Teacher') && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No cash collections recorded.</td></tr>}
                  </tbody>
                </table>
              </div>
              {selectedCashPaymentIds.length > 0 && (
                <form className="grid gap-2 border-t border-slate-200 p-4 dark:border-slate-800 sm:grid-cols-[1fr_1fr_auto]" onSubmit={async (event) => {
                  event.preventDefault();
                  const result = await mutate('SUBMIT_CASH_HANDOVER', {
                    paymentIds: selectedCashPaymentIds,
                    amountHandedOver: Number(cashHandoverAmount || selectedHandoverTotal),
                    note: cashHandoverNote,
                    idempotencyKey: cashHandoverRequestKey,
                  }, 'Cash Handover Submitted');
                  if (result.ok) {
                    setSelectedCashPaymentIds([]);
                    setCashHandoverAmount('');
                    setCashHandoverNote('');
                    setCashHandoverRequestKey(`cash-handover-${currentUser?.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
                  }
                }}>
                  <label className="grid gap-1 text-xs font-medium">Amount handed over · collected {formatTeacherMoney(selectedHandoverTotal, state.schoolSettings.currency)}<input className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" type="number" min="0" step="0.01" value={cashHandoverAmount || selectedHandoverTotal.toFixed(2)} onChange={(event) => setCashHandoverAmount(event.target.value)} /></label>
                  <label className="grid gap-1 text-xs font-medium">Note required if amounts differ<input className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950" value={cashHandoverNote} onChange={(event) => setCashHandoverNote(event.target.value)} /></label>
                  <button type="submit" disabled={Math.abs(selectedHandoverTotal - Number(cashHandoverAmount || selectedHandoverTotal)) > 0.009 && !cashHandoverNote.trim()} className="self-end min-h-10 rounded-lg bg-[#1e5b48] px-4 text-xs font-semibold text-white disabled:opacity-50">Submit cash handover</button>
                </form>
              )}
            </section>
            <section className="ui-panel overflow-hidden">
              <div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 className="text-sm font-bold text-slate-900 dark:text-white">Handover history</h2><p className="mt-1 text-[11px] text-slate-500">Office confirmation reconciles cash only; it does not create another student payment.</p></div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(state.cashHandovers || []).map((handover) => (
                  <div key={handover.id} className="flex flex-wrap items-start justify-between gap-2 p-4 text-xs">
                    <div><b>{handover.id}</b><p className="mt-1 text-slate-500">Submitted {handover.submittedAt.slice(0, 10)} · {handover.paymentIds.length} payment(s)</p>{handover.history.map((entry, index) => <p key={`${entry.action}-${index}`} className="mt-1 text-[10px] text-slate-500">{entry.action} · {entry.actorName} · {entry.createdAt.slice(0, 10)}{entry.note ? ` · ${entry.note}` : ''}</p>)}</div>
                    <div className="text-right"><b>{handover.status}</b><p className="mt-1">{formatTeacherMoney(handover.amountHandedOver, state.schoolSettings.currency)} / {formatTeacherMoney(handover.amountCollected, state.schoolSettings.currency)}</p>{handover.discrepancyNote && <p className="mt-1 max-w-64 text-amber-700">{handover.discrepancyNote}</p>}</div>
                  </div>
                ))}
                {!(state.cashHandovers || []).length && <p className="p-4 text-xs text-slate-500">No handovers have been submitted.</p>}
              </div>
            </section>
          </>
        )}
      </div>
    );
  }

  if (activeTab === 'notifications') {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
        {state.notifications.map((n) => (
          <div key={n.id} className="p-4 flex items-center justify-between">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">{n.title}</div>
              <div className="text-slate-500 mt-0.5">{n.message}</div>
            </div>
            <span className="font-mono text-slate-400">{n.createdAt.slice(0, 10)}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="max-w-xl bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
      <h2 className="text-base font-bold text-slate-900 dark:text-white">
        Faculty Profile & Password Security
      </h2>
      {pwdStatus && <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800">{pwdStatus}</div>}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await changePassword(currentPwd, newPwd);
          setPwdStatus(res.ok ? 'Password updated.' : res.error || 'Error');
        }}
        className="space-y-3"
      >
        <div>
          <label className="block font-medium mb-1">Current Password</label>
          <input
            type="password"
            value={currentPwd}
            onChange={(e) => setCurrentPwd(e.target.value)}
            className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            required
          />
        </div>
        <div>
          <label className="block font-medium mb-1">New Password</label>
          <input
            type="password"
            value={newPwd}
            onChange={(e) => setNewPwd(e.target.value)}
            className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            required
          />
        </div>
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
