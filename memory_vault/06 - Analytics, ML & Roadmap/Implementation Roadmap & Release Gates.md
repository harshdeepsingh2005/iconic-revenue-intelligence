---
tags:
  - proposal
  - domain/roadmap
source_doc: 08_IMPLEMENTATION_ROADMAP_AND_TEST_PLAN.md
updated: 2026-12-02
---

# Implementation Roadmap & Release Gates

> [!info] Status
> Proposed 8-phase sequencing; dates, staffing, and rollout cohort are not yet agreed.

## Phased Delivery Plan

1. **Phase 1 — Discovery & Technical Validation**: Confirm property/unit inventory, inspect PMS/channel-manager data, validate Beds24 API, confirm rate-write & verification paths, audit historical bookings, confirm timezones/definitions, select/defer market/event sources, finalise canonical entities.
2. **Phase 2 — Data Foundation**: Ingestion adapters, canonical property/reservation/availability/channel records, validation & deduplication, timestamps/provenance, data-quality monitoring.
3. **Phase 3 — Pricing Engine V1**: Base rates, configurable rules, floors/ceilings, weekday/seasonal/demand/lead-time rules, explanations, calculation trace & versioning.
4. **Phase 4 — Recommendation & Approval Workflow**: Lifecycle states, review queue, approve/reject/edit, permission checks, audit history, bulk safeguards.
5. **Phase 5 — Publishing & Verification**: Channel-manager adapter, async publishing queue, idempotency, retry/failure handling, read-back verification, reconciliation/alerts, emergency pause.
6. **Phase 6 — UI & Analytics**: Locked dark & light theme tokens, all 9 screens ([[Product Screens & IA]]), responsive layouts, no fabricated production metrics.
7. **Phase 7 — Forecasting, Live Demand Intelligence & Model-Assisted Optimisation**: Durable PMS event inbox + reconciliation, Live Local Demand Intelligence (event/POI discovery + geo distance/travel-time relevance), property×stay-date feature engineering, regression/prediction/forecasting/event-impact models, time-split backtesting, constrained optimiser, model versioning, rules-based fallback & **shadow pricing mode** prior to automation ([Addendum](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md)).
8. **Phase 8 — SaaS Readiness**: Tenant-aware model & isolation, org onboarding, tenant integrations/policies, billing & entitlements, support/admin workflows.

## 5-Layer Test Strategy

- **Unit**: Factors, rules, floors/ceilings, rounding, currency precision, date/timezone handling, permission predicates, state transitions.
- **Integration**: PMS/channel-manager ingestion, mapping/dedup, rate-writes, auth expiry, rate limits, retry/idempotency, read-back verification.
- **End-to-End**: Ingest -> generate recommendation -> review & approve -> publish to **controlled test listing** -> verify rate -> inspect audit trail.
- **UI**: Theme switching, calendar interactions, filters/date ranges, approval actions, desktop/tablet/mobile layouts, keyboard navigation, error/empty states.
- **Safety**: Automation OFF by default; unauthorised user blocked; stale data routed/blocked; out-of-bounds change blocked; duplicate jobs prevented; emergency pause halts dispatch; failed verification never shown as verified.

## 8 Mandatory Release Gates (Before Production Auto-Publishing)

Do **not** enable production automatic publishing until ALL 8 pass:
- [ ] Integration permissions confirmed (PMS ↔ Revenue secrets configured + Beds24 credentials verified)
- [ ] Property/channel mapping validated (`0/23` mapped in `dev.db` today — configure `beds24_config`)
- [ ] Pricing constraints configured (`isCalibrated` floors/ceilings/change-limits signed off)
- [ ] Authorisation scope approved (operator auth/RBAC in `dynamic_engine` + `autoPublishEnabled` per property)
- [~] Failure/retry behaviour tested (unit-tested in `revenue-bridge.test.ts`; live Beds24 E2E pending)
- [~] Verification semantics known (`verifyCalendarRates()` read-back implemented in `pms-app`; live OTA check pending)
- [x] Audit & emergency pause operational (implemented in both `pms-app` and `dynamic_engine`; document in-flight job rule)
- [ ] Backtesting, calibration & **live shadow mode** validated over held-out time splits (`MAE`/`RMSE`/drift checks passing, no arbitrary fixed event uplifts)
- [ ] Controlled rollout plan approved

