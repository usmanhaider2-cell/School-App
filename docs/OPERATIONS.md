# School ERP operations

## Install and check

Use Node 24 and a clean checkout of the patched project. Stop the local dev server before installing on Windows. The lockfile and package manifest belong together. The TypeScript runner and build tools are installed with development dependencies.

```powershell
npm ci --include=dev
npm run lint
npm test
npm run build
npm run check:build
npm audit
```

The tests use fixtures and do not require school credentials. The asset check requires a completed production build. For a local demo run `npm run dev` on port 3002 with a separate synthetic data directory. Never point it at a real school data export. Use a disposable database for integration and recovery drills. The database importer and write verification scripts can change data.

## Server configuration

The build command is `npm ci --include=dev && npm run build && npm run check:build`. Keep tsx and Vite available at runtime. Use `npm start` with NODE_ENV set to production. Keep the private database URL, verified Supabase CA file and account mail credentials on the server. Use HTTPS for APP_URL. Only enable TRUST_PROXY_HOPS=1 after confirming every incoming request passes through exactly one trusted proxy that overwrites forwarded headers. With it disabled a shared proxy IP can cause unrelated users to share a limit. Test requests and rate limits in staging behind the actual proxy.

Use one backend instance per school and a separate database per school. This build expects a singleton settings row. There is no multi-school tenant isolation inside one database. Keep a single writer until cross-instance load, financial consistency and shared throttling are verified. The write queue is local to the process. The response timeout on the client does not prove a save failed. Check the record before submitting again.

The schema file is for a fresh database only. Do not re-run it on an existing school. The portal already required public.sessions. A provisioned school should check that its backend can access that table and that browser roles cannot. Inspect metadata with an authorized database administrator. Never grant the frontend a database password. A read-only starting check follows.

```sql
SELECT c.relname, c.relrowsecurity,
       has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS anon_access,
       has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS client_access
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname='public' AND c.relkind='r'
ORDER BY c.relname;
```

Expect RLS enabled and no browser DML for all application tables. Review policies and privileges separately. Administrator recovery now deletes the affected sessions within the same transaction. Verify DELETE permission on public.sessions for that private role before relying on recovery. If the operation fails, investigate the transaction without printing any secrets.

## Availability and incident response

* Use GET /health/ready for routing and deployment health. Expect 200 when a single school row and the session relation are accessible. A temporary failure returns 503 with Retry-After. GET /health/live checks the process alone. Neither check verifies actual mail delivery or every write permission.
* Monitor the public HTTPS login page and readiness from outside the host every minute. Alert after two consecutive failed probes. Track the time from first failure to recovery, API 5xx ratio, p95 latency, pool exhaustion, memory, slow writes and backup age. Protect logs and omit authorization headers, cookies, bodies, URLs containing tokens and school records.
* Monthly availability = 100 × (minutes in month − unavailable minutes) / minutes in month. 99.5% allows 216 minutes of downtime in 30 days. Record unknown periods separately. Keep a full month of evidence and review incident causes.
* During an outage distinguish a live process with a failing database from an unreachable server. Inspect provider health, pool capacity, the last deploy and TLS settings. Restore connectivity and confirm readiness, one authorized login and a read. Avoid automatically replaying payments or changing SSL verification.
* Stage changes with a separate database, confirm tests and backup, then deploy a compatible version using the host's readiness gate and graceful SIGTERM. If a release fails, roll back the application to the known good build while preserving records. No database migration is required for an already provisioned installation. Single-instance restarts or a sleeping plan can interrupt service. Do not claim zero downtime.

## Backup and restore drill

The following is a proposed operational policy. Confirm the school's retention and recovery objectives, data location and Supabase plan. Check automated backups, PITR entitlement and actual retention in the provider account. Schedule and monitor an encrypted off-site backup at least daily if approved, plus pre-release snapshots. Restrict access, rotate encryption keys separately and test a restore monthly. A daily backup alone can lose a day of updates. Reconcile recent payments with office receipts after any recovery.

For an isolated PostgreSQL exercise use a private encrypted directory, matching PostgreSQL client tools and preconfigured libpq services with verified TLS and credentials in private credential storage. Use different, restricted credentials for the source and disposable destination. The restore operator must have no production write privileges. Never put connection strings in the terminal or patch. Use a new empty isolated target with the required roles. The following PowerShell example uses service names to be configured locally.

```powershell
$archive = Join-Path $env:SCHOOL_ENCRYPTED_BACKUP_DIR ("school-" + (Get-Date -Format yyyyMMdd-HHmmss) + ".dump")
pg_dump --dbname=service=school_backup --format=custom --no-owner --exclude-table-data=public.sessions --exclude-table-data=public.signup_verifications --file=$archive
if ($LASTEXITCODE -ne 0) { throw "Backup failed" }
pg_restore --list $archive | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Backup manifest failed" }
Get-FileHash $archive -Algorithm SHA256
```

A custom dump is not encrypted by itself. Protect the archive and its checksum separately. Supabase-managed schemas, extensions, grants, roles, authentication and storage objects require provider-specific handling. Use the provider's supported recovery procedure on a separate project and verify scope before any provider restore. The lab exercised application tables on local PostgreSQL only.

Before restoring, confirm the destination identity independently. Use the following command only on a separate disposable PostgreSQL database. Never add --clean or use a production target.

```powershell
pg_restore --dbname=service=isolated_drill --exit-on-error --single-transaction --no-owner $archive
if ($LASTEXITCODE -ne 0) { throw "Restore failed" }
```

With the target offline, invalidate sessions, outstanding signup links and password recovery codes before allowing users in. Review account changes since the snapshot and rotate affected credentials. Verify RLS, owners, grants, row counts, content checks, marks, attendance and payment balances against the snapshot. Verify all three roles in isolation with outbound mail disabled. Record elapsed recovery time, timestamp of restored data, gaps and the decision maker. Do not replace live data as part of a drill.

## Live portal updates

Users on the same Express service receive automatic updates by default. No database migration, browser database credentials or additional package is required. Restart Express after applying the patch and reload existing tabs once.

* For two laptops running separate School servers against the same database, set `SCHOOL_SHARED_SYNC=1` in each server environment and restart both. The optional monitor reads aggregate PostgreSQL write counters every four seconds while someone is connected. It can trigger extra reads, miss a change or lag behind commits. Session and signup verification tables are excluded. Separate demo servers do not share data.
* Keep HTTP response streaming enabled for `GET /api/live`. Forward Authorization, disable proxy buffering and compression on that route, and allow more than 35 seconds of idle time. Never put a token in the URL. A pending request in the browser network panel is normal. The fixed bytes indicate a heartbeat or a request to refresh. Timing can reveal activity. No names, record IDs, actions or record data travel in the stream.
* Each visible client fetches its own authorized snapshot via `/api/auth/me`. Updates are coalesced and reads that race a local save are retried. Reconnection and a 60-second fallback help recover missed changes. Hidden tabs catch up upon return. For closed tabs there is no background delivery. Clients can temporarily display old data during outages.
* A stream reauthenticates by reconnecting roughly every five minutes. Four simultaneous streams per session and 2,000 per process are upper bounds, not capacity estimates. At scale, test peak fan-out, database pool wait times and proxy connection limits. Most writes refresh all visible sessions. Keep one production writer unless independent writers have been tested for concurrent edits.
* Live refresh does not merge concurrent edits. Coordinate edits to the same attendance sheet or assessment. For a timetable conflict, copy any unsaved values and reopen the editor before retrying.
* In isolated demo mode, open separate browser profiles for two admins, a teacher and students in different sections. Save a draft, verify its privacy, publish, check section visibility, disconnect and reconnect one browser and verify logout. Use synthetic records only.

## Phase 1 save protocol

Deploy the matching client and server together. Stop older writers on all laptops, restart School mode and reload open portal tabs before editing. No schema, package or environment change is needed. Keep the production single-writer recommendation above. Older clients may receive HTTP 409 until reloaded.

* School clients opt into compact saves for classes, sections, subjects, attendance, marks, notifications and finance. The server selects dependencies, validates permissions, commits and projects results through the usual role filter. Only the returned records are merged. Finance replaces the five authorized balance collections together. Login, live refresh and other actions still use snapshots. Demo returns the full authorized state.
* Attendance and marks carry the original sheet version, including enrollment. A conflicting edit is rejected, even if the two editors changed different rows of that sheet. Copy unsaved edits before refreshing and review the latest version. Profile and school settings forms check their original update timestamp. Do not retry conflicts automatically.
* PostgreSQL also checks overlapping writes under the school lock. A concurrent finance change can conservatively reject a separate collection. Check the balance and receipt history before retrying. Keep separate applications writing directly to the database disabled.
* After four seconds a pending save displays a reminder. A repeated identical audited save in the same tab can reuse its submission ID if the response was lost. The audit primary key rejects a duplicate transaction. This does not survive a page reload or cover every action. Always verify an uncertain payment first. No automatic replay or offline storage is enabled.
* To verify safely, use an isolated test database. Open the same attendance date in two independent sessions. Edit a note in B, then save a different status in A. B should retain the typed note and display a conflict. A save from B should return 409. Refresh B, review, edit and save again. Repeat with marks. Also verify an unrelated section can save normally.

For performance measurements, compare the same seeded test database and server settings. Measure HTTP latency including queue and response transfer separately from the time another browser takes to refresh. Exercise real writes on fresh targets, warm up once, use four sessions, and report median and p95. Keep test records out of School production.
