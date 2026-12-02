# Production Deployment Guide

**Status:** Ready for Production Configuration (SQLite Baseline Committed; PostgreSQL Target Documented)

## 1. Environment Configuration
Copy `.env.example` to `.env` (or configure platform secrets) and set:
- `NODE_ENV="production"`
- `SESSION_SECRET`: >= 32 random bytes (`openssl rand -hex 32`). Application fails closed if missing or weak.
- `ENFORCE_AUTH="true"` (automatically enforced in `NODE_ENV=production`)
- `TRUST_PROXY="true"` (only when behind Vercel/Cloudflare/NGINX setting `X-Forwarded-For`)
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` for distributed rate limiting
- `PMS_BASE_URL`, `PMS_API_SECRET`, `PMS_WEBHOOK_SECRET` for Iconic PMS bridge

## 2. Database & Migrations
- Committed baseline migration: `prisma/migrations/0001_multi_tenant_isolation_and_governance/migration.sql`.
- SQLite non-destructive schema updates were tested against a copy of `prisma/revenue.db` before applying (`prisma db push --accept-data-loss=false`), preserving all 23 properties and 5,661 reservations.
- For PostgreSQL deployment, update `datasource db { provider = "postgresql" }` in `prisma/schema.prisma`, regenerate initial PostgreSQL migration, and run `npm run db:migrate:deploy` (`prisma migrate deploy`).

## 3. Build & Verification Commands
- `npm run lint` -> runs `tsc --noEmit` (fixed Next.js 16 removal of `next lint`)
- `npm test` -> runs Vitest suite (`20/20` tests passing)
- `npx prisma validate` -> validates schema
- `npm run build` -> Next.js 16.4.6 Turbopack production build (`11/11` routes)
