import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { createEmptyERPState } from '../src/data/emptyState.ts';
import { importWithoutDotenv } from './import-without-dotenv.ts';
import {
  assertTestDatabaseEmpty,
  NonEmptyTestDatabaseError,
} from './postgres-test-database-guard.ts';
import type { PersistedStorage } from '../src/server/repository.ts';
import type {
  DatabaseClient,
  DatabasePool,
  DatabaseQueryResult,
} from '../src/server/database.ts';

const EXPECTED_DATABASE = 'school_app_test';
const REQUIRED_TEST_SETTINGS = [
  'SCHOOL_APP_TEST_PGHOST',
  'SCHOOL_APP_TEST_PGPORT',
  'SCHOOL_APP_TEST_PGUSER',
  'SCHOOL_APP_TEST_PGPASSWORD',
] as const;
const SCHEMA_ROLES = ['anon', 'authenticated'];

interface PgClient {
  query(text: string, values?: unknown[]): Promise<DatabaseQueryResult>;
  release(): void;
}

interface PgPool {
  query(text: string, values?: unknown[]): Promise<DatabaseQueryResult>;
  connect(): Promise<PgClient>;
  end(): Promise<void>;
}

interface TestPoolOptions {
  host: string;
  port: number;
  database: typeof EXPECTED_DATABASE;
  user: string;
  password: string;
  ssl: false;
  max: 1;
  connectionTimeoutMillis: number;
  application_name: string;
}

class IntegrationTestError extends Error {}

function requiredTestSetting(name: (typeof REQUIRED_TEST_SETTINGS)[number]): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new IntegrationTestError(`Required test-only environment variable is missing: ${name}.`);
  }
  return value;
}

function createTestPool(): PgPool {
  const host = requiredTestSetting('SCHOOL_APP_TEST_PGHOST').toLowerCase();
  if (!['127.0.0.1', '::1', 'localhost'].includes(host)) {
    throw new IntegrationTestError(
      'SCHOOL_APP_TEST_PGHOST must identify a local loopback address.'
    );
  }

  const portValue = requiredTestSetting('SCHOOL_APP_TEST_PGPORT');
  const port = Number(portValue);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new IntegrationTestError('SCHOOL_APP_TEST_PGPORT must be a valid TCP port.');
  }

  const options: TestPoolOptions = {
    host,
    port,
    database: EXPECTED_DATABASE,
    user: requiredTestSetting('SCHOOL_APP_TEST_PGUSER'),
    password: requiredTestSetting('SCHOOL_APP_TEST_PGPASSWORD'),
    ssl: false,
    max: 1,
    connectionTimeoutMillis: 10_000,
    application_name: 'school-app-repository-integration-test',
  };
  const require = createRequire(import.meta.url);
  const pgRuntime = require('pg') as {
    Pool: new (poolOptions: TestPoolOptions) => PgPool;
  };
  return new pgRuntime.Pool(options);
}

function createSyntheticFixture(): PersistedStorage {
  const erp = createEmptyERPState();
  erp.schoolSettings = {
    ...erp.schoolSettings,
    id: 'integration-fixture-school',
    name: 'Synthetic Integration Fixture',
    code: 'TEST-INTEGRATION',
    timezone: 'UTC',
    currency: 'USD',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  return { erp, credentials: {}, signupLinks: {} };
}

function observeTransactions(pool: PgPool): {
  pool: DatabasePool;
  statements: string[];
} {
  const statements: string[] = [];
  return {
    statements,
    pool: {
      query: (text, values) => pool.query(text, values),
      connect: async (): Promise<DatabaseClient> => {
        const client = await pool.connect();
        return {
          query: async (text, values) => {
            const statement = text.trim().replace(/;$/, '');
            if (/^(BEGIN|COMMIT|ROLLBACK)\b/i.test(statement)) {
              statements.push(statement);
            }
            return client.query(text, values);
          },
          release: () => client.release(),
        };
      },
      end: () => pool.end(),
    },
  };
}

async function applySchema(pool: PgPool): Promise<void> {
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    const identity = await client.query(
      'SELECT current_database() AS database_name'
    );
    if (identity.rows[0]?.database_name !== EXPECTED_DATABASE) {
      throw new IntegrationTestError(
        `Refusing schema setup: connected database is not ${EXPECTED_DATABASE}.`
      );
    }

    const roleResult = await client.query(
      `SELECT rolname
       FROM pg_catalog.pg_roles
       WHERE rolname = ANY($1::text[])`,
      [SCHEMA_ROLES]
    );
    const presentRoles = new Set(roleResult.rows.map((row) => String(row.rolname)));
    const missingRoles = SCHEMA_ROLES.filter((role) => !presentRoles.has(role));
    if (missingRoles.length > 0) {
      throw new IntegrationTestError(
        `database/schema.sql references PostgreSQL roles ${missingRoles.join(', ')}; ` +
          'they must already exist. No roles were created or modified.'
      );
    }

    await assertTestDatabaseEmpty(client);

    const schema = await readFile(
      new URL('../database/schema.sql', import.meta.url),
      'utf8'
    );
    if (schema.trim() === '') {
      throw new IntegrationTestError('database/schema.sql is empty; schema setup was not attempted.');
    }

    await client.query('BEGIN');
    transactionStarted = true;
    await client.query(schema);
    await client.query('COMMIT');
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        throw new IntegrationTestError(
          'Schema setup failed and its transaction could not be rolled back.'
        );
      }
    }
    if (
      error instanceof IntegrationTestError ||
      error instanceof NonEmptyTestDatabaseError
    ) {
      throw error;
    }
    throw new IntegrationTestError(
      'Isolated schema setup failed; database diagnostics were suppressed.'
    );
  } finally {
    client.release();
  }
}

async function runIntegrationTest(): Promise<void> {
  const { loadPostgresStorage, persistPostgresStorage } =
    await importWithoutDotenv(() => import('../src/server/repository.ts'));
  const pool = createTestPool();
  let failure: unknown;

  try {
    await applySchema(pool);

    const fixture = createSyntheticFixture();
    const write = observeTransactions(pool);
    await persistPostgresStorage(write.pool, fixture);
    assert.deepStrictEqual(write.statements, ['BEGIN', 'COMMIT']);

    const read = observeTransactions(pool);
    const loaded = await loadPostgresStorage(read.pool);
    assert.deepStrictEqual(read.statements, [
      'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
      'COMMIT',
    ]);

    assert.equal(loaded.erp.schoolSettings.id, fixture.erp.schoolSettings.id);
    assert.equal(loaded.erp.schoolSettings.name, fixture.erp.schoolSettings.name);
    assert.equal(loaded.erp.schoolSettings.code, fixture.erp.schoolSettings.code);
    assert.equal(loaded.erp.schoolSettings.timezone, fixture.erp.schoolSettings.timezone);
    assert.equal(loaded.erp.schoolSettings.currency, fixture.erp.schoolSettings.currency);
    assert.deepStrictEqual(loaded.credentials, {});
    assert.deepStrictEqual(loaded.signupLinks, {});
  } catch (error) {
    failure = error;
  }

  try {
    await pool.end();
  } catch {
    if (!failure) {
      failure = new IntegrationTestError(
        'The isolated PostgreSQL pool could not be closed cleanly.'
      );
    }
  }

  if (failure) {
    if (failure instanceof IntegrationTestError) throw failure;
    throw new IntegrationTestError(
      'The repository integration check failed; database diagnostics were suppressed.'
    );
  }

  console.log('PostgreSQL repository integration test passed; pool closed.');
}

runIntegrationTest().catch((error: unknown) => {
  console.error(
    error instanceof IntegrationTestError
      ? `PostgreSQL repository integration test stopped: ${error.message}`
      : 'PostgreSQL repository integration test stopped; details were suppressed.'
  );
  process.exitCode = 1;
});
