import { randomUUID } from 'node:crypto';
import type { DatabaseClient, DatabasePool } from './database.ts';
import type { PersistedStorage } from './repository.ts';
import { createCredential, passwordMeetsRequirements } from './credentials.ts';
import { normalizeEmail, tokenDigest } from './accountEmail.ts';
import { isFullAccessAdmin } from '../utils/adminPermissions.ts';

type Details = { fullName: string; admissionNo: string; username: string };
type Entry = Details & { id: string; email: string; verifiedAt: string };
type Pending = Entry & { expires: number; credential?: ReturnType<typeof createCredential> };
type Reviewer = { id: string; sessionHash: string };
export class ReviewError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
function requireThat(condition: unknown, status: number, message: string): asserts condition {
  if (!condition) throw new ReviewError(status, message);
}
export function studentDigest(token: string) {
  return tokenDigest('student-application-v1:' + token);
}
export function applicationFields(body: Record<string, unknown>) {
  const { fullName, admissionNo, username, password, confirmPassword, token } = body;
  requireThat(
    typeof token === 'string' && /^[a-f0-9]{64}$/.test(token),
    400,
    'Request a new verification link.'
  );
  requireThat(
    typeof fullName === 'string' &&
      fullName.trim().length > 0 &&
      fullName.length <= 100 &&
      !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(fullName),
    400,
    'Enter your full name as recorded by the school.'
  );
  requireThat(
    typeof admissionNo === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} ./_-]{0,49}$/u.test(admissionNo.trim()),
    400,
    'Enter your school admission number.'
  );
  requireThat(
    typeof username === 'string' && /^[a-zA-Z0-9._-]{3,32}$/.test(username.trim()),
    400,
    'Use 3–32 letters, numbers, dots, underscores or hyphens for your username.'
  );
  requireThat(
    typeof password === 'string' && password.length <= 128 && passwordMeetsRequirements(password),
    400,
    'Use 8–128 characters with uppercase, lowercase and a number.'
  );
  requireThat(password === confirmPassword, 400, 'Passwords do not match.');
  return {
    digest: studentDigest(token),
    password,
    details: { fullName: fullName.trim(), admissionNo: admissionNo.trim(), username: username.trim() },
  };
}
const badLink = 'This verification link is invalid, expired or used. Request a new link.';
const conflict =
  'This address, admission number or username is already in use, or a request is awaiting review. Contact the school office.';
const stale = 'This request was already reviewed or expired. Refresh the list.';
const forbidden = 'Only a full-access administrator may review student requests.';
const unavailable = 'The school has reached its request limit. Please contact the office.';
const cap = 500;
async function transaction<T>(pool: DatabasePool, fn: (db: DatabaseClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const value = await fn(db);
    await db.query('COMMIT');
    return value;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

export class StudentApproval {
  private approved = new Map<string, string>();
  private pending = new Map<string, Pending>();
  constructor(
    private demo: PersistedStorage | undefined,
    private database: () => DatabasePool
  ) {}
  private prune() {
    for (const [id, item] of this.pending) if (item.expires <= Date.now()) this.pending.delete(id);
  }
  blocked(email: string) {
    this.prune();
    return [...this.pending.values()].some((item) => item.email === email);
  }
  async matchesEnrollment(userId: string | undefined, admission: string) {
    const number = admission.trim().toLowerCase();
    if (this.demo) {
      return [...this.approved.entries()].every(([key, id]) => (key === number) === (userId === id));
    }
    const result = await this.database().query(
      'SELECT user_id,lower(admission_no) AS number FROM public.student_signup_admissions WHERE user_id=$1 OR lower(admission_no)=$2',
      [userId ?? null, number]
    );
    return result.rows.every((r) => r.user_id === userId && r.number === number);
  }
  async submit(body: Record<string, unknown>) {
    const { digest, password, details } = applicationFields(body);
    const id = 'usr-std-' + randomUUID();
    if (this.demo) {
      const { erp, signupLinks } = this.demo;
      const link = signupLinks?.[digest];
      requireThat(
        link && link.expiresAt > Date.now() && normalizeEmail(link.email) === link.email && link.email,
        400,
        badLink
      );
      const email = link.email;
      requireThat(
        !this.blocked(email) &&
          !this.approved.has(details.admissionNo.toLowerCase()) &&
          !erp.users.some(
            (u) =>
              u.email.toLowerCase() === email || u.username.toLowerCase() === details.username.toLowerCase()
          ) &&
          !erp.studentProfiles.some((s) => s.admissionNo.toLowerCase() === details.admissionNo.toLowerCase()),
        409,
        conflict
      );
      requireThat(this.pending.size < cap, 429, unavailable);
      this.pending.set(id, {
        ...details,
        id,
        email,
        verifiedAt: new Date().toISOString(),
        credential: createCredential(id, password),
        expires: Date.now() + 7 * 86400000,
      });
      delete signupLinks![digest];
      return;
    }
    await transaction(this.database(), async (db) => {
      // Validate before hashing or taking a write lock. Invalid tokens never load the ERP.
      const link = await db.query(
        'SELECT email FROM public.signup_verifications WHERE token_hash=$1 AND expires_at>now()',
        [digest]
      );
      const email = normalizeEmail(link.rows[0]?.email);
      requireThat(email && email === link.rows[0]?.email, 400, badLink);
      const credential = createCredential(id, password);
      await db.query('SELECT id FROM public.schools FOR UPDATE');
      const consumed = await db.query(
        'DELETE FROM public.signup_verifications WHERE token_hash=$1 AND email=$2 AND expires_at>clock_timestamp() RETURNING email',
        [digest, email]
      );
      requireThat(consumed.rows.length, 400, badLink);
      await db.query('DELETE FROM public.student_signup_requests WHERE expires_at<=now()');
      const result = await db.query(
        `INSERT INTO public.student_signup_requests
     (id,email,full_name,admission_no,username,password_hash,password_salt)
     SELECT $1,$2,$3,$4,$5,$6,$7
     WHERE NOT EXISTS (SELECT FROM public.users WHERE lower(email)=$2 OR lower(username)=lower($5))
      AND NOT EXISTS (SELECT FROM public.student_profiles WHERE lower(admission_no)=lower($4))
      AND NOT EXISTS (SELECT FROM public.student_signup_admissions WHERE lower(admission_no)=lower($4))
      AND (SELECT count(*) FROM public.student_signup_requests)<$8
     ON CONFLICT DO NOTHING RETURNING id`,
        [
          id,
          email,
          details.fullName,
          details.admissionNo,
          details.username,
          credential.passwordHash,
          credential.salt,
          cap,
        ]
      );
      requireThat(result.rows.length, 409, conflict);
    });
  }
  private demoAdmin(actor: Reviewer) {
    const admin = this.demo!.erp.users.find((u) => u.id === actor.id);
    requireThat(admin && admin.status === 'Active' && isFullAccessAdmin(admin), 403, forbidden);
    return admin;
  }
  async list(actor: Reviewer): Promise<Entry[]> {
    if (this.demo) {
      this.demoAdmin(actor);
      this.prune();
      return [...this.pending.values()]
        .filter((r) => r.credential)
        .map(({ id, email, username, fullName, admissionNo, verifiedAt }) => ({
          id,
          email,
          username,
          fullName,
          admissionNo,
          verifiedAt,
        }));
    }
    return transaction(this.database(), async (db) => {
      await authorize(db, actor);
      return (
        await db.query(`SELECT id,email,username,full_name AS "fullName",admission_no AS "admissionNo",verified_at AS "verifiedAt"
    FROM public.student_signup_requests WHERE NOT rejected AND expires_at>now() ORDER BY verified_at,id LIMIT 500`)
      ).rows.map(row=>({
        id:String(row.id),email:String(row.email),username:String(row.username),
        admissionNo:String(row.admissionNo),fullName:String(row.fullName),
        verifiedAt:new Date(row.verifiedAt as string | Date).toISOString(),
      }));
    });
  }
  async decide(actor: Reviewer, id: unknown, decision: unknown) {
    requireThat(
      typeof id === 'string' &&
        /^usr-std-[a-f0-9-]{36}$/.test(id) &&
        (decision === 'approve' || decision === 'reject'),
      400,
      'Select a request and decision.'
    );
    const approve = decision === 'approve';
    const action = approve ? 'Approved student signup' : 'Rejected student signup';
    const auditId = 'aud-' + randomUUID();
    const now = new Date().toISOString();
    if (this.demo) {
      const admin = this.demoAdmin(actor);
      this.prune();
      const entry = this.pending.get(id);
      requireThat(entry?.credential, 409, stale);
      const { email, fullName, username, verifiedAt } = entry;
      const { erp, credentials } = this.demo;
      if (approve) {
        requireThat(
          !erp.users.some(
            (u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username.toLowerCase()
          ) &&
            !this.approved.has(entry.admissionNo.toLowerCase()) &&
            !erp.studentProfiles.some((s) => s.admissionNo.toLowerCase() === entry.admissionNo.toLowerCase()),
          409,
          conflict
        );
        erp.users.push({
          id,
          email,
          fullName,
          username,
          emailVerifiedAt: verifiedAt,
          role: 'Student',
          status: 'Active',
          phone: '',
          lastLoginAt: null,
          createdAt: now,
          updatedAt: now,
        });
        credentials[id] = entry.credential;
        this.approved.set(entry.admissionNo.toLowerCase(), id);
        this.pending.delete(id);
      } else {
        this.pending.set(id, {
          ...entry,
          credential: undefined,
          fullName: '',
          admissionNo: '',
          username: '',
          expires: Date.now() + 86400000,
        });
      }
      erp.auditLogs.unshift({
        id: auditId,
        actorId: admin.id,
        actorName: admin.fullName,
        actorRole: 'Admin',
        action,
        module: 'Users & Accounts',
        targetRef: id,
        details: action,
        createdAt: now,
      });
      return email;
    }
    return transaction(this.database(), async (db) => {
      await db.query('SELECT id FROM public.schools FOR UPDATE');
      const actorName = await authorize(db, actor);
      const result = await db.query(
        'SELECT email FROM public.student_signup_requests WHERE id=$1 AND NOT rejected AND expires_at>clock_timestamp() FOR UPDATE',
        [id]
      );
      requireThat(result.rows.length, 409, stale);
      if (approve) {
        const inserted = await db.query(
          `INSERT INTO public.users(id,email,full_name,username,role,status,email_verified_at)
     SELECT id,email,full_name,username,'Student','Active',verified_at FROM public.student_signup_requests r
     WHERE id=$1 AND NOT EXISTS (SELECT FROM public.student_profiles s WHERE lower(s.admission_no)=lower(r.admission_no))
     ON CONFLICT DO NOTHING RETURNING id`,
          [id]
        );
        requireThat(inserted.rows.length, 409, conflict);
        const reserved = await db.query(
          `INSERT INTO public.student_signup_admissions(user_id,admission_no)
          SELECT id,admission_no FROM public.student_signup_requests WHERE id=$1
          ON CONFLICT DO NOTHING RETURNING user_id`,
          [id]
        );
        requireThat(reserved.rows.length, 409, conflict);
        await db.query(
          `INSERT INTO public.user_credentials(user_id,password_hash,password_salt)
     SELECT id,password_hash,password_salt FROM public.student_signup_requests WHERE id=$1`,
          [id]
        );
        await db.query('DELETE FROM public.student_signup_requests WHERE id=$1', [id]);
      } else {
        await db.query(
          `UPDATE public.student_signup_requests SET rejected=true, full_name='',admission_no='',username='',password_hash=NULL,password_salt=NULL,expires_at=now()+interval '1 day' WHERE id=$1`,
          [id]
        );
      }
      await db.query(
        `INSERT INTO public.audit_logs(id,actor_id,actor_name,actor_role,action,module,target_ref,details)
    VALUES($1,$2,$3,'Admin',$4,'Users & Accounts',$5,$4)`,
        [auditId, actor.id, actorName, action, id]
      );
      return String(result.rows[0].email);
    });
  }
}

async function authorize(db: DatabaseClient, actor: Reviewer) {
  const result = await db.query(
    `SELECT u.full_name FROM public.users u JOIN public.user_permissions p ON p.user_id=u.id
  JOIN public.sessions s ON s.user_id=u.id AND s.role=u.role
  WHERE u.id=$1 AND u.role='Admin' AND u.status='Active' AND p.permission='ALL_MODULES'
  AND s.token_hash=$2 AND s.expires_at>clock_timestamp() FOR SHARE OF u,p,s`,
    [actor.id, actor.sessionHash]
  );
  requireThat(result.rows.length, 403, forbidden);
  return result.rows[0].full_name;
}
