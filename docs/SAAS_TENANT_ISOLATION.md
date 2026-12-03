# SaaS Multi-Tenant Isolation Report

**Status:** Implemented & Tested (`prisma/schema.prisma`, API routes, `src/lib/demand/live-demand.ts`, `src/lib/demand/features.ts`, `src/lib/ml/pipeline.ts`, `src/lib/events/pms-inbox.ts`)

## Implemented Tenant Boundaries
1. **Schema Coverage (`prisma/schema.prisma`)**:
   - Added `organisationId` + indexes to `PricingRun`, `AuditEvent`, `PmsDomainEventInbox`, `ModelVersion`, `EventImpactEstimate`, `ForecastRun`, `CompetitorObservation`, and `TrainingDataset`.
   - Updated `IntegrationConfig` uniqueness to `@@unique([organisationId, provider])`.
   - Added `Organisation.autoPublishEnabled` (`Boolean @default(false)`).
2. **ML & Demand Scoping**:
   - `loadActiveMlSuite(organisationId)` and `trainAndBacktestAllModels({ organisationId })` enforce strict `organisationId` filtering.
   - `recomputePropertyLocationRelevance(organisationId)` computes in memory and transactionally replaces only `PropertyLocationRelevance` rows belonging to `organisationId`'s properties (`LocalAttraction` and `LocalEvent` remain documented global shared reference tables).
   - `buildPropertyDateFeatures({ organisationId })` and `processPendingPmsEvents(limit, organisationId)` filter all queries and inbox processing by `organisationId`.
3. **API Route Enforcement**:
   - All API routes resolve `organisationId` strictly from the verified `SessionActor` (`authorizeActiveRequest`), never from request query/body parameters.
4. **Regression Tests (`src/lib/security-and-safeguards.test.ts`, `src/lib/remediation-regression.test.ts`)**:
   - Verified cross-tenant isolation across `loadActiveMlSuite`, `promoteModelVersion`, `recomputePropertyLocationRelevance`, `buildPropertyDateFeatures`, `approveRecommendations`, `getPortfolioAnalytics`, and `POST /api/recommendations/action`.
