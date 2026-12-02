---
tags:
  - proposal
  - guardrails
  - domain/analytics
source_doc: 07_ANALYTICS_FORECASTING_AND_ML.md
updated: 2026-12-02
---

# ML Governance, Architecture & Evaluation

Canonical target specification: [ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md).

## Target 5-Model ML & Optimisation Architecture (`#confirmed` design)

1. **Regression Models**: Estimate price↔demand, occupancy & revenue elasticity (Ridge/Linear, Random Forest, Gradient Boosting/XGBoost).
2. **Prediction Models**: Predict booking likelihood, occupancy & cancellation probability (Logistic Regression, Random Forest, Gradient Boosting).
3. **Forecasting Models**: Project occupancy, booking demand, ADR & revenue across 7, 14, 30, and 60-day horizons (baselines, SARIMAX, Prophet, feature-based GBDT).
4. **Event-Impact Models**: Estimate whether and how strongly local events affect bookings for a specific property & stay date from historical periods + observed outcomes (**never** apply fixed percentage uplifts to every event).
5. **Constrained Price Optimiser**: Maximises explicit revenue/RevPAR objective over model predictions while enforcing property floors, ceilings, daily change bounds, exclusions, min-stay/channel rules, manual overrides, and publishing permissions.

## Live Local Demand Intelligence Boundary (`#confirmed`)

- Discovers local events (Ticketmaster/Eventbrite subject to terms/quotas, venue calendars, council/tourism feeds, curated events) & POIs/attractions (stadiums, arenas, universities, conference centres, landmarks, transport hubs).
- Computes geographic relevance from **validated property coordinates** + venue/attraction coordinates (straight-line distance, driving/walking/public-transport travel time).
- Emits property×stay-date ML features with source, observation timestamp, confidence, and missing-data behaviour.
- **Never** presents Places/catalogue records as a live visitor footfall feed unless backed by a permitted live source; explicitly marks proxy/estimated demand signals.

## Data Readiness & Evaluation Discipline (`#confirmed` principle)

Assess on real Iconic Spaces data:
- Historical depth (~24+ months planning target, not a hard training floor) & reservation completeness
- Consistent property/unit IDs & validated property coordinates
- Booking creation, modification, & cancellation timestamps (`bookedAt`, `cancelledAt`)
- Timestamped daily availability & rate snapshots (`DailyRateSnapshot` — current state cannot reconstruct past pace)
- Revenue definitions & missingness/data-quality patterns
- Per-property sample sizes & external signal coverage

- **Time-based train/validation/test splits ONLY** (never random splits — avoids future leakage).
- Candidate metrics: `MAE`, `RMSE`, bias, calibration/Brier/AUC for classifiers, comparison vs simple baselines, per-property & per-horizon stability, drift monitoring, and **shadow pricing mode** prior to live automation.
- **No unmeasured claims**: Never claim models are trained or deployed unless `ModelVersion` records and held-out test metrics verify it.

> [!important] Rules-Based Fallback
> If ML evidence is weak or a model degrades, lower confidence, avoid aggressive uplift, require human approval, or roll back cleanly **without** disrupting the deterministic rules-based pricing engine ([[Pricing Formula & Factors]]).

