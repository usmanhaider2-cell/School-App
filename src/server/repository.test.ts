import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createEmptyERPState } from '../data/emptyState.ts';
import { createMigrationPlan, TABLE_COLUMNS, type TableName } from '../../scripts/import-json-to-postgres.ts';
import {
  RecordConflict,
  loadPostgresStorage,
  persistPostgresStorage,
  type PersistedStorage,
} from './repository.ts';
import type {
  DatabaseClient,
  DatabasePool,
  DatabaseQueryResult,
} from './database.ts';

interface QueryCall {
  text: string;
  values?: unknown[];
}

class FakeClient implements DatabaseClient {
  readonly calls: QueryCall[] = [];
  released = false;
  failOn?: string;
  simulateConflict = false;

  constructor(private readonly rowsByTable: Record<string, Record<string, unknown>[]> = {}) {}

  async query(text: string, values?: unknown[]): Promise<DatabaseQueryResult> {
    this.calls.push({ text, values });
    if (this.failOn && text.includes(this.failOn)) throw new Error('test database failure');
    const insert = /^INSERT INTO public\."([^"]+)"/.exec(text);
    if (insert && values) {
      const columns = TABLE_COLUMNS[insert[1] as TableName];
      const rows = [];
      for (let i = 0; i < values.length; i += columns.length) {
        rows.push({ ...Object.fromEntries(columns.map((col, n) => [col, values[i + n]])), revision: '2' });
      }
      return { rows, rowCount: rows.length };
    }
    if (/^(UPDATE|DELETE)/.test(text)) {
      if (this.simulateConflict) return { rows: [], rowCount: 0 };
      const inputs: { fields: Record<string, unknown> }[] = JSON.parse(String(values?.[0]));
      const rows = inputs.map(({ fields }) => ({ ...fields, revision: '3' }));
      return { rows, rowCount: rows.length };
    }
    const rows = Array.from(text.matchAll(/SELECT \*, xmin::text AS __revision FROM public\."([^"]+)"/g), ([, table]) => ({
      source_table: table,
      records: (this.rowsByTable[table] || []).map(row => ({ ...row, __revision: '1' })),
    }));
    return { rows, rowCount: rows.length };
  }

  release(): void {
    this.released = true;
  }
}

class FakePool implements DatabasePool {
  readonly client: FakeClient;

  constructor(rowsByTable: Record<string, Record<string, unknown>[]> = {}) {
    this.client = new FakeClient(rowsByTable);
  }

  async query(): Promise<DatabaseQueryResult> {
    throw new Error('pool.query should not be used by repository transactions');
  }

  async connect(): Promise<DatabaseClient> {
    return this.client;
  }

  async end(): Promise<void> {}
}

function createStorage(): PersistedStorage {
  const erp = createEmptyERPState();
  erp.schoolSettings = {
    ...erp.schoolSettings,
    id: 'school-1',
    name: 'Test School',
    code: 'TEST',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  return { erp, credentials: {}, signupLinks: {} };
}

test('loads a consistent relational snapshot and restores school sentinel values', async () => {
  const pool = new FakePool({
    schools: [{
      id: 'school-1',
      name: 'Test School',
      code: 'TEST',
      motto: '',
      email: '',
      phone: '',
      address: '',
      timezone: 'Asia/Karachi',
      currency: 'PKR',
      current_academic_year_id: null,
      allow_decimal_marks: true,
      approved_leave_counts_as_present: true,
      teacher_can_view_fee_status: false,
      teacher_fee_collection_enabled: false,
      attendance_edit_window_days: 0,
      bank_name: '',
      bank_account_title: '',
      bank_account_no: '',
      updated_at: new Date('2026-01-01T00:00:00.000Z'),
    }],
    users: [{
      id: 'usr-admin-1',
      email: 'admin@example.test',
      username: 'admin',
      full_name: 'School Admin',
      role: 'Admin',
      status: 'Active',
      phone: '',
      last_login_at: null,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-01T00:00:00.000Z'),
    }],
    user_permissions: [{ user_id: 'usr-admin-1', permission: 'ALL_MODULES' }],
    user_credentials: [{
      user_id: 'usr-admin-1',
      password_hash: 'a'.repeat(128),
      password_salt: 'b'.repeat(32),
      reset_token_hash: null,
      reset_expires_at: null,
    }],
  });

  const storage = await loadPostgresStorage(pool);

  assert.equal(storage.erp.schoolSettings.currentAcademicYearId, '');
  assert.equal(pool.client.calls.filter(call => call.text.includes('AS source_table')).length, 1);
  assert.equal(storage.erp.schoolSettings.currency, 'PKR');
  assert.equal(storage.erp.users[0].permissions?.[0], 'ALL_MODULES');
  assert.equal(storage.credentials['usr-admin-1'].passwordHash, 'a'.repeat(128));
  assert.doesNotThrow(() =>
    createMigrationPlan(
      storage,
      crypto.createHash('sha256').update(JSON.stringify(storage)).digest('hex')
    )
  );
  assert.match(pool.client.calls[0].text, /BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
  assert.equal(pool.client.calls.at(-1)?.text, 'COMMIT');
  assert.equal(pool.client.released, true);
});

test('persists relational rows with bound parameters in one transaction', async () => {
  const pool = new FakePool();

  await persistPostgresStorage(pool, createStorage());

  const schoolInsert = pool.client.calls.find((call) =>
    call.text.startsWith('INSERT INTO public."schools"')
  );
  assert.ok(schoolInsert);
  assert.match(schoolInsert.text, /VALUES \(\$1,/);
  assert.deepStrictEqual(schoolInsert.values?.slice(0, 3), ['school-1', 'Test School', 'TEST']);
  assert.equal(pool.client.calls[0].text, 'BEGIN');
  assert.equal(pool.client.calls.at(-1)?.text, 'COMMIT');
  assert.equal(pool.client.calls.some((call) => /TRUNCATE|DROP TABLE/i.test(call.text)), false);
  assert.equal(pool.client.released, true);
});

test('rolls back and releases the client after a PostgreSQL write failure', async () => {
  const pool = new FakePool();
  pool.client.failOn = 'INSERT INTO public."schools"';

  await assert.rejects(() => persistPostgresStorage(pool, createStorage()));

  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
  assert.equal(pool.client.released, true);
});

test('rolls back and releases the client after a PostgreSQL read failure', async () => {
  const pool = new FakePool();
  pool.client.failOn = 'SELECT *, xmin::text AS __revision FROM public."schools"';

  await assert.rejects(() => loadPostgresStorage(pool));

  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
  assert.equal(pool.client.released, true);
});

function writes(pool: FakePool) {
  return pool.client.calls.filter(call => /^(INSERT|UPDATE|DELETE)/.test(call.text));
}

test('one edit with 500 other records writes only the changed field and row', async () => {
  const pool = new FakePool();
  const storage = createStorage();
  storage.erp.classes = Array.from({ length: 501 }, (_, i) => ({
    id: 'c' + i, name: 'Class ' + i, gradeLevel: 1, roomNumber: 'A',
    capacity: 20, status: 'Active', academicYearId: '',
  }));
  await persistPostgresStorage(pool, storage);
  assert.equal(writes(pool).filter(c => c.text.includes('"classes"')).length, 3);
  pool.client.calls.length = 0;
  await persistPostgresStorage(pool, storage);
  assert.equal(pool.client.calls.length, 0);
  storage.erp.classes[12].capacity = 25;
  await persistPostgresStorage(pool, storage);
  const calls = writes(pool);
  assert.equal(calls.length, 1);
  assert.match(calls[0].text, /^UPDATE public\."classes" AS dst SET "capacity" = src\."capacity" FROM/);
  assert.deepEqual(JSON.parse(String(calls[0].values?.[0])), [{ revision: '2', fields: { id: 'c12', capacity: 25 } }]);
});

test('stale writes roll back without advancing the saved version', async () => {
  const pool = new FakePool();
  const storage = createStorage();
  await persistPostgresStorage(pool, storage);
  storage.erp.schoolSettings.name = 'Updated';
  pool.client.simulateConflict = true;
  await assert.rejects(() => persistPostgresStorage(pool, storage), RecordConflict);
  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
  pool.client.simulateConflict = false;
  pool.client.calls.length = 0;
  await persistPostgresStorage(pool, storage);
  assert.equal(writes(pool).length, 1);
  assert.equal(pool.client.calls.at(-1)?.text, 'COMMIT');
});

test('signup copy removes only the consumed token and keeps unrelated records', async () => {
  const pool = new FakePool();
  const storage = createStorage();
  const token = 'a'.repeat(64);
  const keep = 'b'.repeat(64);
  storage.signupLinks = {
    [token]: { email: 'first@example.test', expiresAt: 1900000000000 },
    [keep]: { email: 'second@example.test', expiresAt: 1900000000000 },
  };
  await persistPostgresStorage(pool, storage);
  pool.client.calls.length = 0;
  const next = { ...storage, erp: { ...storage.erp }, signupLinks: { [keep]: storage.signupLinks[keep] } };
  await persistPostgresStorage(pool, next, storage.erp);
  assert.equal(writes(pool).length, 1);
  assert.match(writes(pool)[0].text, /^DELETE FROM public\."signup_verifications"/);
  assert.deepEqual(JSON.parse(String(writes(pool)[0].values?.[0]))[0].fields, { token_hash: token });
});

test('missing academic records cannot trigger bulk deletion', async () => {
  const pool = new FakePool();
  const storage = createStorage();
  storage.erp.classes.push({ id: 'c', name: 'One', status: 'Active', academicYearId: '',
    roomNumber: 'A', capacity: 25, gradeLevel: 1 });
  await persistPostgresStorage(pool, storage);
  storage.erp.classes = [];
  pool.client.calls.length = 0;
  await assert.rejects(() => persistPostgresStorage(pool, storage), /Unexpected removal/);
  assert.equal(writes(pool).length, 0);
});

test('loaded records retain their own revisions and permission revocations stay scoped', async () => {
  const plan = createMigrationPlan(createStorage(), '0'.repeat(64));
  const pool = new FakePool({
    schools: plan.rows.schools,
    users: ['one','two'].map(id => ({
      id, username: id, full_name: id, email: id + '@example.test', role: 'Admin', phone: '',
      status: 'Active', email_verified_at: null, last_login_at: null,
      created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    })),
    user_permissions: ['one','two'].map(user_id => ({ user_id, permission: 'ALL_MODULES' })),
  });
  const storage = await loadPostgresStorage(pool);
  assert.equal(JSON.stringify(storage).includes('__revision'), false);
  storage.erp.users[0].permissions = [];
  storage.erp.users[0].moduleAccess = { exams: 'view' };
  assert.equal(await persistPostgresStorage(pool, storage), 2);
  assert.equal(writes(pool).length, 2);
  const removal = writes(pool)[0];
  assert.match(removal.text, /^DELETE FROM public\."user_permissions"/);
  assert.deepEqual(JSON.parse(String(removal.values?.[0])), [
    { revision: '1', fields: { user_id: 'one', permission: 'ALL_MODULES' } },
  ]);
  assert.match(writes(pool)[1].text, /^INSERT INTO public\."user_module_access"/);
  assert.equal(await persistPostgresStorage(pool, storage), 0);
});
