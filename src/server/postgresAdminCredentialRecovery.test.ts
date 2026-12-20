import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword } from './credentials.ts';
import {
  AdminCredentialRecoveryError,
  formatPostgresRecoveryError,
  recoverAdminCredentialInPostgres,
} from './postgresAdminCredentialRecovery.ts';
import type {
  DatabaseClient,
  DatabasePool,
  DatabaseQueryResult,
} from './database.ts';

const adminId = 'usr-admin-test';
const newPassword = 'SafeRecovery123';
const requiredPhrase = `RESET ADMIN ${adminId}`;

interface QueryCall {
  text: string;
  values?: unknown[];
}

class FakeClient implements DatabaseClient {
  calls: QueryCall[] = [];
  released = false;
  userRows: Record<string, unknown>[] = [{ id: adminId, role: 'Admin', status: 'Active' }];
  credentialRows: Record<string, unknown>[] = [{ user_id: adminId }];
  updateRowCount: number | null = 1;
  failOn?: string;

  async query(text: string, values?: unknown[]): Promise<DatabaseQueryResult> {
    this.calls.push({ text, values });
    if (this.failOn && text.includes(this.failOn)) throw new Error('simulated database failure');
    if (text.startsWith('SELECT id, role, status')) {
      return { rows: this.userRows, rowCount: this.userRows.length };
    }
    if (text.startsWith('SELECT user_id')) {
      return { rows: this.credentialRows, rowCount: this.credentialRows.length };
    }
    if (text.startsWith('UPDATE public."user_credentials"')) {
      return { rows: [], rowCount: this.updateRowCount };
    }
    return { rows: [], rowCount: null };
  }

  release(): void {
    this.released = true;
  }
}

class FakePool implements DatabasePool {
  readonly client = new FakeClient();

  async query(): Promise<DatabaseQueryResult> {
    throw new Error('Recovery must use a checked-out transaction client.');
  }

  async connect(): Promise<DatabaseClient> {
    return this.client;
  }

  async end(): Promise<void> {}
}

function prompts(confirmation = requiredPhrase) {
  return {
    requestPassword: async () => newPassword,
    requestConfirmation: async () => confirmation,
  };
}

test('updates only the selected Admin credential in a locked transaction', async () => {
  const pool = new FakePool();

  const result = await recoverAdminCredentialInPostgres(pool, adminId, prompts());

  assert.deepStrictEqual(result, { status: 'updated', userId: adminId });
  assert.deepStrictEqual(pool.client.calls.map((call) => call.text.split(/\s+/)[0]), [
    'BEGIN',
    'SELECT',
    'SELECT',
    'UPDATE',
    'DELETE',
    'COMMIT',
  ]);
  assert.match(pool.client.calls[1].text, /WHERE id = \$1 FOR UPDATE/);
  assert.match(pool.client.calls[2].text, /WHERE user_id = \$1 FOR UPDATE/);

  assert.deepEqual(pool.client.calls[4], { text: 'DELETE FROM public.sessions WHERE user_id = $1', values: [adminId] });
  const update = pool.client.calls[3];
  assert.match(update.text, /SET password_hash = \$1/);
  assert.match(update.text, /password_salt = \$2/);
  assert.match(update.text, /WHERE user_id = \$3/);
  assert.doesNotMatch(update.text, /INSERT|DELETE|UPDATE public\."users"|user_permissions/);
  assert.deepStrictEqual(update.values?.slice(2), [adminId]);
  assert.equal(hashPassword(newPassword, String(update.values?.[1])), update.values?.[0]);
  assert.equal(String(update.values?.[0]).length, 128);
  assert.equal(String(update.values?.[1]).length, 32);
  assert.equal(JSON.stringify(pool.client.calls).includes(newPassword), false);
  assert.equal(pool.client.released, true);
});

test('does not update without the exact explicit Admin-ID confirmation', async () => {
  const pool = new FakePool();

  const result = await recoverAdminCredentialInPostgres(
    pool,
    adminId,
    prompts('yes')
  );

  assert.deepStrictEqual(result, { status: 'cancelled', userId: adminId });
  assert.equal(pool.client.calls.some((call) => call.text.startsWith('UPDATE')), false);
  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
  assert.equal(pool.client.released, true);
});

test('rejects missing, non-Admin, inactive, or uncredentialed targets without updating', async () => {
  const cases: Array<{ userRows: Record<string, unknown>[]; credentialRows: Record<string, unknown>[] }> = [
    { userRows: [], credentialRows: [{ user_id: adminId }] },
    { userRows: [{ id: adminId, role: 'Teacher', status: 'Active' }], credentialRows: [{ user_id: adminId }] },
    { userRows: [{ id: adminId, role: 'Admin', status: 'Inactive' }], credentialRows: [{ user_id: adminId }] },
    { userRows: [{ id: adminId, role: 'Admin', status: 'Active' }], credentialRows: [] },
  ];

  for (const target of cases) {
    const pool = new FakePool();
    pool.client.userRows = target.userRows;
    pool.client.credentialRows = target.credentialRows;
    let passwordPrompted = false;

    await assert.rejects(
      () => recoverAdminCredentialInPostgres(pool, adminId, {
        requestPassword: async () => {
          passwordPrompted = true;
          return newPassword;
        },
        requestConfirmation: async () => requiredPhrase,
      }),
      AdminCredentialRecoveryError
    );

    assert.equal(passwordPrompted, false);
    assert.equal(pool.client.calls.some((call) => call.text.startsWith('UPDATE')), false);
    assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
    assert.equal(pool.client.released, true);
  }
});

test('rejects a weak password and rolls back before any update', async () => {
  const pool = new FakePool();

  await assert.rejects(
    () => recoverAdminCredentialInPostgres(pool, adminId, {
      requestPassword: async () => 'weak',
      requestConfirmation: async () => requiredPhrase,
    }),
    AdminCredentialRecoveryError
  );

  assert.equal(pool.client.calls.some((call) => call.text.startsWith('UPDATE')), false);
  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
});

test('rolls back if the update does not affect exactly one existing credential', async () => {
  const pool = new FakePool();
  pool.client.updateRowCount = 0;

  await assert.rejects(
    () => recoverAdminCredentialInPostgres(pool, adminId, prompts()),
    AdminCredentialRecoveryError
  );

  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
  assert.equal(pool.client.released, true);
});

test('rolls back and releases the connection when PostgreSQL rejects the update', async () => {
  const pool = new FakePool();
  pool.client.failOn = 'UPDATE public."user_credentials"';

  await assert.rejects(() => recoverAdminCredentialInPostgres(pool, adminId, prompts()));

  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
  assert.equal(pool.client.released, true);
});

test('session revocation failure rolls back administrator recovery', async () => {
  const pool = new FakePool();
  pool.client.failOn = 'DELETE FROM public.sessions';
  await assert.rejects(() => recoverAdminCredentialInPostgres(pool, adminId, prompts()));
  assert.equal(pool.client.calls.at(-1)?.text, 'ROLLBACK');
  assert.ok(pool.client.released);
});

test('reports PostgreSQL diagnostics while redacting secrets and preserving stack context', () => {
  const adminId = 'usr-private-admin-123';
  const password = 'Recovery-Password-Secret-123';
  const unlistedPassword = 'unlisted-password-secret';
  const passwordHash = 'a4'.repeat(64);
  const databaseUrl =
    'postgresql://db-user:db-password@db.example.test:5432/school?sslmode=require';
  const cause = new Error(
    `Connection failed for ${databaseUrl}; password=${password}; apiPassword=${unlistedPassword}; account=${adminId}; hash=${passwordHash}`
  );
  const databaseError = new Error(
    `Invalid parameter(s) RESET { SESSION }; ${adminId} ${passwordHash}`,
    { cause }
  ) as Error & { code: string };
  databaseError.code = '22023';
  databaseError.stack = `${databaseError.message}\n    at query (src/server/database.ts:42:7)`;

  const diagnostic = formatPostgresRecoveryError(databaseError, [
    adminId,
    password,
  ]);

  assert.match(diagnostic, /PostgreSQL error code: 22023/);
  assert.match(diagnostic, /Message: Invalid parameter\(s\) RESET \{ SESSION \}/);
  assert.match(diagnostic, /Cause: Connection failed/);
  assert.match(diagnostic, /Stack:\n[\s\S]*src\/server\/database\.ts:42:7/);
  assert.match(diagnostic, /Cause stack:/);
  assert.equal(diagnostic.includes(adminId), false);
  assert.equal(diagnostic.includes(password), false);
  assert.equal(diagnostic.includes(unlistedPassword), false);
  assert.equal(diagnostic.includes(passwordHash), false);
  assert.equal(diagnostic.includes(databaseUrl), false);
  assert.equal(diagnostic.includes('db-password'), false);
  assert.match(diagnostic, /apiPassword=\[REDACTED\]/);
});
