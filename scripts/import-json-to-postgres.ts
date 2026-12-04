import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

type DbValue = string | number | boolean | null;
type DbRow = Record<string, DbValue>;

export const TABLE_COLUMNS = {
  schools: [
    'id', 'name', 'code', 'motto', 'email', 'phone', 'address', 'timezone',
    'currency', 'current_academic_year_id', 'allow_decimal_marks',
    'approved_leave_counts_as_present', 'teacher_can_view_fee_status',
    'teacher_fee_collection_enabled', 'attendance_edit_window_days',
    'bank_name', 'bank_account_title', 'bank_account_no', 'updated_at',
  ],
  academic_years: ['id', 'name', 'start_date', 'end_date', 'is_current', 'status'],
  academic_terms: [
    'id', 'academic_year_id', 'name', 'start_date', 'end_date', 'is_active',
  ],
  users: [
    'id', 'email', 'username', 'full_name', 'role', 'status', 'phone',
    'email_verified_at', 'last_login_at', 'created_at', 'updated_at',
  ],
  user_credentials: [
    'user_id', 'password_hash', 'password_salt', 'reset_token_hash',
    'reset_expires_at',
  ],
  user_permissions: ['user_id', 'permission'],
  user_module_access: ['user_id', 'module', 'access_level'],
  signup_verifications: ['token_hash', 'email', 'expires_at'],
  classes: [
    'id', 'name', 'grade_level', 'academic_year_id', 'room_number', 'capacity',
    'status',
  ],
  sections: ['id', 'class_id', 'name', 'class_teacher_id', 'capacity', 'room'],
  subjects: [
    'id', 'code', 'name', 'department', 'max_marks', 'pass_marks',
    'is_elective', 'status',
  ],
  teacher_profiles: [
    'user_id', 'user_role', 'employee_id', 'department', 'qualification',
    'specialization', 'joining_date', 'address', 'emergency_contact',
  ],
  teacher_assignments: [
    'id', 'teacher_id', 'class_id', 'section_id', 'subject_id',
    'academic_year_id', 'schedule_slot',
  ],
  student_profiles: [
    'user_id', 'user_role', 'admission_no', 'roll_no', 'date_of_birth',
    'gender', 'blood_group', 'class_id', 'section_id', 'admission_date',
    'address', 'guardian_name', 'guardian_relation', 'guardian_phone',
    'guardian_email', 'guardian_occupation', 'medical_notes',
  ],
  enrollment_history: [
    'id', 'student_id', 'academic_year_id', 'from_class_id', 'from_section_id',
    'to_class_id', 'to_section_id', 'action_type', 'notes', 'recorded_by',
    'recorded_at',
  ],
  attendance_records: [
    'id', 'student_id', 'class_id', 'section_id', 'attendance_date', 'status',
    'session_state', 'remarks', 'recorded_by', 'updated_at',
  ],
  attendance_amendments: [
    'id', 'attendance_record_id', 'student_id', 'amendment_date',
    'previous_status', 'new_status', 'reason', 'amended_by',
    'amended_by_name', 'amended_at',
  ],
  assessments: [
    'id', 'title', 'type', 'academic_year_id', 'term_id', 'class_id',
    'section_id', 'subject_id', 'max_marks', 'pass_marks', 'weightage_percent',
    'scheduled_date', 'due_date', 'instructions', 'workflow_status',
    'created_by', 'approved_by', 'approved_at',
  ],
  student_marks: [
    'id', 'assessment_id', 'student_id', 'obtained_marks', 'grade',
    'teacher_remarks', 'remarks_visible_to_student', 'updated_by', 'updated_at',
  ],
  student_evaluations: [
    'id', 'student_id', 'teacher_id', 'subject_id', 'category', 'note',
    'strengths', 'improvement_areas', 'is_visible_to_student', 'created_at',
    'updated_at',
  ],
  fee_structures: [
    'id', 'name', 'class_id', 'academic_year_id', 'frequency', 'tuition_fee',
    'laboratory_fee', 'library_fee', 'technology_fee', 'sports_fee', 'status',
  ],
  fee_challans: [
    'id', 'challan_no', 'student_id', 'class_id', 'section_id',
    'fee_structure_id', 'fee_period', 'issue_date', 'due_date',
    'discount_amount', 'discount_reason', 'status', 'payment_instructions',
    'created_by', 'created_at',
  ],
  challan_items: ['id', 'challan_id', 'label', 'category', 'amount'],
  cash_handovers: [
    'id', 'teacher_id', 'amount_collected', 'amount_handed_over',
    'submitted_by', 'submitted_at', 'idempotency_key', 'status',
    'confirmed_by', 'confirmed_at', 'discrepancy_note',
  ],
  payments: [
    'id', 'receipt_no', 'challan_id', 'student_id', 'amount', 'payment_date',
    'method', 'reference_no', 'recorded_by', 'notes', 'created_at',
    'verification_status', 'collection_source', 'collected_by',
    'cash_handover_id', 'cash_handover_status', 'verified_by', 'verified_at',
    'verification_note', 'idempotency_key',
  ],
  cash_handover_payments: ['payment_id', 'handover_id'],
  cash_handover_history: [
    'id', 'handover_id', 'action', 'actor_id', 'actor_name', 'note',
    'created_at',
  ],
  fines: [
    'id', 'student_id', 'challan_id', 'category', 'reason', 'amount',
    'issued_date', 'due_date', 'status', 'waived_by', 'waived_reason',
    'created_by',
  ],
  feedback_submissions: [
    'id', 'submitted_by', 'submitter_name', 'submitter_role', 'category',
    'subject', 'message', 'confidentiality', 'status', 'admin_response',
    'responded_by_name', 'responded_at', 'created_at',
  ],
  announcements: [
    'id', 'title', 'message', 'audience_type', 'target_class_id',
    'target_section_id', 'author_id', 'author_name', 'author_role', 'is_pinned',
    'status', 'publish_date', 'expiry_date', 'created_at',
  ],
  announcement_reads: ['announcement_id', 'user_id', 'read_at'],
  notifications: [
    'id', 'user_id', 'title', 'message', 'category', 'is_read', 'link_tab',
    'created_at',
  ],
  audit_logs: [
    'id', 'actor_id', 'actor_name', 'actor_role', 'action', 'module',
    'target_ref', 'details', 'created_at',
  ],
} as const;

export type TableName = keyof typeof TABLE_COLUMNS;
const TABLE_NAMES = Object.keys(TABLE_COLUMNS) as TableName[];
const NULLABLE_FOREIGN_KEYS = new Set([
  'schools.current_academic_year_id',
  'classes.academic_year_id',
  'sections.class_teacher_id',
  'teacher_assignments.academic_year_id',
  'enrollment_history.academic_year_id',
  'enrollment_history.from_class_id',
  'enrollment_history.from_section_id',
  'assessments.academic_year_id',
  'assessments.approved_by',
  'student_evaluations.subject_id',
  'fee_structures.academic_year_id',
  'payments.collected_by',
  'payments.cash_handover_id',
  'payments.verified_by',
  'cash_handovers.confirmed_by',
  'fines.challan_id',
  'fines.waived_by',
  'announcements.target_class_id',
  'announcements.target_section_id',
]);

const ENTITY_ARRAYS = [
  'academicYears', 'academicTerms', 'users', 'studentProfiles',
  'teacherProfiles', 'classes', 'sections', 'subjects', 'teacherAssignments',
  'enrollmentHistory', 'attendanceRecords', 'attendanceAmendments',
  'assessments', 'studentMarks', 'studentEvaluations', 'feeStructures',
  'feeChallans', 'payments', 'cashHandovers', 'fines',
  'feedbackSubmissions', 'announcements', 'notifications', 'auditLogs',
] as const;

export const IMPORT_ORDER: TableName[] = [
  'academic_years', 'schools', 'academic_terms',
  'users', 'user_credentials', 'user_permissions', 'user_module_access',
  'signup_verifications',
  'classes', 'subjects', 'teacher_profiles', 'sections', 'student_profiles',
  'teacher_assignments', 'enrollment_history', 'attendance_records',
  'attendance_amendments', 'assessments', 'student_marks',
  'student_evaluations', 'fee_structures', 'fee_challans', 'challan_items',
  'fines', 'cash_handovers', 'payments', 'feedback_submissions',
  'announcements', 'announcement_reads', 'notifications', 'audit_logs',
];

export const PRIMARY_KEY_COLUMNS: Record<TableName, readonly string[]> = {
  schools: ['id'],
  academic_years: ['id'],
  academic_terms: ['id'],
  users: ['id'],
  user_credentials: ['user_id'],
  user_permissions: ['user_id', 'permission'],
  user_module_access: ['user_id', 'module'],
  signup_verifications: ['token_hash'],
  classes: ['id'],
  sections: ['id'],
  subjects: ['id'],
  teacher_profiles: ['user_id'],
  teacher_assignments: ['id'],
  student_profiles: ['user_id'],
  enrollment_history: ['id'],
  attendance_records: ['id'],
  attendance_amendments: ['id'],
  assessments: ['id'],
  student_marks: ['id'],
  student_evaluations: ['id'],
  fee_structures: ['id'],
  fee_challans: ['id'],
  challan_items: ['id'],
  cash_handovers: ['id'],
  payments: ['id'],
  cash_handover_payments: ['payment_id', 'handover_id'],
  cash_handover_history: ['id'],
  fines: ['id'],
  feedback_submissions: ['id'],
  announcements: ['id'],
  announcement_reads: ['announcement_id', 'user_id'],
  notifications: ['id'],
  audit_logs: ['id'],
};

const REQUIRED_CONSTRAINTS = [
  'teacher_profiles_user_role_fk',
  'teacher_assignments_class_fk',
  'assessments_class_fk',
  'assessments_term_fk',
  'payments_handover_mapping_fk',
];

const EXPECTED_NON_TEXT_COLUMNS: Partial<Record<TableName, Record<string, string>>> = {
  schools: {
    allow_decimal_marks: 'boolean', approved_leave_counts_as_present: 'boolean',
    teacher_can_view_fee_status: 'boolean', teacher_fee_collection_enabled: 'boolean',
    attendance_edit_window_days: 'integer', updated_at: 'timestamp with time zone',
  },
  academic_years: { start_date: 'date', end_date: 'date', is_current: 'boolean' },
  academic_terms: { start_date: 'date', end_date: 'date', is_active: 'boolean' },
  users: {
    email_verified_at: 'timestamp with time zone', last_login_at: 'timestamp with time zone',
    created_at: 'timestamp with time zone', updated_at: 'timestamp with time zone',
  },
  user_credentials: { reset_expires_at: 'timestamp with time zone' },
  signup_verifications: { expires_at: 'timestamp with time zone' },
  classes: { grade_level: 'integer', capacity: 'integer' },
  sections: { capacity: 'integer' },
  subjects: { max_marks: 'numeric', pass_marks: 'numeric', is_elective: 'boolean' },
  teacher_profiles: { joining_date: 'date' },
  student_profiles: { date_of_birth: 'date', admission_date: 'date' },
  enrollment_history: { recorded_at: 'timestamp with time zone' },
  attendance_records: { attendance_date: 'date', updated_at: 'timestamp with time zone' },
  attendance_amendments: { amendment_date: 'date', amended_at: 'timestamp with time zone' },
  assessments: {
    max_marks: 'numeric', pass_marks: 'numeric', weightage_percent: 'numeric',
    scheduled_date: 'date', due_date: 'date', approved_at: 'timestamp with time zone',
  },
  student_marks: {
    obtained_marks: 'numeric', remarks_visible_to_student: 'boolean',
    updated_at: 'timestamp with time zone',
  },
  student_evaluations: {
    is_visible_to_student: 'boolean', created_at: 'timestamp with time zone',
    updated_at: 'timestamp with time zone',
  },
  fee_structures: {
    tuition_fee: 'numeric', laboratory_fee: 'numeric', library_fee: 'numeric',
    technology_fee: 'numeric', sports_fee: 'numeric',
  },
  fee_challans: {
    issue_date: 'date', due_date: 'date', discount_amount: 'numeric',
    created_at: 'timestamp with time zone',
  },
  challan_items: { amount: 'numeric' },
  cash_handovers: {
    amount_collected: 'numeric', amount_handed_over: 'numeric',
    submitted_at: 'timestamp with time zone', confirmed_at: 'timestamp with time zone',
  },
  payments: {
    amount: 'numeric', payment_date: 'date', created_at: 'timestamp with time zone',
    verified_at: 'timestamp with time zone',
  },
  cash_handover_history: { created_at: 'timestamp with time zone' },
  fines: { amount: 'numeric', issued_date: 'date', due_date: 'date' },
  feedback_submissions: { responded_at: 'timestamp with time zone', created_at: 'timestamp with time zone' },
  announcements: {
    is_pinned: 'boolean', publish_date: 'date', expiry_date: 'date',
    created_at: 'timestamp with time zone',
  },
  announcement_reads: { read_at: 'timestamp with time zone' },
  notifications: { is_read: 'boolean', created_at: 'timestamp with time zone' },
  audit_logs: { created_at: 'timestamp with time zone' },
};

export const EXPECTED_NULLABLE_COLUMNS: Partial<Record<TableName, readonly string[]>> = {
  schools: ['current_academic_year_id'],
  users: ['email_verified_at', 'last_login_at'],
  user_credentials: ['reset_token_hash', 'reset_expires_at'],
  classes: ['academic_year_id'],
  sections: ['class_teacher_id'],
  teacher_assignments: ['academic_year_id'],
  student_profiles: ['medical_notes'],
  enrollment_history: [
    'academic_year_id', 'from_class_id', 'from_section_id',
  ],
  assessments: ['academic_year_id', 'approved_by', 'approved_at'],
  student_evaluations: ['subject_id'],
  fee_structures: ['academic_year_id'],
  cash_handovers: ['confirmed_by', 'confirmed_at', 'discrepancy_note', 'idempotency_key'],
  payments: [
    'verification_status', 'collection_source', 'collected_by',
    'cash_handover_id', 'cash_handover_status', 'verified_by',
    'verified_at', 'verification_note', 'idempotency_key',
  ],
  fines: ['challan_id', 'waived_by', 'waived_reason'],
  feedback_submissions: ['responded_by_name', 'responded_at'],
  announcements: ['target_class_id', 'target_section_id', 'expiry_date'],
};

export const EXPECTED_COLUMN_DEFAULTS: Partial<Record<TableName, Record<string, string>>> = {
  schools: {
    motto: "''", email: "''", phone: "''", address: "''",
    timezone: "'Asia/Karachi'", currency: "'PKR'",
    allow_decimal_marks: 'true', approved_leave_counts_as_present: 'true',
    teacher_can_view_fee_status: 'false', teacher_fee_collection_enabled: 'false',
    attendance_edit_window_days: '0', bank_name: "''", bank_account_title: "''",
    bank_account_no: "''", updated_at: 'now()',
  },
  academic_years: { is_current: 'false' },
  academic_terms: { is_active: 'false' },
  users: {
    status: "'Active'", phone: "''", created_at: 'now()', updated_at: 'now()',
  },
  classes: {
    room_number: "''", capacity: '35', status: "'Active'",
  },
  sections: { capacity: '30', room: "''" },
  teacher_assignments: { schedule_slot: "''" },
  subjects: {
    department: "''", is_elective: 'false', status: "'Active'",
  },
  teacher_profiles: {
    user_role: "'Teacher'", specialization: "''", address: "''",
    emergency_contact: "''",
  },
  student_profiles: {
    user_role: "'Student'", blood_group: "''", address: "''",
    guardian_relation: "''", guardian_email: "''", guardian_occupation: "''",
  },
  enrollment_history: { notes: "''", recorded_at: 'now()' },
  attendance_records: {
    session_state: "'Saved'", remarks: "''", updated_at: 'now()',
  },
  attendance_amendments: { amended_at: 'now()' },
  assessments: {
    weightage_percent: '0', instructions: "''",
    workflow_status: "'Draft'",
  },
  student_marks: { teacher_remarks: "''", remarks_visible_to_student: 'true', updated_at: 'now()' },
  student_evaluations: {
    strengths: "''", improvement_areas: "''", is_visible_to_student: 'true',
    created_at: 'now()', updated_at: 'now()',
  },
  fee_structures: {
    tuition_fee: '0', laboratory_fee: '0', library_fee: '0',
    technology_fee: '0', sports_fee: '0', status: "'Active'",
  },
  fee_challans: {
    discount_amount: '0', discount_reason: "''", payment_instructions: "''",
    created_at: 'now()',
  },
  cash_handovers: { submitted_at: 'now()' },
  payments: { notes: "''", created_at: 'now()' },
  cash_handover_history: { note: "''", created_at: 'now()' },
  feedback_submissions: {
    confidentiality: "'Admin Only'", status: "'Submitted'", admin_response: "''",
    created_at: 'now()',
  },
  announcements: {
    is_pinned: 'false', status: "'Published'", created_at: 'now()',
  },
  announcement_reads: { read_at: 'now()' },
  notifications: { is_read: 'false', link_tab: "''", created_at: 'now()' },
  audit_logs: { created_at: 'now()' },
};

const EXPECTED_CHECK_COUNTS: Record<TableName, number> = {
  schools: 1, academic_years: 2, academic_terms: 1, users: 2,
  user_credentials: 4, user_module_access: 2, signup_verifications: 1,
  classes: 3, sections: 1, subjects: 3, teacher_profiles: 1,
  student_profiles: 2, enrollment_history: 2, attendance_records: 2,
  attendance_amendments: 2, assessments: 6, student_marks: 1,
  student_evaluations: 1, fee_structures: 6, fee_challans: 2,
  challan_items: 2, cash_handovers: 4, payments: 8,
  cash_handover_history: 1, fines: 3, feedback_submissions: 2,
  announcements: 3, notifications: 1, audit_logs: 0,
  user_permissions: 0, teacher_assignments: 0, cash_handover_payments: 0,
  announcement_reads: 0,
};

const EXPECTED_FOREIGN_KEY_COUNTS: Record<TableName, number> = {
  schools: 1, academic_years: 0, academic_terms: 1, users: 0,
  user_credentials: 1, user_permissions: 1, user_module_access: 1,
  signup_verifications: 0, classes: 1, sections: 2, subjects: 0,
  teacher_profiles: 1, teacher_assignments: 5, student_profiles: 2,
  enrollment_history: 5, attendance_records: 3, attendance_amendments: 2,
  assessments: 8, student_marks: 3, student_evaluations: 3,
  fee_structures: 2, fee_challans: 4, challan_items: 1,
  cash_handovers: 3, payments: 7, cash_handover_payments: 2,
  cash_handover_history: 2, fines: 4, feedback_submissions: 1,
  announcements: 4, announcement_reads: 2, notifications: 1,
  audit_logs: 0,
};

type ExpectedForeignKey = {
  localColumns: readonly string[];
  foreignTable: TableName;
  foreignColumns: readonly string[];
};

export const EXPECTED_FOREIGN_KEYS: Partial<Record<TableName, readonly ExpectedForeignKey[]>> = {
  schools: [
    { localColumns: ['current_academic_year_id'], foreignTable: 'academic_years', foreignColumns: ['id'] },
  ],
  academic_terms: [
    { localColumns: ['academic_year_id'], foreignTable: 'academic_years', foreignColumns: ['id'] },
  ],
  user_credentials: [
    { localColumns: ['user_id'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  user_permissions: [
    { localColumns: ['user_id'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  user_module_access: [
    { localColumns: ['user_id'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  classes: [
    { localColumns: ['academic_year_id'], foreignTable: 'academic_years', foreignColumns: ['id'] },
  ],
  sections: [
    { localColumns: ['class_id'], foreignTable: 'classes', foreignColumns: ['id'] },
    { localColumns: ['class_teacher_id'], foreignTable: 'teacher_profiles', foreignColumns: ['user_id'] },
  ],
  teacher_profiles: [
    { localColumns: ['user_id', 'user_role'], foreignTable: 'users', foreignColumns: ['id', 'role'] },
  ],
  teacher_assignments: [
    { localColumns: ['teacher_id'], foreignTable: 'teacher_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['class_id'], foreignTable: 'classes', foreignColumns: ['id'] },
    { localColumns: ['section_id', 'class_id'], foreignTable: 'sections', foreignColumns: ['id', 'class_id'] },
    { localColumns: ['subject_id'], foreignTable: 'subjects', foreignColumns: ['id'] },
    { localColumns: ['class_id', 'academic_year_id'], foreignTable: 'classes', foreignColumns: ['id', 'academic_year_id'] },
  ],
  student_profiles: [
    { localColumns: ['user_id', 'user_role'], foreignTable: 'users', foreignColumns: ['id', 'role'] },
    { localColumns: ['section_id', 'class_id'], foreignTable: 'sections', foreignColumns: ['id', 'class_id'] },
  ],
  enrollment_history: [
    { localColumns: ['student_id'], foreignTable: 'student_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['academic_year_id'], foreignTable: 'academic_years', foreignColumns: ['id'] },
    { localColumns: ['from_section_id', 'from_class_id'], foreignTable: 'sections', foreignColumns: ['id', 'class_id'] },
    { localColumns: ['to_section_id', 'to_class_id'], foreignTable: 'sections', foreignColumns: ['id', 'class_id'] },
    { localColumns: ['recorded_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  attendance_records: [
    { localColumns: ['student_id'], foreignTable: 'student_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['section_id', 'class_id'], foreignTable: 'sections', foreignColumns: ['id', 'class_id'] },
    { localColumns: ['recorded_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  attendance_amendments: [
    { localColumns: ['attendance_record_id', 'student_id'], foreignTable: 'attendance_records', foreignColumns: ['id', 'student_id'] },
    { localColumns: ['student_id'], foreignTable: 'student_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['amended_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  assessments: [
    { localColumns: ['academic_year_id'], foreignTable: 'academic_years', foreignColumns: ['id'] },
    { localColumns: ['term_id'], foreignTable: 'academic_terms', foreignColumns: ['id'] },
    { localColumns: ['term_id', 'academic_year_id'], foreignTable: 'academic_terms', foreignColumns: ['id', 'academic_year_id'] },
    { localColumns: ['class_id'], foreignTable: 'classes', foreignColumns: ['id'] },
    { localColumns: ['class_id', 'academic_year_id'], foreignTable: 'classes', foreignColumns: ['id', 'academic_year_id'] },
    { localColumns: ['section_id', 'class_id'], foreignTable: 'sections', foreignColumns: ['id', 'class_id'] },
    { localColumns: ['subject_id'], foreignTable: 'subjects', foreignColumns: ['id'] },
    { localColumns: ['created_by'], foreignTable: 'users', foreignColumns: ['id'] },
    { localColumns: ['approved_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  student_marks: [
    { localColumns: ['assessment_id'], foreignTable: 'assessments', foreignColumns: ['id'] },
    { localColumns: ['student_id'], foreignTable: 'student_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['updated_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  student_evaluations: [
    { localColumns: ['student_id'], foreignTable: 'student_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['teacher_id'], foreignTable: 'teacher_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['subject_id'], foreignTable: 'subjects', foreignColumns: ['id'] },
  ],
  fee_structures: [
    { localColumns: ['class_id'], foreignTable: 'classes', foreignColumns: ['id'] },
    { localColumns: ['class_id', 'academic_year_id'], foreignTable: 'classes', foreignColumns: ['id', 'academic_year_id'] },
  ],
  fee_challans: [
    { localColumns: ['student_id'], foreignTable: 'student_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['section_id', 'class_id'], foreignTable: 'sections', foreignColumns: ['id', 'class_id'] },
    { localColumns: ['fee_structure_id', 'class_id'], foreignTable: 'fee_structures', foreignColumns: ['id', 'class_id'] },
    { localColumns: ['created_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  challan_items: [
    { localColumns: ['challan_id'], foreignTable: 'fee_challans', foreignColumns: ['id'] },
  ],
  cash_handovers: [
    { localColumns: ['teacher_id'], foreignTable: 'teacher_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['submitted_by'], foreignTable: 'users', foreignColumns: ['id'] },
    { localColumns: ['confirmed_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  payments: [
    { localColumns: ['challan_id', 'student_id'], foreignTable: 'fee_challans', foreignColumns: ['id', 'student_id'] },
    { localColumns: ['recorded_by'], foreignTable: 'users', foreignColumns: ['id'] },
    { localColumns: ['collected_by'], foreignTable: 'users', foreignColumns: ['id'] },
    { localColumns: ['cash_handover_id'], foreignTable: 'cash_handovers', foreignColumns: ['id'] },
    { localColumns: ['verified_by'], foreignTable: 'users', foreignColumns: ['id'] },
    { localColumns: ['id', 'cash_handover_id'], foreignTable: 'cash_handover_payments', foreignColumns: ['payment_id', 'handover_id'] },
  ],
  cash_handover_payments: [
    { localColumns: ['handover_id'], foreignTable: 'cash_handovers', foreignColumns: ['id'] },
    { localColumns: ['payment_id', 'handover_id'], foreignTable: 'payments', foreignColumns: ['id', 'cash_handover_id'] },
  ],
  cash_handover_history: [
    { localColumns: ['handover_id'], foreignTable: 'cash_handovers', foreignColumns: ['id'] },
    { localColumns: ['actor_id'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  fines: [
    { localColumns: ['student_id'], foreignTable: 'student_profiles', foreignColumns: ['user_id'] },
    { localColumns: ['challan_id'], foreignTable: 'fee_challans', foreignColumns: ['id'] },
    { localColumns: ['waived_by'], foreignTable: 'users', foreignColumns: ['id'] },
    { localColumns: ['created_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  feedback_submissions: [
    { localColumns: ['submitted_by'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  announcements: [
    { localColumns: ['target_class_id'], foreignTable: 'classes', foreignColumns: ['id'] },
    { localColumns: ['target_section_id', 'target_class_id'], foreignTable: 'sections', foreignColumns: ['id', 'class_id'] },
    { localColumns: ['author_id'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  announcement_reads: [
    { localColumns: ['announcement_id'], foreignTable: 'announcements', foreignColumns: ['id'] },
    { localColumns: ['user_id'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
  notifications: [
    { localColumns: ['user_id'], foreignTable: 'users', foreignColumns: ['id'] },
  ],
};

const EXPECTED_UNIQUE_CONSTRAINT_COUNTS: Record<TableName, number> = {
  schools: 1, academic_years: 1, academic_terms: 2, users: 1,
  user_credentials: 0, user_permissions: 0, user_module_access: 0,
  signup_verifications: 0, classes: 1, sections: 1, subjects: 0,
  teacher_profiles: 0, teacher_assignments: 1, student_profiles: 1,
  enrollment_history: 0, attendance_records: 2, attendance_amendments: 0,
  assessments: 0, student_marks: 1, student_evaluations: 0,
  fee_structures: 1, fee_challans: 2, challan_items: 0,
  cash_handovers: 1, payments: 3, cash_handover_payments: 1,
  cash_handover_history: 0, fines: 0, feedback_submissions: 0,
  announcements: 0, announcement_reads: 0, notifications: 0,
  audit_logs: 0,
};

export const EXPECTED_UNIQUE_COLUMN_SETS: Partial<Record<TableName, readonly (readonly string[])[]>> = {
  schools: [['code']],
  academic_years: [['name']],
  academic_terms: [['academic_year_id', 'name'], ['id', 'academic_year_id']],
  users: [['id', 'role']],
  classes: [['id', 'academic_year_id']],
  sections: [['id', 'class_id']],
  teacher_assignments: [['class_id', 'section_id', 'subject_id']],
  student_profiles: [['user_id', 'class_id', 'section_id']],
  attendance_records: [
    ['student_id', 'class_id', 'section_id', 'attendance_date'],
    ['id', 'student_id'],
  ],
  student_marks: [['assessment_id', 'student_id']],
  fee_structures: [['id', 'class_id']],
  fee_challans: [['challan_no'], ['id', 'student_id']],
  cash_handovers: [['idempotency_key']],
  payments: [['receipt_no'], ['idempotency_key'], ['id', 'cash_handover_id']],
  cash_handover_payments: [['payment_id']],
};

export const EXPECTED_CHECK_CONSTRAINTS: Partial<Record<TableName, readonly (readonly string[])[]>> = {
  schools: [['attendance_edit_window_days>=0']],
  academic_years: [['statusin('], ['end_date>=start_date']],
  academic_terms: [['end_date>=start_date']],
  users: [['rolein('], ['statusin(']],
  user_credentials: [
    ['password_hash~'], ['password_salt~'], ['reset_token_hash'], ['reset_token_hashisnull'],
  ],
  user_module_access: [['modulein('], ['access_levelin(']],
  signup_verifications: [['token_hash~']],
  classes: [['grade_level>0'], ['capacity>=0'], ['statusin(']],
  sections: [['capacity>=0']],
  subjects: [
    ['max_marks>0'],
    ['pass_marks>=0', 'pass_marks<=max_marks'],
    ['statusin('],
  ],
  teacher_profiles: [['user_role=']],
  student_profiles: [['user_role='], ['genderin(']],
  enrollment_history: [
    ['action_typein('],
    ['(from_class_idisnull)=(from_section_idisnull)'],
  ],
  attendance_records: [['statusin('], ['session_statein(']],
  attendance_amendments: [['previous_statusin('], ['new_statusin(']],
  assessments: [
    ['typein('],
    ['max_marks>0'],
    ['pass_marks>=0', 'pass_marks<=max_marks'],
    ['weightage_percent>=0', 'weightage_percent<=100'],
    ['workflow_statusin('],
    ['(approved_byisnull)=(approved_atisnull)'],
  ],
  student_marks: [['obtained_marks>=0']],
  student_evaluations: [['categoryin(']],
  fee_structures: [
    ['frequencyin('],
    ['tuition_fee>=0'],
    ['laboratory_fee>=0'],
    ['library_fee>=0'],
    ['technology_fee>=0'],
    ['sports_fee>=0'],
    ['statusin('],
  ],
  fee_challans: [['discount_amount>=0'], ['statusin(']],
  challan_items: [['categoryin('], ['amount>=0']],
  cash_handovers: [
    ['amount_collected>=0'],
    ['amount_handed_over>=0'],
    ['statusin('],
    ['(confirmed_byisnull)=(confirmed_atisnull)'],
  ],
  payments: [
    ['amount>0'],
    ['methodin('],
    ['verification_statusin('],
    ["collection_sourcein('school office','teacher','bank')"],
    ['cash_handover_statusin('],
    ['verified_byisnull'],
    ['cash_handover_idisnull'],
  ],
  cash_handover_history: [['actionin(']],
  fines: [['categoryin('], ['amount>0'], ['statusin('], ['(status=']],
  feedback_submissions: [
    ['submitter_rolein('],
    ['categoryin('],
    ['confidentialityin('],
    ['statusin('],
    ['(responded_by_nameisnull)=(responded_atisnull)'],
  ],
  announcements: [
    ['audience_typein('],
    ['author_rolein('],
    ['statusin('],
    ['target_section_idisnull'],
    ['expiry_dateisnull'],
  ],
  notifications: [['categoryin(']],
  audit_logs: [['actor_rolein(']],
};

const REQUIRED_UNIQUE_INDEXES = [
  'schools_singleton_idx',
  'users_email_lower_unique_idx',
  'users_username_lower_unique_idx',
  'classes_name_lower_unique_idx',
  'sections_class_name_lower_unique_idx',
  'subjects_code_lower_unique_idx',
  'teacher_profiles_employee_id_lower_unique_idx',
  'student_profiles_admission_no_lower_unique_idx',
  'fee_challans_active_student_period_unique_idx',
  'payments_reference_active_lower_unique_idx',
];

const REQUIRED_UNIQUE_INDEX_SIGNATURES: Record<string, readonly string[]> = {
  schools_singleton_idx: ['((true))'],
  users_email_lower_unique_idx: ['lower(email)'],
  users_username_lower_unique_idx: ['lower(username)'],
  classes_name_lower_unique_idx: ['lower(name)'],
  sections_class_name_lower_unique_idx: ['lower(name)'],
  subjects_code_lower_unique_idx: ['lower(code)'],
  teacher_profiles_employee_id_lower_unique_idx: ['lower(employee_id)'],
  student_profiles_admission_no_lower_unique_idx: ['lower(admission_no)'],
  fee_challans_active_student_period_unique_idx: ['lower(fee_period)', "status<> 'cancelled'"],
  payments_reference_active_lower_unique_idx: ['lower(reference_no)', "verification_statusisdistinctfrom'rejected'"],
};

const MODULES = [
  'overview', 'notifications', 'announcements', 'student-profiles', 'teachers',
  'academics', 'attendance', 'exams', 'users', 'profile', 'school-settings',
  'security',
] as const;

const ROLES = ['Admin', 'Teacher', 'Student'] as const;
const USER_STATUSES = ['Active', 'Inactive', 'Archived'] as const;
const ATTENDANCE_STATUSES = ['Present', 'Absent', 'Late', 'Approved Leave'] as const;
const ATTENDANCE_STATES = ['Draft', 'Saved', 'Finalized'] as const;
const ASSESSMENT_TYPES = [
  'Midterm Exam', 'Final Exam', 'Quiz', 'Assignment', 'CP', 'Lab Practical',
] as const;
const ASSESSMENT_STATUSES = ['Draft', 'Submitted', 'Approved', 'Returned', 'Locked'] as const;
const CHALLAN_STATUSES = ['Draft', 'Issued', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled'] as const;
const PAYMENT_METHODS = [
  'Bank Transfer', 'Bank Challan Deposit', 'Cash Counter', 'Demand Draft',
] as const;
const VERIFICATION_STATUSES = ['Confirmed', 'Awaiting Verification', 'Rejected'] as const;
const COLLECTION_SOURCES = ['School Office', 'Teacher', 'Bank'] as const;
const HANDOVER_PAYMENT_STATUSES = [
  'Not Required', 'Handover Pending', 'Handover Submitted',
  'Handover Confirmed', 'Discrepancy',
] as const;
const HANDOVER_STATUSES = ['Submitted', 'Confirmed', 'Discrepancy'] as const;
const CHALLAN_ITEM_CATEGORIES = [
  'Tuition', 'Lab', 'Library', 'Technology', 'Sports', 'Fine', 'Arrears', 'Other',
] as const;
const FINE_CATEGORIES = [
  'Late Fee', 'Library Overdue', 'Lab Equipment Damage', 'Disciplinary',
  'Uniform/ID Card',
] as const;
const FINE_STATUSES = ['Unpaid', 'Paid', 'Waived'] as const;
const FEEDBACK_CATEGORIES = [
  'Academic Support', 'Facilities & Lab', 'Fee & Scholarship Query',
  'Wellbeing & Counseling', 'General Suggestion',
] as const;
const FEEDBACK_CONFIDENTIALITIES = ['Admin Only', 'Admin & Class Teacher'] as const;
const FEEDBACK_STATUSES = ['Submitted', 'Under Review', 'Resolved'] as const;
const ANNOUNCEMENT_AUDIENCES = ['All', 'Teachers', 'Students', 'Class'] as const;
const ANNOUNCEMENT_STATUSES = ['Draft', 'Scheduled', 'Published', 'Archived'] as const;
const NOTIFICATION_CATEGORIES = [
  'Announcement', 'Marks', 'Finance', 'Attendance', 'Security', 'Feedback',
] as const;
const ENROLLMENT_ACTIONS = [
  'Initial Admission', 'Promotion', 'Section Transfer', 'Class Transfer',
] as const;
const ACADEMIC_YEAR_STATUSES = ['Active', 'Upcoming', 'Archived'] as const;
const ENTITY_STATUSES = ['Active', 'Archived'] as const;
const FEE_FREQUENCIES = ['Monthly', 'Term', 'Annual'] as const;
const EVALUATION_CATEGORIES = [
  'Academic Progress', 'Strengths & Growth', 'Participation',
  'Classroom Observation',
] as const;

const FINANCIAL_COLUMNS = [
  ['fee_structures', 'tuition_fee'],
  ['fee_structures', 'laboratory_fee'],
  ['fee_structures', 'library_fee'],
  ['fee_structures', 'technology_fee'],
  ['fee_structures', 'sports_fee'],
  ['fee_challans', 'discount_amount'],
  ['challan_items', 'amount'],
  ['cash_handovers', 'amount_collected'],
  ['cash_handovers', 'amount_handed_over'],
  ['payments', 'amount'],
  ['fines', 'amount'],
] as const;

export class ImportValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportValidationError';
  }
}

export interface PgQueryResult {
  rows: Record<string, unknown>[];
  rowCount: number | null;
}

export interface PgClientLike {
  connect(): Promise<void>;
  query(text: string, values?: unknown[]): Promise<PgQueryResult>;
  end(): Promise<void>;
}

export interface MigrationPlan {
  sourceSha256: string;
  importTimestamp: string;
  rows: Record<TableName, DbRow[]>;
  counts: Record<TableName, number>;
  paymentHandoverLinks: { paymentId: string; handoverId: string }[];
  financialTotals: Record<string, string>;
}

export interface RunImporterOptions {
  sourceFile: string;
  apply?: boolean;
  databaseUrl?: string;
  now?: Date;
  clientFactory?: (connectionString: string) => PgClientLike;
  log?: (message: string) => void;
}

export interface PreflightCheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface PreflightReport {
  checks: PreflightCheckResult[];
  counts?: Record<TableName, number>;
  passed: boolean;
}

function fail(pathName: string, reason: string): never {
  throw new ImportValidationError(`${pathName}: ${reason}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objectAt(value: unknown, pathName: string): Record<string, unknown> {
  if (!isRecord(value)) fail(pathName, 'must be an object');
  return value;
}

function arrayAt(value: unknown, pathName: string): unknown[] {
  if (!Array.isArray(value)) fail(pathName, 'must be an array');
  return value;
}

function assertKnownFields(
  value: Record<string, unknown>,
  allowed: readonly string[],
  pathName: string
): void {
  const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
  if (unexpected) fail(`${pathName}.${unexpected}`, 'has no migration mapping');
}

function text(value: unknown, pathName: string, nonEmpty = false): string {
  if (typeof value !== 'string') fail(pathName, 'must be a string');
  if (nonEmpty && value.trim().length === 0) fail(pathName, 'must not be empty');
  return value;
}

function idText(value: unknown, pathName: string): string {
  const result = text(value, pathName, true);
  if (result !== result.trim()) fail(pathName, 'must not contain leading or trailing whitespace');
  return result;
}

function optionalText(value: unknown, pathName: string): string | null {
  if (value === undefined || value === null) return null;
  return text(value, pathName);
}

function booleanValue(value: unknown, pathName: string): boolean {
  if (typeof value !== 'boolean') fail(pathName, 'must be a boolean');
  return value;
}

function numberValue(value: unknown, pathName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(pathName, 'must be a finite number');
  }
  return value;
}

function integerValue(value: unknown, pathName: string): number {
  const number = numberValue(value, pathName);
  if (!Number.isInteger(number)) fail(pathName, 'must be an integer');
  return number;
}

function enumValue(
  value: unknown,
  allowed: readonly string[],
  pathName: string
): string {
  const result = text(value, pathName, true);
  if (!allowed.includes(result)) fail(pathName, 'has an unsupported value');
  return result;
}

function dateValue(value: unknown, pathName: string): string {
  const result = text(value, pathName, true);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(result);
  if (!match) fail(pathName, 'must use YYYY-MM-DD format');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    fail(pathName, 'is not a valid calendar date');
  }
  return result;
}

function timestampValue(value: unknown, pathName: string): string {
  const source = text(value, pathName, true);
  const parsed = new Date(source);
  if (!Number.isFinite(parsed.getTime())) fail(pathName, 'must be a valid timestamp');
  return parsed.toISOString();
}

function nullableTimestamp(value: unknown, pathName: string): string | null {
  if (value === undefined || value === null) return null;
  return timestampValue(value, pathName);
}

function epochTimestamp(value: unknown, pathName: string): string | null {
  if (value === undefined || value === null) return null;
  const epoch = numberValue(value, pathName);
  const parsed = new Date(epoch);
  if (!Number.isFinite(parsed.getTime())) fail(pathName, 'is outside the timestamp range');
  return parsed.toISOString();
}

export function normalizeEmptyForeignKey(
  table: string,
  column: string,
  value: unknown
): unknown {
  if (value === '' && NULLABLE_FOREIGN_KEYS.has(`${table}.${column}`)) return null;
  return value;
}

function nullableForeignKey(
  table: string,
  column: string,
  value: unknown,
  pathName: string
): string | null {
  const normalized = normalizeEmptyForeignKey(table, column, value);
  if (normalized === undefined || normalized === null) return null;
  return idText(normalized, pathName);
}

function validateIdKeys(
  value: unknown,
  pathName: string,
  expectedKeys: readonly string[]
): Record<string, unknown> {
  const row = objectAt(value, pathName);
  assertKnownFields(row, expectedKeys, pathName);
  return row;
}

function makeRows(): Record<TableName, DbRow[]> {
  const rows = {} as Record<TableName, DbRow[]>;
  for (const table of TABLE_NAMES) rows[table] = [];
  return rows;
}

function appendRow(
  rows: Record<TableName, DbRow[]>,
  table: TableName,
  row: DbRow,
  pathName: string
): void {
  const expected = TABLE_COLUMNS[table] as readonly string[];
  const keys = Object.keys(row);
  if (
    keys.length !== expected.length ||
    expected.some((column) => !Object.prototype.hasOwnProperty.call(row, column))
  ) {
    fail(pathName, `does not map exactly to ${table}`);
  }
  rows[table].push(row);
}

function decimalParts(value: number): { units: bigint; scale: number } {
  const source = String(value).toLowerCase();
  const [mantissa, exponentText] = source.split('e');
  const exponent = exponentText === undefined ? 0 : Number(exponentText);
  const negative = mantissa.startsWith('-');
  const unsigned = negative ? mantissa.slice(1) : mantissa;
  const [whole, fraction = ''] = unsigned.split('.');
  let digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, '');
  let scale = fraction.length - exponent;
  if (scale < 0) {
    digits += '0'.repeat(-scale);
    scale = 0;
  }
  let units = BigInt(digits || '0');
  if (negative) units = -units;
  return { units, scale };
}

function canonicalDecimal(value: string): string {
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) {
    throw new ImportValidationError('Database returned an invalid numeric total.');
  }
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ''] = unsigned.split('.');
  const trimmedFraction = fraction.replace(/0+$/, '');
  const result = trimmedFraction ? `${whole}.${trimmedFraction}` : whole;
  if (/^0(?:\.0*)?$/.test(result)) return '0';
  return negative ? `-${result}` : result;
}

function sumNumbers(values: number[]): string {
  let units = 0n;
  let scale = 0;
  for (const value of values) {
    const part = decimalParts(value);
    if (part.scale > scale) {
      units *= 10n ** BigInt(part.scale - scale);
      scale = part.scale;
    }
    units += part.units * 10n ** BigInt(scale - part.scale);
  }
  const negative = units < 0n;
  let digits = (negative ? -units : units).toString();
  if (scale > 0) {
    digits = digits.padStart(scale + 1, '0');
    const split = digits.length - scale;
    const fraction = digits.slice(split).replace(/0+$/, '');
    digits = fraction ? `${digits.slice(0, split)}.${fraction}` : digits.slice(0, split);
  }
  if (digits === '0' || /^0\.0*$/.test(digits)) return '0';
  return negative ? `-${digits}` : digits;
}

function keyOf(values: unknown[]): string {
  return JSON.stringify(values);
}

function checkUnique(
  rows: DbRow[],
  table: TableName,
  columns: readonly string[],
  options: { lowerColumns?: readonly string[]; where?: (row: DbRow) => boolean } = {}
): void {
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    if (options.where && !options.where(row)) return;
    const values = columns.map((column) => {
      const value = row[column];
      return options.lowerColumns?.includes(column) && typeof value === 'string'
        ? value.toLowerCase()
        : value;
    });
    if (values.some((value) => value === null || value === undefined)) return;
    const key = keyOf(values);
    if (seen.has(key)) fail(`${table}[${index}]`, `duplicates a unique key on ${columns.join(', ')}`);
    seen.add(key);
  });
}

function assertReference(
  pathName: string,
  value: DbValue,
  target: Set<string>,
  optional = false
): void {
  if (value === null && optional) return;
  if (typeof value !== 'string' || !target.has(value)) {
    fail(pathName, 'references a missing record');
  }
}

function idSet(rows: DbRow[], column = 'id'): Set<string> {
  return new Set(rows.map((row) => String(row[column])));
}

function compositeSet(rows: DbRow[], columns: readonly string[]): Set<string> {
  return new Set(rows.map((row) => keyOf(columns.map((column) => row[column]))));
}

function verifyRelationships(rows: Record<TableName, DbRow[]>): void {
  const ids = (table: TableName, column = 'id') => idSet(rows[table], column);
  const years = ids('academic_years');
  const users = ids('users');
  const teachers = ids('teacher_profiles', 'user_id');
  const students = ids('student_profiles', 'user_id');
  const classes = ids('classes');
  const sections = ids('sections');
  const subjects = ids('subjects');
  const terms = ids('academic_terms');
  const assessments = ids('assessments');
  const challans = ids('fee_challans');
  const feeStructures = ids('fee_structures');
  const handovers = ids('cash_handovers');
  const announcements = ids('announcements');
  const sectionClass = compositeSet(rows.sections, ['id', 'class_id']);
  const classYear = compositeSet(rows.classes, ['id', 'academic_year_id']);
  const termYear = compositeSet(rows.academic_terms, ['id', 'academic_year_id']);
  const challanStudent = compositeSet(rows.fee_challans, ['id', 'student_id']);
  const feeStructureClass = compositeSet(rows.fee_structures, ['id', 'class_id']);
  const attendanceStudent = compositeSet(rows.attendance_records, ['id', 'student_id']);
  const school = rows.schools[0];

  assertReference('schools.current_academic_year_id', school.current_academic_year_id, years, true);
  rows.academic_terms.forEach((row, i) =>
    assertReference(`academic_terms[${i}].academic_year_id`, row.academic_year_id, years)
  );
  rows.user_credentials.forEach((row, i) =>
    assertReference(`user_credentials[${i}].user_id`, row.user_id, users)
  );
  for (const table of ['user_permissions', 'user_module_access'] as const) {
    rows[table].forEach((row, i) =>
      assertReference(`${table}[${i}].user_id`, row.user_id, users)
    );
  }
  rows.classes.forEach((row, i) =>
    assertReference(`classes[${i}].academic_year_id`, row.academic_year_id, years, true)
  );
  rows.sections.forEach((row, i) => {
    assertReference(`sections[${i}].class_id`, row.class_id, classes);
    assertReference(`sections[${i}].class_teacher_id`, row.class_teacher_id, teachers, true);
  });
  rows.teacher_profiles.forEach((row, i) => {
    assertReference(`teacher_profiles[${i}].user_id`, row.user_id, users);
    const sourceUser = rows.users.find((user) => user.id === row.user_id);
    if (sourceUser?.role !== 'Teacher') {
      fail(`teacher_profiles[${i}].user_id`, 'does not identify a Teacher account');
    }
  });
  rows.student_profiles.forEach((row, i) => {
    assertReference(`student_profiles[${i}].user_id`, row.user_id, users);
    const sourceUser = rows.users.find((user) => user.id === row.user_id);
    if (sourceUser?.role !== 'Student') {
      fail(`student_profiles[${i}].user_id`, 'does not identify a Student account');
    }
    if (!sectionClass.has(keyOf([row.section_id, row.class_id]))) {
      fail(`student_profiles[${i}].section_id`, 'does not match its class');
    }
  });
  rows.teacher_assignments.forEach((row, i) => {
    assertReference(`teacher_assignments[${i}].teacher_id`, row.teacher_id, teachers);
    assertReference(`teacher_assignments[${i}].class_id`, row.class_id, classes);
    assertReference(`teacher_assignments[${i}].section_id`, row.section_id, sections);
    assertReference(`teacher_assignments[${i}].subject_id`, row.subject_id, subjects);
    assertReference(`teacher_assignments[${i}].academic_year_id`, row.academic_year_id, years, true);
    if (
      row.academic_year_id !== null &&
      !classYear.has(keyOf([row.class_id, row.academic_year_id]))
    ) {
      fail(`teacher_assignments[${i}].academic_year_id`, 'does not match its class');
    }
    if (!sectionClass.has(keyOf([row.section_id, row.class_id]))) {
      fail(`teacher_assignments[${i}].section_id`, 'does not match its class');
    }
  });
  rows.enrollment_history.forEach((row, i) => {
    assertReference(`enrollment_history[${i}].student_id`, row.student_id, students);
    assertReference(`enrollment_history[${i}].academic_year_id`, row.academic_year_id, years, true);
    assertReference(`enrollment_history[${i}].recorded_by`, row.recorded_by, users);
    if (!sectionClass.has(keyOf([row.to_section_id, row.to_class_id]))) {
      fail(`enrollment_history[${i}].to_section_id`, 'does not match its class');
    }
    if (
      row.from_section_id !== null &&
      !sectionClass.has(keyOf([row.from_section_id, row.from_class_id]))
    ) {
      fail(`enrollment_history[${i}].from_section_id`, 'does not match its class');
    }
  });
  rows.attendance_records.forEach((row, i) => {
    assertReference(`attendance_records[${i}].student_id`, row.student_id, students);
    assertReference(`attendance_records[${i}].recorded_by`, row.recorded_by, users);
    if (!sectionClass.has(keyOf([row.section_id, row.class_id]))) {
      fail(`attendance_records[${i}].section_id`, 'does not match its class');
    }
  });
  rows.attendance_amendments.forEach((row, i) => {
    assertReference(`attendance_amendments[${i}].student_id`, row.student_id, students);
    assertReference(`attendance_amendments[${i}].amended_by`, row.amended_by, users);
    if (!attendanceStudent.has(keyOf([row.attendance_record_id, row.student_id]))) {
      fail(`attendance_amendments[${i}].attendance_record_id`, 'does not match its student');
    }
  });
  rows.assessments.forEach((row, i) => {
    assertReference(`assessments[${i}].term_id`, row.term_id, terms);
    assertReference(`assessments[${i}].class_id`, row.class_id, classes);
    assertReference(`assessments[${i}].section_id`, row.section_id, sections);
    assertReference(`assessments[${i}].subject_id`, row.subject_id, subjects);
    assertReference(`assessments[${i}].academic_year_id`, row.academic_year_id, years, true);
    assertReference(`assessments[${i}].created_by`, row.created_by, users);
    assertReference(`assessments[${i}].approved_by`, row.approved_by, users, true);
    if (!sectionClass.has(keyOf([row.section_id, row.class_id]))) {
      fail(`assessments[${i}].section_id`, 'does not match its class');
    }
    if (
      row.academic_year_id !== null &&
      (!termYear.has(keyOf([row.term_id, row.academic_year_id])) ||
        !classYear.has(keyOf([row.class_id, row.academic_year_id])))
    ) {
      fail(`assessments[${i}].academic_year_id`, 'does not match its term and class');
    }
  });
  rows.student_marks.forEach((row, i) => {
    assertReference(`student_marks[${i}].assessment_id`, row.assessment_id, assessments);
    assertReference(`student_marks[${i}].student_id`, row.student_id, students);
    assertReference(`student_marks[${i}].updated_by`, row.updated_by, users);
    const assessment = rows.assessments.find((entry) => entry.id === row.assessment_id);
    if (!assessment || Number(row.obtained_marks) > Number(assessment.max_marks)) {
      fail(`student_marks[${i}].obtained_marks`, 'exceeds the assessment maximum');
    }
  });
  rows.student_evaluations.forEach((row, i) => {
    assertReference(`student_evaluations[${i}].student_id`, row.student_id, students);
    assertReference(`student_evaluations[${i}].teacher_id`, row.teacher_id, teachers);
    assertReference(`student_evaluations[${i}].subject_id`, row.subject_id, subjects, true);
  });
  rows.fee_structures.forEach((row, i) => {
    assertReference(`fee_structures[${i}].class_id`, row.class_id, classes);
    assertReference(`fee_structures[${i}].academic_year_id`, row.academic_year_id, years, true);
    if (
      row.academic_year_id !== null &&
      !classYear.has(keyOf([row.class_id, row.academic_year_id]))
    ) {
      fail(`fee_structures[${i}].academic_year_id`, 'does not match its class');
    }
  });
  rows.fee_challans.forEach((row, i) => {
    assertReference(`fee_challans[${i}].student_id`, row.student_id, students);
    assertReference(`fee_challans[${i}].created_by`, row.created_by, users);
    if (!sectionClass.has(keyOf([row.section_id, row.class_id]))) {
      fail(`fee_challans[${i}].section_id`, 'does not match its class');
    }
    if (!feeStructureClass.has(keyOf([row.fee_structure_id, row.class_id]))) {
      fail(`fee_challans[${i}].fee_structure_id`, 'does not match its class');
    }
  });
  rows.challan_items.forEach((row, i) =>
    assertReference(`challan_items[${i}].challan_id`, row.challan_id, challans)
  );
  rows.cash_handovers.forEach((row, i) => {
    assertReference(`cash_handovers[${i}].teacher_id`, row.teacher_id, teachers);
    assertReference(`cash_handovers[${i}].submitted_by`, row.submitted_by, users);
    assertReference(`cash_handovers[${i}].confirmed_by`, row.confirmed_by, users, true);
  });
  rows.payments.forEach((row, i) => {
    if (!challanStudent.has(keyOf([row.challan_id, row.student_id]))) {
      fail(`payments[${i}].challan_id`, 'does not match its student');
    }
    assertReference(`payments[${i}].recorded_by`, row.recorded_by, users);
    assertReference(`payments[${i}].collected_by`, row.collected_by, users, true);
    assertReference(`payments[${i}].cash_handover_id`, row.cash_handover_id, handovers, true);
    assertReference(`payments[${i}].verified_by`, row.verified_by, users, true);
  });
  rows.cash_handover_payments.forEach((row, i) => {
    assertReference(`cash_handover_payments[${i}].payment_id`, row.payment_id, ids('payments'));
    assertReference(`cash_handover_payments[${i}].handover_id`, row.handover_id, handovers);
  });
  rows.cash_handover_history.forEach((row, i) => {
    assertReference(`cash_handover_history[${i}].handover_id`, row.handover_id, handovers);
    assertReference(`cash_handover_history[${i}].actor_id`, row.actor_id, users);
  });
  rows.fines.forEach((row, i) => {
    assertReference(`fines[${i}].student_id`, row.student_id, students);
    assertReference(`fines[${i}].challan_id`, row.challan_id, challans, true);
    assertReference(`fines[${i}].waived_by`, row.waived_by, users, true);
    assertReference(`fines[${i}].created_by`, row.created_by, users);
  });
  rows.feedback_submissions.forEach((row, i) =>
    assertReference(`feedback_submissions[${i}].submitted_by`, row.submitted_by, users)
  );
  rows.announcements.forEach((row, i) => {
    assertReference(`announcements[${i}].target_class_id`, row.target_class_id, classes, true);
    assertReference(`announcements[${i}].target_section_id`, row.target_section_id, sections, true);
    assertReference(`announcements[${i}].author_id`, row.author_id, users);
    if (
      row.target_section_id !== null &&
      !sectionClass.has(keyOf([row.target_section_id, row.target_class_id]))
    ) {
      fail(`announcements[${i}].target_section_id`, 'does not match its class');
    }
  });
  rows.announcement_reads.forEach((row, i) => {
    assertReference(`announcement_reads[${i}].announcement_id`, row.announcement_id, announcements);
    assertReference(`announcement_reads[${i}].user_id`, row.user_id, users);
  });
  rows.notifications.forEach((row, i) =>
    assertReference(`notifications[${i}].user_id`, row.user_id, users)
  );
}

function validateUniqueConstraints(rows: Record<TableName, DbRow[]>): void {
  const primaryKeys = Object.entries(PRIMARY_KEY_COLUMNS) as [TableName, readonly string[]][];
  for (const [table, columns] of primaryKeys) checkUnique(rows[table], table, columns);
  if (rows.schools.length > 1) fail('erp.schoolSettings', 'schema permits only one school row');
  checkUnique(rows.schools, 'schools', ['code']);
  checkUnique(rows.academic_years, 'academic_years', ['name']);
  checkUnique(rows.academic_terms, 'academic_terms', ['academic_year_id', 'name']);
  checkUnique(rows.users, 'users', ['email'], { lowerColumns: ['email'] });
  checkUnique(rows.users, 'users', ['username'], { lowerColumns: ['username'] });
  checkUnique(rows.classes, 'classes', ['name'], { lowerColumns: ['name'] });
  checkUnique(rows.sections, 'sections', ['class_id', 'name'], { lowerColumns: ['name'] });
  checkUnique(rows.subjects, 'subjects', ['code'], { lowerColumns: ['code'] });
  checkUnique(rows.teacher_profiles, 'teacher_profiles', ['employee_id'], {
    lowerColumns: ['employee_id'],
  });
  checkUnique(rows.student_profiles, 'student_profiles', ['admission_no'], {
    lowerColumns: ['admission_no'],
  });
  checkUnique(rows.teacher_assignments, 'teacher_assignments', [
    'class_id', 'section_id', 'subject_id',
  ]);
  checkUnique(rows.attendance_records, 'attendance_records', [
    'student_id', 'class_id', 'section_id', 'attendance_date',
  ]);
  checkUnique(rows.student_marks, 'student_marks', ['assessment_id', 'student_id']);
  checkUnique(rows.fee_challans, 'fee_challans', ['challan_no']);
  checkUnique(
    rows.fee_challans,
    'fee_challans',
    ['student_id', 'fee_period'],
    {
      lowerColumns: ['fee_period'],
      where: (row) => row.status !== 'Cancelled',
    }
  );
  checkUnique(rows.cash_handovers, 'cash_handovers', ['idempotency_key']);
  checkUnique(rows.payments, 'payments', ['receipt_no']);
  checkUnique(rows.payments, 'payments', ['idempotency_key']);
  checkUnique(
    rows.payments,
    'payments',
    ['reference_no'],
    {
      lowerColumns: ['reference_no'],
      where: (row) => row.verification_status !== 'Rejected',
    }
  );
  checkUnique(rows.cash_handover_payments, 'cash_handover_payments', ['payment_id']);
}

function validateBusinessChecks(rows: Record<TableName, DbRow[]>): void {
  rows.academic_years.forEach((row, i) => {
    if (String(row.end_date) < String(row.start_date)) {
      fail(`academic_years[${i}].end_date`, 'must not precede start_date');
    }
  });
  rows.academic_terms.forEach((row, i) => {
    if (String(row.end_date) < String(row.start_date)) {
      fail(`academic_terms[${i}].end_date`, 'must not precede start_date');
    }
  });
  rows.classes.forEach((row, i) => {
    if (Number(row.grade_level) <= 0 || Number(row.capacity) < 0) {
      fail(`classes[${i}]`, 'does not satisfy the grade/capacity constraints');
    }
  });
  rows.sections.forEach((row, i) => {
    if (Number(row.capacity) < 0) fail(`sections[${i}].capacity`, 'must be non-negative');
  });
  rows.subjects.forEach((row, i) => {
    if (
      Number(row.max_marks) <= 0 ||
      Number(row.pass_marks) < 0 ||
      Number(row.pass_marks) > Number(row.max_marks)
    ) {
      fail(`subjects[${i}]`, 'does not satisfy the marks constraints');
    }
  });
  rows.assessments.forEach((row, i) => {
    if (
      Number(row.max_marks) <= 0 ||
      Number(row.pass_marks) < 0 ||
      Number(row.pass_marks) > Number(row.max_marks) ||
      Number(row.weightage_percent) < 0 ||
      Number(row.weightage_percent) > 100
    ) {
      fail(`assessments[${i}]`, 'does not satisfy the marks/weightage constraints');
    }
    if ((row.approved_by === null) !== (row.approved_at === null)) {
      fail(`assessments[${i}]`, 'approvedBy and approvedAt must both be set or absent');
    }
  });
  rows.fee_structures.forEach((row, i) => {
    for (const column of [
      'tuition_fee', 'laboratory_fee', 'library_fee', 'technology_fee', 'sports_fee',
    ]) {
      if (Number(row[column]) < 0) fail(`fee_structures[${i}].${column}`, 'must be non-negative');
    }
  });
  rows.fee_challans.forEach((row, i) => {
    if (Number(row.discount_amount) < 0) {
      fail(`fee_challans[${i}].discount_amount`, 'must be non-negative');
    }
  });
  rows.challan_items.forEach((row, i) => {
    if (Number(row.amount) < 0) fail(`challan_items[${i}].amount`, 'must be non-negative');
  });
  rows.payments.forEach((row, i) => {
    if (Number(row.amount) <= 0) fail(`payments[${i}].amount`, 'must be positive');
    if (row.cash_handover_id !== null && row.collection_source !== 'Teacher') {
      fail(`payments[${i}].cash_handover_id`, 'requires Teacher collection source');
    }
    const status = row.verification_status;
    const hasVerifier = row.verified_by !== null && row.verified_at !== null;
    const hasNoVerifier = row.verified_by === null && row.verified_at === null;
    if (
      (status === null || status === 'Awaiting Verification') && !hasNoVerifier
    ) {
      fail(`payments[${i}]`, 'verification metadata is invalid for its status');
    }
    if (status === 'Rejected' && !hasVerifier) {
      fail(`payments[${i}]`, 'rejected payments require verification metadata');
    }
    if (
      status === 'Confirmed' &&
      !hasVerifier &&
      !(hasNoVerifier && (row.collection_source === 'School Office' || row.collection_source === 'Teacher'))
    ) {
      fail(`payments[${i}]`, 'confirmed payment requires valid verification metadata');
    }
  });
  rows.cash_handovers.forEach((row, i) => {
    if (Number(row.amount_collected) < 0 || Number(row.amount_handed_over) < 0) {
      fail(`cash_handovers[${i}]`, 'amounts must be non-negative');
    }
    if ((row.confirmed_by === null) !== (row.confirmed_at === null)) {
      fail(`cash_handovers[${i}]`, 'confirmedBy and confirmedAt must both be set or absent');
    }
  });
  rows.fines.forEach((row, i) => {
    if (Number(row.amount) <= 0) fail(`fines[${i}].amount`, 'must be positive');
    if ((row.status === 'Waived') !== (row.waived_by !== null)) {
      fail(`fines[${i}]`, 'waived status and waivedBy must agree');
    }
  });
  rows.feedback_submissions.forEach((row, i) => {
    if ((row.responded_by_name === null) !== (row.responded_at === null)) {
      fail(`feedback_submissions[${i}]`, 'response name and timestamp must both be set or absent');
    }
  });
  rows.announcements.forEach((row, i) => {
    if (row.target_section_id !== null && row.target_class_id === null) {
      fail(`announcements[${i}]`, 'a target section requires a target class');
    }
    if (row.expiry_date !== null && String(row.expiry_date) < String(row.publish_date)) {
      fail(`announcements[${i}].expiry_date`, 'must not precede publish_date');
    }
  });
}

function addRow(
  rows: Record<TableName, DbRow[]>,
  table: TableName,
  row: DbRow,
  pathName: string
): void {
  appendRow(rows, table, row, pathName);
}

function buildRows(
  data: unknown,
  importTimestamp: string
): Omit<MigrationPlan, 'sourceSha256'> {
  const root = objectAt(data, 'root');
  assertKnownFields(root, ['erp', 'credentials', 'signupLinks'], 'root');
  const erp = objectAt(root.erp, 'erp');
  assertKnownFields(erp, [...ENTITY_ARRAYS, 'schoolSettings', 'adminDashboardSummary'], 'erp');
  const rows = makeRows();
  const settings = objectAt(erp.schoolSettings, 'erp.schoolSettings');
  assertKnownFields(settings, [
    'id', 'name', 'code', 'motto', 'email', 'phone', 'address', 'timezone',
    'currency', 'currentAcademicYearId', 'allowDecimalMarks',
    'approvedLeaveCountsAsPresent', 'teacherCanViewFeeStatus',
    'teacherFeeCollectionEnabled', 'attendanceEditWindowDays', 'bankName',
    'bankAccountTitle', 'bankAccountNo', 'updatedAt',
  ], 'erp.schoolSettings');
  const settingsUpdatedAt = settings.updatedAt === ''
    ? importTimestamp
    : timestampValue(settings.updatedAt, 'erp.schoolSettings.updatedAt');
  addRow(rows, 'schools', {
    id: idText(settings.id, 'erp.schoolSettings.id'),
    name: text(settings.name, 'erp.schoolSettings.name'),
    code: text(settings.code, 'erp.schoolSettings.code'),
    motto: text(settings.motto, 'erp.schoolSettings.motto'),
    email: text(settings.email, 'erp.schoolSettings.email'),
    phone: text(settings.phone, 'erp.schoolSettings.phone'),
    address: text(settings.address, 'erp.schoolSettings.address'),
    timezone: text(settings.timezone, 'erp.schoolSettings.timezone', true),
    currency: text(settings.currency, 'erp.schoolSettings.currency', true),
    current_academic_year_id: nullableForeignKey(
      'schools', 'current_academic_year_id', settings.currentAcademicYearId,
      'erp.schoolSettings.currentAcademicYearId'
    ),
    allow_decimal_marks: booleanValue(settings.allowDecimalMarks, 'erp.schoolSettings.allowDecimalMarks'),
    approved_leave_counts_as_present: booleanValue(
      settings.approvedLeaveCountsAsPresent,
      'erp.schoolSettings.approvedLeaveCountsAsPresent'
    ),
    teacher_can_view_fee_status: booleanValue(
      settings.teacherCanViewFeeStatus,
      'erp.schoolSettings.teacherCanViewFeeStatus'
    ),
    teacher_fee_collection_enabled: booleanValue(
      settings.teacherFeeCollectionEnabled,
      'erp.schoolSettings.teacherFeeCollectionEnabled'
    ),
    attendance_edit_window_days: integerValue(
      settings.attendanceEditWindowDays,
      'erp.schoolSettings.attendanceEditWindowDays'
    ),
    bank_name: text(settings.bankName, 'erp.schoolSettings.bankName'),
    bank_account_title: text(settings.bankAccountTitle, 'erp.schoolSettings.bankAccountTitle'),
    bank_account_no: text(settings.bankAccountNo, 'erp.schoolSettings.bankAccountNo'),
    updated_at: settingsUpdatedAt,
  }, 'erp.schoolSettings');

  const sourceArrays: Record<(typeof ENTITY_ARRAYS)[number], unknown[]> = {} as Record<
    (typeof ENTITY_ARRAYS)[number],
    unknown[]
  >;
  for (const collection of ENTITY_ARRAYS) {
    sourceArrays[collection] = arrayAt(erp[collection], `erp.${collection}`);
  }

  sourceArrays.academicYears.forEach((item, i) => {
    const p = `erp.academicYears[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'name', 'startDate', 'endDate', 'isCurrent', 'status',
    ]);
    addRow(rows, 'academic_years', {
      id: idText(row.id, `${p}.id`),
      name: text(row.name, `${p}.name`, true),
      start_date: dateValue(row.startDate, `${p}.startDate`),
      end_date: dateValue(row.endDate, `${p}.endDate`),
      is_current: booleanValue(row.isCurrent, `${p}.isCurrent`),
      status: enumValue(row.status, ACADEMIC_YEAR_STATUSES, `${p}.status`),
    }, p);
  });

  sourceArrays.academicTerms.forEach((item, i) => {
    const p = `erp.academicTerms[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'academicYearId', 'name', 'startDate', 'endDate', 'isActive',
    ]);
    addRow(rows, 'academic_terms', {
      id: idText(row.id, `${p}.id`),
      academic_year_id: idText(row.academicYearId, `${p}.academicYearId`),
      name: text(row.name, `${p}.name`, true),
      start_date: dateValue(row.startDate, `${p}.startDate`),
      end_date: dateValue(row.endDate, `${p}.endDate`),
      is_active: booleanValue(row.isActive, `${p}.isActive`),
    }, p);
  });

  sourceArrays.users.forEach((item, i) => {
    const p = `erp.users[${i}]`;
    const row = validateIdKeys(item, p, [
      'emailVerifiedAt', 'id', 'email', 'username', 'fullName', 'role', 'status',
      'phone', 'lastLoginAt', 'createdAt', 'updatedAt', 'permissions',
      'moduleAccess',
    ]);
    const userId = idText(row.id, `${p}.id`);
    addRow(rows, 'users', {
      id: userId,
      email: text(row.email, `${p}.email`, true),
      username: text(row.username, `${p}.username`, true),
      full_name: text(row.fullName, `${p}.fullName`, true),
      role: enumValue(row.role, ROLES, `${p}.role`),
      status: enumValue(row.status, USER_STATUSES, `${p}.status`),
      phone: text(row.phone, `${p}.phone`),
      email_verified_at: nullableTimestamp(row.emailVerifiedAt, `${p}.emailVerifiedAt`),
      last_login_at: nullableTimestamp(row.lastLoginAt, `${p}.lastLoginAt`),
      created_at: timestampValue(row.createdAt, `${p}.createdAt`),
      updated_at: timestampValue(row.updatedAt, `${p}.updatedAt`),
    }, p);
    if (row.permissions !== undefined) {
      arrayAt(row.permissions, `${p}.permissions`).forEach((permission, j) => {
        addRow(rows, 'user_permissions', {
          user_id: userId,
          permission: text(permission, `${p}.permissions[${j}]`, true),
        }, `${p}.permissions[${j}]`);
      });
    }
    if (row.moduleAccess !== undefined && row.moduleAccess !== null) {
      const access = objectAt(row.moduleAccess, `${p}.moduleAccess`);
      for (const [module, level] of Object.entries(access)) {
        if (!MODULES.includes(module as (typeof MODULES)[number])) {
          fail(`${p}.moduleAccess`, 'contains an unsupported module');
        }
        addRow(rows, 'user_module_access', {
          user_id: userId,
          module,
          access_level: enumValue(level, ['view', 'manage'], `${p}.moduleAccess.${module}`),
        }, `${p}.moduleAccess.${module}`);
      }
    }
  });

  sourceArrays.studentProfiles.forEach((item, i) => {
    const p = `erp.studentProfiles[${i}]`;
    const row = validateIdKeys(item, p, [
      'userId', 'admissionNo', 'rollNo', 'dateOfBirth', 'gender', 'bloodGroup',
      'classId', 'sectionId', 'admissionDate', 'address', 'guardianName',
      'guardianRelation', 'guardianPhone', 'guardianEmail', 'guardianOccupation',
      'medicalNotes',
    ]);
    addRow(rows, 'student_profiles', {
      user_id: idText(row.userId, `${p}.userId`),
      user_role: 'Student',
      admission_no: text(row.admissionNo, `${p}.admissionNo`, true),
      roll_no: text(row.rollNo, `${p}.rollNo`, true),
      date_of_birth: dateValue(row.dateOfBirth, `${p}.dateOfBirth`),
      gender: enumValue(row.gender, ['Male', 'Female', 'Other'], `${p}.gender`),
      blood_group: text(row.bloodGroup, `${p}.bloodGroup`),
      class_id: idText(row.classId, `${p}.classId`),
      section_id: idText(row.sectionId, `${p}.sectionId`),
      admission_date: dateValue(row.admissionDate, `${p}.admissionDate`),
      address: text(row.address, `${p}.address`),
      guardian_name: text(row.guardianName, `${p}.guardianName`, true),
      guardian_relation: text(row.guardianRelation, `${p}.guardianRelation`),
      guardian_phone: text(row.guardianPhone, `${p}.guardianPhone`, true),
      guardian_email: text(row.guardianEmail, `${p}.guardianEmail`),
      guardian_occupation: text(row.guardianOccupation, `${p}.guardianOccupation`),
      medical_notes: optionalText(row.medicalNotes, `${p}.medicalNotes`),
    }, p);
  });

  sourceArrays.teacherProfiles.forEach((item, i) => {
    const p = `erp.teacherProfiles[${i}]`;
    const row = validateIdKeys(item, p, [
      'userId', 'employeeId', 'department', 'qualification', 'specialization',
      'joiningDate', 'address', 'emergencyContact',
    ]);
    addRow(rows, 'teacher_profiles', {
      user_id: idText(row.userId, `${p}.userId`),
      user_role: 'Teacher',
      employee_id: text(row.employeeId, `${p}.employeeId`, true),
      department: text(row.department, `${p}.department`),
      qualification: text(row.qualification, `${p}.qualification`),
      specialization: text(row.specialization, `${p}.specialization`),
      joining_date: dateValue(row.joiningDate, `${p}.joiningDate`),
      address: text(row.address, `${p}.address`),
      emergency_contact: text(row.emergencyContact, `${p}.emergencyContact`),
    }, p);
  });

  sourceArrays.classes.forEach((item, i) => {
    const p = `erp.classes[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'name', 'gradeLevel', 'academicYearId', 'roomNumber', 'capacity',
      'status',
    ]);
    addRow(rows, 'classes', {
      id: idText(row.id, `${p}.id`),
      name: text(row.name, `${p}.name`, true),
      grade_level: integerValue(row.gradeLevel, `${p}.gradeLevel`),
      academic_year_id: nullableForeignKey(
        'classes', 'academic_year_id', row.academicYearId, `${p}.academicYearId`
      ),
      room_number: text(row.roomNumber, `${p}.roomNumber`),
      capacity: integerValue(row.capacity, `${p}.capacity`),
      status: enumValue(row.status, ENTITY_STATUSES, `${p}.status`),
    }, p);
  });

  sourceArrays.sections.forEach((item, i) => {
    const p = `erp.sections[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'classId', 'name', 'classTeacherId', 'capacity', 'room',
    ]);
    addRow(rows, 'sections', {
      id: idText(row.id, `${p}.id`),
      class_id: idText(row.classId, `${p}.classId`),
      name: text(row.name, `${p}.name`, true),
      class_teacher_id: nullableForeignKey(
        'sections', 'class_teacher_id', row.classTeacherId, `${p}.classTeacherId`
      ),
      capacity: integerValue(row.capacity, `${p}.capacity`),
      room: text(row.room, `${p}.room`),
    }, p);
  });

  sourceArrays.subjects.forEach((item, i) => {
    const p = `erp.subjects[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'code', 'name', 'department', 'maxMarks', 'passMarks', 'isElective',
      'status',
    ]);
    addRow(rows, 'subjects', {
      id: idText(row.id, `${p}.id`),
      code: text(row.code, `${p}.code`, true),
      name: text(row.name, `${p}.name`, true),
      department: text(row.department, `${p}.department`),
      max_marks: numberValue(row.maxMarks, `${p}.maxMarks`),
      pass_marks: numberValue(row.passMarks, `${p}.passMarks`),
      is_elective: booleanValue(row.isElective, `${p}.isElective`),
      status: enumValue(row.status, ENTITY_STATUSES, `${p}.status`),
    }, p);
  });

  sourceArrays.teacherAssignments.forEach((item, i) => {
    const p = `erp.teacherAssignments[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'teacherId', 'classId', 'sectionId', 'subjectId', 'academicYearId',
      'scheduleSlot',
    ]);
    addRow(rows, 'teacher_assignments', {
      id: idText(row.id, `${p}.id`),
      teacher_id: idText(row.teacherId, `${p}.teacherId`),
      class_id: idText(row.classId, `${p}.classId`),
      section_id: idText(row.sectionId, `${p}.sectionId`),
      subject_id: idText(row.subjectId, `${p}.subjectId`),
      academic_year_id: nullableForeignKey(
        'teacher_assignments', 'academic_year_id', row.academicYearId,
        `${p}.academicYearId`
      ),
      schedule_slot: text(row.scheduleSlot, `${p}.scheduleSlot`),
    }, p);
  });

  sourceArrays.enrollmentHistory.forEach((item, i) => {
    const p = `erp.enrollmentHistory[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'studentId', 'academicYearId', 'fromClassId', 'fromSectionId',
      'toClassId', 'toSectionId', 'actionType', 'notes', 'recordedBy',
      'recordedAt',
    ]);
    const fromClassId = nullableForeignKey(
      'enrollment_history', 'from_class_id', row.fromClassId, `${p}.fromClassId`
    );
    const fromSectionId = nullableForeignKey(
      'enrollment_history', 'from_section_id', row.fromSectionId, `${p}.fromSectionId`
    );
    if ((fromClassId === null) !== (fromSectionId === null)) {
      fail(p, 'fromClassId and fromSectionId must both be empty or both be present');
    }
    addRow(rows, 'enrollment_history', {
      id: idText(row.id, `${p}.id`),
      student_id: idText(row.studentId, `${p}.studentId`),
      academic_year_id: nullableForeignKey(
        'enrollment_history', 'academic_year_id', row.academicYearId,
        `${p}.academicYearId`
      ),
      from_class_id: fromClassId,
      from_section_id: fromSectionId,
      to_class_id: idText(row.toClassId, `${p}.toClassId`),
      to_section_id: idText(row.toSectionId, `${p}.toSectionId`),
      action_type: enumValue(row.actionType, ENROLLMENT_ACTIONS, `${p}.actionType`),
      notes: text(row.notes, `${p}.notes`),
      recorded_by: idText(row.recordedBy, `${p}.recordedBy`),
      recorded_at: timestampValue(row.recordedAt, `${p}.recordedAt`),
    }, p);
  });

  sourceArrays.attendanceRecords.forEach((item, i) => {
    const p = `erp.attendanceRecords[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'studentId', 'classId', 'sectionId', 'date', 'status',
      'sessionState', 'remarks', 'recordedBy', 'updatedAt',
    ]);
    addRow(rows, 'attendance_records', {
      id: idText(row.id, `${p}.id`),
      student_id: idText(row.studentId, `${p}.studentId`),
      class_id: idText(row.classId, `${p}.classId`),
      section_id: idText(row.sectionId, `${p}.sectionId`),
      attendance_date: dateValue(row.date, `${p}.date`),
      status: enumValue(row.status, ATTENDANCE_STATUSES, `${p}.status`),
      session_state: enumValue(row.sessionState, ATTENDANCE_STATES, `${p}.sessionState`),
      remarks: text(row.remarks, `${p}.remarks`),
      recorded_by: idText(row.recordedBy, `${p}.recordedBy`),
      updated_at: timestampValue(row.updatedAt, `${p}.updatedAt`),
    }, p);
  });

  sourceArrays.attendanceAmendments.forEach((item, i) => {
    const p = `erp.attendanceAmendments[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'attendanceRecordId', 'studentId', 'date', 'previousStatus',
      'newStatus', 'reason', 'amendedBy', 'amendedByName', 'amendedAt',
    ]);
    addRow(rows, 'attendance_amendments', {
      id: idText(row.id, `${p}.id`),
      attendance_record_id: idText(row.attendanceRecordId, `${p}.attendanceRecordId`),
      student_id: idText(row.studentId, `${p}.studentId`),
      amendment_date: dateValue(row.date, `${p}.date`),
      previous_status: enumValue(row.previousStatus, ATTENDANCE_STATUSES, `${p}.previousStatus`),
      new_status: enumValue(row.newStatus, ATTENDANCE_STATUSES, `${p}.newStatus`),
      reason: text(row.reason, `${p}.reason`, true),
      amended_by: idText(row.amendedBy, `${p}.amendedBy`),
      amended_by_name: text(row.amendedByName, `${p}.amendedByName`, true),
      amended_at: timestampValue(row.amendedAt, `${p}.amendedAt`),
    }, p);
  });

  sourceArrays.assessments.forEach((item, i) => {
    const p = `erp.assessments[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'title', 'type', 'academicYearId', 'termId', 'classId', 'sectionId',
      'subjectId', 'maxMarks', 'passMarks', 'weightagePercent', 'scheduledDate',
      'dueDate', 'instructions', 'workflowStatus', 'createdBy', 'approvedBy',
      'approvedAt',
    ]);
    const approvedBy = nullableForeignKey(
      'assessments', 'approved_by', row.approvedBy, `${p}.approvedBy`
    );
    const approvedAt = nullableTimestamp(row.approvedAt, `${p}.approvedAt`);
    if ((approvedBy === null) !== (approvedAt === null)) {
      fail(p, 'approvedBy and approvedAt must both be set or absent');
    }
    addRow(rows, 'assessments', {
      id: idText(row.id, `${p}.id`),
      title: text(row.title, `${p}.title`, true),
      type: enumValue(row.type, ASSESSMENT_TYPES, `${p}.type`),
      academic_year_id: nullableForeignKey(
        'assessments', 'academic_year_id', row.academicYearId,
        `${p}.academicYearId`
      ),
      term_id: idText(row.termId, `${p}.termId`),
      class_id: idText(row.classId, `${p}.classId`),
      section_id: idText(row.sectionId, `${p}.sectionId`),
      subject_id: idText(row.subjectId, `${p}.subjectId`),
      max_marks: numberValue(row.maxMarks, `${p}.maxMarks`),
      pass_marks: numberValue(row.passMarks, `${p}.passMarks`),
      weightage_percent: numberValue(row.weightagePercent, `${p}.weightagePercent`),
      scheduled_date: dateValue(row.scheduledDate, `${p}.scheduledDate`),
      due_date: dateValue(row.dueDate, `${p}.dueDate`),
      instructions: text(row.instructions, `${p}.instructions`),
      workflow_status: enumValue(row.workflowStatus, ASSESSMENT_STATUSES, `${p}.workflowStatus`),
      created_by: idText(row.createdBy, `${p}.createdBy`),
      approved_by: approvedBy,
      approved_at: approvedAt,
    }, p);
  });

  sourceArrays.studentMarks.forEach((item, i) => {
    const p = `erp.studentMarks[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'assessmentId', 'studentId', 'obtainedMarks', 'grade',
      'teacherRemarks', 'remarksVisibleToStudent', 'updatedBy', 'updatedAt',
    ]);
    addRow(rows, 'student_marks', {
      id: idText(row.id, `${p}.id`),
      assessment_id: idText(row.assessmentId, `${p}.assessmentId`),
      student_id: idText(row.studentId, `${p}.studentId`),
      obtained_marks: numberValue(row.obtainedMarks, `${p}.obtainedMarks`),
      grade: text(row.grade, `${p}.grade`),
      teacher_remarks: text(row.teacherRemarks, `${p}.teacherRemarks`),
      remarks_visible_to_student: booleanValue(
        row.remarksVisibleToStudent, `${p}.remarksVisibleToStudent`
      ),
      updated_by: idText(row.updatedBy, `${p}.updatedBy`),
      updated_at: timestampValue(row.updatedAt, `${p}.updatedAt`),
    }, p);
  });

  sourceArrays.studentEvaluations.forEach((item, i) => {
    const p = `erp.studentEvaluations[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'studentId', 'teacherId', 'subjectId', 'category', 'note',
      'strengths', 'improvementAreas', 'isVisibleToStudent', 'createdAt',
      'updatedAt',
    ]);
    addRow(rows, 'student_evaluations', {
      id: idText(row.id, `${p}.id`),
      student_id: idText(row.studentId, `${p}.studentId`),
      teacher_id: idText(row.teacherId, `${p}.teacherId`),
      subject_id: nullableForeignKey(
        'student_evaluations', 'subject_id', row.subjectId, `${p}.subjectId`
      ),
      category: enumValue(row.category, EVALUATION_CATEGORIES, `${p}.category`),
      note: text(row.note, `${p}.note`, true),
      strengths: text(row.strengths, `${p}.strengths`),
      improvement_areas: text(row.improvementAreas, `${p}.improvementAreas`),
      is_visible_to_student: booleanValue(
        row.isVisibleToStudent, `${p}.isVisibleToStudent`
      ),
      created_at: timestampValue(row.createdAt, `${p}.createdAt`),
      updated_at: timestampValue(row.updatedAt, `${p}.updatedAt`),
    }, p);
  });

  sourceArrays.feeStructures.forEach((item, i) => {
    const p = `erp.feeStructures[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'name', 'classId', 'academicYearId', 'frequency', 'tuitionFee',
      'laboratoryFee', 'libraryFee', 'technologyFee', 'sportsFee', 'status',
    ]);
    addRow(rows, 'fee_structures', {
      id: idText(row.id, `${p}.id`),
      name: text(row.name, `${p}.name`, true),
      class_id: idText(row.classId, `${p}.classId`),
      academic_year_id: nullableForeignKey(
        'fee_structures', 'academic_year_id', row.academicYearId,
        `${p}.academicYearId`
      ),
      frequency: enumValue(row.frequency, FEE_FREQUENCIES, `${p}.frequency`),
      tuition_fee: numberValue(row.tuitionFee, `${p}.tuitionFee`),
      laboratory_fee: numberValue(row.laboratoryFee, `${p}.laboratoryFee`),
      library_fee: numberValue(row.libraryFee, `${p}.libraryFee`),
      technology_fee: numberValue(row.technologyFee, `${p}.technologyFee`),
      sports_fee: numberValue(row.sportsFee, `${p}.sportsFee`),
      status: enumValue(row.status, ENTITY_STATUSES, `${p}.status`),
    }, p);
  });

  sourceArrays.feeChallans.forEach((item, i) => {
    const p = `erp.feeChallans[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'challanNo', 'studentId', 'classId', 'sectionId', 'feeStructureId',
      'feePeriod', 'issueDate', 'dueDate', 'items', 'discountAmount',
      'discountReason', 'status', 'paymentInstructions', 'createdBy', 'createdAt',
    ]);
    addRow(rows, 'fee_challans', {
      id: idText(row.id, `${p}.id`),
      challan_no: text(row.challanNo, `${p}.challanNo`, true),
      student_id: idText(row.studentId, `${p}.studentId`),
      class_id: idText(row.classId, `${p}.classId`),
      section_id: idText(row.sectionId, `${p}.sectionId`),
      fee_structure_id: idText(row.feeStructureId, `${p}.feeStructureId`),
      fee_period: text(row.feePeriod, `${p}.feePeriod`, true),
      issue_date: dateValue(row.issueDate, `${p}.issueDate`),
      due_date: dateValue(row.dueDate, `${p}.dueDate`),
      discount_amount: numberValue(row.discountAmount, `${p}.discountAmount`),
      discount_reason: text(row.discountReason, `${p}.discountReason`),
      status: enumValue(row.status, CHALLAN_STATUSES, `${p}.status`),
      payment_instructions: text(row.paymentInstructions, `${p}.paymentInstructions`),
      created_by: idText(row.createdBy, `${p}.createdBy`),
      created_at: timestampValue(row.createdAt, `${p}.createdAt`),
    }, p);
    arrayAt(row.items, `${p}.items`).forEach((itemValue, j) => {
      const childPath = `${p}.items[${j}]`;
      const child = validateIdKeys(itemValue, childPath, ['id', 'label', 'category', 'amount']);
      addRow(rows, 'challan_items', {
        id: idText(child.id, `${childPath}.id`),
        challan_id: idText(row.id, `${p}.id`),
        label: text(child.label, `${childPath}.label`, true),
        category: enumValue(child.category, CHALLAN_ITEM_CATEGORIES, `${childPath}.category`),
        amount: numberValue(child.amount, `${childPath}.amount`),
      }, childPath);
    });
  });

  const paymentLinksFromHandovers = new Map<string, string>();
  sourceArrays.cashHandovers.forEach((item, i) => {
    const p = `erp.cashHandovers[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'teacherId', 'paymentIds', 'amountCollected', 'amountHandedOver',
      'submittedBy', 'submittedAt', 'idempotencyKey', 'status', 'confirmedBy',
      'confirmedAt', 'discrepancyNote', 'history',
    ]);
    const confirmedBy = nullableForeignKey(
      'cash_handovers', 'confirmed_by', row.confirmedBy, `${p}.confirmedBy`
    );
    const confirmedAt = nullableTimestamp(row.confirmedAt, `${p}.confirmedAt`);
    if ((confirmedBy === null) !== (confirmedAt === null)) {
      fail(p, 'confirmedBy and confirmedAt must both be set or absent');
    }
    addRow(rows, 'cash_handovers', {
      id: idText(row.id, `${p}.id`),
      teacher_id: idText(row.teacherId, `${p}.teacherId`),
      amount_collected: numberValue(row.amountCollected, `${p}.amountCollected`),
      amount_handed_over: numberValue(row.amountHandedOver, `${p}.amountHandedOver`),
      submitted_by: idText(row.submittedBy, `${p}.submittedBy`),
      submitted_at: timestampValue(row.submittedAt, `${p}.submittedAt`),
      idempotency_key: optionalText(row.idempotencyKey, `${p}.idempotencyKey`),
      status: enumValue(row.status, HANDOVER_STATUSES, `${p}.status`),
      confirmed_by: confirmedBy,
      confirmed_at: confirmedAt,
      discrepancy_note: optionalText(row.discrepancyNote, `${p}.discrepancyNote`),
    }, p);

    arrayAt(row.paymentIds, `${p}.paymentIds`).forEach((paymentId, j) => {
      const id = idText(paymentId, `${p}.paymentIds[${j}]`);
      if (paymentLinksFromHandovers.has(id)) {
        fail(`${p}.paymentIds[${j}]`, 'payment is listed in more than one handover');
      }
      paymentLinksFromHandovers.set(id, idText(row.id, `${p}.id`));
    });

    arrayAt(row.history, `${p}.history`).forEach((historyItem, j) => {
      const historyPath = `${p}.history[${j}]`;
      const history = validateIdKeys(historyItem, historyPath, [
        'action', 'actorId', 'actorName', 'note', 'createdAt',
      ]);
      const historyId = `history-${crypto.createHash('sha256')
        .update(`${String(row.id)}\0${j}`)
        .digest('hex')}`;
      addRow(rows, 'cash_handover_history', {
        id: historyId,
        handover_id: idText(row.id, `${p}.id`),
        action: enumValue(history.action, HANDOVER_STATUSES, `${historyPath}.action`),
        actor_id: idText(history.actorId, `${historyPath}.actorId`),
        actor_name: text(history.actorName, `${historyPath}.actorName`, true),
        note: text(history.note, `${historyPath}.note`),
        created_at: timestampValue(history.createdAt, `${historyPath}.createdAt`),
      }, historyPath);
    });
  });

  const sourcePayments = new Map<string, string | null>();
  sourceArrays.payments.forEach((item, i) => {
    const p = `erp.payments[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'receiptNo', 'challanId', 'studentId', 'amount', 'paymentDate',
      'method', 'referenceNo', 'recordedBy', 'notes', 'createdAt',
      'verificationStatus', 'collectionSource', 'collectedBy', 'cashHandoverId',
      'cashHandoverStatus', 'verifiedBy', 'verifiedAt', 'verificationNote',
      'idempotencyKey',
    ]);
    const handoverId = nullableForeignKey(
      'payments', 'cash_handover_id', row.cashHandoverId, `${p}.cashHandoverId`
    );
    const verifiedBy = nullableForeignKey(
      'payments', 'verified_by', row.verifiedBy, `${p}.verifiedBy`
    );
    const verifiedAt = nullableTimestamp(row.verifiedAt, `${p}.verifiedAt`);
    const verificationStatus = row.verificationStatus === undefined || row.verificationStatus === null
      ? null
      : enumValue(row.verificationStatus, VERIFICATION_STATUSES, `${p}.verificationStatus`);
    const collectionSource = row.collectionSource === undefined || row.collectionSource === null
      ? null
      : enumValue(row.collectionSource, COLLECTION_SOURCES, `${p}.collectionSource`);
    const handoverStatus = row.cashHandoverStatus === undefined || row.cashHandoverStatus === null
      ? null
      : enumValue(row.cashHandoverStatus, HANDOVER_PAYMENT_STATUSES, `${p}.cashHandoverStatus`);
    const mappedRow: DbRow = {
      id: idText(row.id, `${p}.id`),
      receipt_no: text(row.receiptNo, `${p}.receiptNo`, true),
      challan_id: idText(row.challanId, `${p}.challanId`),
      student_id: idText(row.studentId, `${p}.studentId`),
      amount: numberValue(row.amount, `${p}.amount`),
      payment_date: dateValue(row.paymentDate, `${p}.paymentDate`),
      method: enumValue(row.method, PAYMENT_METHODS, `${p}.method`),
      reference_no: text(row.referenceNo, `${p}.referenceNo`, true),
      recorded_by: idText(row.recordedBy, `${p}.recordedBy`),
      notes: text(row.notes, `${p}.notes`),
      created_at: timestampValue(row.createdAt, `${p}.createdAt`),
      verification_status: verificationStatus,
      collection_source: collectionSource,
      collected_by: nullableForeignKey(
        'payments', 'collected_by', row.collectedBy, `${p}.collectedBy`
      ),
      cash_handover_id: null,
      cash_handover_status: handoverStatus,
      verified_by: verifiedBy,
      verified_at: verifiedAt,
      verification_note: optionalText(row.verificationNote, `${p}.verificationNote`),
      idempotency_key: optionalText(row.idempotencyKey, `${p}.idempotencyKey`),
    };
    addRow(rows, 'payments', mappedRow, p);
    sourcePayments.set(String(mappedRow.id), handoverId);
  });

  const paymentHandoverLinks: { paymentId: string; handoverId: string }[] = [];
  for (const [paymentId, handoverId] of paymentLinksFromHandovers) {
    if (!sourcePayments.has(paymentId)) {
      fail('erp.cashHandovers.paymentIds', 'references a missing payment');
    }
    if (sourcePayments.get(paymentId) !== handoverId) {
      fail('erp.cashHandovers.paymentIds', 'does not agree with PaymentRecord.cashHandoverId');
    }
    paymentHandoverLinks.push({ paymentId, handoverId });
    addRow(rows, 'cash_handover_payments', {
      payment_id: paymentId,
      handover_id: handoverId,
    }, 'erp.cashHandovers.paymentIds');
  }
  for (const [paymentId, handoverId] of sourcePayments) {
    if (handoverId !== null && paymentLinksFromHandovers.get(paymentId) !== handoverId) {
      fail('erp.payments.cashHandoverId', 'does not agree with CashHandover.paymentIds');
    }
  }

  sourceArrays.fines.forEach((item, i) => {
    const p = `erp.fines[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'studentId', 'challanId', 'category', 'reason', 'amount',
      'issuedDate', 'dueDate', 'status', 'waivedBy', 'waivedReason', 'createdBy',
    ]);
    addRow(rows, 'fines', {
      id: idText(row.id, `${p}.id`),
      student_id: idText(row.studentId, `${p}.studentId`),
      challan_id: nullableForeignKey('fines', 'challan_id', row.challanId, `${p}.challanId`),
      category: enumValue(row.category, FINE_CATEGORIES, `${p}.category`),
      reason: text(row.reason, `${p}.reason`, true),
      amount: numberValue(row.amount, `${p}.amount`),
      issued_date: dateValue(row.issuedDate, `${p}.issuedDate`),
      due_date: dateValue(row.dueDate, `${p}.dueDate`),
      status: enumValue(row.status, FINE_STATUSES, `${p}.status`),
      waived_by: nullableForeignKey('fines', 'waived_by', row.waivedBy, `${p}.waivedBy`),
      waived_reason: optionalText(row.waivedReason, `${p}.waivedReason`),
      created_by: idText(row.createdBy, `${p}.createdBy`),
    }, p);
  });

  sourceArrays.feedbackSubmissions.forEach((item, i) => {
    const p = `erp.feedbackSubmissions[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'submittedBy', 'submitterName', 'submitterRole', 'category',
      'subject', 'message', 'confidentiality', 'status', 'adminResponse',
      'respondedBy', 'respondedAt', 'createdAt',
    ]);
    const respondedBy = optionalText(row.respondedBy, `${p}.respondedBy`);
    const respondedAt = nullableTimestamp(row.respondedAt, `${p}.respondedAt`);
    if ((respondedBy === null) !== (respondedAt === null)) {
      fail(p, 'respondedBy and respondedAt must both be set or absent');
    }
    addRow(rows, 'feedback_submissions', {
      id: idText(row.id, `${p}.id`),
      submitted_by: idText(row.submittedBy, `${p}.submittedBy`),
      submitter_name: text(row.submitterName, `${p}.submitterName`, true),
      submitter_role: enumValue(row.submitterRole, ROLES, `${p}.submitterRole`),
      category: enumValue(row.category, FEEDBACK_CATEGORIES, `${p}.category`),
      subject: text(row.subject, `${p}.subject`, true),
      message: text(row.message, `${p}.message`, true),
      confidentiality: enumValue(
        row.confidentiality, FEEDBACK_CONFIDENTIALITIES, `${p}.confidentiality`
      ),
      status: enumValue(row.status, FEEDBACK_STATUSES, `${p}.status`),
      admin_response: text(row.adminResponse, `${p}.adminResponse`),
      responded_by_name: respondedBy,
      responded_at: respondedAt,
      created_at: timestampValue(row.createdAt, `${p}.createdAt`),
    }, p);
  });

  sourceArrays.announcements.forEach((item, i) => {
    const p = `erp.announcements[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'title', 'message', 'audienceType', 'targetClassId',
      'targetSectionId', 'authorId', 'authorName', 'authorRole', 'isPinned',
      'status', 'publishDate', 'expiryDate', 'readByUserIds', 'createdAt',
    ]);
    addRow(rows, 'announcements', {
      id: idText(row.id, `${p}.id`),
      title: text(row.title, `${p}.title`, true),
      message: text(row.message, `${p}.message`, true),
      audience_type: enumValue(row.audienceType, ANNOUNCEMENT_AUDIENCES, `${p}.audienceType`),
      target_class_id: nullableForeignKey(
        'announcements', 'target_class_id', row.targetClassId, `${p}.targetClassId`
      ),
      target_section_id: nullableForeignKey(
        'announcements', 'target_section_id', row.targetSectionId, `${p}.targetSectionId`
      ),
      author_id: idText(row.authorId, `${p}.authorId`),
      author_name: text(row.authorName, `${p}.authorName`, true),
      author_role: enumValue(row.authorRole, ROLES, `${p}.authorRole`),
      is_pinned: booleanValue(row.isPinned, `${p}.isPinned`),
      status: enumValue(row.status, ANNOUNCEMENT_STATUSES, `${p}.status`),
      publish_date: dateValue(row.publishDate, `${p}.publishDate`),
      expiry_date: row.expiryDate === undefined || row.expiryDate === null
        ? null
        : dateValue(row.expiryDate, `${p}.expiryDate`),
      created_at: timestampValue(row.createdAt, `${p}.createdAt`),
    }, p);
    const readerIds = arrayAt(row.readByUserIds, `${p}.readByUserIds`);
    readerIds.forEach((readerId, j) => {
      addRow(rows, 'announcement_reads', {
        announcement_id: idText(row.id, `${p}.id`),
        user_id: idText(readerId, `${p}.readByUserIds[${j}]`),
        read_at: importTimestamp,
      }, `${p}.readByUserIds[${j}]`);
    });
  });

  sourceArrays.notifications.forEach((item, i) => {
    const p = `erp.notifications[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'userId', 'title', 'message', 'category', 'isRead', 'linkTab',
      'createdAt',
    ]);
    addRow(rows, 'notifications', {
      id: idText(row.id, `${p}.id`),
      user_id: idText(row.userId, `${p}.userId`),
      title: text(row.title, `${p}.title`, true),
      message: text(row.message, `${p}.message`, true),
      category: enumValue(row.category, NOTIFICATION_CATEGORIES, `${p}.category`),
      is_read: booleanValue(row.isRead, `${p}.isRead`),
      link_tab: text(row.linkTab, `${p}.linkTab`),
      created_at: timestampValue(row.createdAt, `${p}.createdAt`),
    }, p);
  });

  sourceArrays.auditLogs.forEach((item, i) => {
    const p = `erp.auditLogs[${i}]`;
    const row = validateIdKeys(item, p, [
      'id', 'actorId', 'actorName', 'actorRole', 'action', 'module',
      'targetRef', 'details', 'createdAt',
    ]);
    addRow(rows, 'audit_logs', {
      id: idText(row.id, `${p}.id`),
      actor_id: idText(row.actorId, `${p}.actorId`),
      actor_name: text(row.actorName, `${p}.actorName`, true),
      actor_role: enumValue(row.actorRole, ROLES, `${p}.actorRole`),
      action: text(row.action, `${p}.action`, true),
      module: text(row.module, `${p}.module`, true),
      target_ref: text(row.targetRef, `${p}.targetRef`),
      details: text(row.details, `${p}.details`),
      created_at: timestampValue(row.createdAt, `${p}.createdAt`),
    }, p);
  });

  const users = rows.users;
  const userIds = idSet(users);
  const credentialEntries = objectAt(root.credentials, 'credentials');
  const credentialRows = new Map<string, DbRow>();
  for (const [key, credentialValue] of Object.entries(credentialEntries)) {
    const p = 'credentials';
    const credential = objectAt(credentialValue, `${p}[entry]`);
    assertKnownFields(
      credential,
      ['userId', 'passwordHash', 'salt', 'resetToken', 'resetExpiresAt'],
      `${p}[entry]`
    );
    if (Object.keys(credential).some((field) => /password/i.test(field) && field !== 'passwordHash')) {
      fail(`${p}[entry]`, 'contains an unsupported plaintext-password field');
    }
    const userId = idText(credential.userId, `${p}[entry].userId`);
    if (!userIds.has(userId)) fail(`${p}[entry].userId`, 'references a missing user');
    if (key !== userId && !key.startsWith('alias:')) {
      fail(`${p}[entry]`, 'key must match userId or use a legacy alias key');
    }
    if (key.startsWith('alias:') && key.length === 'alias:'.length) {
      fail(`${p}[entry]`, 'legacy alias key is empty');
    }
    const passwordHash = text(credential.passwordHash, `${p}[entry].passwordHash`, true);
    const salt = text(credential.salt, `${p}[entry].salt`, true);
    if (!/^[0-9a-f]{128}$/.test(passwordHash)) {
      fail(`${p}[entry].passwordHash`, 'does not match the stored scrypt hash format');
    }
    if (!/^[0-9a-f]{32}$/.test(salt)) {
      fail(`${p}[entry].salt`, 'does not match the stored scrypt salt format');
    }
    const resetToken = credential.resetToken === undefined || credential.resetToken === null
      ? null
      : text(credential.resetToken, `${p}[entry].resetToken`, true);
    if (resetToken !== null && !/^[0-9a-f]{64}$/.test(resetToken)) {
      fail(`${p}[entry].resetToken`, 'must be a SHA-256 digest');
    }
    const resetExpiresAt = epochTimestamp(
      credential.resetExpiresAt, `${p}[entry].resetExpiresAt`
    );
    if ((resetToken === null) !== (resetExpiresAt === null)) {
      fail(`${p}[entry]`, 'reset token and expiration must both be set or absent');
    }
    const mapped: DbRow = {
      user_id: userId,
      password_hash: passwordHash,
      password_salt: salt,
      reset_token_hash: resetToken,
      reset_expires_at: resetExpiresAt,
    };
    const existing = credentialRows.get(userId);
    if (existing) {
      const same = TABLE_COLUMNS.user_credentials.every(
        (column) => existing[column] === mapped[column]
      );
      if (!same) fail(`${p}[entry]`, 'multiple conflicting credentials map to one user');
      continue;
    }
    credentialRows.set(userId, mapped);
  }
  for (const row of credentialRows.values()) {
    addRow(rows, 'user_credentials', row, 'credentials');
  }

  if (root.signupLinks !== undefined) {
    const links = objectAt(root.signupLinks, 'signupLinks');
    for (const [digest, value] of Object.entries(links)) {
      if (!/^[0-9a-f]{64}$/.test(digest)) {
        fail('signupLinks[entry]', 'key must be a SHA-256 digest');
      }
      const link = objectAt(value, 'signupLinks[entry]');
      assertKnownFields(link, ['email', 'expiresAt'], 'signupLinks[entry]');
      const expiresAt = epochTimestamp(link.expiresAt, 'signupLinks[entry].expiresAt');
      if (expiresAt === null) {
        fail('signupLinks[entry].expiresAt', 'must be a valid epoch-millisecond timestamp');
      }
      addRow(rows, 'signup_verifications', {
        token_hash: digest,
        email: text(link.email, 'signupLinks[entry].email', true),
        expires_at: expiresAt,
      }, 'signupLinks[entry]');
    }
  }

  validateUniqueConstraints(rows);
  validateBusinessChecks(rows);
  verifyRelationships(rows);
  const counts = {} as Record<TableName, number>;
  for (const table of TABLE_NAMES) counts[table] = rows[table].length;
  const financialTotals: Record<string, string> = {};
  for (const [table, column] of FINANCIAL_COLUMNS) {
    const values = rows[table].map((row) => Number(row[column]));
    financialTotals[`${table}.${column}`] = sumNumbers(values);
  }
  return {
    importTimestamp,
    rows,
    counts,
    paymentHandoverLinks,
    financialTotals,
  };
}

export function createMigrationPlan(
  data: unknown,
  sourceSha256: string,
  now = new Date()
): MigrationPlan {
  if (!/^[0-9a-f]{64}$/.test(sourceSha256)) {
    throw new ImportValidationError('Source checksum is invalid.');
  }
  if (!Number.isFinite(now.getTime())) {
    throw new ImportValidationError('Import timestamp is invalid.');
  }
  const importTimestamp = now.toISOString();
  const plan = buildRows(data, importTimestamp);
  return { ...plan, sourceSha256 };
}

export function formatDryRunSummary(plan: MigrationPlan): string {
  const lines = [
    'JSON-to-PostgreSQL import: DRY RUN (no database connection or writes)',
    `Source SHA-256: ${plan.sourceSha256}`,
    `Planned read-receipt timestamp: ${plan.importTimestamp}`,
    'Expected rows by table:',
  ];
  for (const table of TABLE_NAMES) {
    lines.push(`  ${table}: ${plan.counts[table]}`);
  }
  lines.push('Validation passed. No records were inserted, updated, or deleted.');
  return lines.join('\n');
}

function quotedTable(table: TableName): string {
  return `public."${table}"`;
}

function normalizedCatalogDefault(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/\s+/g, '')
    .replace(/::(?:text|character varying|bpchar|numeric|timestamp with time zone)/gi, '')
    .replace(/\)::/g, ')');
}

function normalizedCheckDefinition(value: unknown): string {
  return String(value)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/::(?:text|character varying|bpchar|numeric)/gi, '')
    .replace(/=any\(array\[(.*?)\]\)/g, 'in($1)')
    .replace(/\\/g, '\\\\');
}

async function verifyDestinationSchema(
  client: PgClientLike,
  verifyPrivileges = true
): Promise<void> {
  const schemaResult = await client.query('SELECT current_schema() AS schema_name');
  if (schemaResult.rows[0]?.schema_name !== 'public') {
    throw new ImportValidationError('Database search path must resolve to the public schema.');
  }
  const columnsResult = await client.query(
    `SELECT table_name, column_name, data_type, udt_name,
            is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = ANY($2::text[])`,
    ['public', TABLE_NAMES]
  );
  const foundColumns = new Map<string, Map<string, Record<string, unknown>>>();
  for (const row of columnsResult.rows) {
    const table = String(row.table_name);
    const column = String(row.column_name);
    if (!foundColumns.has(table)) foundColumns.set(table, new Map());
    foundColumns.get(table)!.set(column, row);
  }
  for (const table of TABLE_NAMES) {
    const found = foundColumns.get(table);
    if (!found) throw new ImportValidationError(`Required table ${table} is missing.`);
    for (const column of TABLE_COLUMNS[table]) {
      const metadata = found.get(column);
      if (!metadata) {
        throw new ImportValidationError(`Required column ${table}.${column} is missing.`);
      }
      const postgresType = String(metadata.data_type).toLowerCase() === 'character varying'
        ? 'text'
        : String(metadata.data_type).toLowerCase();
      const reportedType = postgresType === 'array'
        ? String(metadata.udt_name).toLowerCase()
        : postgresType;
      const expectedType = EXPECTED_NON_TEXT_COLUMNS[table]?.[column] || 'text';
      if (reportedType !== expectedType) {
        throw new ImportValidationError(`Required column ${table}.${column} has an incompatible type.`);
      }
      const nullable = metadata.is_nullable === 'YES';
      const shouldBeNullable = (EXPECTED_NULLABLE_COLUMNS[table] || []).includes(column);
      if (nullable !== shouldBeNullable) {
        throw new ImportValidationError(`Required column ${table}.${column} has incompatible nullability.`);
      }
      const expectedDefault = EXPECTED_COLUMN_DEFAULTS[table]?.[column];
      const actualDefault = normalizedCatalogDefault(metadata.column_default);
      const expectedDefaultNormalized = normalizedCatalogDefault(expectedDefault);
      if (actualDefault !== expectedDefaultNormalized) {
        throw new ImportValidationError(`Required column ${table}.${column} has an incompatible default.`);
      }
    }
  }

  const rlsResult = await client.query(
    `SELECT c.relname, c.relrowsecurity
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = $1 AND c.relname = ANY($2::text[]) AND c.relkind = 'r'`,
    ['public', TABLE_NAMES]
  );
  const rls = new Map(rlsResult.rows.map((row) => [String(row.relname), row.relrowsecurity === true]));
  for (const table of TABLE_NAMES) {
    if (rls.get(table) !== true) {
      throw new ImportValidationError(`RLS is not enabled on required table ${table}.`);
    }
  }

  const constraintResult = await client.query(
    `SELECT c.relname AS table_name, con.conname, con.contype,
            con.condeferrable, con.condeferred,
            COALESCE((
              SELECT array_agg(a.attname::text ORDER BY k.ordinality)
              FROM unnest(con.conkey) WITH ORDINALITY k(attnum, ordinality)
              JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
            ), ARRAY[]::text[]) AS local_columns,
            COALESCE(rf.relname, '') AS foreign_table,
            COALESCE((
              SELECT array_agg(a.attname::text ORDER BY k.ordinality)
              FROM unnest(con.confkey) WITH ORDINALITY k(attnum, ordinality)
              JOIN pg_attribute a ON a.attrelid = rf.oid AND a.attnum = k.attnum
            ), ARRAY[]::text[]) AS foreign_columns,
            pg_get_constraintdef(con.oid, true) AS definition
     FROM pg_constraint con
     JOIN pg_class c ON c.oid = con.conrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     LEFT JOIN pg_class rf ON rf.oid = con.confrelid
     WHERE n.nspname = $1 AND c.relname = ANY($2::text[])`,
    ['public', TABLE_NAMES]
  );
  const constraintsByTable = new Map<TableName, Record<string, unknown>[]>();
  for (const row of constraintResult.rows) {
    const table = String(row.table_name) as TableName;
    if (!constraintsByTable.has(table)) constraintsByTable.set(table, []);
    constraintsByTable.get(table)!.push(row);
  }
  for (const table of TABLE_NAMES) {
    const constraints = constraintsByTable.get(table) || [];
    const primary = constraints.filter((row) => row.contype === 'p');
    if (primary.length !== 1) {
      throw new ImportValidationError(`Required primary key is missing or incompatible on table ${table}.`);
    }
    const primaryColumns = ((primary[0].local_columns as string[]) || []).join(',');
    const expectedPrimary = PRIMARY_KEY_COLUMNS[table].join(',');
    if (primaryColumns !== expectedPrimary) {
      throw new ImportValidationError(`Primary key is incompatible on required table ${table}.`);
    }

    const actualUnique = constraints
      .filter((row) => row.contype === 'u')
      .map((row) => ((row.local_columns as string[]) || []).slice().sort().join(','))
      .sort();
    const expectedUnique = (EXPECTED_UNIQUE_COLUMN_SETS[table] || [])
      .map((columns) => [...columns].sort().join(','))
      .sort();
    if (actualUnique.join('|') !== expectedUnique.join('|')) {
      throw new ImportValidationError(`Required unique constraints are missing or incompatible on table ${table}.`);
    }

    const actualChecks = constraints
      .filter((row) => row.contype === 'c')
      .map((row) => normalizedCheckDefinition(row.definition));
    const expectedChecks = EXPECTED_CHECK_CONSTRAINTS[table] || [];
    const unmatchedChecks = [...actualChecks];
    let checkConstraintsMatch = actualChecks.length === expectedChecks.length;
    for (const signatures of expectedChecks) {
      const matchIndex = unmatchedChecks.findIndex((definition) =>
        signatures.every((signature) =>
          definition.includes(signature.replace(/\s+/g, '').toLowerCase())
        )
      );
      if (matchIndex === -1) {
        checkConstraintsMatch = false;
        break;
      }
      unmatchedChecks.splice(matchIndex, 1);
    }
    if (
      !checkConstraintsMatch ||
      unmatchedChecks.length > 0
    ) {
      throw new ImportValidationError(`Required check constraints are missing or incompatible on table ${table}.`);
    }
  }

  const uniqueIndexResult = await client.query(
    `SELECT tablename, indexname, indexdef
     FROM pg_indexes
     WHERE schemaname = $1 AND tablename = ANY($2::text[]) AND indexdef LIKE '%UNIQUE%'`,
    ['public', TABLE_NAMES]
  );
  const uniqueIndexes = new Map<string, string>();
  for (const row of uniqueIndexResult.rows) {
    uniqueIndexes.set(String(row.indexname), String(row.indexdef).toLowerCase().replace(/\s+/g, '').replace(/::text/g, ''));
  }
  for (const index of REQUIRED_UNIQUE_INDEXES) {
    const definition = uniqueIndexes.get(index);
    if (!definition) {
      throw new ImportValidationError(`Required unique index ${index} is missing.`);
    }
    const signatures = REQUIRED_UNIQUE_INDEX_SIGNATURES[index];
    if (!signatures?.every((signature) =>
      definition.includes(signature.toLowerCase().replace(/\s+/g, '').replace(/::text/g, ''))
    )) {
      throw new ImportValidationError(`Required unique index ${index} is incompatible.`);
    }
  }

  const constraintNames = new Set(constraintResult.rows.map((row) => String(row.conname)));
  for (const constraint of REQUIRED_CONSTRAINTS) {
    if (!constraintNames.has(constraint)) {
      throw new ImportValidationError(`Required foreign-key constraint ${constraint} is missing.`);
    }
  }
  const handoverRows = (constraintsByTable.get('payments') || []).filter(
    (row) => String(row.conname) === 'payments_handover_mapping_fk'
  );
  if (
    handoverRows.length !== 1 ||
    (handoverRows[0].condeferrable !== true && handoverRows[0].condeferrable !== 't') ||
    (handoverRows[0].condeferred !== true && handoverRows[0].condeferred !== 't')
  ) {
    throw new ImportValidationError('Cash-handover mapping constraint is not initially deferred.');
  }

  for (const table of TABLE_NAMES) {
    const foreignKeys = (constraintsByTable.get(table) || []).filter((row) => row.contype === 'f');
    const expectedForeignKeys = EXPECTED_FOREIGN_KEYS[table] || [];
    if (foreignKeys.length !== expectedForeignKeys.length) {
      throw new ImportValidationError(`Required foreign keys are missing or incompatible on table ${table}.`);
    }
    for (const expected of expectedForeignKeys) {
      const matches = foreignKeys.some((actual) =>
        ((actual.local_columns as string[]) || []).join(',') === expected.localColumns.join(',') &&
        String(actual.foreign_table) === expected.foreignTable &&
        ((actual.foreign_columns as string[]) || []).join(',') === expected.foreignColumns.join(',')
      );
      if (!matches) {
        throw new ImportValidationError(`Required foreign-key mapping is missing or incompatible on table ${table}.`);
      }
    }
  }

  if (verifyPrivileges) {
    await verifyDatabaseAndSchemaPrivileges(client);
    const privilegeRows = await getDestinationTablePrivileges(client);
    verifyTableDmlPrivileges(privilegeRows);
    verifyTableOwnershipOrRlsBypass(privilegeRows);
  }
}

async function verifyDatabaseAndSchemaPrivileges(client: PgClientLike): Promise<void> {
  const databasePrivilegeResult = await client.query(
    `SELECT has_database_privilege(current_user, current_database(), 'CONNECT') AS can_connect`
  );
  if (databasePrivilegeResult.rows[0]?.can_connect !== true) {
    throw new ImportValidationError('Required database CONNECT privilege is missing.');
  }
  const schemaPrivilegeResult = await client.query(
    `SELECT has_schema_privilege(current_user, $1, 'USAGE') AS can_use_schema`,
    ['public']
  );
  if (schemaPrivilegeResult.rows[0]?.can_use_schema !== true) {
    throw new ImportValidationError('Required public-schema USAGE privilege is missing.');
  }
}

async function getDestinationTablePrivileges(
  client: PgClientLike
): Promise<Map<string, Record<string, unknown>>> {
  const privilegeResult = await client.query(
    `SELECT c.relname AS table_name,
            has_table_privilege(current_user, c.oid, 'SELECT') AS current_select,
            has_table_privilege(current_user, c.oid, 'INSERT') AS current_insert,
            has_table_privilege(current_user, c.oid, 'UPDATE') AS current_update,
            has_table_privilege(current_user, c.oid, 'DELETE') AS current_delete,
            c.relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user) AS table_owned,
            has_table_privilege('anon', c.oid, 'SELECT') OR
              has_table_privilege('anon', c.oid, 'INSERT') OR
              has_table_privilege('anon', c.oid, 'UPDATE') OR
              has_table_privilege('anon', c.oid, 'DELETE') AS anon_granted,
            has_table_privilege('authenticated', c.oid, 'SELECT') OR
              has_table_privilege('authenticated', c.oid, 'INSERT') OR
              has_table_privilege('authenticated', c.oid, 'UPDATE') OR
              has_table_privilege('authenticated', c.oid, 'DELETE') AS authenticated_granted
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = $1 AND c.relname = ANY($2::text[]) AND c.relkind = 'r'`,
    ['public', TABLE_NAMES]
  );
  const roleResult = await client.query(
    `SELECT rolsuper OR rolbypassrls AS role_bypasses_rls
     FROM pg_roles
     WHERE rolname = current_user`
  );
  const roleBypassesRls = roleResult.rows[0]?.role_bypasses_rls === true;
  return new Map(
    privilegeResult.rows.map((row) => [
      String(row.table_name),
      { ...row, role_bypasses_rls: roleBypassesRls },
    ])
  );
}

function verifyTableDmlPrivileges(
  privileges: Map<string, Record<string, unknown>>
): void {
  for (const table of TABLE_NAMES) {
    const row = privileges.get(table);
    if (
      !row ||
      row.current_select !== true ||
      row.current_insert !== true ||
      row.current_update !== true ||
      row.current_delete !== true ||
      row.anon_granted === true ||
      row.authenticated_granted === true
    ) {
      throw new ImportValidationError(`Required database privilege assumptions are not met for table ${table}.`);
    }
  }
}

function verifyTableOwnershipOrRlsBypass(
  privileges: Map<string, Record<string, unknown>>
): void {
  for (const table of TABLE_NAMES) {
    const row = privileges.get(table);
    if (!row || (row.table_owned !== true && row.role_bypasses_rls !== true)) {
      throw new ImportValidationError(`Table ownership or BYPASSRLS is required for table ${table}.`);
    }
  }
}

async function findNonEmptyDestinationTables(client: PgClientLike): Promise<TableName[]> {
  const nonEmpty: TableName[] = [];
  for (const table of TABLE_NAMES) {
    const result = await client.query(
      `SELECT EXISTS (SELECT 1 FROM ${quotedTable(table)} LIMIT 1) AS has_rows`
    );
    if (result.rows[0]?.has_rows === true) {
      nonEmpty.push(table);
    }
  }
  return nonEmpty;
}

async function verifyDestinationEmpty(client: PgClientLike): Promise<void> {
  const nonEmpty = await findNonEmptyDestinationTables(client);
  if (nonEmpty.length > 0) {
    throw new ImportValidationError(
      `Destination table ${nonEmpty[0]} is not empty; no import was performed.`
    );
  }
}

async function insertRows(
  client: PgClientLike,
  table: TableName,
  rows: DbRow[]
): Promise<void> {
  if (rows.length === 0) return;
  const columns = TABLE_COLUMNS[table];
  const columnSql = columns.map((column) => `"${column}"`).join(', ');
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(', ');
  const sql = `INSERT INTO ${quotedTable(table)} (${columnSql}) VALUES (${placeholders})`;
  for (const row of rows) {
    await client.query(sql, columns.map((column) => row[column]));
  }
}

async function updateImportedPaymentLinks(
  client: PgClientLike,
  links: MigrationPlan['paymentHandoverLinks']
): Promise<void> {
  for (const link of links) {
    const result = await client.query(
      `UPDATE public."payments"
       SET cash_handover_id = $1
       WHERE id = $2 AND cash_handover_id IS NULL`,
      [link.handoverId, link.paymentId]
    );
    if (result.rowCount !== 1) {
      throw new ImportValidationError('Could not link an imported payment to its handover.');
    }
  }
}

function countValue(value: unknown, pathName: string): bigint {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new ImportValidationError(`${pathName} count query returned an invalid value.`);
  }
  try {
    return BigInt(value);
  } catch {
    throw new ImportValidationError(`${pathName} count query returned an invalid value.`);
  }
}

async function verifyInsertedCounts(client: PgClientLike, plan: MigrationPlan): Promise<void> {
  for (const table of TABLE_NAMES) {
    const keyColumns = PRIMARY_KEY_COLUMNS[table].map((column) => `"${column}"`).join(', ');
    const result = await client.query(
      `SELECT COUNT(*)::text AS row_count,
              COUNT(DISTINCT (${keyColumns}))::text AS distinct_count
       FROM ${quotedTable(table)}`
    );
    const row = result.rows[0];
    if (
      countValue(row?.row_count, `${table}.row_count`) !== BigInt(plan.counts[table]) ||
      countValue(row?.distinct_count, `${table}.distinct_count`) !== BigInt(plan.counts[table])
    ) {
      throw new ImportValidationError(`Inserted row/ID verification failed for ${table}.`);
    }
  }
}

async function verifyFinancialTotals(client: PgClientLike, plan: MigrationPlan): Promise<void> {
  for (const [table, column] of FINANCIAL_COLUMNS) {
    const result = await client.query(
      `SELECT COALESCE(SUM("${column}"), 0)::text AS total FROM ${quotedTable(table)}`
    );
    const actual = result.rows[0]?.total;
    if (
      typeof actual !== 'string' ||
      canonicalDecimal(actual) !== plan.financialTotals[`${table}.${column}`]
    ) {
      throw new ImportValidationError(`Financial total verification failed for ${table}.${column}.`);
    }
  }
}

async function verifyCredentials(client: PgClientLike, plan: MigrationPlan): Promise<void> {
  const expected = plan.rows.user_credentials;
  const result = await client.query(
    `SELECT user_id, password_hash, password_salt
     FROM public."user_credentials"`
  );
  if (result.rows.length !== expected.length) {
    throw new ImportValidationError('Credential row-count verification failed.');
  }
  const actualByUser = new Map(
    result.rows.map((row) => [String(row.user_id), row])
  );
  for (const row of expected) {
    const actual = actualByUser.get(String(row.user_id));
    if (
      !actual ||
      actual.password_hash !== row.password_hash ||
      actual.password_salt !== row.password_salt
    ) {
      throw new ImportValidationError('Credential integrity verification failed.');
    }
  }
}

async function verifyDatabaseWrites(
  client: PgClientLike,
  plan: MigrationPlan
): Promise<void> {
  await client.query('SET CONSTRAINTS ALL IMMEDIATE');
  await verifyInsertedCounts(client, plan);
  await verifyFinancialTotals(client, plan);
  await verifyCredentials(client, plan);
}

export interface SecurePgSslConfig {
  rejectUnauthorized: true;
  ca: string;
  servername: string;
}

export interface SecurePgConnectionConfig {
  connectionString: string;
  ssl: SecurePgSslConfig;
}

export function buildSecurePgConnectionConfig(
  connectionString: string,
  caFileOverride?: string
): SecurePgConnectionConfig {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new ImportValidationError('PostgreSQL connection URL is invalid.');
  }
  if (!parsed.hostname) {
    throw new ImportValidationError('PostgreSQL connection URL is missing a host.');
  }

  for (const key of [
    'ssl',
    'sslmode',
    'sslrootcert',
    'sslcert',
    'sslkey',
  ]) {
    parsed.searchParams.delete(key);
  }

  const caFile = caFileOverride?.trim()
    || process.env.SUPABASE_CA_CERT_PATH?.trim()
    || path.resolve(process.cwd(), 'certs', 'supabase-root.crt');

  let ca: string;
  try {
    ca = fs.readFileSync(caFile, 'utf8');
  } catch {
    throw new ImportValidationError(
      'Supabase CA certificate file is missing or unreadable. Configure SUPABASE_CA_CERT_PATH or place the certificate at certs/supabase-root.crt.'
    );
  }
  if (!ca.includes('BEGIN CERTIFICATE')) {
    throw new ImportValidationError(
      'Supabase CA certificate file is not a valid PEM certificate.'
    );
  }

  return {
    connectionString: parsed.toString(),
    ssl: {
      rejectUnauthorized: true,
      ca,
      servername: parsed.hostname,
    },
  };
}

function createPgClient(connectionString: string): PgClientLike {
  const secureConfig = buildSecurePgConnectionConfig(connectionString);
  const require = createRequire(import.meta.url);
  const pgRuntime = require('pg') as {
    Client: new (options: {
      connectionString: string;
      ssl: SecurePgSslConfig;
    }) => PgClientLike;
  };
  return new pgRuntime.Client(secureConfig);
}

async function applyMigration(
  plan: MigrationPlan,
  connectionString: string,
  clientFactory: (connectionString: string) => PgClientLike
): Promise<void> {
  const client = clientFactory(connectionString);
  let transactionStarted = false;
  let commitAttempted = false;
  let committed = false;
  let operationFailed = false;
  let rollbackFailed = false;
  let cleanupFailed = false;
  let validationFailure: ImportValidationError | undefined;
  try {
    await client.connect();
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    transactionStarted = true;
    await verifyDestinationSchema(client);
    await verifyDestinationEmpty(client);

    const paymentIndex = IMPORT_ORDER.indexOf('payments');
    const beforeHandoverLinks = IMPORT_ORDER.slice(0, paymentIndex + 1);
    const afterHandoverLinks = IMPORT_ORDER.slice(paymentIndex + 1);
    for (const table of beforeHandoverLinks) {
      await insertRows(client, table, plan.rows[table]);
    }

    await updateImportedPaymentLinks(client, plan.paymentHandoverLinks);
    await insertRows(client, 'cash_handover_payments', plan.rows.cash_handover_payments);
    await insertRows(client, 'cash_handover_history', plan.rows.cash_handover_history);

    for (const table of afterHandoverLinks) {
      await insertRows(client, table, plan.rows[table]);
    }
    await verifyDatabaseWrites(client, plan);
    commitAttempted = true;
    await client.query('COMMIT');
    committed = true;
  } catch (error) {
    operationFailed = true;
    if (error instanceof ImportValidationError) validationFailure = error;
    if (transactionStarted && !committed) {
      try {
        await client.query('ROLLBACK');
      } catch {
        rollbackFailed = true;
      }
    }
  } finally {
    try {
      await client.end();
    } catch {
      cleanupFailed = true;
      if (!operationFailed) {
        if (committed) {
          throw new Error(
            'Import committed, but database connection cleanup failed; verify counts before retrying.'
          );
        }
        throw new Error('Database connection cleanup failed; no source JSON was modified.');
      }
    }
  }
  if (rollbackFailed) {
    throw new Error(
      'Import failed and rollback could not be confirmed; inspect the destination securely before retrying.'
    );
  }
  if (commitAttempted && !committed) {
    throw new Error(
      'The commit outcome is unknown; inspect the destination securely before retrying.'
    );
  }
  if (cleanupFailed) {
    throw new Error(
      'Import failed and database connection cleanup failed; verify the destination before retrying.'
    );
  }
  if (operationFailed) {
    if (validationFailure) throw validationFailure;
    if (transactionStarted) {
      throw new Error(
        'Import failed; the transaction was rolled back. No source JSON was modified.'
      );
    }
    throw new Error('Import failed before the transaction began; no source JSON was modified.');
  }
}

export async function runJsonPostgresImport(
  options: RunImporterOptions
): Promise<MigrationPlan> {
  const raw = fs.readFileSync(options.sourceFile);
  let source: unknown;
  try {
    source = JSON.parse(raw.toString('utf8')) as unknown;
  } catch {
    throw new ImportValidationError('The JSON source is invalid; no data was imported.');
  }
  const checksum = crypto.createHash('sha256').update(raw).digest('hex');
  const plan = createMigrationPlan(source, checksum, options.now ?? new Date());
  const log = options.log ?? console.log;

  if (!options.apply) {
    log(formatDryRunSummary(plan));
    return plan;
  }
  if (!options.databaseUrl) {
    throw new ImportValidationError(
      'SUPABASE_DATABASE_URL must be set for --apply; no database connection was attempted.'
    );
  }
  await applyMigration(
    plan,
    options.databaseUrl,
    options.clientFactory ?? createPgClient
  );
  log(`Import committed. Source SHA-256: ${plan.sourceSha256}`);
  log('Inserted rows by table:');
  for (const table of TABLE_NAMES) log(`  ${table}: ${plan.counts[table]}`);
  return plan;
}

export async function runJsonPostgresPreflight(
  options: RunImporterOptions
): Promise<PreflightReport> {
  const log = options.log ?? console.log;
  const checks: PreflightCheckResult[] = [];
  let plan: MigrationPlan | undefined;

  try {
    const raw = fs.readFileSync(options.sourceFile);
    const source = JSON.parse(raw.toString('utf8')) as unknown;
    const checksum = crypto.createHash('sha256').update(raw).digest('hex');
    plan = createMigrationPlan(source, checksum, options.now ?? new Date());
    checks.push({
      name: 'JSON source validation',
      passed: true,
      detail: 'Valid JSON; record counts are available.',
    });
  } catch {
    checks.push({
      name: 'JSON source validation',
      passed: false,
      detail: 'Source file is missing, invalid, or failed validation.',
    });
  }

  if (plan) {
    log('Planned source record counts:');
    for (const table of TABLE_NAMES) log(`  ${table}: ${plan.counts[table]}`);
  }

  if (!options.databaseUrl) {
    for (const name of [
      'Database connection',
      'CONNECT and public USAGE',
      'Table DML privileges',
      'Ownership or BYPASSRLS',
      'Schema and RLS compatibility',
      'Destination emptiness',
    ]) {
      checks.push({
        name,
        passed: false,
        detail: 'SUPABASE_DATABASE_URL is required for database preflight.',
      });
    }
  } else {
    let client: PgClientLike | undefined;
    let connected = false;
    try {
      client = (options.clientFactory ?? createPgClient)(options.databaseUrl);
      await client.connect();
      connected = true;
      checks.push({
        name: 'Database connection',
        passed: true,
        detail: 'Connected using the configured secure PostgreSQL client.',
      });
    } catch {
      checks.push({
        name: 'Database connection',
        passed: false,
        detail: 'Connection failed; sensitive connection details are suppressed.',
      });
    }

    if (connected && client) {
      const recordCheck = async (
        name: string,
        action: () => Promise<void> | void
      ): Promise<void> => {
        try {
          await action();
          checks.push({ name, passed: true, detail: 'Verified.' });
        } catch (error) {
          checks.push({
            name,
            passed: false,
            detail: error instanceof ImportValidationError
              ? error.message
              : 'Check failed; database error details are suppressed.',
          });
        }
      };

      await recordCheck('CONNECT and public USAGE', async () => {
        await verifyDatabaseAndSchemaPrivileges(client!);
      });

      let tablePrivileges: Map<string, Record<string, unknown>> | undefined;
      try {
        tablePrivileges = await getDestinationTablePrivileges(client);
      } catch {
        checks.push({
          name: 'Table DML privileges',
          passed: false,
          detail: 'Privilege metadata could not be checked.',
        });
        checks.push({
          name: 'Ownership or BYPASSRLS',
          passed: false,
          detail: 'Role ownership metadata could not be checked.',
        });
      }
      if (tablePrivileges) {
        checks.push({
          name: 'Table DML privileges',
          passed: true,
          detail: 'All 33 tables grant required DML and exclude anon/authenticated DML.',
        });
        try {
          verifyTableDmlPrivileges(tablePrivileges);
        } catch (error) {
          checks[checks.length - 1] = {
            name: 'Table DML privileges',
            passed: false,
            detail: error instanceof ImportValidationError
              ? error.message
              : 'Privilege check failed; details suppressed.',
          };
        }
        try {
          verifyTableOwnershipOrRlsBypass(tablePrivileges);
          checks.push({
            name: 'Ownership or BYPASSRLS',
            passed: true,
            detail: 'Current role owns all required tables or has BYPASSRLS.',
          });
        } catch (error) {
          checks.push({
            name: 'Ownership or BYPASSRLS',
            passed: false,
            detail: error instanceof ImportValidationError
              ? error.message
              : 'Ownership check failed; details suppressed.',
          });
        }
      }

      await recordCheck('Schema and RLS compatibility', async () => {
        await verifyDestinationSchema(client!, false);
      });

      try {
        const nonEmptyTables = await findNonEmptyDestinationTables(client);
        checks.push({
          name: 'Destination emptiness',
          passed: nonEmptyTables.length === 0,
          detail: nonEmptyTables.length === 0
            ? 'All 33 destination tables are empty.'
            : `Non-empty tables: ${nonEmptyTables.join(', ')}.`,
        });
      } catch {
        checks.push({
          name: 'Destination emptiness',
          passed: false,
          detail: 'Could not verify destination table contents.',
        });
      }
    } else {
      for (const name of [
        'CONNECT and public USAGE',
        'Table DML privileges',
        'Ownership or BYPASSRLS',
        'Schema and RLS compatibility',
        'Destination emptiness',
      ]) {
        checks.push({
          name,
          passed: false,
          detail: 'Skipped because database connection failed.',
        });
      }
    }

    if (client) {
      try {
        await client.end();
      } catch {
        checks.push({
          name: 'Connection cleanup',
          passed: false,
          detail: 'Could not confirm clean connection shutdown.',
        });
      }
    }
  }

  const passed = checks.every((check) => check.passed);
  log('Read-only import readiness checks:');
  for (const check of checks) {
    log(`${check.passed ? 'PASS' : 'FAIL'}: ${check.name} — ${check.detail}`);
  }
  log(passed
    ? 'Readiness checks passed. No records were written or imported.'
    : 'Readiness checks failed. No records were written or imported.');

  return {
    checks,
    counts: plan?.counts,
    passed,
  };
}

function main(): void {
  const args = process.argv.slice(2);
  const allowedArgs = ['--apply', '--preflight-only'];
  if (
    args.some((arg) => !allowedArgs.includes(arg)) ||
    args.length > 1 ||
    (args.includes('--apply') && args.includes('--preflight-only'))
  ) {
    throw new ImportValidationError(
      'Use no argument for dry-run, --preflight-only for read-only database checks, or --apply to import.'
    );
  }
  const apply = args.includes('--apply');
  const preflightOnly = args.includes('--preflight-only');
  const dataDirectory = path.resolve(process.env.SCHOOL_DATA_DIR || 'data');
  const sourceFile = path.join(dataDirectory, 'northstar_erp_db.json');
  if (preflightOnly) {
    void runJsonPostgresPreflight({
      sourceFile,
      databaseUrl: process.env.SUPABASE_DATABASE_URL,
    }).then((report) => {
      if (!report.passed) process.exitCode = 1;
    }).catch(() => {
      console.error('Read-only preflight failed; sensitive details were suppressed.');
      process.exitCode = 1;
    });
    return;
  }
  void runJsonPostgresImport({
    sourceFile,
    apply,
    databaseUrl: apply ? process.env.SUPABASE_DATABASE_URL : undefined,
  }).catch((error: unknown) => {
    if (error instanceof ImportValidationError) {
      console.error(`Import refused: ${error.message}`);
    } else if (error instanceof Error && error.message.startsWith('Import committed,')) {
      console.error(error.message);
    } else if (error instanceof Error && error.message.startsWith('Import failed')) {
      console.error(error.message);
    } else {
      console.error('Import failed; no sensitive row values were logged.');
    }
    process.exitCode = 1;
  });
}

const invokedPath = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : '';
if (import.meta.url === invokedPath) {
  void import('dotenv/config').then(() => main());
}
