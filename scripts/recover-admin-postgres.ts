import 'dotenv/config';
import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { closeDatabasePool, getDatabasePool } from '../src/server/database.ts';
import {
  AdminCredentialRecoveryError,
  formatPostgresRecoveryError,
  recoverAdminCredentialInPostgres,
} from '../src/server/postgresAdminCredentialRecovery.ts';

const diagnosticSecrets = new Set<string>();

function readHiddenInput(prompt: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    return Promise.reject(
      new AdminCredentialRecoveryError(
        'Run this command from an interactive terminal so the password can be entered without echo.'
      )
    );
  }

  emitKeypressEvents(input);
  input.setRawMode(true);
  input.resume();
  process.stdout.write(prompt);

  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error?: Error) => {
      input.off('keypress', onKeypress);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };

    const onKeypress = (character: string, key: { name?: string; ctrl?: boolean }) => {
      if (key.ctrl && key.name === 'c') {
        finish(new AdminCredentialRecoveryError('Recovery was cancelled.'));
      } else if (key.name === 'return' || character === '\r' || character === '\n') {
        finish();
      } else if (key.name === 'backspace' || character === '\u007f' || character === '\b') {
        value = value.slice(0, -1);
      } else if (!key.ctrl && character) {
        value += character;
      }
    };

    input.on('keypress', onKeypress);
  });
}

async function readConfirmation(phrase: string): Promise<string> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await prompt.question(`Type "${phrase}" to authorize the update: `);
  } finally {
    prompt.close();
  }
}

async function runRecovery(): Promise<void> {
  const userId = process.env.ADMIN_USER_ID?.trim() || '';
  if (userId) diagnosticSecrets.add(userId);
  if (!userId) {
    throw new AdminCredentialRecoveryError(
      'Set ADMIN_USER_ID to the existing Admin account ID before running recovery.'
    );
  }
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new AdminCredentialRecoveryError(
      'Run this command from an interactive terminal.'
    );
  }

  const pool = getDatabasePool();
  try {
    const result = await recoverAdminCredentialInPostgres(pool, userId, {
      requestPassword: async (targetUserId) => {
        console.log(`Verified active Admin account: ${targetUserId}`);
        const password = await readHiddenInput('New password (input is hidden): ');
        const confirmation = await readHiddenInput('Confirm new password: ');
        diagnosticSecrets.add(password);
        diagnosticSecrets.add(confirmation);
        if (password !== confirmation) {
          throw new AdminCredentialRecoveryError('The entered passwords do not match.');
        }
        return password;
      },
      requestConfirmation: readConfirmation,
    });

    if (result.status === 'cancelled') {
      console.log('Confirmation did not match. No database changes were made.');
      return;
    }
    console.log(`Credential updated for Admin account ${result.userId}.`);
  } finally {
    await closeDatabasePool();
  }
}

runRecovery().catch((error: unknown) => {
  const sensitiveValues = [
    ...diagnosticSecrets,
    process.env.SUPABASE_DATABASE_URL ?? '',
    process.env.ADMIN_PASSWORD ?? '',
    process.env.PGPASSWORD ?? '',
  ];
  console.error(
    error instanceof AdminCredentialRecoveryError
      ? formatPostgresRecoveryError(error, sensitiveValues).replace(
          'Admin PostgreSQL recovery failed.',
          'Admin PostgreSQL recovery stopped.'
        )
      : formatPostgresRecoveryError(error, sensitiveValues)
  );
  diagnosticSecrets.clear();
  process.exitCode = 1;
});
