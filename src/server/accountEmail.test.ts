import assert from 'node:assert/strict';
import test from 'node:test';
import { createSchoolMailer } from '../../mail.ts';
import type { User } from '../types/erp.ts';
import {
  approvedFor, canInvite, clearLinks, confirmInvitation, issueInvitation, normalizeEmail,
  recoveryDigest, tokenDigest, validRecovery,
} from './accountEmail.ts';

const email = 'recipient@example.test';
const now = Date.now();
const user: User = {
  id: 'u1', fullName: 'Recipient', email, username: 'recipient', phone: '',
  role: 'Admin', status: 'Active', lastLoginAt: null,
  createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
};

test('email validation accepts one mailbox and rejects header injection and malformed addresses', () => {
  assert.equal(normalizeEmail(' User+School@Example.Test '), 'user+school@example.test');
  for (const value of [null, 2, 'no-at', 'two..dots@example.test', 'a@-a.test', 'a@.test',
    'a@example.test,b@example.test', 'a@example.test\r\nBcc:b@example.test', 'a'.repeat(65) + '@a.test']) {
    assert.equal(normalizeEmail(value), '');
  }
});

test('invitation permissions match account creation permissions', () => {
  const limited: User = { ...user, moduleAccess: { users: 'manage', teachers: 'manage' } };
  assert.ok(canInvite(limited, 'Teacher'));
  assert.equal(canInvite(limited, 'Admin'), false);
  assert.equal(canInvite(limited, 'Student'), false);
  assert.equal(canInvite({ ...limited, role: 'Teacher' }, 'Teacher'), false);
  assert.equal(canInvite({ ...user, permissions: ['ALL_MODULES'] }, 'Unknown'), false);
  assert.ok(canInvite({ ...user, permissions: ['ALL_MODULES'] }, 'Admin'));
});

test('confirmation is one-use, expires and is scoped to inviter, address and role', () => {
  for (const role of ['Teacher', 'Admin', 'Student'] as const) {
    const invite = issueInvitation('a', role, email, now);
    const links = { [invite.key]: invite.link };
    assert.equal(links[tokenDigest(invite.token)], undefined);
    assert.equal(approvedFor(links, 'a', role, email, now), false);
    assert.equal(confirmInvitation(links, invite.token, invite.link.expiresAt), undefined);
    assert.equal(confirmInvitation(links, invite.token.slice(-64), now), undefined);
    const other = role === 'Teacher' ? 'Admin' : 'Teacher';
    assert.equal(confirmInvitation(links, invite.token.replace(role, other), now), undefined);
    const confirmed = confirmInvitation(links, invite.token, now)!;
    assert.ok(approvedFor(confirmed, 'a', role, email, now));
    assert.equal(confirmInvitation(confirmed, invite.token, now), undefined);
    assert.equal(approvedFor(confirmed, 'b', role, email, now), false);
    assert.equal(approvedFor(confirmed, 'a', other, email, now), false);
    assert.equal(approvedFor(confirmed, 'a', role, 'other@example.test', now), false);
    assert.equal(approvedFor(confirmed, 'a', role, email, now + 30 * 60_000), false);
    assert.deepEqual(clearLinks(confirmed, email), {});
  }
});

test('recovery requires a live code, matching account, registered email and active status', () => {
  const code = 'a'.repeat(32);
  const cred = { resetToken: recoveryDigest(user.id, email, code), resetExpiresAt: now + 900_000 };
  assert.ok(validRecovery(user, email, code, cred, now));
  assert.equal(validRecovery(undefined, email, code, cred, now), false);
  assert.equal(validRecovery({ ...user, status: 'Archived' }, email, code, cred, now), false);
  assert.equal(validRecovery({ ...user, id: 'other' }, email, code, cred, now), false);
  assert.equal(validRecovery(user, email, code, cred, cred.resetExpiresAt), false);
  assert.equal(validRecovery(user, email, code, { resetToken: cred.resetToken }, now), false);
  assert.equal(validRecovery(user, email, code, {}, now), false);
  assert.equal(validRecovery(user, 'other@example.test', code, cred, now), false);
  assert.equal(validRecovery(user, email, 'b'.repeat(32), cred, now), false);
});

test('mail is disabled without config and HTTPS delivery does not follow redirects or expose errors', async () => {
  assert.equal(createSchoolMailer({}), null);
  assert.equal(createSchoolMailer({ SMTP_FROM: email, SMTP_URL: 'http://example.test' }), null);
  const env = { BREVO_API_KEY: 'test-only', SMTP_FROM: 'school@example.test' };
  let sent = 0;
  const deliver = createSchoolMailer(env, async (input, init) => {
    assert.equal(input, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('api-key'), env.BREVO_API_KEY);
    const payload = JSON.parse(String(init?.body));
    assert.deepEqual(payload.to, [{ email }]);
    assert.equal(payload.textContent, 'Test message');
    assert.equal(payload.sender.email, env.SMTP_FROM);
    sent++;
    return new Response('{}', { status: 201 });
  });
  await deliver!(email, 'Test', 'Test message');
  assert.equal(sent, 1);
  const failed = createSchoolMailer(env, async () => new Response('private error', { status: 401 }));
  await assert.rejects(failed!(email, 'Test', 'Test message'), { message: 'Email provider rejected delivery.' });
});
