# Iconic Revenue Intelligence — Implementation Audit

**Audit Date:** 2026-12-03  
**Repository:** `https://github.com/harshdeepsingh2005/iconic-revenue-intelligence`  
**Database Scope:** Local SQLite (`prisma/revenue.db`, `23` properties with verified GPS, `5,661` reservations, `423` blocked intervals, `24,393` daily rate snapshots, `24` UK Bank Holidays).

---

## 1. Classification Summary

| Area / Feature | Classification | Evidence & Findings |
| :--- | :--- | :--- |
| **Core Deterministic Pricing Engine** (`src/lib/pricing-engine/engine.ts`, `runner.ts`) | **Complete and verified** | Pure calculation decoupled from UI/OTA payloads; enforces floor/ceiling, max daily % change, manual overrides, exclusions, staleness checks, and rounding. `8` unit tests pass. |
| **PMS Two-Way Bridge & Webhook Verification** (`src/lib/pms-client.ts`, `/api/webhooks/pms`, `/api/integrations/sync-pms`) | **Implemented but unverified** | HMAC-SHA256 webhook verification (`verifyPmsWebhookSignature`) and `dispatchPmsPricingCommand` implemented; live runtime sync is blocked until `PMS_BASE_URL`, `PMS_API_SECRET`, and `PMS_WEBHOOK_SECRET` are configured against running `pms-app`. |
| **Durable PMS Domain Event Inbox** (`src/lib/events/pms-inbox.ts`) | **Implemented but unverified** | Idempotent `eventId` storage, bounded retry backoff, `DeadLetter` transition, and manual replay exist; no unit test covering duplicate webhook delivery or replay yet. |
| **Publishing Queue & Rollback** (`src/lib/publishing/service.ts`) | **Partially implemented** | Distinct lifecycle states (`NeedsReview` -> `Approved` / `EditedAndApproved` -> `Queued` -> `Submitted` -> `Verified` / `Failed`), global Emergency Pause, and rollback jobs implemented; lacks dedicated integration test suite for mismatch/failure/permission checks and lacks live Beds24 E2E verification. |
| **Smoobu 2-Year History Ingestion** (`prisma/backfill.ts`) | **Complete and verified** | Standalone backfill from `./smoobu_export_2_years` populated `23/23` verified GPS coordinates, `5,661` bookings, `423` blocks, and `24,393` daily rate snapshots. |
| **Live Local Demand Intelligence** (`src/lib/demand/geo.ts`, `live-demand.ts`, `features.ts`) | **Partially implemented / Blocked by external credentials** | Verified GPS distance (`haversineKm`), proxy travel times (`haversine_proxy`), curated Cardiff/London POIs (`isProxySignal: true`), and `690` `PropertyDateFeature` rows work locally. Ticketmaster, Google Routes, OpenWeather, and Competitor Rate APIs remain disconnected (`MissingCredential`). |
| **ML Regression, Classification & Horizon Forecasting** (`src/lib/ml/trees.ts`, `pipeline.ts`) | **Requires architectural correction** | GBDT, Random Forest, Ridge, Logistic, and SARIMAX AR(1,7,14) train chronologically (`70/15/15` splits). **Critical issues found:** (1) `trainAndBacktestAllModels` runs `db.forecastRun.deleteMany({})` and `db.modelVersion.deleteMany({})`, destroying model lineage; (2) `optimiseRateConstrained` hardcodes a fixed `-0.85` price elasticity assumption; (3) `ForecastRun` produces portfolio-level horizons without per-property forecast output. |
| **Competitor Monitoring & Market Data** | **Missing / Blocked by external credentials** | No `CompetitorObservation` table or adapter exists; `CompetitorAnalysisView` displays internal bedroom-tier peer benchmarks only (`MARKET_DATA_API_KEY` not set). |
| **Authentication, RBAC & Multi-Tenant SaaS Readiness** | **Missing** | `User`, `Role`, `Organisation`, session authentication, server-side RBAC enforcement, and API rate limiting do not exist in `dynamic_engine`. Mutating endpoints (`/api/recommendations/action`, `/api/rules`, `/api/ml`) accept an unauthenticated `actor` string. |
| **UI / Navigation & Dual Theme Tokens** (`src/app/globals.css`, `src/components/RevenueDashboard.tsx`) | **Requires architectural correction** | 13 ad-hoc sidebar links need reorganisation into the 8 canonical workspaces. `globals.css` canvas/primary/card tokens diverge slightly from the locked Obsidian Meridian (`#0B132B` / `#0F172A` / `#3B82F6`) and Revenue Intelligence Enterprise (`#F5F7FA` / `#17365D` / `#2563EB`) palettes. |
| **ESLint & Migration Discipline** | **Partially implemented** | `npm test`, `tsc --noEmit`, and `next build` pass, but `npm run lint` (`next lint` in Next 16) needs verification and Prisma uses `db push` without committed SQL migration history. |

---

## 2. Prioritised Remediation Plan

1. **Non-destructive Model History & Evidence-Based Elasticity**: Remove `deleteMany` on `ModelVersion`/`ForecastRun` (archive superseded `Active` records instead); implement `src/lib/ml/elasticity.ts` using overlapping `DailyRateSnapshot` + reservation outcomes with explicit `InsufficientEvidence_ConservativeFallback` guard when data/identification is insufficient; add property-level 30d/60d forecasts.
2. **Schema & Security Foundations**: Add `Organisation`, `User`, `Role`, `CompetitorObservation`, `TrainingDataset`, `IntegrationConfig`, and `PropertyDailyPerformance` via additive schema updates; implement HMAC-signed operator session auth + RBAC checks + rate limiting on mutating API routes.
3. **Provider Adapters & Market Separation**: Create clean provider adapter interfaces (`src/lib/providers/`) for Market/Competitor, Events, Weather, and Routing with explicit `Active` / `ProxyFallback` / `Disconnected` provenance; never substitute peer ADR for external competitor data.
4. **Canonical Tokens & 8-Workspace UI Transformation**: Align `globals.css` to exact Obsidian Meridian & Revenue Intelligence Enterprise palettes; reorganise navigation into the 8 required workspaces (`01 Executive Intelligence` through `08 Model Governance & System Control`), including interactive SVG geospatial map and dedicated Scenario Strategy Simulator.
5. **Expanded Automated Verification**: Add tests for min/max bounds, daily change limits, missing/incomplete data, invalid recommendations, RBAC/approval permissions, publishing failures, duplicate webhooks, model rollback, model history preservation, forecast uncertainty/elasticity fallback, and disconnected credentials.

