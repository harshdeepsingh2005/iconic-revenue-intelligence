# Iconic Revenue Intelligence

Proprietary dynamic pricing and revenue intelligence platform built for **Iconic Spaces Cardiff Ltd.**

## Architecture Overview
- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Database:** Prisma ORM + SQLite (`prisma/revenue.db`, PostgreSQL migration path documented)
- **Operational Source of Truth:** Iconic PMS (properties, reservations, availability, publishing commands)
- **Workspaces (8):**
  1. `01 · Executive Intelligence` — Portfolio KPIs, pace, occupancy, ADR, RevPAR, alerts
  2. `02 · Pricing Command` — Nightly rate calendar, recommendations queue, factor breakdown, manual overrides, approvals
  3. `03 · Market & Demand` — Interactive GPS property/POI map, bank holidays, empirical event impact, competitor monitor
  4. `04 · Predictive ML` — Chronological ADR/Cancellation/Occupancy models, Ridge-AR forecasts, price elasticity status
  5. `05 · Strategy & Sim` — 7-strategy projected revenue/occupancy simulator
  6. `06 · Portfolio & Assets` — 23-property performance matrix, channel mix, CSV export
  7. `07 · Automation & Dist.` — Property floor/ceiling rules, integration status, PMS inbox & publishing queue
  8. `08 · Governance & Control` — Model registry, shadow evaluation, RBAC session management, audit trail
- **Themes:** `Obsidian Meridian` (Dark) & `Revenue Intelligence Enterprise` (Light)

## Quick Start (Local Development)
```bash
npm install
cp .env.example .env
npx prisma generate
npm run db:migrate:deploy
npm run dev
```
Open `http://localhost:3002`.

## Verification Commands
```bash
npm test              # Vitest suite (28/28 tests)
npm run lint          # TypeScript check (tsc --noEmit)
npx prisma validate   # Prisma schema check
npm run build         # Production Next.js build
```

## Documentation Index
- [User Guide](docs/USER_GUIDE.md)
- [Admin Guide](docs/ADMIN_GUIDE.md)
- [Integration Setup](docs/INTEGRATION_SETUP.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Backup & Recovery](docs/BACKUP_AND_RECOVERY.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
- [Implementation Audit](docs/IMPLEMENTATION_AUDIT.md)
