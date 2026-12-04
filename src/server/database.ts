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
    }) => DatabasePool;
  };

  pool = new pgRuntime.Pool({
    ...secureConfig,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  return pool;
}

export async function closeDatabasePool(): Promise<void> {
  if (!pool) return;

  const activePool = pool;
  pool = null;
  await activePool.end();
}
