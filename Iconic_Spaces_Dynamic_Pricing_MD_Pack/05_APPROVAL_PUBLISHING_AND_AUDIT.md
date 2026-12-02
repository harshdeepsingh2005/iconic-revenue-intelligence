# Recommendation Approval, Publishing, and Audit Specification

**Product:** Iconic Revenue Intelligence\
**Status:** Hybrid operating model confirmed; detailed policy values
open

## 1. Confirmed operating model

The platform supports: - Pricing recommendations. - Manual review and
approval. - Manual editing before approval. - Automatic publishing only
when authorised by explicit policy and permissions.

A generated recommendation is not automatically a live channel rate.

## 2. Lifecycle

Proposed lifecycle:

``` text
GENERATED
   |
   +--> NEEDS_REVIEW
   |       |
   |       +--> APPROVED
   |       +--> REJECTED
   |       +--> EDITED_AND_APPROVED
   |
   +--> AUTO_APPROVED (only if policy permits)
               |
               v
        QUEUED_FOR_PUBLISH
               |
               v
           PUBLISHING
            /     \
           v       v
      PUBLISHED   FAILED
           |       |
           v       v
       VERIFIED  RETRY / MANUAL ACTION
```

The exact state machine and transitions must be finalised during
implementation.

## 3. Authorisation dimensions

Automatic publishing should be governed by explicit settings: -
Organisation-level permission. - Property-level permission. -
Channel-level permission. - User role and permission. - Allowed
price-change range. - Minimum confidence/data-quality threshold. -
Permitted date horizon. - Excluded dates. - Manual override
precedence. - Emergency pause/kill switch.

New properties should not be assumed to be authorised for automatic
publishing. Recommended safe default: automation disabled until
explicitly configured.

## 4. Manual review experience

An authorised user should be able to: - Review recommendations by
property/date. - Compare current, recommended, approved, and published
rates. - Read the recommendation explanation. - Inspect confidence and
data freshness. - Approve or reject. - Edit the rate before approval. -
Approve a selected group of dates. - See the publishing state after
approval.

Bulk actions should show the affected property/date range and enforce
the same policy checks as individual actions.

## 5. Automatic approval checks

Before auto-approval, evaluate: - Automation is enabled for the relevant
scope. - Actor/system policy has permission. - Property and channel
mappings are valid. - Required data is sufficiently fresh. -
Recommendation passed pricing constraints. - Change magnitude is within
configured bounds. - Confidence/data-quality threshold is met. - Date is
not excluded or manually overridden. - No conflicting approval or
publishing job exists.

If a check fails, route to manual review or block the action according
to severity.

## 6. Publishing job requirements

A publishing job should include: - Recommendation identifier. -
Property/unit and channel listing identifiers. - Stay date or date
range. - Currency and rate. - Intended effective state. - Authorisation
context. - Idempotency key. - Creation time. - Attempt count. -
Connector response. - Verification result.

## 7. Reliability

-   Use asynchronous jobs for publishing.
-   Protect against duplicate updates.
-   Retry transient errors with bounded backoff.
-   Do not retry permanent validation or permission errors indefinitely.
-   Preserve each attempt.
-   Expose failed jobs for operator action.
-   Reconcile intended and observed rates.
-   Keep last verified rate separate from last submitted rate.

A timeout after submission is ambiguous: the system must check the
resulting channel state before blindly repeating an operation where
possible.

## 8. Status semantics

The UI and API must distinguish: - Recommended: calculated by the
pricing engine. - Approved: authorised for distribution. - Queued:
accepted into the publishing queue. - Submitted: sent to the external
connector. - Accepted: connector/channel acknowledged the request. -
Verified: observed channel state matches intended state. - Failed:
publishing or verification failed. - Unknown: outcome cannot currently
be established.

Do not collapse these into a single "published" flag.

## 9. Audit requirements

Record: - User/system actor. - Timestamp. -
Organisation/property/channel scope. - Previous and new value. -
Recommendation and pricing-run references. - Rule/model version. -
Approval/rejection decision. - Reason/comment where provided. -
Publishing job and attempt identifiers. - Connector response. -
Verification outcome.

Audit records should be protected from casual alteration and retained
according to an agreed policy.

## 10. Emergency controls

Provide: - Global publishing pause. - Property-level pause. -
Channel-level pause. - Credential revocation procedure. - Manual
correction workflow. - Visibility of all pending jobs before resuming
automation.

The emergency pause must prevent new automated jobs from being
dispatched. Handling already-submitted jobs must be documented
separately.
