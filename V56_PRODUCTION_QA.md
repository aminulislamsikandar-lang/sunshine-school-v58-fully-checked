# V56 — Full Production QA + Security + Backup/Recovery

V56 extends V55 with zero-cost production readiness diagnostics, security checks, SQLite backup creation with SHA-256 verification, backup listing/cleanup, and protected admin diagnostics.

## New public diagnostics
- `GET /api/system/v56/production-readiness`
- `GET /api/system/v56/security`

## New admin diagnostics
- `GET /api/admin/system/v56/production-readiness`
- `GET /api/admin/system/v56/performance`
- `POST /api/admin/system/v56/security-test`
- `POST /api/admin/system/v56/backup`
- `GET /api/admin/system/v56/backups`
- `POST /api/admin/system/v56/backups/:name/verify`
- `POST /api/admin/system/v56/backups/cleanup`

Backups are SQLite binary files with a JSON metadata sidecar and SHA-256 checksum. No paid service is required. Restore is intentionally not exposed as an HTTP endpoint in V56 to avoid destructive remote operations; validated backup files can be restored offline with the production runbook.
