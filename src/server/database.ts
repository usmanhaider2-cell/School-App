import 'dotenv/config';
import { createRequire } from 'node:module';
import { buildSecurePgConnectionConfig } from '../../scripts/import-json-to-postgres.ts';

export interface DatabaseQueryResult {
  rows: Record<string, unknown>[];
  rowCount: number | null;
}

export interface DatabaseClient {
  query(text: string, values?: unknown[]): Promise<DatabaseQueryResult>;
  release(): void;
}

export interface DatabasePool {
  query(text: string, values?: unknown[]): Promise<DatabaseQueryResult>;
  connect(): Promise<DatabaseClient>;
  end(): Promise<void>;
}

let pool: DatabasePool | null = null;

export function getDatabasePool(): DatabasePool {
  if (pool) return pool;

  const databaseUrl = process.env.SUPABASE_DATABASE_URL?.trim();

  if (!databaseUrl) {
    throw new Error(
      'Database configuration is missing. Set SUPABASE_DATABASE_URL in the server environment.'
    );
  }

  const secureConfig = buildSecurePgConnectionConfig(databaseUrl);
  const require = createRequire(import.meta.url);

  const pgRuntime = require('pg') as {
    Pool: new (options: {
      connectionString: string;
      ssl: {
        rejectUnauthorized: true;
        ca: string;
        servername: string;
      };
      max: number;
      idleTimeoutMillis: number;
      connectionTimeoutMillis: number;
      statement_timeout: number;
      idle_in_transaction_session_timeout: number;
    }) => DatabasePool & { on?(event: 'error', handler: () => void): void };
    types: {
      setTypeParser(oid: number, parser: (value: string) => string): void;
    };
  };

  // Keep PostgreSQL DATE columns (OID 1082) as plain 'YYYY-MM-DD' strings
  // instead of JS Date objects. Without this, dates shift by timezone
  // (Pakistan is UTC+5) and fail the YYYY-MM-DD validation when saving.
  pgRuntime.types.setTypeParser(1082, (value: string) => value);

  const created = new pgRuntime.Pool({
    ...secureConfig,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 20_000,
    idle_in_transaction_session_timeout: 30_000,
  });
  created.on?.('error', () => console.error('Idle database connection lost. The pool will reconnect.'));
  pool = created;

  return pool;
}

export async function closeDatabasePool(): Promise<void> {
  if (!pool) return;

  const activePool = pool;
  pool = null;
  await activePool.end();
}