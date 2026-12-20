import { normalizeEmail } from './accountEmail.ts';
import { validAttendanceDate } from './portalSafety.ts';
import type { SchoolSettings } from '../types/erp.ts';

export function money(value: unknown, allowZero = false) {
  if (typeof value !== 'number' && typeof value !== 'string') return false;
  return /^\d+(\.\d{1,2})?$/.test(String(value).trim()) && Number(value) <= Number.MAX_SAFE_INTEGER / 100 &&
    (allowZero || Number(value) > 0);
}

export function settingsUpdate(current: SchoolSettings, input: Record<string, unknown>) {
  const updated = { ...current };
  for (const field of ['name','motto','email','phone','address','bankName','bankAccountNo','bankAccountTitle'] as const) {
    const value = input[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > 500) return null;
    updated[field] = value.trim();
  }
  for (const field of ['allowDecimalMarks','approvedLeaveCountsAsPresent','teacherCanViewFeeStatus','teacherFeeCollectionEnabled'] as const) {
    if (input[field] === undefined) continue;
    if (typeof input[field] !== 'boolean') return null;
    updated[field] = input[field];
  }
  if (!updated.name || (updated.email && !normalizeEmail(updated.email))) return null;
  return { ...updated, updatedAt: new Date().toISOString() };
}

export function validateMutation(action: string, payload: Record<string, unknown>) {
  for (const field of ['paymentDate','dueDate','scheduledDate','expiryDate','publishDate']) {
    const value = payload[field];
    if (value != null && value !== '' && !validAttendanceDate(value)) return 'Select a valid calendar date.';
  }
  for (const field of ['password','newPassword']) {
    const value = payload[field];
    if (value !== undefined && (typeof value !== 'string' || value.length > 128)) return 'Use a valid password of up to 128 characters.';
  }
  if (['RECORD_PAYMENT','RECORD_TEACHER_CASH','CREATE_FINE'].includes(action) && !money(payload.amount)) {
    return 'Enter a positive amount with up to two decimal places.';
  }
  if (action === 'GENERATE_CHALLANS' && (!['class','student'].includes(String(payload.targetMode)) ||
      !money(payload.discountAmount ?? 0, true) || typeof payload.feePeriod !== 'string' || !payload.feePeriod.trim())) {
    return 'Check the fee period, target and discount.';
  }
  if (action === 'UPDATE_STUDENT_PROFILE' || action === 'UPDATE_TEACHER_PROFILE') {
    const updates = payload.updates;
    if (!updates || typeof updates !== 'object' || Array.isArray(updates) ||
        Object.values(updates).some(v => v !== null && typeof v !== 'string')) return 'Check the profile values.';
    if ('guardianEmail' in updates && updates.guardianEmail && !normalizeEmail(updates.guardianEmail)) return 'Enter a valid guardian email.';
  }
  if (action === 'CREATE_ANNOUNCEMENT' && payload.expiryDate && payload.publishDate &&
      String(payload.expiryDate) < String(payload.publishDate)) return 'Expiry precedes the publication date.';
  return null;
}
