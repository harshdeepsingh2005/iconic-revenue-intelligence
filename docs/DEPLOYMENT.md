# Deployment Guide — Iconic Spaces Production

## 1. Environment Variables
Copy `.env.example` to `.env` and populate all production values:
- `NODE_ENV="production"`
- `SESSION_SECRET`: >= 32 random characters (`openssl rand -hex 32`). Application fails closed if missing or weak.
- `ENFORCE_AUTH="true"` (automatically enforced in production).
- `TRUST_PROXY="true"` if deployed behind NGINX, Cloudflare, or Vercel.
- `NEXT_PUBLIC_APP_URL`: Canonical HTTPS origin for CSRF checks.
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`: Required for distributed rate limiting; if configured and unreachable in production, sensitive mutations fail closed (`429`).

## 2. Database & Migrations
- Committed baseline migration: `prisma/migrations/0001_multi_tenant_isolation_and_governance/migration.sql`.
- Apply migrations in production with:
  ```bash
  npx prisma generate
  npm run db:migrate:deploy
  ```
- Do **not** use `prisma db push` in production.

## 3. Build, Start & Health Check
```bash
npm run build
npm run start
```
- Health endpoint: `GET /api/health` returns `200 { status: "ok", db: "connected", ... }` (or `503` if DB is unreachable).
- Handover Checklist:
  - [ ] `SESSION_SECRET` >= 32 chars set
  - [ ] `PMS_BASE_URL`, `PMS_API_SECRET`, `PMS_WEBHOOK_SECRET` configured & tested
  - [ ] Initial `Admin` account created (dev seeding is automatically disabled in production)
  - [ ] `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` configured
  - [ ] Automated daily backup of `prisma/revenue.db` (or PostgreSQL) scheduled
