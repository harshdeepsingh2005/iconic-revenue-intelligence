---
tags:
  - proposal
  - open-question
  - domain/architecture
source_doc: 02_SYSTEM_ARCHITECTURE.md
updated: 2026-12-02
---

# Async Jobs & Environment Strategy

## Asynchronous Processing Candidates (`#proposal`)

Queue tech, concurrency limits, retry policies, and dead-letter handling remain open stack choices. Work suited to async background jobs:

- Historical data imports
- Periodic data refreshes
- Multi-property, multi-date pricing runs
- Forecast generation
- Batch approvals (where policy permits)
- Rate publishing dispatch
- Verification and reconciliation sweeps

## Environment Separation (`#confirmed` principle)

- Maintain separate **development**, **test/staging**, and **production** environments with separate credentials and datasets.
- **No live channel publishing** in development or test unless explicitly isolated and authorised (see [[Hard Rules & Guardrails]]).

## Open Architecture Decisions (`#open-question`)

Tracked in [[Open Questions & Unverified Assumptions]]:
- Modular monolith vs. separately deployed services
- Database & migration tooling
- Queue / background-job technology
- Auth & authorisation provider
- Hosting & deployment model
- Cache strategy
- Observability stack
- Data retention & backup policy
- Future SaaS tenant boundary strategy

