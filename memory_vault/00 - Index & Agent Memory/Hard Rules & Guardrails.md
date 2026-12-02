---
tags:
  - confirmed
  - guardrails
  - invariants
source_doc:
  - 00_README_AND_DOCUMENT_MAP.md
  - 02_SYSTEM_ARCHITECTURE.md
  - 03_PRICING_ENGINE_SPECIFICATION.md
  - 04_DATA_MODEL_AND_INTEGRATIONS.md
  - 05_APPROVAL_PUBLISHING_AND_AUDIT.md
  - 06_UI_UX_AND_THEME_SPECIFICATION.md
  - 07_ANALYTICS_FORECASTING_AND_ML.md
  - 08_IMPLEMENTATION_ROADMAP_AND_TEST_PLAN.md
  - 09_SECURITY_OPERATIONS_AND_SAAS_READINESS.md
updated: 2026-12-02
---

# Hard Rules & Guardrails

> [!danger] Non-Negotiable Engineering Invariants
> Violating any rule below breaks safety, auditability, or product trust.

## 1. Publishing & Status Honesty

- **A generated recommendation is NOT a live channel rate.** Never auto-publish merely because a calculation or unit test passed.
- **Automation is OFF by default** for every new/unconfigured property.
- **Never collapse status semantics into one `published` boolean.** Distinguish: `Recommended`, `Approved`, `Queued`, `Submitted`, `Accepted`, `Verified`, `Failed`, `Unknown` (see [[Recommendation Lifecycle & Status Semantics]]).
- **A publishing request is NOT proof of a channel update.** Mark `Verified` only when read-back/verification confirms the observed channel state matches the intended state.
- **Keep `last_verified_rate` separate from `last_submitted_rate` and `intended_rate`.**
- **Ambiguous timeouts**: On timeout after submission, check resulting channel state before blindly retrying where possible.
- **Dev/test isolation**: Never run live channel publishing in development or test unless explicitly isolated and authorised (and never against real guest-facing listings without explicit authorisation + controlled test plan).

## 2. Pricing Engine & Data Integrity

- **Engine decoupling**: Pricing engine must have zero knowledge of UI state, API credentials, or provider-specific JSON payloads.
- **Recommendations never mutate base rates**: Calculating a recommendation must never overwrite the configured property base rate.
- **No silent empty replacement**: An ingestion failure must never overwrite valid canonical data with empty data.
- **Pricing failure = no publishable recommendation**: A failed pricing run must not emit a publishable record.
- **Failed approval check blocks publishing**: Even manual approval must not silently bypass hard pricing constraints.
- **Connector outage preservation**: A connector outage must never erase the intended rate or audit trail.
- **Timezone discipline**: Interpret check-in and pricing dates in the relevant property/channel timezone; never guess.
- **Listing identity**: Never assume two channel listings with similar names represent the same inventory item.

## 3. Analytics, Live Demand, ML & Anti-Fabrication

- **No fabricated data**: Never invent property data, coordinates, booking data, live visitor counts, market rates, model accuracy claims, or commercial thresholds.
- **Never claim unverified training/deployment**: Report a model as trained or active **only** with concrete `ModelVersion` records and measured time-split evaluation results in the repository.
- **No fixed arbitrary event uplifts**: Live Local Demand Intelligence supplies geographic/event ML features; event-impact estimation must learn from historical outcomes + current demand signals and lower confidence or require human review when evidence is weak.
- **Proxy demand transparency**: Never represent Google Places or venue catalogues as a live footfall feed; explicitly label estimated/proxy signals and store source confidence.
- **Correlation != causation**: Do not present statistical associations or event impacts as causal claims.
- **Safe ML fallback**: Regression/prediction/forecasting models feed signals to the constrained optimiser — they never bypass floors, ceilings, change limits, exclusions, manual overrides, or authorisation policies. If a model degrades, disable/roll it back while keeping the deterministic rules-based fallback intact.
- **Time-based splits only**: Never use random train/test splits on time-series booking/pricing data (prevents future leakage). Require shadow mode before expanding automation.
- **Addendum reference**: See [ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md).

## 4. UI & Theme Rules

- **Single product, two locked modes**: Switching between [[Theme - Obsidian Meridian (Dark)]] and [[Theme - Revenue Intelligence Enterprise (Light)]] must never alter data meaning or page layout.
- **Never communicate status by colour alone** (accessibility & operational clarity).
- **Reconcile theme tokens before coding**: Never silently mix the brand palette and semantic token blocks where they diverge.

