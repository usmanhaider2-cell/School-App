import test from 'node:test';
import assert from 'node:assert/strict';
import { createCredential, verifyLoginPassword } from './credentials.ts';
import { RequestBudget, validJSON } from './httpSafety.ts';
import { money, settingsUpdate, validateMutation } from './formValidation.ts';
import { portalFilter } from './portalRead.ts';
import { createEmptyERPState } from '../data/emptyState.ts';
import { csvCell, endPortalSession } from '../utils/portalClient.ts';
import { indexChallans } from '../utils/financeIndex.ts';
import { calculateChallanSummary, type FeeChallan, type PaymentRecord, type FineRecord } from '../types/erp.ts';

test('asynchronous sign-in uses existing scrypt credentials and rejects unknown users', async () => {
  const sample = 'ExampleOnly123';
  const c = createCredential('example', sample);
  assert.notEqual(c.passwordHash, sample);
  assert.ok(await verifyLoginPassword(sample, c.salt, c.passwordHash));
  assert.equal(await verifyLoginPassword('Incorrect', c.salt, c.passwordHash), false);
  assert.equal(await verifyLoginPassword(sample), false);
});

test('bounded auth budget expires, limits repetition and separates keys', () => {
  const budget = new RequestBudget(2);
  assert.ok(budget.allow('a', 1, 0));
  assert.equal(budget.allow('a', 1, 500), false);
  assert.ok(budget.allow('b', 1, 501));
  assert.equal(budget.allow('c', 1, 502), false);
  assert.ok(budget.allow('c', 1, 60000));
});

test('form depth, unsafe property names, non-finite numbers and oversized values rejected', () => {
  assert.ok(validJSON({ rows: [{ id: 'a', marks: 0 }] }));
  for (const value of [Array(5001).fill(null), Infinity, 'a'.repeat(16001),
    JSON.parse('{"constructor":"x"}'), [[[[[[[[[1]]]]]]]]]]) assert.equal(validJSON(value), false);
});

test('read-only snapshots exclude all credential and signup contents', () => {
  for (const role of ['Admin','Student','Teacher'] as const) {
    assert.equal(portalFilter('user_credentials', role), 'false');
    assert.equal(portalFilter('signup_verifications', role), 'false');
  }
  assert.match(portalFilter('attendance_records','Student'), /student_id = \$1/);
  assert.match(portalFilter('student_marks','Teacher'), /teacher_id = \$1/);
});

test('school identity, active year, PKR and timezone cannot be overwritten via settings', () => {
  const school = createEmptyERPState().schoolSettings;
  const changed = settingsUpdate(school, { id: 'other', currentAcademicYearId: 'other',
    name: ' Example ', currency: 'USD', timezone: 'UTC', email: 'office@example.test' })!;
  assert.equal(changed.name, 'Example');
  for (const field of ['id','currency','timezone','currentAcademicYearId'] as const) assert.equal(changed[field], school[field]);
  assert.equal(settingsUpdate(school, { teacherFeeCollectionEnabled: 'false' }), null);
});

test('financial and profile validation rejects incorrect input before mutation', () => {
  for (const v of [-3,0,0.001,true,'12.123',Infinity,'1e3','']) assert.equal(money(v), false);
  assert.ok(money(0,true) && money('5.50') && money(12.45));
  assert.ok(validateMutation('RECORD_PAYMENT', { amount: 30, paymentDate: '2026-02-29' }));
  assert.ok(validateMutation('UPDATE_STUDENT_PROFILE', { updates: { guardianEmail: 'invalid' } }));
  assert.equal(validateMutation('UPDATE_STUDENT_PROFILE', { updates: { phone: '000' } }), null);
});

test('indexed finance totals retain pending, rejected, waived and cancelled rules', () => {
  const feeChallans = ['a','b','c'].map(id => ({ id, status: id === 'c' ? 'Cancelled' : 'Issued',
    items: [{amount:100}], discountAmount: 5, dueDate: '2026-01-01' } as FeeChallan));
  const payments = ['Confirmed','Awaiting Verification','Rejected'].map(verificationStatus =>
    ({challanId: 'a', amount: 5, verificationStatus} as PaymentRecord));
  const fines = ['Waived','Unpaid'].map(status => ({challanId:'b',amount:10,status} as FineRecord));
  const index = indexChallans({feeChallans, payments, fines}, '2026-01-02');
  for (const c of feeChallans) assert.deepEqual(index.get(c.id), calculateChallanSummary(c, payments, fines, '2026-01-02'));
});

test('logout sends the bearer token and an empty JSON object through the portal client', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/auth/logout');
    assert.equal(init.method, 'POST');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('Authorization'), 'Bearer test-session');
    assert.equal(headers.get('Content-Type'), 'application/json');
    assert.deepEqual(JSON.parse(String(init.body)), {});
    assert.equal(init.redirect, 'error');
    return new Response(null, { status: 503 });
  });
  const response = await endPortalSession('test-session');
  assert.equal(send.mock.callCount(), 1);
  assert.equal(response.status, 503);
});

test('CSV escapes separators and text formulas while retaining numeric values', () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell(' =1+1'), "' =1+1");
  assert.equal(csvCell(-12), '-12');
});
