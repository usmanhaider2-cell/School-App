import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { isDeepStrictEqual } from 'node:util';
import type { ERPDatabaseState } from '../types/erp.ts';
import { createCredential, passwordMeetsRequirements } from './credentials.ts';
import type { CredentialRecord } from './credentials.ts';

export interface PersistedStorage {
  erp: ERPDatabaseState;
  credentials: Record<string, CredentialRecord>;
  signupLinks?: Record<string, { email: string; expiresAt: number }>;
}

export interface AdminRecoveryConfiguration {
  userId: string;
  email: string;
  password: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function prepareAdminCredentialRecovery(
  storage: PersistedStorage,
  configuration: AdminRecoveryConfiguration
): PersistedStorage {
  const userId = configuration.userId.trim();
  const email = configuration.email.trim().toLowerCase();
  const password = configuration.password;

  if (!userId) throw new Error('ADMIN_USER_ID must be configured.');
  if (
    email.length > 254 ||
    !/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(email)
  ) {
    throw new Error('ADMIN_EMAIL must be a valid email address.');
  }
  if (!passwordMeetsRequirements(password)) {
    throw new Error('ADMIN_PASSWORD does not meet the existing password requirements.');
  }
  if (!storage || !storage.erp || !Array.isArray(storage.erp.users) || !isRecord(storage.credentials)) {
    throw new Error('The JSON database does not have a valid ERP and credential structure.');
  }

  const targets = storage.erp.users.filter((user) => user.id === userId);
  if (targets.length !== 1) {
    throw new Error('ADMIN_USER_ID must identify exactly one existing user.');
  }

  const admin = targets[0];
  if (admin.role !== 'Admin') {
    throw new Error('The configured account must have the Admin role.');
  }
  if (admin.status !== 'Active') {
    throw new Error('The configured Admin account must be Active.');
  }

  const aliasConflict = storage.erp.users.some((user) =>
    user.id !== admin.id &&
    (user.email.trim().toLowerCase() === email || user.username.trim().toLowerCase() === email)
  );
  if (aliasConflict) {
    throw new Error('ADMIN_EMAIL conflicts with another user email or username.');
  }

  const linkedCredentials = Object.entries(storage.credentials)
    .filter(([, credential]) => isRecord(credential) && credential.userId === admin.id);
  if (
    linkedCredentials.length !== 1 ||
    linkedCredentials[0][0] !== admin.id ||
    storage.credentials[admin.id]?.userId !== admin.id
  ) {
    throw new Error('The Admin credential record is missing, duplicated, or incorrectly linked.');
  }

  const candidate: PersistedStorage = {
    ...storage,
    credentials: {
      ...storage.credentials,
      [admin.id]: createCredential(admin.id, password),
    },
  };
  if (!isDeepStrictEqual(candidate.erp, storage.erp)) {
    throw new Error('Credential recovery must not alter ERP data.');
  }

  return candidate;
}

function verifyRecoveredStorage(
  original: PersistedStorage,
  recovered: PersistedStorage,
  adminId: string
): void {
  if (!isDeepStrictEqual(original.erp, recovered.erp)) {
    throw new Error('ERP data changed during credential recovery.');
  }

  const beforeAdmin = original.erp.users.filter((user) => user.id === adminId);
  const afterAdmin = recovered.erp.users.filter((user) => user.id === adminId);
  if (
    beforeAdmin.length !== 1 ||
    afterAdmin.length !== 1 ||
    !isDeepStrictEqual(beforeAdmin[0], afterAdmin[0])
  ) {
    throw new Error('The existing Admin account changed during credential recovery.');
  }

  const linkedCredentials = Object.entries(recovered.credentials)
    .filter(([, credential]) => isRecord(credential) && credential.userId === adminId);
  const credential = recovered.credentials[adminId];
  if (
    linkedCredentials.length !== 1 ||
    linkedCredentials[0][0] !== adminId ||
    credential?.userId !== adminId ||
    !/^[a-f0-9]{32}$/.test(credential.salt) ||
    !/^[a-f0-9]{128}$/.test(credential.passwordHash)
  ) {
    throw new Error('The recovered Admin credential did not pass verification.');
  }
}

export function persistAdminCredentialRecovery(
  databaseFile: string,
  originalRaw: Buffer,
  original: PersistedStorage,
  recovered: PersistedStorage,
  adminId: string
): string {
  verifyRecoveredStorage(original, recovered, adminId);

  const currentRaw = fs.readFileSync(databaseFile);
  if (!currentRaw.equals(originalRaw)) {
    throw new Error('The JSON database changed during recovery preparation; no write was performed.');
  }

  const timestamp = new Date().toISOString().replace(/[-:.]/g, '');
  const backupFile = `${databaseFile}.backup-${timestamp}`;
  fs.copyFileSync(databaseFile, backupFile, fs.constants.COPYFILE_EXCL);
  if (!fs.readFileSync(backupFile).equals(originalRaw)) {
    throw new Error('The database backup could not be verified; no database write was performed.');
  }

  const temporaryFile = `${databaseFile}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  let replaced = false;
  try {
    fs.writeFileSync(temporaryFile, JSON.stringify(recovered, null, 2), { flag: 'wx' });
    if (!fs.readFileSync(databaseFile).equals(originalRaw)) {
      throw new Error('The JSON database changed during recovery; no database write was performed.');
    }

    fs.renameSync(temporaryFile, databaseFile);
    replaced = true;

    const persisted = JSON.parse(fs.readFileSync(databaseFile, 'utf-8')) as PersistedStorage;
    verifyRecoveredStorage(original, persisted, adminId);
    return backupFile;
  } catch (error) {
    if (replaced) {
      const rollbackFile = `${databaseFile}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.rollback`;
      try {
        fs.writeFileSync(rollbackFile, originalRaw, { flag: 'wx' });
        fs.renameSync(rollbackFile, databaseFile);
      } catch {
        if (fs.existsSync(rollbackFile)) fs.unlinkSync(rollbackFile);
        throw new Error('Post-write verification failed and automatic rollback failed; the original backup was retained.');
      }
    }
    throw error;
  } finally {
    if (fs.existsSync(temporaryFile)) fs.unlinkSync(temporaryFile);
  }
}
