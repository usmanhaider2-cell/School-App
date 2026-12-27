import { validAttendanceDate } from './portalSafety.ts';
import type { TableName } from '../../scripts/import-json-to-postgres.ts';

// A partial load can only be used with the matching incremental response.
// The importer checks foreign keys, so include the parents of every selected table.
const core: TableName[] = ['schools','academic_years','users','user_permissions','user_module_access'];
const classes: TableName[] = [...core,'classes','teacher_profiles','sections'];
const teaching: TableName[] = [...classes,'subjects','student_profiles','teacher_assignments'];
const finance: TableName[] = [...teaching, 'fee_structures', 'fee_challans', 'challan_items',
  'payments', 'cash_handovers', 'cash_handover_payments', 'cash_handover_history', 'fines'];
export const financeActions = new Set(['RECORD_PAYMENT','RECORD_TEACHER_CASH','VERIFY_BANK_PAYMENT',
  'SUBMIT_CASH_HANDOVER','CONFIRM_CASH_HANDOVER','GENERATE_CHALLANS','WAIVE_FINE','CREATE_FINE','CREATE_FEE_STRUCTURE']);

export type WriteScope = {
  tables: TableName[];
  actorOnly?: string;
  sectionInsert?: boolean;
  filter?: { table: TableName; where: string; args: string[] };
};

export function writeScope(action: string, input: Record<string, unknown>, actor: string): WriteScope | undefined {
  if (financeActions.has(action)) return { tables: finance };
  switch (action) {
    case 'CREATE_CLASS':
      return { tables: classes };
    case 'CREATE_SECTION':
      return { tables: classes, sectionInsert: true, actorOnly: actor };
    case 'CREATE_SUBJECT':
      return { tables: [...core,'subjects'], actorOnly: actor };
    case 'MARK_NOTIFICATIONS_READ':
      return { tables: [...core,'notifications'], actorOnly: actor, filter: { table:'notifications', where:'user_id = $1', args:[actor] } };
    case 'SAVE_ATTENDANCE_BATCH':
      if (typeof input.sectionId !== 'string' || typeof input.date !== 'string' || !validAttendanceDate(input.date)) return;
      return { tables:[...teaching,'attendance_records'], filter: {
        table:'attendance_records', where:'section_id = $1 AND attendance_date = $2::date',
        args:[input.sectionId,input.date],
      }};
    case 'SAVE_ASSESSMENT_MARKS':
      if (typeof input.assessmentId !== 'string') return;
      return { tables:[...teaching,'academic_terms','assessments','student_marks'], filter: {
        table:'student_marks', where:'assessment_id = $1', args:[input.assessmentId],
      }};
  }
}
