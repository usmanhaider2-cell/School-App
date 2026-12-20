import type { TableName } from '../../scripts/import-json-to-postgres.ts';
import type { Role } from '../types/erp.ts';
import type { DatabasePool } from './database.ts';

// Read-only queries never feed the changed-record writer. Only fixed SQL
// fragments go here. $1 always comes from the authenticated viewer.
export type Viewer = { id: string; role: Role };
const mySections = '(SELECT section_id FROM public.student_profiles WHERE user_id = $1)';
const myClasses = '(SELECT class_id FROM public.student_profiles WHERE user_id = $1)';
const student: Partial<Record<TableName, string>> = {
  users: `id = $1 OR id IN (SELECT teacher_id FROM public.teacher_assignments WHERE section_id IN ${mySections})`,
  student_profiles: 'user_id = $1', teacher_profiles: 'false',
  classes: `id IN ${myClasses}`, sections: `id IN ${mySections}`,
  teacher_assignments: `section_id IN ${mySections}`,
  subjects: `id IN (SELECT subject_id FROM public.teacher_assignments WHERE section_id IN ${mySections})`,
  enrollment_history: 'student_id = $1', attendance_records: "student_id = $1 AND session_state <> 'Draft'",
  attendance_amendments: 'student_id = $1', student_evaluations: 'student_id = $1 AND is_visible_to_student',
  assessments: `section_id IN ${mySections} OR id IN (SELECT assessment_id FROM public.student_marks WHERE student_id = $1)`,
  student_marks: 'student_id = $1', fee_structures: `class_id IN ${myClasses}`, fee_challans: 'student_id = $1',
  challan_items: 'challan_id IN (SELECT id FROM public.fee_challans WHERE student_id = $1)',
  payments: 'student_id = $1', fines: 'student_id = $1', feedback_submissions: 'submitted_by = $1',
  cash_handovers: 'false', cash_handover_history: 'false', cash_handover_payments: 'false',
};
const assigned = '(SELECT id FROM public.sections WHERE class_teacher_id = $1 UNION SELECT section_id FROM public.teacher_assignments WHERE teacher_id = $1)';
const pupils = `(SELECT user_id FROM public.student_profiles WHERE section_id IN ${assigned})`;
const handovers = '(SELECT id FROM public.cash_handovers WHERE teacher_id = $1)';
const teacher: Partial<Record<TableName, string>> = {
  users: `id = $1 OR id IN ${pupils}`, teacher_profiles: 'user_id = $1', teacher_assignments: 'teacher_id = $1',
  sections: `id IN ${assigned}`, student_profiles: `section_id IN ${assigned}`,
  attendance_records: `section_id IN ${assigned}`, attendance_amendments: `student_id IN ${pupils}`,
  enrollment_history: `student_id IN ${pupils}`, assessments: `section_id IN ${assigned}`,
  student_marks: `student_id IN ${pupils}`, student_evaluations: `student_id IN ${pupils}`,
  fee_structures: 'false', fee_challans: `student_id IN ${pupils}`, payments: `student_id IN ${pupils}`,
  fines: `student_id IN ${pupils}`, challan_items: `challan_id IN (SELECT id FROM public.fee_challans WHERE student_id IN ${pupils})`,
  cash_handovers: 'teacher_id = $1', cash_handover_history: `handover_id IN ${handovers}`,
  cash_handover_payments: `handover_id IN ${handovers}`, feedback_submissions: `submitted_by = $1 OR submitted_by IN ${pupils}`,
};

export function portalFilter(table: TableName, role: Role): string {
  if (table === 'user_credentials' || table === 'signup_verifications') return 'false';
  if (role === 'Admin') return 'true';
  if (table === 'audit_logs') return 'false';
  if (['notifications','announcement_reads','user_permissions','user_module_access'].includes(table)) return 'user_id = $1';
  return (role === 'Student' ? student : teacher)[table] ?? 'true';
}

// Match the configured alias only if another account does not own that login.
export async function lookupLogin(pool: DatabasePool, id: string, normalized: string, alias?: string) {
  const result = await pool.query(`SELECT u.id, u.role, c.password_hash, c.password_salt
    FROM public.users u JOIN public.user_credentials c ON c.user_id = u.id
    WHERE u.status = 'Active' AND (lower(u.email) IN ($1, $2) OR lower(u.username) = $1
      OR (u.id = $3 AND u.role = 'Admin' AND NOT EXISTS (
        SELECT FROM public.users x WHERE x.id <> u.id AND (lower(x.email) = $1 OR lower(x.username) = $1))))
    ORDER BY (lower(u.email) = $1) DESC, (lower(u.username) = $1) DESC, u.id LIMIT 1`, [id, normalized, alias ?? null]);
  const row = result.rows[0];
  return row && { id: String(row.id), role: row.role as Role, salt: String(row.password_salt), hash: String(row.password_hash) };
}
