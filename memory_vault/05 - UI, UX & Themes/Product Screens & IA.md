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

## Implemented Stitch-Aligned App Views (`13` Navigation Views — `2026-12-02`)

Aligned against Stitch project `projects/6473708413449199590` while preserving Obsidian Meridian Dark & Revenue Intelligence Enterprise Light tokens and non-fabricated data:
- **Main**: `Overview`, `Properties` (submarket/bedroom filters, batch re-price, verified GPS coords), `Pricing Calendar` (28d yield tuning + shadow inspector), `Dynamic Pricing` (rule + shadow rate queue, factor waterfall)
- **Analytics & ML**: `Market Intelligence` (submarkets, ADR frontier, DOW, holidays, POI spatial links, event impact), `Competitor Analysis` (peer comp-set spread + submarket pills), `Revenue Forecasting` (7/14/30/60d probabilistic horizons + scenario stress-tester + lead-time risk), `Performance Reports` (channel mix, monthly trend, full 23-asset ledger + CSV export), **`ML Models & Shadow Lab`** (new dedicated model registry, Property×Date feature store audit & shadow divergence table)
- **Configuration**: `Pricing Rules` (priority stack, rule simulator, per-property bounds & auto-publish switches), `Integrations` (category tabs, connector status cards, Beds24 mapping audit, `PmsDomainEventInbox`), `Publishing & Audit` (publishing jobs, rollback, audit trail), **`Workspace Settings`** (new dedicated settings tabs: General, Safety/Emergency Pause/ML Governance, RBAC & Release Gates)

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

