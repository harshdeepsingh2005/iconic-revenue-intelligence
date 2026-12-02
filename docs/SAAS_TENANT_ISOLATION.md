# SaaS Multi-Tenant Isolation Report

**Status:** Implemented & Tested (`prisma/schema.prisma`, API routes, `src/lib/security-and-safeguards.test.ts`)

## Implemented Tenant Boundaries
1. **Schema Coverage (`prisma/schema.prisma`)**:
   - Added `organisationId` + tenant indexes to `PricingRun`, `AuditEvent`, `PmsDomainEventInbox`, `ModelVersion`, `EventImpactEstimate`, `ForecastRun`, `CompetitorObservation`, and `TrainingDataset`.
   - Updated `IntegrationConfig` uniqueness from global `provider` to composite `@@unique([organisationId, provider])`.
   - Added `Organisation.autoPublishEnabled` (`Boolean @default(false)`).
2. **Server-Side Session Scoping**:
   - All API routes (`/api/overview`, `/api/recommendations`, `/api/recommendations/action`, `/api/rules`, `/api/pricing/run`, `/api/ml`, `/api/integrations/sync-pms`, `/api/auth`) resolve `organisationId` strictly from the verified `SessionActor` (`authorizeActiveRequest`), never from request query/body parameters.
   - `approveRecommendations`, `editAndApproveRecommendation`, `rejectRecommendation`, `publishRecommendationsViaPms`, `rollbackPublishingJob`, `getPortfolioAnalytics`, `runPricingEngine`, `promoteModelVersion`, and `rollbackModelVersion` all enforce `organisationId` ownership filters.
3. **Cross-Tenant Integration Test (`src/lib/security-and-safeguards.test.ts`)**:
   - Verified Organisation A (`org_iconic_spaces`) cannot approve Organisation B's (`org_tenant_b_vitest`) recommendation ID and `getPortfolioAnalytics(TEST_ORG_B)` only aggregates Organisation B's properties.
