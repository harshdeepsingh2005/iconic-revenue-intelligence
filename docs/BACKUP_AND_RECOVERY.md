# Backup & Recovery Guide

## SQLite (`prisma/revenue.db`)
### Online Backup (Safe While Running)
```bash
sqlite3 prisma/revenue.db ".backup 'backups/revenue-$(date +%F-%H%M).db'"
```
Verify backup integrity:
```bash
sqlite3 backups/revenue-latest.db "PRAGMA integrity_check;"
```

### Restore Procedure
1. Stop the Next.js server (`npm run start` / process manager).
2. Preserve current DB: `cp prisma/revenue.db prisma/revenue.db.pre-restore`.
3. Copy verified backup: `cp backups/revenue-YYYY-MM-DD.db prisma/revenue.db`.
4. Run `npx prisma validate` and `npm run db:migrate:deploy`.
5. Restart server and verify `GET /api/health` returns `200`.

## PostgreSQL (Future Migration Target)
- Logical dump: `pg_dump "$DATABASE_URL" -Fc -f backups/iconic-rev-$(date +%F).dump`
- Restore: `pg_restore --clean --if-exists -d "$DATABASE_URL" backups/iconic-rev-YYYY-MM-DD.dump`
