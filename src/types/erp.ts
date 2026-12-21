export type Role = 'Admin' | 'Teacher' | 'Student';

export type AccountStatus = 'Active' | 'Inactive' | 'Archived';

export const ADMIN_ACCESS_MODULES = [
  { id: 'overview', label: 'Dashboard' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'student-profiles', label: 'Students' },
  { id: 'teachers', label: 'Teachers' },
  { id: 'academics', label: 'Classes & Subjects' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'exams', label: 'Examinations & Results' },
  { id: 'users', label: 'User Accounts' },
  { id: 'profile', label: 'My Profile' },
  { id: 'school-settings', label: 'Settings' },
  { id: 'security', label: 'Account Security' },
] as const;

export type AdminAccessModule = (typeof ADMIN_ACCESS_MODULES)[number]['id'];
export type AdminModuleAccess = Partial<Record<AdminAccessModule, 'view' | 'manage'>>;

export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Approved Leave';

export type AttendanceSessionState = 'Draft' | 'Saved' | 'Finalized';

export type AssessmentType =
  | 'Midterm Exam'
  | 'Final Exam'
  | 'Quiz'
  | 'Assignment'
  | 'CP'
  | 'Lab Practical';

export type AssessmentWorkflowStatus = 'Draft' | 'Submitted' | 'Approved' | 'Returned' | 'Locked';

export type ChallanStatus = 'Draft' | 'Issued' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Cancelled';

export interface SchoolSettings {
  id: string;
  name: string;
  code: string;
  motto: string;
  email: string;
  phone: string;
  address: string;
  timezone: string;
  currency: string;
  currentAcademicYearId: string;
  allowDecimalMarks: boolean;
  approvedLeaveCountsAsPresent: boolean;
  teacherCanViewFeeStatus: boolean;
  teacherFeeCollectionEnabled: boolean;
  attendanceEditWindowDays: number;
  bankName: string;
  bankAccountTitle: string;
  bankAccountNo: string;
  updatedAt: string;
}

export interface AcademicYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: 'Active' | 'Upcoming' | 'Archived';
}

export interface AcademicTerm {
  id: string;
  academicYearId: string;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface User {
  emailVerifiedAt?: string;
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: Role;
  status: AccountStatus;
  phone: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  permissions?: string[];
  moduleAccess?: AdminModuleAccess;
}

export interface StudentProfile {
  userId: string;
  admissionNo: string;
  rollNo: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female' | 'Other';
  bloodGroup: string;
  classId: string;
  sectionId: string;
  admissionDate: string;
  address: string;
  guardianName: string;
  guardianRelation: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianOccupation: string;
  medicalNotes?: string;
}

export interface TeacherProfile {
  userId: string;
  employeeId: string;
  department: string;
  qualification: string;
  specialization: string;
  joiningDate: string;
  address: string;
  emergencyContact: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: number;
  academicYearId: string;
  roomNumber: string;
  capacity: number;
  status: 'Active' | 'Archived';
}

export interface ClassSection {
  id: string;
  classId: string;
  name: string;
  classTeacherId: string;
  capacity: number;
  room: string;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  department: string;
  maxMarks: number;
  passMarks: number;
  isElective: boolean;
  status: 'Active' | 'Archived';
}

export interface TeacherAssignment {
  id: string;
  teacherId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  academicYearId: string;
  scheduleSlot: string;
}

export interface EnrollmentHistoryRecord {
  id: string;
  studentId: string;
  academicYearId: string;
  fromClassId: string | null;
  fromSectionId: string | null;
  toClassId: string;
  toSectionId: string;
  actionType: 'Initial Admission' | 'Promotion' | 'Section Transfer' | 'Class Transfer';
  notes: string;
  recordedBy: string;
  recordedAt: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  classId: string;
  sectionId: string;
  date: string;
  status: AttendanceStatus;
  sessionState: AttendanceSessionState;
  remarks: string;
  recordedBy: string;
  updatedAt: string;
}

export interface AttendanceAmendment {
  id: string;
  attendanceRecordId: string;
  studentId: string;
  date: string;
  previousStatus: AttendanceStatus;
  newStatus: AttendanceStatus;
  reason: string;
  amendedBy: string;
  amendedByName: string;
  amendedAt: string;
}

export interface Assessment {
  id: string;
  title: string;
  type: AssessmentType;
  academicYearId: string;
  termId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  maxMarks: number;
  passMarks: number;
  weightagePercent: number;
  scheduledDate: string;
  dueDate: string;
  instructions: string;
  workflowStatus: AssessmentWorkflowStatus;
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface StudentMark {
  id: string;
  assessmentId: string;
  studentId: string;
  obtainedMarks: number;
  grade: string;
  teacherRemarks: string;
  remarksVisibleToStudent: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface StudentEvaluation {
  id: string;
  studentId: string;
  teacherId: string;
  subjectId: string;
  category: 'Academic Progress' | 'Strengths & Growth' | 'Participation' | 'Classroom Observation';
  note: string;
  strengths: string;
  improvementAreas: string;
  isVisibleToStudent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FeeStructure {
  id: string;
  name: string;
  classId: string;
  academicYearId: string;
  frequency: 'Monthly' | 'Term' | 'Annual';
  tuitionFee: number;
  laboratoryFee: number;
  libraryFee: number;
  technologyFee: number;
  sportsFee: number;
  status: 'Active' | 'Archived';
}

export interface ChallanItem {
  id: string;
  label: string;
  category: 'Tuition' | 'Lab' | 'Library' | 'Technology' | 'Sports' | 'Fine' | 'Arrears' | 'Other';
  amount: number;
}

export interface FeeChallan {
  id: string;
  challanNo: string;
  studentId: string;
  classId: string;
  sectionId: string;
  feeStructureId: string;
  feePeriod: string;
  issueDate: string;
  dueDate: string;
  items: ChallanItem[];
  discountAmount: number;
  discountReason: string;
  status: ChallanStatus;
  paymentInstructions: string;
  createdBy: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  receiptNo: string;
  challanId: string;
  studentId: string;
  amount: number;
  paymentDate: string;
  method: 'Bank Transfer' | 'Bank Challan Deposit' | 'Cash Counter' | 'Demand Draft';
  referenceNo: string;
  recordedBy: string;
  notes: string;
  createdAt: string;
  verificationStatus?: 'Confirmed' | 'Awaiting Verification' | 'Rejected';
  collectionSource?: 'School Office' | 'Teacher' | 'Bank';
  collectedBy?: string;
  cashHandoverId?: string;
  cashHandoverStatus?: 'Not Required' | 'Handover Pending' | 'Handover Submitted' | 'Handover Confirmed' | 'Discrepancy';
  verifiedBy?: string;
  verifiedAt?: string;
  verificationNote?: string;
  idempotencyKey?: string;
}

export interface CashHandover {
  id: string;
  teacherId: string;
  paymentIds: string[];
  amountCollected: number;
  amountHandedOver: number;
  submittedBy: string;
  submittedAt: string;
  idempotencyKey?: string;
  status: 'Submitted' | 'Confirmed' | 'Discrepancy';
  confirmedBy?: string;
  confirmedAt?: string;
  discrepancyNote?: string;
  history: {
    action: 'Submitted' | 'Confirmed' | 'Discrepancy';
    actorId: string;
    actorName: string;
    note: string;
    createdAt: string;
  }[];
}

export interface FineRecord {
  id: string;
  studentId: string;
  challanId: string | null;
  category: 'Late Fee' | 'Library Overdue' | 'Lab Equipment Damage' | 'Disciplinary' | 'Uniform/ID Card';
  reason: string;
  amount: number;
  issuedDate: string;
  dueDate: string;
  status: 'Unpaid' | 'Paid' | 'Waived';
  waivedBy?: string;
  waivedReason?: string;
  createdBy: string;
}

export interface FeedbackSubmission {
  id: string;
  submittedBy: string;
  submitterName: string;
  submitterRole: Role;
  category: 'Academic Support' | 'Facilities & Lab' | 'Fee & Scholarship Query' | 'Wellbeing & Counseling' | 'General Suggestion';
  subject: string;
  message: string;
  confidentiality: 'Admin Only' | 'Admin & Class Teacher';
  status: 'Submitted' | 'Under Review' | 'Resolved';
  adminResponse: string;
  respondedBy?: string;
  respondedAt?: string;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  audienceType: 'All' | 'Teachers' | 'Students' | 'Class';
  targetClassId: string | null;
  targetSectionId: string | null;
  authorId: string;
  authorName: string;
  authorRole: Role;
  isPinned: boolean;
  status: 'Draft' | 'Scheduled' | 'Published' | 'Archived';
  publishDate: string;
  expiryDate: string | null;
  readByUserIds: string[];
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'Announcement' | 'Marks' | 'Finance' | 'Attendance' | 'Security' | 'Feedback';
  isRead: boolean;
  linkTab: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  action: string;
  module: string;
  targetRef: string;
  details: string;
  createdAt: string;
}

export interface ERPDatabaseState {
  timetables?: import("../utils/timetable.ts").Programme[] | null;
  schoolSettings: SchoolSettings;
  academicYears: AcademicYear[];
  academicTerms: AcademicTerm[];
  users: User[];
  studentProfiles: StudentProfile[];
  teacherProfiles: TeacherProfile[];
  classes: SchoolClass[];
  sections: ClassSection[];
  subjects: Subject[];
  teacherAssignments: TeacherAssignment[];
  enrollmentHistory: EnrollmentHistoryRecord[];
  attendanceRecords: AttendanceRecord[];
  attendanceAmendments: AttendanceAmendment[];
  assessments: Assessment[];
  studentMarks: StudentMark[];
  studentEvaluations: StudentEvaluation[];
  feeStructures: FeeStructure[];
  feeChallans: FeeChallan[];
  payments: PaymentRecord[];
  cashHandovers: CashHandover[];
  fines: FineRecord[];
  feedbackSubmissions: FeedbackSubmission[];
  announcements: Announcement[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  adminDashboardSummary?: {
    totalStudents: number;
    totalTeachers: number;
    totalClasses: number;
    totalSections: number;
    attendanceToday: {
      percentage: number;
      present: number;
      absent: number;
      total: number;
    };
  };
}

export interface ChallanFinancialSummary {
  paymentCount: number;
  subtotalCharges: number;
  linkedFinesTotal: number;
  discountAmount: number;
  netPayable: number;
  amountPaid: number;
  remainingBalance: number;
  computedStatus: ChallanStatus;
}

/**
 * Pure reconciliation calculator adhering to Section 7 Rule 1 & 2:
 * Outstanding balances are strictly derived from valid charges, fines, discounts, and recorded payment allocations.
 */
export function calculateChallanSummary(
  challan: FeeChallan,
  allPayments: PaymentRecord[],
  allFines: FineRecord[],
  referenceDate = new Date().toISOString().slice(0, 10)
): ChallanFinancialSummary {
  if (challan.status === 'Cancelled') {
    return {
      subtotalCharges: 0,
      linkedFinesTotal: 0,
      discountAmount: challan.discountAmount,
      netPayable: 0,
      amountPaid: 0,
      paymentCount: 0,
      remainingBalance: 0,
      computedStatus: 'Cancelled',
    };
  }

  const subtotalCharges = challan.items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const linkedFinesTotal = allFines
    .filter((f) => f.challanId === challan.id && f.status !== 'Waived')
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);

  const discountAmount = Math.min(subtotalCharges + linkedFinesTotal, Math.max(0, Number(challan.discountAmount || 0)));
  const netPayable = Math.max(0, subtotalCharges + linkedFinesTotal - discountAmount);

  const challanPayments = allPayments.filter(
    (p) =>
      p.challanId === challan.id &&
      p.verificationStatus !== 'Awaiting Verification' &&
      p.verificationStatus !== 'Rejected'
  );
  const amountPaid = challanPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const remainingBalance = Math.max(0, Number((netPayable - amountPaid).toFixed(2)));

  let computedStatus: ChallanStatus = challan.status;
  if (challan.status === 'Draft') {
    computedStatus = 'Draft';
  } else if (remainingBalance <= 0 && netPayable > 0) {
    computedStatus = 'Paid';
  } else if (amountPaid > 0 && remainingBalance > 0) {
    computedStatus = 'Partially Paid';
  } else if (challan.dueDate < referenceDate && remainingBalance > 0) {
    computedStatus = 'Overdue';
  } else {
    computedStatus = 'Issued';
  }

  return {
    subtotalCharges,
    linkedFinesTotal,
    discountAmount,
    netPayable,
    amountPaid,
    paymentCount: challanPayments.length,
    remainingBalance,
    computedStatus,
  };
}

export function calculateGrade(obtained: number, max: number): { percentage: number; grade: string; passed: boolean } {
  if (max <= 0) return { percentage: 0, grade: 'N/A', passed: false };
  const percentage = Number(((obtained / max) * 100).toFixed(1));
  let grade = 'F';
  if (percentage >= 90) grade = 'A+';
  else if (percentage >= 82) grade = 'A';
  else if (percentage >= 74) grade = 'B+';
  else if (percentage >= 65) grade = 'B';
  else if (percentage >= 55) grade = 'C';
  else if (percentage >= 40) grade = 'D';
  return { percentage, grade, passed: percentage >= 40 };
}

export function calculateAttendanceStats(
  records: AttendanceRecord[],
  approvedLeaveCountsAsPresent = true
): {
  totalDays: number;
  present: number;
  absent: number;
  late: number;
  approvedLeave: number;
  percentage: number;
} {
  const totalDays = records.length;
  if (totalDays === 0) {
    return { totalDays: 0, present: 0, absent: 0, late: 0, approvedLeave: 0, percentage: 0 };
  }
  const present = records.filter((r) => r.status === 'Present').length;
  const absent = records.filter((r) => r.status === 'Absent').length;
  const late = records.filter((r) => r.status === 'Late').length;
  const approvedLeave = records.filter((r) => r.status === 'Approved Leave').length;

  const effectiveAttended = present + late + (approvedLeaveCountsAsPresent ? approvedLeave : 0);
  const percentage = Number(((effectiveAttended / totalDays) * 100).toFixed(1));

  return { totalDays, present, absent, late, approvedLeave, percentage };
}
