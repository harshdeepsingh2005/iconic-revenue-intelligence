---
tags:
  - proposal
  - open-question
  - domain/analytics
source_doc: 07_ANALYTICS_FORECASTING_AND_ML.md
updated: 2026-12-02
---

# KPIs & Analytics Stages

## 8 Core KPIs (`#proposal` — definitions pending business agreement)

> [!warning] Authoritative Denominators Required
> Before treating KPIs as authoritative, Iconic Spaces must define treatment of: **cleaning fees, taxes, refunds, cancellations, blocked inventory, maintenance blocks, owner blocks, and unavailable units**.

| KPI | Proposed Definition |
| :--- | :--- |
| **Total revenue** | Revenue over selected scope & period (fees/taxes/refunds policy documented) |
| **Occupancy** | Occupied eligible inventory / available eligible inventory |
| **ADR** | Revenue / sold room/unit nights (documented revenue definition) |
| **RevPAR** | Revenue / available room/unit nights (documented denominator) |
| **Booking pace** | Booking pickup over time vs. reference curve or period |
| **Average lead time** | Average time between booking creation and check-in |
| **Revenue growth** | Change against clearly identified comparison period |
| **Revenue forecast** | Predicted revenue over stated horizon (with uncertainty where possible) |

## Four-Stage Capability Progression

1. **Stage 1 — Descriptive analytics**: Historical occupancy, ADR, RevPAR, revenue trends, lead-time distributions, day-of-week & seasonal patterns, cancellation/modification trends, booking pace, property comparisons.
2. **Stage 2 — Statistical analysis**: Linear regression (demand drivers), time-series analysis, segment & event-period comparisons (when sample size permits). **Never present statistical association as causation.**
3. **Stage 3 — Forecasting**: Occupancy, booking pickup, demand, ADR, and revenue forecasts with uncertainty intervals (horizon & granularity still open).
4. **Stage 4 — Model-assisted pricing**: Forecasts feed signals into the pricing optimiser, which **still enforces** floors, ceilings, change bounds, exclusions, and authorisation policies.

