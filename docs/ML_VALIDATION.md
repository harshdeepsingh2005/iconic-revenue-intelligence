# ML Validation & Governance Report

**Status:** Implemented & Tested (`src/lib/ml/pipeline.ts`, `src/lib/ml/elasticity.ts`, `src/lib/ml/pipeline.test.ts`)

## Implemented & Tested
1. **Failure-Safe Model Lifecycle (`Candidate -> Shadow -> Active -> Archived / RolledBack`)**:
   - Training (`trainAndBacktestAllModels`) computes and backtests all candidate models on chronological splits (`70/15/15`) before touching database model statuses.
   - Prior `Active` models are **never** archived during training when `activatePassing` is `false`; if training fails, existing `Active` models remain intact.
   - Added transactional `promoteModelVersion()` and `rollbackModelVersion()` in `src/lib/ml/pipeline.ts`, enforcing `sampleCount >= 40`, archiving competing `Active` models for the same `(organisationId, targetMetric)`, recording `promotedBy`/`promotedAt`, and writing `AuditEvent` entries.
2. **Accurate Model Naming**:
   - Renamed the autoregressive horizon forecaster from `SARIMAX` to `Iconic Ridge-Autoregressive Horizon Forecaster` (`modelFamily: 'RidgeAutoregressiveForecast'`) to match its actual Ridge AR(1,7,14) + exogenous implementation.
3. **Evidence-Based Price Elasticity (`src/lib/ml/elasticity.ts`)**:
   - Excludes censored/blocked unavailable dates (`available === false`) from unbooked opportunity.
   - Uses within-property demeaned `log(offeredRate / baseRate)` (fixed effects) with weekend, seasonal, lead-time, and holiday controls.
   - Reports sample size, booked/unbooked/censored counts, property coverage, standard error proxy, 95% confidence interval (`ciLow`, `ciHigh`), `dataQuality`, and `usableForOptimisation`.
   - Explicitly falls back to `CONSERVATIVE_ELASTICITY_FALLBACK = -0.65` (`InsufficientEvidence_ConservativeFallback`, `isFallbackAssumption: true`) when sample size is small, price variance is low, or observational offered prices are confounded.

## Verification
- `npm test` (`src/lib/ml/pipeline.test.ts` + `src/lib/security-and-safeguards.test.ts`): all ML & elasticity tests passing (`20/20` total suite).
