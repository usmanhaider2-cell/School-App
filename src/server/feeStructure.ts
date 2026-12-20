import { randomUUID } from 'node:crypto';
import type { ERPDatabaseState, FeeStructure, User } from '../types/erp.ts';
import { isFullAccessAdmin } from '../utils/adminPermissions.ts';
import { money } from './formValidation.ts';

type Outcome = { structure: FeeStructure } | { error: string; status: 400 | 403 | 409 };

export function prepareFeeStructure(
  erp: ERPDatabaseState,
  actor: User,
  input: Record<string, unknown>
): Outcome {
  if (!isFullAccessAdmin(actor)) return { status: 403, error: 'Full administrator access required.' };
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 100) return { status: 400, error: 'Enter a fee structure name of 1–100 characters.' };
  const target = erp.classes.find(c => c.id === input.classId && c.status === 'Active');
  if (!target) return { status: 400, error: 'Choose an active class.' };
  const frequency = input.frequency;
  if (frequency !== 'Monthly' && frequency !== 'Term' && frequency !== 'Annual') {
    return { status: 400, error: 'Choose a valid billing frequency.' };
  }

  const amounts = [input.tuitionFee, input.laboratoryFee, input.libraryFee, input.technologyFee, input.sportsFee];
  if (!amounts.every(value => money(value, true))) {
    return { status: 400, error: 'Enter non-negative amounts with up to two decimal places.' };
  }
  const totalPaisa = amounts.reduce<number>((sum, value) => sum + Math.round(Number(value) * 100), 0);
  if (totalPaisa === 0 || !Number.isSafeInteger(totalPaisa)) {
    return { status: 400, error: 'Enter a positive fee total within the supported range.' };
  }
  if (erp.feeStructures.some(f => f.classId === target.id && f.status === 'Active' &&
      f.name.trim().replace(/\s+/g, ' ').toLowerCase() === name.toLowerCase())) {
    return { status: 409, error: 'An active structure with this name already exists for this class.' };
  }

  const [tuitionFee, laboratoryFee, libraryFee, technologyFee, sportsFee] = amounts.map(Number);
  return { structure: {
    id: 'fs-' + randomUUID(), name, classId: target.id, academicYearId: target.academicYearId,
    frequency, tuitionFee, laboratoryFee, libraryFee, technologyFee, sportsFee, status: 'Active',
  } };
}
