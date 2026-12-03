# Security Review Summary

Read-only audit performed without accessing Supabase/PostgreSQL or printing secret values.

## Findings

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | HIGH | data/northstar_erp_db.json | 1 | Credential-bearing application data is tracked in Git; the JSON database contains password hash and salt fields. | 10/10 |
| 2 | MEDIUM | server.ts | 2369 | One mutation catch logs an unsanitized error object; PostgreSQL errors are sanitized separately, but arbitrary error text could contain credentials or connection details. | 8/10 |

## Audit Checks

| Check | Result | Evidence |
|---|---|---|
| Supabase credentials server-only | PASS | src/server/database.ts, scripts/import-json-to-postgres.ts |
| No Vite-exposed database/service credentials | PASS | vite.config.ts; no VITE_* database/service-role usage found |
| No hardcoded frontend secrets | PASS | No database URLs or credential-like secrets found in src |
| Sensitive API routes authenticated | PASS | requireAuth at server.ts:525; protected logout, profile, password change, and mutation routes |
| Admin/Teacher/Student permissions server-enforced | PASS | Server role/module checks in server.ts |
| PostgreSQL SSL verification | PASS | src/server/database.ts and scripts/import-json-to-postgres.ts |
| Env/certificate credential exclusions | FAIL | .env and crt/pem files are ignored, but credential-bearing data/northstar_erp_db.json is tracked |
| Sensitive credential logs | NEEDS REVIEW | Most database failures suppress details, but server.ts:2369 logs an unsanitized non-PostgreSQL error object |

## Recommended Follow-Up

- Remove tracked credential-bearing database content from Git history as appropriate and rotate credentials if exposure is not already known to be synthetic.
- Restrict data/backups with repository ignore rules or dedicated secret-safe storage.
- Sanitize or suppress the mutation catch's raw error logging.
