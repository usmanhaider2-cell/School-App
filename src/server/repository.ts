import { financeActions, type WriteScope } from './writeScope.ts';
import { portalFilter, type Viewer } from './portalRead.ts';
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

const columnSets = new Map(TABLE_NAMES.map(table => [table, new Set<string>(TABLE_COLUMNS[table])]));
const decodedNames = new Map<string, string>();

function decodeRow<T>(table: TableName, row: Record<string, unknown>): T {
  const decoded: Record<string, unknown> = {};
  for (const [column, rawValue] of Object.entries(row)) {
    if (column === 'user_role' || !columnSets.get(table)?.has(column)) continue;
    const alias = COLUMN_ALIASES[table]?.[column];
    let key = alias || decodedNames.get(column);
    if (!key) {
      key = camelCase(column);
      decodedNames.set(column, key);
    }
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

async function readTables(client: Pick<DatabaseClient, 'query'>, viewer?: Viewer, scope?: WriteScope): Promise<Map<TableName, Record<string, unknown>[]>> {
  const tables = new Map<TableName, Record<string, unknown>[]>();
  // Only identifiers from the static schema are interpolated. Preserve the
  // per-table ordering while fetching the snapshot in one network round trip.
  const names = scope?.tables ?? TABLE_NAMES;
  const queries = names.map((table) => {
    const ordering = table === 'challan_items'
      ? ' ORDER BY challan_id, id'
      : table === 'cash_handover_history'
        ? ' ORDER BY handover_id, created_at, id'
        : table === 'cash_handover_payments'
          ? ' ORDER BY handover_id, payment_id'
          : table === 'announcement_reads'
            ? ' ORDER BY announcement_id, user_id'
            : '';
    let columns = viewer
      ? TABLE_COLUMNS[table].map(name => `"${name}"`).join(', ')
      : '*, xmin::text AS __revision';
    // to_jsonb also works while an existing database awaits the additive migration.
    if (viewer && table === 'schools') columns += ", to_jsonb(schools)->'weekly_plans' AS weekly_plans";
    const where = viewer ? ' WHERE ' + portalFilter(table, viewer.role)
      : scope?.actorOnly && table === 'users' ? ' WHERE id = $1'
      : scope?.actorOnly && (table === 'user_permissions' || table === 'user_module_access') ? ' WHERE user_id = $1'
      : scope?.filter?.table === table ? ' WHERE ' + scope.filter.where : '';
    return `SELECT '${table}' AS source_table, COALESCE(json_agg(items), '[]'::json) AS records
            FROM (SELECT ${columns} FROM public."${table}"${where}${ordering}) AS items`;
  });
  const result = await client.query(queries.join(' UNION ALL '), viewer && viewer.role !== 'Admin' ? [viewer.id] : scope?.filter?.args ?? (scope?.actorOnly ? [scope.actorOnly] : undefined));
  for (const row of result.rows) {
    const table = row.source_table as TableName;
    if (!TABLE_NAMES.includes(table) || !Array.isArray(row.records) || tables.has(table)) {
      throw new Error('Invalid school database snapshot.');
    }
    tables.set(table, row.records);
  }
  if (tables.size !== names.length) throw new Error('Incomplete school database snapshot.');
  return tables;
}

// One statement gives a consistent snapshot. No write baseline, credential table
// contents or extra transaction round trips are needed to display the portal.
export async function readPortal(pool: DatabasePool, viewer: Viewer) {
  return assembleStorage(await readTables(pool, viewer)).erp;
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
  const plans = tables.get('schools')?.[0]?.weekly_plans;
  const erp = {
    ...(Array.isArray(plans) ? { timetables: plans } : {}),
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

export class CalendarConflict extends Error {}

type Guard = { actor: string; action: string; key: string; date: string };

// Capture read dependencies too: an insert (e.g. another payment or a new
// mark) has no original row for the per-row xmin update check to protect.
async function calendarSnapshot(client: DatabaseClient, guard?: Guard) {
  const attendance = guard?.action === 'SAVE_ATTENDANCE_BATCH';
  const marks = guard?.action === 'SAVE_ASSESSMENT_MARKS';
  const finance = guard && financeActions.has(guard.action);
  const extra = guard ? `,
      (SELECT xmin::text FROM public.users WHERE id=$1),
      (SELECT jsonb_agg(xmin::text ORDER BY permission) FROM public.user_permissions WHERE user_id=$1),
      (SELECT jsonb_agg(xmin::text ORDER BY module) FROM public.user_module_access WHERE user_id=$1)
      ${attendance || marks ? `,
        (SELECT jsonb_agg(jsonb_build_array(user_id, xmin::text) ORDER BY user_id)
         FROM public.student_profiles WHERE section_id=${attendance ? '$2' : '(SELECT section_id FROM public.assessments WHERE id=$2)'})` : ''}
      ${attendance ? `,
        (SELECT jsonb_agg(jsonb_build_array(id,xmin::text) ORDER BY id)
         FROM public.attendance_records WHERE section_id=$2 AND attendance_date=$3::date)` : ''}
      ${marks ? `,
        (SELECT xmin::text FROM public.assessments WHERE id=$2),
        (SELECT jsonb_agg(jsonb_build_array(id,xmin::text) ORDER BY id) FROM public.student_marks WHERE assessment_id=$2)` : ''}
      ${finance ? `,
        (SELECT md5(string_agg(id || ':' || xmin::text, ',' ORDER BY id)) FROM public.payments),
        (SELECT md5(string_agg(id || ':' || xmin::text, ',' ORDER BY id)) FROM public.fee_challans),
        (SELECT md5(string_agg(id || ':' || xmin::text, ',' ORDER BY id)) FROM public.fines),
        (SELECT md5(string_agg(id || ':' || xmin::text, ',' ORDER BY id)) FROM public.fee_structures)` : ''}` : '';
  const params = guard ? [guard.actor, ...(attendance || marks ? [guard.key] : []), ...(attendance ? [guard.date] : [])] : undefined;
  const result = await client.query(`
    SELECT jsonb_build_array(
      (SELECT jsonb_build_array(current_academic_year_id, xmin::text) FROM public.schools),
      (SELECT jsonb_agg(jsonb_build_array(id,teacher_id) ORDER BY id) FROM public.teacher_assignments),
      (SELECT jsonb_agg(id ORDER BY id) FROM public.users WHERE role='Teacher' AND status='Active'),
      (SELECT jsonb_agg(y ORDER BY id) FROM public.academic_years y),
      (SELECT jsonb_agg(t ORDER BY id) FROM public.academic_terms t),
      (SELECT jsonb_agg(jsonb_build_array(id, academic_year_id) ORDER BY id) FROM public.classes),
      (SELECT jsonb_agg(jsonb_build_array(id, term_id, scheduled_date, due_date) ORDER BY id) FROM public.assessments)
      ${extra}
    )::text AS snapshot
  `, params);
  return String(result.rows[0]?.snapshot);
}

export async function loadPostgresStorage(pool: DatabasePool, scope?: WriteScope, guard?: Guard): Promise<PersistedStorage> {
  // CREATE_SECTION has an atomic INSERT + audit CTE and a unique index.
  // Its validation read is one statement and is never diffed or persisted.
  if (scope?.sectionInsert) return assembleStorage(await readTables(pool, undefined, scope));
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const tables = await readTables(client, undefined, scope);
    const versions = new Map<string, string>();
    for (const [table, rows] of tables) {
      for (const row of rows) {
        if (typeof row.__revision !== 'string') throw new Error('Missing row version.');
        versions.set(key(table, row), row.__revision);
        delete row.__revision;
      }
    }
    const storage = assembleStorage(tables);
    baselines.set(storage.erp, {
      source: JSON.stringify(storage), versions, guard, calendar: await calendarSnapshot(client, guard),
    });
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

type Row = Record<string, unknown>;
type Baseline = {
  source: string;
  versions: Map<string, string>;
  calendar: string;
  guard?: Guard;
};

// Each request gets its own immutable comparison point. Never expose row
// versions, credentials or the comparison data in a client response.
const baselines = new WeakMap<ERPDatabaseState, Baseline>();
export class RecordConflict extends Error {
  constructor() { super('Another session changed this record. Refresh and try again.'); }
}

function key(table: TableName, row: Row) {
  return JSON.stringify([table, ...PRIMARY_KEY_COLUMNS[table].map(column => row[column])]);
}

function relationalRows(source: string, now: Date) {
  const digest = crypto.createHash('sha256').update(source).digest('hex');
  // The legacy JSON importer has a closed field list. Keep the new optional
  // school column separate while retaining the existing xmin-checked transaction.
  const data = JSON.parse(source);
  const plans = data.erp.timetables;
  delete data.erp.timetables;
  const plan = createMigrationPlan(data, digest, now);
  if (plans?.length) plan.rows.schools[0].weekly_plans = plans;
  // The import script temporarily clears this FK. Live transactions have
  // deferred constraints and write the parent before payments and mappings.
  const links = new Map(plan.paymentHandoverLinks.map(link => [link.paymentId, link.handoverId]));
  for (const row of plan.rows.payments) row.cash_handover_id = links.get(String(row.id)) ?? null;
  return plan.rows;
}

type Batch = { table: TableName; kind: 'insert' | 'update' | 'delete'; columns: string[]; rows: Row[] };

function changes(source: string, original?: Baseline) {
  // Generated read-receipt dates must be identical on both sides.
  const now = new Date();
  const after = relationalRows(source, now);
  const before = original && relationalRows(original.source, now);
  const batches: Batch[] = [];
  // The importer handles the two mapping/history tables after its main pass.
  const order: TableName[] = [...IMPORT_ORDER, 'cash_handover_payments', 'cash_handover_history'];
  for (const table of order) {
    const old = new Map<string, Row>();
    for (const row of before?.[table] ?? []) old.set(key(table, row), row);
    const inserts: Row[] = [];
    const updates = new Map<string, Batch>();
    for (const row of after[table]) {
      const id = key(table, row);
      const previous = old.get(id);
      if (!previous) {
        inserts.push(row);
        continue;
      }
      old.delete(id);
      const columns: string[] = TABLE_COLUMNS[table].filter(column => previous[column] !== row[column]);
      if (table === 'schools' && row.weekly_plans &&
          JSON.stringify(previous.weekly_plans) !== JSON.stringify(row.weekly_plans)) columns.push('weekly_plans');
      if (!columns.length) continue;
      const group = columns.join(',');
      if (!updates.has(group)) updates.set(group, { table, kind: 'update', columns, rows: [] });
      updates.get(group)!.rows.push(row);
    }
    // Only collections that support explicit revocation/consumption can delete.
    // Never infer deletion of an academic or financial record from a missing row.
    if (old.size) {
      if (!['user_module_access', 'user_permissions', 'signup_verifications'].includes(table)) {
        throw new Error('Unexpected removal from ' + table);
      }
      batches.push({ table, kind: 'delete', columns: [], rows: [...old.values()] });
    }
    batches.push(...updates.values());
    if (inserts.length) {
      const columns: string[] = [...TABLE_COLUMNS[table]];
      if (table === 'schools' && inserts[0].weekly_plans) {
        columns.push('weekly_plans');
        inserts[0].weekly_plans = JSON.stringify(inserts[0].weekly_plans);
      }
      batches.push({ table, kind: 'insert', columns, rows: inserts });
    }
  }
  return batches;
}

async function writeBatch(client: DatabaseClient, batch: Batch, versions: Map<string, string>) {
  const { table, kind, columns } = batch;
  const keys = PRIMARY_KEY_COLUMNS[table];
  const relation = `public."${table}"`;
  const returning = keys.map(column => `dst."${column}"`).join(', ') + ', dst.xmin::text AS revision';
  // All identifiers come from the fixed schema. Record values are bound parameters.
  for (let i = 0; i < batch.rows.length; i += 250) {
    const rows = batch.rows.slice(i, i + 250);
    let result: DatabaseQueryResult;
    if (kind === 'insert') {
      const values: unknown[] = [];
      const tuples = rows.map(row => '(' + columns.map(col => '$' + values.push(row[col])).join(', ') + ')');
      const names = columns.map(col => `"${col}"`).join(', ');
      result = await client.query(
        `INSERT INTO ${relation} AS dst (${names}) VALUES ${tuples.join(', ')}
         ON CONFLICT DO NOTHING RETURNING ${returning}`, values
      );
    } else {
      const input = rows.map(row => {
        const revision = versions.get(key(table, row));
        if (!revision) throw new RecordConflict();
        const fields = Object.fromEntries([...keys, ...columns].map(col => [col, row[col]]));
        return { revision, fields };
      });
      const match = keys.map(col => `dst."${col}" = src."${col}"`).join(' AND ');
      const set = columns.map(col => `"${col}" = src."${col}"`).join(', ');
      const command = kind === 'delete'
        ? `DELETE FROM ${relation} AS dst USING`
        : `UPDATE ${relation} AS dst SET ${set} FROM`;
      result = await client.query(
        `${command} jsonb_array_elements($1::jsonb) AS item(data)
         CROSS JOIN LATERAL jsonb_populate_record(NULL::${relation}, item.data->'fields') AS src
         WHERE ${match} AND dst.xmin::text = (item.data->>'revision')
         RETURNING ${returning}`, [JSON.stringify(input)]
      );
    }
    if (result.rows.length !== rows.length) throw new RecordConflict();
    for (const row of result.rows) {
      if (kind === 'delete') versions.delete(key(table, row));
      else versions.set(key(table, row), String(row.revision));
    }
  }
}

export async function persistPostgresStorage(
  pool: DatabasePool,
  storage: PersistedStorage,
  loadedState: ERPDatabaseState = storage.erp,
  reset?: { userId: string; email: string } | { userId: string; keepTokenHash?: string }
): Promise<number> {
  const original = baselines.get(loadedState);
  const source = JSON.stringify(storage);
  if (original?.source === source) return 0;
  const batches = changes(source, original);
  if (!batches.length) return 0;

  const versions = new Map(original?.versions);
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    await client.query('SET CONSTRAINTS ALL DEFERRED');
    if (original) {
      await client.query('SELECT id FROM public.schools FOR UPDATE');
      if (original.calendar !== await calendarSnapshot(client, original.guard)) {
        if (original.guard) throw new RecordConflict();
        throw new CalendarConflict('Calendar data changed. Refresh and try again.');
      }
    }
    if (reset && 'email' in reset) {
      // Re-check eligibility under lock. The credential xmin check below also
      // rejects a concurrent reset, password change, or newer recovery code.
      const valid = await client.query(
        `SELECT u.id FROM public.users u JOIN public.user_credentials c ON c.user_id = u.id
         WHERE u.id = $1 AND LOWER(u.email) = $2 AND u.status = 'Active'
           AND c.reset_expires_at > clock_timestamp() FOR UPDATE OF u, c`, [reset.userId, reset.email]);
      if (!valid.rows.length) throw new RecordConflict();
    }
    for (const batch of batches) {
      // Approval and enrollment share the school lock. An approval on a
      // second server can occur after the initial form validation.
      if (original && batch.table === 'student_profiles' && batch.kind === 'insert') {
        const conflict = await client.query(
          `SELECT 1 FROM public.student_signup_admissions a
           JOIN jsonb_to_recordset($1::jsonb) AS candidate(user_id text, admission_no text)
             ON a.user_id=candidate.user_id OR lower(a.admission_no)=lower(candidate.admission_no)
           WHERE a.user_id<>candidate.user_id OR lower(a.admission_no)<>lower(candidate.admission_no)
           LIMIT 1`, [JSON.stringify(batch.rows.map(({user_id, admission_no}) => ({user_id, admission_no})))]
        );
        if (conflict.rows.length) throw new RecordConflict();
      }
      await writeBatch(client, batch, versions);
    }
    if (reset && 'keepTokenHash' in reset && reset.keepTokenHash) {
      await client.query('DELETE FROM public.sessions WHERE user_id = $1 AND token_hash <> $2',
        [reset.userId, reset.keepTokenHash]);
    } else if (reset) {
      await client.query('DELETE FROM public.sessions WHERE user_id = $1', [reset.userId]);
    }
    const calendarChanged = batches.some(batch =>
      ['schools','academic_years','academic_terms','classes','assessments','teacher_assignments','users'].includes(batch.table));
    const calendar = !original || calendarChanged || original.guard ? await calendarSnapshot(client, original?.guard) : original.calendar;
    await client.query('COMMIT');
    baselines.set(storage.erp, { source, versions, calendar, guard: original?.guard });
    return batches.reduce((count, batch) => count + batch.rows.length, 0);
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


// A section and its audit entry are one atomic insert, even across app instances.
export async function insertSection(pool: DatabasePool, section: ClassSection, log: AuditLogEntry) {
  const result = await pool.query(
    `WITH added AS (
       INSERT INTO public.sections (id, class_id, name, class_teacher_id, capacity, room)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (class_id, lower(name)) DO NOTHING
       RETURNING id
     )
     INSERT INTO public.audit_logs
       (id, actor_id, actor_name, actor_role, action, module, target_ref, details, created_at)
     SELECT $7, $8, $9, $10, $11, $12, $13, $14, $15 FROM added
     RETURNING id`,
    [section.id, section.classId, section.name, section.classTeacherId || null, section.capacity,
      section.room, log.id, log.actorId, log.actorName, log.actorRole, log.action, log.module,
      log.targetRef, log.details, log.createdAt]
  );
  return result.rows.length === 1;
}
