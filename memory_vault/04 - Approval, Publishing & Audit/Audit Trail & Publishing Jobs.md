---
tags:
  - proposal
  - domain/publishing
  - domain/audit
source_doc:
  - 05_APPROVAL_PUBLISHING_AND_AUDIT.md
  - 09_SECURITY_OPERATIONS_AND_SAAS_READINESS.md
updated: 2026-12-02
---

# Audit Trail & Publishing Jobs

## Publishing Job Payload Requirements

Each publishing job should record:
- Recommendation identifier
- Property/unit & channel listing identifiers
- Stay date or date range
- Currency & rate
- Intended effective state
- Authorisation context
- **Idempotency key**
- Creation time & attempt count
- Connector response
- Verification result

## Publishing Reliability Rules

- Always dispatch asynchronously via jobs.
- Protect against duplicate updates (idempotency keys).
- Retry **transient** errors with bounded backoff; **do not** retry permanent validation or permission errors indefinitely.
- Preserve every attempt record.
- Expose failed jobs for operator action.
- Reconcile intended vs. observed rates (`Channel Rate Snapshot`).
- **Timeout ambiguity**: Check resulting channel state before blindly retrying where possible.

## Immutable Audit Requirements

Protect audit records from casual alteration and retain per agreed policy. Record every material action:
- Pricing policy, rule, & base-rate changes
- Manual overrides
- Recommendation approvals & rejections (with reason/comment)
- Automation permission changes
- Publishing requests, connector responses, & verification outcomes
- User & role changes

Each audit entry must capture:
- Actor (user or system)
- Timestamp
- Organisation / property / channel scope
- Previous & new values
- Recommendation, pricing-run, rule/model version, publishing job/attempt, and correlation IDs

