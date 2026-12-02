---
tags:
  - open-question
  - unverified
source_doc:
  - 00_README_AND_DOCUMENT_MAP.md
  - 01_PRODUCT_VISION_AND_SCOPE.md
  - 02_SYSTEM_ARCHITECTURE.md
  - 03_PRICING_ENGINE_SPECIFICATION.md
  - 04_DATA_MODEL_AND_INTEGRATIONS.md
  - 06_UI_UX_AND_THEME_SPECIFICATION.md
  - 07_ANALYTICS_FORECASTING_AND_ML.md
  - 08_IMPLEMENTATION_ROADMAP_AND_TEST_PLAN.md
  - 09_SECURITY_OPERATIONS_AND_SAAS_READINESS.md
updated: 2026-12-02
---

# Open Questions & Unverified Assumptions

> [!warning] Do Not Assume or Invent
> Everything on this page is either **unverified** against real accounts/data or an **open decision**. Resolve during Phase 1 Discovery ([[Implementation Roadmap & Release Gates]]) or explicit stakeholder sign-off.

## 1. Portfolio & Product Scope (`00`, `01`)

- [x] **Exact property & unit inventory (from PMS audit `2026-12-02`)**: **`23` active, published properties** (`prop_smoobu_*`) in `pms-app/prisma/dev.db` and `smoobu_export_2_years/csv_tables/apartments.csv` (`csv_exports/properties.csv` is an older 19-row export). *Remaining check*: confirm whether all 23 are single-unit or if any contain independently priced sub-units.
- [ ] **User roles & permission boundaries**: `pms-app` enforces JWT + 14-module RBAC; `dynamic_engine` local operator routes do not yet enforce user login/RBAC (required before multi-user/prod hosting).
- [ ] **Restrictions in V1?**: `minStay` is supported in `PricingPolicyConfig`, pricing engine, and PMS command bridge; confirm if CTA/CTD restrictions are needed.
- [x] **Competitor benchmarking in V1? (`2026-12-02`)**: External competitor APIs deferred to Phase 2+; internal portfolio peer benchmarking implemented in V1.
- [x] **Forecasting & ML architecture (`2026-12-02`)**: Canonical 5-component ML architecture + Live Local Demand Intelligence + shadow-mode governance specified in [ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md).
- [x] **Property coordinates & Smoobu 2-year export (`2026-12-02`)**: Verified latitude/longitude coordinates (`23/23` properties), `Europe/London` timezone, `5,903` Smoobu records (`5,661` reservations + `217` blocks backfilled cleanly), and `rates_calendar.json` (`2026-06-05` to `2027-12-02`, `12,085` snapshots) ingested from `./smoobu_export_2_years`.
- [ ] **Remaining external demand & routing credentials**: Ticketmaster/Eventbrite/council event feeds (`TICKETMASTER_API_KEY`), Google Routes API (`GOOGLE_ROUTES_API_KEY`, currently using verified lat/lng + `haversine_proxy`), weather forecast API (`OPENWEATHER_API_KEY`), historical pre-`2026-06-05` daily rate snapshots (absent in `rates_calendar.json`), and licensed competitor rates (`MARKET_DATA_API_KEY`) remain open/unverified.
- [ ] **Formal KPI definitions & targets**: Define windows, denominators, comparison baseline, and treatment of cleaning fees, taxes, refunds, cancellations, owner/maintenance/channel blocks, and unavailable units ([[KPIs & Analytics Stages]]).

## 2. Integrations & External Data (`00`, `04`)

- [ ] **Beds24 API & account verification**: `Beds24Client` (v2) + `verifyCalendarRates()` read-back exist in `pms-app`, **but `beds24_config` is still unconfigured in `prisma/dev.db` (`0/23` mapped)**, and live per-OTA behaviour (**Airbnb**, **Booking.com**, **Vrbo**) is unverified.
- [x] **PMS two-way contract (`2026-12-02`)**: Implemented `GET /api/integrations/revenue/snapshot`, `POST /api/integrations/revenue/commands`, `GET/PUT /api/integrations/revenue/config`, and HMAC-SHA256 webhooks (`POST /api/webhooks/pms`). *Remaining*: configure shared secrets in both `.env` files for live runtime connection.
- [ ] **Historical dataset boundaries**: `5,206` reservations in `dev.db` and `5,479` in `smoobu_export_2_years` cover check-ins `2025-02-27` to `2027-12-29` (backfilled into `dynamic_engine`); confirm if any pre-Feb 2025 archive exists.
- [x] **Market & event data providers (`2026-12-02`)**: **UK Bank Holidays (2025–2027)** active in V1; paid competitor, Cardiff events, weather, and tourism-demand APIs deferred to Phase 2+.

## 3. Pricing Engine & Lifecycle (`03`, `05`)

- [ ] **Formula calibration**: Factors ($F_s, F_d, F_o, F_l, F_e, F_m$) run deterministically in V1 (`engine.ts`) but remain uncalibrated on Iconic Spaces commercial targets.
- [ ] **Default commercial thresholds**: Baseline floors/ceilings/change-bounds seeded in `PricingPolicyConfig` (`isCalibrated: false`); commercial defaults must be signed off by Iconic Spaces.
- [ ] **Rule & override precedence**: 6-step precedence implemented in `engine.ts` — confirm business sign-off.
- [x] **Exact recommendation state machine (`2026-12-02`)**: Implemented distinct lifecycle states (`NeedsReview`, `Approved`, `EditedAndApproved`, `Queued`, `Submitted`, `Verified`, `Failed`, `Rejected`) in `prisma/schema.prisma` and `publishing/service.ts`.
- [ ] **In-flight job policy on emergency pause**: Document how already-submitted jobs behave when emergency pause is triggered.

## 4. UI & Design Tokens (`06`)

- [x] **Canonical token reconciliation (Dark — Obsidian Meridian) (`2026-12-02`)**: Reconciled into CSS custom properties under `[data-theme="dark"]` in `src/app/globals.css`.
- [x] **Canonical token reconciliation (Light — Revenue Intelligence Enterprise) (`2026-12-02`)**: Reconciled into CSS custom properties under `[data-theme="light"]` in `src/app/globals.css`.

## 5. Architecture, Tech Stack & Delivery (`02`, `08`, `09`)

- [x] **Deployment topology & Tech stack (`2026-12-02`)**: Separate Next.js + TypeScript + Prisma app (`dynamic_engine`) communicating via two-way API/webhooks with `pms-app`; Python ML sidecar planned for Phase 7.
- [ ] **Production hosting & ops stack**: Production hosting, Postgres/D1 migration for `dynamic_engine`, background job worker/cron scheduler, monitoring/alerting, secrets provisioning, backup policy, and operator auth/RBAC in `dynamic_engine`.
- [ ] **SaaS tenancy model**: Multi-tenant isolation & billing (Phase 8, deferred from V1).
- [ ] **Delivery dates, staffing & rollout cohort**: Not yet agreed.

## 6. Analytics & ML (`07`)

- [ ] **Data readiness**: Assess historical depth, reservation completeness, consistent IDs, cancellation history, availability snapshots, missingness, and property sample sizes.
- [ ] **ML design decisions**: Forecast horizon, forecast granularity, baseline model, candidate families, retraining schedule, acceptance thresholds, and whether market/event features have sufficient quality.

