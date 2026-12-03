# ML Validation & Governance Report

**Status:** Implemented & Tested (`src/lib/ml/pipeline.ts`, `src/lib/ml/elasticity.ts`, `src/lib/ml/pipeline.test.ts`, `src/lib/remediation-regression.test.ts`)

## Implemented & Tested
1. **Organisation-Scoped Model Loading & Training**:
   - `loadActiveMlSuite(organisationId: string)` requires a non-empty `organisationId` and loads only that tenant's `Active` / `Shadow` models.
   - `trainAndBacktestAllModels` scopes properties, reservations, historical snapshots, blocked dates, `PropertyDateFeature`, `ModelVersion`, `TrainingDataset`, `ForecastRun`, and `EventImpactEstimate` by `organisationId`.
2. **Failure-Safe Candidate-to-Active Lifecycle**:
   - All model families (`adr_demand`, `cancellation_prob`, `occupancy_prob`, `occupancy_forecast`) are trained and backtested in memory before any DB mutation.
   - Inside a single `db.$transaction`, only superseded `Shadow` / `Active` models of that `organisationId` are archived *before* inserting the new validated candidates, preventing candidate self-archival and preserving `Active` models on training failure.
   - Transactional `promoteModelVersion()` and `rollbackModelVersion()` enforce `organisationId` ownership, `sampleCount >= 40`, single `Active` model per `(organisationId, targetMetric)`, `promotedBy`/`promotedAt` lineage, and `AuditEvent` logging.
3. **Accurate Model Naming**:
   - Renamed the autoregressive horizon forecaster to `Iconic Ridge-Autoregressive Horizon Forecaster` (`modelFamily: 'RidgeAutoregressiveForecast'`).
4. **Evidence-Based Price Elasticity (`src/lib/ml/elasticity.ts`)**:
   - Deduplicates repeated `(propertyId, stayDate)` snapshots (latest `observationTimestamp` wins) so duplicates never inflate `sampleCount`.
   - Excludes both censored (`available === false`) and unknown (`available === 'unknown'`) unbooked dates.
   - Uses within-property demeaned `log(offeredRate / baseRate)` (fixed effects) with weekend, seasonal, lead-time, OTB occupancy, and holiday controls.
   - Constrains `optimiseRateConstrained` to a conservative `±8%` band around reference rate when `usableForOptimisation === false`.

## Verification
- `npm test`: `4` test files, `26/26` tests passing.
