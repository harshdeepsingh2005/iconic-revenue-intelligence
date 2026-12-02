---
tags:
  - proposal
  - domain/pricing
source_doc: 03_PRICING_ENGINE_SPECIFICATION.md
updated: 2026-12-02
---

# Pricing Run & Explainability

## Deterministic Pricing Run Sequence

1. Select eligible property/unit + date combinations.
2. Load current configuration and validated inputs.
3. Check data freshness and required fields.
4. Evaluate rules in a deterministic, documented order.
5. Apply constraints ([[Constraints, Overrides & Precedence]]).
6. Produce recommendation and human-readable explanation.
7. Persist calculation trace, input references, and rule/model versions.
8. Route result to manual review or auto-authorisation evaluation ([[Recommendation Lifecycle & Status Semantics]]).

> [!note] Reproducibility
> Runs must be reproducible from stored input references and configuration versions (to the extent supported by retained data).

## Minimum Recommendation Record Fields

- `property_id` / `unit_id`
- `stay_date`
- `currency`
- `base_rate`
- `calculated_rate` (before constraints)
- `recommended_rate` (after constraints)
- `current_known_rate` (if available)
- `applied_factors` ($F_s, F_d, F_o, F_l, F_e, F_m$ values)
- `input_references` & timestamps
- `rule_set_version` & `model_version` (if applicable)
- `explanation`
- `confidence_status` / data-quality status
- `created_at`
- `lifecycle_state`

## Explainability Requirements

Operators must be able to inspect:
- Base rate & each adjustment (demand/occupancy, weekday, seasonality, event, market)
- Applied floor/ceiling or change-bound clamp
- Final recommendation
- Any important missing or stale inputs
- **Causal discipline**: Never frame associative/correlational factors as proven causation.

## Required Engine Test Cases

- Floor & ceiling enforcement
- Missing base rate
- Missing/stale demand data
- Zero or unavailable inventory
- Extreme factor values
- Currency precision & rounding
- Manual overrides & excluded dates
- Duplicate pricing runs & reproducibility for identical inputs
- Property-specific policy isolation

