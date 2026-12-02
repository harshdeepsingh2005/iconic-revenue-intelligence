# Security, Operations, and SaaS Readiness

**Product:** Iconic Revenue Intelligence\
**Status:** Recommended baseline

## 1. Security goals

Protect property, reservation, commercial, user, and integration data.
Ensure that only authorised users and system policies can approve or
publish pricing changes.

## 2. Identity and access

Recommended controls: - Secure authentication and session handling. -
Role-based access control. - Organisation and property scoping. -
Least-privilege permissions. - Separate permissions for viewing,
configuring, approving, and publishing. - Explicit automation
permissions. - Prompt revocation of access when a user or integration is
no longer authorised.

The broader Iconic Spaces PMS discussions also identified
permission-based RBAC as a recommended direction. Align the revenue
product with that model where practical.

## 3. Integration secrets

-   Store credentials in an appropriate secrets manager.
-   Do not commit credentials to source control.
-   Do not expose tokens in frontend code.
-   Redact secrets from logs and error messages.
-   Rotate credentials according to an agreed policy.
-   Scope credentials to the minimum required operations.
-   Separate development, test, and production credentials.

## 4. Data protection

-   Encrypt traffic in transit.
-   Use encryption at rest where supported by the chosen infrastructure.
-   Restrict access to reservation and guest information.
-   Retain only data required for defined product purposes.
-   Define backup, retention, and deletion policies.
-   Review applicable contractual and legal requirements before
    production rollout.

## 5. Auditability

Audit material actions: - Pricing policy changes. - Base-rate changes. -
Manual overrides. - Recommendation approvals and rejections. -
Automation permission changes. - Publishing requests. - Connector
responses. - Verification outcomes. - User and role changes.

Audit entries should include actor, time, scope, action, previous/new
values where relevant, and correlation identifiers.

## 6. Operational monitoring

Monitor: - Ingestion success and freshness. - Data validation
failures. - Pricing run duration and failures. - Missing inputs. -
Forecast/model errors. - Recommendations awaiting review. - Publishing
queue depth. - API errors and rate limits. - Verification mismatches. -
Authentication failures. - Emergency pause state.

## 7. Incident and recovery controls

Provide: - Global publishing pause. - Property-level pause. -
Channel-level pause. - Credential revocation. - Manual rate correction
procedure. - Failed-job review. - Reconciliation after an outage. -
Backup and restore process. - Documented incident ownership and
escalation.

## 8. Safe fallback behaviour

-   If external market data is unavailable, do not silently fabricate a
    market adjustment.
-   If required pricing inputs are stale, reduce confidence or block
    automated approval according to policy.
-   If the pricing service fails, do not create a publishable
    recommendation.
-   If a publishing request times out, establish the resulting channel
    state before retrying where possible.
-   Preserve last verified rate separately from intended and submitted
    values.
-   Keep a transparent rules-based fallback if model-assisted pricing is
    later disabled.

## 9. SaaS readiness

Future multi-tenant design should consider: - Tenant identifiers on
tenant-owned records. - Tenant isolation in database access and APIs. -
Tenant-specific credentials and connectors. - Tenant-specific pricing
rules and model configuration. - Role and permission boundaries per
tenant. - Subscription plans and entitlements. - Usage metering. -
Tenant onboarding and offboarding. - Support access controls. - Data
export and deletion processes.

Do not implement billing or complex tenant administration in the initial
Iconic Spaces release unless the product scope explicitly changes.

## 10. Operational decisions still open

-   Hosting provider.
-   Database and backup solution.
-   Secrets manager.
-   Authentication provider.
-   Logging and monitoring platform.
-   Alert routing.
-   Data retention periods.
-   Incident response ownership.
-   SaaS tenant isolation model.
-   Compliance and contractual review.
