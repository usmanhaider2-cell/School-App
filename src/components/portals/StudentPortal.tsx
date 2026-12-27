import { assignmentTime } from '../../utils/timetable.ts';
import React, { useState } from 'react';
import {
  GraduationCap,
  CalendarCheck,
  Award,
  DollarSign,
  Printer,
  CheckCircle2,
  Clock,
  Lock,
  Send,
  ShieldCheck,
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
import { formatPKR } from '../../utils/localization.ts';

interface StudentPortalProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({ activeTab, setActiveTab }) => {
  const { state, currentUser, mutate, changePassword } = useERP();

  const myProfile = state.studentProfiles[0];
  const myClass = state.classes[0];
  const mySection = state.sections[0];

  const attStats = calculateAttendanceStats(
    state.attendanceRecords,
    state.schoolSettings.approvedLeaveCountsAsPresent
  );

  const totalOutstanding = state.feeChallans.reduce(
    (acc, c) => acc + calculateChallanSummary(c, state.payments, state.fines).remainingBalance,
    0
  );
  const unpaidFinesTotal = state.fines
    .filter((f) => f.status === 'Unpaid')
    .reduce((s, f) => s + f.amount, 0);

  // Modals
  const [printChallan, setPrintChallan] = useState<FeeChallan | null>(null);
  const [showReportCard, setShowReportCard] = useState(false);

  // Approved Profile Contact Update State
  const [contactVersion, setContactVersion] = useState(currentUser?.updatedAt);
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [address, setAddress] = useState(myProfile?.address || '');
  const [guardianPhone, setGuardianPhone] = useState(myProfile?.guardianPhone || '');
  const [guardianEmail, setGuardianEmail] = useState(myProfile?.guardianEmail || '');

  // Private Feedback Form State
  const [fbCategory, setFbCategory] = useState<
    'Academic Support' | 'Facilities & Lab' | 'Fee & Scholarship Query' | 'Wellbeing & Counseling' | 'General Suggestion'
  >('Academic Support');
  const [fbConfidentiality, setFbConfidentiality] = useState<'Admin Only' | 'Admin & Class Teacher'>('Admin Only');
  const [fbSubject, setFbSubject] = useState('');
  const [fbMessage, setFbMessage] = useState('');

  // Password Change & Saved Banner States
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [attStatusFilter, setAttStatusFilter] = useState<string>('ALL');
  const [contactSaved, setContactSaved] = useState(false);
  const [fbSaved, setFbSaved] = useState(false);

  // ---------------------------------------------------------------------------
  // 1. STUDENT OVERVIEW DASHBOARD
  // ---------------------------------------------------------------------------
  if (activeTab === 'overview') {
    const nextUnpaidChallan = state.feeChallans.find(
      (c) => calculateChallanSummary(c, state.payments, state.fines).remainingBalance > 0
    );

    const marksWithAssessments = state.studentMarks.flatMap((mark) => {
      const assessment = state.assessments.find((item) => item.id === mark.assessmentId);
      return assessment && assessment.maxMarks > 0 ? [{ mark, assessment }] : [];
    });
    const publishedMarksCount = marksWithAssessments.length;
    const totalObtained = marksWithAssessments.reduce((sum, item) => sum + item.mark.obtainedMarks, 0);
    const totalMax = marksWithAssessments.reduce((sum, item) => sum + item.assessment.maxMarks, 0);
    const overallGrade = calculateGrade(totalObtained, totalMax);

    return (
      <div className="space-y-6">
        <div className="ui-panel workspace-banner p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#64748B] font-mono">
              Student Workspace · Admission {myProfile?.admissionNo} · Roll {myProfile?.rollNo} ·{' '}
              {myClass?.name} ({mySection?.name})
            </div>
            <h1 className="ui-page-title mt-0.5">
              Welcome back, {currentUser?.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              Your personal academic standing, attendance record, published examination results, and fee center.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setShowReportCard(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Official Report Card
            </button>
            <button
              onClick={() => setActiveTab('challans')}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-[#F6F8FC] hover:bg-slate-200/70 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl cursor-pointer"
            >
              View Fee Challans
            </button>
          </div>
        </div>

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Attendance Percentage</span>
              <CalendarCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-mono font-bold text-[#0F172A] dark:text-white mt-2 tabular-nums">
              {attStats.percentage}%
            </div>
            <div className="text-xs text-[#64748B] mt-1 font-mono">
              {attStats.present}P · {attStats.absent}A · {attStats.late}L · {attStats.approvedLeave}LV
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Published Academic Average</span>
              <Award className="w-4 h-4 text-[#1e5b48]" />
            </div>
            <div className="text-2xl font-mono font-bold text-[#0F172A] dark:text-white mt-2 tabular-nums">
              {totalMax > 0 ? `${overallGrade.percentage}% (${overallGrade.grade})` : 'Pending'}
            </div>
            <div className="text-xs text-[#64748B] mt-1">
              Across {publishedMarksCount} published assessment(s)
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Outstanding Fee Balance</span>
              <DollarSign className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-mono font-bold text-[#0F172A] dark:text-white mt-2 tabular-nums">
              {formatPKR(totalOutstanding)}
            </div>
            <div className="text-xs text-[#64748B] mt-1">
              {nextUnpaidChallan ? `Next due ${nextUnpaidChallan.dueDate}` : 'All challans settled'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#E2E8F0] dark:border-slate-800">
            <div className="flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-medium">Unpaid Fines</span>
              <GraduationCap className="w-4 h-4 text-slate-600" />
            </div>
            <div className="text-2xl font-mono font-bold text-[#0F172A] dark:text-white mt-2 tabular-nums">
              {formatPKR(unpaidFinesTotal)}
            </div>
            <div className="text-xs text-[#64748B] mt-1">
              {state.fines.filter((f) => f.status === 'Unpaid').length} active fine record(s)
            </div>
          </div>
        </div>

        {/* Subject Performance Visual Bars & Announcements Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Subject Performance &amp; Published Results
                </h2>
                <p className="text-xs text-[#64748B]">
                  Verified scores across published assessments
                </p>
              </div>
              <button
                onClick={() => setActiveTab('results')}
                className="text-xs font-semibold text-[#1e5b48] hover:underline cursor-pointer"
              >
                Open Full Transcript →
              </button>
            </div>
            <div className="space-y-3.5 text-xs">
              {state.studentMarks.map((m) => {
                const ass = state.assessments.find((a) => a.id === m.assessmentId);
                const sub = state.subjects.find((s) => s.id === ass?.subjectId);
                const maxMarks = ass?.maxMarks || 0;
                const calc = calculateGrade(m.obtainedMarks, maxMarks);
                return (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="font-semibold text-[#0F172A] dark:text-white">
                          {sub?.name} — {ass?.title}
                        </div>
                        <div className="text-[#64748B] mt-0.5">
                          {m.teacherRemarks || 'Published score'}
                        </div>
                      </div>
                      <div className="text-right font-mono shrink-0 tabular-nums">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {maxMarks > 0
                            ? `${m.obtainedMarks} / ${maxMarks} (${calc.percentage}%)`
                            : `${m.obtainedMarks} / — (N/A)`}
                        </div>
                        <div className="text-[#1e5b48] font-semibold">Grade {m.grade}</div>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-slate-200/70 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1e5b48] rounded-full transition-all"
                        style={{ width: `${maxMarks > 0 ? Math.min(100, calc.percentage) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* Fee Reminder Card */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                  Fee Challan &amp; Due Date Reminder
                </h2>
                <button
                  onClick={() => setActiveTab('challans')}
                  className="text-xs font-semibold text-[#1e5b48] hover:underline cursor-pointer"
                >
                  Fee Center →
                </button>
              </div>
              {nextUnpaidChallan ? (
                <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 space-y-1.5">
                  <div className="flex items-center justify-between font-semibold text-amber-950 dark:text-amber-200">
                    <span>{nextUnpaidChallan.feePeriod}</span>
                    <span className="font-mono">Due {nextUnpaidChallan.dueDate}</span>
                  </div>
                  <p className="text-amber-800 dark:text-amber-300/90">
                    Challan {nextUnpaidChallan.challanNo} has an open balance of {formatPKR(totalOutstanding)}.
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center gap-2.5 text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>All issued tuition challans are settled in full.</span>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-3">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Class &amp; School Announcements
              </h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {state.announcements.map((ann) => (
                  <div key={ann.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {ann.title}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {ann.publishDate}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{ann.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {showReportCard && currentUser && myProfile && (
          <PrintableReportCardModal
            studentUser={currentUser}
            studentProfile={myProfile}
            classObj={myClass}
            sectionObj={mySection}
            assessments={state.assessments}
            marks={state.studentMarks}
            subjects={state.subjects}
            schoolSettings={state.schoolSettings}
            academicYearName={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.name}
            academicYearStartDate={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.startDate}
            academicYearEndDate={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.endDate}
            evaluations={state.studentEvaluations}
            onClose={() => setShowReportCard(false)}
          />
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. MY PROFILE (READ-ONLY PLACEMENT + EDITABLE CONTACT)
  // ---------------------------------------------------------------------------
  if (activeTab === 'profile') {
    const handleSaveContact = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!currentUser || !myProfile) return;
      const res = await mutate(
        'UPDATE_STUDENT_PROFILE',
        {
          studentId: currentUser.id,
          expectedAt: contactVersion,
          updates: { phone, address, guardianPhone, guardianEmail },
        },
        'Contact Information Updated'
      );
      if (res.ok) {
        setContactVersion(res.savedAt);
        setContactSaved(true);
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4 text-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Official Academic &amp; Enrollment Record
            </h2>
            <span className="inline-flex items-center gap-1 text-slate-500">
              <Lock className="w-3.5 h-3.5" /> Read-Only Placement
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <div>
              <dt className="text-slate-500">Student Full Name</dt>
              <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {currentUser?.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Admission &amp; Roll Number</dt>
              <dd className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                {myProfile?.admissionNo} / {myProfile?.rollNo}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Class &amp; Section</dt>
              <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {myClass?.name} · {mySection?.name}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Date of Birth &amp; Blood Group</dt>
              <dd className="font-mono text-slate-900 dark:text-white mt-0.5">
                {myProfile?.dateOfBirth} · {myProfile?.bloodGroup}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Primary Guardian</dt>
              <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                {myProfile?.guardianName} ({myProfile?.guardianRelation})
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Admission Date</dt>
              <dd className="font-mono text-slate-900 dark:text-white mt-0.5">
                {myProfile?.admissionDate}
              </dd>
            </div>
          </dl>
          <p className="text-[11px] text-slate-400 pt-2">
            Note: Changes to legal name, admission number, or class placement require formal verification by the Registrar Office.
          </p>
        </div>

        {!myProfile ? (
          <section role="status" className="ui-panel p-5 space-y-2 text-sm">
            <h2 className="font-semibold">Enrollment pending</h2>
            <p>Contact details will be available once the school office links your student record.</p>
          </section>
        ) : <form
          onSubmit={handleSaveContact}
          className="lg:col-span-6 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4 text-xs"
        >
          <h2 className="text-sm font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-200 dark:border-slate-800">
            Update Approved Contact Information
          </h2>
          <div>
            <label className="block font-medium mb-1">Student Mobile Phone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Residential Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Guardian Phone</label>
              <input
                type="text"
                value={guardianPhone}
                onChange={(e) => setGuardianPhone(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Guardian Email</label>
              <input
                type="email"
                value={guardianEmail}
                onChange={(e) => setGuardianEmail(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              className="px-4 py-2.5 bg-[#1e5b48] hover:bg-[#174a3b] text-white font-semibold rounded-xl cursor-pointer"
            >
              Save Contact Details
            </button>
            {contactSaved && (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                Saved
              </span>
            )}
          </div>
        </form>}
      </div>
    );
  }

  if (activeTab === 'class-subjects') {
    const classAssignments = state.teacherAssignments.filter(
      (assignment) => assignment.sectionId === myProfile?.sectionId
    );

    return (
      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-[#E2E8F0] p-5 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {myClass?.name || 'My Class'} · {mySection?.name || 'Section'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Academic Session {state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.name}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead className="bg-[#F6F8FC] text-slate-500 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-3 font-semibold">Subject</th>
                <th className="px-4 py-3 font-semibold">Teacher</th>
                <th className="px-4 py-3 font-semibold">Schedule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {classAssignments.map((assignment) => (
                <tr key={assignment.id}>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                    {state.subjects.find((subject) => subject.id === assignment.subjectId)?.name}
                  </td>
                  <td className="px-4 py-3">
                    {state.users.find((user) => user.id === assignment.teacherId)?.fullName || '—'}
                  </td>
                  <td className="px-4 py-3">{assignmentTime(state, assignment)}</td>
                </tr>
              ))}
              {!classAssignments.length && (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                    No subjects have been assigned to your class yet.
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
  // 3. MY ATTENDANCE
  // ---------------------------------------------------------------------------
  if (activeTab === 'attendance') {
    const filteredAtt = state.attendanceRecords.filter(
      (r) => attStatusFilter === 'ALL' || r.status === attStatusFilter
    );

    return (
      <div className="space-y-5">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Personal Attendance Record &amp; Policy Calculation
            </h2>
            <p className="text-xs text-slate-500">
              School Policy: Approved Leave is currently configured to{' '}
              <strong>
                {state.schoolSettings.approvedLeaveCountsAsPresent
                  ? 'count positively toward attendance percentage'
                  : 'be excluded from present total'}
              </strong>
              .
            </p>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={attStatusFilter}
              onChange={(e) => setAttStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl"
            >
              <option value="ALL">All Statuses</option>
              <option value="Present">Present</option>
              <option value="Absent">Absent</option>
              <option value="Late">Late</option>
              <option value="Approved Leave">Approved Leave</option>
            </select>
            <div className="text-right font-mono">
              <div className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {attStats.percentage}%
              </div>
              <div className="text-xs text-slate-500">
                {attStats.present}P · {attStats.absent}A · {attStats.late}L · {attStats.approvedLeave}LV
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6F8FC] dark:bg-slate-800/60 border-b border-[#E2E8F0] dark:border-slate-800 text-slate-500">
                <th className="py-3 px-4 font-semibold">Date</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Verification State</th>
                <th className="py-3 px-4 font-semibold">Faculty / Registrar Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredAtt.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{r.date}</td>
                  <td className="py-2.5 px-4">
                    <StatusIndicator status={r.status} />
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500">{r.sessionState}</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                    {r.remarks || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. MY RESULTS & REPORT CARD
  // ---------------------------------------------------------------------------
  if (activeTab === 'results') {
    return (
      <div className="space-y-5">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Published Examination Results &amp; Faculty Evaluations
            </h2>
            <p className="text-xs text-slate-500">
              Only administrative-approved assessments are displayed here. Draft or unapproved scores remain hidden until official release.
            </p>
          </div>
          <button
            onClick={() => setShowReportCard(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1e5b48] hover:bg-[#174a3b] rounded-xl cursor-pointer shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Download / Print Report Card
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6F8FC] dark:bg-slate-800/60 border-b border-[#E2E8F0] dark:border-slate-800 text-slate-500">
                <th className="py-3 px-4 font-semibold">Subject</th>
                <th className="py-3 px-4 font-semibold">Assessment Title</th>
                <th className="py-3 px-4 font-semibold text-right">Max Marks</th>
                <th className="py-3 px-4 font-semibold text-right">Obtained</th>
                <th className="py-3 px-4 font-semibold text-right">Percentage</th>
                <th className="py-3 px-4 font-semibold">Grade</th>
                <th className="py-3 px-4 font-semibold">Teacher Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.studentMarks.map((m) => {
                const ass = state.assessments.find((a) => a.id === m.assessmentId);
                const sub = state.subjects.find((s) => s.id === ass?.subjectId);
                const calc = calculateGrade(m.obtainedMarks, ass?.maxMarks || 0);
                return (
                  <tr key={m.id}>
                    <td className="py-3 px-4 font-medium">
                      {sub?.name} <span className="font-mono text-slate-400">({sub?.code})</span>
                    </td>
                    <td className="py-3 px-4 text-slate-900 dark:text-white font-medium">
                      {ass?.title}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{ass?.maxMarks}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                      {m.obtainedMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {calc.percentage}%
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#1e5b48]">
                      {m.grade}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                      {m.teacherRemarks || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {state.studentEvaluations.length > 0 && (
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Faculty Progress Evaluations
            </h3>
            {state.studentEvaluations.map((ev) => (
              <div
                key={ev.id}
                className="p-4 rounded-xl bg-[#F6F8FC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 text-xs space-y-1.5"
              >
                <div className="font-semibold text-slate-900 dark:text-white">{ev.category}</div>
                <p className="text-slate-700 dark:text-slate-300">{ev.note}</p>
                {ev.strengths && (
                  <div className="text-emerald-700 dark:text-emerald-400">
                    <strong>Strengths:</strong> {ev.strengths}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {showReportCard && currentUser && myProfile && (
          <PrintableReportCardModal
            studentUser={currentUser}
            studentProfile={myProfile}
            classObj={myClass}
            sectionObj={mySection}
            assessments={state.assessments}
            marks={state.studentMarks}
            subjects={state.subjects}
            schoolSettings={state.schoolSettings}
            academicYearName={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.name}
            academicYearStartDate={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.startDate}
            academicYearEndDate={state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.endDate}
            evaluations={state.studentEvaluations}
            onClose={() => setShowReportCard(false)}
          />
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 5. MY ASSIGNMENTS & UPCOMING EXAMS
  // ---------------------------------------------------------------------------
  if (activeTab === 'assignments') {
    if (!state.assessments.length) {
      return <p role="status" className="ui-panel p-5 text-sm">No assignments or exams have been shared with you yet.</p>;
    }
    return (
      <div className="space-y-4">
        {state.assessments.map((ass) => {
          const sub = state.subjects.find((s) => s.id === ass.subjectId);
          return (
            <div
              key={ass.id}
              className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-slate-500">
                  {ass.type} · {sub?.name} ({sub?.code})
                </span>
                <span className="font-mono font-semibold">
                  Due: {ass.dueDate} · Max {ass.maxMarks} pts
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{ass.title}</h3>
              <p className="text-slate-600 dark:text-slate-300">{ass.instructions}</p>
            </div>
          );
        })}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 6. FEE CHALLANS, PAYMENTS & FINES
  // ---------------------------------------------------------------------------
  if (activeTab === 'challans' || activeTab === 'payments' || activeTab === 'fines') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Current Remaining Challan Balance</div>
            <div className="text-xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {formatPKR(totalOutstanding)}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Total Recorded Payments</div>
            <div className="text-xl font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
              {formatPKR(state.payments.reduce((s, p) => s + p.amount, 0))}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Active Unpaid Fines</div>
            <div className="text-xl font-mono font-bold text-red-700 dark:text-red-400 mt-1 tabular-nums">
              {formatPKR(unpaidFinesTotal)}
            </div>
          </div>
        </div>

        {/* Issued Fee Challans */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Issued Personal Fee Challans
              </h2>
              <p className="text-xs text-slate-500">
                Download or print official bank challans. Online card gateway is not configured; remit via designated bank branch or Bursar Office.
              </p>
            </div>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-3 px-4 font-semibold">Challan No.</th>
                <th className="py-3 px-4 font-semibold">Billing Period & Due Date</th>
                <th className="py-3 px-4 font-semibold text-right">Net Payable</th>
                <th className="py-3 px-4 font-semibold text-right">Paid</th>
                <th className="py-3 px-4 font-semibold text-right">Remaining Balance</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Voucher</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.feeChallans.map((c) => {
                const sum = calculateChallanSummary(c, state.payments, state.fines);
                return (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-mono font-semibold">{c.challanNo}</td>
                    <td className="py-3 px-4">
                      {c.feePeriod} · <span className="font-mono text-slate-500">Due {c.dueDate}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">{formatPKR(sum.netPayable)}</td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {formatPKR(sum.amountPaid)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">
                      {formatPKR(sum.remainingBalance)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={sum.computedStatus} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setPrintChallan(c)}
                        className="inline-flex items-center gap-1 font-semibold text-[#1e5b48] hover:underline cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print Challan
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Recorded Payments */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold text-xs">
            Payment submissions &amp; receipts history
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 px-4 font-semibold">Receipt No.</th>
                <th className="py-2.5 px-4 font-semibold">Payment Date</th>
                <th className="py-2.5 px-4 font-semibold">Method & Reference</th>
                <th className="py-2.5 px-4 font-semibold text-right">Payment Amount</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-4 font-mono font-semibold">{p.receiptNo}</td>
                  <td className="py-2.5 px-4 font-mono">{p.paymentDate}</td>
                  <td className="py-2.5 px-4">
                    {p.method} · <span className="font-mono text-slate-500">{p.referenceNo}</span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold">
                    {formatPKR(p.amount)}
                  </td>
                  <td className="py-2.5 px-4">{p.verificationStatus || 'Confirmed'}</td>
                </tr>
              ))}
              {!state.payments.length && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No payment submissions or receipts are available yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Fines */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-bold text-xs">
            Fines & Adjustments
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 px-4 font-semibold">Category</th>
                <th className="py-2.5 px-4 font-semibold">Reason</th>
                <th className="py-2.5 px-4 font-semibold">Due Date</th>
                <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.fines.map((f) => (
                <tr key={f.id}>
                  <td className="py-2.5 px-4 font-medium">{f.category}</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{f.reason}</td>
                  <td className="py-2.5 px-4 font-mono">{f.dueDate}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold">{formatPKR(f.amount)}</td>
                  <td className="py-2.5 px-4">
                    <StatusIndicator status={f.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {printChallan && currentUser && myProfile && (
          <PrintableChallanModal
            challan={printChallan}
            studentUser={currentUser}
            studentProfile={myProfile}
            classObj={myClass}
            sectionObj={mySection}
            payments={state.payments}
            fines={state.fines}
            schoolSettings={state.schoolSettings}
            onClose={() => setPrintChallan(null)}
          />
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 7. ANNOUNCEMENTS FEED
  // ---------------------------------------------------------------------------
  if (activeTab === 'announcements') {
    if (!state.announcements.length) {
      return <p role="status" className="ui-panel p-5 text-sm">There are no announcements for you yet.</p>;
    }
    return (
      <div className="space-y-4">
        {state.announcements.map((ann) => {
          const isRead = currentUser ? ann.readByUserIds.includes(currentUser.id) : false;
          return (
            <div
              key={ann.id}
              className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-slate-500">
                  {ann.authorRole === 'Admin' ? 'School-Wide Notice' : 'Class Faculty Notice'} ·{' '}
                  {ann.authorName} · <span className="font-mono">{ann.publishDate}</span>
                </span>
                {!isRead ? (
                  <button
                    onClick={() =>
                      mutate('MARK_ANNOUNCEMENT_READ', { announcementId: ann.id }, 'Marked as Read')
                    }
                    className="font-semibold text-[#1e5b48] hover:underline cursor-pointer"
                  >
                    Mark as Read
                  </button>
                ) : (
                  <span className="text-emerald-700 dark:text-emerald-400">Read</span>
                )}
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{ann.title}</h3>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{ann.message}</p>
            </div>
          );
        })}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 8. PRIVATE FEEDBACK
  // ---------------------------------------------------------------------------
  if (activeTab === 'feedback') {
    const handleFeedbackSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const res = await mutate(
        'SUBMIT_FEEDBACK',
        {
          category: fbCategory,
          subject: fbSubject,
          message: fbMessage,
          confidentiality: fbConfidentiality,
        },
        'Private Feedback Submitted'
      );
      if (res.ok) {
        setFbSubject('');
        setFbMessage('');
        setFbSaved(true);
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleFeedbackSubmit}
          className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-[#E2E8F0] dark:border-slate-800 space-y-4 text-xs h-fit"
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Send Private Feedback
            </h2>
            <p className="text-slate-500 mt-1">
              Your message is private and only shared with the school administration or your class advisor.
            </p>
          </div>
          {fbSaved && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Your feedback has been sent.</span>
            </div>
          )}
          <div>
            <label className="block font-medium mb-1">Category</label>
            <select
              value={fbCategory}
              onChange={(e) => setFbCategory(e.target.value as any)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
            >
              <option value="Academic Support">Academic Support</option>
              <option value="Facilities & Lab">Facilities & Lab</option>
              <option value="Fee & Scholarship Query">Fee & Scholarship Query</option>
              <option value="Wellbeing & Counseling">Wellbeing & Counseling</option>
              <option value="General Suggestion">General Suggestion</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Who Can View This</label>
            <select
              value={fbConfidentiality}
              onChange={(e) => setFbConfidentiality(e.target.value as any)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
            >
              <option value="Admin Only">Principal & Administration Only</option>
              <option value="Admin & Class Teacher">Administration & My Class Teacher</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Subject</label>
            <input
              type="text"
              value={fbSubject}
              onChange={(e) => setFbSubject(e.target.value)}
              placeholder="Brief summary..."
              className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              required
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Message</label>
            <textarea
              rows={4}
              value={fbMessage}
              onChange={(e) => setFbMessage(e.target.value)}
              placeholder="Write your question or feedback..."
              className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 bg-[#1e5b48] hover:bg-[#174a3b] text-white font-semibold rounded-xl cursor-pointer"
          >
            Send Feedback
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            My Submitted Feedback History ({state.feedbackSubmissions.length})
          </h3>
          {state.feedbackSubmissions.map((fb) => (
            <div
              key={fb.id}
              className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-white">{fb.subject}</span>
                <StatusIndicator status={fb.status} />
              </div>
              <div className="text-slate-500">
                {fb.category} · Visibility: {fb.confidentiality} · Submitted{' '}
                <span className="font-mono">{fb.createdAt.slice(0, 10)}</span>
              </div>
              <p className="text-slate-700 dark:text-slate-300">{fb.message}</p>
              {fb.adminResponse && (
                <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300">
                  <strong>Official Response ({fb.respondedBy}):</strong> {fb.adminResponse}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 9. NOTIFICATIONS & ACCOUNT SETTINGS
  // ---------------------------------------------------------------------------
  if (activeTab === 'notifications') {
    if (!state.notifications.length) {
      return <p role="status" className="ui-panel p-5 text-sm">You have no notifications yet.</p>;
    }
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
        Student Account & Password Security
      </h2>
      {pwdMsg && <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800">{pwdMsg}</div>}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await changePassword(currentPwd, newPwd);
          setPwdMsg(res.ok ? 'Password changed.' : res.error || 'Failed');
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
          <label className="block font-medium mb-1">New Password (min 8 chars)</label>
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
