import { fitLogisticRegression } from './math';

export interface ElasticityObservation {
  propertyId: string;
  stayDate: string;
  offeredRate: number;
  baseRate: number;
  bedrooms: number;
  isWeekend: boolean;
  month: number;
  booked: number; // 1 = booked on stayDate, 0 = remained unbooked & available
  available?: boolean; // false = blocked/censored (excluded from unbooked opportunity)
  daysToArrival?: number;
  onTheBooksOccPct?: number;
  isHoliday?: boolean;
}

export interface PriceElasticityResult {
  status: 'Estimated' | 'InsufficientEvidence_ConservativeFallback';
  elasticity: number;
  fallbackUsed: boolean;
  isFallbackAssumption: boolean;
  usableForOptimisation: boolean;
  estimationMethod: 'FixedEffectsLogPriceLogistic' | 'ConservativeFallbackAssumption';
  dataQuality: 'Strong' | 'Moderate' | 'Insufficient';
  sampleCount: number;
  bookedCount: number;
  unbookedCount: number;
  censoredCount: number;
  propertyCount: number;
  logPriceStdDev: number;
  estimatedPriceCoef: number;
  standardError: number;
  ciLow: number;
  ciHigh: number;
  reason: string;
}

export const CONSERVATIVE_ELASTICITY_FALLBACK = -0.65;

function fallbackResult(params: {
  sampleCount: number;
  bookedCount: number;
  unbookedCount: number;
  censoredCount: number;
  propertyCount: number;
  logPriceStdDev: number;
  estimatedPriceCoef: number;
  reason: string;
}): PriceElasticityResult {
  return {
    status: 'InsufficientEvidence_ConservativeFallback',
    elasticity: CONSERVATIVE_ELASTICITY_FALLBACK,
    fallbackUsed: true,
    isFallbackAssumption: true,
    usableForOptimisation: false,
    estimationMethod: 'ConservativeFallbackAssumption',
    dataQuality: 'Insufficient',
    sampleCount: params.sampleCount,
    bookedCount: params.bookedCount,
    unbookedCount: params.unbookedCount,
    censoredCount: params.censoredCount,
    propertyCount: params.propertyCount,
    logPriceStdDev: params.logPriceStdDev,
    estimatedPriceCoef: params.estimatedPriceCoef,
    standardError: 0.35,
    ciLow: -1.34,
    ciHigh: 0.04,
    reason: params.reason,
  };
}

/**
 * Estimates booking-conversion price elasticity from paired offered rates (`DailyRateSnapshot`)
 * and stay-date booking outcomes, excluding censored/unavailable dates, applying property-level
 * within-unit demeaning (fixed effects), and controlling for weekend, seasonality, lead time, and holidays.
 *
 * Explicitly checks sample size, offered-price variation, confidence interval sign, and negative demand slope.
 * When historical offered-price snapshots are missing, censored, or confounded (positive slope),
 * returns `InsufficientEvidence_ConservativeFallback` explicitly marked as an assumption.
 */
export function estimatePriceElasticity(observations: ElasticityObservation[]): PriceElasticityResult {
  let censoredCount = 0;
  const valid: ElasticityObservation[] = [];

  for (const o of observations) {
    if (o.available === false && o.booked === 0) {
      censoredCount++;
      continue;
    }
    if (o.offeredRate > 0 && o.baseRate > 0 && Number.isFinite(o.offeredRate / o.baseRate)) {
      valid.push(o);
    }
  }

  const bookedCount = valid.filter((o) => o.booked === 1).length;
  const unbookedCount = valid.length - bookedCount;
  const propertyIds = new Set(valid.map((o) => o.propertyId));
  const propertyCount = propertyIds.size;

  if (valid.length < 60 || bookedCount < 10 || unbookedCount < 10) {
    return fallbackResult({
      sampleCount: valid.length,
      bookedCount,
      unbookedCount,
      censoredCount,
      propertyCount,
      logPriceStdDev: 0,
      estimatedPriceCoef: 0,
      reason: `Insufficient paired uncensored observations (n=${valid.length}, booked=${bookedCount}, unbooked=${unbookedCount}, censored=${censoredCount}). Using conservative fallback assumption ${CONSERVATIVE_ELASTICITY_FALLBACK}.`,
    });
  }

  // Within-property demeaning (property fixed effects) on log(offeredRate / baseRate)
  const propSum = new Map<string, { sum: number; count: number }>();
  const rawLogs = valid.map((o) => Math.log(o.offeredRate / o.baseRate));
  for (let i = 0; i < valid.length; i++) {
    const cur = propSum.get(valid[i].propertyId) || { sum: 0, count: 0 };
    cur.sum += rawLogs[i];
    cur.count++;
    propSum.set(valid[i].propertyId, cur);
  }

  const demeanedLogs = valid.map((o, i) => {
    const p = propSum.get(o.propertyId)!;
    return rawLogs[i] - p.sum / p.count;
  });

  const meanLog = demeanedLogs.reduce((a, b) => a + b, 0) / demeanedLogs.length;
  const stdLog = Math.sqrt(
    demeanedLogs.reduce((s, v) => s + (v - meanLog) * (v - meanLog), 0) / demeanedLogs.length
  );

  if (stdLog < 0.04) {
    return fallbackResult({
      sampleCount: valid.length,
      bookedCount,
      unbookedCount,
      censoredCount,
      propertyCount,
      logPriceStdDev: Number(stdLog.toFixed(4)),
      estimatedPriceCoef: 0,
      reason: `Insufficient within-property offered-price variance (std=${stdLog.toFixed(4)} < 0.04) to identify demand response. Using conservative assumption ${CONSERVATIVE_ELASTICITY_FALLBACK}.`,
    });
  }

  const X = valid.map((o, idx) => {
    const angle = (2 * Math.PI * (o.month - 1)) / 12;
    return [
      demeanedLogs[idx],
      o.isWeekend ? 1 : 0,
      Math.sin(angle),
      Math.cos(angle),
      o.bedrooms,
      (o.daysToArrival ?? 14) / 30,
      o.isHoliday ? 1 : 0,
    ];
  });
  const y = valid.map((o) => o.booked);

  const model = fitLogisticRegression(X, y, { lambda: 4.0, lr: 0.2, epochs: 220 });
  const rawPriceCoef = model.weights[0] / (model.stds[0] || 1);
  const meanBooked = y.reduce((a, b) => a + b, 0) / y.length;
  const impliedElasticity = (1 - meanBooked) * rawPriceCoef;

  // Approximate standard error of elasticity from Fisher information proxy: 1 / sqrt(n * p*(1-p) * var(logPrice))
  const fisherProxy = valid.length * Math.max(0.05, meanBooked * (1 - meanBooked)) * stdLog * stdLog;
  const standardError = Number(((1 - meanBooked) / Math.sqrt(Math.max(1e-6, fisherProxy))).toFixed(3));
  const ciLow = Number((impliedElasticity - 1.96 * standardError).toFixed(3));
  const ciHigh = Number((impliedElasticity + 1.96 * standardError).toFixed(3));

  if (!Number.isFinite(impliedElasticity) || impliedElasticity >= -0.05) {
    return fallbackResult({
      sampleCount: valid.length,
      bookedCount,
      unbookedCount,
      censoredCount,
      propertyCount,
      logPriceStdDev: Number(stdLog.toFixed(4)),
      estimatedPriceCoef: Number(rawPriceCoef.toFixed(3)),
      reason: `Confounded/non-negative price slope (${rawPriceCoef.toFixed(3)}) across ${valid.length} paired uncensored observations (likely peak-date endogeneity). Using conservative assumption ${CONSERVATIVE_ELASTICITY_FALLBACK}.`,
    });
  }

  const bounded = Math.max(-2.5, Math.min(-0.1, Number(impliedElasticity.toFixed(3))));
  const dataQuality = valid.length >= 300 && ciHigh < 0 ? 'Strong' : 'Moderate';

  return {
    status: 'Estimated',
    elasticity: bounded,
    fallbackUsed: false,
    isFallbackAssumption: false,
    usableForOptimisation: ciHigh < 0.05,
    estimationMethod: 'FixedEffectsLogPriceLogistic',
    dataQuality,
    sampleCount: valid.length,
    bookedCount,
    unbookedCount,
    censoredCount,
    propertyCount,
    logPriceStdDev: Number(stdLog.toFixed(4)),
    estimatedPriceCoef: Number(rawPriceCoef.toFixed(3)),
    standardError,
    ciLow: Math.max(-3.5, ciLow),
    ciHigh,
    reason: `Estimated within-property elasticity ${bounded} (95% CI [${Math.max(-3.5, ciLow)}, ${ciHigh}]) across ${valid.length} uncensored observations (${propertyCount} units).`,
  };
}
