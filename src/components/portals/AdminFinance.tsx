import { indexChallans, groupBy } from '../../utils/financeIndex.ts';
import { usePage } from '../ui/usePage.tsx';
import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, FileText, Plus, Search, Wallet } from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { PaymentRecord } from '../../types/erp.ts';
import { PrintableChallanModal, StatusIndicator } from '../ui/PrintDocuments.tsx';
import { formatPKR, getPakistanDate } from '../../utils/localization.ts';

type FinanceSection =
  | 'overview'
  | 'students'
  | 'payments'
  | 'collections'
  | 'challans'
  | 'structures'
  | 'fines';

const financeTabs: { id: FinanceSection; label: string }[] = [
  { id: 'overview', label: 'Fee overview' },
  { id: 'students', label: 'Student fee records' },
  { id: 'payments', label: 'Payments' },
  { id: 'collections', label: 'Teacher collections' },
  { id: 'challans', label: 'Fee challans' },
  { id: 'structures', label: 'Fee structures' },
  { id: 'fines', label: 'Fines' },
];

const panel =
  'rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900';
const field =
  'min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white';
const today = () => getPakistanDate();
const newRequestKey = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const formatMoney = (amount: number, _currency: string) => formatPKR(amount);

const feeFields = [
  ['tuitionFee', 'Tuition'], ['laboratoryFee', 'Lab'], ['libraryFee', 'Library'],
  ['technologyFee', 'Technology'], ['sportsFee', 'Sports'],
] as const;

function FeeStructureForm({ onCreated }: { onCreated: (classId: string) => void }) {
  const { state, mutate, isMutating } = useERP();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const classes = state.classes.filter(c => c.status === 'Active');
  const total = feeFields.reduce((sum, [key]) => sum + Math.round(Number(amounts[key] || 0) * 100), 0) / 100;
  const close = () => {
    setAmounts({});
    setError('');
    setOpen(false);
  };
  const primary = 'min-h-10 rounded-lg bg-[#1e5b48] px-4 text-xs font-semibold text-white disabled:opacity-50';
  if (!classes.length) return <p>Create an active class in Classes &amp; Subjects before setting fees.</p>;
  if (!open) return (
    <button type="button" className={primary} onClick={() => setOpen(true)}>Add fee structure</button>
  );

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isMutating) return;
    const data = new FormData(event.currentTarget);
    const classId = String(data.get('classId'));
    setError('');
    const result = await mutate('CREATE_FEE_STRUCTURE', {
      classId, name: data.get('name'), frequency: data.get('frequency'),
      ...Object.fromEntries(feeFields.map(([key]) => [key, amounts[key] || '0'])),
    }, 'Fee structure created');
    if (!result.ok) {
      setError(result.error || 'Could not save the fee structure.');
      return;
    }
    close();
    onCreated(classId);
  };

  return (
    <form className={`${panel} p-4`} onSubmit={submit}>
      <fieldset disabled={isMutating} className="min-w-0 space-y-4">
        <legend className="font-semibold">New fee structure</legend>
        <div className="grid gap-3 text-xs sm:grid-cols-3">
          <label className="grid gap-1">Structure name
            <input name="name" required maxLength={100} className={field} />
          </label>
          <label className="grid gap-1">Class
            <select name="classId" required className={field} defaultValue="">
              <option value="" disabled>Select class</option>
              {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1">Frequency
            <select className={field} name="frequency">
              <option>Monthly</option><option>Term</option><option>Annual</option>
            </select>
          </label>
        </div>
        <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
          {feeFields.map(([key, label]) => (
            <label key={key} className="grid min-w-0 gap-1">{label} (PKR)
              <input type="number" className={`${field} w-full`} min="0" step="0.01" placeholder="0"
                value={amounts[key] || ''}
                onChange={event => setAmounts({ ...amounts, [key]: event.target.value })} />
            </label>
          ))}
        </div>
        <p className="text-xs">Leave unused amounts blank. Save a positive total before generating challans.</p>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <output className="mr-auto text-sm font-semibold">Total {formatPKR(total)}</output>
          <button type="button" className={field} onClick={close}>Cancel</button>
          <button type="submit" className={primary} disabled={total <= 0}>Save fee structure</button>
        </div>
      </fieldset>
    </form>
  );
}

export const AdminFinance: React.FC = () => {
  const { state, currentUser, mutate, exportCSV, isMutating } = useERP();
  const cashHandovers = state.cashHandovers || [];
  const [section, setSection] = useState<FinanceSection>('overview');
  const [challanQuery, setChallanQuery] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [studentClass, setStudentClass] = useState('all');
  const [studentSection, setStudentSection] = useState('all');
  const [studentPeriod, setStudentPeriod] = useState('all');
  const [studentStatus, setStudentStatus] = useState('all');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [paymentQuery, setPaymentQuery] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [teacherFilter, setTeacherFilter] = useState('all');
  const [handoverFilter, setHandoverFilter] = useState('all');
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentStudentId, setPaymentStudentId] = useState('');
  const [paymentChallanId, setPaymentChallanId] = useState('');
  const [paymentMethodValue, setPaymentMethodValue] = useState<PaymentRecord['method']>('Cash Counter');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(today());
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentRequestKey, setPaymentRequestKey] = useState(() => newRequestKey('payment'));
  const [challanDialogOpen, setChallanDialogOpen] = useState(false);
  const [challanTargetMode, setChallanTargetMode] = useState<'student' | 'class'>('student');
  const [challanStudentId, setChallanStudentId] = useState('');
  const [challanStudentQuery, setChallanStudentQuery] = useState('');
  const [challanClassId, setChallanClassId] = useState(state.classes[0]?.id || '');
  const [chosenStructure, setChallanFsId] = useState('');
  const targetClass = challanTargetMode === 'class' ? challanClassId
    : state.studentProfiles.find(profile => profile.userId === challanStudentId)?.classId;
  const applicableFees = state.feeStructures.filter(f => f.status === 'Active' && f.classId === targetClass);
  const challanFsId = applicableFees.some(f => f.id === chosenStructure)
    ? chosenStructure
    : applicableFees.length === 1 ? applicableFees[0].id : '';
  const [challanPeriod, setChallanPeriod] = useState('');
  const [challanDueDate, setChallanDueDate] = useState(today());
  const [challanDiscount, setChallanDiscount] = useState(0);
  const [challanDiscountReason, setChallanDiscountReason] = useState('');
  const [printChallanId, setPrintChallanId] = useState<string | null>(null);
  const [fineStudentId, setFineStudentId] = useState('');
  const [fineReason, setFineReason] = useState('');
  const [fineAmount, setFineAmount] = useState(0);
  const [fineDueDate, setFineDueDate] = useState(today());
  const [handoverAmounts, setHandoverAmounts] = useState<Record<string, string>>({});
  const [handoverNotes, setHandoverNotes] = useState<Record<string, string>>({});

  const currency = state.schoolSettings.currency || 'PKR';
  const asOf = today();
  const summaries = useMemo(() => indexChallans(state, asOf), [state, asOf]);
  const byStudent = useMemo(() => groupBy(state.feeChallans, c => c.studentId), [state.feeChallans]);
  const usersById = useMemo(() => new Map(state.users.map(u => [u.id, u])), [state.users]);
  const challanSummary = (challan: (typeof state.feeChallans)[number]) =>
    summaries.get(challan.id)!;
  const students = useMemo(
    () =>
      state.studentProfiles
        .map((profile) => ({
          profile,
          user: usersById.get(profile.userId),
          schoolClass: state.classes.find((item) => item.id === profile.classId),
          schoolSection: state.sections.find((item) => item.id === profile.sectionId),
        }))
        .filter((item) => item.user),
    [state.studentProfiles, usersById, state.classes, state.sections]
  );
  const periods = Array.from(new Set(state.feeChallans.map((challan) => challan.feePeriod))).sort();
  const challanSummaries = state.feeChallans.map((challan) => ({
    challan,
    summary: challanSummary(challan),
  }));
  const confirmedPayments = state.payments.filter(
    (payment) =>
      payment.verificationStatus !== 'Awaiting Verification' &&
      payment.verificationStatus !== 'Rejected'
  );
  const totalDue = challanSummaries.reduce((sum, entry) => sum + entry.summary.netPayable, 0);
  const totalOutstanding = challanSummaries.reduce(
    (sum, entry) => sum + entry.summary.remainingBalance,
    0
  );
  const totalOverdue = challanSummaries
    .filter((entry) => entry.summary.computedStatus === 'Overdue')
    .reduce((sum, entry) => sum + entry.summary.remainingBalance, 0);
  const totalCollected = confirmedPayments.reduce((sum, payment) => sum + payment.amount, 0);
  const awaitingVerification = state.payments.filter(
    (payment) => payment.verificationStatus === 'Awaiting Verification'
  );
  const unsettledHandovers = cashHandovers.filter(
    (handover) => handover.status !== 'Confirmed'
  );
  const printChallan = state.feeChallans.find((challan) => challan.id === printChallanId);
  const printStudent = printChallan
    ? students.find((student) => student.profile.userId === printChallan.studentId)
    : undefined;

  const matchingStudents = students.filter(({ profile, user }) => {
    const query = studentQuery.trim().toLocaleLowerCase();
    const studentChallans = (byStudent.get(profile.userId) ?? []).filter(
      (challan) =>
        challan.studentId === profile.userId &&
        (studentPeriod === 'all' || challan.feePeriod === studentPeriod)
    );
    const balance = studentChallans.reduce(
      (sum, challan) => sum + challanSummary(challan).remainingBalance,
      0
    );
    const paid = studentChallans.reduce(
      (sum, challan) => sum + challanSummary(challan).amountPaid,
      0
    );
    const overdue = studentChallans.some(
      (challan) => challanSummary(challan).computedStatus === 'Overdue'
    );
    const status = overdue && balance > 0 ? 'Overdue' : balance > 0 && paid > 0 ? 'Partially Paid' : balance > 0 ? 'Unpaid' : paid > 0 ? 'Paid' : 'No fees';
    return (
      (!query ||
        [user?.fullName, user?.id, profile.admissionNo, profile.rollNo]
          .filter(Boolean)
          .some((value) => value!.toLocaleLowerCase().includes(query))) &&
      (studentClass === 'all' || profile.classId === studentClass) &&
      (studentSection === 'all' || profile.sectionId === studentSection) &&
      (studentStatus === 'all' || status === studentStatus)
    );
  });
  const selectedStudent = students.find((student) => student.profile.userId === selectedStudentId);
  const selectedStudentChallans = state.feeChallans.filter(
    (challan) =>
      challan.studentId === selectedStudentId &&
      (studentPeriod === 'all' || challan.feePeriod === studentPeriod)
  );
  const selectedStudentPayments = state.payments.filter(
    (payment) =>
      payment.studentId === selectedStudentId &&
      selectedStudentChallans.some((challan) => challan.id === payment.challanId)
  );
  const searchedPaymentStudents = students.filter(({ profile, user }) => {
    const query = paymentSearch.trim().toLocaleLowerCase();
    return (
      query.length > 0 &&
      [user?.fullName, user?.id, profile.admissionNo]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query))
    );
  });
  const selectedPaymentChallan = state.feeChallans.find(
    (challan) => challan.id === paymentChallanId
  );
  const selectedPaymentSummary = selectedPaymentChallan
    ? challanSummary(selectedPaymentChallan)
    : null;
  const openPaymentChallans = paymentStudentId
    ? state.feeChallans.filter(
        (challan) =>
          challan.studentId === paymentStudentId &&
          challanSummary(challan).remainingBalance > 0
      )
    : [];

  const studentLookup = useMemo(() => new Map(students.map(x => [x.profile.userId, x])), [students]);
  const searchedChallans = challanSummaries.filter(({ challan }) => {
    const student = studentLookup.get(challan.studentId);
    const query = challanQuery.trim().toLocaleLowerCase();
    return (
      !query ||
      [challan.challanNo, challan.feePeriod, student?.user?.fullName, student?.profile.admissionNo]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query))
    );
  });
  const filteredPayments = state.payments.filter((payment) => {
    const student = studentLookup.get(payment.studentId);
    const status =
      payment.verificationStatus === 'Awaiting Verification'
        ? 'Awaiting Verification'
        : payment.verificationStatus === 'Rejected'
          ? 'Rejected'
          : 'Confirmed';
    const query = paymentQuery.trim().toLocaleLowerCase();
    return (
      (!query ||
        [payment.receiptNo, payment.referenceNo, student?.user?.fullName, student?.profile.admissionNo]
          .filter(Boolean)
          .some((value) => value!.toLocaleLowerCase().includes(query))) &&
      (paymentStatus === 'all' || status === paymentStatus) &&
      (paymentMethod === 'all' || payment.method === paymentMethod)
    );
  });
  const teacherCollections = state.payments.filter(
    (payment) => payment.collectionSource === 'Teacher'
  );
  const filteredHandovers = cashHandovers.filter(
    (handover) =>
      (teacherFilter === 'all' || handover.teacherId === teacherFilter) &&
      (handoverFilter === 'all' || handover.status === handoverFilter)
  );

  const switchToStudentsWithBalance = (status: string) => {
    setStudentStatus(status);
    setStudentPeriod('all');
    setSelectedStudentId(null);
    setSection('students');
  };

  const resetPaymentDialog = () => {
    setPaymentDialogOpen(false);
    setPaymentSearch('');
    setPaymentStudentId('');
    setPaymentChallanId('');
    setPaymentAmount('');
    setPaymentReference('');
    setPaymentNotes('');
    setPaymentMethodValue('Cash Counter');
    setPaymentDate(today());
    setPaymentRequestKey(newRequestKey('payment'));
  };

  const filteredStudents = (query: string) =>
    students.filter(({ profile, user }) => {
      const normalized = query.trim().toLocaleLowerCase();
      return (
        normalized.length > 0 &&
        [user?.fullName, user?.id, profile.admissionNo]
          .filter(Boolean)
          .some((value) => value!.toLocaleLowerCase().includes(normalized))
      );
    });

  const challanPage = usePage(searchedChallans, 'Fee challans', [challanQuery]);
  const finesPage = usePage(state.fines, 'Fines', []);
  const selectedStudentChallansPage = usePage(selectedStudentChallans, 'Student challans', [selectedStudentId, studentPeriod]);
  const selectedStudentPaymentsPage = usePage(selectedStudentPayments, 'Student payments', [selectedStudentId, studentPeriod]);
  const matchingStudentsPage = usePage(matchingStudents, 'Fee records', [studentQuery, studentClass, studentSection, studentPeriod, studentStatus]);
  const filteredPaymentsPage = usePage(filteredPayments, 'Payments', [paymentQuery, paymentMethod, paymentStatus]);
  const filteredHandoversPage = usePage(filteredHandovers, 'Handovers', [teacherFilter, handoverFilter]);

  return (
    <div className="space-y-5">
      <header className={`${panel} flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5`}>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Finance · {state.schoolSettings.name}</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">Fees &amp; Payments</h2>
          <p className="mt-1 max-w-2xl text-xs text-slate-500 dark:text-slate-400">Review balances, record collections, and reconcile payments from one place.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setChallanDialogOpen(true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"><Plus className="h-4 w-4" />Generate challan</button>
          <button type="button" onClick={() => setPaymentDialogOpen(true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1e5b48] px-4 text-xs font-semibold text-white hover:bg-[#174a3b]"><Wallet className="h-4 w-4" />Collect fee</button>
        </div>
      </header>

      <div role="tablist" aria-label="Finance sections" className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {financeTabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={section === tab.id} onClick={() => { setSection(tab.id); if (tab.id !== 'students') setSelectedStudentId(null); }} className={`min-h-10 shrink-0 rounded-lg px-3 text-xs font-semibold ${section === tab.id ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>
            {tab.label}{tab.id === 'collections' && unsettledHandovers.length > 0 ? ` · ${unsettledHandovers.length}` : ''}
          </button>
        ))}
      </div>

      {section === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            {[
              { label: 'Total fees due', value: totalDue, hint: 'Issued challans after discounts and fines', action: () => { setStudentStatus('all'); setSection('challans'); } },
              { label: 'Fees collected', value: totalCollected, hint: 'Confirmed payment records only', action: () => { setPaymentStatus('Confirmed'); setSection('payments'); } },
              { label: 'Outstanding balance', value: totalOutstanding, hint: 'All open challan balances', action: () => switchToStudentsWithBalance('Unpaid') },
              { label: 'Overdue fees', value: totalOverdue, hint: 'Open balances past their due date', action: () => switchToStudentsWithBalance('Overdue') },
              { label: 'Pending actions', value: String(awaitingVerification.length + unsettledHandovers.length), hint: `${awaitingVerification.length} transfers · ${unsettledHandovers.length} handovers`, action: () => { if (awaitingVerification.length) { setPaymentStatus('Awaiting Verification'); setSection('payments'); } else setSection('collections'); } },
            ].map((item) => (
              <button key={item.label} type="button" onClick={item.action} className={`${panel} min-h-32 p-4 text-left transition-colors hover:border-blue-300 dark:hover:border-blue-700`}>
                <span className="text-xs font-medium text-slate-500">{item.label}</span>
                <span className="mt-2 block text-xl font-bold tabular-nums text-slate-900 dark:text-white">{typeof item.value === 'number' ? formatMoney(item.value, currency) : item.value}</span>
                <span className="mt-1 block text-[10px] leading-4 text-slate-500">{item.hint}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
            <section className={`${panel} overflow-hidden`}>
              <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800">
                <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Recent transactions</h3><p className="mt-1 text-[11px] text-slate-500">Latest payment activity across all collection sources.</p></div>
                <button type="button" onClick={() => setSection('payments')} className="text-xs font-semibold text-[#1e5b48] hover:underline dark:text-blue-400">View all</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-4 py-2.5">Receipt · student</th><th className="px-4 py-2.5">Date · method</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Amount</th></tr></thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {state.payments.slice(0, 6).map((payment) => (
                      <tr key={payment.id}><td className="px-4 py-3"><span className="font-mono">{payment.receiptNo}</span><span className="mt-0.5 block font-medium text-slate-800 dark:text-slate-200">{studentLookup.get(payment.studentId)?.user?.fullName || 'Student'}</span></td><td className="px-4 py-3">{payment.paymentDate}<span className="mt-0.5 block text-slate-500">{payment.method}</span></td><td className="px-4 py-3">{payment.verificationStatus || 'Confirmed'}</td><td className="px-4 py-3 text-right font-mono font-semibold">{formatMoney(payment.amount, currency)}</td></tr>
                    ))}
                    {!state.payments.length && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">No payment records are available yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
            <section className={`${panel} p-4`}>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Needs attention</h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                <button type="button" onClick={() => { setPaymentStatus('Awaiting Verification'); setSection('payments'); }} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                  <span><span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">Bank transfers to verify</span><span className="text-[10px] text-slate-500">Unconfirmed transfers do not reduce balances.</span></span><span className="font-mono font-bold">{awaitingVerification.length}</span>
                </button>
                <button type="button" onClick={() => setSection('collections')} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                  <span><span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">Teacher cash handovers</span><span className="text-[10px] text-slate-500">Submitted cash requiring office reconciliation.</span></span><span className="font-mono font-bold">{unsettledHandovers.length}</span>
                </button>
                <button type="button" onClick={() => switchToStudentsWithBalance('Overdue')} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                  <span><span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">Overdue challans</span><span className="text-[10px] text-slate-500">Students with a current overdue balance.</span></span><span className="font-mono font-bold">{challanSummaries.filter((entry) => entry.summary.computedStatus === 'Overdue').length}</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      )}

      {section === 'students' && (
        <section className={`${panel} overflow-hidden`}>
          <div className="border-b border-slate-200 p-4 dark:border-slate-800">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">{selectedStudent ? 'Student fee details' : 'Student fee records'}</h3><p className="mt-1 text-[11px] text-slate-500">Search by student name, student ID, or admission number; class filters are optional.</p></div>
              {selectedStudent && <button type="button" onClick={() => setSelectedStudentId(null)} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#1e5b48] hover:underline dark:text-blue-400"><ArrowLeft className="h-3.5 w-3.5" />Back to results</button>}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              <label className="relative xl:col-span-2"><span className="sr-only">Search students</span><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className={`${field} w-full pl-9`} value={studentQuery} onChange={(event) => { setStudentQuery(event.target.value); setSelectedStudentId(null); }} placeholder="Student name, ID, or admission no." /></label>
              <select aria-label="Filter fee records by class" className={field} value={studentClass} onChange={(event) => { setStudentClass(event.target.value); setStudentSection('all'); }}><option value="all">All classes</option>{state.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              <select aria-label="Filter fee records by section" className={field} value={studentSection} onChange={(event) => setStudentSection(event.target.value)}><option value="all">All sections</option>{state.sections.filter((item) => studentClass === 'all' || item.classId === studentClass).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              <select aria-label="Filter fee records by period" className={field} value={studentPeriod} onChange={(event) => setStudentPeriod(event.target.value)}><option value="all">All periods</option>{periods.map((period) => <option key={period}>{period}</option>)}</select>
              <select aria-label="Filter fee records by status" className={field} value={studentStatus} onChange={(event) => setStudentStatus(event.target.value)}><option value="all">All payment statuses</option><option>Unpaid</option><option>Partially Paid</option><option>Paid</option><option>Overdue</option></select>
            </div>
            <p className="mt-2 text-[10px] text-slate-500">Showing matching records from the fee data currently loaded by the application. Server-side paging is not available in the current API.</p>
          </div>
          {selectedStudent ? (
            <div className="space-y-4 p-4">
              <div className="flex flex-col gap-3 rounded-lg bg-slate-50 p-4 dark:bg-slate-800/60 sm:flex-row sm:items-center sm:justify-between">
                <div><h4 className="text-base font-bold text-slate-900 dark:text-white">{selectedStudent.user?.fullName}</h4><p className="mt-1 text-xs text-slate-500">{selectedStudent.profile.admissionNo} · {selectedStudent.schoolClass?.name} · {selectedStudent.schoolSection?.name}</p></div>
                <div className="grid grid-cols-3 gap-4 text-right text-xs">
                  <div><span className="block text-[10px] text-slate-500">Payable</span><b>{formatMoney(selectedStudentChallans.reduce((sum, item) => sum + challanSummary(item).netPayable, 0), currency)}</b></div>
                  <div><span className="block text-[10px] text-slate-500">Paid</span><b>{formatMoney(selectedStudentChallans.reduce((sum, item) => sum + challanSummary(item).amountPaid, 0), currency)}</b></div>
                  <div><span className="block text-[10px] text-slate-500">Balance</span><b>{formatMoney(selectedStudentChallans.reduce((sum, item) => sum + challanSummary(item).remainingBalance, 0), currency)}</b></div>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[700px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-3 py-2.5">Challan · period</th><th className="px-3 py-2.5">Due</th><th className="px-3 py-2.5 text-right">Paid · balance</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Actions</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{selectedStudentChallansPage.rows.map((challan) => { const summary = challanSummary(challan); return <tr key={challan.id}><td className="px-3 py-3"><b>{challan.challanNo}</b><span className="mt-0.5 block text-slate-500">{challan.feePeriod}</span></td><td className="px-3 py-3 font-mono">{challan.dueDate}</td><td className="px-3 py-3 text-right font-mono">{formatMoney(summary.amountPaid, currency)} · {formatMoney(summary.remainingBalance, currency)}</td><td className="px-3 py-3"><StatusIndicator status={summary.computedStatus} /></td><td className="px-3 py-3"><button type="button" onClick={() => setPrintChallanId(challan.id)} className="font-semibold text-[#1e5b48] hover:underline">View challan</button></td></tr>; })}{!selectedStudentChallans.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-500">No challans match the selected billing period.</td></tr>}</tbody></table>
              </div>
          {selectedStudentChallansPage.controls}
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-3 py-2.5">Receipt · date</th><th className="px-3 py-2.5">Challan</th><th className="px-3 py-2.5">Method · source</th><th className="px-3 py-2.5">Reference · collector</th><th className="px-3 py-2.5 text-right">Amount</th><th className="px-3 py-2.5">Status</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{selectedStudentPaymentsPage.rows.map((payment) => <tr key={payment.id}><td className="px-3 py-3 font-mono">{payment.receiptNo}<span className="mt-0.5 block font-sans text-slate-500">{payment.paymentDate}</span></td><td className="px-3 py-3">{state.feeChallans.find((item) => item.id === payment.challanId)?.challanNo}</td><td className="px-3 py-3">{payment.method}<span className="mt-0.5 block text-slate-500">{payment.collectionSource || 'Source not recorded'}</span></td><td className="px-3 py-3 font-mono">{payment.referenceNo}<span className="mt-0.5 block font-sans text-slate-500">{state.users.find((user) => user.id === (payment.collectedBy || payment.recordedBy))?.fullName}</span></td><td className="px-3 py-3 text-right font-mono font-semibold">{formatMoney(payment.amount, currency)}</td><td className="px-3 py-3">{payment.verificationStatus || 'Confirmed'}</td></tr>)}</tbody></table>
              </div>
          {selectedStudentPaymentsPage.controls}
            </div>
          ) : (
            <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Student ID · admission</th><th className="px-4 py-3">Class · section</th><th className="px-4 py-3 text-right">Fees due</th><th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Details</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{matchingStudentsPage.rows.map(({ profile, user, schoolClass, schoolSection }) => { const records = state.feeChallans.filter((challan) => challan.studentId === profile.userId && (studentPeriod === 'all' || challan.feePeriod === studentPeriod)); const totals = records.reduce((acc, challan) => { const summary = challanSummary(challan); acc.due += summary.netPayable; acc.paid += summary.amountPaid; acc.balance += summary.remainingBalance; if (summary.computedStatus === 'Overdue') acc.overdue = true; return acc; }, { due: 0, paid: 0, balance: 0, overdue: false }); const status = totals.overdue && totals.balance > 0 ? 'Overdue' : totals.balance > 0 && totals.paid > 0 ? 'Partially Paid' : totals.balance > 0 ? 'Unpaid' : totals.paid > 0 ? 'Paid' : 'No fees'; return <tr key={profile.userId}><td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{user?.fullName}</td><td className="px-4 py-3 font-mono">{user?.id}<span className="mt-0.5 block font-sans text-slate-500">{profile.admissionNo}</span></td><td className="px-4 py-3">{schoolClass?.name} · {schoolSection?.name}</td><td className="px-4 py-3 text-right font-mono">{formatMoney(totals.due, currency)}</td><td className="px-4 py-3 text-right font-mono">{formatMoney(totals.paid, currency)}</td><td className="px-4 py-3 text-right font-mono font-semibold">{formatMoney(totals.balance, currency)}</td><td className="px-4 py-3">{status}</td><td className="px-4 py-3"><button type="button" onClick={() => setSelectedStudentId(profile.userId)} className="font-semibold text-[#1e5b48] hover:underline">View records</button></td></tr>; })}{!matchingStudents.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">No student records match these filters.</td></tr>}</tbody></table></div>
          )}
          {!selectedStudent && matchingStudentsPage.controls}
        </section>
      )}

      {section === 'payments' && (
        <section className={`${panel} overflow-hidden`}>
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 xl:flex-row xl:items-end xl:justify-between">
            <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Payment activity</h3><p className="mt-1 text-[11px] text-slate-500">Manual bank transfers remain outside balances until an administrator verifies them.</p></div>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="relative"><span className="sr-only">Search payments</span><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className={`${field} w-full pl-9`} value={paymentQuery} onChange={(event) => setPaymentQuery(event.target.value)} placeholder="Student, receipt, reference" /></label>
              <select aria-label="Filter payments by verification status" className={field} value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)}><option value="all">All verification states</option><option>Confirmed</option><option>Awaiting Verification</option><option>Rejected</option></select>
              <select aria-label="Filter payments by method" className={field} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="all">All methods</option>{['Cash Counter', 'Bank Transfer', 'Bank Challan Deposit', 'Demand Draft'].map((method) => <option key={method}>{method}</option>)}</select>
            </div>
          </div>
          <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Receipt · date</th><th className="px-4 py-3">Student · challan</th><th className="px-4 py-3">Method · source</th><th className="px-4 py-3">Reference · collector</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Payment state</th><th className="px-4 py-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{filteredPaymentsPage.rows.map((payment) => <tr key={payment.id}><td className="px-4 py-3 font-mono">{payment.receiptNo}<span className="mt-0.5 block font-sans text-slate-500">{payment.paymentDate}</span></td><td className="px-4 py-3 font-semibold">{studentLookup.get(payment.studentId)?.user?.fullName}<span className="mt-0.5 block font-normal text-slate-500">{state.feeChallans.find((item) => item.id === payment.challanId)?.challanNo}</span></td><td className="px-4 py-3">{payment.method}          <span className="mt-0.5 block text-slate-500">{payment.collectionSource || 'Source not recorded'}</span></td><td className="px-4 py-3 font-mono">{payment.referenceNo}<span className="mt-0.5 block font-sans text-slate-500">{state.users.find((user) => user.id === (payment.collectedBy || payment.recordedBy))?.fullName}</span></td><td className="px-4 py-3 text-right font-mono font-semibold">{formatMoney(payment.amount, currency)}</td><td className="px-4 py-3">{payment.verificationStatus || 'Confirmed'}</td><td className="px-4 py-3">{payment.verificationStatus === 'Awaiting Verification' ? <div className="flex gap-2"><button type="button" onClick={() => mutate('VERIFY_BANK_PAYMENT', { paymentId: payment.id, decision: 'confirm' }, 'Bank Transfer Verified')} className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Verify</button><button type="button" onClick={() => mutate('VERIFY_BANK_PAYMENT', { paymentId: payment.id, decision: 'reject', note: 'Transfer could not be verified.' }, 'Payment Rejected')} className="font-semibold text-red-700 hover:underline dark:text-red-400">Reject</button></div> : <span className="text-slate-500">{payment.cashHandoverStatus || 'Recorded'}</span>}</td></tr>)}{!filteredPayments.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No payments match these filters.</td></tr>}</tbody></table></div>
          {filteredPaymentsPage.controls}
          <div className="flex justify-end border-t border-slate-200 p-3 dark:border-slate-800"><button type="button" onClick={() => exportCSV('fee-payments', ['Receipt', 'Date', 'Student', 'Admission No', 'Challan', 'Method', 'Source', 'Reference', 'Status', 'Amount'], filteredPayments.map((payment) => [payment.receiptNo, payment.paymentDate, studentLookup.get(payment.studentId)?.user?.fullName || '', studentLookup.get(payment.studentId)?.profile.admissionNo || '', state.feeChallans.find((challan) => challan.id === payment.challanId)?.challanNo || '', payment.method,           payment.collectionSource || 'Source not recorded', payment.referenceNo, payment.verificationStatus || 'Confirmed', payment.amount]))} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-slate-700"><Download className="h-3.5 w-3.5" />Export filtered payments</button></div>
        </section>
      )}

      {section === 'collections' && (
        <section className={`${panel} overflow-hidden`}>
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between"><div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Teacher cash collections &amp; handovers</h3><p className="mt-1 text-[11px] text-slate-500">Student payments are recorded once at collection; handover confirmation only reconciles cash at the office.</p></div><div className="grid gap-2 sm:grid-cols-2"><select aria-label="Filter handovers by teacher" className={field} value={teacherFilter} onChange={(event) => setTeacherFilter(event.target.value)}><option value="all">All teachers</option>{state.users.filter((user) => user.role === 'Teacher').map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>)}</select><select aria-label="Filter handovers by status" className={field} value={handoverFilter} onChange={(event) => setHandoverFilter(event.target.value)}><option value="all">All handover states</option><option>Submitted</option><option>Discrepancy</option><option>Confirmed</option></select></div></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Teacher · handover</th><th className="px-4 py-3">Students · challans</th><th className="px-4 py-3">Submitted</th><th className="px-4 py-3 text-right">Collected</th><th className="px-4 py-3 text-right">Submitted / received</th><th className="px-4 py-3">State · audit</th><th className="px-4 py-3">Office action</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{filteredHandoversPage.rows.map((handover) => { const handoverPayments = state.payments.filter((payment) => handover.paymentIds.includes(payment.id)); const names = Array.from(new Set(handoverPayments.map((payment) => studentLookup.get(payment.studentId)?.user?.fullName || 'Student'))); return <tr key={handover.id}><td className="px-4 py-3 font-semibold">{state.users.find((user) => user.id === handover.teacherId)?.fullName}<span className="mt-0.5 block font-mono text-[10px] text-slate-500">{handover.id}</span></td><td className="px-4 py-3">{names.join(', ')}<span className="mt-0.5 block text-slate-500">{handoverPayments.map((payment) => state.feeChallans.find((challan) => challan.id === payment.challanId)?.challanNo).filter(Boolean).join(', ')}</span></td><td className="px-4 py-3">{handover.submittedAt.slice(0, 10)}<span className="mt-0.5 block text-slate-500">By {state.users.find((user) => user.id === handover.submittedBy)?.fullName}</span></td><td className="px-4 py-3 text-right font-mono">{formatMoney(handover.amountCollected, currency)}</td><td className="px-4 py-3 text-right font-mono">{formatMoney(handover.amountHandedOver, currency)}{handover.confirmedAt && <span className="mt-0.5 block font-sans text-slate-500">Confirmed {handover.confirmedAt.slice(0, 10)}</span>}</td><td className="px-4 py-3">{handover.status}<span className="mt-0.5 block text-slate-500">{handover.discrepancyNote || handover.history.map((item) => `${item.action}: ${item.actorName}`).join(' · ')}</span></td><td className="px-4 py-3">{handover.status !== 'Confirmed' ? <div className="flex min-w-56 flex-col gap-1.5"><input aria-label={`Amount received for ${handover.id}`} className={`${field} min-h-8`} type="number" min="0" step="0.01" value={handoverAmounts[handover.id] ?? String(handover.amountHandedOver)} onChange={(event) => setHandoverAmounts({ ...handoverAmounts, [handover.id]: event.target.value })} placeholder="Amount received" /><input aria-label={`Handover note for ${handover.id}`} className={`${field} min-h-8`} value={handoverNotes[handover.id] || ''} onChange={(event) => setHandoverNotes({ ...handoverNotes, [handover.id]: event.target.value })} placeholder="Required if amount differs" /><button type="button" onClick={() => mutate('CONFIRM_CASH_HANDOVER', { handoverId: handover.id, amountReceived: Number(handoverAmounts[handover.id] ?? handover.amountHandedOver), note: handoverNotes[handover.id] || '' }, 'Cash Handover Reconciled')} className="min-h-8 rounded-md bg-[#1e5b48] px-2 text-[11px] font-semibold text-white">Confirm office receipt</button></div> : <span className="text-slate-500">Confirmed by {state.users.find((user) => user.id === handover.confirmedBy)?.fullName}</span>}</td></tr>; })}{!filteredHandovers.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No teacher cash handovers match these filters. Teachers’ individual collections awaiting handover: {teacherCollections.filter((payment) => payment.cashHandoverStatus === 'Handover Pending').length}.</td></tr>}</tbody></table></div>
          {filteredHandoversPage.controls}
        </section>
      )}

      {section === 'challans' && (
        <section className={`${panel} overflow-hidden`}>
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Fee challans</h3><p className="mt-1 text-[11px] text-slate-500">Issue, review, and print student fee statements.</p></div><div className="flex gap-2"><label className="relative"><span className="sr-only">Search challans</span><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className={`${field} pl-9`} value={challanQuery} onChange={(event) => setChallanQuery(event.target.value)} placeholder="Student, challan, period" /></label><button type="button" onClick={() => setChallanDialogOpen(true)} className="min-h-10 rounded-lg bg-[#1e5b48] px-3 text-xs font-semibold text-white">Generate</button></div></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Challan</th><th className="px-4 py-3">Student · class</th><th className="px-4 py-3">Period · due</th><th className="px-4 py-3 text-right">Payable</th><th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{challanPage.rows.map(({ challan, summary }) => <tr key={challan.id}><td className="px-4 py-3 font-mono font-semibold">{challan.challanNo}</td><td className="px-4 py-3">{studentLookup.get(challan.studentId)?.user?.fullName}<span className="mt-0.5 block text-slate-500">{state.classes.find((item) => item.id === challan.classId)?.name} · {state.sections.find((item) => item.id === challan.sectionId)?.name}</span></td><td className="px-4 py-3">{challan.feePeriod}<span className="mt-0.5 block font-mono text-slate-500">Due {challan.dueDate}</span></td><td className="px-4 py-3 text-right font-mono">{formatMoney(summary.netPayable, currency)}</td><td className="px-4 py-3 text-right font-mono">{formatMoney(summary.amountPaid, currency)}</td><td className="px-4 py-3 text-right font-mono font-semibold">{formatMoney(summary.remainingBalance, currency)}</td><td className="px-4 py-3"><StatusIndicator status={summary.computedStatus} /></td><td className="px-4 py-3"><button type="button" onClick={() => setPrintChallanId(challan.id)} className="font-semibold text-[#1e5b48] hover:underline">View / print</button></td></tr>)}{!searchedChallans.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">No challans match your search.</td></tr>}</tbody></table></div>
          {challanPage.controls}
        </section>
      )}

      {section === 'structures' && (
        <>
          <FeeStructureForm onCreated={classId => {
            setChallanClassId(classId);
            setChallanFsId('');
          }} />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{state.feeStructures.map((structure) => { const total = structure.tuitionFee + structure.laboratoryFee + structure.libraryFee + structure.technologyFee + structure.sportsFee; return <article key={structure.id} className={`${panel} p-4`}><div className="flex items-start justify-between gap-2"><div><h3 className="text-sm font-bold text-slate-900 dark:text-white">{structure.name}</h3><p className="mt-1 text-[11px] text-slate-500">{state.classes.find((item) => item.id === structure.classId)?.name} · {structure.frequency}</p></div><b className="text-sm text-[#1e5b48]">{formatMoney(total, currency)}</b></div><dl className="mt-4 grid grid-cols-2 gap-y-2 text-xs text-slate-600 dark:text-slate-300"><dt>Tuition</dt><dd className="text-right">{formatMoney(structure.tuitionFee, currency)}</dd><dt>Lab</dt><dd className="text-right">{formatMoney(structure.laboratoryFee, currency)}</dd><dt>Library</dt><dd className="text-right">{formatMoney(structure.libraryFee, currency)}</dd><dt>Technology</dt><dd className="text-right">{formatMoney(structure.technologyFee, currency)}</dd><dt>Sports</dt><dd className="text-right">{formatMoney(structure.sportsFee, currency)}</dd></dl></article>; })}{!state.feeStructures.length && <p className="text-xs text-slate-500">No fee structures are configured.</p>}</div>
        </>
      )}

      {section === 'fines' && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
          <section className={`${panel} overflow-x-auto`}><table className="w-full min-w-[660px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Reason · category</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{finesPage.rows.map((fine) => <tr key={fine.id}><td className="px-4 py-3 font-semibold">{students.find((item) => item.profile.userId === fine.studentId)?.user?.fullName}</td><td className="px-4 py-3">{fine.reason}<span className="mt-0.5 block text-slate-500">{fine.category}</span></td><td className="px-4 py-3 text-right font-mono">{formatMoney(fine.amount, currency)}</td><td className="px-4 py-3">{fine.status}</td><td className="px-4 py-3">{fine.status === 'Unpaid' && <button type="button" onClick={() => mutate('WAIVE_FINE', { fineId: fine.id, waivedReason: 'Authorized administrative waiver.' }, 'Fine Waived with Audit Trail')} className="font-semibold text-amber-700 hover:underline">Waive fine</button>}</td></tr>)}</tbody></table>{finesPage.controls}</section>
          <form className={`${panel} space-y-3 p-4`} onSubmit={async (event) => { event.preventDefault(); const result = await mutate('CREATE_FINE', { studentId: fineStudentId, category: 'Late Fee', amount: fineAmount, reason: fineReason, dueDate: fineDueDate }, 'Student Fine Issued'); if (result.ok) setFineReason(''); }}><h3 className="text-sm font-bold text-slate-900 dark:text-white">Issue a fine</h3><label className="grid gap-1 text-xs">Student<select className={field} value={fineStudentId} onChange={(event) => setFineStudentId(event.target.value)} required><option value="">Select a student</option>{students.map(({ profile, user }) => <option key={profile.userId} value={profile.userId}>{user?.fullName} · {profile.admissionNo}</option>)}</select></label>{!students.length && <p className="text-xs text-slate-500">No students registered yet. Add a student before issuing a fine.</p>}<label className="grid gap-1 text-xs">Amount<input className={field} type="number" min="0.01" step="0.01" value={fineAmount || ''} onChange={(event) => setFineAmount(Number(event.target.value))} required /></label><label className="grid gap-1 text-xs">Due date<input className={field} type="date" value={fineDueDate} onChange={(event) => setFineDueDate(event.target.value)} required /></label><label className="grid gap-1 text-xs">Reason<input className={field} value={fineReason} onChange={(event) => setFineReason(event.target.value)} required /></label><button disabled={!fineStudentId || fineAmount <= 0 || !fineReason.trim() || !students.length || isMutating} className="min-h-10 w-full rounded-lg bg-[#1e5b48] text-xs font-semibold text-white disabled:opacity-50">Issue fine</button></form>
        </div>
      )}

      {paymentDialogOpen && (
        <div role="presentation" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) resetPaymentDialog(); }}>
          <form role="dialog" aria-modal="true" aria-labelledby="collect-fee-title" className={`${panel} my-6 w-full max-w-2xl space-y-4 p-4 sm:p-6`} onSubmit={async (event) => { event.preventDefault(); if (!paymentChallanId || !paymentAmount || isMutating) return; const result = await mutate('RECORD_PAYMENT', { challanId: paymentChallanId, amount: Number(paymentAmount), paymentDate, method: paymentMethodValue, referenceNo: paymentReference, notes: paymentNotes, idempotencyKey: paymentRequestKey }, 'Payment Recorded'); if (result.ok) resetPaymentDialog(); }}>
            <div className="flex items-start justify-between"><div><h3 id="collect-fee-title" className="text-base font-bold text-slate-900 dark:text-white">Collect fee</h3><p className="mt-1 text-xs text-slate-500">Record one payment against a selected outstanding challan.</p></div><button type="button" onClick={resetPaymentDialog} className="text-xs text-slate-500 hover:underline">Close</button></div>
            <label className="grid gap-1 text-xs">Step 1 · Find student<input className={field} value={paymentSearch} onChange={(event) => { setPaymentSearch(event.target.value); setPaymentStudentId(''); setPaymentChallanId(''); }} placeholder="Search name, student ID, or admission number" /></label>
            {paymentSearch.trim() && <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">{searchedPaymentStudents.length ? searchedPaymentStudents.slice(0, 30).map(({ profile, user, schoolClass, schoolSection }) => <button key={profile.userId} type="button" onClick={() => { setPaymentStudentId(profile.userId); setPaymentChallanId(''); }} className={`flex min-h-10 w-full justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-0 dark:border-slate-800 ${paymentStudentId === profile.userId ? 'bg-blue-50 dark:bg-blue-950/30' : ''}`}><b>{user?.fullName}</b><span className="text-slate-500">{profile.admissionNo} · {schoolClass?.name} · {schoolSection?.name}</span></button>) : <p className="p-3 text-xs text-slate-500">No students match.</p>}</div>}
            {paymentStudentId && <label className="grid gap-1 text-xs">Step 2 · Outstanding challan<select className={field} value={paymentChallanId} onChange={(event) => { const challan = state.feeChallans.find((item) => item.id === event.target.value); setPaymentChallanId(event.target.value); setPaymentAmount(challan ? challanSummary(challan).remainingBalance.toFixed(2) : ''); }} required><option value="">Select a challan</option>{openPaymentChallans.map((challan) => { const summary = challanSummary(challan); return <option key={challan.id} value={challan.id}>{challan.challanNo} · {challan.feePeriod} · due {challan.dueDate} · paid {formatMoney(summary.amountPaid, currency)} · balance {formatMoney(summary.remainingBalance, currency)}</option>; })}</select></label>}
            {selectedPaymentChallan && selectedPaymentSummary && <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60"><div><span className="block text-[10px] text-slate-500">Total due</span><b>{formatMoney(selectedPaymentSummary.netPayable, currency)}</b></div><div><span className="block text-[10px] text-slate-500">Previously paid</span><b>{formatMoney(selectedPaymentSummary.amountPaid, currency)}</b></div><div><span className="block text-[10px] text-slate-500">Balance</span><b>{formatMoney(selectedPaymentSummary.remainingBalance, currency)}</b></div></div>}
            {paymentChallanId && <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs">Step 3 · Payment method<select className={field} value={paymentMethodValue} onChange={(event) => setPaymentMethodValue(event.target.value as PaymentRecord['method'])}><option value="Cash Counter">Cash at school office</option><option value="Bank Transfer">Bank transfer · requires verification</option><option value="Bank Challan Deposit">Bank challan deposit · requires verification</option><option value="Demand Draft">Demand draft · requires verification</option></select></label><label className="grid gap-1 text-xs">Amount received<input className={field} type="number" min="0.01" step="0.01" max={selectedPaymentSummary?.remainingBalance} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required /></label><label className="grid gap-1 text-xs">Payment date<input className={field} type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></label>{paymentMethodValue !== 'Cash Counter' && <label className="grid gap-1 text-xs">Transaction reference<input className={field} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} required /></label>}<label className="grid gap-1 text-xs sm:col-span-2">Notes<input className={field} value={paymentNotes} onChange={(event) => setPaymentNotes(event.target.value)} placeholder="Optional collection details" /></label></div>}
            {paymentChallanId && <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-950 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-100"><b>Review:</b> {formatMoney(Number(paymentAmount || 0), currency)} from {students.find((item) => item.profile.userId === paymentStudentId)?.user?.fullName} · {selectedPaymentChallan?.challanNo} · {paymentMethodValue === 'Cash Counter' ? 'recorded as received by the school office' : 'will remain pending until verified by an administrator'}.</div>}
            <div className="flex justify-end gap-2"><button type="button" onClick={resetPaymentDialog} className="min-h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold dark:border-slate-700">Cancel</button><button type="submit" disabled={!paymentChallanId || !paymentAmount || Number(paymentAmount) <= 0 || Number(paymentAmount) > (selectedPaymentSummary?.remainingBalance || 0) || isMutating} className="min-h-10 rounded-lg bg-[#1e5b48] px-4 text-xs font-semibold text-white disabled:opacity-50">{isMutating ? 'Recording…' : 'Confirm payment'}</button></div>
          </form>
        </div>
      )}

      {challanDialogOpen && (
        <div role="presentation" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setChallanDialogOpen(false); }}>
          <form role="dialog" aria-modal="true" aria-labelledby="generate-challan-title" className={`${panel} my-6 w-full max-w-xl space-y-3 p-4 sm:p-6`} onSubmit={async (event) => { event.preventDefault(); const result = await mutate('GENERATE_CHALLANS', { targetMode: challanTargetMode, studentId: challanStudentId, classId: challanClassId, feeStructureId: challanFsId, feePeriod: challanPeriod, dueDate: challanDueDate, discountAmount: challanDiscount, discountReason: challanDiscountReason }, 'Fee Challan(s) Generated'); if (result.ok) setChallanDialogOpen(false); }}>
            <div className="flex items-start justify-between"><div><h3 id="generate-challan-title" className="text-base font-bold text-slate-900 dark:text-white">Generate fee challan</h3><p className="mt-1 text-xs text-slate-500">Existing duplicate checks and concession rules are preserved.</p></div><button type="button" onClick={() => setChallanDialogOpen(false)} className="text-xs text-slate-500 hover:underline">Close</button></div>
            <div className="grid grid-cols-2 gap-2">{(['student', 'class'] as const).map((mode) => <button key={mode} type="button" onClick={() => setChallanTargetMode(mode)} className={`min-h-9 rounded-lg border text-xs font-semibold ${challanTargetMode === mode ? 'border-[#1e5b48] bg-blue-50 text-blue-800 dark:bg-blue-950/30 dark:text-blue-200' : 'border-slate-200 dark:border-slate-700'}`}>{mode === 'student' ? 'Single student' : 'Entire class'}</button>)}</div>
            {challanTargetMode === 'student' ? <><label className="grid gap-1 text-xs">Find student<input className={field} value={challanStudentQuery} onChange={(event) => { setChallanStudentQuery(event.target.value); setChallanStudentId(''); }} placeholder="Name, ID, or admission no." /></label>{challanStudentQuery.trim() && <div className="max-h-28 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">{filteredStudents(challanStudentQuery).slice(0, 20).map(({ profile, user }) => <button key={profile.userId} type="button" onClick={() => setChallanStudentId(profile.userId)} className={`block min-h-9 w-full border-b px-3 py-2 text-left text-xs last:border-0 dark:border-slate-800 ${challanStudentId === profile.userId ? 'bg-blue-50 dark:bg-blue-950/30' : ''}`}>{user?.fullName} · {profile.admissionNo}</button>)}</div>}</> : <label className="grid gap-1 text-xs">Class<select className={field} value={challanClassId} onChange={(event) => setChallanClassId(event.target.value)}>{state.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
            <label className="grid gap-1 text-xs">Fee structure
              <select className={field} value={challanFsId} disabled={!applicableFees.length} required
                onChange={event => setChallanFsId(event.target.value)}>
                <option disabled value="">{!targetClass ? 'Choose a student or class first'
                  : !applicableFees.length ? 'No active fee structure' : 'Select a fee structure'}</option>
                {applicableFees.map(f => <option key={f.id} value={f.id}>{f.name} · {f.frequency}</option>)}
              </select>
            </label>
            {(!state.feeStructures.some(f => f.status === 'Active') || (targetClass && !applicableFees.length)) && (
              <button type="button" className="text-sm font-semibold underline" onClick={() => {
                setChallanDialogOpen(false);
                setSection('structures');
              }}>Set up fees in Fee structures</button>
            )}
            <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs">Billing period<input className={field} value={challanPeriod} onChange={(event) => setChallanPeriod(event.target.value)} required /></label><label className="grid gap-1 text-xs">Due date<input className={field} type="date" value={challanDueDate} onChange={(event) => setChallanDueDate(event.target.value)} required /></label><label className="grid gap-1 text-xs">Concession amount<input className={field} type="number" min="0" step="0.01" value={challanDiscount} onChange={(event) => setChallanDiscount(Number(event.target.value))} /></label><label className="grid gap-1 text-xs">Reason for concession<input className={field} value={challanDiscountReason} onChange={(event) => setChallanDiscountReason(event.target.value)} /></label></div>
            {challanTargetMode === 'class' && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">Review: challans will be generated for all enrolled students in {state.classes.find((item) => item.id === challanClassId)?.name}. Existing same-period challans will be skipped.</p>}
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setChallanDialogOpen(false)} className="min-h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold dark:border-slate-700">Cancel</button><button type="submit" disabled={!challanFsId || !challanPeriod.trim() || (challanTargetMode === 'student' && !challanStudentId) || isMutating} className="min-h-10 rounded-lg bg-[#1e5b48] px-4 text-xs font-semibold text-white disabled:opacity-50">Generate challan(s)</button></div>
          </form>
        </div>
      )}

      {printChallan && printStudent && <PrintableChallanModal challan={printChallan} studentUser={printStudent.user} studentProfile={printStudent.profile} classObj={printStudent.schoolClass} sectionObj={printStudent.schoolSection} payments={state.payments} fines={state.fines} schoolSettings={state.schoolSettings} onClose={() => setPrintChallanId(null)} />}
    </div>
  );
};
