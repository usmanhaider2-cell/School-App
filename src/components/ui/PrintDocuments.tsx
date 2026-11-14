import React from 'react';
import { Printer, X, CheckCircle2, AlertTriangle, Clock, ShieldCheck } from 'lucide-react';
import { SchoolLogo } from './SchoolLogo.tsx';
import {
  FeeChallan,
  PaymentRecord,
  FineRecord,
  SchoolSettings,
  User,
  StudentProfile,
  SchoolClass,
  ClassSection,
  Assessment,
  StudentMark,
  StudentEvaluation,
  Subject,
  calculateChallanSummary,
  calculateGrade,
} from '../../types/erp.ts';
import { formatPKR } from '../../utils/localization.ts';

interface ChallanModalProps {
  challan: FeeChallan;
  studentUser?: User;
  studentProfile?: StudentProfile;
  classObj?: SchoolClass;
  sectionObj?: ClassSection;
  payments: PaymentRecord[];
  fines: FineRecord[];
  schoolSettings: SchoolSettings;
  onClose: () => void;
}

export const PrintableChallanModal: React.FC<ChallanModalProps> = ({
  challan,
  studentUser,
  studentProfile,
  classObj,
  sectionObj,
  payments,
  fines,
  schoolSettings,
  onClose,
}) => {
  const summary = calculateChallanSummary(challan, payments, fines);
  const linkedFines = fines.filter((f) => f.challanId === challan.id && f.status !== 'Waived');
  const challanPayments = payments.filter((p) => p.challanId === challan.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full p-6 md:p-8 shadow-xl my-8">
        {/* Action Header (hidden when printing) */}
        <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-200 dark:border-slate-800 no-print">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Official Fee Challan Voucher
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Document Reference · <span className="font-mono">{challan.challanNo}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#172554] hover:bg-[#1e316d] dark:bg-[#315EFB] dark:hover:bg-[#254EDB] rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors cursor-pointer"
              aria-label="Close Challan Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Voucher Content */}
        <div className="space-y-6 text-slate-900 dark:text-slate-100">
          {/* School Branding Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-start gap-3.5">
              <SchoolLogo size="md" className="rounded-md bg-white p-0.5" />
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  {schoolSettings.name}
                </h2>
                {schoolSettings.address && <p className="text-xs text-slate-500 dark:text-slate-400">{schoolSettings.address}</p>}
                {(schoolSettings.email || schoolSettings.phone) && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    {[schoolSettings.email, schoolSettings.phone].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Challan Number</div>
              <div className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                {challan.challanNo}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Status:{' '}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {summary.computedStatus}
                </span>
              </div>
            </div>
          </div>

          {/* Student & Billing Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 px-4 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200/80 dark:border-slate-800 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Student Name</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {studentUser?.fullName || 'Student'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Admission No.</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                {studentProfile?.admissionNo || 'N/A'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Class & Section</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {classObj?.name || 'Class'} · {sectionObj?.name || 'Section'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Billing Period & Due Date</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                {challan.feePeriod} · Due {challan.dueDate}
              </div>
            </div>
          </div>

          {/* Itemized Fee Table */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4 font-semibold">Fee Description</th>
                  <th className="py-2.5 px-4 font-semibold">Category</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount (PKR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {challan.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100">{item.label}</td>
                    <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">{item.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatPKR(Number(item.amount))}
                    </td>
                  </tr>
                ))}
                {linkedFines.map((fine) => (
                  <tr key={fine.id} className="bg-amber-50/40 dark:bg-amber-950/20">
                    <td className="py-2.5 px-4 text-amber-900 dark:text-amber-300">
                      Fine: {fine.reason}
                    </td>
                    <td className="py-2.5 px-4 text-amber-700 dark:text-amber-400">{fine.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-900 dark:text-amber-300">
                      +{formatPKR(Number(fine.amount))}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 text-xs">
                <tr>
                  <td colSpan={2} className="py-2 px-4 text-right text-slate-600 dark:text-slate-400">
                    Gross Charges & Linked Fines
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums font-medium">
                    {formatPKR(summary.subtotalCharges + summary.linkedFinesTotal)}
                  </td>
                </tr>
                {summary.discountAmount > 0 && (
                  <tr>
                    <td colSpan={2} className="py-2 px-4 text-right text-emerald-700 dark:text-emerald-400">
                      Concession / Scholarship ({challan.discountReason || 'Authorized Discount'})
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      -{formatPKR(summary.discountAmount)}
                    </td>
                  </tr>
                )}
                <tr className="border-t border-slate-200 dark:border-slate-700 font-semibold">
                  <td colSpan={2} className="py-2.5 px-4 text-right text-slate-900 dark:text-white">
                    Total Net Amount Due
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPKR(summary.netPayable)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} className="py-2 px-4 text-right text-slate-600 dark:text-slate-400">
                    Amount Paid to Date ({challanPayments.length} transaction{challanPayments.length === 1 ? '' : 's'})
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatPKR(summary.amountPaid)}
                  </td>
                </tr>
                <tr className="border-t border-slate-200 dark:border-slate-700 text-sm font-bold">
                  <td colSpan={2} className="py-3 px-4 text-right text-slate-900 dark:text-white">
                    Remaining Balance Payable
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPKR(summary.remainingBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Bank & Payment Instructions */}
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 text-xs space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-white">
              Payment instructions
            </div>
            {(schoolSettings.bankName || schoolSettings.bankAccountTitle || schoolSettings.bankAccountNo) ? (
              <p className="text-slate-600 dark:text-slate-300">
                {schoolSettings.bankName && <><span className="font-medium">Bank:</span> {schoolSettings.bankName} · </>}
                {schoolSettings.bankAccountTitle && <><span className="font-medium">Account Title:</span> {schoolSettings.bankAccountTitle} · </>}
                {schoolSettings.bankAccountNo && <><span className="font-medium">Account / IBAN:</span> <span className="font-mono">{schoolSettings.bankAccountNo}</span></>}
              </p>
            ) : null}
            <p className="text-slate-500 dark:text-slate-400">
              {challan.paymentInstructions || 'Please contact the school office for verified payment instructions.'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              Note: Confirm payment methods and remittance details with the school before making a payment.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ReportCardModalProps {
  studentUser: User;
  studentProfile: StudentProfile;
  classObj?: SchoolClass;
  sectionObj?: ClassSection;
  assessments: Assessment[];
  marks: StudentMark[];
  subjects: Subject[];
  schoolSettings: SchoolSettings;
  academicYearName?: string;
  academicYearStartDate?: string;
  academicYearEndDate?: string;
  evaluations?: StudentEvaluation[];
  reportPeriodName?: string;
  onClose: () => void;
}

export const PrintableReportCardModal: React.FC<ReportCardModalProps> = ({
  studentUser,
  studentProfile,
  classObj,
  sectionObj,
  assessments,
  marks,
  subjects,
  schoolSettings,
  academicYearName,
  academicYearStartDate,
  academicYearEndDate,
  evaluations = [],
  reportPeriodName = 'Full academic year',
  onClose,
}) => {
  // Official report cards cover the configured current year and published assessments only.
  const officialAssessments = assessments.filter(
    (a) =>
      a.academicYearId === schoolSettings.currentAcademicYearId &&
      a.classId === studentProfile.classId &&
      a.sectionId === studentProfile.sectionId &&
      (a.workflowStatus === 'Approved' || a.workflowStatus === 'Locked')
  );

  const rows = officialAssessments
    .map((ass) => {
      const mk = marks.find((m) => m.assessmentId === ass.id && m.studentId === studentUser.id);
      if (!mk) return null;
      const subj = subjects.find((s) => s.id === ass.subjectId);
      const calc = calculateGrade(mk.obtainedMarks, ass.maxMarks);
      return {
        assessment: ass,
        mark: mk,
        subjectName: subj?.name || 'Subject',
        subjectCode: subj?.code || 'SUB',
        ...calc,
      };
    })
    .filter(Boolean) as Array<{
    assessment: Assessment;
    mark: StudentMark;
    subjectName: string;
    subjectCode: string;
    percentage: number;
    grade: string;
    passed: boolean;
  }>;

  const totalMax = rows.reduce((s, r) => s + r.assessment.maxMarks, 0);
  const totalObtained = rows.reduce((s, r) => s + r.mark.obtainedMarks, 0);
  const overallCalc = calculateGrade(totalObtained, totalMax);
  const visibleEvaluations = evaluations.filter((evaluation) => {
    const evaluationDate = evaluation.createdAt.slice(0, 10);
    return (
      evaluation.studentId === studentUser.id &&
      evaluation.isVisibleToStudent &&
      (!academicYearStartDate || evaluationDate >= academicYearStartDate) &&
      (!academicYearEndDate || evaluationDate <= academicYearEndDate)
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-4xl w-full p-6 md:p-8 shadow-xl my-8">
        <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-200 dark:border-slate-800 no-print">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Official Academic Transcript & Report Card
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {studentUser.fullName} · <span className="font-mono">{studentProfile.admissionNo}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#172554] hover:bg-[#1e316d] dark:bg-[#315EFB] dark:hover:bg-[#254EDB] rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Official Report Card
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors cursor-pointer"
              aria-label="Close Report Card Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-6 text-slate-900 dark:text-slate-100">
          {/* Institutional Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <SchoolLogo size="md" className="rounded-md bg-white p-0.5" />
              <div>
                <h2 className="text-xl font-bold tracking-tight">{schoolSettings.name}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {schoolSettings.motto} · Official Academic Transcript ({academicYearName || 'Current academic year'})
                </p>
              </div>
            </div>
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 sm:text-right">
              <div>Issued: {new Date().toISOString().slice(0, 10)}</div>
              <div>Registrar Verification: VERIFIED</div>
            </div>
          </div>

          {/* Student Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Student Name</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{studentUser.fullName}</div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Admission / Roll No.</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                {studentProfile.admissionNo} / {studentProfile.rollNo}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Class & Section</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {classObj?.name || 'Class'} · {sectionObj?.name || 'Section'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Report Period</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{reportPeriodName}</div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Cumulative Aggregate</div>
              <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                {totalMax > 0 ? `${overallCalc.percentage}% (Grade ${overallCalc.grade})` : 'Pending'}
              </div>
              <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                Obtained marks ÷ maximum marks across published assessments
              </div>
            </div>
          </div>

          {/* Subject Performance Table */}
          {rows.length === 0 ? (
            <div className="p-8 text-center border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500">
              No approved examination results have been published for this student yet.
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-3 font-semibold">Subject</th>
                    <th className="py-2.5 px-3 font-semibold">Assessment</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Max</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Obtained</th>
                    <th className="py-2.5 px-3 font-semibold text-right">%</th>
                    <th className="py-2.5 px-3 font-semibold">Grade</th>
                    <th className="py-2.5 px-3 font-semibold">Faculty Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((r) => (
                    <tr key={r.mark.id}>
                      <td className="py-2.5 px-3 font-medium">
                        {r.subjectName} <span className="font-mono text-slate-400">({r.subjectCode})</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{r.assessment.title}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.assessment.maxMarks}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {r.mark.obtainedMarks}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.percentage}%</td>
                      <td className="py-2.5 px-3 font-mono font-bold">{r.grade}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                        {r.mark.remarksVisibleToStudent ? r.mark.teacherRemarks || '—' : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 font-semibold">
                  <tr>
                    <td colSpan={2} className="py-3 px-3 text-right">
                      Total Aggregate Score
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{totalMax}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{totalObtained}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{overallCalc.percentage}%</td>
                    <td colSpan={2} className="py-3 px-3 font-mono">
                      Overall Grade: {overallCalc.grade} ({overallCalc.passed ? 'PASS' : 'NEEDS IMPROVEMENT'})
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {visibleEvaluations.length > 0 && (
            <section className="space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Teacher feedback</h3>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Feedback shared with the student for this report period.
                </p>
              </div>
              {visibleEvaluations.map((evaluation) => (
                <article key={evaluation.id} className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
                  <div className="flex flex-wrap justify-between gap-2">
                    <h4 className="font-semibold text-slate-900 dark:text-white">
                      {subjects.find((subject) => subject.id === evaluation.subjectId)?.name || 'Teacher feedback'}
                    </h4>
                    <span className="text-slate-500 dark:text-slate-400">{evaluation.category}</span>
                  </div>
                  {evaluation.note && <p className="mt-2 text-slate-700 dark:text-slate-300">{evaluation.note}</p>}
                  {evaluation.strengths && <p className="mt-2 text-emerald-700 dark:text-emerald-400"><strong>Strengths:</strong> {evaluation.strengths}</p>}
                  {evaluation.improvementAreas && <p className="mt-2 text-amber-800 dark:text-amber-300"><strong>Areas to improve:</strong> {evaluation.improvementAreas}</p>}
                </article>
              ))}
            </section>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-6 pt-8 text-xs text-slate-500 dark:text-slate-400">
            <div className="border-t border-slate-300 dark:border-slate-700 pt-2">
              <div className="font-semibold text-slate-900 dark:text-white">Class Advisor</div>
              <div>Faculty Signature & Date</div>
            </div>
            <div className="border-t border-slate-300 dark:border-slate-700 pt-2">
              <div className="font-semibold text-slate-900 dark:text-white">Controller of Examinations</div>
              <div>Academic Verification Seal</div>
            </div>
            <div className="border-t border-slate-300 dark:border-slate-700 pt-2">
              <div className="font-semibold text-slate-900 dark:text-white">Dr. Ayesha Hussain</div>
              <div>Principal, {schoolSettings.name}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Semantic status indicator that pairs an explicit icon + text label without using static pill enclosures.
 */
export const StatusIndicator: React.FC<{ status: string }> = ({ status }) => {
  const norm = status.toLowerCase();
  if (
    norm === 'active' ||
    norm === 'present' ||
    norm === 'paid' ||
    norm === 'approved' ||
    norm === 'published' ||
    norm === 'resolved' ||
    norm === 'finalized'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  if (
    norm === 'partially paid' ||
    norm === 'late' ||
    norm === 'submitted' ||
    norm === 'under review' ||
    norm === 'issued' ||
    norm === 'saved' ||
    norm === 'approved leave'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  if (norm === 'overdue' || norm === 'absent' || norm === 'unpaid' || norm === 'returned' || norm === 'inactive') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
      <span>{status}</span>
    </span>
  );
};
