import { randomUUID } from 'node:crypto';
import {
  closeDatabasePool,
  getDatabasePool,
  type DatabaseClient,
} from '../src/server/database.ts';

class PostgresVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PostgresVerificationError';
  }
}

async function verifyPostgresWriteRead(): Promise<void> {
  let client: DatabaseClient | undefined;
  let transactionStarted = false;
  let verified = false;

  try {
    client = await getDatabasePool().connect();

    const privilegeResult = await client.query(
      `SELECT has_database_privilege(
         current_user,
         current_database(),
         'TEMP'
       ) AS can_create_temp`
    );
    if (privilegeResult.rows.length !== 1 || privilegeResult.rows[0].can_create_temp !== true) {
      throw new PostgresVerificationError(
        'The database role lacks TEMP privilege; no test table or row was created.'
      );
    }

    await client.query('BEGIN');
    transactionStarted = true;
    await client.query(
      `CREATE TEMP TABLE school_app_write_read_probe (
         probe_id TEXT PRIMARY KEY,
         marker TEXT NOT NULL
       ) ON COMMIT DROP`
    );

    const uniqueMarker = randomUUID();
    const probeId = `school-app-write-read-${uniqueMarker}`;
    const marker = `verification-marker-${uniqueMarker}`;
    const insertResult = await client.query(
      `INSERT INTO pg_temp.school_app_write_read_probe (probe_id, marker)
       VALUES ($1, $2)
       RETURNING probe_id, marker`,
      [probeId, marker]
    );
    if (
      insertResult.rows.length !== 1 ||
      insertResult.rows[0].probe_id !== probeId ||
      insertResult.rows[0].marker !== marker
    ) {
      throw new PostgresVerificationError(
        'The temporary PostgreSQL probe insert did not return the expected row.'
      );
    }

    const readResult = await client.query(
      `SELECT probe_id, marker
       FROM pg_temp.school_app_write_read_probe
       WHERE probe_id = $1`,
      [probeId]
    );
    if (
      readResult.rows.length !== 1 ||
      readResult.rows[0].probe_id !== probeId ||
      readResult.rows[0].marker !== marker
    ) {
      throw new PostgresVerificationError(
        'The temporary PostgreSQL probe read-back did not match the inserted row.'
      );
    }
    verified = true;
  } catch (error) {
    if (error instanceof PostgresVerificationError) throw error;
    throw new PostgresVerificationError(
      'PostgreSQL write/read-back verification failed; database details were suppressed.'
    );
  } finally {
    let cleanupFailed = false;
    try {
      if (client && transactionStarted) await client.query('ROLLBACK');
    } catch {
      cleanupFailed = true;
    } finally {
      try {
        client?.release();
      } catch {
        cleanupFailed = true;
      }
      try {
        await closeDatabasePool();
      } catch {
        cleanupFailed = true;
      }
    }

    if (cleanupFailed) {
      throw new PostgresVerificationError(
        'PostgreSQL verification cleanup failed; no success is reported.'
      );
    }
  }

  if (!verified) {
    throw new PostgresVerificationError('PostgreSQL verification did not complete.');
  }
}

verifyPostgresWriteRead()
  .then(() => {
    console.log('PostgreSQL temporary write/read-back verification passed; transaction rolled back.');
  })
  .catch((error: unknown) => {
    console.error(
      error instanceof PostgresVerificationError
        ? `PostgreSQL verification stopped: ${error.message}`
        : 'PostgreSQL verification stopped; details were suppressed.'
    );
    process.exitCode = 1;
  });
