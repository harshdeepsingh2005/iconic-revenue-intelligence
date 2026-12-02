---
tags:
  - proposal
  - domain/data-model
source_doc: 04_DATA_MODEL_AND_INTEGRATIONS.md
updated: 2026-12-02
---

# Canonical Entities & Relationships

> [!note] Starting Entity Inventory
> These 27 candidate entities are proposed in `04_DATA_MODEL_AND_INTEGRATIONS.md`. Finalise schema after Phase 1 source inspection ([[Implementation Roadmap & Release Gates]]).

## Core Relationship Diagram

```mermaid
erDiagram
    Organisation ||--o{ Property : manages
    Property ||--o{ UnitRoom : "contains (if multi-unit)"
    Property ||--o{ ChannelListing : "maps via"
    UnitRoom ||--o{ ChannelListing : "maps via"
    Channel ||--o{ ChannelListing : hosts
    ChannelListing ||--o{ Reservation : receives
    Reservation ||--o{ ReservationStatusHistory : tracks
    PricingRun ||--o{ PricingRecommendation : produces
    PricingRecommendation ||--|| RecommendationExplanation : explains
    PricingRecommendation ||--o| Approval : "decided by"
    PricingRecommendation ||--o{ PublishingJob : "triggers"
    PublishingJob ||--o{ PublishingAttempt : executes
    ChannelListing ||--o{ ChannelRateSnapshot : observes
```

## Entity Groups (27 Candidate Entities)

### Tenancy & Access
- `Organisation` — Business/account boundary (enables future SaaS).
- `User` — Authenticated person.
- `Role / Permission` — Access control (align with PMS permission-based RBAC where practical).

### Inventory & Distribution Mapping
- `Property` — Managed property.
- `Unit / Room` — Independently priced inventory inside a multi-unit property.
- `Channel` — OTA or distribution channel.
- `Channel Listing` — Explicit mapping between internal inventory and external listing/rate-plan.

### Operations & Market Signals
- `Reservation` — Booking record.
- `Reservation Status History` — Reservation lifecycle changes.
- `Availability / Inventory` — Available and blocked inventory.
- `Daily Property Performance` — Derived daily performance measures.
- `Daily Market Observation` — External comparable rate observation.
- `Local Event` — Event and holiday signal.

### Pricing & Decisions
- `Pricing Policy` — Reusable policy definition.
- `Property Pricing Configuration` — Property-specific pricing settings.
- `Pricing Rule` — Individual rule and parameters (versioned).
- `Pricing Run` — Execution metadata.
- `Pricing Recommendation` — Recommended nightly price.
- `Recommendation Explanation` — Factor and reason trace.
- `Approval` — User/system decision.

### Governance, ML, Live Demand & Publishing
- `Publishing Job` / `PublishingAttempt` / `ChannelRateSnapshot` — Intended update vs **observed** channel state.
- `PmsDomainEventInbox` — Durable webhook/domain-event inbox (`eventId` idempotency, retry/backoff, dead-letter status, safe replay).
- `LocalEvent` & `LocalAttraction` & `PropertyLocationRelevance` — Discovered events/venues/POIs with coordinates, Haversine distance, estimated travel time, source confidence, and proxy flags.
- `PropertyDateFeature` — Property×stay-date engineered ML feature snapshots with observation timestamps & missing-field flags.
- `EventImpactEstimate`, `ForecastRun`, `ModelVersion`, `DataQualityRecord` — Model lineage, held-out time-split metrics, event-impact estimates, and drift/quality records.
- `Audit Event` — Append-oriented trace of material action.

See also [ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md](../../ICONIC_REVENUE_INTELLIGENCE_ML_AND_LIVE_DEMAND_ADDENDUM.md).

