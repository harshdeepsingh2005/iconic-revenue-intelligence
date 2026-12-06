import { db } from '@/lib/db';
import {
  computeBinaryMetrics,
  computeRegressionMetrics,
  fitLogisticRegression,
  fitRidgeRegression,
  LogisticModelArtifact,
  predictLogisticProb,
  predictRidge,
  RidgeModelArtifact,
} from './math';
import {
  fitGradientBoostedTrees,
  fitRandomForest,
  GradientBoostedArtifact,
  predictGradientBoosted,
  predictRandomForest,
  RandomForestArtifact,
} from './trees';
import {
  CONSERVATIVE_ELASTICITY_FALLBACK,
  ElasticityObservation,
  estimatePriceElasticity,
  PriceElasticityResult,
} from './elasticity';

export const ML_FEATURE_SCHEMA = [
  'baseRate',
  'bedrooms',
  'leadTimeDays',
  'nights',
  'numberOfGuests',
  'isWeekend',
  'isBankHoliday',
  'sinMonth',
  'cosMonth',
  'isBookingCom',
  'isAirbnb',
  'attractionScore',
];

export const OCCUPANCY_FEATURE_SCHEMA = [
  'baseRate',
  'bedrooms',
  'isWeekend',
  'isFriday',
  'isSaturday',
  'isBankHoliday',
  'sinMonth',
  'cosMonth',
  'causalTrailing7dOccPct',
  'causalTrailing28dOccPct',
  'attractionScore',
];

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function splitChronological<T>(items: T[], trainFrac = 0.7, valFrac = 0.15) {
  const n = items.length;
  const trainEnd = Math.max(1, Math.floor(n * trainFrac));
  const valEnd = Math.max(trainEnd + 1, Math.floor(n * (trainFrac + valFrac)));
  return {
    train: items.slice(0, trainEnd),
    val: items.slice(trainEnd, Math.min(valEnd, n)),
    test: items.slice(Math.min(valEnd, n)),
  };
}

function encodeStayFeatures(params: {
  baseRate: number;
  bedrooms: number;
  leadTimeDays: number;
  nights?: number;
  numberOfGuests?: number;
  dow: number;
  month: number;
  isBankHoliday: boolean;
  source: string;
  attractionScore?: number;
}): number[] {
  const angle = (2 * Math.PI * (params.month - 1)) / 12;
  const s = params.source.toLowerCase();
  return [
    params.baseRate,
    params.bedrooms,
    Math.max(0, Math.min(365, params.leadTimeDays)),
    Math.max(1, Math.min(30, params.nights ?? 2)),
    Math.max(1, Math.min(16, params.numberOfGuests ?? Math.max(2, params.bedrooms * 2))),
    params.dow === 5 || params.dow === 6 ? 1 : 0,
    params.isBankHoliday ? 1 : 0,
    Math.sin(angle),
    Math.cos(angle),
    s.includes('booking') ? 1 : 0,
    s.includes('airbnb') ? 1 : 0,
    params.attractionScore ?? 0.35,
  ];
}

function encodeOccFeatures(params: {
  baseRate: number;
  bedrooms: number;
  dow: number;
  month: number;
  isBankHoliday: boolean;
  causal7dOccPct: number;
  causal28dOccPct: number;
  attractionScore?: number;
}): number[] {
  const angle = (2 * Math.PI * (params.month - 1)) / 12;
  return [
    params.baseRate,
    params.bedrooms,
    params.dow === 5 || params.dow === 6 ? 1 : 0,
    params.dow === 5 ? 1 : 0,
    params.dow === 6 ? 1 : 0,
    params.isBankHoliday ? 1 : 0,
    Math.sin(angle),
    Math.cos(angle),
    params.causal7dOccPct,
    params.causal28dOccPct,
    params.attractionScore ?? 0.35,
  ];
}

type StoredModelUnion = RidgeModelArtifact | LogisticModelArtifact | RandomForestArtifact | GradientBoostedArtifact;

function inferStoredModel(
  family: string,
  artifact: StoredModelUnion | null,
  x: number[]
): number | null {
  if (!artifact) return null;
  if (family === 'RidgeRegression') return predictRidge(artifact as RidgeModelArtifact, x);
  if (family === 'LogisticRegression') return predictLogisticProb(artifact as LogisticModelArtifact, x);
  if (family === 'RandomForest') return predictRandomForest(artifact as RandomForestArtifact, x);
  if (family === 'GradientBoostedTrees') return predictGradientBoosted(artifact as GradientBoostedArtifact, x);
  return null;
}

export interface TrainedModelEntry {
  family: string;
  version: string;
  artifact: StoredModelUnion;
}

export interface TrainedMlSuite {
  adrModel: RidgeModelArtifact | null;
  cancelModel: LogisticModelArtifact | null;
  occModel: LogisticModelArtifact | null;
  adrModels?: TrainedModelEntry[];
  cancelModels?: TrainedModelEntry[];
  occModels?: TrainedModelEntry[];
  elasticity?: PriceElasticityResult | null;
  versionTag: string;
}

const ML_SUITE_CACHE = new Map<string, { expiresAt: number; suite: TrainedMlSuite }>();

export function invalidateMlSuiteCache(organisationId?: string) {
  if (organisationId) ML_SUITE_CACHE.delete(organisationId);
  else ML_SUITE_CACHE.clear();
}

export async function loadActiveMlSuite(organisationId: string): Promise<TrainedMlSuite> {
  if (!organisationId || !organisationId.trim()) {
    throw new Error('loadActiveMlSuite requires a valid organisationId.');
  }
  const cached = ML_SUITE_CACHE.get(organisationId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.suite;
  }
  const models = await db.modelVersion.findMany({
    where: { organisationId, deploymentStatus: { in: ['Active', 'Shadow'] } },
    orderBy: [{ deploymentStatus: 'asc' }, { createdAt: 'desc' }], // 'Active' sorts before 'Shadow'
  });

  const collect = (metric: string): TrainedModelEntry[] => {
    const active = models.filter(
      (m) => m.targetMetric === metric && m.deploymentStatus === 'Active'
    );
    // Only evaluate Active model(s) during live pricing runs; fall back to latest Shadow only if none Active
    const candidates =
      active.length > 0
        ? active
        : models.filter((m) => m.targetMetric === metric && m.deploymentStatus === 'Shadow').slice(0, 1);
    const seen = new Set<string>();
    const out: TrainedModelEntry[] = [];
    for (const row of candidates) {
      if (seen.has(row.modelFamily)) continue;
      seen.add(row.modelFamily);
      try {
        out.push({
          family: row.modelFamily,
          version: row.version,
          artifact: JSON.parse(row.artifactJson) as StoredModelUnion,
        });
      } catch {}
    }
    return out;
  };

  const adrModels = collect('adr_demand');
  const cancelModels = collect('cancellation_prob');
  const occModels = collect('occupancy_prob');

  const legacyPick = <T>(entries: TrainedModelEntry[], family: string): T | null =>
    (entries.find((e) => e.family === family)?.artifact as T | undefined) ?? null;

  let elasticity: PriceElasticityResult | null = null;
  const withElasticity = models.find((m) => m.elasticityJson);
  if (withElasticity?.elasticityJson) {
    try {
      elasticity = JSON.parse(withElasticity.elasticityJson) as PriceElasticityResult;
    } catch {}
  }

  const suite: TrainedMlSuite = {
    adrModel: legacyPick<RidgeModelArtifact>(adrModels, 'RidgeRegression'),
    cancelModel: legacyPick<LogisticModelArtifact>(cancelModels, 'LogisticRegression'),
    occModel: legacyPick<LogisticModelArtifact>(occModels, 'LogisticRegression'),
    adrModels,
    cancelModels,
    occModels,
    elasticity,
    versionTag:
      adrModels[0]?.version || cancelModels[0]?.version || occModels[0]?.version || 'none',
  };
  ML_SUITE_CACHE.set(organisationId, { expiresAt: Date.now() + 60_000, suite });
  return suite;
}

function ensemblePredict(
  entries: TrainedModelEntry[] | undefined,
  x: number[],
  fallback: () => number,
  clampRange?: [number, number]
): number {
  if (!entries || entries.length === 0) return fallback();
  // Prefer Active primary model with light blend across available ensemble models
  const preds: number[] = [];
  for (const e of entries) {
    const val = inferStoredModel(e.family, e.artifact, x);
    if (val !== null && Number.isFinite(val)) preds.push(val);
  }
  if (preds.length === 0) return fallback();
  // Weight primary (index 0, Active if present) 60% and average peers 40%
  const primary = preds[0];
  const restMean = preds.length > 1 ? preds.slice(1).reduce((a, b) => a + b, 0) / (preds.length - 1) : primary;
  const blended = preds.length > 1 ? 0.6 * primary + 0.4 * restMean : primary;
  if (clampRange) return Math.max(clampRange[0], Math.min(clampRange[1], blended));
  return blended;
}

/**
 * Constrained shadow optimiser: searches discrete legal prices [floor..ceiling] bounded by maxDailyChangePct
 * and selects the price maximising expected net revenue = price * P(occupied | price) * (1 - P(cancel)).
 * Respects manual overrides and never pushes live OTA rates.
 */
export function optimiseRateConstrained(params: {
  baseRate: number;
  bedrooms: number;
  stayDate: string;
  minFloorRate: number;
  maxCeilingRate: number;
  maxDailyChangePct: number;
  currentKnownRate: number | null;
  roundingStep: number;
  daysUntilStay: number;
  isBankHoliday: boolean;
  histPropertyOccPct: number;
  eventImpactLiftPct: number;
  attractionScore?: number;
  suite: TrainedMlSuite;
}): {
  shadowRate: number;
  predictedBookingProb: number;
  predictedCancelProb: number;
  predictedAdr: number;
  expectedNetRevenue: number;
} {
  const dt = new Date(`${params.stayDate}T12:00:00.000Z`);
  const dow = dt.getUTCDay();
  const month = dt.getUTCMonth() + 1;
  const step = Math.max(1, params.roundingStep);

  let low = params.minFloorRate;
  let high = params.maxCeilingRate;
  const knownIsSane = Boolean(
    params.currentKnownRate &&
      params.currentKnownRate >= params.minFloorRate &&
      params.currentKnownRate <= params.maxCeilingRate &&
      params.currentKnownRate <= params.baseRate * 3
  );
  if (knownIsSane && params.currentKnownRate && params.maxDailyChangePct > 0) {
    low = Math.max(low, params.currentKnownRate * Math.max(0.1, 1 - params.maxDailyChangePct / 100));
    high = Math.min(high, params.currentKnownRate * (1 + params.maxDailyChangePct / 100));
  }
  low = Math.ceil(low / step) * step;
  high = Math.floor(high / step) * step;
  if (high < low) high = low;

  const adrX = encodeStayFeatures({
    baseRate: params.baseRate,
    bedrooms: params.bedrooms,
    leadTimeDays: params.daysUntilStay,
    dow,
    month,
    isBankHoliday: params.isBankHoliday,
    source: 'booking',
    attractionScore: params.attractionScore,
  });
  const basePredictedAdr = ensemblePredict(
    params.suite.adrModels,
    adrX,
    () =>
      params.suite.adrModel
        ? Math.max(params.minFloorRate, predictRidge(params.suite.adrModel, adrX))
        : params.baseRate,
    [params.minFloorRate, params.maxCeilingRate]
  );

  const eventMult = 1 + Math.max(-0.15, Math.min(0.25, params.eventImpactLiftPct / 100));
  const referenceRate = basePredictedAdr * eventMult;

  const cancelX = encodeStayFeatures({
    baseRate: referenceRate,
    bedrooms: params.bedrooms,
    leadTimeDays: params.daysUntilStay,
    dow,
    month,
    isBankHoliday: params.isBankHoliday,
    source: 'booking',
    attractionScore: params.attractionScore,
  });
  const cancelProb = ensemblePredict(
    params.suite.cancelModels,
    cancelX,
    () =>
      params.suite.cancelModel
        ? predictLogisticProb(params.suite.cancelModel, cancelX)
        : 0.35,
    [0.02, 0.95]
  );

  const occX = encodeOccFeatures({
    baseRate: referenceRate,
    bedrooms: params.bedrooms,
    dow,
    month,
    isBankHoliday: params.isBankHoliday,
    causal7dOccPct: params.histPropertyOccPct,
    causal28dOccPct: params.histPropertyOccPct,
    attractionScore: params.attractionScore,
  });
  const baseOccProb = ensemblePredict(
    params.suite.occModels,
    occX,
    () =>
      params.suite.occModel
        ? predictLogisticProb(params.suite.occModel, occX)
        : Math.max(0.2, Math.min(0.85, params.histPropertyOccPct / 100)),
    [0.05, 0.96]
  );

  const elasticityObj = params.suite.elasticity;
  const elasticity = elasticityObj?.elasticity ?? CONSERVATIVE_ELASTICITY_FALLBACK;
  const weakElasticity = !elasticityObj?.usableForOptimisation;
  const optLow = weakElasticity
    ? Math.min(high, Math.max(low, Math.round(referenceRate * 0.92)))
    : low;
  const optHigh = weakElasticity
    ? Math.max(low, Math.min(high, Math.round(referenceRate * 1.08)))
    : high;

  let bestRate = Math.round(referenceRate / step) * step;
  bestRate = Math.max(optLow, Math.min(optHigh, bestRate));
  let bestNetRev = -1;
  let bestOccProb = baseOccProb;

  const stride = optHigh - optLow > 120 ? Math.max(step, Math.round((optHigh - optLow) / 30)) : step;
  for (let cand = optLow; cand <= optHigh; cand += stride) {
    const ratio = cand / Math.max(1, referenceRate);
    const adjOccProb = Math.max(0.05, Math.min(0.98, baseOccProb * Math.pow(ratio, elasticity)));
    const netRev = cand * adjOccProb * (1 - cancelProb);
    if (netRev > bestNetRev) {
      bestNetRev = netRev;
      bestRate = Math.round(cand / step) * step;
      bestOccProb = adjOccProb;
    }
  }

  return {
    shadowRate: Math.max(params.minFloorRate, Math.min(params.maxCeilingRate, bestRate)),
    predictedBookingProb: Number(bestOccProb.toFixed(3)),
    predictedCancelProb: Number(cancelProb.toFixed(3)),
    predictedAdr: Number(referenceRate.toFixed(2)),
    expectedNetRevenue: Number(bestNetRev.toFixed(2)),
  };
}

/**
 * Trains & evaluates ALL baseline + advanced ML model families chronologically (70/15/15 split):
 * - ADR / Demand: Ridge + Random Forest + Gradient Boosted Trees
 * - Cancellation Probability: Logistic + GBDT (Binomial Deviance)
 * - Nightly Occupancy: Logistic + Random Forest + GBDT (Binomial Deviance) with causal trailing momentum & POI relevance
 * - Multi-Horizon Forecast: Ridge-Autoregressive AR(1,7,14) + Exogenous Seasonal/DOW/Holiday Forecaster
 * - Event-Impact Estimation: Empirical difference-in-means
 * Note: Never calls PMS/OTA publishing; trains candidates safely before archiving prior versions.
 */
export async function trainAndBacktestAllModels(options?: {
  activatePassing?: boolean;
  organisationId?: string;
}) {
  const organisationId = options?.organisationId?.trim();
  if (!organisationId) {
    throw new Error('trainAndBacktestAllModels requires a non-empty organisationId.');
  }
  const activatePassing = options?.activatePassing ?? false;
  const now = new Date();
  const todayStr = toDateStr(now);
  const runTag = now.toISOString().slice(11, 19).replace(/:/g, '');
  const versionStamp = `ml-${todayStr}-${runTag}`;
  const [properties, reservations, holidays, attractionLinks, histSnapshots, blockedDates, featureCount] = await Promise.all([
    db.property.findMany({ where: { organisationId }, orderBy: { id: 'asc' } }),
    db.reservation.findMany({ where: { property: { organisationId } }, orderBy: { checkInDate: 'asc' } }),
    db.ukBankHoliday.findMany(),
    db.propertyLocationRelevance.findMany({ where: { targetType: 'attraction', property: { organisationId } } }),
    db.dailyRateSnapshot.findMany({
      where: { stayDate: { lte: todayStr }, property: { organisationId } },
      orderBy: { capturedAt: 'desc' },
      select: { propertyId: true, stayDate: true, rate: true, capturedAt: true, minStay: true },
    }),
    db.blockedDate.findMany({
      where: { property: { organisationId } },
      select: { propertyId: true, startDate: true, endDate: true },
    }),
    db.propertyDateFeature.count({ where: { property: { organisationId } } }),
  ]);

  const propMap = new Map(properties.map((p) => [p.id, p]));
  const holidaySet = new Set(holidays.map((h) => h.date));
  const attractionScoreMap = new Map<string, number>();
  for (const l of attractionLinks) {
    attractionScoreMap.set(
      l.propertyId,
      Math.max(attractionScoreMap.get(l.propertyId) || 0, l.relevanceScore)
    );
  }

  const pastRes = reservations.filter(
    (r) => toDateStr(r.checkInDate) <= todayStr && r.nights > 0
  );

  if (pastRes.length < 40) {
    throw new Error('Insufficient historical reservations (<40) for chronological ML training.');
  }

  // Note: Prior Active/Shadow models are intentionally NOT archived here.
  // They remain intact until candidate models finish training & validation.

  // 1. Booking-level chronological rows (for ADR Regression & Cancellation Prediction)
  const bookingRows = pastRes
    .map((r) => {
      const prop = propMap.get(r.propertyId);
      if (!prop) return null;
      const checkInStr = toDateStr(r.checkInDate);
      const lead = r.bookedAt
        ? Math.max(0, (r.checkInDate.getTime() - r.bookedAt.getTime()) / 86400000)
        : 14;
      const nightlyAdr = r.totalAmount / Math.max(1, r.nights);
      return {
        checkInStr,
        propertyId: r.propertyId,
        source: r.source,
        cancelled: r.status === 'Cancelled' ? 1 : 0,
        nightlyAdr,
        baseRate: prop.baseRate,
        x: encodeStayFeatures({
          baseRate: prop.baseRate,
          bedrooms: prop.bedrooms,
          leadTimeDays: lead,
          nights: r.nights,
          numberOfGuests: r.numberOfGuests,
          dow: r.checkInDate.getUTCDay(),
          month: r.checkInDate.getUTCMonth() + 1,
          isBankHoliday: holidaySet.has(checkInStr),
          source: r.source,
          attractionScore: attractionScoreMap.get(prop.id) ?? 0.35,
        }),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null && x.nightlyAdr > 0 && x.nightlyAdr < 2000);

  const splits = splitChronological(bookingRows);

  // --- A. ADR / Demand Models (Ridge + Random Forest + Gradient Boosted Trees) ---
  const trainAdr = splits.train.filter((r) => r.cancelled === 0);
  const testAdr = splits.test.filter((r) => r.cancelled === 0);
  const adrTrainX = trainAdr.map((r) => r.x);
  const adrTrainY = trainAdr.map((r) => r.nightlyAdr);
  const adrTestX = testAdr.map((r) => r.x);
  const adrTestY = testAdr.map((r) => r.nightlyAdr);
  const adrBaselineMetrics = computeRegressionMetrics(adrTestY, testAdr.map((r) => r.baseRate));

  const ridgeAdr = fitRidgeRegression(adrTrainX, adrTrainY, 8.0);
  const ridgeAdrMetrics = computeRegressionMetrics(adrTestY, adrTestX.map((x) => Math.max(25, predictRidge(ridgeAdr, x))));

  const rfAdr = fitRandomForest(adrTrainX, adrTrainY, ML_FEATURE_SCHEMA, { task: 'regression', nTrees: 24, maxDepth: 5, minSamplesLeaf: 10, seed: 101 });
  const rfAdrMetrics = computeRegressionMetrics(adrTestY, adrTestX.map((x) => Math.max(25, predictRandomForest(rfAdr, x))));

  const gbdtAdr = fitGradientBoostedTrees(adrTrainX, adrTrainY, ML_FEATURE_SCHEMA, { task: 'regression', nEstimators: 35, learningRate: 0.08, maxDepth: 3, minSamplesLeaf: 12, l2Leaf: 8, seed: 202 });
  const gbdtAdrMetrics = computeRegressionMetrics(adrTestY, adrTestX.map((x) => Math.max(25, predictGradientBoosted(gbdtAdr, x))));

  const adrCandidates = [
    { name: 'Iconic Ridge ADR & Demand Regressor', family: 'RidgeRegression', suffix: 'ridge', artifact: ridgeAdr, metrics: ridgeAdrMetrics },
    { name: 'Iconic Random Forest ADR Regressor', family: 'RandomForest', suffix: 'rf-adr', artifact: rfAdr, metrics: rfAdrMetrics },
    { name: 'Iconic Gradient Boosted ADR Regressor (XGBoost-style)', family: 'GradientBoostedTrees', suffix: 'gbdt-adr', artifact: gbdtAdr, metrics: gbdtAdrMetrics },
  ].sort((a, b) => a.metrics.mae - b.metrics.mae);

  const adrWinnerFamily = adrCandidates[0].family;
  const adrPendingModels = adrCandidates.map((c, i) => {
    const beatsBaseline = c.metrics.mae <= adrBaselineMetrics.mae;
    return {
      organisationId,
      name: c.name,
      modelFamily: c.family,
      version: `${versionStamp}-${c.suffix}`,
      targetMetric: 'adr_demand',
      trainWindowStart: splits.train[0]?.checkInStr || todayStr,
      trainWindowEnd: splits.train[splits.train.length - 1]?.checkInStr || todayStr,
      valWindowStart: splits.val[0]?.checkInStr || todayStr,
      valWindowEnd: splits.val[splits.val.length - 1]?.checkInStr || todayStr,
      testWindowStart: splits.test[0]?.checkInStr || todayStr,
      testWindowEnd: splits.test[splits.test.length - 1]?.checkInStr || todayStr,
      sampleCount: trainAdr.length + testAdr.length,
      featureSchemaJson: JSON.stringify(ML_FEATURE_SCHEMA),
      artifactJson: JSON.stringify(c.artifact),
      metricsJson: JSON.stringify(c.metrics),
      baselineMetricsJson: JSON.stringify(adrBaselineMetrics),
      deploymentStatus: activatePassing && i === 0 && beatsBaseline ? 'Active' : 'Shadow',
      notes: `${c.family} evaluated on chronological 70/15/15 split vs Property.baseRate naive baseline.`,
    };
  });

  // --- B. Cancellation Risk Classifiers (Logistic + GBDT Binomial Deviance) ---
  const cancelTrainX = splits.train.map((r) => r.x);
  const cancelTrainY = splits.train.map((r) => r.cancelled);
  const cancelTestX = splits.test.map((r) => r.x);
  const cancelTestY = splits.test.map((r) => r.cancelled);
  const trainMeanCancel = cancelTrainY.reduce((a, b) => a + b, 0) / Math.max(1, cancelTrainY.length);
  const cancelBaseline = computeBinaryMetrics(cancelTestY, cancelTestY.map(() => trainMeanCancel));

  const logCancel = fitLogisticRegression(cancelTrainX, cancelTrainY, { lambda: 3.0, lr: 0.2, epochs: 220 });
  const logCancelMetrics = computeBinaryMetrics(cancelTestY, cancelTestX.map((x) => predictLogisticProb(logCancel, x)));

  const gbdtCancel = fitGradientBoostedTrees(cancelTrainX, cancelTrainY, ML_FEATURE_SCHEMA, { task: 'binary', nEstimators: 35, learningRate: 0.08, maxDepth: 3, minSamplesLeaf: 12, l2Leaf: 6, seed: 303 });
  const gbdtCancelMetrics = computeBinaryMetrics(cancelTestY, cancelTestX.map((x) => predictGradientBoosted(gbdtCancel, x)));

  const cancelCandidates = [
    { name: 'Iconic Cancellation Risk Classifier', family: 'LogisticRegression', suffix: 'log-cancel', artifact: logCancel, metrics: logCancelMetrics },
    { name: 'Iconic GBDT Cancellation Risk Classifier', family: 'GradientBoostedTrees', suffix: 'gbdt-cancel', artifact: gbdtCancel, metrics: gbdtCancelMetrics },
  ].sort((a, b) => a.metrics.brierScore - b.metrics.brierScore);

  const cancelPendingModels = cancelCandidates.map((c, i) => {
    const beatsBaseline = c.metrics.brierScore <= cancelBaseline.brierScore;
    return {
      organisationId,
      name: c.name,
      modelFamily: c.family,
      version: `${versionStamp}-${c.suffix}`,
      targetMetric: 'cancellation_prob',
      trainWindowStart: splits.train[0]?.checkInStr || todayStr,
      trainWindowEnd: splits.train[splits.train.length - 1]?.checkInStr || todayStr,
      valWindowStart: splits.val[0]?.checkInStr || todayStr,
      valWindowEnd: splits.val[splits.val.length - 1]?.checkInStr || todayStr,
      testWindowStart: splits.test[0]?.checkInStr || todayStr,
      testWindowEnd: splits.test[splits.test.length - 1]?.checkInStr || todayStr,
      sampleCount: bookingRows.length,
      featureSchemaJson: JSON.stringify(ML_FEATURE_SCHEMA),
      artifactJson: JSON.stringify(c.artifact),
      metricsJson: JSON.stringify(c.metrics),
      baselineMetricsJson: JSON.stringify(cancelBaseline),
      deploymentStatus: activatePassing && i === 0 && beatsBaseline ? 'Active' : 'Shadow',
      notes: `${c.family} predicting cancellation risk against trailing portfolio cancellation prior.`,
    };
  });

  // --- C. Causal Property×Night Occupancy Matrix & Advanced Classifiers ---
  const minHistDateStr = bookingRows[0]?.checkInStr || todayStr;
  const startDt = new Date(`${minHistDateStr}T00:00:00.000Z`);
  const endDt = new Date(`${todayStr}T00:00:00.000Z`);
  const occSet = new Set<string>();

  for (const r of pastRes) {
    if (r.status === 'Cancelled') continue;
    const cur = new Date(`${toDateStr(r.checkInDate)}T00:00:00.000Z`);
    const out = new Date(`${toDateStr(r.checkOutDate)}T00:00:00.000Z`);
    let g = 0;
    while (cur < out && g < 120) {
      const ds = toDateStr(cur);
      if (ds <= todayStr) occSet.add(`${r.propertyId}::${ds}`);
      cur.setUTCDate(cur.getUTCDate() + 1);
      g++;
    }
  }

  // Ordered calendar date list for strictly causal trailing property occupancy computation
  const calendarDays: string[] = [];
  const cursor = new Date(startDt);
  let dayGuard = 0;
  while (cursor <= endDt && dayGuard < 900) {
    calendarDays.push(toDateStr(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    dayGuard++;
  }

  const propOccSeries = new Map<string, number[]>();
  for (const p of properties) {
    propOccSeries.set(
      p.id,
      calendarDays.map((ds) => (occSet.has(`${p.id}::${ds}`) ? 1 : 0))
    );
  }

  const dailyGrid: Array<{ date: string; dow: number; x: number[]; occupied: number }> = [];
  for (let dIdx = 0; dIdx < calendarDays.length; dIdx++) {
    const ds = calendarDays[dIdx];
    const dt = new Date(`${ds}T12:00:00.000Z`);
    const dow = dt.getUTCDay();
    const month = dt.getUTCMonth() + 1;
    const isBH = holidaySet.has(ds);

    for (const p of properties) {
      const ser = propOccSeries.get(p.id)!;
      // Strictly past slices [dIdx-7..dIdx-1] and [dIdx-28..dIdx-1] -> ZERO future leakage!
      const s7 = ser.slice(Math.max(0, dIdx - 7), dIdx);
      const s28 = ser.slice(Math.max(0, dIdx - 28), dIdx);
      const causal7 = s7.length > 0 ? (s7.reduce((a, b) => a + b, 0) / s7.length) * 100 : 40;
      const causal28 = s28.length > 0 ? (s28.reduce((a, b) => a + b, 0) / s28.length) * 100 : 40;
      dailyGrid.push({
        date: ds,
        dow,
        occupied: ser[dIdx],
        x: encodeOccFeatures({
          baseRate: p.baseRate,
          bedrooms: p.bedrooms,
          dow,
          month,
          isBankHoliday: isBH,
          causal7dOccPct: Number(causal7.toFixed(1)),
          causal28dOccPct: Number(causal28.toFixed(1)),
          attractionScore: attractionScoreMap.get(p.id) ?? 0.35,
        }),
      });
    }
  }

  const occSplits = splitChronological(dailyGrid);
  const occTrainX = occSplits.train.map((d) => d.x);
  const occTrainY = occSplits.train.map((d) => d.occupied);
  const occTestX = occSplits.test.map((d) => d.x);
  const occTestY = occSplits.test.map((d) => d.occupied);
  const occTrainRate = occTrainY.reduce((a, b) => a + b, 0) / Math.max(1, occTrainY.length);
  const occBaseline = computeBinaryMetrics(occTestY, occTestY.map(() => occTrainRate));

  const logOcc = fitLogisticRegression(occTrainX, occTrainY, { lambda: 4.0, lr: 0.2, epochs: 200 });
  const logOccMetrics = computeBinaryMetrics(occTestY, occTestX.map((x) => predictLogisticProb(logOcc, x)));

  const rfOcc = fitRandomForest(occTrainX, occTrainY, OCCUPANCY_FEATURE_SCHEMA, { task: 'binary', nTrees: 24, maxDepth: 5, minSamplesLeaf: 15, seed: 404 });
  const rfOccMetrics = computeBinaryMetrics(occTestY, occTestX.map((x) => predictRandomForest(rfOcc, x)));

  const gbdtOcc = fitGradientBoostedTrees(occTrainX, occTrainY, OCCUPANCY_FEATURE_SCHEMA, { task: 'binary', nEstimators: 35, learningRate: 0.08, maxDepth: 3, minSamplesLeaf: 15, l2Leaf: 10, seed: 505 });
  const gbdtOccMetrics = computeBinaryMetrics(occTestY, occTestX.map((x) => predictGradientBoosted(gbdtOcc, x)));

  const occCandidates = [
    { name: 'Iconic Nightly Occupancy Logistic Classifier', family: 'LogisticRegression', suffix: 'log-occ', artifact: logOcc, metrics: logOccMetrics },
    { name: 'Iconic Random Forest Occupancy Classifier', family: 'RandomForest', suffix: 'rf-occ', artifact: rfOcc, metrics: rfOccMetrics },
    { name: 'Iconic Gradient Boosted Occupancy Classifier', family: 'GradientBoostedTrees', suffix: 'gbdt-occ', artifact: gbdtOcc, metrics: gbdtOccMetrics },
  ].sort((a, b) => a.metrics.brierScore - b.metrics.brierScore);

  const occPendingModels = occCandidates.map((c, i) => {
    const beatsBaseline = c.metrics.brierScore <= occBaseline.brierScore;
    return {
      organisationId,
      name: c.name,
      modelFamily: c.family,
      version: `${versionStamp}-${c.suffix}`,
      targetMetric: 'occupancy_prob',
      trainWindowStart: occSplits.train[0]?.date || todayStr,
      trainWindowEnd: occSplits.train[occSplits.train.length - 1]?.date || todayStr,
      valWindowStart: occSplits.val[0]?.date || todayStr,
      valWindowEnd: occSplits.val[occSplits.val.length - 1]?.date || todayStr,
      testWindowStart: occSplits.test[0]?.date || todayStr,
      testWindowEnd: occSplits.test[occSplits.test.length - 1]?.date || todayStr,
      sampleCount: dailyGrid.length,
      featureSchemaJson: JSON.stringify(OCCUPANCY_FEATURE_SCHEMA),
      artifactJson: JSON.stringify(c.artifact),
      metricsJson: JSON.stringify(c.metrics),
      baselineMetricsJson: JSON.stringify(occBaseline),
      deploymentStatus: activatePassing && i === 0 && beatsBaseline ? 'Active' : 'Shadow',
      notes: `${c.family} using strictly causal 7d/28d property momentum + spatial POI relevance.`,
    };
  });

  // --- D. Ridge-Autoregressive AR(1,7,14) + Exogenous Portfolio Horizon Forecaster ---
  const dailyPortfolioSeries = calendarDays.map((ds, idx) => {
    let occCount = 0;
    for (const p of properties) occCount += propOccSeries.get(p.id)![idx];
    const dt = new Date(`${ds}T12:00:00.000Z`);
    const doy = Math.round((dt.getTime() - new Date(`${ds.slice(0, 4)}-01-01T12:00:00.000Z`).getTime()) / 86400000);
    return {
      date: ds,
      dow: dt.getUTCDay(),
      isHoliday: holidaySet.has(ds) ? 1 : 0,
      sinDoy: Math.sin((2 * Math.PI * doy) / 365),
      cosDoy: Math.cos((2 * Math.PI * doy) / 365),
      occPct: (occCount / Math.max(1, properties.length)) * 100,
    };
  });

  const buildSarimaxX = (vals: number[], idx: number) => {
    const pt = dailyPortfolioSeries[idx] || {
      dow: new Date(now.getTime() + (idx - dailyPortfolioSeries.length + 1) * 86400000).getUTCDay(),
      isHoliday: 0,
      sinDoy: 0,
      cosDoy: 1,
    };
    const lag1 = vals[idx - 1] ?? 50;
    const lag7 = vals[idx - 7] ?? lag1;
    const lag14 = vals[idx - 14] ?? lag7;
    const win7 = vals.slice(Math.max(0, idx - 7), idx);
    const roll7 = win7.length > 0 ? win7.reduce((a, b) => a + b, 0) / win7.length : lag1;
    return [
      lag1,
      lag7,
      lag14,
      roll7,
      pt.dow === 5 ? 1 : 0,
      pt.dow === 6 ? 1 : 0,
      pt.dow === 0 ? 1 : 0,
      pt.isHoliday,
      pt.sinDoy,
      pt.cosDoy,
    ];
  };

  const seriesSplit = splitChronological(dailyPortfolioSeries);
  const rawOccVals = dailyPortfolioSeries.map((p) => p.occPct);
  const sarimaxTrainX: number[][] = [];
  const sarimaxTrainY: number[] = [];
  for (let i = 14; i < seriesSplit.train.length; i++) {
    sarimaxTrainX.push(buildSarimaxX(rawOccVals, i));
    sarimaxTrainY.push(rawOccVals[i]);
  }

  const sarimaxModel = fitRidgeRegression(sarimaxTrainX, sarimaxTrainY, 12.0);
  const testStartIdx = dailyPortfolioSeries.length - seriesSplit.test.length;
  const testActualOcc = seriesSplit.test.map((d) => d.occPct);
  const testPredOcc = seriesSplit.test.map((_, off) => {
    const pred = predictRidge(sarimaxModel, buildSarimaxX(rawOccVals, testStartIdx + off));
    return Math.max(0, Math.min(100, pred));
  });

  const trainOverallMean =
    seriesSplit.train.reduce((acc, d) => acc + d.occPct, 0) / Math.max(1, seriesSplit.train.length);
  const forecastMetrics = computeRegressionMetrics(testActualOcc, testPredOcc);
  const forecastBaseline = computeRegressionMetrics(
    testActualOcc,
    testActualOcc.map(() => trainOverallMean)
  );

  // Build blocked/censored set for elasticity observation filtering
  const blockedSet = new Set<string>();
  for (const b of blockedDates) {
    const cur = new Date(`${toDateStr(b.startDate)}T00:00:00.000Z`);
    const end = new Date(`${toDateStr(b.endDate)}T00:00:00.000Z`);
    let g = 0;
    while (cur <= end && g < 180) {
      blockedSet.add(`${b.propertyId}::${toDateStr(cur)}`);
      cur.setUTCDate(cur.getUTCDate() + 1);
      g++;
    }
  }

  // Deduplicate snapshots per (propertyId, stayDate) — latest capturedAt wins so duplicate snapshots never inflate sample size
  const latestSnapshotByPropDate = new Map<string, (typeof histSnapshots)[number]>();
  for (const snap of histSnapshots) {
    const key = `${snap.propertyId}::${snap.stayDate}`;
    if (!latestSnapshotByPropDate.has(key)) {
      latestSnapshotByPropDate.set(key, snap);
    }
  }

  // Evidence-based price elasticity over deduplicated offered-rate snapshots + outcomes
  const elasticityObs: ElasticityObservation[] = [];
  for (const [key, snap] of latestSnapshotByPropDate.entries()) {
    const p = propMap.get(snap.propertyId);
    if (!p) continue;
    const dt = new Date(`${snap.stayDate}T12:00:00.000Z`);
    const dow = dt.getUTCDay();
    const isBooked = occSet.has(key) ? 1 : 0;
    const isBlocked = blockedSet.has(key);
    elasticityObs.push({
      propertyId: snap.propertyId,
      stayDate: snap.stayDate,
      offeredRate: snap.rate,
      baseRate: p.baseRate,
      bedrooms: p.bedrooms,
      isWeekend: dow === 5 || dow === 6,
      month: dt.getUTCMonth() + 1,
      isHoliday: holidaySet.has(snap.stayDate),
      available: isBlocked && isBooked === 0 ? false : true,
      booked: isBooked,
    });
  }
  const elasticityResult = estimatePriceElasticity(elasticityObs);

  // Atomically archive ONLY superseded models and persist all validated candidates in one transaction.
  // If training/validation failed earlier, no Active or Shadow models are touched.
  const allPendingModels = [
    ...adrPendingModels,
    ...cancelPendingModels,
    ...occPendingModels,
    {
      organisationId,
      name: 'Iconic Ridge-Autoregressive Horizon Forecaster',
      modelFamily: 'RidgeAutoregressiveForecast',
      version: `${versionStamp}-ridge-ar`,
      targetMetric: 'occupancy_forecast',
      trainWindowStart: seriesSplit.train[0]?.date || todayStr,
      trainWindowEnd: seriesSplit.train[seriesSplit.train.length - 1]?.date || todayStr,
      valWindowStart: seriesSplit.val[0]?.date || todayStr,
      valWindowEnd: seriesSplit.val[seriesSplit.val.length - 1]?.date || todayStr,
      testWindowStart: seriesSplit.test[0]?.date || todayStr,
      testWindowEnd: seriesSplit.test[seriesSplit.test.length - 1]?.date || todayStr,
      sampleCount: dailyPortfolioSeries.length,
      featureSchemaJson: JSON.stringify(['lag_1', 'lag_7', 'lag_14', 'roll_7d', 'fri', 'sat', 'sun', 'holiday', 'sinDoy', 'cosDoy']),
      artifactJson: JSON.stringify(sarimaxModel),
      metricsJson: JSON.stringify(forecastMetrics),
      baselineMetricsJson: JSON.stringify(forecastBaseline),
      elasticityJson: JSON.stringify(elasticityResult),
      elasticityStatus: elasticityResult.status,
      deploymentStatus: activatePassing && forecastMetrics.mae <= forecastBaseline.mae ? 'Active' : 'Shadow',
      notes: `Seasonal AR(1,7,14)+Exogenous Ridge forecaster. ${elasticityResult.reason}`,
    },
  ];

  const forecastModelRecord = await db.$transaction(async (tx) => {
    const targetsActivating = Array.from(
      new Set(allPendingModels.filter((m) => m.deploymentStatus === 'Active').map((m) => m.targetMetric))
    );
    await tx.modelVersion.updateMany({
      where: { organisationId, deploymentStatus: 'Shadow' },
      data: { deploymentStatus: 'Archived' },
    });
    if (targetsActivating.length > 0) {
      await tx.modelVersion.updateMany({
        where: {
          organisationId,
          deploymentStatus: 'Active',
          targetMetric: { in: targetsActivating },
        },
        data: { deploymentStatus: 'Archived' },
      });
    }

    let createdForecast: { id: string } | null = null;
    for (const m of allPendingModels) {
      const created = await tx.modelVersion.create({ data: m });
      if (m.targetMetric === 'occupancy_forecast') {
        createdForecast = created;
      }
    }
    return createdForecast!;
  });

  // Iterative recursive forward simulation over 60 days
  const simBuffer = [...rawOccVals];
  const dailyForwardOcc: number[] = [];
  for (let h = 0; h < 60; h++) {
    const dt = new Date(now.getTime() + h * 86400000);
    const ds = toDateStr(dt);
    const dow = dt.getUTCDay();
    const doy = Math.round((dt.getTime() - new Date(`${ds.slice(0, 4)}-01-01T12:00:00.000Z`).getTime()) / 86400000);
    const idx = simBuffer.length;
    const lag1 = simBuffer[idx - 1] ?? 50;
    const lag7 = simBuffer[idx - 7] ?? lag1;
    const lag14 = simBuffer[idx - 14] ?? lag7;
    const win7 = simBuffer.slice(Math.max(0, idx - 7), idx);
    const roll7 = win7.length > 0 ? win7.reduce((a, b) => a + b, 0) / win7.length : lag1;
    const x = [
      lag1,
      lag7,
      lag14,
      roll7,
      dow === 5 ? 1 : 0,
      dow === 6 ? 1 : 0,
      dow === 0 ? 1 : 0,
      holidaySet.has(ds) ? 1 : 0,
      Math.sin((2 * Math.PI * doy) / 365),
      Math.cos((2 * Math.PI * doy) / 365),
    ];
    const nextOcc = Math.max(5, Math.min(98, predictRidge(sarimaxModel, x)));
    simBuffer.push(nextOcc);
    dailyForwardOcc.push(nextOcc);
  }

  const avgPortfolioAdr =
    testAdr.length > 0
      ? testAdr.reduce((s, r) => s + r.nightlyAdr, 0) / testAdr.length
      : properties.reduce((s, p) => s + p.baseRate, 0) / Math.max(1, properties.length);

  const horizonForecasts = [7, 14, 30, 60].map((h) => {
    const slice = dailyForwardOcc.slice(0, h);
    const meanOccPct = Number((slice.reduce((a, b) => a + b, 0) / slice.length).toFixed(1));
    const expectedRoomNights = Math.round((meanOccPct / 100) * properties.length * h);
    return {
      horizonDays: h,
      predictedOccPct: meanOccPct,
      occIntervalLowPct: Math.max(0, Number((meanOccPct - forecastMetrics.rmse).toFixed(1))),
      occIntervalHighPct: Math.min(100, Number((meanOccPct + forecastMetrics.rmse).toFixed(1))),
      expectedRoomNights,
      expectedRevenueGbp: Math.round(expectedRoomNights * avgPortfolioAdr),
    };
  });

  // Per-property 30-day forecasts using property trailing momentum + GBDT models
  const propertyForecasts = properties.map((p) => {
    const ser = propOccSeries.get(p.id) || [];
    const last28 = ser.slice(-28);
    const trail28 = last28.length > 0 ? (last28.reduce((a, b) => a + b, 0) / last28.length) * 100 : 45;
    const last7 = ser.slice(-7);
    const trail7 = last7.length > 0 ? (last7.reduce((a, b) => a + b, 0) / last7.length) * 100 : trail28;
    let occSum = 0;
    let adrSum = 0;
    for (let h = 0; h < 30; h++) {
      const dt = new Date(now.getTime() + h * 86400000);
      const ds = toDateStr(dt);
      const dow = dt.getUTCDay();
      const month = dt.getUTCMonth() + 1;
      const isBH = holidaySet.has(ds);
      const occX = encodeOccFeatures({
        baseRate: p.baseRate,
        bedrooms: p.bedrooms,
        dow,
        month,
        isBankHoliday: isBH,
        causal7dOccPct: trail7,
        causal28dOccPct: trail28,
        attractionScore: attractionScoreMap.get(p.id) ?? 0.35,
      });
      occSum += predictGradientBoosted(gbdtOcc, occX);
      const adrX = encodeStayFeatures({
        baseRate: p.baseRate,
        bedrooms: p.bedrooms,
        leadTimeDays: h,
        dow,
        month,
        isBankHoliday: isBH,
        source: 'booking',
        attractionScore: attractionScoreMap.get(p.id) ?? 0.35,
      });
      adrSum += Math.max(45, predictGradientBoosted(gbdtAdr, adrX));
    }
    const predOccPct = Number(((occSum / 30) * 100).toFixed(1));
    const predAdr = Math.round(adrSum / 30);
    const predNights = Math.round((predOccPct / 100) * 30);
    return {
      propertyId: p.id,
      name: p.name,
      city: p.city || 'Cardiff',
      bedrooms: p.bedrooms,
      predictedOcc30Pct: predOccPct,
      predictedAdr30: predAdr,
      expectedNights30: predNights,
      expectedRevenue30: predNights * predAdr,
    };
  });

  await db.trainingDataset.create({
    data: {
      organisationId,
      version: versionStamp,
      windowStart: minHistDateStr,
      windowEnd: todayStr,
      bookingRowCount: bookingRows.length,
      dailyGridRowCount: dailyGrid.length,
      featureCount,
      qualitySummaryJson: JSON.stringify({
        elasticityStatus: elasticityResult.status,
        elasticitySampleCount: elasticityResult.sampleCount,
        missingCompetitorFeed: !process.env.MARKET_DATA_API_KEY,
      }),
    },
  });

  await db.forecastRun.create({
    data: {
      organisationId,
      modelVersionId: forecastModelRecord.id,
      horizonDays: 60,
      scope: `Portfolio (${properties.length} properties)`,
      outputsJson: JSON.stringify(horizonForecasts),
      metricsSummaryJson: JSON.stringify({ ...forecastMetrics, propertyForecasts, elasticity: elasticityResult }),
      dataCoverageNotes: `${dailyPortfolioSeries.length} historical days evaluated with Ridge-AR + ${properties.length} property-level GBDT forecasts.`,
    },
  });

  // --- E. Empirical Event-Impact Estimation (No blind fixed uplift!) ---
  const treatedOcc: number[] = [];
  const controlOcc: number[] = [];
  for (const pt of dailyPortfolioSeries) {
    if (holidaySet.has(pt.date)) treatedOcc.push(pt.occPct);
    else if (pt.dow === 1 || pt.dow === 5 || pt.dow === 0) controlOcc.push(pt.occPct);
  }

  const holidayAdr: number[] = [];
  const nonHolidayAdr: number[] = [];
  for (const b of bookingRows) {
    if (b.cancelled === 1) continue;
    if (holidaySet.has(b.checkInStr)) holidayAdr.push(b.nightlyAdr);
    else nonHolidayAdr.push(b.nightlyAdr);
  }

  const mean = (arr: number[]) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const tOcc = mean(treatedOcc);
  const cOcc = mean(controlOcc);
  const tAdr = mean(holidayAdr);
  const cAdr = mean(nonHolidayAdr);
  const adrLiftPct = cAdr > 0 ? Number((((tAdr - cAdr) / cAdr) * 100).toFixed(2)) : 0;
  const occLiftPct = Number((tOcc - cOcc).toFixed(2));
  const treatedN = treatedOcc.length;
  const evidenceStrength =
    treatedN >= 15 && holidayAdr.length >= 20
      ? 'Strong'
      : treatedN >= 6 && holidayAdr.length >= 8
      ? 'Moderate'
      : treatedN >= 2
      ? 'Weak'
      : 'InsufficientData';

  const recommendedMaxUpliftPct =
    evidenceStrength === 'Strong' || evidenceStrength === 'Moderate'
      ? Math.max(0, Math.min(18, Number((Math.max(0, adrLiftPct) * 0.65).toFixed(1))))
      : 0;

  const holidayScopeKey =
    organisationId === 'org_iconic_spaces'
      ? 'portfolio::uk_bank_holiday'
      : `${organisationId}::uk_bank_holiday`;
  const liveEventScopeKey =
    organisationId === 'org_iconic_spaces'
      ? 'portfolio::local_concerts_and_sports'
      : `${organisationId}::local_concerts_and_sports`;

  await db.eventImpactEstimate.upsert({
    where: { scopeKey: holidayScopeKey },
    create: {
      organisationId,
      scopeKey: holidayScopeKey,
      eventType: 'PublicHoliday',
      propertyId: null,
      treatedNights: treatedOcc.length,
      controlNights: controlOcc.length,
      treatedOccPct: Number(tOcc.toFixed(1)),
      controlOccPct: Number(cOcc.toFixed(1)),
      occLiftPctPoints: occLiftPct,
      treatedAdr: Number(tAdr.toFixed(2)),
      controlAdr: Number(cAdr.toFixed(2)),
      adrLiftPct,
      evidenceStrength,
      recommendedMaxUpliftPct,
      confidenceScore: evidenceStrength === 'Strong' ? 0.8 : evidenceStrength === 'Moderate' ? 0.62 : 0.35,
      evaluatedWindow: `${minHistDateStr} -> ${todayStr}`,
    },
    update: {
      treatedNights: treatedOcc.length,
      controlNights: controlOcc.length,
      treatedOccPct: Number(tOcc.toFixed(1)),
      controlOccPct: Number(cOcc.toFixed(1)),
      occLiftPctPoints: occLiftPct,
      treatedAdr: Number(tAdr.toFixed(2)),
      controlAdr: Number(cAdr.toFixed(2)),
      adrLiftPct,
      evidenceStrength,
      recommendedMaxUpliftPct,
      confidenceScore: evidenceStrength === 'Strong' ? 0.8 : evidenceStrength === 'Moderate' ? 0.62 : 0.35,
      evaluatedWindow: `${minHistDateStr} -> ${todayStr}`,
      computedAt: new Date(),
    },
  });

  await db.eventImpactEstimate.upsert({
    where: { scopeKey: liveEventScopeKey },
    create: {
      organisationId,
      scopeKey: liveEventScopeKey,
      eventType: 'LiveEvent / Stadium',
      propertyId: null,
      treatedNights: 0,
      controlNights: controlOcc.length,
      treatedOccPct: 0,
      controlOccPct: Number(cOcc.toFixed(1)),
      occLiftPctPoints: 0,
      treatedAdr: 0,
      controlAdr: Number(cAdr.toFixed(2)),
      adrLiftPct: 0,
      evidenceStrength: 'InsufficientData',
      recommendedMaxUpliftPct: 0,
      confidenceScore: 0,
      evaluatedWindow: 'Awaiting TICKETMASTER_API_KEY + historical venue archive',
    },
    update: {
      controlNights: controlOcc.length,
      controlOccPct: Number(cOcc.toFixed(1)),
      controlAdr: Number(cAdr.toFixed(2)),
      computedAt: new Date(),
    },
  });

  await db.auditEvent.create({
    data: {
      organisationId,
      actor: 'ml:advanced-trainer',
      action: 'ADVANCED_ML_SUITE_TRAINED_AND_STARTED',
      scopeType: 'MLPipeline',
      scopeId: versionStamp,
      newValue: `ADR winner=${adrWinnerFamily} MAE £${adrCandidates[0].metrics.mae} (base £${adrBaselineMetrics.mae}); Cancel winner=${cancelCandidates[0].family} Brier ${cancelCandidates[0].metrics.brierScore}; Occ winner=${occCandidates[0].family} Brier ${occCandidates[0].metrics.brierScore}; Ridge-AR MAE ${forecastMetrics.mae}`,
    },
  });

  const nonHolidayLocalEvents = await db.localEvent.count({
    where: { source: { not: 'uk_bank_holiday' } },
  });
  invalidateMlSuiteCache(organisationId);

  return {
    versionStamp,
    models: {
      adrWinner: adrCandidates[0].family,
      adrAll: adrCandidates.map((c) => ({ family: c.family, ...c.metrics })),
      adrBaseline: adrBaselineMetrics,
      cancelWinner: cancelCandidates[0].family,
      cancelAll: cancelCandidates.map((c) => ({ family: c.family, ...c.metrics })),
      cancelBaseline,
      occWinner: occCandidates[0].family,
      occAll: occCandidates.map((c) => ({ family: c.family, ...c.metrics })),
      occBaseline,
      forecast: {
        id: forecastModelRecord.id,
        metrics: forecastMetrics,
        baseline: forecastBaseline,
        horizonForecasts,
      },
    },
    eventImpactSummary: {
      holidayEvidenceStrength: evidenceStrength,
      holidayAdrLiftPct: adrLiftPct,
      holidayOccLiftPctPoints: occLiftPct,
      recommendedMaxUpliftPct,
      localEventEvidence:
        nonHolidayLocalEvents >= 10
          ? 'Empirical'
          : nonHolidayLocalEvents > 0
          ? 'Partial'
          : 'InsufficientData',
    },
  };
}

/**
 * Transactionally promotes a validated Candidate/Shadow ModelVersion to Active,
 * preserving full history and archiving any competing Active model for the same target & org.
 */
export async function promoteModelVersion(
  modelId: string,
  actor: string,
  organisationId = 'org_iconic_spaces'
) {
  return db.$transaction(async (tx) => {
    const target = await tx.modelVersion.findFirst({
      where: { id: modelId, organisationId },
    });
    if (!target) {
      throw new Error('ModelVersion not found for your organisation.');
    }
    if (target.sampleCount < 40) {
      throw new Error(`Model ${target.name} has insufficient sampleCount (${target.sampleCount} < 40) for promotion.`);
    }

    await tx.modelVersion.updateMany({
      where: {
        organisationId,
        targetMetric: target.targetMetric,
        deploymentStatus: 'Active',
        id: { not: target.id },
      },
      data: { deploymentStatus: 'Archived' },
    });

    const promoted = await tx.modelVersion.update({
      where: { id: target.id },
      data: {
        deploymentStatus: 'Active',
        promotedBy: actor,
        promotedAt: new Date(),
      },
    });

    await tx.auditEvent.create({
      data: {
        organisationId,
        actor,
        action: 'MODEL_PROMOTED_TO_ACTIVE',
        scopeType: 'ModelVersion',
        scopeId: promoted.id,
        previousValue: target.deploymentStatus,
        newValue: `${promoted.name} (${promoted.version}) -> Active`,
      },
    });

    invalidateMlSuiteCache(organisationId);
    return promoted;
  });
}

/**
 * Safely rolls back an Active/Shadow ModelVersion to RolledBack and restores
 * the most recent Archived validated replacement if one exists.
 */
export async function rollbackModelVersion(
  modelId: string,
  actor: string,
  organisationId = 'org_iconic_spaces'
) {
  return db.$transaction(async (tx) => {
    const target = await tx.modelVersion.findFirst({
      where: { id: modelId, organisationId },
    });
    if (!target) {
      throw new Error('ModelVersion not found for your organisation.');
    }

    const rolled = await tx.modelVersion.update({
      where: { id: target.id },
      data: { deploymentStatus: 'RolledBack' },
    });

    let restoredId: string | null = null;
    if (target.deploymentStatus === 'Active') {
      const fallback = await tx.modelVersion.findFirst({
        where: {
          organisationId,
          targetMetric: target.targetMetric,
          deploymentStatus: 'Archived',
          sampleCount: { gte: 40 },
          id: { not: target.id },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (fallback) {
        await tx.modelVersion.update({
          where: { id: fallback.id },
          data: { deploymentStatus: 'Active', promotedBy: actor, promotedAt: new Date() },
        });
        restoredId = fallback.id;
      }
    }

    await tx.auditEvent.create({
      data: {
        organisationId,
        actor,
        action: 'MODEL_ROLLED_BACK',
        scopeType: 'ModelVersion',
        scopeId: rolled.id,
        previousValue: target.deploymentStatus,
        newValue: `RolledBack${restoredId ? ` (restored ${restoredId})` : ''}`,
      },
    });

    invalidateMlSuiteCache(organisationId);
    return { rolled, restoredId };
  });
}
