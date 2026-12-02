import { fitLogisticRegression } from './math';

export interface ElasticityObservation {
  propertyId: string;
  stayDate: string;
  offeredRate: number;
  baseRate: number;
  bedrooms: number;
  isWeekend: boolean;
  month: number;
  booked: number; // 1 = occupied/booked on stayDate, 0 = remained unbooked/available
}

export interface PriceElasticityResult {
  status: 'Estimated' | 'InsufficientEvidence_ConservativeFallback';
  elasticity: number;
  fallbackUsed: boolean;
  sampleCount: number;
  logPriceStdDev: number;
  estimatedPriceCoef: number;
  reason: string;
}

export const CONSERVATIVE_ELASTICITY_FALLBACK = -0.65;

/**
 * Estimates booking-conversion price elasticity from paired offered rates (`DailyRateSnapshot`)
 * and stay-date booking outcomes, controlling for weekend, seasonality, and bedrooms.
 *
 * Explicitly checks sample size, offered-price variation, and negative demand slope.
 * When historical offered-price snapshots are missing, censored, or confounded (positive slope),
 * returns `InsufficientEvidence_ConservativeFallback` instead of fabricating an elasticity curve.
 */
export function estimatePriceElasticity(observations: ElasticityObservation[]): PriceElasticityResult {
  const valid = observations.filter(
    (o) => o.offeredRate > 0 && o.baseRate > 0 && Number.isFinite(o.offeredRate / o.baseRate)
  );

  if (valid.length < 60) {
    return {
      status: 'InsufficientEvidence_ConservativeFallback',
      elasticity: CONSERVATIVE_ELASTICITY_FALLBACK,
      fallbackUsed: true,
      sampleCount: valid.length,
      logPriceStdDev: 0,
      estimatedPriceCoef: 0,
      reason: `Only ${valid.length} paired offered-rate & outcome observations (< 60 minimum). Using conservative fallback ${CONSERVATIVE_ELASTICITY_FALLBACK}.`,
    };
  }

  const logRatios = valid.map((o) => Math.log(o.offeredRate / o.baseRate));
  const meanLog = logRatios.reduce((a, b) => a + b, 0) / logRatios.length;
  const stdLog = Math.sqrt(
    logRatios.reduce((s, v) => s + (v - meanLog) * (v - meanLog), 0) / logRatios.length
  );

  if (stdLog < 0.04) {
    return {
      status: 'InsufficientEvidence_ConservativeFallback',
      elasticity: CONSERVATIVE_ELASTICITY_FALLBACK,
      fallbackUsed: true,
      sampleCount: valid.length,
      logPriceStdDev: Number(stdLog.toFixed(4)),
      estimatedPriceCoef: 0,
      reason: `Insufficient offered-price variance (std=${stdLog.toFixed(4)} < 0.04) to identify demand response.`,
    };
  }

  const X = valid.map((o, idx) => {
    const angle = (2 * Math.PI * (o.month - 1)) / 12;
    return [logRatios[idx], o.isWeekend ? 1 : 0, Math.sin(angle), Math.cos(angle), o.bedrooms];
  });
  const y = valid.map((o) => o.booked);

  const model = fitLogisticRegression(X, y, { lambda: 4.0, lr: 0.2, epochs: 220 });
  // Convert standardized coefficient back to natural log-price units
  const rawPriceCoef = model.weights[0] / (model.stds[0] || 1);
  const meanBooked = y.reduce((a, b) => a + b, 0) / y.length;
  // Approximate average elasticity d(log P(book)) / d(log price) ≈ (1 - meanP) * beta_log_price
  const impliedElasticity = (1 - meanBooked) * rawPriceCoef;

  if (!Number.isFinite(impliedElasticity) || impliedElasticity >= -0.05) {
    return {
      status: 'InsufficientEvidence_ConservativeFallback',
      elasticity: CONSERVATIVE_ELASTICITY_FALLBACK,
      fallbackUsed: true,
      sampleCount: valid.length,
      logPriceStdDev: Number(stdLog.toFixed(4)),
      estimatedPriceCoef: Number(rawPriceCoef.toFixed(3)),
      reason: `Confounded/non-negative price slope (${rawPriceCoef.toFixed(3)}) across ${valid.length} paired observations (likely peak-date endogeneity). Using conservative fallback ${CONSERVATIVE_ELASTICITY_FALLBACK}.`,
    };
  }

  const bounded = Math.max(-2.5, Math.min(-0.1, Number(impliedElasticity.toFixed(3))));
  return {
    status: 'Estimated',
    elasticity: bounded,
    fallbackUsed: false,
    sampleCount: valid.length,
    logPriceStdDev: Number(stdLog.toFixed(4)),
    estimatedPriceCoef: Number(rawPriceCoef.toFixed(3)),
    reason: `Estimated elasticity ${bounded} across ${valid.length} paired offered-rate observations (std(log ratio)=${stdLog.toFixed(3)}).`,
  };
}

