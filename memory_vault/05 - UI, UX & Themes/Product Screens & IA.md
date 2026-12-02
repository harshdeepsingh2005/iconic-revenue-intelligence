---
tags:
  - confirmed
  - domain/ui
source_doc: 06_UI_UX_AND_THEME_SPECIFICATION.md
updated: 2026-12-02
---

# Product Screens & IA

## 9 Core Product Screens

1. **Revenue Overview** — Portfolio revenue, occupancy, ADR, RevPAR, booking pace, forecast, recommendations requiring attention, integration health.
2. **Dynamic Pricing Calendar** — Nightly rates (`current`, `recommended`, `approved`, `published`), availability context, recommendation state, date selection, bulk review, manual overrides.
3. **Property Pricing Details** — Property-level performance, base rate, min/max, pricing history, forecast, recommendation explanation, channel mapping, sync status.
4. **Market Intelligence** — Comparable market observations, events, holidays, demand indicators, source timestamps, comparability, confidence.
5. **Pricing Recommendations** — Pending recommendations, proposed changes, explanations, confidence/data quality, defensible estimated impact, approve/reject/edit actions.
6. **Performance and Forecasting** — Historical revenue/occupancy, ADR, RevPAR, booking pace, lead time, forecasts, uncertainty, actual-vs-forecast comparisons.
7. **Pricing Rules** — Base rates, floors/ceilings, weekday/weekend, seasonal, lead-time, occupancy/demand, event adjustments, overrides, automation permissions.
8. **Publishing and Integration Monitor** — Queued updates, attempts, verified updates, failures, channel connectivity, last successful sync, errors, retry actions.
9. **Audit and Change History** — User actions, pricing runs, approvals, rule changes, publishing actions, integration outcomes.

## Implemented 8-Workspace Architecture (`2026-12-03`)

Reorganised from the 13-view layout into 8 integrated workspaces while preserving Obsidian Meridian Dark & Revenue Intelligence Enterprise Light tokens and non-fabricated data:
- **Intelligence & Pricing**:
  1. `01 · Executive Intelligence` (`overview`): Portfolio revenue, occupancy, ADR, RevPAR, booking pace, lead-time, alerts, pricing queue, asset matrix, and 14-day yield strip.
  2. `02 · Pricing Command` (`pricing-command`): Unified nightly pricing calendar + recommendations queue, factor waterfall, manual rate override, bulk approval, and rate-change safeguards.
  3. `03 · Market & Demand` (`market-demand`): Live Demand Radar, interactive `GeoDemandMap` (23 verified GPS units + landmarks), bank holidays, empirical event impact, and pluggable Competitor Monitoring.
  4. `04 · Predictive ML` (`predictive-ml`): 7/14/30/60d probabilistic forecasts, Price Elasticity estimation (`InsufficientEvidence_ConservativeFallback = -0.65` unless statistically identifiable), per-property 30-day GBDT forecasts, and backtesting metrics.
- **Strategy & Assets**:
  5. `05 · Strategy & Sim` (`strategy-sim`): 7-scenario Revenue Strategy & Scenario Simulator (clearly labelled as projections, not realised revenue).
  6. `06 · Portfolio & Assets` (`portfolio-props`): Property-level performance matrix, channel mix, unit-type ADR benchmarks, and CSV ledger export.
- **Operations & Governance**:
  7. `07 · Automation & Dist.` (`automation-dist`): Pricing Rules, PMS & OTA Integration Hub (`IntegrationConfig`, `PmsDomainEventInbox`), and Publishing & Audit monitor.
  8. `08 · Governance & Control` (`governance-control`): Non-destructive Model Registry & Shadow Lab (`Archived` lineage preserved), System, RBAC & Release Gates (`OperatorAuthGovernanceCard`), and Publishing Audit Trail.

## Shared Design & Typography Rules (`#confirmed`)

- **Plus Jakarta Sans** for headings & prominent metrics.
- **Inter** for body text, labels, tables, & controls.
- **Tabular figures (`tnum`) & slashed zeros (`zero`)** for financial/operational data; right-align currency/metrics in tables.
- Consume **theme tokens** in all reusable components — no hardcoded one-off colours.
- Theme preference persists across sessions where supported.

## Accessibility & Cross-Theme Invariants

- **Never communicate status by colour alone** (always pair with text/icon/label).
- Positive, warning, critical, and informational semantics stay consistent across modes.
- Sufficient text & control contrast; visible keyboard focus.
- Important information must **not** be hover-only.
- Full keyboard support for menus, dialogs, tables, and date controls.
- Accessible chart summaries or data alternatives.
- Test both themes across **desktop, tablet, and mobile** breakpoints.

