# Hussain High School Portal

See [operations and recovery](docs/OPERATIONS.md) for installation, checks, health probes and backup drills.

## Local demo

Run `npm run dev` and open [the portal](http://127.0.0.1:3002/portal).
Sign in with an existing school account. The local demo reads the JSON file in
`data` (or `SCHOOL_DATA_DIR`) and keeps changes in memory; changes reset when
the server restarts.

Full-access administrators can use **User Accounts** to create or update other
administrator accounts. Each module can be set to **View** or **Manage**;
unselected modules are unavailable. Only a full-access administrator can grant
or change administrator permissions. Access is enforced by the server, and
changing an administrator's permissions closes that account's active sessions.

## School database

Run `npm run dev:school` to use the configured Supabase PostgreSQL database on
port 3001. Production mode also uses PostgreSQL; it does not read or write the
JSON database. Configure `SUPABASE_DATABASE_URL` and the verified Supabase CA
certificate only in the server environment. Database access stays server-side.
Student and teacher reads use scoped SQL snapshots. Administrative reads and
most writes still load broad snapshots. Multi-row saves use transactions. Run `npm run build` before starting
the production server with `NODE_ENV=production` and `npm start`.

## Account email and password recovery

Use `npm run dev` for a local demo on port 3002. The demo displays links
and recovery codes in the portal and sends no mail. Its changes stay in memory.
Keep demo mode local.

School mode requires a mail provider to verify new accounts. Existing accounts
can still sign in. No schema change is needed for databases already running
the portal with signup verification, password recovery and sessions.

1. Set `APP_URL` to the actual HTTPS origin of the portal. For local school
   testing use `http://localhost:3001` and open emailed links on that computer.
2. Set `SMTP_FROM` to the sender email address authorized by your provider.
   Choose one delivery method in the server environment.
   - For SMTP, set `SMTP_URL`. A Gmail example is
     `smtps://YOUR_NAME%40gmail.com:APP_PASSWORD@smtp.gmail.com:465`.
     Use a dedicated Google app password with two-step verification.
     URL-encode credentials and omit spaces in the app password.
   - For Brevo HTTPS, verify the sender, set `BREVO_API_KEY` and leave
     `SMTP_URL` empty. The API key takes precedence if both are set.
     Disable link tracking so the provider preserves URL fragments.
3. Restart the server. Test with an inbox you control. Keep credentials
   out of Git and browser environment variables. Email delivery providers
   receive the destination address and message, including the one-time link.

### Student signup approval

For an existing school, stop **all** old School servers first. Take a backup
and run only `database/student-approval.sql` once in the Supabase SQL editor.
The migration adds two server-only tables with RLS and no browser grants.
If you use a dedicated backend role, give it the required access to those
tables, following the existing school database policy. Update every laptop
and deployment before resuming School mode. Old versions can still activate
accounts without review. Request fresh signup links after upgrading.
For a new installation the tables are included in `database/schema.sql`.
Demo mode keeps requests in memory and simulates delivery locally.

1. Select **Create an account**. Open the email link within 30 minutes.
   Enter the student's name, admission number, username and password.
   Submitting verifies inbox access and queues a request for seven days.
   There is no student login or password recovery until approval.
2. A full-access administrator opens **User Accounts → Student signup requests**.
   Refresh the list or wait up to 30 seconds. Independently check the name,
   admission number and email against trusted school records. If the email
   is missing or different, verify with a guardian via an existing school
   contact before approving. Email ownership alone cannot establish identity.
3. **Approve** grants Student access only and reserves that admission number.
   Enrollment is a separate step under **Add Student** using the same email
   and number. Pending applications do not reserve numbers. **Reject** clears
   the pending credentials and places a 24-hour hold on that address.
   Decisions are audited and trigger a best-effort email after the transaction.
   A mail outage does not undo a decision.

The verification link is single-use. The private inbox stores a salted
scrypt hash while waiting. Expired records cannot be used and are purged
hourly while the server runs or on subsequent submissions. The inbox is
limited to 500 pending and cooldown rows. Signup mail requests are limited
to eight per IP per 15 minutes per server and one per address per minute.
Configure trusted proxy hops correctly and monitor shared campus IPs.
Separate instances need a shared edge limit for deployment-wide throttling.
Review previously active accounts separately. They are not retroactively
disabled. The existing staff invitation process still applies.

For new accounts under **User Accounts**, choose the role and enter the
email, then select **Send verification link**. The recipient must open
the link within 30 minutes and select **Confirm my email**. The same
administrator can then create that account within 30 minutes. Changing the
role or address requires separate confirmation. Update all school servers
together so older versions cannot create accounts without this check.

**Forgot password?** sends a reset link and recovery code to the active
account's profile email. The admin login alias is not a separate mailbox
for recovery. Only the latest code works for 15 minutes. Request a fresh
code after this upgrade. Resetting the password closes existing sessions.
The portal returns a generic acknowledgement regardless of account existence.
If mail is missing, check spam, the provider delivery log, and server logs
for a failed mail request. Wait at least a minute before resending.

Run `npx tsx --test src/server/accountEmail.test.ts` for offline checks.

## Admin credential recovery

### Supabase PostgreSQL recovery

Use the separate interactive recovery command for school mode. Set
`ADMIN_USER_ID` to the ID of the existing active Admin account (it does not
create an account). The command reads the new password twice without echoing
it, then requires you to type `RESET ADMIN <ADMIN_USER_ID>` exactly before it
updates the existing credential row. The update runs in a transaction and
clears pending reset tokens and revokes the selected administrator's sessions.
The recovery role needs DELETE on public.sessions. The account role, permissions
and JSON file stay unchanged.

Run this from an interactive PowerShell terminal. Do not put the password in a
command, argument, or environment variable:

```powershell
$env:ADMIN_USER_ID = '<existing-admin-id>'
npm run admin:recover:postgres
Remove-Item Env:ADMIN_USER_ID
```

Check the displayed Admin ID. Enter the new password twice, then enter the
exact confirmation phrase only if you intend to change that account's
credential. Any other response cancels without changing the database. Keep
`SUPABASE_DATABASE_URL` and its verified CA certificate configured only in the
private server environment.

### Legacy JSON utility

The `admin:recover` utility below updates a legacy JSON database only; it does
not update credentials in PostgreSQL and must not be used for production
accounts. Production password changes and resets use the school portal's
password workflows. The JSON utility is a local, one-time operation; it is not
an API endpoint and does not run when the server starts. Stop the demo server
first.
Set `ADMIN_USER_ID` to the existing Admin account ID, `ADMIN_EMAIL` to a
valid, unique login email (it does not change the account profile email), and
`ADMIN_PASSWORD` to a new password that meets the existing password
requirements. Configure these values in the Git-ignored `.env` file or through
your hosting provider's secret manager. Do not put credentials in command-line
arguments, logs, or committed files.

From the project root, run:

```powershell
npm run admin:recover
```

The command validates the target account and credential link before writing,
creates a timestamped backup of `data/northstar_erp_db.json` (or the file under
`SCHOOL_DATA_DIR`), and updates only the existing credential record. It uses
the application's scrypt password hashing and verifies that ERP data remains
unchanged. It does not create an account or reset credentials automatically.

After successful recovery, remove `ADMIN_PASSWORD` from `.env` and any runtime
secret configuration before restarting the server. Keep `ADMIN_USER_ID` and
`ADMIN_EMAIL` configured if you want to use the configured email as a login
alias; the account's existing email and username remain valid login
identifiers. The password itself is never written to JSON.

## JSON-to-PostgreSQL importer

The importer is a separate, one-time migration utility. The initial import has
already been applied; do not run `db:import:apply` again. The school server does
not invoke the importer. For a read-only source validation only, the dry run is:

```powershell
npm run db:import:dry-run
```

The source is `northstar_erp_db.json` under `SCHOOL_DATA_DIR`, or under the
project's `data` directory when `SCHOOL_DATA_DIR` is unset. The dry run
validates the source, reports its checksum and planned table counts, and does
not connect to PostgreSQL.

To run a database-connected readiness check without importing records, use:

```powershell
npm run db:import:preflight
```

This mode uses `SUPABASE_DATABASE_URL` and the configured verified-CA TLS
settings. It validates the JSON source and reports its per-table counts, then
checks database `CONNECT`, public-schema `USAGE`, table DML and
ownership/`BYPASSRLS` assumptions, the schema and RLS metadata, and whether all
33 destination tables are empty. It performs only connection setup and read
queries; it never begins a write transaction or inserts, updates, deletes, or
imports records. A failed check exits with a non-zero status. This readiness
check is not a replacement for reviewing the source and destination immediately
before a separately approved import.

Only run the apply command after reviewing the dry-run report and preparing an
empty destination with the approved `database/schema.sql`. Provide
`SUPABASE_DATABASE_URL` through a private server-side environment or secret
manager; use a backend database role with the schema's documented privileges.
Never use a browser key or commit the connection string. For example, in
PowerShell, set the placeholder below to the private connection string using
your secret manager, then run:

```powershell
$env:SUPABASE_DATABASE_URL = "<private server-side PostgreSQL connection string>"
npm run db:import:apply
```

The importer refuses a destination if any application table already contains
rows. It preserves source IDs and credential hash/salt values, performs the
import in one transaction, verifies row counts and financial totals, and rolls
back on failure. It does not truncate or overwrite destination records.
Review logs for the result; passwords, hashes, salts, and personal row values
are not included. The importer must be run deliberately once against the
intended empty database; it is not part of application startup.

### Supabase certificate verification

For the Supabase Session Pooler, download the project/server root certificate
from the Supabase Dashboard:

1. Open the project.
2. Open **Database Settings**.
3. Open the **SSL Configuration** section.
4. Download the server root certificate.

Store the downloaded PEM certificate locally at:

```text
certs/supabase-root.crt
```

This path is inside the project but is ignored by Git. You may also keep the
certificate in a deployment secret/certificate store and set:

```powershell
$env:SUPABASE_CA_CERT_PATH = "C:\secure\path\to\supabase-root.crt"
```

The importer requires certificate verification, loads the PEM with
`fs.readFileSync()`, and sets `rejectUnauthorized: true`. It also uses the
Session Pooler hostname as the TLS server name. Never set
`rejectUnauthorized: false` or disable SSL.

Remove `sslmode`, `sslrootcert`, `sslcert`, and `sslkey` from
`SUPABASE_DATABASE_URL`. The importer configures them explicitly and refuses
to start when the CA certificate is missing or unreadable.

### Private backend database role

Create a dedicated PostgreSQL role for the importer and keep its connection
string only in a private server-side secret manager. The role is not an
application/browser role and must not be exposed to client code.

The role requires:

- `CONNECT` on the target database.
- `USAGE` on schema `public`.
- `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on each of the 33 application
  tables in `database/schema.sql`.
- One of:
  - ownership of the application tables, or
  - `BYPASSRLS` for the backend role.

The importer preflight verifies table DML privileges and RLS state. It also
verifies database/schema privileges and whether the current role owns or can
bypass RLS. `anon` and `authenticated` must not receive DML privileges because
these roles are available to browser-facing Supabase paths; granting them
application-table access would bypass the server-only access model. RLS alone
is not a substitute for revoking browser-facing table grants.

`BYPASSRLS` is a powerful privilege: it allows the role to read and write all
RLS-protected rows regardless of policies. Prefer table ownership or a narrowly
scoped, short-lived import role when possible. If `BYPASSRLS` is unavoidable,
restrict the role to the import environment, do not expose its credential, and
remove or rotate the privilege after the controlled import.

The following is a provisioning template with placeholders only. It is
documentation, not a command run by this project:

```sql
-- Replace placeholders before a separate, manual provisioning operation.
-- Never use this template with real passwords or connection strings in files
-- or source control.
CREATE ROLE "<IMPORT_ROLE_NAME>" LOGIN PASSWORD '<IMPORT_PASSWORD_PLACEHOLDER>';

GRANT CONNECT ON DATABASE "<DATABASE_NAME>" TO "<IMPORT_ROLE_NAME>";
GRANT USAGE ON SCHEMA public TO "<IMPORT_ROLE_NAME>";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.schools,
  public.academic_years,
  public.academic_terms,
  public.users,
  public.user_credentials,
  public.user_permissions,
  public.user_module_access,
  public.signup_verifications,
  public.classes,
  public.sections,
  public.subjects,
  public.teacher_profiles,
  public.teacher_assignments,
  public.student_profiles,
  public.enrollment_history,
  public.attendance_records,
  public.attendance_amendments,
  public.assessments,
  public.student_marks,
  public.student_evaluations,
  public.fee_structures,
  public.fee_challans,
  public.challan_items,
  public.cash_handovers,
  public.payments,
  public.cash_handover_payments,
  public.cash_handover_history,
  public.fines,
  public.feedback_submissions,
  public.announcements,
  public.announcement_reads,
  public.notifications,
  public.audit_logs
TO "<IMPORT_ROLE_NAME>";

-- Choose only one of these two ownership/bypass approaches:
-- Option A, preferred: provision/reassign ownership through a controlled
-- database administration workflow.
-- Option B, if ownership is not appropriate:
-- ALTER ROLE "<IMPORT_ROLE_NAME>" BYPASSRLS;

REVOKE ALL ON TABLE
  public.schools,
  public.academic_years,
  public.academic_terms,
  public.users,
  public.user_credentials,
  public.user_permissions,
  public.user_module_access,
  public.signup_verifications,
  public.classes,
  public.sections,
  public.subjects,
  public.teacher_profiles,
  public.teacher_assignments,
  public.student_profiles,
  public.enrollment_history,
  public.attendance_records,
  public.attendance_amendments,
  public.assessments,
  public.student_marks,
  public.student_evaluations,
  public.fee_structures,
  public.fee_challans,
  public.challan_items,
  public.cash_handovers,
  public.payments,
  public.cash_handover_payments,
  public.cash_handover_history,
  public.fines,
  public.feedback_submissions,
  public.announcements,
  public.announcement_reads,
  public.notifications,
  public.audit_logs
FROM PUBLIC, anon, authenticated;
```

Verify provisioning through metadata queries run manually by an authorized
database administrator, without printing credentials or row contents. At
minimum, verify:

```sql
-- Run as the authorized administrator; placeholders identify this role only.
SELECT rolname, rolsuper, rolbypassrls
FROM pg_roles
WHERE rolname = '<IMPORT_ROLE_NAME>';

SELECT c.relname,
       pg_get_userbyid(c.relowner) AS table_owner,
       has_table_privilege('<IMPORT_ROLE_NAME>', c.oid, 'SELECT')
       AND has_table_privilege('<IMPORT_ROLE_NAME>', c.oid, 'INSERT')
       AND has_table_privilege('<IMPORT_ROLE_NAME>', c.oid, 'UPDATE')
       AND has_table_privilege('<IMPORT_ROLE_NAME>', c.oid, 'DELETE')
       AS has_required_dml
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
ORDER BY c.relname;

SELECT has_database_privilege('<IMPORT_ROLE_NAME>', current_database(), 'CONNECT')
       AS can_connect,
       has_schema_privilege('<IMPORT_ROLE_NAME>', 'public', 'USAGE')
       AS can_use_public;

SELECT c.relname,
       has_table_privilege('anon', c.oid, 'SELECT') OR
       has_table_privilege('anon', c.oid, 'INSERT') OR
       has_table_privilege('anon', c.oid, 'UPDATE') OR
       has_table_privilege('anon', c.oid, 'DELETE') AS anon_has_dml,
       has_table_privilege('authenticated', c.oid, 'SELECT') OR
       has_table_privilege('authenticated', c.oid, 'INSERT') OR
       has_table_privilege('authenticated', c.oid, 'UPDATE') OR
       has_table_privilege('authenticated', c.oid, 'DELETE') AS authenticated_has_dml
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;
```
