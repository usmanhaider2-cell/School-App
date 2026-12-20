import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateChallanSummary, type FeeChallan, type PaymentRecord } from '../types/erp.ts';
import { challanInstructions } from './challanInstructions.ts';

const bank = { bankName: ' Practice Bank ', bankAccountNo: ' TEST-001 ', bankAccountTitle: ' School Office ' };
const reference = 'C-01';
const fallback = 'Please contact the school office for payment instructions.';

test('a bank name and account are required, and an optional title cannot create a partial instruction', () => {
  for (const missing of [{ bankName: '' }, { bankAccountNo: '  ' }, { bankName: ' ', bankAccountNo: '' }]) {
    assert.equal(challanInstructions({ ...bank, ...missing }, reference), fallback);
  }
});

test('complete payment instructions print once and keep the issued reference', () => {
  const expected = 'Payable at Practice Bank (Acct: TEST-001) quoting Challan No. C-01.';
  const issued = challanInstructions(bank, reference);
  assert.equal(issued, expected + ' Account title: School Office.');
  assert.equal(challanInstructions(bank, reference, issued), issued);
  assert.equal(challanInstructions({ ...bank, bankAccountTitle: '' }, reference), expected);
  assert.equal(challanInstructions(bank, reference, expected), issued);
});

test('legacy blank or conflicting bank destinations cannot be printed or silently replaced', () => {
  for (const note of ['Payable at  (Acct: ) quoting Challan No. C-01.',
    'Payable at Practice Bank (Acct: ) quoting Challan No. C-01.',
    'Payable at Practice Bank (Acct: OLD) quoting Challan No. C-01.']) {
    assert.equal(challanInstructions(bank, reference, note), fallback);
  }
  assert.equal(challanInstructions({ ...bank, bankName: '' }, reference, challanInstructions(bank, reference)), fallback);
  assert.equal(challanInstructions(bank, reference, 'Pay at the school office.'), 'Pay at the school office.');
});

const bill = { id: 'bill', status: 'Issued', discountAmount: 0, dueDate: '2026-12-31',
  items: [{ amount: 4000 }] } as FeeChallan;
const payments = [
  { challanId: 'bill', verificationStatus: 'Confirmed', amount: 1500 },
  { challanId: 'bill', verificationStatus: 'Rejected', amount: 800 },
  { challanId: 'bill', verificationStatus: 'Awaiting Verification', amount: 2000 },
  { challanId: 'unrelated', verificationStatus: 'Confirmed', amount: 4000 },
] as PaymentRecord[];

test('the printed transaction count follows the same payments as the paid total', () => {
  const before = calculateChallanSummary(bill, payments, []);
  assert.deepEqual([before.paymentCount, before.amountPaid, before.remainingBalance], [1, 1500, 2500]);
  const confirmed = payments.map(p => p.verificationStatus === 'Awaiting Verification'
    ? { ...p, verificationStatus: 'Confirmed' as const } : p);
  const after = calculateChallanSummary(bill, confirmed, []);
  assert.deepEqual([after.paymentCount, after.amountPaid, after.remainingBalance], [2, 3500, 500]);
});

test('legacy receipts retain their count and cancelled challans count no payments', () => {
  const legacy = [{ challanId: 'bill', amount: 4000 }] as PaymentRecord[];
  const paid = calculateChallanSummary(bill, legacy, []);
  assert.deepEqual([paid.paymentCount, paid.amountPaid], [1, 4000]);
  const cancelled = calculateChallanSummary({ ...bill, status: 'Cancelled' }, legacy, []);
  assert.deepEqual([cancelled.paymentCount, cancelled.amountPaid], [0, 0]);
});
