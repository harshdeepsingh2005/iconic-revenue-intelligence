---
tags:
  - proposal
  - unverified
  - domain/pricing
source_doc: 03_PRICING_ENGINE_SPECIFICATION.md
updated: 2026-12-02
---

# Pricing Formula & Factors

> [!warning] Uncalibrated Conceptual Design
> The formula below is a **proposed V1 conceptual design**, not a calibrated model. Factor ranges, interaction effects, ordering, rounding, and calibration must be validated on Iconic Spaces historical data. Never hardcode invented commercial thresholds.

## Strategy & Conflict Resolution (`2026-12-02`)

1. **Deterministic V1 Baseline & Safe Fallback (`#implemented`)**: Transparent, reproducible rules-based calculation (`src/lib/pricing-engine/engine.ts`) with full trace & constraints. Remains active as the **safe fallback** whenever ML models are uncalibrated, lacking evidence, or degraded.
2. **Target Constrained ML Price Optimiser (`#confirmed` addendum direction)**:Cooperates across 5 model families (see [ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md)):
   - **Regression**: Price ↔ demand, occupancy, and ADR/revenue curves (Ridge/Linear, RF, GBDT/XGBoost).
   - **Prediction**: Booking likelihood/volume, occupancy probability, cancellation probability.
   - **Forecasting**: 7, 14, 30, 60-day occupancy, pickup, ADR & revenue projections.
   - **Event-Impact Estimation**: Learned from historical event periods + observed booking outcomes per property/date.
   - **Constrained Optimiser**: Selects nightly rate maximising expected revenue/RevPAR explicitly, strictly bounded by floor, ceiling, max daily change %, exclusions, min-stay/channel rules, manual overrides, and approval/auto-publish gates.
3. **Important Conflict Reconciliation**: Current V1 deterministic engine applies a fixed `1.12x` factor on UK bank holidays (`holidayTitle ? 1.12 : 1.0`). Under the canonical addendum, **Live Local Demand Intelligence must NEVER trigger arbitrary fixed percentage event uplifts** in ML pricing: events/attractions generate geographic distance, travel-time, scale, and confidence features for event-impact models, and weak evidence lowers confidence and avoids aggressive uplift.

## Conceptual Formula (`#proposal`)

$$P_{calculated} = P_{base} \times F_s \times F_d \times F_o \times F_l \times F_e \times F_m$$

$$P_{recommended} = \min(P_{max}, \max(P_{min}, P_{calculated}))$$

## Factor & Input Definitions

| Symbol | Factor / Input | Key Data & Design Notes |
| :---: | :--- | :--- |
| $P_{base}$ | **Base rate** | Property/unit-specific starting rate, currency, effective date, change history. **Recommendations must never overwrite $P_{base}$.** |
| $F_s$ | **Seasonality** | Seasonal periods, recurring patterns, date-specific overrides grounded in historical evidence where available. |
| $F_d$ | **Day of week** | Weekday/weekend patterns and property-specific behaviour using the **property-local calendar**. |
| $F_o$ | **Occupancy & demand** | Current occupancy, remaining inventory, booking pickup, and pace vs. a consistent, well-defined denominator/reference. |
| $F_l$ | **Lead time** | Time between reservation creation and check-in. Analyse real booking-window behaviour rather than assuming all last-minute dates should be discounted. |
| $F_e$ | **Events & holidays** | Event dates, duration, geographic relevance, expected demand strength, source, confidence. Avoid claiming causal impact from correlation alone. |
| $F_m$ | **Market adjustment** | Comparable property/date observations with collection timestamp, source, currency, fees, stay length, booking conditions. Exclude/down-weight non-comparable observations. |

See also: [[Constraints, Overrides & Precedence]], [[Pricing Run & Explainability]].

