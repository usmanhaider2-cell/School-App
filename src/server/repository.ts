import crypto from 'node:crypto';
import {
  IMPORT_ORDER,
  PRIMARY_KEY_COLUMNS,
  TABLE_COLUMNS,
  createMigrationPlan,
  type TableName,
} from '../../scripts/import-json-to-postgres.ts';
import type {
  AcademicYear,
  AcademicTerm,
  Announcement,
  Assessment,
  AttendanceAmendment,
  AttendanceRecord,
  AuditLogEntry,
  CashHandover,
  ChallanItem,
  ClassSection,
  EnrollmentHistoryRecord,
  ERPDatabaseState,
  FeeChallan,
  FeeStructure,
  FeedbackSubmission,
  FineRecord,
  NotificationItem,
  PaymentRecord,
  SchoolClass,
  SchoolSettings,
  StudentEvaluation,
  StudentMark,
  StudentProfile,
  Subject,
  TeacherAssignment,
  TeacherProfile,
  User,
} from '../types/erp.ts';
import type { CredentialRecord } from './credentials.ts';
import type {
  DatabaseClient,
  DatabasePool,
  DatabaseQueryResult,
} from './database.ts';

export interface PersistedStorage {
  erp: ERPDatabaseState;
  credentials: Record<string, CredentialRecord>;
  signupLinks?: Record<string, { email: string; expiresAt: number }>;
}

const TABLE_NAMES = Object.keys(TABLE_COLUMNS) as TableName[];
const NUMERIC_COLUMNS = new Set([
  'grade_level', 'capacity', 'max_marks', 'pass_marks', 'weightage_percent',
  'obtained_marks', 'tuition_fee', 'laboratory_fee', 'library_fee',
  'technology_fee', 'sports_fee', 'discount_amount', 'amount',
  'amount_collected', 'amount_handed_over',
]);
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
const COLUMN_ALIASES: Partial<Record<TableName, Record<string, string>>> = {
  attendance_records: { attendance_date: 'date' },
  attendance_amendments: { amendment_date: 'date' },
  feedback_submissions: { responded_by_name: 'respondedBy' },
};
function camelCase(value: string): string {
  return value.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

function decodeRow<T>(table: TableName, row: Record<string, unknown>): T {
  const decoded: Record<string, unknown> = {};
  for (const [column, rawValue] of Object.entries(row)) {
    if (column === 'user_role') continue;
    const alias = COLUMN_ALIASES[table]?.[column];
    const key = alias || camelCase(column);
    let value = rawValue;
     if (value instanceof Date) {
      // DATE columns arrive as a Date at local midnight. Keep them as
      // 'YYYY-MM-DD' so they pass validation and don't shift by timezone.
      const isDateOnly =
        value.getHours() === 0 &&
        value.getMinutes() === 0 &&
        value.getSeconds() === 0 &&
        value.getMilliseconds() === 0;
      value = isDateOnly
        ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
        : value.toISOString();
    }
    if (value !== null && NUMERIC_COLUMNS.has(column)) value = Number(value);
    if (value === null && NULLABLE_FOREIGN_KEYS.has(`${table}.${column}`)) value = '';
    decoded[key] = value;
  }
  return decoded as unknown as T;
}

function rowsFor<T>(
  tables: Map<TableName, Record<string, unknown>[]>,
  table: TableName
): T[] {
  return (tables.get(table) || []).map((row) => decodeRow<T>(table, row));
}

async function readTables(client: DatabaseClient): Promise<Map<TableName, Record<string, unknown>[]>> {
  const tables = new Map<TableName, Record<string, unknown>[]>();
  for (const table of TABLE_NAMES) {
    const ordering = table === 'challan_items'
      ? ' ORDER BY challan_id, id'
      : table === 'cash_handover_history'
        ? ' ORDER BY handover_id, created_at, id'
        : table === 'cash_handover_payments'
          ? ' ORDER BY handover_id, payment_id'
          : table === 'announcement_reads'
            ? ' ORDER BY announcement_id, user_id'
            : '';
    const result = await client.query(`SELECT * FROM public."${table}"${ordering}`);
    tables.set(table, result.rows);
  }
  return tables;
}

function oneRow(
  tables: Map<TableName, Record<string, unknown>[]>,
  table: TableName
): SchoolSettings {
  const rows = tables.get(table) || [];
  if (rows.length !== 1) {
    throw new Error(`Expected exactly one settings row in PostgreSQL table ${table}.`);
  }
  return decodeRow<SchoolSettings>(table, rows[0]);
}

function assembleStorage(tables: Map<TableName, Record<string, unknown>[]>): PersistedStorage {
  const schoolSettings = oneRow(tables, 'schools');
  const erp = {
    schoolSettings,
    academicYears: rowsFor<AcademicYear>(tables, 'academic_years'),
    academicTerms: rowsFor<AcademicTerm>(tables, 'academic_terms'),
    users: rowsFor<User>(tables, 'users'),
    studentProfiles: rowsFor<StudentProfile>(tables, 'student_profiles'),
    teacherProfiles: rowsFor<TeacherProfile>(tables, 'teacher_profiles'),
    classes: rowsFor<SchoolClass>(tables, 'classes'),
    sections: rowsFor<ClassSection>(tables, 'sections'),
    subjects: rowsFor<Subject>(tables, 'subjects'),
    teacherAssignments: rowsFor<TeacherAssignment>(tables, 'teacher_assignments'),
    enrollmentHistory: rowsFor<EnrollmentHistoryRecord>(tables, 'enrollment_history'),
    attendanceRecords: rowsFor<AttendanceRecord>(tables, 'attendance_records'),
    attendanceAmendments: rowsFor<AttendanceAmendment>(tables, 'attendance_amendments'),
    assessments: rowsFor<Assessment>(tables, 'assessments'),
    studentMarks: rowsFor<StudentMark>(tables, 'student_marks'),
    studentEvaluations: rowsFor<StudentEvaluation>(tables, 'student_evaluations'),
    feeStructures: rowsFor<FeeStructure>(tables, 'fee_structures'),
    feeChallans: rowsFor<FeeChallan>(tables, 'fee_challans'),
    payments: rowsFor<PaymentRecord>(tables, 'payments'),
    cashHandovers: rowsFor<CashHandover>(tables, 'cash_handovers'),
    fines: rowsFor<FineRecord>(tables, 'fines'),
    feedbackSubmissions: rowsFor<FeedbackSubmission>(tables, 'feedback_submissions'),
    announcements: rowsFor<Announcement>(tables, 'announcements'),
    notifications: rowsFor<NotificationItem>(tables, 'notifications'),
    auditLogs: rowsFor<AuditLogEntry>(tables, 'audit_logs'),
  } satisfies ERPDatabaseState;

  const permissions = new Map<string, string[]>();
  for (const row of tables.get('user_permissions') || []) {
    const userId = String(row.user_id);
    permissions.set(userId, [...(permissions.get(userId) || []), String(row.permission)]);
  }
  const moduleAccess = new Map<string, Record<string, 'view' | 'manage'>>();
  for (const row of tables.get('user_module_access') || []) {
    const userId = String(row.user_id);
    const access = moduleAccess.get(userId) || {};
    access[String(row.module)] = row.access_level as 'view' | 'manage';
    moduleAccess.set(userId, access);
  }
  erp.users = erp.users.map((user) => {
    const access = moduleAccess.get(user.id);
    return {
      ...user,
      permissions: permissions.get(user.id) ?? (user.role === 'Admin' ? [] : undefined),
      moduleAccess: access,
    };
  });

  const challanItems = new Map<string, ERPDatabaseState['feeChallans'][number]['items']>();
  for (const row of tables.get('challan_items') || []) {
    const item: ChallanItem = {
      id: String(row.id),
      label: String(row.label),
      category: String(row.category) as ChallanItem['category'],
      amount: Number(row.amount),
    };
    challanItems.set(String(row.challan_id), [...(challanItems.get(String(row.challan_id)) || []), item]);
  }
  erp.feeChallans = erp.feeChallans.map((challan) => ({
    ...challan,
    items: challanItems.get(challan.id) || [],
  }));

  const handoverPayments = new Map<string, string[]>();
  for (const row of tables.get('cash_handover_payments') || []) {
    const handoverId = String(row.handover_id);
    handoverPayments.set(handoverId, [
      ...(handoverPayments.get(handoverId) || []),
      String(row.payment_id),
    ]);
  }
  const handoverHistory = new Map<string, ERPDatabaseState['cashHandovers'][number]['history']>();
  for (const row of tables.get('cash_handover_history') || []) {
    const history: CashHandover['history'][number] = {
      action: String(row.action) as CashHandover['history'][number]['action'],
      actorId: String(row.actor_id),
      actorName: String(row.actor_name),
      note: String(row.note),
      createdAt: row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
    };
    handoverHistory.set(String(row.handover_id), [
      ...(handoverHistory.get(String(row.handover_id)) || []),
      history,
    ]);
  }
  erp.cashHandovers = erp.cashHandovers.map((handover) => ({
    ...handover,
    paymentIds: handoverPayments.get(handover.id) || [],
    history: handoverHistory.get(handover.id) || [],
  }));

  const announcementReads = new Map<string, string[]>();
  for (const row of tables.get('announcement_reads') || []) {
    const announcementId = String(row.announcement_id);
    announcementReads.set(announcementId, [
      ...(announcementReads.get(announcementId) || []),
      String(row.user_id),
    ]);
  }
  erp.announcements = erp.announcements.map((announcement) => ({
    ...announcement,
    readByUserIds: announcementReads.get(announcement.id) || [],
  }));

  const credentials: PersistedStorage['credentials'] = {};
  for (const row of tables.get('user_credentials') || []) {
    const userId = String(row.user_id);
    const expiresAt = row.reset_expires_at === null
      ? undefined
      : new Date(String(row.reset_expires_at)).getTime();
    credentials[userId] = {
      userId,
      passwordHash: String(row.password_hash),
      salt: String(row.password_salt),
      ...(row.reset_token_hash ? { resetToken: String(row.reset_token_hash) } : {}),
      ...(expiresAt !== undefined ? { resetExpiresAt: expiresAt } : {}),
    };
  }
  const signupLinks: NonNullable<PersistedStorage['signupLinks']> = {};
  for (const row of tables.get('signup_verifications') || []) {
    signupLinks[String(row.token_hash)] = {
      email: String(row.email),
      expiresAt: new Date(String(row.expires_at)).getTime(),
    };
  }

  return { erp, credentials, signupLinks };
}

export async function loadPostgresStorage(pool: DatabasePool): Promise<PersistedStorage> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const tables = await readTables(client);
    const storage = assembleStorage(tables);
    await client.query('COMMIT');
    return storage;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      throw new Error('PostgreSQL read failed and the read transaction could not be rolled back.');
    }
    throw error;
  } finally {
    client.release();
  }
}

async function removeStaleAccessRows(
  client: DatabaseClient,
  table: 'user_permissions' | 'user_module_access',
  rows: Record<string, unknown>[]
): Promise<void> {
  const expected = new Set(rows.map((row) =>
    JSON.stringify(table === 'user_permissions'
      ? [row.user_id, row.permission]
      : [row.user_id, row.module])
  ));
  const keyColumn = table === 'user_permissions' ? 'permission' : 'module';
  const existing = await client.query(`SELECT user_id, "${keyColumn}" FROM public."${table}"`);
  for (const row of existing.rows) {
    const key = JSON.stringify([row.user_id, row[keyColumn]]);
    if (!expected.has(key)) {
      await client.query(
        `DELETE FROM public."${table}" WHERE user_id = $1 AND "${keyColumn}" = $2`,
        [row.user_id, row[keyColumn]]
      );
    }
  }
}

async function upsertRows(
  client: DatabaseClient,
  table: TableName,
  rows: Record<string, unknown>[]
): Promise<void> {
  const columns = TABLE_COLUMNS[table];
  const primaryKeys = PRIMARY_KEY_COLUMNS[table];
  const updates = columns.filter((column) => !primaryKeys.includes(column));
  const columnSql = columns.map((column) => `"${column}"`).join(', ');
  const valuesSql = columns.map((_column, index) => `$${index + 1}`).join(', ');
  const conflictSql = primaryKeys.map((column) => `"${column}"`).join(', ');
  const actionSql = updates.length
    ? `DO UPDATE SET ${updates.map((column) => `"${column}" = EXCLUDED."${column}"`).join(', ')}`
    : 'DO NOTHING';
  const sql = `INSERT INTO public."${table}" (${columnSql}) VALUES (${valuesSql}) ON CONFLICT (${conflictSql}) ${actionSql}`;
  for (const row of rows) {
    await client.query(sql, columns.map((column) => row[column]));
  }
}

export async function persistPostgresStorage(
  pool: DatabasePool,
  storage: PersistedStorage
): Promise<void> {
  const source = JSON.stringify(storage);
  const digest = crypto.createHash('sha256').update(source).digest('hex');
  const plan = createMigrationPlan(storage, digest);
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    await client.query('SET CONSTRAINTS ALL DEFERRED');
    await removeStaleAccessRows(client, 'user_permissions', plan.rows.user_permissions);
    await removeStaleAccessRows(client, 'user_module_access', plan.rows.user_module_access);
    for (const table of IMPORT_ORDER) {
      await upsertRows(client, table, plan.rows[table]);
    }
    for (const link of plan.paymentHandoverLinks) {
      await client.query(
        'UPDATE public."payments" SET cash_handover_id = $1 WHERE id = $2',
        [link.handoverId, link.paymentId]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        throw new Error('PostgreSQL write failed and the transaction could not be rolled back.');
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

