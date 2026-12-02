---
tags:
  - proposal
  - guardrails
  - domain/architecture
source_doc:
  - 02_SYSTEM_ARCHITECTURE.md
  - 09_SECURITY_OPERATIONS_AND_SAAS_READINESS.md
updated: 2026-12-02
---

# Failure Boundaries & Safe Fallbacks

Every boundary in [[Logical Components & Boundaries]] must fail safely without silent corruption or unintended live rate changes:

| Boundary / Failure Scenario | Required Behaviour |
| :--- | :--- |
| **Ingestion failure** | Must **not** silently replace valid canonical data with empty data. |
| **Stale market observation** | Must remain identifiable (provenance/timestamps); never silently fabricate a market adjustment. |
| **Stale required pricing inputs** | Reduce confidence or block automated approval according to policy ([[Constraints, Overrides & Precedence]]). |
| **Pricing service failure** | Must **not** create a publishable recommendation. |
| **Failed approval check** | Must block publishing. |
| **Publishing request sent** | Must **not** be treated as proof of a channel update. |
| **Publishing timeout** | Ambiguous state: check resulting channel state before blindly repeating where possible. |
| **Verification mismatch** | Must remain visible for operator action; keep `last_verified_rate` separate from `last_submitted_rate`. |
| **Connector outage** | Must **not** erase the intended rate or audit trail. |
| **ML model degradation** | Disable or roll back model while preserving transparent rules-based pricing fallback ([[ML Governance & Evaluation]]). |

See also: [[Hard Rules & Guardrails]], [[Authorisation, Auto-Approval & Emergency Controls]].

