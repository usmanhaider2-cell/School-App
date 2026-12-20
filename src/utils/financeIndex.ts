import { calculateChallanSummary, type ERPDatabaseState } from '../types/erp.ts';
import { getPakistanDate } from './localization.ts';

export function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const list = groups.get(id);
    if (list) list.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

export function indexChallans(state: Pick<ERPDatabaseState, 'payments' | 'fines' | 'feeChallans'>, date = getPakistanDate()) {
  const payments = groupBy(state.payments, p => p.challanId);
  const fines = groupBy(state.fines, f => f.challanId ?? '');
  return new Map(state.feeChallans.map(c => [c.id,
    calculateChallanSummary(c, payments.get(c.id) ?? [], fines.get(c.id) ?? [], date)]));
}
