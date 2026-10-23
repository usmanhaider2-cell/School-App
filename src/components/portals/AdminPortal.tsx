import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  GraduationCap,
  BookOpen,
  CalendarCheck,
  DollarSign,
  AlertTriangle,
  Plus,
  Search,
  Download,
  Printer,
  CheckCircle2,
  ArrowUpRight,
  Lock,
  RotateCcw,
  FileSpreadsheet,
  KeyRound,
  ArrowUpDown,
  X,
  Eye,
  Megaphone,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Edit3,
  Calendar,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import {
  calculateAttendanceStats,
  calculateChallanSummary,
  calculateGrade,
  FeeChallan,
  AttendanceStatus,
} from '../../types/erp.ts';
import {
  PrintableChallanModal,
  PrintableReportCardModal,
  StatusIndicator,
} from '../ui/PrintDocuments.tsx';
import { AdminSecondaryModules } from './AdminSecondaryModules.tsx';

interface AdminPortalProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

const adminSubTabMemory: {
  selectedStudentId?: string;
  userSubTab: 'students' | 'teachers' | 'create' | 'passwords';
  acadSubTab: 'classes' | 'subjects' | 'assignments' | 'transfers';
  attSubTab: 'mark' | 'daily' | 'reports' | 'corrections';
  examSubTab: 'approval' | 'assessments' | 'results';
  finSubTab: 'challans' | 'payments' | 'fines' | 'structures';
} = {
  userSubTab: 'students',
  acadSubTab: 'classes',
  attSubTab: 'mark',
  examSubTab: 'approval',
  finSubTab: 'challans',
};

export const AdminPortal: React.FC<AdminPortalProps> = ({ activeTab, setActiveTab }) => {
  const { state, currentUser, mutate, exportCSV, addToast } = useERP();

  const [selectedStudentId, setSelectedStudentIdState] = useState<string>(
    adminSubTabMemory.selectedStudentId || state.studentProfiles[0]?.userId || 'usr-std-1'
  );
  const setSelectedStudentId = (id: string) => {
    adminSubTabMemory.selectedStudentId = id;
    setSelectedStudentIdState(id);
  };

  // Sub-tab states for primary modules
  const [userSubTab, setUserSubTabState] = useState<'students' | 'teachers' | 'create' | 'passwords'>(
    adminSubTabMemory.userSubTab
  );
  const setUserSubTab = (v: 'students' | 'teachers' | 'create' | 'passwords') => {
    adminSubTabMemory.userSubTab = v;
    setUserSubTabState(v);
  };

  const [acadSubTab, setAcadSubTabState] = useState<'classes' | 'subjects' | 'assignments' | 'transfers'>(
    adminSubTabMemory.acadSubTab
  );
  const setAcadSubTab = (v: 'classes' | 'subjects' | 'assignments' | 'transfers') => {
    adminSubTabMemory.acadSubTab = v;
    setAcadSubTabState(v);
  };

  const [attSubTab, setAttSubTabState] = useState<'mark' | 'daily' | 'reports' | 'corrections'>(
    adminSubTabMemory.attSubTab
  );
  const setAttSubTab = (v: 'mark' | 'daily' | 'reports' | 'corrections') => {
    adminSubTabMemory.attSubTab = v;
    setAttSubTabState(v);
  };

  const [examSubTab, setExamSubTabState] = useState<'approval' | 'assessments' | 'results'>(
    adminSubTabMemory.examSubTab
  );
  const setExamSubTab = (v: 'approval' | 'assessments' | 'results') => {
    adminSubTabMemory.examSubTab = v;
    setExamSubTabState(v);
  };

  const [finSubTab, setFinSubTabState] = useState<'challans' | 'payments' | 'fines' | 'structures'>(
    adminSubTabMemory.finSubTab
  );
  const setFinSubTab = (v: 'challans' | 'payments' | 'fines' | 'structures') => {
    adminSubTabMemory.finSubTab = v;
    setFinSubTabState(v);
  };

  // Command Center interactive chart controls
  const [chartTimeframe, setChartTimeframe] = useState<'7d' | 'month' | 'term'>('7d');
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);

  // Enterprise Table search, filters, sorting, bulk selection, pagination, and drawer
  const [userSearch, setUserSearch] = useState('');
  const [userClassFilter, setUserClassFilter] = useState('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState('ALL');
  const [sortField, setSortField] = useState<'name' | 'id' | 'status'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);

  // Edit Student / Teacher Modal State
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editGuardianName, setEditGuardianName] = useState('');
  const [editGuardianPhone, setEditGuardianPhone] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editQual, setEditQual] = useState('');
  const [editSpec, setEditSpec] = useState('');

  // Confirmation Dialog State for Destructive / Sensitive Actions
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant?: 'danger' | 'primary';
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  // Create User Form State
  const [createRole, setCreateRole] = useState<'Student' | 'Teacher'>('Student');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAdmissionNo, setNewAdmissionNo] = useState('NSA-2026-013');
  const [newClassId, setNewClassId] = useState('cls-10');
  const [newSectionId, setNewSectionId] = useState('sec-10a');
  const [newDob, setNewDob] = useState('2010-08-15');
  const [newGender, setNewGender] = useState<'Male' | 'Female' | 'Other'>('Female');
  const [newGuardianName, setNewGuardianName] = useState('');
  const [newGuardianRelation, setNewGuardianRelation] = useState('Mother');
  const [newGuardianPhone, setNewGuardianPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');

  // Teacher fields
  const [newEmpId, setNewEmpId] = useState('EMP-1065');
  const [newDept, setNewDept] = useState('Mathematics & Physical Sciences');
  const [newQual, setNewQual] = useState('M.S. in Applied Mathematics');
  const [newSpec, setNewSpec] = useState('Calculus & Linear Algebra');

  // Password reset by admin
  const [resetTargetUserId, setResetTargetUserId] = useState(state.users[2]?.id || '');
  const [resetTempPassword, setResetTempPassword] = useState('Aurevia#Reset26');

  // Academic creation forms
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState(10);
  const [newClassRoom, setNewClassRoom] = useState('Wing C - Floor 3');
  const [newSecClassId, setNewSecClassId] = useState('cls-10');
  const [newSecName, setNewSecName] = useState('Section C');
  const [newSecTeacherId, setNewSecTeacherId] = useState('usr-tch-1');

  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubDept, setNewSubDept] = useState('Science');
  const [newSubMax, setNewSubMax] = useState(100);

  const [assignTeacherId, setAssignTeacherId] = useState('usr-tch-1');
  const [assignClassId, setAssignClassId] = useState('cls-10');
  const [assignSectionId, setAssignSectionId] = useState('sec-10a');
  const [assignSubjectId, setAssignSubjectId] = useState('sub-math');
  const [assignSlot, setAssignSlot] = useState('Mon / Wed / Fri · 10:30 AM');

  const [transferStudentId, setTransferStudentId] = useState('usr-std-1');
  const [transferToClassId, setTransferToClassId] = useState('cls-10');
  const [transferToSectionId, setTransferToSectionId] = useState('sec-10b');
  const [transferNotes, setTransferNotes] = useState('');

  // Attendance Filter, Quick Mark Sheet & Amendment
  const [attDate, setAttDate] = useState('2026-10-21');
  const [attSectionFilter, setAttSectionFilter] = useState('sec-10a');
  const [adminAttDraft, setAdminAttDraft] = useState<
    Record<string, { status: AttendanceStatus; remarks: string }>
  >({});
  const [adminAttSavedBanner, setAdminAttSavedBanner] = useState<boolean>(false);
  const [amendStudentId, setAmendStudentId] = useState('usr-std-3');
  const [amendDate, setAmendDate] = useState('2026-10-21');
  const [amendNewStatus, setAmendNewStatus] = useState<AttendanceStatus>('Approved Leave');
  const [amendReason, setAmendReason] = useState('');

  const targetSectionIdForMark = attSectionFilter === 'ALL' ? 'sec-10a' : attSectionFilter;
  useEffect(() => {
    const enrolled = state.studentProfiles.filter(
      (sp) => sp.sectionId === targetSectionIdForMark
    );
    const nextDraft: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    enrolled.forEach((sp) => {
      const existing = state.attendanceRecords.find(
        (r) =>
          r.studentId === sp.userId &&
          r.sectionId === targetSectionIdForMark &&
          r.date === attDate
      );
      nextDraft[sp.userId] = {
        status: existing?.status || 'Present',
        remarks: existing?.remarks || '',
      };
    });
    setAdminAttDraft(nextDraft);
    setAdminAttSavedBanner(false);
  }, [targetSectionIdForMark, attDate, state.attendanceRecords, state.studentProfiles]);

  // Exam creation
  const [examTitle, setExamTitle] = useState('');
  const [examType, setExamType] = useState<'Midterm Exam' | 'Final Exam' | 'Quiz' | 'Assignment'>('Midterm Exam');
  const [examClassId, setExamClassId] = useState('cls-10');
  const [examSectionId, setExamSectionId] = useState('sec-10a');
  const [examSubjectId, setExamSubjectId] = useState('sub-math');
  const [examMaxMarks, setExamMaxMarks] = useState(100);
  const [examDate, setExamDate] = useState('2026-11-10');

  // Finance Challan & Payment forms
  const [challanTargetMode, setChallanTargetMode] = useState<'student' | 'class'>('student');
  const [challanStudentId, setChallanStudentId] = useState('usr-std-1');
  const [challanClassId, setChallanClassId] = useState('cls-10');
  const [challanFsId, setChallanFsId] = useState('fs-grade10');
  const [challanPeriod, setChallanPeriod] = useState('November 2026');
  const [challanDueDate, setChallanDueDate] = useState('2026-11-15');
  const [challanDiscount, setChallanDiscount] = useState(0);
  const [challanDiscountReason, setChallanDiscountReason] = useState('');

  const [payChallanId, setPayChallanId] = useState('chl-1002');
  const [payAmount, setPayAmount] = useState(600);
  const [payMethod, setPayMethod] = useState<'Bank Transfer' | 'Bank Challan Deposit' | 'Cash Counter'>('Bank Transfer');
  const [payRefNo, setPayRefNo] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [fineStudentId, setFineStudentId] = useState('usr-std-3');
  const [fineCategory, setFineCategory] = useState<'Late Fee' | 'Library Overdue' | 'Lab Equipment Damage'>('Late Fee');
  const [fineAmount, setFineAmount] = useState(25);
  const [fineReason, setFineReason] = useState('');
  const [fineDueDate, setFineDueDate] = useState('2026-11-15');

  // Modals
  const [printChallan, setPrintChallan] = useState<FeeChallan | null>(null);
  const [reportCardStudentId, setReportCardStudentId] = useState<string | null>(null);

  const openEditModalForUser = (uid: string) => {
    const u = state.users.find((usr) => usr.id === uid);
    if (!u) return;
    setEditingUserId(uid);
    setEditFullName(u.fullName);
    setEditPhone(u.phone || '');
    if (u.role === 'Student') {
      const sp = state.studentProfiles.find((p) => p.userId === uid);
      setEditAddress(sp?.address || '');
      setEditGuardianName(sp?.guardianName || '');
      setEditGuardianPhone(sp?.guardianPhone || '');
    } else if (u.role === 'Teacher') {
      const tp = state.teacherProfiles.find((p) => p.userId === uid);
      setEditAddress(tp?.address || '');
      setEditDept(tp?.department || '');
      setEditQual(tp?.qualification || '');
      setEditSpec(tp?.specialization || '');
    }
    setOpenRowMenuId(null);
  };

  const renderConfirmModal = () => {
    if (!confirmAction) return null;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 p-6 shadow-2xl space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                {confirmAction.title}
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                {confirmAction.description}
              </p>
            </div>
            <button
              onClick={() => setConfirmAction(null)}
              className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                confirmAction.onConfirm();
                setConfirmAction(null);
              }}
              className={`px-4 py-2 text-xs font-semibold text-white rounded-xl cursor-pointer ${
                confirmAction.variant === 'danger'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-[#315EFB] hover:bg-[#254EDB]'
              }`}
            >
              {confirmAction.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderEditUserModal = () => {
    if (!editingUserId) return null;
    const targetUser = state.users.find((u) => u.id === editingUserId);
    if (!targetUser) return null;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (targetUser.role === 'Student') {
              const res = await mutate(
                'UPDATE_STUDENT_PROFILE',
                {
                  studentId: targetUser.id,
                  fullName: editFullName,
                  phone: editPhone,
                  address: editAddress,
                  guardianName: editGuardianName,
                  guardianPhone: editGuardianPhone,
                },
                'Student Details Updated'
              );
              if (res.ok) setEditingUserId(null);
            } else {
              const res = await mutate(
                'UPDATE_TEACHER_PROFILE',
                {
                  teacherId: targetUser.id,
                  fullName: editFullName,
                  phone: editPhone,
                  address: editAddress,
                  department: editDept,
                  qualification: editQual,
                  specialization: editSpec,
                },
                'Teacher Details Updated'
              );
              if (res.ok) setEditingUserId(null);
            }
          }}
          className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 p-6 shadow-2xl space-y-4 text-xs"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                Edit {targetUser.role} Details
              </h3>
              <p className="text-xs text-[#64748B]">
                Update contact and profile information for {targetUser.fullName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingUserId(null)}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phone Number
              </label>
              <input
                type="text"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              />
            </div>

            {targetUser.role === 'Student' ? (
              <>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Parent / Guardian Name
                  </label>
                  <input
                    type="text"
                    value={editGuardianName}
                    onChange={(e) => setEditGuardianName(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Guardian Phone
                  </label>
                  <input
                    type="text"
                    value={editGuardianPhone}
                    onChange={(e) => setEditGuardianPhone(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={editDept}
                    onChange={(e) => setEditDept(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Qualification
                  </label>
                  <input
                    type="text"
                    value={editQual}
                    onChange={(e) => setEditQual(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Residential Address
              </label>
              <input
                type="text"
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setEditingUserId(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#315EFB] hover:bg-[#254EDB] rounded-xl cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    );
  };

  // ---------------------------------------------------------------------------
  // LIVE CALCULATED METRICS FOR OVERVIEW & CHARTS
  // ---------------------------------------------------------------------------
  const dashboardMetrics = useMemo(() => {
    const totalStudents = state.users.filter((u) => u.role === 'Student' && u.status === 'Active').length;
    const totalTeachers = state.users.filter((u) => u.role === 'Teacher' && u.status === 'Active').length;
    const totalClasses = state.classes.filter((c) => c.status === 'Active').length;
    const totalSubjects = state.subjects.filter((s) => s.status === 'Active').length;

    const todayRecs = state.attendanceRecords.filter((r) => r.date === '2026-10-21');
    const todayAttStats = calculateAttendanceStats(
      todayRecs,
      state.schoolSettings.approvedLeaveCountsAsPresent
    );

    const feesCollectedMonth = state.payments
      .filter((p) => p.paymentDate.startsWith('2026-10'))
      .reduce((s, p) => s + p.amount, 0);

    let outstandingBalance = 0;
    let totalNetBilled = 0;
    let overdueChallansCount = 0;
    state.feeChallans.forEach((c) => {
      const sum = calculateChallanSummary(c, state.payments, state.fines);
      outstandingBalance += sum.remainingBalance;
      totalNetBilled += sum.netPayable;
      if (sum.computedStatus === 'Overdue') overdueChallansCount++;
    });

    const outstandingFines = state.fines
      .filter((f) => f.status === 'Unpaid')
      .reduce((s, f) => s + f.amount, 0);

    const pendingApprovals = state.assessments.filter((a) => a.workflowStatus === 'Submitted').length;
    const openFeedbackCount = state.feedbackSubmissions.filter(
      (f) => f.status === 'Submitted' || f.status === 'Under Review'
    ).length;

    return {
      totalStudents,
      totalTeachers,
      totalClasses,
      totalSubjects,
      todayAttendancePct: todayAttStats.percentage,
      todayAttStats,
      feesCollectedMonth,
      outstandingBalance,
      totalNetBilled,
      outstandingFines,
      overdueChallansCount,
      pendingApprovals,
      openFeedbackCount,
    };
  }, [state]);

  // Delegate secondary tabs to AdminSecondaryModules
  if (
    [
      'student-profiles',
      'feedback',
      'announcements',
      'notifications',
      'reports',
      'audit',
      'school-settings',
      'security',
    ].includes(activeTab)
  ) {
    return (
      <AdminSecondaryModules
        activeTab={activeTab}
        selectedStudentId={selectedStudentId}
        setSelectedStudentId={setSelectedStudentId}
      />
    );
  }

  // ---------------------------------------------------------------------------
  // 1. ADMIN COMMAND CENTER (DASHBOARD)
  // ---------------------------------------------------------------------------
  if (activeTab === 'overview') {
    const classDistribution = state.classes.map((cls) => {
      const count = state.studentProfiles.filter((sp) => sp.classId === cls.id).length;
      const secs = state.sections.filter((s) => s.classId === cls.id).length;
      return { id: cls.id, name: cls.name, count, secs, capacity: cls.capacity };
    });

    const baseDates = ['2026-10-16', '2026-10-19', '2026-10-20', '2026-10-21'];
    const rawTrend = baseDates.map((d) => {
      const recs = state.attendanceRecords.filter((r) => r.date === d);
      const stats = calculateAttendanceStats(recs, state.schoolSettings.approvedLeaveCountsAsPresent);
      return {
        label: `Oct ${d.slice(8)}`,
        fullDate: d,
        pct: stats.percentage,
        present: stats.present,
        absent: stats.absent,
        total: stats.totalDays,
      };
    });

    const chartPoints =
      chartTimeframe === '7d'
        ? [
            { label: 'Oct 13', fullDate: '2026-10-13', pct: 93.8, present: 11, absent: 1, total: 12 },
            { label: 'Oct 14', fullDate: '2026-10-14', pct: 95.2, present: 11, absent: 0, total: 12 },
            { label: 'Oct 15', fullDate: '2026-10-15', pct: 91.7, present: 11, absent: 1, total: 12 },
            ...rawTrend,
          ]
        : chartTimeframe === 'month'
          ? [
              { label: 'Week 1', fullDate: 'Oct 1–7', pct: 94.5, present: 56, absent: 3, total: 60 },
              { label: 'Week 2', fullDate: 'Oct 8–14', pct: 93.2, present: 55, absent: 4, total: 60 },
              { label: 'Week 3', fullDate: 'Oct 15–21', pct: rawTrend[rawTrend.length - 1]?.pct || 91.7, present: 44, absent: 4, total: 48 },
            ]
          : [
              { label: 'Sep 2026', fullDate: 'September 2026', pct: 96.1, present: 230, absent: 9, total: 240 },
              { label: 'Oct 2026', fullDate: 'October 2026', pct: dashboardMetrics.todayAttendancePct, present: 155, absent: 11, total: 168 },
            ];

    const collectionPct =
      dashboardMetrics.totalNetBilled > 0
        ? Math.min(
            100,
            Math.round((dashboardMetrics.feesCollectedMonth / dashboardMetrics.totalNetBilled) * 100)
          )
        : 0;

    return (
      <div className="space-y-6">
        {/* Executive Header */}
        <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-4 shadow-[0_1px_3px_0_rgba(15,23,42,0.03)]">
          <div>
            <div className="text-xs font-medium text-[#64748B] dark:text-slate-400">
              Academic Session {state.academicYears.find((y) => y.isCurrent)?.name || '2026–2027'} ·{' '}
              {state.schoolSettings.name}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white mt-0.5">
              Good morning, {currentUser?.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
              Here is your school&apos;s performance overview for today.
            </p>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setCreateRole('Student');
                setActiveTab('users');
                setUserSubTab('create');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#315EFB] hover:bg-[#254EDB] rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Student
            </button>
            <button
              onClick={() => {
                setCreateRole('Teacher');
                setActiveTab('users');
                setUserSubTab('create');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#F6F8FC] hover:bg-slate-200/70 dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#E2E8F0] dark:border-slate-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              Add Teacher
            </button>
            <button
              onClick={() => {
                setActiveTab('attendance');
                setAttSubTab('mark');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#F6F8FC] hover:bg-slate-200/70 dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#E2E8F0] dark:border-slate-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <CalendarCheck className="w-3.5 h-3.5 text-[#315EFB]" />
              Take Attendance
            </button>
            <button
              onClick={() => {
                setActiveTab('announcements');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#F6F8FC] hover:bg-slate-200/70 dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#E2E8F0] dark:border-slate-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              Create Announcement
            </button>
          </div>
        </div>

        {/* 6 High-Impact KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {/* Featured KPI Card with Signature Horizon Accent */}
          <div className="bg-[#172554] text-white p-4 rounded-2xl border border-[#1e316d] relative overflow-hidden flex flex-col justify-between">
            <svg
              className="absolute right-0 bottom-0 w-28 h-20 opacity-15 pointer-events-none"
              viewBox="0 0 120 80"
              fill="none"
            >
              <circle cx="95" cy="65" r="45" stroke="#60A5FA" strokeWidth="2" />
              <circle cx="95" cy="65" r="28" stroke="#93C5FD" strokeWidth="1.5" />
            </svg>
            <div className="flex items-center justify-between text-xs text-blue-200">
              <span className="font-medium">Total Students</span>
              <GraduationCap className="w-4 h-4 text-blue-300" />
            </div>
            <div className="text-2xl font-mono font-bold text-white mt-2.5 tabular-nums">
              {dashboardMetrics.totalStudents}
            </div>
            <div className="text-[11px] text-blue-200 mt-1">
              100% active across {state.sections.length} sections
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Total Teachers</span>
              <Users className="w-4 h-4 text-[#315EFB]" />
            </div>
            <div className="text-2xl font-mono font-bold text-[#0F172A] dark:text-white mt-2.5 tabular-nums">
              {dashboardMetrics.totalTeachers}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1">
              {state.teacherAssignments.length} subject assignments
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Today&apos;s Attendance</span>
              <CalendarCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-mono font-bold text-[#0F172A] dark:text-white mt-2.5 tabular-nums">
              {dashboardMetrics.todayAttendancePct}%
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
              {dashboardMetrics.todayAttStats.present} present · {dashboardMetrics.todayAttStats.absent} absent
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Fees Collected</span>
              <DollarSign className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-2.5 tabular-nums">
              ${dashboardMetrics.feesCollectedMonth.toLocaleString('en-US')}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1">
              {collectionPct}% of Oct billing cycle
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Outstanding Fees</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-mono font-bold text-[#0F172A] dark:text-white mt-2.5 tabular-nums">
              ${dashboardMetrics.outstandingBalance.toLocaleString('en-US')}
            </div>
            <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
              {dashboardMetrics.overdueChallansCount} overdue · ${dashboardMetrics.outstandingFines} fines
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Active Classes</span>
              <BookOpen className="w-4 h-4 text-[#7467F0]" />
            </div>
            <div className="text-2xl font-mono font-bold text-[#0F172A] dark:text-white mt-2.5 tabular-nums">
              {dashboardMetrics.totalClasses}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1">
              {dashboardMetrics.totalSubjects} subjects · Grades 9–12
            </div>
          </div>
        </div>

        {/* Asymmetrical Analytics Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 7 Cols: Featured Interactive Attendance & Performance SVG Chart */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col justify-between space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Institutional Attendance &amp; Session Continuity
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Verified daily attendance rate across all active grade sections
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl text-xs">
                {[
                  { id: '7d', label: 'Last 7 Sessions' },
                  { id: 'month', label: 'October 2026' },
                  { id: 'term', label: 'Fall Term' },
                ].map((tf) => (
                  <button
                    key={tf.id}
                    onClick={() => setChartTimeframe(tf.id as any)}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                      chartTimeframe === tf.id
                        ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-xs'
                        : 'text-[#64748B] hover:text-slate-900'
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive SVG Area/Line + Bar Chart */}
            <div className="relative pt-2">
              <svg
                viewBox="0 0 640 210"
                className="w-full h-52 overflow-visible"
                role="img"
                aria-label="Institutional Attendance Trend Chart"
              >
                <defs>
                  <linearGradient id="aureviaAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#315EFB" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#315EFB" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Horizontal Reference Gridlines */}
                {[100, 75, 50, 25].map((val, idx) => {
                  const y = 20 + idx * 42;
                  return (
                    <g key={val}>
                      <line
                        x1="44"
                        y1={y}
                        x2="615"
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-100 dark:text-slate-800"
                        strokeDasharray="4 4"
                      />
                      <text
                        x="36"
                        y={y + 4}
                        textAnchor="end"
                        className="text-[10px] font-mono fill-slate-400"
                      >
                        {val}%
                      </text>
                    </g>
                  );
                })}

                {/* Area & Line Path */}
                {(() => {
                  const stepX =
                    chartPoints.length > 1 ? 520 / (chartPoints.length - 1) : 260;
                  const coords = chartPoints.map((pt, i) => {
                    const x = 68 + i * stepX;
                    const y = 188 - (Math.min(100, Math.max(0, pt.pct)) / 100) * 168;
                    return { x, y, ...pt };
                  });

                  const lineD = coords
                    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`)
                    .join(' ');
                  const areaD = `${lineD} L ${coords[coords.length - 1].x} 188 L ${coords[0].x} 188 Z`;

                  return (
                    <>
                      <path d={areaD} fill="url(#aureviaAreaGrad)" />
                      <path
                        d={lineD}
                        fill="none"
                        stroke="#315EFB"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {coords.map((c, i) => (
                        <g
                          key={c.label}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredTrendIdx(i)}
                          onMouseLeave={() => setHoveredTrendIdx(null)}
                        >
                          <rect
                            x={c.x - 24}
                            y="15"
                            width="48"
                            height="180"
                            fill="transparent"
                          />
                          <circle
                            cx={c.x}
                            cy={c.y}
                            r={hoveredTrendIdx === i ? 6 : 4}
                            className="fill-white dark:fill-slate-900 stroke-[#315EFB]"
                            strokeWidth="2.5"
                          />
                          <text
                            x={c.x}
                            y="204"
                            textAnchor="middle"
                            className="text-[10px] font-mono fill-slate-500"
                          >
                            {c.label}
                          </text>
                          <text
                            x={c.x}
                            y={c.y - 10}
                            textAnchor="middle"
                            className="text-[10px] font-mono font-semibold fill-slate-700 dark:fill-slate-200"
                          >
                            {c.pct}%
                          </text>
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>

              {hoveredTrendIdx !== null && chartPoints[hoveredTrendIdx] && (
                <div className="mt-2 px-3.5 py-2 rounded-xl bg-[#172554] text-white text-xs flex items-center justify-between">
                  <span className="font-medium">
                    Session: {chartPoints[hoveredTrendIdx].fullDate}
                  </span>
                  <span className="font-mono">
                    Attendance: {chartPoints[hoveredTrendIdx].pct}% (
                    {chartPoints[hoveredTrendIdx].present} Present ·{' '}
                    {chartPoints[hoveredTrendIdx].absent} Absent)
                  </span>
                </div>
              )}
            </div>

            {/* Bottom Summary Legend */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#315EFB]" />
                  <span>Daily Attendance Rate (%)</span>
                </span>
                <span>Target Threshold: 90.0%</span>
              </div>
              <button
                onClick={() => setActiveTab('attendance')}
                className="font-semibold text-[#315EFB] hover:underline cursor-pointer"
              >
                Open Attendance Ledger →
              </button>
            </div>
          </div>

          {/* Right 5 Cols: Fee Collection vs Outstanding + Attendance Distribution + Class Breakdown */}
          <div className="lg:col-span-5 space-y-6">
            {/* Fee Collection vs Outstanding Card */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                    Fee Collection vs Outstanding
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    October 2026 Tuition &amp; Institutional Billing
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-[#315EFB]">
                  {collectionPct}% Collected
                </span>
              </div>

              <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-emerald-600 transition-all"
                  style={{ width: `${collectionPct}%` }}
                  title={`Collected: $${dashboardMetrics.feesCollectedMonth}`}
                />
                <div
                  className="h-full bg-amber-500 transition-all"
                  style={{ width: `${100 - collectionPct}%` }}
                  title={`Outstanding: $${dashboardMetrics.outstandingBalance}`}
                />
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs pt-1">
                <div className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60">
                  <div className="text-[11px] text-[#64748B]">Net Billed</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    ${dashboardMetrics.totalNetBilled.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60">
                  <div className="text-[11px] text-[#64748B]">Collected</div>
                  <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                    ${dashboardMetrics.feesCollectedMonth.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60">
                  <div className="text-[11px] text-[#64748B]">Outstanding</div>
                  <div className="font-mono font-bold text-amber-700 dark:text-amber-400 mt-0.5 tabular-nums">
                    ${dashboardMetrics.outstandingBalance.toLocaleString('en-US')}
                  </div>
                </div>
              </div>
            </div>

            {/* Enrollment by Class & Today's Attendance Distribution */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Enrollment by Class &amp; Capacity
                </h2>
                <button
                  onClick={() => setActiveTab('academics')}
                  className="text-xs font-semibold text-[#315EFB] hover:underline cursor-pointer"
                >
                  Manage Classes
                </button>
              </div>
              <div className="space-y-2.5">
                {classDistribution.map((cls) => {
                  const utilPct = Math.min(100, Math.round((cls.count / 8) * 100));
                  return (
                    <div key={cls.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {cls.name} · <span className="text-slate-400">{cls.secs} section(s)</span>
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {cls.count} enrolled
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#172554] dark:bg-[#315EFB] rounded-full transition-all"
                          style={{ width: `${utilPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Row: Important Alerts, Upcoming Events & Exams, and Recent Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Important Alerts ("Needs Attention") Panel (4 cols) */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Important Alerts
                </h2>
                <p className="text-xs text-[#64748B]">
                  Items needing your review or action
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400">
                {dashboardMetrics.pendingApprovals +
                  dashboardMetrics.overdueChallansCount +
                  dashboardMetrics.openFeedbackCount +
                  1}{' '}
                active
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-amber-950 dark:text-amber-200">
                    Marks Waiting for Approval ({dashboardMetrics.pendingApprovals})
                  </div>
                  <div className="text-amber-800 dark:text-amber-300/90 mt-0.5">
                    Teachers submitted exam marks ready for review.
                  </div>
                </div>
                <button
                  onClick={() => {
                    setActiveTab('exams');
                    setExamSubTab('approval');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 font-semibold text-amber-900 dark:text-amber-300 hover:bg-amber-100/50 shrink-0 cursor-pointer"
                >
                  Review
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200/80 dark:border-red-800/60 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-red-950 dark:text-red-200">
                    Overdue Fee Bills ({dashboardMetrics.overdueChallansCount})
                  </div>
                  <div className="text-red-800 dark:text-red-300/90 mt-0.5">
                    Noah Okafor has an overdue October fee bill ($1,800.00).
                  </div>
                </div>
                <button
                  onClick={() => {
                    setActiveTab('finance');
                    setFinSubTab('challans');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-300 dark:border-red-700 font-semibold text-red-900 dark:text-red-300 hover:bg-red-100/50 shrink-0 cursor-pointer"
                >
                  View
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Low Attendance Alert (&lt; 85%)
                  </div>
                  <div className="text-[#64748B] dark:text-slate-400 mt-0.5">
                    Noah Okafor (Grade 10-A) is below minimum attendance.
                  </div>
                </div>
                <button
                  onClick={() => {
                    setActiveTab('attendance');
                    setAttSubTab('reports');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-[#315EFB] hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  Check
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Open Feedback ({dashboardMetrics.openFeedbackCount})
                  </div>
                  <div className="text-[#64748B] dark:text-slate-400 mt-0.5">
                    Questions and messages waiting for a reply.
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('feedback')}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold text-[#315EFB] hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  Reply
                </button>
              </div>
            </div>
          </div>

          {/* Upcoming Events & Scheduled Exams (4 cols) */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Upcoming Events &amp; Exams
                </h2>
                <p className="text-xs text-[#64748B]">
                  Scheduled exams and school announcements
                </p>
              </div>
              <button
                onClick={() => setActiveTab('exams')}
                className="text-xs font-semibold text-[#315EFB] hover:underline cursor-pointer"
              >
                View All →
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              {state.assessments.slice(0, 3).map((ass) => {
                const cls = state.classes.find((c) => c.id === ass.classId);
                const sub = state.subjects.find((s) => s.id === ass.subjectId);
                return (
                  <div
                    key={ass.id}
                    className="p-3 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0F172A] dark:text-white truncate">
                        {ass.title}
                      </div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">
                        {cls?.name} · {sub?.name}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-[11px] font-semibold text-[#315EFB]">
                        {ass.scheduledDate}
                      </div>
                      <div className="text-[10px] text-slate-400">{ass.type}</div>
                    </div>
                  </div>
                );
              })}

              {state.announcements.slice(0, 2).map((ann) => (
                <div
                  key={ann.id}
                  className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0F172A] dark:text-white truncate">
                      {ann.title}
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      Audience: {ann.audience}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">
                    {ann.publishedAt}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Activity Feed (4 cols) */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Recent Activity
                </h2>
                <p className="text-xs text-[#64748B]">
                  Latest updates across the school
                </p>
              </div>
              <button
                onClick={() => setActiveTab('audit')}
                className="text-xs font-semibold text-[#315EFB] hover:underline cursor-pointer"
              >
                All Activity →
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {state.auditLogs.slice(0, 5).map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex items-start justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 flex items-center justify-center font-mono text-[11px] font-bold text-[#172554] dark:text-blue-300 shrink-0 mt-0.5">
                      {log.actorName.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0F172A] dark:text-white truncate">
                        {log.action}
                      </div>
                      <p className="text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                        {log.details}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-[10px] text-slate-400">
                      {log.createdAt.slice(0, 10)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. USER & ACCOUNT MANAGEMENT (ENTERPRISE DATA TABLES + DRAWER + BULK BAR)
  // ---------------------------------------------------------------------------
  if (activeTab === 'users') {
    const filteredStudents = state.studentProfiles
      .filter((sp) => {
        const u = state.users.find((usr) => usr.id === sp.userId);
        if (!u) return false;
        const matchesSearch =
          u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
          sp.admissionNo.toLowerCase().includes(userSearch.toLowerCase()) ||
          u.email.toLowerCase().includes(userSearch.toLowerCase());
        const matchesClass = userClassFilter === 'ALL' || sp.classId === userClassFilter;
        const matchesStatus = userStatusFilter === 'ALL' || u.status === userStatusFilter;
        return matchesSearch && matchesClass && matchesStatus;
      })
      .sort((a, b) => {
        const uA = state.users.find((u) => u.id === a.userId)!;
        const uB = state.users.find((u) => u.id === b.userId)!;
        let cmp = 0;
        if (sortField === 'name') cmp = uA.fullName.localeCompare(uB.fullName);
        else if (sortField === 'id') cmp = a.admissionNo.localeCompare(b.admissionNo);
        else cmp = uA.status.localeCompare(uB.status);
        return sortDir === 'asc' ? cmp : -cmp;
      });

    const filteredTeachers = state.teacherProfiles
      .filter((tp) => {
        const u = state.users.find((usr) => usr.id === tp.userId);
        if (!u) return false;
        const matchesStatus = userStatusFilter === 'ALL' || u.status === userStatusFilter;
        return (
          matchesStatus &&
          (u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
            tp.employeeId.toLowerCase().includes(userSearch.toLowerCase()) ||
            tp.department.toLowerCase().includes(userSearch.toLowerCase()))
        );
      })
      .sort((a, b) => {
        const uA = state.users.find((u) => u.id === a.userId)!;
        const uB = state.users.find((u) => u.id === b.userId)!;
        let cmp = 0;
        if (sortField === 'name') cmp = uA.fullName.localeCompare(uB.fullName);
        else if (sortField === 'id') cmp = a.employeeId.localeCompare(b.employeeId);
        else cmp = uA.status.localeCompare(uB.status);
        return sortDir === 'asc' ? cmp : -cmp;
      });

    const activeListLength =
      userSubTab === 'students' ? filteredStudents.length : filteredTeachers.length;
    const totalPages = Math.max(1, Math.ceil(activeListLength / pageSize));
    const safePage = Math.min(currentPage, totalPages);
    const pagedStudents = filteredStudents.slice(
      (safePage - 1) * pageSize,
      safePage * pageSize
    );
    const pagedTeachers = filteredTeachers.slice(
      (safePage - 1) * pageSize,
      safePage * pageSize
    );

    const toggleSort = (field: 'name' | 'id' | 'status') => {
      if (sortField === field) {
        setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
      } else {
        setSortField(field);
        setSortDir('asc');
      }
    };

    const toggleSelectUser = (id: string) => {
      setSelectedUserIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
    };

    const handleBulkStatusUpdate = async (newStatus: 'Active' | 'Inactive') => {
      for (const uid of selectedUserIds) {
        await mutate('UPDATE_USER_STATUS', { userId: uid, status: newStatus });
      }
      addToast(
        'Bulk Status Updated',
        `Updated ${selectedUserIds.length} selected account(s) to ${newStatus}.`,
        'success'
      );
      setSelectedUserIds([]);
    };

    const handleBulkExportCSV = () => {
      const selectedRows = state.users
        .filter((u) => selectedUserIds.includes(u.id))
        .map((u) => ({
          ID: u.id,
          FullName: u.fullName,
          Role: u.role,
          Email: u.email,
          Username: u.username,
          Status: u.status,
        }));
      exportCSV('aurevia_selected_users', selectedRows);
    };

    const handleCreateUserSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const res = await mutate(
        'CREATE_USER',
        {
          role: createRole,
          fullName: newFullName,
          email: newEmail,
          username: newUsername,
          phone: newPhone,
          studentDetails:
            createRole === 'Student'
              ? {
                  admissionNo: newAdmissionNo,
                  classId: newClassId,
                  sectionId: newSectionId,
                  dateOfBirth: newDob,
                  gender: newGender,
                  guardianName: newGuardianName,
                  guardianRelation: newGuardianRelation,
                  guardianPhone: newGuardianPhone,
                  address: newAddress,
                }
              : undefined,
          teacherDetails:
            createRole === 'Teacher'
              ? {
                  employeeId: newEmpId,
                  department: newDept,
                  qualification: newQual,
                  specialization: newSpec,
                }
              : undefined,
        },
        `${createRole} Account Created`
      );
      if (res.ok) {
        setNewFullName('');
        setNewEmail('');
        setNewUsername('');
        setUserSubTab(createRole === 'Student' ? 'students' : 'teachers');
      }
    };

    const drawerUser = drawerUserId ? state.users.find((u) => u.id === drawerUserId) : null;
    const drawerStudentProfile = drawerUserId
      ? state.studentProfiles.find((sp) => sp.userId === drawerUserId)
      : null;
    const drawerTeacherProfile = drawerUserId
      ? state.teacherProfiles.find((tp) => tp.userId === drawerUserId)
      : null;

    return (
      <div className="space-y-5">
        {/* Page Heading & Sub-navigation */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-[#0F172A] dark:text-white">
              Institutional Directory &amp; Account Provisioning
            </h1>
            <p className="text-xs text-[#64748B]">
              Manage students, faculty, role credentials, and account lifecycle states.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl overflow-x-auto">
            {[
              { id: 'students', label: `Students (${state.studentProfiles.length})` },
              { id: 'teachers', label: `Teachers (${state.teacherProfiles.length})` },
              { id: 'create', label: 'Add Account' },
              { id: 'passwords', label: 'Password Reset' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setUserSubTab(t.id as any);
                  setSelectedUserIds([]);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  userSubTab === t.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {(userSubTab === 'students' || userSubTab === 'teachers') && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 overflow-hidden shadow-[0_1px_3px_0_rgba(15,23,42,0.03)]">
            {/* Table Filter & Action Header */}
            <div className="p-4 border-b border-[#E2E8F0] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search by name, ID, or email..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#315EFB]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {userSubTab === 'students' && (
                  <select
                    value={userClassFilter}
                    onChange={(e) => {
                      setUserClassFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="px-3 py-2 text-xs bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
                  >
                    <option value="ALL">All Classes</option>
                    {state.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={userStatusFilter}
                  onChange={(e) => {
                    setUserStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="px-3 py-2 text-xs bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Archived">Archived</option>
                </select>
                <button
                  onClick={() => {
                    setCreateRole(userSubTab === 'students' ? 'Student' : 'Teacher');
                    setUserSubTab('create');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#315EFB] hover:bg-[#254EDB] rounded-xl cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add {userSubTab === 'students' ? 'Student' : 'Teacher'}
                </button>
              </div>
            </div>

            {/* Selected-Record Bulk Action Toolbar */}
            {selectedUserIds.length > 0 && (
              <div className="px-4 py-2.5 bg-[#172554] text-white flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold px-2 py-0.5 rounded bg-[#315EFB]">
                    {selectedUserIds.length}
                  </span>
                  <span className="font-medium">record(s) selected</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleBulkStatusUpdate('Active')}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-medium cursor-pointer"
                  >
                    Set Active
                  </button>
                  <button
                    onClick={() => handleBulkStatusUpdate('Inactive')}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-medium cursor-pointer"
                  >
                    Set Inactive
                  </button>
                  <button
                    onClick={handleBulkExportCSV}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Export Selected CSV
                  </button>
                  <button
                    onClick={() => setSelectedUserIds([])}
                    className="px-2 py-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            {userSubTab === 'students' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F6F8FC] dark:bg-slate-800/60 border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                      <th className="py-3 px-4 w-10">
                        <input
                          type="checkbox"
                          checked={
                            pagedStudents.length > 0 &&
                            pagedStudents.every((s) => selectedUserIds.includes(s.userId))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedUserIds(pagedStudents.map((s) => s.userId));
                            } else {
                              setSelectedUserIds([]);
                            }
                          }}
                          className="rounded border-slate-300 text-[#315EFB]"
                        />
                      </th>
                      <th className="py-3 px-4 font-semibold">
                        <button
                          onClick={() => toggleSort('id')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <span>Admission No.</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3 px-4 font-semibold">
                        <button
                          onClick={() => toggleSort('name')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <span>Student Name</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3 px-4 font-semibold">Class &amp; Section</th>
                      <th className="py-3 px-4 font-semibold">Guardian Contact</th>
                      <th className="py-3 px-4 font-semibold">
                        <button
                          onClick={() => toggleSort('status')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <span>Status</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {pagedStudents.map((sp) => {
                      const u = state.users.find((usr) => usr.id === sp.userId)!;
                      const cls = state.classes.find((c) => c.id === sp.classId);
                      const sec = state.sections.find((s) => s.id === sp.sectionId);
                      const isSelected = selectedUserIds.includes(sp.userId);
                      return (
                        <tr
                          key={sp.userId}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                            isSelected ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                          }`}
                        >
                          <td className="py-3 px-4">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectUser(sp.userId)}
                              className="rounded border-slate-300 text-[#315EFB]"
                            />
                          </td>
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                            {sp.admissionNo}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => setDrawerUserId(sp.userId)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-semibold text-slate-900 dark:text-white group-hover:text-[#315EFB]">
                                {u.fullName}
                              </div>
                              <div className="font-mono text-[11px] text-slate-400">{u.email}</div>
                            </button>
                          </td>
                          <td className="py-3 px-4">
                            {cls?.name} · {sec?.name}
                          </td>
                          <td className="py-3 px-4">
                            <div>{sp.guardianName}</div>
                            <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {sp.guardianPhone}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <StatusIndicator status={u.status} />
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap relative">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                onClick={() => setDrawerUserId(sp.userId)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Quick View
                              </button>
                              <button
                                onClick={() =>
                                  setOpenRowMenuId(openRowMenuId === sp.userId ? null : sp.userId)
                                }
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                aria-label="More actions"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            </div>

                            {openRowMenuId === sp.userId && (
                              <div className="absolute right-4 top-10 z-30 w-44 bg-white dark:bg-slate-900 rounded-xl border border-[#E2E8F0] dark:border-slate-700 shadow-lg py-1 text-left text-xs">
                                <button
                                  onClick={() => openEditModalForUser(sp.userId)}
                                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Edit Student Details
                                </button>
                                <button
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    setSelectedStudentId(sp.userId);
                                    setActiveTab('student-profiles');
                                  }}
                                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-[#315EFB] cursor-pointer"
                                >
                                  Open Full Profile
                                </button>
                                <button
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    setResetTargetUserId(sp.userId);
                                    setUserSubTab('reset-pw');
                                  }}
                                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Reset Password
                                </button>
                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                <button
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    setConfirmAction({
                                      title: `${u.status === 'Active' ? 'Deactivate' : 'Activate'} Student Account`,
                                      description: `Are you sure you want to ${
                                        u.status === 'Active' ? 'deactivate' : 'activate'
                                      } ${u.fullName}'s account?`,
                                      confirmLabel: u.status === 'Active' ? 'Deactivate Account' : 'Activate Account',
                                      variant: u.status === 'Active' ? 'danger' : 'primary',
                                      onConfirm: () =>
                                        mutate(
                                          'UPDATE_USER_STATUS',
                                          {
                                            userId: u.id,
                                            status: u.status === 'Active' ? 'Inactive' : 'Active',
                                          },
                                          'Updated Account Status'
                                        ),
                                    });
                                  }}
                                  className={`w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer ${
                                    u.status === 'Active' ? 'text-red-600' : 'text-emerald-600'
                                  }`}
                                >
                                  {u.status === 'Active' ? 'Deactivate Account' : 'Activate Account'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F6F8FC] dark:bg-slate-800/60 border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                      <th className="py-3 px-4 font-semibold">
                        <button
                          onClick={() => toggleSort('id')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          <span>Employee ID</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3 px-4 font-semibold">
                        <button
                          onClick={() => toggleSort('name')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                        >
                          <span>Teacher Name</span>
                          <ArrowUpDown className="w-3 h-3" />
                        </button>
                      </th>
                      <th className="py-3 px-4 font-semibold">Department &amp; Qualification</th>
                      <th className="py-3 px-4 font-semibold">Assigned Classes</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {pagedTeachers.map((tp) => {
                      const u = state.users.find((usr) => usr.id === tp.userId)!;
                      const assigns = state.teacherAssignments.filter((ta) => ta.teacherId === tp.userId);
                      return (
                        <tr key={tp.userId} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-mono font-semibold tabular-nums">{tp.employeeId}</td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => setDrawerUserId(tp.userId)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-semibold text-slate-900 dark:text-white group-hover:text-[#315EFB]">
                                {u.fullName}
                              </div>
                              <div className="font-mono text-[11px] text-slate-400">{u.email}</div>
                            </button>
                          </td>
                          <td className="py-3 px-4">
                            <div>{tp.department}</div>
                            <div className="text-[11px] text-slate-400">{tp.qualification}</div>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums">
                            {assigns.length} class subject(s)
                          </td>
                          <td className="py-3 px-4">
                            <StatusIndicator status={u.status} />
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap relative">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                onClick={() => setDrawerUserId(tp.userId)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Quick View
                              </button>
                              <button
                                onClick={() =>
                                  setOpenRowMenuId(openRowMenuId === tp.userId ? null : tp.userId)
                                }
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                aria-label="More actions"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            </div>

                            {openRowMenuId === tp.userId && (
                              <div className="absolute right-4 top-10 z-30 w-44 bg-white dark:bg-slate-900 rounded-xl border border-[#E2E8F0] dark:border-slate-700 shadow-lg py-1 text-left text-xs">
                                <button
                                  onClick={() => openEditModalForUser(tp.userId)}
                                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Edit Teacher Details
                                </button>
                                <button
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    setResetTargetUserId(tp.userId);
                                    setUserSubTab('reset-pw');
                                  }}
                                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Reset Password
                                </button>
                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                <button
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    setConfirmAction({
                                      title: `${u.status === 'Active' ? 'Deactivate' : 'Activate'} Teacher Account`,
                                      description: `Are you sure you want to ${
                                        u.status === 'Active' ? 'deactivate' : 'activate'
                                      } ${u.fullName}'s account?`,
                                      confirmLabel: u.status === 'Active' ? 'Deactivate Account' : 'Activate Account',
                                      variant: u.status === 'Active' ? 'danger' : 'primary',
                                      onConfirm: () =>
                                        mutate(
                                          'UPDATE_USER_STATUS',
                                          {
                                            userId: u.id,
                                            status: u.status === 'Active' ? 'Inactive' : 'Active',
                                          },
                                          'Updated Account Status'
                                        ),
                                    });
                                  }}
                                  className={`w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer ${
                                    u.status === 'Active' ? 'text-red-600' : 'text-emerald-600'
                                  }`}
                                >
                                  {u.status === 'Active' ? 'Deactivate Account' : 'Activate Account'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Table Pagination Footer */}
            <div className="px-4 py-3 border-t border-[#E2E8F0] dark:border-slate-800 bg-[#F6F8FC]/60 dark:bg-slate-800/40 flex items-center justify-between text-xs text-[#64748B]">
              <div>
                Showing{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {activeListLength === 0 ? 0 : (safePage - 1) * pageSize + 1}
                </span>{' '}
                to{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {Math.min(activeListLength, safePage * pageSize)}
                </span>{' '}
                of{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {activeListLength}
                </span>{' '}
                records
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-white cursor-pointer"
                  aria-label="Previous Page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono px-2">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-white cursor-pointer"
                  aria-label="Next Page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {renderEditUserModal()}
        {renderConfirmModal()}

        {/* Slide-Over Detail Drawer for Student / Teacher Quick Inspection */}
        {drawerUser && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">
            <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full border-l border-[#E2E8F0] dark:border-slate-800 p-6 overflow-y-auto shadow-2xl flex flex-col justify-between">
              <div className="space-y-5">
                <div className="flex items-start justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#172554] text-white flex items-center justify-center font-bold text-sm">
                      {drawerUser.fullName.charAt(0)}
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {drawerUser.fullName}
                      </h3>
                      <p className="text-xs font-mono text-slate-500">
                        {drawerUser.role} · {drawerUser.email}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setDrawerUserId(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {drawerStudentProfile && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700">
                      <div>
                        <div className="text-slate-500">Admission No.</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                          {drawerStudentProfile.admissionNo}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Roll No.</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                          {drawerStudentProfile.rollNo}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Class &amp; Section</div>
                        <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {state.classes.find((c) => c.id === drawerStudentProfile.classId)?.name} ·{' '}
                          {state.sections.find((s) => s.id === drawerStudentProfile.sectionId)?.name}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Status</div>
                        <div className="mt-0.5">
                          <StatusIndicator status={drawerUser.status} />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Parent / Guardian Contact
                      </div>
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                        <div>
                          <span className="text-slate-500">Guardian:</span>{' '}
                          <span className="font-medium">{drawerStudentProfile.guardianName}</span> (
                          {drawerStudentProfile.guardianRelation})
                        </div>
                        <div>
                          <span className="text-slate-500">Phone:</span>{' '}
                          <span className="font-mono">{drawerStudentProfile.guardianPhone}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Address:</span>{' '}
                          <span>{drawerStudentProfile.address}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {drawerTeacherProfile && (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700">
                      <div>
                        <div className="text-slate-500">Employee ID</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                          {drawerTeacherProfile.employeeId}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Department</div>
                        <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                          {drawerTeacherProfile.department}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-slate-500">Qualification &amp; Specialization</div>
                        <div className="font-medium text-slate-900 dark:text-white mt-0.5">
                          {drawerTeacherProfile.qualification} · {drawerTeacherProfile.specialization}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <button
                  onClick={() => {
                    const uid = drawerUser.id;
                    setDrawerUserId(null);
                    openEditModalForUser(uid);
                  }}
                  className="py-2.5 px-4 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  Edit Details
                </button>
                {drawerStudentProfile && (
                  <button
                    onClick={() => {
                      const uid = drawerStudentProfile.userId;
                      setDrawerUserId(null);
                      setSelectedStudentId(uid);
                      setActiveTab('student-profiles');
                    }}
                    className="flex-1 py-2.5 px-4 bg-[#315EFB] hover:bg-[#254EDB] text-white text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Open Full Profile
                  </button>
                )}
                <button
                  onClick={() => setDrawerUserId(null)}
                  className="py-2.5 px-4 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {userSubTab === 'create' && (
          <form
            onSubmit={handleCreateUserSubmit}
            className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-5 max-w-3xl text-xs"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Add New Account
                </h2>
                <p className="text-xs text-slate-500">
                  Create a student or teacher profile with login credentials.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {(['Student', 'Teacher'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setCreateRole(r)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      createRole === r
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    New {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="e.g. Oliver Sterling"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Institutional Email
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="oliver.sterling@student.aurevia.edu"
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Username</label>
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="oliver.sterling"
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+1 (917) 555-0499"
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                />
              </div>
            </div>

            {createRole === 'Student' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Unique Admission Number
                  </label>
                  <input
                    type="text"
                    value={newAdmissionNo}
                    onChange={(e) => setNewAdmissionNo(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={newDob}
                    onChange={(e) => setNewDob(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Assign Class</label>
                  <select
                    value={newClassId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setNewClassId(cid);
                      const firstSec = state.sections.find((s) => s.classId === cid);
                      if (firstSec) setNewSectionId(firstSec.id);
                    }}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  >
                    {state.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Assign Section</label>
                  <select
                    value={newSectionId}
                    onChange={(e) => setNewSectionId(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  >
                    {state.sections
                      .filter((s) => s.classId === newClassId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Guardian Name</label>
                  <input
                    type="text"
                    value={newGuardianName}
                    onChange={(e) => setNewGuardianName(e.target.value)}
                    placeholder="Guardian Full Name"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Guardian Phone</label>
                  <input
                    type="text"
                    value={newGuardianPhone}
                    onChange={(e) => setNewGuardianPhone(e.target.value)}
                    placeholder="+1 (212) 555-0899"
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                    required
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Unique Employee ID
                  </label>
                  <input
                    type="text"
                    value={newEmpId}
                    onChange={(e) => setNewEmpId(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Department</label>
                  <input
                    type="text"
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Qualification</label>
                  <input
                    type="text"
                    value={newQual}
                    onChange={(e) => setNewQual(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Specialization</label>
                  <input
                    type="text"
                    value={newSpec}
                    onChange={(e) => setNewSpec(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              className="px-5 py-2.5 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
            >
              Create {createRole} Account
            </button>
          </form>
        )}

        {userSubTab === 'passwords' && (
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 max-w-xl space-y-4 text-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Reset User Password
            </h2>
            <p className="text-slate-500">
              Set a temporary password for a student or teacher account.
            </p>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Select User Account</label>
              <select
                value={resetTargetUserId}
                onChange={(e) => setResetTargetUserId(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              >
                {state.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role} · {u.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                New Temporary Password
              </label>
              <input
                type="text"
                value={resetTempPassword}
                onChange={(e) => setResetTempPassword(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              />
            </div>
            <button
              onClick={() =>
                mutate(
                  'ADMIN_RESET_USER_PASSWORD',
                  { userId: resetTargetUserId, newPassword: resetTempPassword },
                  'User Password Reset'
                )
              }
              className="px-4 py-2.5 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
            >
              Reset Password
            </button>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. ACADEMIC STRUCTURE (CLASSES, SECTIONS, SUBJECTS, ASSIGNMENTS, TRANSFERS)
  // ---------------------------------------------------------------------------
  if (activeTab === 'academics') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit overflow-x-auto">
          {[
            { id: 'classes', label: 'Classes & Sections' },
            { id: 'subjects', label: 'Curriculum Subjects' },
            { id: 'assignments', label: 'Teacher Subject Assignments' },
            { id: 'transfers', label: 'Student Transfers & Promotions' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setAcadSubTab(t.id as any)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                acadSubTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {acadSubTab === 'classes' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {state.classes.map((cls) => {
                const secs = state.sections.filter((s) => s.classId === cls.id);
                const stdCount = state.studentProfiles.filter((sp) => sp.classId === cls.id).length;
                return (
                  <div
                    key={cls.id}
                    className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{cls.name}</h3>
                        <p className="text-xs text-slate-500">
                          Grade Level {cls.gradeLevel} · {cls.roomNumber}
                        </p>
                      </div>
                      <StatusIndicator status={cls.status} />
                    </div>
                    <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      {secs.length} Section(s) · {stdCount} Enrolled Students (Cap: {cls.capacity})
                    </div>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                      {secs.map((s) => {
                        const advisor = state.users.find((u) => u.id === s.classTeacherId);
                        const secStudents = state.studentProfiles.filter((sp) => sp.sectionId === s.id).length;
                        return (
                          <div key={s.id} className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                            <span>
                              <strong className="text-slate-900 dark:text-white">{s.name}</strong> ({s.room}) · Advisor:{' '}
                              {advisor?.fullName || 'TBA'}
                            </span>
                            <span className="font-mono">{secStudents} std</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-4 space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await mutate(
                    'CREATE_CLASS',
                    {
                      name: newClassName,
                      gradeLevel: newClassGrade,
                      roomNumber: newClassRoom,
                      sectionName: 'Section A',
                      classTeacherId: 'usr-tch-1',
                    },
                    'Class Created'
                  );
                  if (res.ok) setNewClassName('');
                }}
                className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
              >
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Create New Class</h3>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Class Name</label>
                  <input
                    type="text"
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    placeholder="e.g. Grade 11 (Humanities)"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Grade Level</label>
                    <input
                      type="number"
                      value={newClassGrade}
                      onChange={(e) => setNewClassGrade(Number(e.target.value))}
                      className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Wing / Floor</label>
                    <input
                      type="text"
                      value={newClassRoom}
                      onChange={(e) => setNewClassRoom(e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
                >
                  Add Class
                </button>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await mutate(
                    'CREATE_SECTION',
                    {
                      classId: newSecClassId,
                      name: newSecName,
                      classTeacherId: newSecTeacherId,
                      room: 'Room C-205',
                    },
                    'Section Added'
                  );
                }}
                className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
              >
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Add Section</h3>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Class</label>
                  <select
                    value={newSecClassId}
                    onChange={(e) => setNewSecClassId(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {state.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Section Name</label>
                  <input
                    type="text"
                    value={newSecName}
                    onChange={(e) => setNewSecName(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
                >
                  Add Section
                </button>
              </form>
            </div>
          </div>
        )}

        {acadSubTab === 'subjects' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-4 font-semibold">Code</th>
                    <th className="py-3 px-4 font-semibold">Subject Title</th>
                    <th className="py-3 px-4 font-semibold">Department</th>
                    <th className="py-3 px-4 font-semibold text-right">Max / Pass Marks</th>
                    <th className="py-3 px-4 font-semibold">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {state.subjects.map((sub) => (
                    <tr key={sub.id}>
                      <td className="py-3 px-4 font-mono font-semibold">{sub.code}</td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{sub.name}</td>
                      <td className="py-3 px-4 text-slate-500">{sub.department}</td>
                      <td className="py-3 px-4 text-right font-mono">
                        {sub.maxMarks} / {sub.passMarks}
                      </td>
                      <td className="py-3 px-4 text-slate-500">{sub.isElective ? 'Elective' : 'Core Mandatory'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await mutate(
                  'CREATE_SUBJECT',
                  {
                    code: newSubCode,
                    name: newSubName,
                    department: newSubDept,
                    maxMarks: newSubMax,
                    passMarks: Math.round(newSubMax * 0.4),
                  },
                  'Subject Added'
                );
                if (res.ok) {
                  setNewSubCode('');
                  setNewSubName('');
                }
              }}
              className="lg:col-span-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs h-fit"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Add Curriculum Subject</h3>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Subject Code</label>
                <input
                  type="text"
                  value={newSubCode}
                  onChange={(e) => setNewSubCode(e.target.value)}
                  placeholder="e.g. BIO-205"
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Subject Name</label>
                <input
                  type="text"
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  placeholder="e.g. Molecular Biology"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Department</label>
                <input
                  type="text"
                  value={newSubDept}
                  onChange={(e) => setNewSubDept(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
              >
                Add Subject
              </button>
            </form>
          </div>
        )}

        {acadSubTab === 'assignments' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-4 font-semibold">Faculty Member</th>
                    <th className="py-3 px-4 font-semibold">Class & Section</th>
                    <th className="py-3 px-4 font-semibold">Subject</th>
                    <th className="py-3 px-4 font-semibold">Schedule Slot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {state.teacherAssignments.map((ta) => {
                    const tch = state.users.find((u) => u.id === ta.teacherId);
                    const cls = state.classes.find((c) => c.id === ta.classId);
                    const sec = state.sections.find((s) => s.id === ta.sectionId);
                    const sub = state.subjects.find((s) => s.id === ta.subjectId);
                    return (
                      <tr key={ta.id}>
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{tch?.fullName}</td>
                        <td className="py-2.5 px-4">
                          {cls?.name} · {sec?.name}
                        </td>
                        <td className="py-2.5 px-4">
                          {sub?.name} <span className="font-mono text-slate-400">({sub?.code})</span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-500">{ta.scheduleSlot}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await mutate(
                  'ASSIGN_TEACHER',
                  {
                    teacherId: assignTeacherId,
                    classId: assignClassId,
                    sectionId: assignSectionId,
                    subjectId: assignSubjectId,
                    scheduleSlot: assignSlot,
                  },
                  'Faculty Assignment Saved'
                );
              }}
              className="lg:col-span-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs h-fit"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Assign Faculty to Class & Subject</h3>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Teacher</label>
                <select
                  value={assignTeacherId}
                  onChange={(e) => setAssignTeacherId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.users
                    .filter((u) => u.role === 'Teacher')
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Class</label>
                <select
                  value={assignClassId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setAssignClassId(cid);
                    const sec = state.sections.find((s) => s.classId === cid);
                    if (sec) setAssignSectionId(sec.id);
                  }}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Section</label>
                <select
                  value={assignSectionId}
                  onChange={(e) => setAssignSectionId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.sections
                    .filter((s) => s.classId === assignClassId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Subject</label>
                <select
                  value={assignSubjectId}
                  onChange={(e) => setAssignSubjectId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} ({sub.code})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
              >
                Save Assignment
              </button>
            </form>
          </div>
        )}

        {acadSubTab === 'transfers' && (
          <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 max-w-2xl space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Transfer or Promote Student Enrollment
            </h3>
            <p className="text-slate-500">
              Updates active class/section placement and writes a permanent record to the student&apos;s enrollment history.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium mb-1">Student</label>
                <select
                  value={transferStudentId}
                  onChange={(e) => setTransferStudentId(e.target.value)}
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
                <label className="block font-medium mb-1">Destination Class</label>
                <select
                  value={transferToClassId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setTransferToClassId(cid);
                    const sec = state.sections.find((s) => s.classId === cid);
                    if (sec) setTransferToSectionId(sec.id);
                  }}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Destination Section</label>
                <select
                  value={transferToSectionId}
                  onChange={(e) => setTransferToSectionId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.sections
                    .filter((s) => s.classId === transferToClassId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Reason / Administrative Note</label>
              <input
                type="text"
                value={transferNotes}
                onChange={(e) => setTransferNotes(e.target.value)}
                placeholder="e.g. Approved section transfer for STEM lab schedule alignment"
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <button
              onClick={() =>
                mutate(
                  'TRANSFER_STUDENT',
                  {
                    studentId: transferStudentId,
                    toClassId: transferToClassId,
                    toSectionId: transferToSectionId,
                    actionType: 'Section Transfer',
                    notes: transferNotes,
                  },
                  'Student Transferred'
                )
              }
              className="px-4 py-2.5 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
            >
              Transfer Student
            </button>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. ATTENDANCE MONITORING & CORRECTIONS
  // ---------------------------------------------------------------------------
  if (activeTab === 'attendance') {
    const filteredDaily = state.attendanceRecords.filter(
      (r) => r.date === attDate && (attSectionFilter === 'ALL' || r.sectionId === attSectionFilter)
    );

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit">
          {[
            { id: 'mark', label: 'Take Attendance' },
            { id: 'daily', label: 'Daily Attendance Log' },
            { id: 'reports', label: 'Student Attendance Summary' },
            { id: 'corrections', label: 'Attendance Corrections' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setAttSubTab(t.id as any)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                attSubTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {attSubTab === 'mark' && (() => {
          const activeSecId =
            attSectionFilter === 'ALL' ? state.sections[0]?.id || 'sec-10a' : attSectionFilter;
          const activeSec = state.sections.find((s) => s.id === activeSecId);
          const activeCls = state.classes.find((c) => c.id === activeSec?.classId);
          const roster = state.studentProfiles.filter((sp) => sp.sectionId === activeSecId);

          return (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Class &amp; Section</label>
                    <select
                      value={activeSecId}
                      onChange={(e) => {
                        setAttSectionFilter(e.target.value);
                        setAdminAttSavedBanner(false);
                      }}
                      className="px-3 py-2 bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl font-medium"
                    >
                      {state.sections.map((s) => {
                        const cls = state.classes.find((c) => c.id === s.classId);
                        return (
                          <option key={s.id} value={s.id}>
                            {cls?.name} · {s.name}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Session Date</label>
                    <input
                      type="date"
                      value={attDate}
                      onChange={(e) => {
                        setAttDate(e.target.value);
                        setAdminAttSavedBanner(false);
                      }}
                      className="px-3 py-2 font-mono bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {adminAttSavedBanner && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Attendance Saved
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
                      roster.forEach((sp) => {
                        next[sp.userId] = {
                          status: 'Present',
                          remarks: adminAttDraft[sp.userId]?.remarks || '',
                        };
                      });
                      setAdminAttDraft((prev) => ({ ...prev, ...next }));
                      setAdminAttSavedBanner(false);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F6F8FC] dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 cursor-pointer"
                  >
                    Mark All Present
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!activeSec) return;
                      const entries = roster.map((sp) => {
                        const existing = state.attendanceRecords.find(
                          (r) =>
                            r.sectionId === activeSecId &&
                            r.date === attDate &&
                            r.studentId === sp.userId
                        );
                        const draft = adminAttDraft[sp.userId];
                        return {
                          studentId: sp.userId,
                          status: draft?.status || existing?.status || 'Present',
                          remarks: draft?.remarks ?? existing?.remarks ?? '',
                        };
                      });
                      const res = await mutate(
                        'SAVE_ATTENDANCE_BATCH',
                        {
                          classId: activeSec.classId,
                          sectionId: activeSec.id,
                          date: attDate,
                          sessionState: 'Submitted',
                          entries,
                        },
                        `Attendance saved for ${activeCls?.name} (${activeSec.name})`
                      );
                      if (res.ok) setAdminAttSavedBanner(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold cursor-pointer"
                  >
                    Save Attendance
                  </button>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F6F8FC] dark:bg-slate-800/60 border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                    <th className="py-3 px-4 font-semibold">Roll No.</th>
                    <th className="py-3 px-4 font-semibold">Student Name</th>
                    <th className="py-3 px-4 font-semibold">Mark Status</th>
                    <th className="py-3 px-4 font-semibold">Remarks (Optional)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {roster.map((sp) => {
                    const u = state.users.find((usr) => usr.id === sp.userId);
                    const existing = state.attendanceRecords.find(
                      (r) =>
                        r.sectionId === activeSecId &&
                        r.date === attDate &&
                        r.studentId === sp.userId
                    );
                    const currentStatus =
                      adminAttDraft[sp.userId]?.status || existing?.status || 'Present';
                    const currentRemarks =
                      adminAttDraft[sp.userId]?.remarks ?? existing?.remarks ?? '';

                    return (
                      <tr key={sp.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-3 px-4 font-mono font-semibold">{sp.rollNo}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {u?.fullName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">{sp.admissionNo}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="inline-flex items-center gap-1.5 flex-wrap">
                            {(
                              ['Present', 'Absent', 'Late', 'Approved Leave'] as AttendanceStatus[]
                            ).map((st) => {
                              const active = currentStatus === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => {
                                    setAdminAttDraft((prev) => ({
                                      ...prev,
                                      [sp.userId]: { status: st, remarks: currentRemarks },
                                    }));
                                    setAdminAttSavedBanner(false);
                                  }}
                                  className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                                    active
                                      ? st === 'Present'
                                        ? 'bg-emerald-600 text-white'
                                        : st === 'Absent'
                                          ? 'bg-red-600 text-white'
                                          : st === 'Late'
                                            ? 'bg-amber-500 text-white'
                                            : 'bg-[#315EFB] text-white'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                                  }`}
                                >
                                  {st}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <input
                            type="text"
                            value={currentRemarks}
                            onChange={(e) => {
                              setAdminAttDraft((prev) => ({
                                ...prev,
                                [sp.userId]: { status: currentStatus, remarks: e.target.value },
                              }));
                              setAdminAttSavedBanner(false);
                            }}
                            placeholder="Add note..."
                            className="w-full max-w-xs px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}

        {attSubTab === 'daily' && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
                <select
                  value={attSectionFilter}
                  onChange={(e) => setAttSectionFilter(e.target.value)}
                  className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="ALL">All Sections</option>
                  {state.sections.map((s) => {
                    const cls = state.classes.find((c) => c.id === s.classId);
                    return (
                      <option key={s.id} value={s.id}>
                        {cls?.name} · {s.name}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="font-mono text-slate-500">
                Showing {filteredDaily.length} record(s) for {attDate}
              </div>
            </div>

            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Class & Section</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Session State</th>
                  <th className="py-3 px-4 font-semibold">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredDaily.map((r) => {
                  const u = state.users.find((usr) => usr.id === r.studentId);
                  const cls = state.classes.find((c) => c.id === r.classId);
                  const sec = state.sections.find((s) => s.id === r.sectionId);
                  return (
                    <tr key={r.id}>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{u?.fullName}</td>
                      <td className="py-2.5 px-4">
                        {cls?.name} · {sec?.name}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusIndicator status={r.status} />
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{r.sessionState}</td>
                      <td className="py-2.5 px-4 text-slate-500">{r.remarks || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {attSubTab === 'reports' && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Admission No.</th>
                  <th className="py-3 px-4 font-semibold">Student Name</th>
                  <th className="py-3 px-4 font-semibold text-right">Present</th>
                  <th className="py-3 px-4 font-semibold text-right">Absent</th>
                  <th className="py-3 px-4 font-semibold text-right">Late</th>
                  <th className="py-3 px-4 font-semibold text-right">Approved Leave</th>
                  <th className="py-3 px-4 font-semibold text-right">Attendance %</th>
                  <th className="py-3 px-4 font-semibold">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {state.studentProfiles.map((sp) => {
                  const u = state.users.find((usr) => usr.id === sp.userId);
                  const recs = state.attendanceRecords.filter((r) => r.studentId === sp.userId);
                  const stats = calculateAttendanceStats(
                    recs,
                    state.schoolSettings.approvedLeaveCountsAsPresent
                  );
                  return (
                    <tr key={sp.userId}>
                      <td className="py-2.5 px-4 font-mono">{sp.admissionNo}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{u?.fullName}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{stats.present}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{stats.absent}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{stats.late}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{stats.approvedLeave}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold">{stats.percentage}%</td>
                      <td className="py-2.5 px-4">
                        <StatusIndicator status={stats.percentage >= 85 ? 'Active' : 'Overdue'} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {attSubTab === 'corrections' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Authorized Attendance Amendment
              </h3>
              <p className="text-slate-500">
                Correct an existing student attendance entry and log an immutable amendment reason.
              </p>
              <div>
                <label className="block font-medium mb-1">Student</label>
                <select
                  value={amendStudentId}
                  onChange={(e) => setAmendStudentId(e.target.value)}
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Session Date</label>
                  <input
                    type="date"
                    value={amendDate}
                    onChange={(e) => setAmendDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Amended Status</label>
                  <select
                    value={amendNewStatus}
                    onChange={(e) => setAmendNewStatus(e.target.value as AttendanceStatus)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="Present">Present</option>
                    <option value="Approved Leave">Approved Leave</option>
                    <option value="Late">Late</option>
                    <option value="Absent">Absent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Official Amendment Reason</label>
                <input
                  type="text"
                  value={amendReason}
                  onChange={(e) => setAmendReason(e.target.value)}
                  placeholder="e.g. Verified medical certificate submitted to Registrar"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <button
                onClick={() => {
                  const sp = state.studentProfiles.find((p) => p.userId === amendStudentId);
                  if (!sp) return;
                  mutate(
                    'SAVE_ATTENDANCE_BATCH',
                    {
                      classId: sp.classId,
                      sectionId: sp.sectionId,
                      date: amendDate,
                      sessionState: 'Finalized',
                      entries: [
                        {
                          studentId: amendStudentId,
                          status: amendNewStatus,
                          remarks: amendReason || 'Amended by Administrator',
                          amendReason: amendReason || 'Administrative correction',
                        },
                      ],
                    },
                    'Attendance Record Updated'
                  );
                }}
                className="w-full py-2.5 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
              >
                Update Attendance
              </button>
            </div>

            <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold text-xs">
                Attendance Amendment History Log
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2.5 px-4 font-semibold">Date</th>
                    <th className="py-2.5 px-4 font-semibold">Student</th>
                    <th className="py-2.5 px-4 font-semibold">Change</th>
                    <th className="py-2.5 px-4 font-semibold">Reason & Author</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {state.attendanceAmendments.map((am) => {
                    const u = state.users.find((usr) => usr.id === am.studentId);
                    return (
                      <tr key={am.id}>
                        <td className="py-2.5 px-4 font-mono">{am.date}</td>
                        <td className="py-2.5 px-4 font-medium">{u?.fullName}</td>
                        <td className="py-2.5 px-4 font-mono">
                          {am.previousStatus} → <strong>{am.newStatus}</strong>
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">
                          {am.reason} ({am.amendedByName})
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 5. EXAMINATIONS, MARK REVIEW & REPORT CARDS
  // ---------------------------------------------------------------------------
  if (activeTab === 'exams') {
    const reportStudentProfile = state.studentProfiles.find((p) => p.userId === reportCardStudentId);
    const reportStudentUser = state.users.find((u) => u.id === reportCardStudentId);

    return (
      <div className="space-y-5">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit">
          {[
            { id: 'approval', label: 'Mark Review & Approval' },
            { id: 'assessments', label: 'Configure Assessments' },
            { id: 'results', label: 'Student Results & Printable Report Cards' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setExamSubTab(t.id as any)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                examSubTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {examSubTab === 'approval' && (
          <div className="space-y-4">
            {state.assessments.map((ass) => {
              const cls = state.classes.find((c) => c.id === ass.classId);
              const sec = state.sections.find((s) => s.id === ass.sectionId);
              const sub = state.subjects.find((s) => s.id === ass.subjectId);
              const marksForAss = state.studentMarks.filter((m) => m.assessmentId === ass.id);
              return (
                <div
                  key={ass.id}
                  className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-xs text-slate-500">
                        {ass.type} · {cls?.name} ({sec?.name}) · {sub?.name} · Max Marks:{' '}
                        <span className="font-mono font-semibold">{ass.maxMarks}</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                        {ass.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusIndicator status={ass.workflowStatus} />
                      {ass.workflowStatus !== 'Approved' && (
                        <button
                          onClick={() =>
                            mutate(
                              'UPDATE_ASSESSMENT_WORKFLOW',
                              { assessmentId: ass.id, workflowStatus: 'Approved' },
                              'Marks Approved & Published to Students'
                            )
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg cursor-pointer"
                        >
                          Approve & Publish
                        </button>
                      )}
                      {ass.workflowStatus === 'Submitted' && (
                        <button
                          onClick={() =>
                            mutate(
                              'UPDATE_ASSESSMENT_WORKFLOW',
                              { assessmentId: ass.id, workflowStatus: 'Returned' },
                              'Assessment Returned to Teacher'
                            )
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg cursor-pointer"
                        >
                          Return for Revision
                        </button>
                      )}
                      {ass.workflowStatus === 'Approved' && (
                        <button
                          onClick={() =>
                            setConfirmAction({
                              title: 'Lock Final Marks',
                              description: `Once locked, teachers will no longer be able to edit marks for "${ass.title}". Do you want to continue?`,
                              confirmLabel: 'Lock Final Marks',
                              variant: 'danger',
                              onConfirm: () =>
                                mutate(
                                  'UPDATE_ASSESSMENT_WORKFLOW',
                                  { assessmentId: ass.id, workflowStatus: 'Locked' },
                                  'Assessment Locked'
                                ),
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        >
                          <Lock className="w-3 h-3" />
                          Lock Final
                        </button>
                      )}
                    </div>
                  </div>

                  {marksForAss.length === 0 ? (
                    <div className="text-xs text-slate-500">No marks recorded by faculty yet.</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      {marksForAss.map((m) => {
                        const stu = state.users.find((u) => u.id === m.studentId);
                        return (
                          <div
                            key={m.id}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between"
                          >
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {stu?.fullName}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                                {m.teacherRemarks || 'No remark'}
                              </div>
                            </div>
                            <div className="text-right font-mono">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {m.obtainedMarks}/{ass.maxMarks}
                              </div>
                              <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                                Grade {m.grade}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {examSubTab === 'assessments' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await mutate(
                'CREATE_ASSESSMENT',
                {
                  title: examTitle,
                  type: examType,
                  classId: examClassId,
                  sectionId: examSectionId,
                  subjectId: examSubjectId,
                  maxMarks: examMaxMarks,
                  passMarks: Math.round(examMaxMarks * 0.4),
                  scheduledDate: examDate,
                  dueDate: examDate,
                },
                'Assessment Created'
              );
              if (res.ok) {
                setExamTitle('');
                setExamSubTab('approval');
              }
            }}
            className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 max-w-2xl space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Create Institutional Examination or Assessment Period
            </h3>
            <div>
              <label className="block font-medium mb-1">Assessment Title</label>
              <input
                type="text"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                placeholder="e.g. Fall Final Examination — Analytical Chemistry"
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                required
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium mb-1">Type</label>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Midterm Exam">Midterm Exam</option>
                  <option value="Final Exam">Final Exam</option>
                  <option value="Quiz">Quiz</option>
                  <option value="Assignment">Assignment</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Maximum Marks</label>
                <input
                  type="number"
                  value={examMaxMarks}
                  onChange={(e) => setExamMaxMarks(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Scheduled Date</label>
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-medium mb-1">Class</label>
                <select
                  value={examClassId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setExamClassId(cid);
                    const sec = state.sections.find((s) => s.classId === cid);
                    if (sec) setExamSectionId(sec.id);
                  }}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Section</label>
                <select
                  value={examSectionId}
                  onChange={(e) => setExamSectionId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.sections
                    .filter((s) => s.classId === examClassId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Subject</label>
                <select
                  value={examSubjectId}
                  onChange={(e) => setExamSubjectId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
            >
              Create Assessment
            </button>
          </form>
        )}

        {examSubTab === 'results' && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Admission No.</th>
                  <th className="py-3 px-4 font-semibold">Student Name</th>
                  <th className="py-3 px-4 font-semibold">Class & Section</th>
                  <th className="py-3 px-4 font-semibold text-right">Published Assessments</th>
                  <th className="py-3 px-4 font-semibold text-right">Report Card</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {state.studentProfiles.map((sp) => {
                  const u = state.users.find((usr) => usr.id === sp.userId);
                  const cls = state.classes.find((c) => c.id === sp.classId);
                  const sec = state.sections.find((s) => s.id === sp.sectionId);
                  const count = state.studentMarks.filter((m) => m.studentId === sp.userId).length;
                  return (
                    <tr key={sp.userId}>
                      <td className="py-2.5 px-4 font-mono">{sp.admissionNo}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{u?.fullName}</td>
                      <td className="py-2.5 px-4">
                        {cls?.name} · {sec?.name}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono">{count}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          onClick={() => setReportCardStudentId(sp.userId)}
                          className="inline-flex items-center gap-1.5 font-semibold text-[#315EFB] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Report Card
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {reportCardStudentId && reportStudentProfile && reportStudentUser && (
          <PrintableReportCardModal
            studentUser={reportStudentUser}
            studentProfile={reportStudentProfile}
            classObj={state.classes.find((c) => c.id === reportStudentProfile.classId)}
            sectionObj={state.sections.find((s) => s.id === reportStudentProfile.sectionId)}
            assessments={state.assessments}
            marks={state.studentMarks}
            subjects={state.subjects}
            schoolSettings={state.schoolSettings}
            onClose={() => setReportCardStudentId(null)}
          />
        )}
        {renderConfirmModal()}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 6. FINANCE (FEES, CHALLANS, PAYMENTS, FINES)
  // ---------------------------------------------------------------------------
  const printChallanStudentProfile = state.studentProfiles.find(
    (sp) => sp.userId === printChallan?.studentId
  );
  const printChallanUser = state.users.find((u) => u.id === printChallan?.studentId);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit overflow-x-auto">
        {[
          { id: 'challans', label: `Fee Challans (${state.feeChallans.length})` },
          { id: 'payments', label: `Record & View Payments (${state.payments.length})` },
          { id: 'fines', label: `Fines & Waivers (${state.fines.length})` },
          { id: 'structures', label: 'Fee Structures' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setFinSubTab(t.id as any)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              finSubTab === t.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {finSubTab === 'challans' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-3 font-semibold">Challan No.</th>
                    <th className="py-3 px-3 font-semibold">Student</th>
                    <th className="py-3 px-3 font-semibold">Period & Due</th>
                    <th className="py-3 px-3 font-semibold text-right">Net Due</th>
                    <th className="py-3 px-3 font-semibold text-right">Paid</th>
                    <th className="py-3 px-3 font-semibold text-right">Balance</th>
                    <th className="py-3 px-3 font-semibold">Status</th>
                    <th className="py-3 px-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {state.feeChallans.map((c) => {
                    const u = state.users.find((usr) => usr.id === c.studentId);
                    const sum = calculateChallanSummary(c, state.payments, state.fines);
                    return (
                      <tr key={c.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold">{c.challanNo}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">{u?.fullName}</td>
                        <td className="py-2.5 px-3">
                          {c.feePeriod} · <span className="font-mono text-slate-400">{c.dueDate}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          ${sum.netPayable.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          ${sum.amountPaid.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                          ${sum.remainingBalance.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusIndicator status={sum.computedStatus} />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => setPrintChallan(c)}
                            className="font-medium text-[#315EFB] dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            View Challan
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await mutate(
                'GENERATE_CHALLANS',
                {
                  targetMode: challanTargetMode,
                  studentId: challanStudentId,
                  classId: challanClassId,
                  feeStructureId: challanFsId,
                  feePeriod: challanPeriod,
                  dueDate: challanDueDate,
                  discountAmount: challanDiscount,
                  discountReason: challanDiscountReason,
                },
                'Fee Challan(s) Generated'
              );
            }}
            className="lg:col-span-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Create Fee Challan
            </h3>
            <div className="flex items-center gap-2">
              {(['student', 'class'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setChallanTargetMode(m)}
                  className={`flex-1 py-1.5 rounded-lg font-medium border cursor-pointer ${
                    challanTargetMode === m
                      ? 'bg-[#315EFB] text-white border-[#315EFB]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600'
                  }`}
                >
                  {m === 'student' ? 'Single Student' : 'Entire Class'}
                </button>
              ))}
            </div>

            {challanTargetMode === 'student' ? (
              <div>
                <label className="block font-medium mb-1">Select Student</label>
                <select
                  value={challanStudentId}
                  onChange={(e) => setChallanStudentId(e.target.value)}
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
            ) : (
              <div>
                <label className="block font-medium mb-1">Select Class</label>
                <select
                  value={challanClassId}
                  onChange={(e) => setChallanClassId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {state.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-medium mb-1">Fee Structure</label>
              <select
                value={challanFsId}
                onChange={(e) => setChallanFsId(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {state.feeStructures.map((fs) => (
                  <option key={fs.id} value={fs.id}>
                    {fs.name} ($
                    {fs.tuitionFee + fs.laboratoryFee + fs.libraryFee + fs.technologyFee + fs.sportsFee})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Billing Period</label>
                <input
                  type="text"
                  value={challanPeriod}
                  onChange={(e) => setChallanPeriod(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Due Date</label>
                <input
                  type="date"
                  value={challanDueDate}
                  onChange={(e) => setChallanDueDate(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Concession ($)</label>
                <input
                  type="number"
                  min={0}
                  value={challanDiscount}
                  onChange={(e) => setChallanDiscount(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Discount Reason</label>
                <input
                  type="text"
                  value={challanDiscountReason}
                  onChange={(e) => setChallanDiscountReason(e.target.value)}
                  placeholder="Merit / Sibling"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
            >
              Generate Challan
            </button>
          </form>
        </div>
      )}

      {finSubTab === 'payments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Receipt No.</th>
                  <th className="py-3 px-4 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Date & Method</th>
                  <th className="py-3 px-4 font-semibold">Reference</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {state.payments.map((p) => {
                  const u = state.users.find((usr) => usr.id === p.studentId);
                  return (
                    <tr key={p.id}>
                      <td className="py-2.5 px-4 font-mono font-semibold">{p.receiptNo}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{u?.fullName}</td>
                      <td className="py-2.5 px-4">
                        <span className="font-mono">{p.paymentDate}</span> · {p.method}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{p.referenceNo}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        ${p.amount.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await mutate(
                'RECORD_PAYMENT',
                {
                  challanId: payChallanId,
                  amount: payAmount,
                  paymentDate: '2026-10-21',
                  method: payMethod,
                  referenceNo: payRefNo,
                  notes: payNotes,
                },
                'Payment Recorded'
              );
              if (res.ok) {
                setPayRefNo('');
                setPayNotes('');
              }
            }}
            className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Record Payment
            </h3>
            <p className="text-slate-500">
              Updates the remaining challan balance automatically.
            </p>
            <div>
              <label className="block font-medium mb-1">Select Challan</label>
              <select
                value={payChallanId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setPayChallanId(cid);
                  const ch = state.feeChallans.find((c) => c.id === cid);
                  if (ch) {
                    const sum = calculateChallanSummary(ch, state.payments, state.fines);
                    setPayAmount(sum.remainingBalance);
                  }
                }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {state.feeChallans
                  .filter((c) => calculateChallanSummary(c, state.payments, state.fines).remainingBalance > 0)
                  .map((c) => {
                    const u = state.users.find((usr) => usr.id === c.studentId);
                    const sum = calculateChallanSummary(c, state.payments, state.fines);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.challanNo} — {u?.fullName} (Balance: ${sum.remainingBalance.toFixed(2)})
                      </option>
                    );
                  })}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Amount Received ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Bank Challan Deposit">Bank Challan Deposit</option>
                  <option value="Cash Counter">Cash Counter</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Bank / Deposit Reference No.</label>
              <input
                type="text"
                value={payRefNo}
                onChange={(e) => setPayRefNo(e.target.value)}
                placeholder="e.g. WIRE-FMIB-994120"
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
            >
              Record Payment
            </button>
          </form>
        </div>
      )}

      {finSubTab === 'fines' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 px-4 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Category & Reason</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {state.fines.map((f) => {
                  const u = state.users.find((usr) => usr.id === f.studentId);
                  return (
                    <tr key={f.id}>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{u?.fullName}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold">{f.category}</div>
                        <div className="text-slate-500">{f.reason}</div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold">${f.amount.toFixed(2)}</td>
                      <td className="py-2.5 px-4">
                        <StatusIndicator status={f.status} />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {f.status === 'Unpaid' && (
                          <button
                            onClick={() =>
                              mutate(
                                'WAIVE_FINE',
                                { fineId: f.id, waivedReason: 'Authorized administrative waiver.' },
                                'Fine Waived with Audit Trail'
                              )
                            }
                            className="font-medium text-amber-700 hover:underline cursor-pointer"
                          >
                            Waive Charge
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await mutate(
                'CREATE_FINE',
                {
                  studentId: fineStudentId,
                  category: fineCategory,
                  amount: fineAmount,
                  reason: fineReason,
                  dueDate: fineDueDate,
                },
                'Student Fine Issued'
              );
              if (res.ok) setFineReason('');
            }}
            className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Issue Student Fine</h3>
            <div>
              <label className="block font-medium mb-1">Student</label>
              <select
                value={fineStudentId}
                onChange={(e) => setFineStudentId(e.target.value)}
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Category</label>
                <select
                  value={fineCategory}
                  onChange={(e) => setFineCategory(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Late Fee">Late Fee</option>
                  <option value="Library Overdue">Library Overdue</option>
                  <option value="Lab Equipment Damage">Lab Equipment Damage</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Amount ($)</label>
                <input
                  type="number"
                  min={1}
                  value={fineAmount}
                  onChange={(e) => setFineAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Recorded Reason</label>
              <input
                type="text"
                value={fineReason}
                onChange={(e) => setFineReason(e.target.value)}
                placeholder="Explicit reason for fine..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#315EFB] hover:bg-[#254EDB] text-white font-semibold rounded-xl cursor-pointer"
            >
              Add Fine
            </button>
          </form>
        </div>
      )}

      {finSubTab === 'structures' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {state.feeStructures.map((fs) => {
            const total =
              fs.tuitionFee + fs.laboratoryFee + fs.libraryFee + fs.technologyFee + fs.sportsFee;
            return (
              <div
                key={fs.id}
                className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{fs.name}</h3>
                  <span className="font-mono font-bold text-[#315EFB] dark:text-blue-400">
                    ${total.toFixed(2)} / {fs.frequency}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-slate-400 font-mono">
                  <div>Tuition: ${fs.tuitionFee}</div>
                  <div>Lab Fee: ${fs.laboratoryFee}</div>
                  <div>Library: ${fs.libraryFee}</div>
                  <div>Technology: ${fs.technologyFee}</div>
                  <div>Sports: ${fs.sportsFee}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {printChallan && (
        <PrintableChallanModal
          challan={printChallan}
          studentUser={printChallanUser}
          studentProfile={printChallanStudentProfile}
          classObj={state.classes.find((c) => c.id === printChallan.classId)}
          sectionObj={state.sections.find((s) => s.id === printChallan.sectionId)}
          payments={state.payments}
          fines={state.fines}
          schoolSettings={state.schoolSettings}
          onClose={() => setPrintChallan(null)}
        />
      )}
      {renderConfirmModal()}
    </div>
  );
};
