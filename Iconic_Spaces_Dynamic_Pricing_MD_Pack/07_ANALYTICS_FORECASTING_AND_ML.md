# Analytics, Forecasting, and Machine Learning Specification

**Product:** Iconic Revenue Intelligence\
**Status:** Capability roadmap; no model performance claims

## 1. Purpose

Provide trustworthy portfolio and property analytics first, then
introduce forecasting and model-assisted pricing when data coverage and
validation support it.

## 2. Core KPIs

  -----------------------------------------------------------------------
  KPI                                 Definition to implement
  ----------------------------------- -----------------------------------
  Total revenue                       Revenue over selected scope and
                                      period, with fees/taxes/refunds
                                      policy documented

  Occupancy                           Occupied eligible inventory divided
                                      by available eligible inventory

  ADR                                 Revenue divided by sold room/unit
                                      nights, using a documented revenue
                                      definition

  RevPAR                              Revenue divided by available
                                      room/unit nights, using a
                                      documented denominator

  Booking pace                        Booking pickup over time compared
                                      with a reference curve or period

  Average lead time                   Average time between booking
                                      creation and check-in

  Revenue growth                      Change against a clearly identified
                                      comparison period

  Revenue forecast                    Predicted revenue over a stated
                                      horizon, with uncertainty where
                                      possible
  -----------------------------------------------------------------------

The business must define treatment of cleaning fees, taxes, refunds,
cancellations, blocked inventory, maintenance blocks, owner blocks, and
unavailable units before the KPIs are considered authoritative.

## 3. Stage 1 --- Descriptive analytics

-   Historical occupancy.
-   ADR and RevPAR.
-   Revenue trends.
-   Lead-time distributions.
-   Day-of-week patterns.
-   Seasonal patterns.
-   Cancellation and modification trends.
-   Booking pace.
-   Property-level comparisons.

## 4. Stage 2 --- Statistical analysis

Methods previously discussed: - Linear regression for analysing
relationships between demand drivers and outcomes. - Time-series
analysis. - Segment-level comparisons. - Event-period comparisons when
sufficient observations exist.

A statistical association must not be presented as proof of causation.

## 5. Stage 3 --- Forecasting

Potential outputs: - Occupancy forecast. - Booking pickup forecast. -
Demand forecast. - ADR forecast. - Revenue forecast. - Forecast
uncertainty intervals.

Forecast horizon and granularity remain open decisions.

## 6. Stage 4 --- Model-assisted pricing

Forecasts may become inputs to the pricing optimiser. The optimiser must
still apply property rules, floors, ceilings, change limits, exclusions,
and authorisation policies.

Model output must not bypass pricing constraints or publishing
permissions.

## 7. Data requirements

Before model development, assess: - Historical depth. - Reservation
completeness. - Consistent property and unit identifiers. - Booking
creation and check-in timestamps. - Cancellation/modification history. -
Availability snapshots. - Revenue definitions. - Missingness and
data-quality patterns. - Property-level sample sizes. - External signal
coverage.

## 8. Model evaluation

Use time-based train/validation/test splits. Avoid random splits that
leak future information into training.

Potential evaluation measures: - MAE. - RMSE. - Forecast bias. -
Performance by property. - Performance by forecast horizon. - Comparison
against simple baselines. - Stability across seasonal periods. - Data
leakage checks. - Drift monitoring.

Do not publish accuracy claims until measured on a held-out evaluation
set and documented with the evaluation window and data scope.

## 9. Model governance

Retain: - Model name and version. - Training data window. - Feature
definitions. - Training timestamp. - Evaluation results. - Deployment
status. - Rollback version. - Forecast output references. - Monitoring
results.

A model that degrades should be disabled or rolled back without
disabling the transparent rules-based pricing fallback.

## 10. Open ML decisions

-   Available history depth.
-   Forecast horizon.
-   Forecast granularity.
-   Baseline model.
-   Candidate model families.
-   Retraining schedule.
-   Acceptance thresholds.
-   Whether market and event features are available at sufficient
    quality.
