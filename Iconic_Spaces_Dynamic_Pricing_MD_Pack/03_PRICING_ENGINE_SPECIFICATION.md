# Pricing Engine Specification

**Product:** Iconic Revenue Intelligence\
**Status:** V1 approach proposed; coefficients and thresholds
uncalibrated

## 1. Purpose

Generate nightly price recommendations for each eligible property/unit
and date. Recommendations should be explainable, constrained by property
policy, and stored with the inputs and rule/model version used.

The engine is proprietary. PriceLabs is not the core pricing calculation
dependency.

## 2. Proposed development approach

Start with a deterministic, rules-based engine. Establish reliable
inputs, transparent calculations, constraints, and test coverage before
introducing more complex model-assisted optimisation.

Later statistical and forecasting models may provide demand signals to
the optimiser. The optimiser remains responsible for enforcing business
constraints.

## 3. Conceptual formula

The earlier proposed conceptual formula is:

\[ P\_{calculated} = P\_{base} `\times `{=tex}F_s `\times `{=tex}F_d
`\times `{=tex}F_o `\times `{=tex}F_l `\times `{=tex}F_e
`\times `{=tex}F_m \]

Where: - (P\_{base}): property base nightly rate. - (F_s): seasonality
factor. - (F_d): day-of-week factor. - (F_o): occupancy/demand factor. -
(F_l): lead-time factor. - (F_e): event-impact factor. - (F_m): market
adjustment factor.

Apply the configured floor and ceiling:

\[ P\_{recommended} = `\min`{=tex}(P\_{max}, `\max`{=tex}(P\_{min},
P\_{calculated})) \]

This is a conceptual design, not a calibrated formula. Factors,
coefficient ranges, interaction effects, ordering, rounding, and
calibration must be validated using Iconic Spaces data.

## 4. Input definitions

### 4.1 Base rate

Property/unit-specific starting rate, currency, effective date, and
change history. A recommendation must not overwrite the configured base
rate.

### 4.2 Seasonality

Seasonal periods, recurring patterns, and date-specific overrides. Use
historical evidence where available.

### 4.3 Day of week

Weekday/weekend patterns and property-specific behaviour. Use the
property-local calendar.

### 4.4 Occupancy and demand

Current occupancy, remaining inventory, booking pickup, and pace
relative to a suitable reference. Define the denominator consistently.

### 4.5 Lead time

Difference between reservation creation time and check-in date. Analyse
booking-window behaviour rather than assuming all last-minute dates
should be discounted.

### 4.6 Events and holidays

Event dates, duration, geographic relevance, expected demand strength,
source, and confidence. Avoid claiming causal event impact from
correlation alone.

### 4.7 Market adjustment

Comparable property/date observations with collection timestamp, source,
currency, fees, stay length, and relevant booking conditions. Exclude or
down-weight non-comparable observations.

## 5. Constraints and safeguards

Support: - Minimum nightly price. - Maximum nightly price. - Maximum
permitted percentage increase/decrease per run. - Configurable
rounding. - Manual date overrides. - Excluded dates. - Stale-data
protection. - Confidence/data-quality threshold for automated
approval. - Safe fallback to last verified rate or configured policy
rate.

Exact defaults must be agreed with Iconic Spaces. Do not hardcode
invented commercial thresholds.

## 6. Recommendation output

A recommendation record should contain, at minimum: - Property/unit
identifier. - Stay date. - Currency. - Base rate. - Calculated rate
before constraints. - Recommended rate after constraints. - Current
known rate, if available. - Applied factor values. - Input data
references and timestamps. - Rule-set version. - Model version, if
applicable. - Explanation. - Confidence/data-quality status. - Creation
timestamp. - Recommendation lifecycle state.

## 7. Explainability

The operator should be able to inspect: - Base rate. - Demand/occupancy
adjustment. - Weekday adjustment. - Seasonality adjustment. - Event
adjustment. - Market adjustment. - Applied floor/ceiling. - Final
recommendation. - Important missing or stale inputs.

Do not present an explanation as causal if the underlying evidence only
supports association.

## 8. Pricing run behaviour

A pricing run should: 1. Select eligible property/date combinations. 2.
Load current configuration and validated inputs. 3. Check data freshness
and required fields. 4. Evaluate rules in a deterministic and documented
order. 5. Apply constraints. 6. Produce recommendation and explanation.
7. Persist calculation trace and versions. 8. Route the result to manual
review or authorisation evaluation.

Runs should be reproducible from stored input references and
configuration versions to the extent supported by retained data.

## 9. Overrides and precedence

The final precedence order must be agreed. A proposed order is: 1.
Safety and inventory eligibility checks. 2. Explicit manual date
override. 3. Property-level hard floor/ceiling. 4. Configured base rate
and pricing rules. 5. Demand and market adjustments. 6. Rounding and
final validation.

This is a proposal for technical review, not a confirmed business rule.

## 10. Testing requirements

Test: - Floor and ceiling enforcement. - Missing base rate. -
Missing/stale demand data. - Zero or unavailable inventory. - Extreme
factor values. - Currency precision and rounding. - Manual overrides. -
Excluded dates. - Duplicate pricing runs. - Reproducibility for
identical inputs. - Property-specific policy isolation.

No recommendation should be automatically published merely because it
passed a unit test. Publishing authorisation is a separate workflow.
