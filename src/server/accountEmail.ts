import crypto from 'node:crypto';
import type { Role, User } from '../types/erp.ts';
import { canAccessAdminModule, isFullAccessAdmin } from '../utils/adminPermissions.ts';

type Links = Record<string, { email: string; expiresAt: number }>;
const lifetime = 30 * 60_000;

export function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+$/.test(email)) return '';
  const [local, domain] = email.split('@');
  const labels = domain.split('.');
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..') ||
      labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return '';
  return email;
}

export function tokenDigest(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function canInvite(actor: User, role: unknown): role is Role {
  if (!canAccessAdminModule(actor, 'users', 'manage')) return false;
  if (role === 'Admin') return isFullAccessAdmin(actor);
  if (role === 'Teacher') return canAccessAdminModule(actor, 'teachers', 'manage');
  return role === 'Student' && canAccessAdminModule(actor, 'student-profiles', 'manage');
}

// Use the existing signup_verifications table. A signup token is 64 hex digits.
// Invitation and confirmation digests have separate domains and cannot be
// redeemed at the public student signup endpoint.
export function issueInvitation(actorId: string, role: Role, email: string, now = Date.now()) {
  const token = [role, tokenDigest(actorId), crypto.randomBytes(32).toString('hex')].join('.');
  return {
    token,
    key: tokenDigest('invite:' + token),
    link: { email, expiresAt: now + lifetime },
  };
}

function approvalKey(role: Role, actor: string, email: string) {
  return tokenDigest(['approved', role, actor, email].join(':'));
}

export function confirmInvitation(links: Links, token: unknown, now = Date.now()) {
  if (typeof token !== 'string' || !/^(Student|Teacher|Admin)\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) return;
  const key = tokenDigest('invite:' + token);
  const pending = links[key];
  if (!pending || !(pending.expiresAt > now)) return;
  const [role, actor] = token.split('.');
  const next = { ...links };
  delete next[key];
  next[approvalKey(role as Role, actor, pending.email)] = { email: pending.email, expiresAt: now + lifetime };
  return next;
}

export function approvedFor(links: Links, actorId: string, role: Role, email: string, now = Date.now()) {
  const proof = links[approvalKey(role, tokenDigest(actorId), email)];
  return proof?.email === email && proof.expiresAt > now;
}

export function clearLinks(links: Links, email?: string) {
  const now = Date.now();
  return Object.fromEntries(Object.entries(links).filter(([, link]) =>
    link.expiresAt > now && link.email !== email));
}

export function recoveryDigest(userId: string, email: string, code: string) {
  return tokenDigest(JSON.stringify(['reset', userId, email, code]));
}

export function validRecovery(user: User | undefined, email: string, code: unknown,
  credential?: { resetToken?: string; resetExpiresAt?: number }, now = Date.now()) {
  if (!user || !email || user.status !== 'Active' || user.email.toLowerCase() !== email ||
      !credential?.resetExpiresAt || !(credential.resetExpiresAt > now) ||
      typeof code !== 'string' || !/^[a-f0-9]{32}$/.test(code)) return false;
  return credential.resetToken === recoveryDigest(user.id, email, code);
}
