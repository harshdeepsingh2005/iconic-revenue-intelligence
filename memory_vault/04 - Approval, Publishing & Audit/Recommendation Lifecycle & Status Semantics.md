---
tags:
  - proposal
  - guardrails
  - domain/publishing
source_doc: 05_APPROVAL_PUBLISHING_AND_AUDIT.md
updated: 2026-12-02
---

# Recommendation Lifecycle & Status Semantics

## Proposed State Machine (`#proposal` — finalise transitions in code)

```mermaid
stateDiagram-v2
    [*] --> GENERATED
    GENERATED --> NEEDS_REVIEW
    GENERATED --> AUTO_APPROVED: "Only if all policy gates pass"

    NEEDS_REVIEW --> APPROVED
    NEEDS_REVIEW --> REJECTED
    NEEDS_REVIEW --> EDITED_AND_APPROVED

    APPROVED --> QUEUED_FOR_PUBLISH
    EDITED_AND_APPROVED --> QUEUED_FOR_PUBLISH
    AUTO_APPROVED --> QUEUED_FOR_PUBLISH

    QUEUED_FOR_PUBLISH --> PUBLISHING
    PUBLISHING --> PUBLISHED
    PUBLISHING --> FAILED

    PUBLISHED --> VERIFIED: "Read-back matches intended"
    FAILED --> RETRY_OR_MANUAL: "Operator / bounded retry"
```

## Mandatory Status Distinctions (`#confirmed` rule)

> [!danger] Never Collapse into a Single `published` Flag
> The UI and API **must** distinguish all 8 states below, and keep `last_verified_rate` separate from `last_submitted_rate`.

| Status | Meaning |
| :--- | :--- |
| **Recommended** | Calculated by the pricing engine |
| **Approved** | Authorised for distribution (manual or policy-authorised) |
| **Queued** | Accepted into the asynchronous publishing queue |
| **Submitted** | Sent to the external channel/channel-manager connector |
| **Accepted** | Connector/channel acknowledged the request |
| **Verified** | **Observed** channel state matches the intended state |
| **Failed** | Publishing or verification failed |
| **Unknown** | Outcome cannot currently be established (e.g., timeout awaiting reconciliation) |

