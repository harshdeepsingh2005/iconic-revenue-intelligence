---
tags:
  - confirmed
  - decisions
source_doc:
  - 00_README_AND_DOCUMENT_MAP.md
  - 01_PRODUCT_VISION_AND_SCOPE.md
  - 05_APPROVAL_PUBLISHING_AND_AUDIT.md
  - 06_UI_UX_AND_THEME_SPECIFICATION.md
updated: 2026-12-02
---

# Confirmed Decisions

> [!important] Immutability Rule
> These decisions are locked in the `2026-11-30` baseline. Do not silently alter them during design or implementation.

| Topic | Confirmed Decision | Linked Detail |
| :--- | :--- | :--- |
| **Product strategy** | Build a proprietary, complete PriceLabs alternative | [[Home]] |
| **Pricing dependency** | Do **not** rely on PriceLabs as `dynamic_engine`'s core calculation engine; keep PriceLabs active inside `pms-app` as **transitional pricing infrastructure** until in-house cutover (`2026-12-02`) | [[Pricing Formula & Factors]] |
| **Operating model** | Hybrid: explainable recommendations + manual review/edit + automatic publishing **only** when explicitly authorised | [[Recommendation Lifecycle & Status Semantics]] |
| **Dark UI theme** | **Obsidian Meridian** (locked) | [[Theme - Obsidian Meridian (Dark)]] |
| **Light UI theme** | **Revenue Intelligence Enterprise** (locked) | [[Theme - Revenue Intelligence Enterprise (Light)]] |
| **Theme relationship** | Two modes of **one product** (shared IA, behaviour, data meaning); no extra themes added unless requested | [[Product Screens & IA]] |
| **Initial customer** | **Iconic Spaces Cardiff Ltd.** | [[Home]] |
| **Longer-term direction** | Preserve architectural room for standalone multi-tenant SaaS (without overbuilding V1) | [[Security, Operations & SaaS Readiness]] |
| **Tech stack (`2026-12-02`)** | **Next.js + TypeScript + Prisma (`revenue.db` SQLite locally; Postgres/D1 target)** matching `pms-app`, with TypeScript statistical/ML baselines active in-app and optional Python ML sidecar for heavy models | [[Implementation Roadmap & Release Gates]] |
| **Target ML architecture (`2026-12-02`)** | Cooperating **regression** (price↔demand/ADR/revenue), **prediction** (booking/occupancy/cancellation), **forecasting** (7/14/30/60d), **event-impact estimation** (learned from historical outcomes, **never** fixed uplift), and **constrained price optimisation** | [[ML Governance & Evaluation]] |
| **Live Local Demand Intelligence (`2026-12-02`)** | Discovers local events & attractions, estimates geographic relevance & travel time, and supplies property×stay-date **ML features**; never replaces ML models or applies arbitrary fixed event uplifts | [[Pricing Formula & Factors]] |
| **Data & event pipeline (`2026-12-02`)** | Canonical PMS domain events (durable inbox, idempotency, retry/DLQ, replay/reconciliation) + reconciled snapshots feed feature engineering; external event, places, routing, competitor, holiday, weather & tourism feeds supplement it | [[Canonical Entities & Relationships]] |
| **Validation & shadow mode (`2026-12-02`)** | Historical timestamped data, time-based train/val/test backtesting, model versioning, confidence/drift tracking, and live shadow mode are mandatory prerequisites before expanding automation | [[ML Governance & Evaluation]] |
| **Canonical addendum link** | See [ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md) | [[Home]] |

## Confirmed Boundaries

- **Iconic PMS is the primary source of truth** (`#confirmed` `2026-12-02`): Revenue Intelligence must consume PMS data and **send authorised pricing commands back through the PMS** rather than bypassing it.
- Do **not** duplicate existing PMS functionality (property master, reservations, guests, availability, channel mappings, or OTA connectivity). Revenue Intelligence owns market observations, feature snapshots, forecasts, pricing rules, recommendations, model versions, and pricing decision history.
- The **pricing engine & optimiser must remain independent** of both UI presentation and provider-specific integration payloads (see [[Logical Components & Boundaries]]).
- **Safe default for automation**: new/unconfigured properties have automatic publishing **disabled** until explicitly configured and authorised (see [[Authorisation, Auto-Approval & Emergency Controls]]). Frontend must **never** publish directly to OTAs.
- **Anti-fabrication & evidence rule** (`#confirmed` `2026-12-02`): Never claim models are trained, accurate, or deployed unless repository code/artifacts and held-out test metrics verify it. Distinguish confirmed implementation evidence from target architecture.
- **Pre-build gate**: Audit existing PMS data/events first ([[PMS Prerequisites Audit & Checklist]]).

