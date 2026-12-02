# System Architecture Specification

**Product:** Iconic Revenue Intelligence\
**Status:** Proposed logical architecture; implementation stack not yet
selected

## 1. Architecture goals

-   Separate pricing calculation from UI presentation.
-   Separate canonical business data from provider-specific payloads.
-   Make ingestion, analytics, pricing, approvals, and publishing
    independently testable.
-   Preserve traceability from input data through recommendation to
    verified channel outcome.
-   Support safe operation when data sources or external integrations
    fail.
-   Leave a path to future multi-tenant SaaS without overbuilding the
    first customer release.

## 2. Logical components

### 2.1 Ingestion adapters

Connect to PMS, channel manager, OTA/channel feeds, and approved
external market/event sources. Adapters should translate provider
payloads into canonical internal records.

### 2.2 Validation and canonical data layer

Validate required fields, dates, currency, property mapping, duplicate
records, source timestamps, and state consistency. Preserve provenance
and ingestion status.

### 2.3 Analytics and demand intelligence

Calculate historical occupancy, ADR, RevPAR, booking pace, lead-time
distributions, seasonality, and other derived signals. Produce forecasts
only when supported by adequate data and validated methods.

### 2.4 Pricing optimiser

Accept a property/date context, pricing policy, validated signals, and
constraints. Return a recommendation, explanation, calculation trace,
and confidence/data-quality metadata.

### 2.5 Decision and authorisation service

Determine whether a recommendation requires manual review or qualifies
for automatic approval under explicit policies. Enforce user permissions
and property/channel scope.

### 2.6 Publishing service

Create rate-update jobs, dispatch through the selected channel
connector, record responses, retry safely, and verify the resulting
state where the integration permits.

### 2.7 Audit and observability

Record material actions and system outcomes. Provide operational
visibility into data freshness, pricing runs, queue health, publishing
errors, and verification mismatches.

## 3. Logical data flow

``` text
PMS / Reservation / Availability / Channel / Market Data
                         |
                         v
                Ingestion Adapters
                         |
                         v
              Validation and Mapping
                         |
                         v
                Canonical Data Layer
                         |
             +-----------+-----------+
             |                       |
             v                       v
      Historical Analytics      External Signals
             |                       |
             +-----------+-----------+
                         |
                         v
                Demand Intelligence
                         |
                         v
                  Pricing Engine
                         |
                         v
              Recommendation Records
                         |
                         v
              Approval / Authorisation
                    /          \
             Manual review    Auto-authorised
                    \          /
                         v
                 Publishing Queue
                         |
                         v
                Channel Connector
                         |
                         v
              Response and Verification
                         |
                         v
                 Audit / Monitoring
```

## 4. Service boundaries

The exact deployment topology is open. The logical boundaries should
exist even if the first implementation deploys several components
together.

  ---------------------------------------------------------------------------
  Component               Responsibility              Must not own
  ----------------------- --------------------------- -----------------------
  Ingestion               Provider communication and  Pricing decisions
                          mapping                     

  Canonical data          Normalised business records Provider-specific
                                                      workflow logic

  Analytics               Derived metrics and         Channel publishing
                          forecasts                   

  Pricing                 Recommendation calculation  UI state or API
                                                      credentials

  Approval                Authorisation and decision  Provider-specific rate
                          state                       payloads

  Publishing              Dispatch, retry,            Pricing factor
                          verification                calibration

  Audit                   Immutable/append-oriented   User-facing business
                          event history               calculations
  ---------------------------------------------------------------------------

## 5. API design principles

Potential internal API areas: - Property and channel mapping. - Pricing
configuration. - Pricing runs. - Recommendations. - Approval actions. -
Publishing jobs. - Publishing attempts and verification. - Analytics and
forecasts. - Audit history.

Use explicit request/response schemas and version them. Validate all
inputs. Use stable identifiers and idempotency keys for operations that
may be retried.

Do not finalise endpoint paths or technology-specific API syntax until
the stack and integration contracts are selected.

## 6. Asynchronous processing

The following work is a candidate for background processing: -
Historical data imports. - Periodic data refresh. - Pricing runs over
multiple properties and dates. - Forecast generation. - Batch approvals
where permitted. - Rate publishing. - Verification and reconciliation.

Queue implementation, concurrency limits, retry policy, and dead-letter
handling remain technology decisions.

## 7. Failure boundaries

-   An ingestion failure must not silently replace valid data with empty
    data.
-   A stale market observation must be identifiable.
-   A pricing failure must not create a publishable recommendation.
-   A failed approval check must prevent publishing.
-   A publishing request must not be treated as proof of a channel
    update.
-   A verification mismatch must remain visible for operator action.
-   A connector outage must not erase the intended rate or audit trail.

## 8. Environment and deployment considerations

Define separate development, test/staging, and production environments.
Use environment-specific credentials and data. Do not use live channel
publishing in development or test unless explicitly isolated and
authorised.

The hosting provider, database, job queue, authentication provider,
secrets manager, logging platform, and deployment pipeline are not yet
confirmed.

## 9. Architecture decisions still required

-   Monolith with modular boundaries versus separately deployed
    services.
-   Database and migration tooling.
-   Queue/background-job technology.
-   Authentication and authorisation provider.
-   Hosting and deployment model.
-   Cache strategy.
-   Observability stack.
-   Data retention and backup policy.
-   Tenant boundary strategy for future SaaS.
