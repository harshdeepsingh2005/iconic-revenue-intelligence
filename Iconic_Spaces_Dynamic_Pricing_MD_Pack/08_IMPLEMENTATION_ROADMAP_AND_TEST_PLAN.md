# Implementation Roadmap and Test Plan

**Product:** Iconic Revenue Intelligence\
**Status:** Proposed sequencing; dates and delivery estimates not yet
agreed

## 1. Delivery principles

-   Validate source data and integration capability before building
    assumptions into code.
-   Deliver a deterministic pricing baseline before advanced ML.
-   Keep recommendations separate from publishing.
-   Test authorisation and safety controls before enabling automation.
-   Do not use fabricated results in demos, reports, or acceptance
    evidence.
-   Treat the two supplied themes as locked UI modes.

## 2. Phase 1 --- Discovery and technical validation

Tasks: - Confirm exact property/unit inventory. - Inspect PMS and
channel-manager data. - Validate Beds24 account/API capabilities. -
Confirm channel rate-write and verification paths. - Audit historical
booking data. - Confirm data definitions and property timezones. -
Select market/event data sources or explicitly defer them. - Finalise
initial canonical entities.

Exit criteria: - Inventory and listing mapping documented. - Sample
source records inspected. - Integration capabilities documented with
evidence. - Data gaps and risks recorded. - Initial schema approved.

## 3. Phase 2 --- Data foundation

Tasks: - Implement ingestion adapters. - Build canonical property,
reservation, availability, and channel data. - Add validation and
deduplication. - Preserve source timestamps and provenance. - Implement
data-quality status and ingestion monitoring.

Exit criteria: - Repeatable imports. - Duplicate handling tested. -
Mapping errors visible. - Data freshness measurable. - No silent loss of
source errors.

## 4. Phase 3 --- Pricing engine V1

Tasks: - Property base rates. - Configurable pricing rules. - Floors and
ceilings. - Weekday and seasonal adjustments. - Occupancy/demand and
lead-time inputs where reliable. - Recommendation explanations. -
Calculation trace and versioning.

Exit criteria: - Deterministic output for identical
inputs/configuration. - Constraint tests pass. - Missing/stale data
behaviour is defined. - Recommendations can be inspected without
publishing.

## 5. Phase 4 --- Recommendation and approval workflow

Tasks: - Recommendation lifecycle. - Review queue. - Approve/reject/edit
actions. - Permission checks. - Audit history. - Bulk action safeguards.

Exit criteria: - Unauthorised users cannot approve. - Edited rates are
traceable. - Manual approval does not implicitly bypass price
constraints. - Every decision is auditable.

## 6. Phase 5 --- Publishing and verification

Tasks: - Channel-manager adapter. - Asynchronous publishing queue. -
Idempotency. - Retry and failure handling. - Read-back/verification
where supported. - Reconciliation and alerts. - Emergency pause.

Exit criteria: - Duplicate dispatch protection tested. - Permanent and
transient errors handled differently. - Submitted and verified states
are distinct. - Failed updates visible to operators. - Live publishing
is disabled by default until explicitly authorised.

## 7. Phase 6 --- UI and analytics

Tasks: - Implement dark and light theme tokens. - Revenue overview. -
Dynamic pricing calendar. - Property detail. - Recommendation review. -
Pricing rules. - Market intelligence where data exists. - Publishing
monitor. - Audit history.

Exit criteria: - Both themes are visually consistent. - Theme switching
does not alter meaning. - Desktop/tablet/mobile layouts tested. -
Financial values and date/time contexts are clear. - No fabricated
production metrics appear.

## 8. Phase 7 --- Forecasting and model-assisted optimisation

Tasks: - Establish statistical baselines. - Train and validate candidate
forecasting models. - Add model versioning. - Introduce
forecast-informed pricing only after evaluation. - Monitor drift and
forecast error.

Exit criteria: - Evaluation methodology documented. - Held-out
performance compared with baseline. - No data leakage. - Rollback path
exists. - Rules-based fallback remains available.

## 9. Phase 8 --- SaaS readiness

Tasks: - Tenant-aware data model. - Tenant isolation. - Organisation
onboarding. - Tenant-specific integrations and pricing policy. -
Subscription and billing. - Plan entitlements. - Support/admin
workflows.

Exit criteria: - Security review completed. - Tenant isolation tests
pass. - Billing and entitlement behaviour documented. - Operational
support process defined.

## 10. Test strategy

### Unit tests

-   Pricing factors and rule evaluation.
-   Floor/ceiling enforcement.
-   Rounding.
-   Currency precision.
-   Date and timezone handling.
-   Permission predicates.
-   State transitions.

### Integration tests

-   PMS/channel-manager ingestion.
-   Mapping and deduplication.
-   Rate-write requests.
-   Authentication expiry.
-   Rate limits.
-   Retry and idempotency.
-   Verification/read-back.

### End-to-end tests

-   Ingest booking and availability data.
-   Generate recommendation.
-   Review and approve.
-   Publish to controlled test listing.
-   Verify rate.
-   Inspect audit trail.

### UI tests

-   Theme switching.
-   Calendar interactions.
-   Filters and date ranges.
-   Approval actions.
-   Responsive layouts.
-   Keyboard navigation.
-   Error and empty states.

### Safety tests

-   Automation disabled by default for unconfigured property.
-   User without permission cannot publish.
-   Stale data blocks or routes according to policy.
-   Price change above configured bound is blocked.
-   Duplicate jobs do not cause duplicate unintended updates.
-   Emergency pause prevents new dispatch.
-   Failed verification is not shown as verified.

## 11. Release gates

Do not enable production automatic publishing until: - Integration
permissions are confirmed. - Property/channel mapping is validated. -
Pricing constraints are configured. - Authorisation scope is approved. -
Failure/retry behaviour is tested. - Verification semantics are known. -
Audit and emergency pause are operational. - A controlled rollout plan
is approved.

## 12. Open delivery decisions

-   Technology stack.
-   Hosting and database.
-   Queue technology.
-   Authentication.
-   CI/CD and environment strategy.
-   Monitoring and alerting.
-   Delivery dates and staffing.
-   Initial release scope and rollout cohort.
