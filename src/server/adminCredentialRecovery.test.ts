import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createEmptyERPState } from '../data/emptyState.ts';
import { ERPDatabaseState, User } from '../types/erp.ts';
import {
  PersistedStorage,
  persistAdminCredentialRecovery,
  prepareAdminCredentialRecovery,
} from './adminCredentialRecovery.ts';
import { hashPassword } from './credentials.ts';

const adminId = 'usr-adm-test-1';
const recoveryPassword = 'SafeRecovery123';

function createStorage(): PersistedStorage {
  const admin: User = {
    id: adminId,
    email: 'admin@example.test',
    username: 'admin',
    fullName: 'Test Admin',
    role: 'Admin',
    status: 'Active',
    phone: '',
    lastLoginAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    permissions: ['ALL_MODULES'],
  };
  const erp: ERPDatabaseState = {
    ...createEmptyERPState(),
    users: [admin],
  };
  return {
    erp,
    credentials: {
      [adminId]: {
        userId: adminId,
        salt: '',
        passwordHash: '',
      },
    },
  };
}

function validConfiguration() {
  return {
    userId: adminId,
    email: 'new-admin@example.test',
    password: recoveryPassword,
  };
}

test('prepares a fresh scrypt credential without changing ERP or adding accounts', () => {
  const original = createStorage();
  const originalErp = structuredClone(original.erp);
  const recovered = prepareAdminCredentialRecovery(original, validConfiguration());
  const credential = recovered.credentials[adminId];

  assert.deepStrictEqual(recovered.erp, originalErp);
  assert.equal(recovered.erp.users.length, 1);
  assert.equal(recovered.erp.users[0].id, adminId);
  assert.deepStrictEqual(recovered.erp.users[0].permissions, ['ALL_MODULES']);
  assert.equal(Object.keys(recovered.credentials).length, 1);
  assert.equal(credential.userId, adminId);
  assert.match(credential.salt, /^[a-f0-9]{32}$/);
  assert.match(credential.passwordHash, /^[a-f0-9]{128}$/);
  assert.equal(hashPassword(recoveryPassword, credential.salt), credential.passwordHash);
  assert.equal(JSON.stringify(recovered).includes(recoveryPassword), false);
});

test('rejects invalid targets, credentials, aliases, and passwords without mutating input', () => {
  const invalidCases = [
    { ...validConfiguration(), userId: 'missing-user' },
    { ...validConfiguration(), userId: adminId + '-duplicate' },
    { ...validConfiguration(), email: 'not-an-email' },
    { ...validConfiguration(), password: 'weak' },
  ];

  for (const configuration of invalidCases) {
    const storage = createStorage();
    const before = structuredClone(storage);
    assert.throws(() => prepareAdminCredentialRecovery(storage, configuration));
    assert.deepStrictEqual(storage, before);
  }

  const duplicateTarget = createStorage();
  duplicateTarget.erp.users.push({ ...duplicateTarget.erp.users[0] });
  const beforeDuplicate = structuredClone(duplicateTarget);
  assert.throws(() =>
    prepareAdminCredentialRecovery(duplicateTarget, validConfiguration())
  );
  assert.deepStrictEqual(duplicateTarget, beforeDuplicate);

  const conflictingAlias = createStorage();
  conflictingAlias.erp.users.push({
    ...conflictingAlias.erp.users[0],
    id: 'usr-student-test',
    email: 'student@example.test',
    username: 'student',
    role: 'Student',
  });
  const beforeConflict = structuredClone(conflictingAlias);
  assert.throws(() =>
    prepareAdminCredentialRecovery(conflictingAlias, {
      ...validConfiguration(),
      email: 'student@example.test',
    })
  );
  assert.deepStrictEqual(conflictingAlias, beforeConflict);

  for (const roleOrStatus of [
    { role: 'Teacher' as const, status: 'Active' as const },
    { role: 'Admin' as const, status: 'Inactive' as const },
  ]) {
    const storage = createStorage();
    storage.erp.users[0].role = roleOrStatus.role;
    storage.erp.users[0].status = roleOrStatus.status;
    const before = structuredClone(storage);
    assert.throws(() => prepareAdminCredentialRecovery(storage, validConfiguration()));
    assert.deepStrictEqual(storage, before);
  }
});

test('rejects duplicated or incorrectly linked credential records', () => {
  const storage = createStorage();
  storage.credentials.duplicate = { ...storage.credentials[adminId] };
  assert.throws(() => prepareAdminCredentialRecovery(storage, validConfiguration()));

  const incorrectlyLinked = createStorage();
  incorrectlyLinked.credentials[adminId].userId = 'another-user';
  assert.throws(() => prepareAdminCredentialRecovery(incorrectlyLinked, validConfiguration()));
});

test('backs up and atomically persists only the credential update for a fixture file', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-recovery-test-'));
  const databaseFile = path.join(directory, 'northstar_erp_db.json');
  const original = createStorage();
  const originalRaw = Buffer.from(JSON.stringify(original, null, 2));
  fs.writeFileSync(databaseFile, originalRaw);

  try {
    const recovered = prepareAdminCredentialRecovery(original, validConfiguration());
    const backupFile = persistAdminCredentialRecovery(
      databaseFile,
      originalRaw,
      original,
      recovered,
      adminId
    );
    const persisted = JSON.parse(fs.readFileSync(databaseFile, 'utf-8')) as PersistedStorage;

    assert.equal(fs.readFileSync(backupFile).compare(originalRaw), 0);
    assert.deepStrictEqual(persisted.erp, original.erp);
    assert.equal(persisted.erp.users.length, 1);
    assert.equal(Object.keys(persisted.credentials).length, 1);
    assert.equal(persisted.credentials[adminId].userId, adminId);
    assert.ok(persisted.credentials[adminId].salt);
    assert.ok(persisted.credentials[adminId].passwordHash);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
