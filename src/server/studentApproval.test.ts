import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createEmptyERPState } from '../data/emptyState.ts';
import { verifyLoginPassword } from './credentials.ts';
import { tokenDigest } from './accountEmail.ts';
import { StudentApproval, ReviewError, studentDigest, applicationFields } from './studentApproval.ts';
import type { PersistedStorage } from './repository.ts';

const actor = { id: 'office', sessionHash: 'local' };
const password = randomBytes(18).toString('hex') + 'Aa9';
const details = {
  fullName: 'Student One',
  username: 'pupil',
  admissionNo: 'ADM-1001',
  password,
  confirmPassword: password,
};
const denied = (status: number) => (error: unknown) =>
  error instanceof ReviewError && error.status === status;
function setup() {
  const data: PersistedStorage = { erp: createEmptyERPState(), credentials: {}, signupLinks: {} };
  const now = new Date().toISOString();
  data.erp.users.push({
    id: actor.id,
    role: 'Admin',
    permissions: ['ALL_MODULES'],
    status: 'Active',
    fullName: 'School',
    email: 'office@example.test',
    username: 'office',
    phone: '',
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  });
  const service = new StudentApproval(data, () => {
    throw Error('No database in demo');
  });
  function link(email = 'student@example.test', expiresAt = Date.now() + 60000) {
    const token = randomBytes(32).toString('hex');
    data.signupLinks![studentDigest(token)] = { email, expiresAt };
    return { ...details, token };
  }
  return { data, service, link };
}
test('invalid, expired and pre-approval verification links cannot grant access', async () => {
  const { data, service, link } = setup();
  const expired = link(undefined, Date.now() - 1000);
  await assert.rejects(service.submit(expired), denied(400));
  const token = 'a'.repeat(64);
  data.signupLinks![tokenDigest(token)] = { email: 'student@example.test', expiresAt: Date.now() + 60000 };
  await assert.rejects(service.submit({ ...details, token }), denied(400));
  assert.equal(data.erp.users.length, 1);
});
test('malformed identity fields and weak or mismatching passwords are refused', () => {
  for (const patch of [
    { fullName: ' ' },
    { fullName: 'a\nb' },
    { admissionNo: '' },
    { admissionNo: '<test>' },
    { username: 'ab' },
    { password: '123' },
    { confirmPassword: 'wrong' },
  ]) {
    assert.throws(() => applicationFields({ ...details, token: 'b'.repeat(64), ...patch }), denied(400));
  }
});
test('pending records are single use, scoped to verified mailbox and outside the ERP and credentials', async () => {
  const { data, service, link } = setup();
  const input = link();
  await service.submit({ ...input, role: 'Admin', email: 'other@example.test', status: 'Active' });
  await assert.rejects(service.submit(input), denied(400));
  await assert.rejects(service.submit(link()), denied(409));
  const [item] = await service.list(actor);
  assert.equal(item.email, 'student@example.test');
  assert.deepEqual(Object.keys(item).sort(), [
    'admissionNo',
    'email',
    'fullName',
    'id',
    'username',
    'verifiedAt',
  ]);
  assert.equal(JSON.stringify(data.erp).includes('student@example.test'), false);
  assert.equal(data.erp.users.length, 1);
  assert.equal(Object.keys(data.credentials).length, 0);
});
test('review requires active full administrator access on every decision', async () => {
  const { data, service, link } = setup();
  await service.submit(link());
  const id = (await service.list(actor))[0].id;
  const admin = data.erp.users[0];
  for (const patch of [
    { role: 'Teacher' },
    { role: 'Student' },
    { role: 'Admin', status: 'Inactive' },
    { role: 'Admin', status: 'Active', permissions: [], moduleAccess: { users: 'manage' } },
  ]) {
    Object.assign(admin, patch);
    await assert.rejects(service.list(actor), denied(403));
    await assert.rejects(service.decide(actor, id, 'approve'), denied(403));
  }
  assert.equal(data.erp.users.length, 1);
});
test('approval grants Student only, preserves password and binds admission without enrollment', async () => {
  const { data, service, link } = setup();
  await service.submit({ ...link(), role: 'Admin', permissions: ['ALL_MODULES'] });
  const id = (await service.list(actor))[0].id;
  await service.decide(actor, id, 'approve');
  await assert.rejects(service.decide(actor, id, 'approve'), denied(409));
  const u = data.erp.users[1];
  assert.equal(u.role, 'Student');
  assert.equal(u.status, 'Active');
  assert.ok(u.emailVerifiedAt && !u.permissions);
  assert.equal(data.erp.studentProfiles.length, 0);
  const c = data.credentials[u.id];
  assert.ok(await verifyLoginPassword(password, c.salt, c.passwordHash));
  assert.equal(data.erp.auditLogs.length, 1);
  assert.ok(await service.matchesEnrollment(id, 'adm-1001'));
  assert.equal(await service.matchesEnrollment(id, 'other'), false);
  assert.equal(await service.matchesEnrollment(undefined, 'ADM-1001'), false);
});
test('pending requests do not reserve admissions and only one login per number is approved', async () => {
  const { data, service, link } = setup();
  await service.submit(link());
  await service.submit({ ...link('two@example.test'), username: 'second' });
  const [first, second] = await service.list(actor);
  await service.decide(actor, second.id, 'approve');
  await assert.rejects(service.decide(actor, first.id, 'approve'), denied(409));
  assert.equal(data.erp.users.length, 2);
});
test('reject removes the request, denies late approval and enforces cooldown', async () => {
  const { data, service, link } = setup();
  await service.submit(link());
  const id = (await service.list(actor))[0].id;
  await service.decide(actor, id, 'reject');
  await assert.rejects(service.decide(actor, id, 'approve'), denied(409));
  assert.ok(service.blocked('student@example.test'));
  assert.deepEqual(await service.list(actor), []);
  assert.equal(data.erp.auditLogs[0].action, 'Rejected student signup');
  assert.equal(Object.keys(data.credentials).length, 0);
});
