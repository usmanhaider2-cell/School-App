import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createEmptyERPState } from '../src/data/emptyState.ts';
import {
  ImportValidationError,
  TABLE_COLUMNS,
  normalizeEmptyForeignKey,
  runJsonPostgresImport,
  runJsonPostgresPreflight,
  buildSecurePgConnectionConfig,
  type PgClientLike,
  type PgQueryResult,
  type TableName,
  EXPECTED_NULLABLE_COLUMNS,
  EXPECTED_COLUMN_DEFAULTS,
  EXPECTED_UNIQUE_COLUMN_SETS,
  EXPECTED_FOREIGN_KEYS,
  EXPECTED_CHECK_CONSTRAINTS,
} from './import-json-to-postgres.ts';

const REQUIRED_CONSTRAINTS = [
  'teacher_profiles_user_role_fk',
  'teacher_assignments_class_fk',
  'assessments_class_fk',
  'assessments_term_fk',
  'payments_handover_mapping_fk',
];

function sourceData(withCredential = false): Record<string, unknown> {
  const erp = createEmptyERPState();
  erp.schoolSettings = {
    ...erp.schoolSettings,
    id: 'school-1',
    name: 'Test School',
    code: 'TEST',
    updatedAt: '',
  };
  const credentials: Record<string, unknown> = {};
  if (withCredential) {
    erp.users.push({
      id: 'user-test-1',
      email: 'test@example.invalid',
      username: 'test-user',
      fullName: 'Test User',
      role: 'Admin',
      status: 'Active',
      phone: '',
      lastLoginAt: null,
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
      permissions: [],
      moduleAccess: {},
    });
    credentials['user-test-1'] = {
      userId: 'user-test-1',
      passwordHash: 'a'.repeat(128),
      salt: 'b'.repeat(32),
    };
  }
  return { erp, credentials, signupLinks: {} };
}

function createSourceFile(data: unknown): { directory: string; sourceFile: string } {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'school-import-test-'));
  const sourceFile = path.join(directory, 'source.json');
  fs.writeFileSync(sourceFile, JSON.stringify(data), 'utf8');
  return { directory, sourceFile };
}

function mockCheckDefinition(signatures: readonly string[]): string {
  const expressions = signatures.map((signature) => {
    const anyCheck = /^([a-z_]+)in\((.*)\)$/.exec(signature);
    if (anyCheck) {
      const values = anyCheck[2]
        .split(',')
        .map((value) => `${value}::text`)
        .join(', ');
      return `${anyCheck[1]} = ANY (ARRAY[${values}])`;
    }
    const anyPrefix = /^([a-z_]+)in\($/.exec(signature);
    return anyPrefix
      ? `${anyPrefix[1]} = ANY (ARRAY['mock'::text])`
      : signature;
  });
  return `CHECK (${expressions.join(' AND ')})`;
}

class MockClient implements PgClientLike {
  readonly queries: string[] = [];
  connected = false;
  ended = false;
  private insertCount = 0;
  private readonly insertedTables = new Set<string>();

  constructor(
    private readonly options: {
      existingTable?: string;
      failOnInsert?: boolean;
      failAfterInserts?: number;
      missingConnect?: boolean;
      missingUsage?: boolean;
      missingTableDml?: string;
      missingOwnership?: boolean;
      missingRls?: string;
      incorrectFk?: string;
      incorrectUnique?: string;
      incorrectNullability?: string;
      incorrectDefault?: string;
      incorrectCheck?: string;
      splitGroupedCheck?: string;
      omitAuditLogsRoleCheck?: boolean;
      incorrectIndexPredicate?: string;
      incorrectPaymentCollectionValues?: boolean;
    } = {}
  ) {}

  async connect(): Promise<void> {
    this.connected = true;
  }

  async end(): Promise<void> {
    this.ended = true;
  }

  async query(sql: string, values: unknown[] = []): Promise<PgQueryResult> {
    this.queries.push(sql);
    if (sql === 'SELECT current_schema() AS schema_name') {
      return { rows: [{ schema_name: 'public' }], rowCount: 1 };
    }
    if (sql.includes('has_database_privilege')) {
      return {
        rows: [{ can_connect: this.options.missingConnect ? false : true }],
        rowCount: 1,
      };
    }
    if (sql.includes('has_schema_privilege')) {
      return {
        rows: [{ can_use_schema: this.options.missingUsage ? false : true }],
        rowCount: 1,
      };
    }
    if (sql.includes('FROM information_schema.columns')) {
      const tables = values[1] as string[];
      const rows = tables.flatMap((table) =>
        (TABLE_COLUMNS as Record<string, readonly string[]>)[table].map((column_name) => {
          let data_type = 'text';
          if (
            column_name === 'amount' ||
            column_name === 'amount_collected' ||
            column_name === 'amount_handed_over' ||
            column_name === 'discount_amount' ||
            column_name === 'max_marks' ||
            column_name === 'pass_marks' ||
            column_name === 'obtained_marks' ||
            column_name === 'weightage_percent' ||
            /(_fee)$/.test(column_name)
          ) data_type = 'numeric';
          if (/(_at|expires_at)$/.test(column_name)) data_type = 'timestamp with time zone';
          if (column_name === 'date_of_birth' || /(_date|joining_date|due_date|issue_date)$/.test(column_name)) data_type = 'date';
          if (
            column_name === 'allow_decimal_marks' ||
            column_name === 'approved_leave_counts_as_present' ||
            column_name === 'teacher_can_view_fee_status' ||
            column_name === 'teacher_fee_collection_enabled' ||
            column_name === 'is_current' ||
            column_name === 'is_active' ||
            column_name === 'is_elective' ||
            column_name === 'remarks_visible_to_student' ||
            column_name === 'is_visible_to_student' ||
            column_name === 'is_pinned' ||
            column_name === 'is_read'
          ) data_type = 'boolean';
          if (/^(grade_level|capacity|attendance_edit_window_days)$/.test(column_name)) data_type = 'integer';
          const nullable = (EXPECTED_NULLABLE_COLUMNS[table as TableName] || []).includes(column_name);
          let isNullable = nullable ? 'YES' : 'NO';
          let columnDefault = EXPECTED_COLUMN_DEFAULTS[table as TableName]?.[column_name] ?? null;
          if (
            this.options.incorrectNullability &&
            table === this.options.incorrectNullability &&
            column_name === 'id'
          ) isNullable = 'YES';
          if (
            this.options.incorrectDefault &&
            table === this.options.incorrectDefault &&
            column_name === 'status'
          ) columnDefault = "'Wrong'";
          return {
            table_name: table,
            column_name,
            data_type,
            udt_name: '',
            is_nullable: isNullable,
            column_default: columnDefault,
          };
        })
      );
      return { rows, rowCount: rows.length };
    }
    if (sql.includes("has_table_privilege(current_user")) {
      const tables = values[1] as string[];
      const rows = tables.map((table) => ({
        table_name: table,
        current_select: this.options.missingTableDml !== table,
        current_insert: this.options.missingTableDml !== table,
        current_update: this.options.missingTableDml !== table,
        current_delete: this.options.missingTableDml !== table,
        table_owned: this.options.missingOwnership ? false : true,
        role_bypasses_rls: false,
        anon_granted: false,
        authenticated_granted: false,
      }));
      return { rows, rowCount: rows.length };
    }
    if (sql.includes('FROM pg_roles')) {
      return { rows: [{ role_bypasses_rls: false }], rowCount: 1 };
    }
    if (sql.includes('COUNT(*)::text AS row_count')) {
      const tableMatch = /public\."([^"]+)"/.exec(sql);
      const table = tableMatch?.[1];
      const count = table && this.insertedTables.has(table) ? '1' : '0';
      return { rows: [{ row_count: count, distinct_count: count }], rowCount: 1 };
    }
    if (sql.includes('COALESCE(SUM')) {
      return { rows: [{ total: '0' }], rowCount: 1 };
    }
    if (sql.includes('FROM public."user_credentials"')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('FROM pg_class')) {
      const tables = values[1] as string[];
      const rows = tables.map((relname) => ({
        relname,
        relrowsecurity: this.options.missingRls !== relname,
      }));
      return { rows, rowCount: rows.length };
    }
    if (sql.includes('FROM pg_constraint')) {
      const tables = values[1] as string[];
      const castsCatalogNamesToText = (sql.match(/a\.attname::text/g) || []).length === 2;
      const asPgNameArray = (columns: string[]): string =>
        `{${columns.map((column) => `"${column}"`).join(',')}}`;
      const catalogColumns = (columns: string[]): string[] | string =>
        castsCatalogNamesToText ? columns : asPgNameArray(columns);
      const rows: Record<string, unknown>[] = [];
      for (const table of tables) {
        const columns = (TABLE_COLUMNS as Record<string, readonly string[]>)[table];
        const primary = table === 'user_permissions' || table === 'user_module_access'
          || table === 'cash_handover_payments' || table === 'announcement_reads'
          ? columns.slice(0, 2)
          : [columns[0]];
        rows.push({
          table_name: table,
          conname: `${table}_pkey`,
          contype: 'p',
          condeferrable: false,
          condeferred: false,
          local_columns: catalogColumns(primary),
          foreign_table: '',
          foreign_columns: [],
          definition: 'PRIMARY KEY',
        });
        for (const uniqueColumns of EXPECTED_UNIQUE_COLUMN_SETS[table as TableName] || []) {
          let localColumns = [...uniqueColumns];
          if (this.options.incorrectUnique === table) localColumns = [columns[0], 'wrong_column'];
          rows.push({
            table_name: table,
            conname: `${table}_unique_${localColumns.join('_')}`,
            contype: 'u',
            condeferrable: false, condeferred: false,
            local_columns: catalogColumns(localColumns),
            foreign_table: '',
            foreign_columns: [],
            definition: 'UNIQUE',
          });
        }
        for (const signatures of EXPECTED_CHECK_CONSTRAINTS[table as TableName] || []) {
          if (this.options.omitAuditLogsRoleCheck && table === 'audit_logs') continue;
          const paymentSignature = signatures[0];
          let definition = mockCheckDefinition(signatures);
          if (table === 'payments' && paymentSignature === 'verified_byisnull') {
            definition = `CHECK (CASE
              WHEN verification_status IS NULL THEN verified_by IS NULL AND verified_at IS NULL
              WHEN verification_status = 'Confirmed'::text THEN collection_source = ANY (ARRAY['School Office'::text, 'Teacher'::text]) AND verified_by IS NULL AND verified_at IS NULL
              ELSE false END)`;
          } else if (
            table === 'payments' &&
            paymentSignature === "collection_sourcein('school office','teacher','bank')"
          ) {
            const values = this.options.incorrectPaymentCollectionValues
              ? "'School Office'::text, 'Teacher'::text"
              : "'School Office'::text, 'Teacher'::text, 'Bank'::text";
            definition = `CHECK (collection_source = ANY (ARRAY[${values}]))`;
          }
          if (this.options.incorrectCheck === table) {
            definition = 'CHECK (always_false = true)';
          }
          const checkGroups = this.options.splitGroupedCheck === table && signatures.length > 1
            ? signatures.map((signature) => [signature])
            : [signatures];
          for (const checkGroup of checkGroups) {
            const paymentConstraintNames: Record<string, string> = {
              'amount>0': 'payments_amount_check',
              'methodin(': 'payments_method_check',
              'verification_statusin(': 'payments_verification_status_check',
              "collection_sourcein('school office','teacher','bank')": 'payments_collection_source_check',
              'cash_handover_statusin(': 'payments_cash_handover_status_check',
              'verified_byisnull': 'payments_check',
              'cash_handover_idisnull': 'payments_check1',
            };
            rows.push({
              table_name: table,
              conname: table === 'payments'
                ? paymentConstraintNames[checkGroup[0]] || `${table}_check_${checkGroup.join('_')}`
                : `${table}_check_${checkGroup.join('_')}`,
              contype: 'c',
              condeferrable: false, condeferred: false,
              local_columns: [],
              foreign_table: '',
              foreign_columns: [],
              definition: this.options.splitGroupedCheck === table && signatures.length > 1
                ? mockCheckDefinition(checkGroup)
                : definition,
            });
          }
        }
        for (const foreign of EXPECTED_FOREIGN_KEYS[table as TableName] || []) {
          const isHandover = table === 'payments'
            && foreign.localColumns.join(',') === 'id,cash_handover_id';
          const incorrect = this.options.incorrectFk === table;
          const conname = table === 'teacher_profiles'
            ? 'teacher_profiles_user_role_fk'
            : table === 'teacher_assignments' && foreign.localColumns.join(',') === 'class_id'
              ? 'teacher_assignments_class_fk'
              : table === 'assessments' && foreign.localColumns.join(',') === 'class_id'
                ? 'assessments_class_fk'
                : table === 'assessments' && foreign.localColumns.join(',') === 'term_id'
                  ? 'assessments_term_fk'
                  : isHandover
                    ? 'payments_handover_mapping_fk'
                    : `${table}_fk_${foreign.localColumns.join('_')}`;
          rows.push({
            table_name: table,
            conname,
            contype: 'f',
            condeferrable: isHandover,
            condeferred: isHandover,
            local_columns: catalogColumns(incorrect ? [columns[0]] : [...foreign.localColumns]),
            foreign_table: incorrect ? 'wrong_table' : foreign.foreignTable,
            foreign_columns: catalogColumns(incorrect ? ['wrong_id'] : [...foreign.foreignColumns]),
            definition: 'FOREIGN KEY',
          });
        }
      }
      const decodedRows: Record<string, unknown>[] = castsCatalogNamesToText
        ? rows
        : rows.map((row) => ({
          ...row,
          local_columns: row.local_columns === undefined ? undefined : String(row.local_columns),
          foreign_columns: row.foreign_columns === undefined ? undefined : String(row.foreign_columns),
        }));
      const paymentCheckOrder = [
        'payments_amount_check',
        'payments_cash_handover_status_check',
        'payments_check',
        'payments_check1',
        'payments_collection_source_check',
        'payments_method_check',
        'payments_verification_status_check',
      ];
      const paymentChecks = decodedRows
        .filter((row) => row.table_name === 'payments' && row.contype === 'c')
        .sort((left, right) =>
          paymentCheckOrder.indexOf(String(left.conname)) -
          paymentCheckOrder.indexOf(String(right.conname))
        );
      let nextPaymentCheck = 0;
      const orderedRows = decodedRows.map((row) =>
        row.table_name === 'payments' && row.contype === 'c'
          ? paymentChecks[nextPaymentCheck++]
          : row
      );
      return { rows: orderedRows, rowCount: orderedRows.length };
    }
    if (sql.includes('FROM pg_indexes')) {
      const names = [
        'schools_singleton_idx', 'users_email_lower_unique_idx', 'users_username_lower_unique_idx',
        'classes_name_lower_unique_idx', 'sections_class_name_lower_unique_idx',
        'subjects_code_lower_unique_idx', 'teacher_profiles_employee_id_lower_unique_idx',
        'student_profiles_admission_no_lower_unique_idx',
        'fee_challans_active_student_period_unique_idx',
        'payments_reference_active_lower_unique_idx',
      ];
      const rows = names.map((indexname) => {
        let indexdef = `CREATE UNIQUE INDEX ${indexname} ON public.mock USING btree`;
        if (indexname.includes('email')) indexdef += ' (lower(email))';
        else if (indexname.includes('username')) indexdef += ' (lower(username))';
        else if (indexname.includes('name')) indexdef += ' (lower(name))';
        else if (indexname.includes('code')) indexdef += ' (lower(code))';
        else if (indexname.includes('employee')) indexdef += ' (lower(employee_id))';
        else if (indexname.includes('admission')) indexdef += ' (lower(admission_no))';
        else if (indexname === 'fee_challans_active_student_period_unique_idx') {
          const predicate = this.options.incorrectIndexPredicate === indexname
            ? "status = 'Cancelled'::text"
            : "status <> 'Cancelled'::text";
          indexdef += ` (student_id, lower(fee_period)) WHERE (${predicate})`;
        } else if (indexname.includes('reference')) {
          indexdef += " (lower(reference_no)) WHERE (verification_status IS DISTINCT FROM 'Rejected'::text)";
        }
        else if (indexname === 'schools_singleton_idx') indexdef += ' ((true))';
        return { tablename: 'mock', indexname, indexdef };
      });
      return { rows, rowCount: rows.length };
    }
    if (sql.includes("has_table_privilege(current_user")) {
      const tables = values[1] as string[];
      const rows = tables.map((table) => ({
        table_name: table,
        current_select: this.options.missingTableDml !== table,
        current_insert: this.options.missingTableDml !== table,
        current_update: this.options.missingTableDml !== table,
        current_delete: this.options.missingTableDml !== table,
        table_owned: this.options.missingOwnership ? false : true,
        role_bypasses_rls: false,
        anon_granted: false,
        authenticated_granted: false,
      }));
      return { rows, rowCount: rows.length };
    }
    if (sql.includes('SELECT EXISTS')) {
      const tableMatch = /public\."([^"]+)"/.exec(sql);
      return {
        rows: [{ has_rows: tableMatch?.[1] === this.options.existingTable }],
        rowCount: 1,
      };
    }
    if (sql.startsWith('INSERT INTO')) {
      this.insertCount++;
      const tableMatch = /INSERT INTO public\."([^"]+)"/.exec(sql);
      if (tableMatch) this.insertedTables.add(tableMatch[1]);
      if (
        this.options.failOnInsert ||
        (this.options.failAfterInserts !== undefined &&
          this.insertCount > this.options.failAfterInserts)
      ) {
        throw new Error('simulated database failure');
      }
    }
    return { rows: [], rowCount: 1 };
  }
}

test('dry run validates and logs only a summary without creating a database client', async () => {
  const secretHash = 'c'.repeat(128);
  const secretSalt = 'd'.repeat(32);
  const data = sourceData(true);
  const credential = (data.credentials as Record<string, Record<string, string>>)['user-test-1'];
  credential.passwordHash = secretHash;
  credential.salt = secretSalt;
  const file = createSourceFile(data);
  try {
    const logs: string[] = [];
    let clientCreated = false;
    const plan = await runJsonPostgresImport({
      sourceFile: file.sourceFile,
      now: new Date('2025-02-01T00:00:00.000Z'),
      clientFactory: () => {
        clientCreated = true;
        throw new Error('dry run must not create a client');
      },
      log: (message) => logs.push(message),
    });
    assert.equal(clientCreated, false);
    assert.equal(plan.counts.users, 1);
    assert.equal(plan.counts.user_credentials, 1);
    const output = logs.join('\n');
    assert.match(output, /DRY RUN/);
    assert.equal(output.includes(secretHash), false);
    assert.equal(output.includes(secretSalt), false);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('validation errors prevent creation of a database client', async () => {
  const data = sourceData();
  delete (data.erp as Record<string, unknown>).payments;
  const file = createSourceFile(data);
  let clientCreated = false;
  try {
    await assert.rejects(
      runJsonPostgresImport({
        sourceFile: file.sourceFile,
        apply: true,
        databaseUrl: 'postgresql://test.invalid/db',
        clientFactory: () => {
          clientCreated = true;
          throw new Error('validation must happen before connecting');
        },
        log: () => undefined,
      }),
      ImportValidationError
    );
    assert.equal(clientCreated, false);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('database failure rolls back the transaction', async () => {
  const file = createSourceFile(sourceData());
  const client = new MockClient({ failOnInsert: true });
  try {
    await assert.rejects(
      runJsonPostgresImport({
        sourceFile: file.sourceFile,
        apply: true,
        databaseUrl: 'postgresql://test.invalid/db',
        clientFactory: () => client,
        log: () => undefined,
      }),
      /transaction was rolled back/
    );
    assert.equal(client.queries.includes('BEGIN ISOLATION LEVEL SERIALIZABLE'), true);
    assert.equal(client.queries.includes('ROLLBACK'), true);
    assert.equal(client.queries.includes('COMMIT'), false);
    assert.equal(client.ended, true);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('non-empty destination tables are refused before any insert', async () => {
  const file = createSourceFile(sourceData());
  const client = new MockClient({ existingTable: 'users' });
  try {
    await assert.rejects(
      runJsonPostgresImport({
        sourceFile: file.sourceFile,
        apply: true,
        databaseUrl: 'postgresql://test.invalid/db',
        clientFactory: () => client,
        log: () => undefined,
      }),
      /Destination table users is not empty/
    );
    assert.equal(client.queries.some((query) => query.startsWith('INSERT INTO')), false);
    assert.equal(client.queries.includes('ROLLBACK'), true);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('empty-string conversion is limited to documented nullable foreign keys', () => {
  assert.equal(normalizeEmptyForeignKey('sections', 'class_teacher_id', ''), null);
  assert.equal(normalizeEmptyForeignKey('student_evaluations', 'subject_id', ''), null);
  assert.equal(normalizeEmptyForeignKey('payments', 'notes', ''), '');
  assert.equal(normalizeEmptyForeignKey('users', 'email', ''), '');
});

test('complete apply import succeeds with full schema metadata and exact TEXT IDs', async () => {
  const file = createSourceFile(sourceData(false));
  const client = new MockClient();
  try {
    const plan = await runJsonPostgresImport({
      sourceFile: file.sourceFile,
      apply: true,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => client,
      log: () => undefined,
    });
    assert.equal(plan.counts.schools, 1);
    assert.equal(plan.counts.users, 0);
    assert.equal(plan.counts.user_credentials, 0);
    assert.equal(plan.rows.schools[0].current_academic_year_id, null);
    assert.equal(client.queries.includes('BEGIN ISOLATION LEVEL SERIALIZABLE'), true);
    assert.equal(client.queries.includes('COMMIT'), true);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('cash handover and payment circular writes use the required order', async () => {
  const file = createSourceFile(sourceData());
  const client = new MockClient();
  try {
    await runJsonPostgresImport({
      sourceFile: file.sourceFile,
      apply: true,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => client,
      log: () => undefined,
    });
    const firstPayment = client.queries.findIndex((sql) => sql.startsWith('INSERT INTO public."payments"'));
    const mapping = client.queries.findIndex((sql) => sql.startsWith('INSERT INTO public."cash_handover_payments"'));
    const firstHandover = client.queries.findIndex((sql) => sql.startsWith('INSERT INTO public."cash_handovers"'));
    assert.equal(firstPayment === -1, true);
    assert.equal(firstHandover === -1, true);
    assert.equal(mapping === -1, true);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('schema preflight failure stops before destination checks or inserts', async () => {
  const file = createSourceFile(sourceData());
  class FailingSchemaClient extends MockClient {
    override async query(sql: string, values: unknown[] = []): Promise<PgQueryResult> {
      if (sql.includes('FROM information_schema.columns')) {
        return { rows: [], rowCount: 0 };
      }
      return super.query(sql, values);
    }
  }
  const client = new FailingSchemaClient();
  try {
    await assert.rejects(
      runJsonPostgresImport({
        sourceFile: file.sourceFile,
        apply: true,
        databaseUrl: 'postgresql://test.invalid/db',
        clientFactory: () => client,
        log: () => undefined,
      }),
      /Required table .* is missing/
    );
    assert.equal(client.queries.some((query) => query.startsWith('INSERT INTO')), false);
    assert.equal(client.queries.includes('ROLLBACK'), true);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('rollback occurs after several successful inserts then a failure', async () => {
  const file = createSourceFile(sourceData(true));
  const client = new MockClient({ failAfterInserts: 2 });
  try {
    await assert.rejects(
      runJsonPostgresImport({
        sourceFile: file.sourceFile,
        apply: true,
        databaseUrl: 'postgresql://test.invalid/db',
        clientFactory: () => client,
        log: () => undefined,
      }),
      /transaction was rolled back/
    );
    assert.equal(client.queries.filter((sql) => sql.startsWith('INSERT INTO')).length >= 3, true);
    assert.equal(client.queries.includes('ROLLBACK'), true);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('missing database CONNECT or schema USAGE stops before insert', async () => {
  for (const option of [
    { missingConnect: true },
    { missingUsage: true },
  ]) {
    const file = createSourceFile(sourceData());
    const client = new MockClient(option);
    try {
      await assert.rejects(
        runJsonPostgresImport({
          sourceFile: file.sourceFile,
          apply: true,
          databaseUrl: 'postgresql://test.invalid/db',
          clientFactory: () => client,
          log: () => undefined,
        }),
        /Required (database CONNECT|public-schema USAGE) privilege/
      );
      assert.equal(client.queries.some((query) => query.startsWith('INSERT INTO')), false);
    } finally {
      fs.rmSync(file.directory, { recursive: true, force: true });
    }
  }
});

test('missing table DML privilege or ownership/BYPASSRLS stops before insert', async () => {
  for (const option of [
    { missingTableDml: 'users' },
    { missingOwnership: true },
  ]) {
    const file = createSourceFile(sourceData());
    const client = new MockClient(option);
    try {
      await assert.rejects(
        runJsonPostgresImport({
          sourceFile: file.sourceFile,
          apply: true,
          databaseUrl: 'postgresql://test.invalid/db',
          clientFactory: () => client,
          log: () => undefined,
        }),
        /Required database privilege assumptions|Table ownership or BYPASSRLS/i
      );
      assert.equal(client.queries.some((query) => query.startsWith('INSERT INTO')), false);
    } finally {
      fs.rmSync(file.directory, { recursive: true, force: true });
    }
  }
});

test('incorrect FK mapping, unique constraint, or RLS stops before insert', async () => {
  for (const [option, pattern] of [
    [{ incorrectFk: 'sections' }, /foreign-key mapping|foreign keys/i],
    [{ incorrectUnique: 'fee_challans' }, /unique constraints/i],
    [{ missingRls: 'users' }, /RLS is not enabled/i],
  ] as const) {
    const file = createSourceFile(sourceData());
    const client = new MockClient(option);
    try {
      await assert.rejects(
        runJsonPostgresImport({
          sourceFile: file.sourceFile,
          apply: true,
          databaseUrl: 'postgresql://test.invalid/db',
          clientFactory: () => client,
          log: () => undefined,
        }),
        pattern
      );
      assert.equal(client.queries.some((query) => query.startsWith('INSERT INTO')), false);
    } finally {
      fs.rmSync(file.directory, { recursive: true, force: true });
    }
  }
});

test('incorrect nullability, default, or check constraint stops before insert', async () => {
  for (const [option, pattern] of [
    [{ incorrectNullability: 'schools' }, /incompatible nullability/i],
    [{ incorrectDefault: 'academic_years' }, /incompatible default/i],
    [{ incorrectCheck: 'schools' }, /check constraints/i],
  ] as const) {
    const file = createSourceFile(sourceData());
    const client = new MockClient(option);
    try {
      await assert.rejects(
        runJsonPostgresImport({
          sourceFile: file.sourceFile,
          apply: true,
          databaseUrl: 'postgresql://test.invalid/db',
          clientFactory: () => client,
          log: () => undefined,
        }),
        pattern
      );
      assert.equal(client.queries.some((query) => query.startsWith('INSERT INTO')), false);
    } finally {
      fs.rmSync(file.directory, { recursive: true, force: true });
    }
  }
});

test('secure PostgreSQL SSL config verifies certificates with the pooler hostname', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'school-import-cert-'));
  const caFile = path.join(directory, 'supabase-root.crt');
  fs.writeFileSync(
    caFile,
    '-----BEGIN CERTIFICATE-----\nMOCK-CERTIFICATE\n-----END CERTIFICATE-----\n',
    'utf8'
  );
  try {
    const config = buildSecurePgConnectionConfig(
      'postgresql://postgres.project:placeholder@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require&sslrootcert=/old/path.crt',
      caFile
    );
    assert.equal(config.ssl.rejectUnauthorized, true);
    assert.equal(config.ssl.servername, 'aws-0-ap-south-1.pooler.supabase.com');
    assert.match(config.ssl.ca, /BEGIN CERTIFICATE/);
    assert.equal(config.connectionString.includes('sslmode'), false);
    assert.equal(config.connectionString.includes('sslrootcert'), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('missing Supabase CA certificate produces a safe pre-client error', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'school-import-cert-missing-'));
  const missingCaFile = path.join(directory, 'missing.crt');
  try {
    assert.throws(
      () => buildSecurePgConnectionConfig(
        'postgresql://postgres.project:placeholder@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
        missingCaFile
      ),
      /CA certificate file is missing or unreadable/
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('preflight reports readiness checks and performs no write statements', async () => {
  const file = createSourceFile(sourceData(true));
  const client = new MockClient();
  const logs: string[] = [];
  try {
    const report = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => client,
      log: (message) => logs.push(message),
    });
    assert.equal(report.passed, true);
    assert.equal(report.counts?.schools, 1);
    assert.equal(report.counts?.users, 1);
    assert.equal(report.counts?.user_credentials, 1);
    assert.equal(client.connected, true);
    assert.equal(client.ended, true);
    assert.equal(
      client.queries.some((sql) => /^\s*(INSERT|UPDATE|DELETE|TRUNCATE|BEGIN|COMMIT|ROLLBACK)\b/i.test(sql)),
      false
    );
    assert.match(logs.join('\n'), /PASS: Destination emptiness/);
    assert.match(logs.join('\n'), /No records were written or imported/);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('preflight reports non-empty tables and still executes no writes', async () => {
  const file = createSourceFile(sourceData());
  const client = new MockClient({ existingTable: 'users' });
  try {
    const report = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => client,
      log: () => undefined,
    });
    const emptiness = report.checks.find((check) => check.name === 'Destination emptiness');
    assert.equal(report.passed, false);
    assert.equal(emptiness?.passed, false);
    assert.match(emptiness?.detail || '', /users/);
    assert.equal(
      client.queries.some((sql) => /^\s*(INSERT|UPDATE|DELETE|TRUNCATE|BEGIN|COMMIT|ROLLBACK)\b/i.test(sql)),
      false
    );
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('constraint catalog columns are cast from name[] to text[] for pg decoding', async () => {
  const file = createSourceFile(sourceData());
  const client = new MockClient();
  try {
    const report = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => client,
      log: () => undefined,
    });
    const constraintQuery = client.queries.find((sql) => sql.includes('FROM pg_constraint'));
    assert.ok(constraintQuery);
    assert.equal((constraintQuery.match(/a\.attname::text/g) || []).length, 2);
    assert.equal(
      report.checks.find((check) => check.name === 'Schema and RLS compatibility')?.passed,
      true
    );
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('preflight normalizes PostgreSQL IN checks represented as ANY ARRAY checks', async () => {
  const file = createSourceFile(sourceData());
  const client = new MockClient();
  try {
    const report = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => client,
      log: () => undefined,
    });
    assert.equal(
      report.checks.find((check) => check.name === 'Schema and RLS compatibility')?.passed,
      true
    );
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('preflight requires grouped check predicates in the same constraint', async () => {
  const file = createSourceFile(sourceData());
  const client = new MockClient({ splitGroupedCheck: 'subjects' });
  try {
    const report = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => client,
      log: () => undefined,
    });
    const schemaCheck = report.checks.find((check) => check.name === 'Schema and RLS compatibility');
    assert.equal(schemaCheck?.passed, false);
    assert.match(schemaCheck?.detail || '', /check constraints.*subjects/i);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('preflight requires the audit_logs actor_role check constraint', async () => {
  const file = createSourceFile(sourceData());
  const client = new MockClient({ omitAuditLogsRoleCheck: true });
  try {
    const report = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => client,
      log: () => undefined,
    });
    const schemaCheck = report.checks.find((check) => check.name === 'Schema and RLS compatibility');
    assert.equal(schemaCheck?.passed, false);
    assert.match(schemaCheck?.detail || '', /check constraints.*audit_logs/i);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('preflight accepts lower(column) index definitions and enforces partial predicates', async () => {
  const file = createSourceFile(sourceData());
  const validClient = new MockClient();
  try {
    const report = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => validClient,
      log: () => undefined,
    });
    assert.equal(
      report.checks.find((check) => check.name === 'Schema and RLS compatibility')?.passed,
      true
    );

    const invalidClient = new MockClient({
      incorrectIndexPredicate: 'fee_challans_active_student_period_unique_idx',
    });
    const invalidReport = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => invalidClient,
      log: () => undefined,
    });
    const schemaCheck = invalidReport.checks.find((check) => check.name === 'Schema and RLS compatibility');
    assert.equal(schemaCheck?.passed, false);
    assert.match(schemaCheck?.detail || '', /fee_challans_active_student_period_unique_idx is incompatible/i);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});

test('payments collection-source signature does not match the two-value CASE predicate', async () => {
  const file = createSourceFile(sourceData());
  try {
    const validClient = new MockClient();
    const validReport = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => validClient,
      log: () => undefined,
    });
    assert.equal(
      validReport.checks.find((check) => check.name === 'Schema and RLS compatibility')?.passed,
      true
    );

    const invalidClient = new MockClient({ incorrectPaymentCollectionValues: true });
    const invalidReport = await runJsonPostgresPreflight({
      sourceFile: file.sourceFile,
      databaseUrl: 'postgresql://test.invalid/db',
      clientFactory: () => invalidClient,
      log: () => undefined,
    });
    const schemaCheck = invalidReport.checks.find((check) => check.name === 'Schema and RLS compatibility');
    assert.equal(schemaCheck?.passed, false);
    assert.match(schemaCheck?.detail || '', /check constraints.*payments/i);
  } finally {
    fs.rmSync(file.directory, { recursive: true, force: true });
  }
});
