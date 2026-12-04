import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import {
  AdminRecoveryConfiguration,
  PersistedStorage,
  persistAdminCredentialRecovery,
  prepareAdminCredentialRecovery,
} from '../src/server/adminCredentialRecovery.ts';

function runRecovery(): string {
  const configuration: AdminRecoveryConfiguration = {
    userId: process.env.ADMIN_USER_ID || '',
    email: process.env.ADMIN_EMAIL || '',
    password: process.env.ADMIN_PASSWORD || '',
  };

  const dataDirectory = path.resolve(process.env.SCHOOL_DATA_DIR || 'data');
  const databaseFile = path.join(dataDirectory, 'northstar_erp_db.json');
  if (!fs.existsSync(databaseFile)) {
    configuration.password = '';
    throw new Error('The configured JSON database file does not exist.');
  }

  const originalRaw = fs.readFileSync(databaseFile);
  let original: PersistedStorage;
  try {
    original = JSON.parse(originalRaw.toString('utf-8')) as PersistedStorage;
  } catch {
    configuration.password = '';
    throw new Error('The configured JSON database is not valid JSON; no changes were made.');
  }

  try {
    const recovered = prepareAdminCredentialRecovery(original, configuration);
    const backupFile = persistAdminCredentialRecovery(
      databaseFile,
      originalRaw,
      original,
      recovered,
      configuration.userId.trim()
    );
    return path.basename(backupFile);
  } finally {
    configuration.password = '';
    delete process.env.ADMIN_PASSWORD;
  }
}

try {
  const backupName = runRecovery();
  console.log('Admin credential recovery completed successfully.');
  console.log(`Original JSON backup: ${backupName}`);
  console.log('Remove ADMIN_PASSWORD from the runtime environment before starting the server.');
} catch (error) {
  const message = error instanceof Error ? error.message : 'Unexpected recovery failure.';
  console.error(`Admin credential recovery failed: ${message}`);
  process.exitCode = 1;
} finally {
  delete process.env.ADMIN_PASSWORD;
}
