---
tags:
  - proposal
  - guardrails
  - domain/publishing
source_doc: 05_APPROVAL_PUBLISHING_AND_AUDIT.md
updated: 2026-12-02
---

# Authorisation, Auto-Approval & Emergency Controls

## 10 Authorisation Dimensions

Automatic publishing is governed by explicit settings across:
1. Organisation-level permission
2. Property-level permission (**recommended safe default: OFF for new properties**)
3. Channel-level permission
4. User role & permission
5. Allowed price-change range
6. Minimum confidence / data-quality threshold
7. Permitted date horizon
8. Excluded dates
9. Manual override precedence
10. Emergency pause / kill switch

## 9 Mandatory Pre-Auto-Approval Checks

Before any recommendation transitions to `AUTO_APPROVED`, verify ALL of:
1. Automation is enabled for the relevant scope.
2. Actor/system policy has permission.
3. Property & channel mappings are valid.
4. Required input data is sufficiently fresh.
5. Recommendation passed all pricing constraints.
6. Change magnitude is within configured bounds.
7. Confidence / data-quality threshold is met.
8. Date is not excluded or manually overridden.
9. No conflicting approval or publishing job exists.

*If any check fails -> route to `NEEDS_REVIEW` or block according to severity.*

## Manual Review Experience (`05`, `06`)

Authorised operators must be able to:
- Compare `current`, `recommended`, `approved`, and `published` rates side-by-side.
- Read explanation, confidence, and data freshness.
- Approve, reject, or **edit rate before approval** (keeping edited rates traceable and subject to constraints).
- Bulk-approve selected property/date ranges with full preview and identical policy checks.

## Emergency Controls

Must provide:
- **Global publishing pause**
- **Property-level pause**
- **Channel-level pause**
- Credential revocation procedure
- Manual correction workflow
- Visibility of **all pending jobs** before resuming automation

> [!warning] Open Policy Detail
> Emergency pause must prevent new automated jobs from being dispatched; handling of already-submitted in-flight jobs must be documented separately.

