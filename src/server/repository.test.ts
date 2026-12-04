import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createEmptyERPState } from '../data/emptyState.ts';
import { createMigrationPlan } from '../../scripts/import-json-to-postgres.ts';
import {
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

  constructor(private readonly rowsByTable: Record<string, Record<string, unknown>[]> = {}) {}

  async query(text: string, values?: unknown[]): Promise<DatabaseQueryResult> {
    this.calls.push({ text, values });
    if (this.failOn && text.includes(this.failOn)) throw new Error('test database failure');
    const table = /FROM public\."([^"]+)"/.exec(text)?.[1];
    return { rows: table ? this.rowsByTable[table] || [] : [], rowCount: null };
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
  pool.client.failOn = 'SELECT * FROM public."schools"';

  await assert.rejects(() => loadPostgresStorage(pool));

  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
  assert.equal(pool.client.released, true);
});
