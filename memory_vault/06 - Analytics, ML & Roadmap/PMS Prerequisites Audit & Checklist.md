---
tags:
  - audit
  - prerequisites
  - confirmed
  - open-question
  - domain/roadmap
audited_repos:
  - /Users/harsheeepsingh/Antigravity/pms
  - /Users/harsheeepsingh/Antigravity/property_project
updated: 2026-12-02
---

# PMS Prerequisites Audit & Implementation Checklist

> [!info] Live Audit Completed (`2026-12-02`)
> Audited `/Users/harsheeepsingh/Antigravity/pms` (`pms-app`, `prisma/dev.db`, `csv_exports`, `audit/`) and `/Users/harsheeepsingh/Antigravity/property_project` (`smoobu_export_2_years/`, `src/app/api/`).

## Architectural Rule (`#confirmed`)

- **Iconic PMS (`pms-app`) remains the primary source of truth.**
- **Revenue Intelligence must consume PMS data AND send authorised pricing commands back through the PMS** — never bypass PMS to push directly to Beds24/OTAs or Smoobu.
- **Do not duplicate existing PMS functionality** (properties, reservations, availability/blocked dates, guest CRM, RBAC, Beds24 transport, direct-website sync).

---

## 1. What Already Exists vs. What Is Missing (10 Prerequisite Areas)

### 1. PMS Integration (`pms-app`)
- **Exists**:
  - Next.js `16.2.10` App Router + React `19.2.4` + TypeScript `5` + Prisma `5.22.0` (`SQLite` locally in `prisma/dev.db`; Cloudflare D1 `pms-db` via `@prisma/adapter-d1` in `wrangler.jsonc`).
  - Core Prisma models: `Property` (`23` active published properties, `prop_smoobu_*`, `GBP`, `baseRate` £99–£414 avg £221.96, `weekendRate` populated on all 23), `Reservation` (`5,206`), `BlockedDate` (`209`), `Guest` (`4,892`), `Payment` (`22`), `AuditLog` (`115`), `SyncLog`, `SystemSetting` (`64`), `UpsellOpportunity`.
  - Existing internal REST APIs: `/api/properties`, `/api/reservations`, `/api/blocked-dates`, `/api/integrations/iconicspaces/{catalog,rates,availability,bookings}` (authenticated read/booking bridge).
  - Existing `/pricing` Desk (`src/app/pricing/actions.ts`), `/analytics` (`src/app/analytics/actions.ts`), and `/reservations/upsells` (`src/lib/revenue-optimization.ts`).
- **Missing / Gaps**:
  - **No `Unit / Room` child model** (`Property` is 1:1 with unit; if any property has multiple independently priced units, schema needs unit support or explicit confirmation).
  - **No authenticated inbound pricing-command API** in `pms-app` (e.g., `POST /api/integrations/revenue/commands` or `/api/pricing/...`) for Revenue Intelligence to submit approved rate/restriction updates.
  - Pricing overrides (`rate_overrides_{propertyId}`) and min-stays (`property_min_stay_{propertyId}`) are currently stored as **unindexed JSON blobs inside `SystemSetting`**, not structured relational tables.
  - Legacy `pricelabs` mock sync & hardcoded fallback keys in `src/app/settings/actions.ts` (`syncPriceLabsNowAction`) and `SettingsWorkspaceClient.tsx` need removal/scrubbing; `property_project/src/app/api/rates/update/route.ts` still posts directly to Smoobu (legacy bypass).

### 2. Historical Datasets
- **Exists**:
  - `pms-app/prisma/dev.db`: `5,206` reservations (`checkInDate` `2025-02-27` to `2027-12-29`: `2,906` CheckedOut, `2,194` Cancelled, `105` Confirmed, `1` CheckedIn; Booking.com `3,159`, Airbnb `1,948`, VRBO `61`, Direct `38`), `209` blocked dates, `23` properties.
  - `property_project/smoobu_export_2_years/`: lossless `raw_json/` + `csv_tables/` with **`5,479` reservation records** (`2,815` reservation, `2,302` cancellation, `362` modification of booking; `2025-02-27` to `2027-12-29`), **`23` apartments**, **`5,241` guests**, **`500` message threads**, and **`rates_calendar.json` (1.28 MB daily pricing & availability matrix across all 23 properties)**!
- **Missing / Gaps**:
  - **No `ReservationStatusHistory` table** in `pms-app` (`status` is overwritten in place, losing exact cancellation timestamps unless recovered from Smoobu `modified_at` in `smoobu_export_2_years`).
  - **No historical daily rate/availability snapshot table** in `pms-app` (must ingest/backfill from `smoobu_export_2_years/raw_json/rates_calendar.json` and start daily snapshotting).
  - `Payment` table in `dev.db` only has `22` rows (financial truth sits in `Reservation.totalAmount` / Smoobu `price`, `city_tax`, `commission_included`, `prepayment`, `deposit`).
  - Check-in history starts `2025-02-27` (~21 months of historical check-ins + forward bookings through `2027-12-29`) — confirm whether earlier pre-Feb 2025 data exists or if this is the full baseline.
  - Business definitions for cleaning fees, taxes, refunds, and block types in KPIs remain unagreed (`property_project` `PROJECT_CONTEXT.md` also notes removing cleaning/Iconic fees on the website checkout flow).

### 3. Webhooks & Event Tracking
- **Exists**:
  - Inbound PMS webhooks: `/api/webhooks/beds24` (timing-safe token auth) and `/api/webhooks/stripe` (signature-verified).
  - Outbound PMS helper `notifyIconicSpacesSync(event, propertyIds)` (`src/lib/iconicspaces/sync.ts`) already wired into mutations for: `reservation.updated`, `availability.updated`, `property.updated`, `rates.updated`, `full_sync`.
- **Missing / Gaps**:
  - `notifyIconicSpacesSync` currently pushes **only** to `ICONICSPACES_WEBSITE_URL/api/pms-sync` — there is **no multi-subscriber webhook registry, retry queue, HMAC-signed delivery, or event emission for Revenue Intelligence**.
  - `reservation.updated` does not distinguish `created` vs `modified` vs `cancelled`, nor emit previous-vs-new diffs; `channel.sync.completed` / `channel.sync.failed` events do not exist as webhooks.

### 4. External Data Sources
- **Exists**: Evaluation criteria in `04_DATA_MODEL_AND_INTEGRATIONS.md`.
- **Missing**: **Zero external providers configured or selected** for competitor pricing, competitor availability, Cardiff events, UK bank holidays, weather, or tourism-demand data.

### 5. Beds24 & OTA APIs
- **Exists**:
  - `Beds24Client` (`src/lib/beds24/client.ts`) + `Beds24SyncService` (`src/lib/beds24/sync.ts`) implement Beds24 API v2 (`/authentication/setup`, `/authentication/token`, `/bookings`, `/properties`, `/inventory/rooms/calendar` `POST` for `price1`, `minStay`, `numAvail`).
  - Channel markup config type exists in `src/app/pricing/types.ts` (`airbnbMarkupPercent`, `bookingComMarkupPercent`, `vrboMarkupPercent`, `directDiscountPercent`).
- **Missing / Gaps**:
  - **`beds24_config` does NOT exist in `SystemSetting` in `prisma/dev.db`** (verified all 64 keys — no `beds24_config`, `dynamic_pricing_rules`, or `channel_markups` rows saved).
  - **No read-back verification** (`GET /inventory/rooms/calendar`) after `POST /inventory/rooms/calendar` — PMS cannot distinguish `Submitted` vs `Verified`.
  - `Beds24SyncService.syncBookingToPMS` falls back to `prisma.property.findFirst()` on unmapped bookings (must be removed — fail explicitly instead of mis-mapping).
  - `ChannelMarkupConfig` in `pricing/actions.ts` is saved but not consistently applied per OTA channel in `Beds24Client.updateCalendar` (which only passes `price1`).
  - No Beds24 sandbox/test listing verified yet; `audit/PRODUCTION_READINESS.md` flags Beds24 webhook secret alignment as still pending.

### 6. Database & Data Pipeline
- **Exists**: Prisma + SQLite/D1 (`pms-app`) and `smoobu_export_2_years` raw files. Note: `src/lib/db.ts` executes `$transaction(fn)` sequentially on Cloudflare D1 (not atomic SQL transactions).
- **Missing**: Dedicated Revenue Intelligence schema/storage for `DailyRateSnapshot`, `BookingPaceSnapshot`, `DailyMarketObservation`, `LocalEvent`, `PricingRecommendation`, `RecommendationExplanation`, `Approval`, `PublishingJob`, `PublishingAttempt`, `ChannelRateSnapshot`, `ReservationStatusHistory`, `ForecastRun`, `ModelVersion`, `DataQualityRecord`, and scheduled ingestion/snapshot pipelines.

### 7. Pricing & ML Requirements
- **Exists**:
  - `applyDynamicPricingRulesAction` in `pms-app/src/app/pricing/actions.ts` (naive 60-day rule: `-10%` `<=3d`, `+20%` `>=30d`, `weekendMultiplier: 1.25`, `minFloorRate: 45`).
  - `analytics/actions.ts` (basic descriptive KPIs: gross revenue, ADR, occupancy, RevPAR).
- **Missing**:
  - Proprietary multi-factor engine (`03_PRICING_ENGINE_SPECIFICATION.md`) with explainable traces and versioning.
  - Demand forecasting, occupancy prediction, **cancellation prediction** (critical given **2,194 / 5,206 = 42.1%** historical cancellations in `dev.db`!), and seasonal pricing calibration.

### 8. Business Rules
- **Exists**: Per-property `baseRate` (£99–£414), `weekendRate`, `cleaningFee`, `petFee`, `securityDeposit`, `taxRate` on `Property`; `property_min_stay_*` in `SystemSetting`.
- **Missing**: Per-property **maximum price ceilings (`P_max`)**, **maximum price-change % limits per run**, rounding rules, excluded dates, seasonal curves, and stakeholder sign-off on precedence order.

### 9. Approval & Automation
- **Exists**: `UpsellOpportunity` (`PendingReview`, `Approved`, `Rejected`) for overlapping-booking upsells only (`src/lib/revenue-optimization.ts`), plus basic `AuditLog`.
- **Missing**:
  - **Pricing Desk actions currently bypass approval** — edits immediately overwrite `SystemSetting` and push straight to Beds24!
  - Missing 8-state recommendation lifecycle (`Recommended` -> `Approved` -> `Queued` -> `Submitted` -> `Accepted` -> `Verified` / `Failed` / `Unknown`), auto-approval policy gates, emergency pause/kill switches, and **automated rate rollback** via PMS.

### 10. Infrastructure & Security
- **Exists**:
  - PMS RBAC (`Role`, `Permission`, 14 `ModuleName`s including `pricing` & `analytics` in `src/lib/permissions.ts`), JWT Bearer auth (`jose`), Zod validation, `AuditLog`, Cloudflare Workers + D1 + R2 deployment config (`wrangler.jsonc`), and `pms/audit/PRODUCTION_READINESS.md` (`CONDITIONAL GO`, 41 tests passing, 0 TS errors).
- **Missing**:
  - 5 open PMS deployment conditions (`wrangler` secrets, Cloudflare WAF rate limiting, private R2 check, Beds24 webhook secret alignment, D1 backup).
  - Revenue Intelligence backend service/workers/queues, event consumer, monitoring/alerting, secrets manager, backup schedule, and hardcoded legacy key cleanup in `pms-app/src/app/settings/actions.ts` & `SettingsWorkspaceClient.tsx`.

---

## 2. Pre-Build Implementation Checklist (Ordered Gates)

### Gate 1 — PMS Hygiene & Beds24 Verification (Fix Prerequisites in `pms-app` & `property_project`)
- [x] Keep PriceLabs active in `pms-app` as **transitional pricing infrastructure** until Iconic Revenue Intelligence cutover (while sourcing fallback API keys from `PRICELABS_API_KEY` / `BEDS24_API_KEY` env vars rather than hardcoded source literals — restored `2026-12-02`).
- [x] Remove/disable legacy direct Smoobu rate-write endpoint (`property_project/src/app/api/rates/update/route.ts` returns `410 Gone` — completed `2026-12-02`).
- [ ] Configure & verify live `beds24_config` in PMS (`propertyMappings` for all 23 properties, Airbnb/Booking.com/Vrbo channel parity, rate limits, and sandbox/test room).
- [x] Remove `prisma.property.findFirst()` silent fallback in `Beds24SyncService.syncBookingToPMS` (`2026-12-02`).
- [ ] Complete the 5 pre-deploy conditions in `pms/audit/PRODUCTION_READINESS.md`.

### Gate 2 — Two-Way PMS Integration Contract (Source-of-Truth Boundary)
- [x] Define & implement PMS -> Revenue Intelligence read/event contract (`2026-12-02`):
  - `GET /api/integrations/revenue/snapshot` (`pms-app/src/app/api/integrations/revenue/snapshot/route.ts`)
  - Signed outbound HMAC-SHA256 webhooks via `notifyRevenueEngineEvent` wired into `notifyIconicSpacesSync` (`pms-app/src/lib/revenue-bridge/index.ts`)
- [x] Define & implement Revenue Intelligence -> PMS **idempotent pricing-command API** (`2026-12-02`):
  - `POST /api/integrations/revenue/commands` + `GET/PUT /api/integrations/revenue/config`
  - Bounds validation, idempotency replay, emergency pause & `autoPublishEnabled` (default `false`) guards, previous-rate rollback snapshot, `AuditLog`, Beds24 `updateCalendar` + `verifyCalendarRates` read-back (`GET /inventory/rooms/calendar`)

### Gate 3 — Historical Data Backfill & External Data Feeds
- [x] Backfill canonical Revenue Intelligence tables (`prisma/revenue.db`) from `pms-app/prisma/dev.db` + `property_project/smoobu_export_2_years/` (`23` properties, `5,206` reservations with Smoobu `bookedAt`/`cancelledAt` timestamps, `209` blocked dates, `23,864` daily rate snapshots — completed `2026-12-02`).
- [ ] Agree formal KPI rules (cleaning fees, taxes, refunds, cancellations, block types) and verify whether any pre-Feb 2025 history exists.
- [x] Select/connect V1 external feeds & defer paid providers (`2026-12-02`): **UK (England & Wales) Bank Holidays 2025–2027** (`24` dates) active; paid competitor/weather/Cardiff-events APIs explicitly deferred to Phase 2+.

### Gate 4 — Business Rules, Approval & Infra Stack Lock
- [ ] Agree & calibrate per-property `baseRate`, `P_min` floor, `P_max` ceiling, weekend premiums, seasonal rules, max % change per run, rounding, and override precedence (`PricingPolicyConfig` currently seeded with uncalibrated baseline bounds).
- [x] Confirm Revenue Intelligence stack (`Next.js + TypeScript + Prisma`, Python ML in Phase 7) and reconcile dark/light UI tokens in `src/app/globals.css` (`2026-12-02`).
- [x] Implement rollback workflow (`ROLLBACK_RATES`), global emergency pause, and safe auto-approval bounds (`autoPublishEnabled: false` default) (`2026-12-02`). *Open*: document in-flight job behaviour during emergency pause & add operator auth/RBAC on `dynamic_engine` routes before multi-user hosting.

### Gate 5 — Phased Build (`dynamic_engine`)
- [x] Phase A: Data backfill pipeline + `DailyRateSnapshot` + real portfolio/lead-time/DOW analytics (`2026-12-02`).
- [x] Phase B: Deterministic V1 pricing engine + Rule Simulator + explainability + Vitest unit tests (`8/8` passing, `2026-12-02`).
- [x] Phase C: Approval workflow + PMS pricing-command dispatch + Beds24 read-back verification (`pms-app`) + rollback (`2026-12-02`). *Pending live E2E*: connect `.env` secrets & test against a sandbox Beds24 listing.
- [x] Phase D: Full revamped UI (**Obsidian Meridian** dark + **Revenue Intelligence Enterprise** light) across Overview, Properties, 28-Day Calendar, Dynamic Pricing, Analytics/Reports, Rules, Integrations, and Publishing & Audit (`2026-12-02`).
- [ ] Phase E: Phase 7 ML models (demand forecasting, occupancy prediction, **cancellation prediction** in Python) with time-split validation and rules-based fallback.
