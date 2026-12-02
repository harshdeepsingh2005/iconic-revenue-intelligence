---
tags:
  - proposal
  - domain/security
  - domain/saas
source_doc: 09_SECURITY_OPERATIONS_AND_SAAS_READINESS.md
updated: 2026-12-02
---

# Security, Operations & SaaS Readiness

## Identity, Access & Secrets

- Secure auth & session handling + least-privilege **permission-based RBAC** (aligned with Iconic Spaces PMS direction where practical).
- Scope access by **organisation** and **property**.
- Separate permissions for: **viewing**, **configuring**, **approving**, and **publishing** (plus explicit **automation** permissions).
- Secrets management: store credentials in a secrets manager, never commit to git, never expose in frontend code, redact from logs/errors, rotate on policy, separate dev/test/prod credentials.
- Data protection: encrypt in transit & at rest, restrict guest/reservation PII access, define backup/retention/deletion policies, complete legal/contractual review pre-rollout.

## Operational Monitoring Signals

Track in production:
- Ingestion success & freshness; data validation failures
- Pricing run duration, failures, & missing inputs
- Forecast/model errors
- Recommendations awaiting review
- Publishing queue depth, API errors, rate limits, & verification mismatches
- Authentication failures & emergency pause state

## Incident & Recovery Controls

- Global, property-level, and channel-level publishing pauses ([[Authorisation, Auto-Approval & Emergency Controls]])
- Credential revocation & manual rate correction workflow
- Failed-job review & post-outage reconciliation
- Tested backup & restore process + documented incident ownership/escalation

## Future SaaS Readiness (`#proposal` — deferred from V1 billing/admin)

Keep room in the architecture for:
- Tenant IDs on tenant-owned records & strict DB/API isolation
- Tenant-specific credentials, connectors, pricing rules, & model config
- Per-tenant RBAC, onboarding/offboarding, data export/deletion, support access controls
- Subscription plans, entitlements, & usage metering

> [!note] V1 Scope Boundary
> Do **not** implement billing or complex tenant administration in the initial Iconic Spaces release unless scope explicitly changes.

