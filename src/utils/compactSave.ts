import type { ERPDatabaseState } from '../types/erp.ts';

const fields = ['classes','sections','subjects','auditLogs','attendanceRecords',
  'attendanceAmendments','assessments','studentMarks','notifications'] as const;
export type SaveDelta = Partial<Pick<ERPDatabaseState, typeof fields[number]>> & {
  finance?: Pick<ERPDatabaseState, 'feeStructures' | 'feeChallans' | 'payments' | 'cashHandovers' | 'fines'>;
};

// Only upsert returned records. Absence in a write response never means deletion.
// Normal live snapshots remain authoritative, including for permissions/removals.
export function mergeSave(previous: ERPDatabaseState, delta: SaveDelta, fullAdmin: boolean) {
  const next = { ...previous, ...delta.finance };
  for (const field of fields) {
    const incoming = delta[field];
    if (!incoming?.length) continue;
    const replacements = new Map<string, {id:string}>();
    for (const item of incoming) replacements.set(item.id, item);
    const rows = previous[field].map(item => {
      const replacement = replacements.get(item.id);
      replacements.delete(item.id);
      return replacement ?? item;
    });
    const prepend = field === 'auditLogs' || field === 'attendanceAmendments';
    Object.assign(next, { [field]: prepend ? [...replacements.values(), ...rows] : [...rows, ...replacements.values()] });
  }
  // Full admins have all the inputs for the dashboard's local calculation.
  if (fullAdmin) delete next.adminDashboardSummary;
  return next;
}
