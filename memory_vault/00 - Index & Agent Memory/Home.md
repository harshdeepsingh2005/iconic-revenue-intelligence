---
tags:
  - moc
  - index
  - agent-memory
product: Iconic Revenue Intelligence
customer: Iconic Spaces Cardiff Ltd.
baseline_date: 2026-11-30
updated: 2026-12-02
---

# Iconic Revenue Intelligence — Obsidian Memory Vault

> [!info] Purpose
> Structured, interlinked project and agent memory for **Iconic Revenue Intelligence** (proprietary dynamic pricing & revenue management platform for **Iconic Spaces Cardiff Ltd.**), distilled from `Iconic_Spaces_Dynamic_Pricing_MD_Pack` (baseline `2026-11-30`).

## Start Here (Agent & Human Entry Points)

- [[Agent Memory Protocol]] — How to read, trust, verify, and append to this vault without hallucinating or drifting from confirmed decisions.
- [[Confirmed Decisions]] — Locked product, operating-model, ML architecture, Live Demand Intelligence, and UI theme decisions.
- [[Hard Rules & Guardrails]] — Non-negotiable invariants across pricing, ML governance, publishing, data integrity, and UI.
- [[Open Questions & Unverified Assumptions]] — Everything still open, uncalibrated, or unverified against live data/APIs.
- [[PMS Prerequisites Audit & Checklist]] — Pre-build audit of Iconic PMS, 10 prerequisite areas, and implementation checklist.
- [ML & Live Demand Addendum](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md) — Canonical target ML architecture, Live Local Demand Intelligence, feature pipeline, PMS event inbox, and shadow-mode governance.
- [[Architecture & System Map.canvas]] — Visual canvas of the domain graph.

---

## Domain Maps of Content (MOCs)

| Domain | MOC | Source Docs |
| :--- | :--- | :--- |
| Architecture & Flows | [[_MOC Architecture]] | `02_SYSTEM_ARCHITECTURE.md` |
| Pricing Engine | [[_MOC Pricing Engine]] | `03_PRICING_ENGINE_SPECIFICATION.md` |
| Data Model & Integrations | [[_MOC Data Model & Integrations]] | `04_DATA_MODEL_AND_INTEGRATIONS.md` |
| Approval, Publishing & Audit | [[_MOC Approval & Publishing]] | `05_APPROVAL_PUBLISHING_AND_AUDIT.md` |
| UI, UX & Locked Themes | [[_MOC UI & Themes]] | `06_UI_UX_AND_THEME_SPECIFICATION.md` |
| Analytics, ML & Roadmap | [[_MOC Analytics, ML & Roadmap]] | `07`, `08`, `09` |

---

## Snapshot: What This System Is

1. **Proprietary PriceLabs replacement**: `dynamic_engine` does not rely on PriceLabs as a core dependency (while `pms-app` retains PriceLabs as transitional infrastructure until cutover).
2. **Hybrid operating model**: Explainable nightly rate recommendations + manual review/edit/approve + automatic publishing **only** when explicitly authorised (frontend never pushes directly to OTAs).
3. **Target ML & Live Demand Intelligence**: Cooperating regression, prediction, forecasting, event-impact estimation, and constrained price optimisation models fed by canonical PMS events/data plus Live Local Demand Intelligence (events, POIs, travel-time relevance) — see [ML & Live Demand Addendum](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md).
4. **Portfolio & channels**: `23` active properties (`20` Cardiff, `2` London, `1` Trevethick Street) backfilled in `prisma/revenue.db`; target channels Airbnb, Booking.com, Vrbo via **Beds24** (live `beds24_config` mapping still unverified).
5. **Two locked UI modes of one product**:
   - Dark: **Obsidian Meridian** — see [[Theme - Obsidian Meridian (Dark)]]
   - Light: **Revenue Intelligence Enterprise** — see [[Theme - Revenue Intelligence Enterprise (Light)]]
6. **Current implementation stage**: `dynamic_engine` V1 core (`revenue.db`, deterministic baseline engine, PMS webhook/command bridge, 11-screen dark/light dashboard) is built locally, **now extending with ML pipeline, Live Local Demand Intelligence, feature store, durable PMS event inbox, backtesting, and shadow mode**; production hosting, live Beds24 mapping, external demand APIs, and verified property coordinates remain pending (see [[Implementation Roadmap & Release Gates]]).

