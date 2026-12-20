import { createCredential, passwordMeetsRequirements } from './credentials.ts';
import type { DatabaseClient, DatabasePool } from './database.ts';

export class AdminCredentialRecoveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdminCredentialRecoveryError';
  }
}

export interface AdminRecoveryPrompts {
  requestPassword(userId: string): Promise<string>;
  requestConfirmation(phrase: string): Promise<string>;
}

export interface AdminRecoveryResult {
  status: 'updated' | 'cancelled';
  userId: string;
}

function sanitizeDiagnosticText(value: string, sensitiveValues: readonly string[]): string {
  let sanitized = value;
  for (const sensitiveValue of [...sensitiveValues]
    .filter((entry) => entry.length > 0)
    .sort((left, right) => right.length - left.length)) {
    sanitized = sanitized.split(sensitiveValue).join('[REDACTED]');
  }

  return sanitized
    .replace(/\bpostgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[DATABASE URL REDACTED]')
    .replace(
      /(\b[A-Z0-9_.-]*(?:password|passwd|pwd|token|secret|hash|salt)[A-Z0-9_.-]*)(\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1$2[REDACTED]'
    )
    .replace(/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi, '[IDENTIFIER REDACTED]')
    .replace(/\b[0-9a-f]{32,128}\b/gi, '[CREDENTIAL MATERIAL REDACTED]');
}

function errorCode(error: Error): string | undefined {
  const code = (error as Error & { code?: unknown }).code;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : undefined;
}

function errorCause(error: Error): unknown {
  return (error as Error & { cause?: unknown }).cause;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'An unknown error occurred.';
}

export function formatPostgresRecoveryError(
  error: unknown,
  sensitiveValues: readonly string[] = []
): string {
  const lines = ['Admin PostgreSQL recovery failed.'];
  const visited = new Set<unknown>();
  let current: unknown = error;
  let depth = 0;

  while (current !== undefined && current !== null && depth < 5 && !visited.has(current)) {
    visited.add(current);
    const message = sanitizeDiagnosticText(errorMessage(current), sensitiveValues);
    const code = current instanceof Error ? errorCode(current) : undefined;
    if (code) lines.push(`${depth === 0 ? 'PostgreSQL error code' : 'Cause error code'}: ${code}`);
    lines.push(`${depth === 0 ? 'Message' : 'Cause'}: ${message}`);

    if (current instanceof Error && current.stack) {
      const stack = sanitizeDiagnosticText(current.stack, sensitiveValues);
      lines.push(`${depth === 0 ? 'Stack' : 'Cause stack'}:\n${stack}`);
    }

    current = current instanceof Error ? errorCause(current) : undefined;
    depth += 1;
  }

  if (current !== undefined && current !== null) {
    lines.push('Additional cause details were omitted.');
  }

  return lines.join('\n');
}

async function rollback(client: DatabaseClient): Promise<void> {
  try {
    await client.query('ROLLBACK');
  } catch {
    throw new AdminCredentialRecoveryError(
      'Recovery failed and the database rollback could not be confirmed.'
    );
  }
}

export async function recoverAdminCredentialInPostgres(
  pool: DatabasePool,
  userIdInput: string,
  prompts: AdminRecoveryPrompts
): Promise<AdminRecoveryResult> {
  const userId = userIdInput.trim();
  if (!userId) throw new AdminCredentialRecoveryError('ADMIN_USER_ID must be configured.');

  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const userResult = await client.query(
      'SELECT id, role, status FROM public."users" WHERE id = $1 FOR UPDATE',
      [userId]
    );
    if (userResult.rows.length !== 1) {
      throw new AdminCredentialRecoveryError(
        'The selected account does not identify exactly one existing user.'
      );
    }

    const user = userResult.rows[0];
    if (user.role !== 'Admin') {
      throw new AdminCredentialRecoveryError('The selected account is not an Admin.');
    }
    if (user.status !== 'Active') {
      throw new AdminCredentialRecoveryError('The selected Admin account is not active.');
    }

    const credentialResult = await client.query(
      'SELECT user_id FROM public."user_credentials" WHERE user_id = $1 FOR UPDATE',
      [userId]
    );
    if (
      credentialResult.rows.length !== 1 ||
      credentialResult.rows[0].user_id !== userId
    ) {
      throw new AdminCredentialRecoveryError(
        'The selected Admin account does not have exactly one linked credential.'
      );
    }

    const password = await prompts.requestPassword(userId);
    if (!passwordMeetsRequirements(password)) {
      throw new AdminCredentialRecoveryError(
        'The new password does not meet the existing password requirements.'
      );
    }

    const confirmationPhrase = `RESET ADMIN ${userId}`;
    const confirmation = await prompts.requestConfirmation(confirmationPhrase);
    if (confirmation !== confirmationPhrase) {
      await rollback(client);
      transactionStarted = false;
      return { status: 'cancelled', userId };
    }

    const credential = createCredential(userId, password);
    const updateResult = await client.query(
      `UPDATE public."user_credentials"
       SET password_hash = $1,
           password_salt = $2,
           reset_token_hash = NULL,
           reset_expires_at = NULL
       WHERE user_id = $3
         AND EXISTS (
           SELECT 1 FROM public."users"
           WHERE id = $3 AND role = 'Admin' AND status = 'Active'
         )`,
      [credential.passwordHash, credential.salt, userId]
    );
    if (updateResult.rowCount !== 1) {
      throw new AdminCredentialRecoveryError(
        'The credential update did not affect exactly one row.'
      );
    }

    await client.query('DELETE FROM public.sessions WHERE user_id = $1', [userId]);
    await client.query('COMMIT');
    transactionStarted = false;
    return { status: 'updated', userId };
  } catch (error) {
    if (transactionStarted) await rollback(client);
    throw error;
  } finally {
    client.release();
  }
}
