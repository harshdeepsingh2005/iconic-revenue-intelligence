---
tags:
  - proposal
  - domain/pricing
source_doc: 03_PRICING_ENGINE_SPECIFICATION.md
updated: 2026-12-02
---

# Constraints, Overrides & Precedence

## Supported Constraints & Safeguards (`#proposal`)

Exact defaults must be agreed with Iconic Spaces (do not invent defaults):

- Minimum nightly price ($P_{min}$ floor)
- Maximum nightly price ($P_{max}$ ceiling)
- Maximum permitted percentage increase / decrease per run
- Configurable rounding
- Manual date overrides
- Excluded dates
- Stale-data protection
- Confidence / data-quality threshold required for automated approval
- Safe fallback to last verified rate or configured policy rate

## Proposed Precedence Order (`#proposal` — Pending Business Review)

1. **Safety & inventory eligibility checks** (e.g., unit unavailable/blocked -> do not emit publishable rate)
2. **Explicit manual date override**
3. **Property-level hard floor / ceiling** ($P_{min}$ / $P_{max}$)
4. **Configured base rate & pricing rules**
5. **Demand & market adjustments**
6. **Rounding & final validation**

> [!important] Separation of Concerns
> Even when a rate passes all constraints and unit tests, **it does not auto-publish**. Publishing authorisation is a separate workflow ([[Authorisation, Auto-Approval & Emergency Controls]]).

