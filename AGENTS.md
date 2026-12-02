# Iconic Revenue Intelligence (`dynamic_engine`) — Agent Instructions

Canonical persistent project memory lives in `memory_vault/`:
- Start with `memory_vault/00 - Index & Agent Memory/Home.md`, `Confirmed Decisions.md`, `Hard Rules & Guardrails.md`, and `Open Questions & Unverified Assumptions.md`.
- Canonical ML & Live Demand specification: `ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md`.
- Product & specification baseline: `Iconic_Spaces_Dynamic_Pricing_MD_Pack/`.

## Non-Negotiable Rules
1. **Iconic PMS is the primary operational source of truth.** Revenue Intelligence consumes PMS data/events and sends authorised pricing commands back through the PMS; never push directly to OTAs/Beds24 from this app or frontend.
2. **Do not duplicate PMS functionality** (properties master, reservations, guests, availability, or OTA connectivity).
3. **Never auto-enable live publishing.** `autoPublishEnabled` defaults to `false`; follow strict lifecycle state separation and read-back verification.
4. **ML & Live Local Demand Intelligence rules:**
   - Live Local Demand Intelligence discovers events & attractions, computes geographic distance/travel-time relevance, and generates ML features — it **must not** apply fixed percentage uplifts to events or fabricate live footfall.
   - Use **time-based train/validation/test splits only** (no random splits), backtesting, model versioning, confidence tracking, deterministic fallback on degradation, and shadow pricing before automation.
   - Never claim models are trained, accurate, or deployed without repository `ModelVersion` / evaluation evidence.
5. **Preserve locked UI themes:** **Obsidian Meridian** (dark) and **Revenue Intelligence Enterprise** (light).

