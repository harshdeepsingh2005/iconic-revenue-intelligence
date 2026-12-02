---
tags:
  - proposal
  - domain/architecture
source_doc: 02_SYSTEM_ARCHITECTURE.md
updated: 2026-12-02
---

# Logical Components & Boundaries

> [!note] Topology Flexibility & PMS Source of Truth
> Exact deployment topology allows modular monolith or TypeScript/Python workers, but these **logical boundaries** must exist. **Iconic PMS remains the primary source of truth**: Revenue Intelligence consumes canonical PMS data & events (via durable inbox with idempotency, retries/DLQ, replay & reconciliation) and sends authorised pricing commands **back through the PMS** without duplicating PMS functionality ([[PMS Prerequisites Audit & Checklist]]). Canonical ML & Live Demand specification: [ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md).

## End-to-End Logical Data Flow

```mermaid
flowchart TD
    SRC["PMS Events Inbox / Snapshots / External Feeds"] --> ING["1. Ingestion & Durable Inbox"]
    ING --> VAL["2. Validation, Idempotency & Mapping"]
    VAL --> CAN["Canonical Data Layer"]
    CAN --> FEAT["3a. Property×Date Feature Engineering"]
    CAN --> LDI["3b. Live Local Demand Intelligence (Events/POIs/Travel)"]
    FEAT --> ML["3c. ML Models (Regression, Prediction, Forecast, Event Impact)"]
    LDI --> FEAT
    ML --> PE["4. Constrained Price Optimiser & Shadow Evaluator"]
    PE --> REC["Recommendation Records"]
    REC --> AUTH["5. Approval / Authorisation Service"]
    AUTH -->|Manual review| REV["Operator Review Queue"]
    AUTH -->|Auto-authorised| PUBQ["Publishing Queue"]
    REV -->|Approved / Edited| PUBQ
    PUBQ --> CONN["6. Channel Connector (Publishing Service)"]
    CONN --> VER["Response & Verification"]
    VER --> AUD["7. Audit & Observability"]
```

## Component Ownership Matrix

| Component | Owns | MUST NOT Own |
| :--- | :--- | :--- |
| **1. Ingestion & Inbox** | Provider communication, webhook signature verification, durable event inbox, idempotency, retries/DLQ, reconciliation | Pricing decisions |
| **2. Canonical Data & Features** | Normalised PMS snapshots, provenance/timestamps, property×stay-date feature store (`PropertyDateFeature`), data-quality status | Provider-specific workflow logic |
| **3. Analytics, Live Demand & ML** | Event/POI discovery, geo distance & travel-time relevance, regression/prediction/forecast/event-impact models, time-split backtesting | Channel publishing or unguarded auto-pricing |
| **4. Pricing Optimiser** | Constrained rate optimisation, rules-based fallback, shadow comparison, calculation trace | UI state or external API credentials |
| **5. Approval** | Authorisation evaluation, permission scoping, decision state | Provider-specific rate payloads |
| **6. Publishing** | Rate-update jobs, dispatch, bounded retries, read-back verification | Pricing factor calibration |
| **7. Audit** | Immutable/append-oriented event history & operational visibility | User-facing business calculations |

## Internal API Surface Areas (`#proposal`)

Do not lock syntax/paths until stack & integration contracts are chosen, but plan clean versioned schemas with explicit validation and **idempotency keys** for retriable operations across:

1. Property & channel mapping
2. Pricing configuration
3. Pricing runs
4. Recommendations
5. Approval actions
6. Publishing jobs
7. Publishing attempts & verification
8. Analytics & forecasts
9. Audit history

See also: [[Failure Boundaries & Safe Fallbacks]], [[Canonical Entities & Relationships]].

