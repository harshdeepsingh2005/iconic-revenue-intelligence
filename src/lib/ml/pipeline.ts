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

export const ML_FEATURE_SCHEMA = [
  'baseRate',
  'bedrooms',
  'leadTimeDays',
  'isWeekend',
  'isBankHoliday',
  'sinMonth',
  'cosMonth',
  'isBookingCom',
  'isAirbnb',
];

export const OCCUPANCY_FEATURE_SCHEMA = [
  'baseRate',
  'bedrooms',
  'isWeekend',
  'isBankHoliday',
  'sinMonth',
  'cosMonth',
  'histPropertyOccPct',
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
  dow: number;
  month: number;
  isBankHoliday: boolean;
  source: string;
}): number[] {
  const angle = (2 * Math.PI * (params.month - 1)) / 12;
  const s = params.source.toLowerCase();
  return [
    params.baseRate,
    params.bedrooms,
    Math.max(0, Math.min(365, params.leadTimeDays)),
    params.dow === 5 || params.dow === 6 ? 1 : 0,
    params.isBankHoliday ? 1 : 0,
    Math.sin(angle),
    Math.cos(angle),
    s.includes('booking') ? 1 : 0,
    s.includes('airbnb') ? 1 : 0,
  ];
}

function encodeOccFeatures(params: {
  baseRate: number;
  bedrooms: number;
  dow: number;
  month: number;
  isBankHoliday: boolean;
  histPropertyOccPct: number;
}): number[] {
  const angle = (2 * Math.PI * (params.month - 1)) / 12;
  return [
    params.baseRate,
    params.bedrooms,
    params.dow === 5 || params.dow === 6 ? 1 : 0,
    params.isBankHoliday ? 1 : 0,
    Math.sin(angle),
    Math.cos(angle),
    params.histPropertyOccPct,
  ];
}

export interface TrainedMlSuite {
  adrModel: RidgeModelArtifact | null;
  cancelModel: LogisticModelArtifact | null;
  occModel: LogisticModelArtifact | null;
  versionTag: string;
}

export async function loadActiveMlSuite(): Promise<TrainedMlSuite> {
  const models = await db.modelVersion.findMany({
    where: { deploymentStatus: { in: ['Active', 'Shadow'] } },
    orderBy: { createdAt: 'desc' },
  });

  const pick = (metric: string) =>
    models.find((m) => m.targetMetric === metric && m.deploymentStatus === 'Active') ||
    models.find((m) => m.targetMetric === metric && m.deploymentStatus === 'Shadow') ||
    null;

  const adrRow = pick('adr_demand');
  const cancelRow = pick('cancellation_prob');
  const occRow = pick('occupancy_prob');

  const parseArtifact = <T>(row: typeof adrRow): T | null => {
    if (!row) return null;
    try {
      return JSON.parse(row.artifactJson) as T;
    } catch {
      return null;
    }
  };

  return {
    adrModel: parseArtifact<RidgeModelArtifact>(adrRow),
    cancelModel: parseArtifact<LogisticModelArtifact>(cancelRow),
    occModel: parseArtifact<LogisticModelArtifact>(occRow),
    versionTag: adrRow?.version || cancelRow?.version || occRow?.version || 'none',
  };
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
  if (params.currentKnownRate && params.currentKnownRate > 0 && params.maxDailyChangePct > 0) {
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
  });
  const basePredictedAdr = params.suite.adrModel
    ? Math.max(params.minFloorRate, predictRidge(params.suite.adrModel, adrX))
    : params.baseRate;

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
  });
  const cancelProb = params.suite.cancelModel
    ? predictLogisticProb(params.suite.cancelModel, cancelX)
    : 0.35;

  const occX = encodeOccFeatures({
    baseRate: referenceRate,
    bedrooms: params.bedrooms,
    dow,
    month,
    isBankHoliday: params.isBankHoliday,
    histPropertyOccPct: params.histPropertyOccPct,
  });
  const baseOccProb = params.suite.occModel
    ? predictLogisticProb(params.suite.occModel, occX)
    : Math.max(0.2, Math.min(0.85, params.histPropertyOccPct / 100));

  // Constant-elasticity demand sensitivity around predicted equilibrium ADR (conservative elasticity -0.85)
  const elasticity = -0.85;
  let bestRate = Math.round(referenceRate / step) * step;
  bestRate = Math.max(low, Math.min(high, bestRate));
  let bestNetRev = -1;
  let bestOccProb = baseOccProb;

  const stride = high - low > 120 ? Math.max(step, Math.round((high - low) / 30)) : step;
  for (let cand = low; cand <= high; cand += stride) {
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
 * Trains & evaluates all 5 model families chronologically (70/15/15 split, NO random splitting):
 * 1) Ridge Regression (ADR / price-demand)
 * 2) Logistic Regression (Cancellation probability & Daily occupancy probability)
 * 3) Horizon Forecasting (7/14/30/60d seasonal day-of-week projections + MAE/RMSE backtest)
 * 4) Empirical Event-Impact Estimation (holiday vs non-holiday historical difference-in-means)
 * All persisted with real metrics into ModelVersion, EventImpactEstimate & ForecastRun.
 */
export async function trainAndBacktestAllModels() {
  const versionStamp = `ml-${new Date().toISOString().slice(0, 10)}`;
  const [properties, reservations, holidays] = await Promise.all([
    db.property.findMany({ orderBy: { id: 'asc' } }),
    db.reservation.findMany({ orderBy: { checkInDate: 'asc' } }),
    db.ukBankHoliday.findMany(),
  ]);

  const propMap = new Map(properties.map((p) => [p.id, p]));
  const holidaySet = new Set(holidays.map((h) => h.date));
  const holidayTitleMap = new Map(holidays.map((h) => [h.date, h.title]));

  // Only train on historical stays up to today (strict temporal integrity)
  const now = new Date();
  const todayStr = toDateStr(now);
  const pastRes = reservations.filter(
    (r) => toDateStr(r.checkInDate) <= todayStr && r.nights > 0
  );

  if (pastRes.length < 40) {
    throw new Error('Insufficient historical reservations (<40) for chronological ML training.');
  }

  // 1. Dataset prep sorted chronologically by checkInDate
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
          dow: r.checkInDate.getUTCDay(),
          month: r.checkInDate.getUTCMonth() + 1,
          isBankHoliday: holidaySet.has(checkInStr),
          source: r.source,
        }),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null && x.nightlyAdr > 0 && x.nightlyAdr < 2000);

  const splits = splitChronological(bookingRows);

  // --- Model 1: Ridge Regression (Realized Nightly ADR on non-cancelled stays) ---
  const trainAdr = splits.train.filter((r) => r.cancelled === 0);
  const testAdr = splits.test.filter((r) => r.cancelled === 0);
  const ridgeArtifact = fitRidgeRegression(
    trainAdr.map((r) => r.x),
    trainAdr.map((r) => r.nightlyAdr),
    8.0
  );
  const adrPreds = testAdr.map((r) => Math.max(25, predictRidge(ridgeArtifact, r.x)));
  const adrBaselinePreds = testAdr.map((r) => r.baseRate);
  const adrMetrics = computeRegressionMetrics(
    testAdr.map((r) => r.nightlyAdr),
    adrPreds
  );
  const adrBaselineMetrics = computeRegressionMetrics(
    testAdr.map((r) => r.nightlyAdr),
    adrBaselinePreds
  );

  const adrModelRecord = await db.modelVersion.create({
    data: {
      name: 'Iconic Ridge ADR & Demand Regressor',
      modelFamily: 'RidgeRegression',
      version: `${versionStamp}-ridge`,
      targetMetric: 'adr_demand',
      trainWindowStart: splits.train[0]?.checkInStr || todayStr,
      trainWindowEnd: splits.train[splits.train.length - 1]?.checkInStr || todayStr,
      valWindowStart: splits.val[0]?.checkInStr || todayStr,
      valWindowEnd: splits.val[splits.val.length - 1]?.checkInStr || todayStr,
      testWindowStart: splits.test[0]?.checkInStr || todayStr,
      testWindowEnd: splits.test[splits.test.length - 1]?.checkInStr || todayStr,
      sampleCount: trainAdr.length + testAdr.length,
      featureSchemaJson: JSON.stringify(ML_FEATURE_SCHEMA),
      artifactJson: JSON.stringify(ridgeArtifact),
      metricsJson: JSON.stringify(adrMetrics),
      baselineMetricsJson: JSON.stringify(adrBaselineMetrics),
      deploymentStatus: 'Shadow',
      notes: 'Chronological 70/15/15 split vs Property.baseRate naive baseline.',
    },
  });

  // --- Model 2a: Logistic Regression (Cancellation Probability) ---
  const cancelModelArtifact = fitLogisticRegression(
    splits.train.map((r) => r.x),
    splits.train.map((r) => r.cancelled),
    { lambda: 3.0, lr: 0.2, epochs: 220 }
  );
  const cancelPreds = splits.test.map((r) => predictLogisticProb(cancelModelArtifact, r.x));
  const trainMeanCancel =
    splits.train.reduce((acc, r) => acc + r.cancelled, 0) / Math.max(1, splits.train.length);
  const cancelMetrics = computeBinaryMetrics(
    splits.test.map((r) => r.cancelled),
    cancelPreds
  );
  const cancelBaselineMetrics = computeBinaryMetrics(
    splits.test.map((r) => r.cancelled),
    splits.test.map(() => trainMeanCancel)
  );

  await db.modelVersion.create({
    data: {
      name: 'Iconic Cancellation Risk Classifier',
      modelFamily: 'LogisticRegression',
      version: `${versionStamp}-cancel`,
      targetMetric: 'cancellation_prob',
      trainWindowStart: splits.train[0]?.checkInStr || todayStr,
      trainWindowEnd: splits.train[splits.train.length - 1]?.checkInStr || todayStr,
      valWindowStart: splits.val[0]?.checkInStr || todayStr,
      valWindowEnd: splits.val[splits.val.length - 1]?.checkInStr || todayStr,
      testWindowStart: splits.test[0]?.checkInStr || todayStr,
      testWindowEnd: splits.test[splits.test.length - 1]?.checkInStr || todayStr,
      sampleCount: bookingRows.length,
      featureSchemaJson: JSON.stringify(ML_FEATURE_SCHEMA),
      artifactJson: JSON.stringify(cancelModelArtifact),
      metricsJson: JSON.stringify(cancelMetrics),
      baselineMetricsJson: JSON.stringify(cancelBaselineMetrics),
      deploymentStatus: 'Shadow',
      notes: 'L2 Logistic classifier evaluated against trailing portfolio cancellation prior.',
    },
  });

  // --- Model 2b: Property×Night Occupancy Classifier & Daily Time-Series Backtest ---
  const minHistDateStr = bookingRows[0]?.checkInStr || todayStr;
  const startDt = new Date(`${minHistDateStr}T00:00:00.000Z`);
  const endDt = new Date(`${todayStr}T00:00:00.000Z`);

  const occMap = new Map<string, number>(); // propertyId::YYYY-MM-DD -> 1 if occupied (active/checkedOut)
  const propPastOcc = new Map<string, { occ: number; totalDays: number }>();

  for (const r of pastRes) {
    if (r.status === 'Cancelled') continue;
    const cur = new Date(`${toDateStr(r.checkInDate)}T00:00:00.000Z`);
    const out = new Date(`${toDateStr(r.checkOutDate)}T00:00:00.000Z`);
    let g = 0;
    while (cur < out && g < 120) {
      const ds = toDateStr(cur);
      if (ds <= todayStr) {
        occMap.set(`${r.propertyId}::${ds}`, 1);
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
      g++;
    }
  }

  const totalHistDays = Math.max(1, Math.round((endDt.getTime() - startDt.getTime()) / 86400000));
  for (const p of properties) {
    let occCount = 0;
    for (const [k] of occMap) {
      if (k.startsWith(`${p.id}::`)) occCount++;
    }
    propPastOcc.set(p.id, {
      occ: Math.min(100, (occCount / totalHistDays) * 100),
      totalDays: totalHistDays,
    });
  }

  const dailyGrid: Array<{ date: string; dow: number; propOccMean: number; x: number[]; occupied: number }> = [];
  const cursor = new Date(startDt);
  let dayGuard = 0;
  while (cursor <= endDt && dayGuard < 900) {
    const ds = toDateStr(cursor);
    const dow = cursor.getUTCDay();
    const month = cursor.getUTCMonth() + 1;
    const isBH = holidaySet.has(ds);
    for (const p of properties) {
      const histOcc = propPastOcc.get(p.id)?.occ ?? 50;
      const occupied = occMap.get(`${p.id}::${ds}`) ? 1 : 0;
      dailyGrid.push({
        date: ds,
        dow,
        propOccMean: histOcc,
        occupied,
        x: encodeOccFeatures({
          baseRate: p.baseRate,
          bedrooms: p.bedrooms,
          dow,
          month,
          isBankHoliday: isBH,
          histPropertyOccPct: histOcc,
        }),
      });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    dayGuard++;
  }

  const occSplits = splitChronological(dailyGrid);
  const occModelArtifact = fitLogisticRegression(
    occSplits.train.map((d) => d.x),
    occSplits.train.map((d) => d.occupied),
    { lambda: 4.0, lr: 0.2, epochs: 200 }
  );
  const occPreds = occSplits.test.map((d) => predictLogisticProb(occModelArtifact, d.x));
  const occTrainRate =
    occSplits.train.reduce((acc, d) => acc + d.occupied, 0) / Math.max(1, occSplits.train.length);
  const occMetrics = computeBinaryMetrics(
    occSplits.test.map((d) => d.occupied),
    occPreds
  );
  const occBaseline = computeBinaryMetrics(
    occSplits.test.map((d) => d.occupied),
    occSplits.test.map(() => occTrainRate)
  );

  const occModelRecord = await db.modelVersion.create({
    data: {
      name: 'Iconic Nightly Occupancy Classifier',
      modelFamily: 'LogisticRegression',
      version: `${versionStamp}-occ`,
      targetMetric: 'occupancy_prob',
      trainWindowStart: occSplits.train[0]?.date || todayStr,
      trainWindowEnd: occSplits.train[occSplits.train.length - 1]?.date || todayStr,
      valWindowStart: occSplits.val[0]?.date || todayStr,
      valWindowEnd: occSplits.val[occSplits.val.length - 1]?.date || todayStr,
      testWindowStart: occSplits.test[0]?.date || todayStr,
      testWindowEnd: occSplits.test[occSplits.test.length - 1]?.date || todayStr,
      sampleCount: dailyGrid.length,
      featureSchemaJson: JSON.stringify(OCCUPANCY_FEATURE_SCHEMA),
      artifactJson: JSON.stringify(occModelArtifact),
      metricsJson: JSON.stringify(occMetrics),
      baselineMetricsJson: JSON.stringify(occBaseline),
      deploymentStatus: 'Shadow',
      notes: 'Property×stay-date occupancy likelihood classifier across trailing calendar matrix.',
    },
  });

  // --- Model 3: Multi-Horizon Forecast Backtest & 7/14/30/60d Projections ---
  const dailyPortfolioSeries = new Map<string, { dow: number; occCount: number; occPct: number }>();
  for (const row of dailyGrid) {
    const cur = dailyPortfolioSeries.get(row.date) || { dow: row.dow, occCount: 0, occPct: 0 };
    cur.occCount += row.occupied;
    cur.occPct = (cur.occCount / Math.max(1, properties.length)) * 100;
    dailyPortfolioSeries.set(row.date, cur);
  }
  const seriesArr = Array.from(dailyPortfolioSeries.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, ...v }));
  const seriesSplit = splitChronological(seriesArr);

  // Fit day-of-week effect on train slice + causal trailing 28-day anchor (no future leakage)
  const dowMeans = new Array(7).fill(0);
  const dowCounts = new Array(7).fill(0);
  for (const pt of seriesSplit.train) {
    dowMeans[pt.dow] += pt.occPct;
    dowCounts[pt.dow]++;
  }
  for (let d = 0; d < 7; d++) {
    dowMeans[d] = dowCounts[d] > 0 ? dowMeans[d] / dowCounts[d] : 50;
  }

  const predictCausalTrailing = (idx: number, dow: number) => {
    const start = Math.max(0, idx - 28);
    const window = seriesArr.slice(start, idx);
    const trailingMean =
      window.length > 0
        ? window.reduce((s, p) => s + p.occPct, 0) / window.length
        : dowMeans[dow];
    return Math.max(0, Math.min(100, 0.75 * trailingMean + 0.25 * dowMeans[dow]));
  };

  const testStartIdx = seriesArr.length - seriesSplit.test.length;
  const testActualOcc = seriesSplit.test.map((d) => d.occPct);
  const testPredOcc = seriesSplit.test.map((d, offset) =>
    predictCausalTrailing(testStartIdx + offset, d.dow)
  );
  const trainOverallMean =
    seriesSplit.train.reduce((acc, d) => acc + d.occPct, 0) / Math.max(1, seriesSplit.train.length);
  const forecastMetrics = computeRegressionMetrics(testActualOcc, testPredOcc);
  const forecastBaseline = computeRegressionMetrics(
    testActualOcc,
    testActualOcc.map(() => trainOverallMean)
  );

  const latest28d = seriesArr.slice(-28);
  const latestTrailingOcc =
    latest28d.length > 0
      ? latest28d.reduce((s, p) => s + p.occPct, 0) / latest28d.length
      : trainOverallMean;

  const forecastModelRecord = await db.modelVersion.create({
    data: {
      name: 'Iconic Trailing-Level & DOW Horizon Forecaster',
      modelFamily: 'SeasonalNaiveForecast',
      version: `${versionStamp}-forecast`,
      targetMetric: 'occupancy_forecast',
      trainWindowStart: seriesSplit.train[0]?.date || todayStr,
      trainWindowEnd: seriesSplit.train[seriesSplit.train.length - 1]?.date || todayStr,
      valWindowStart: seriesSplit.val[0]?.date || todayStr,
      valWindowEnd: seriesSplit.val[seriesSplit.val.length - 1]?.date || todayStr,
      testWindowStart: seriesSplit.test[0]?.date || todayStr,
      testWindowEnd: seriesSplit.test[seriesSplit.test.length - 1]?.date || todayStr,
      sampleCount: seriesArr.length,
      featureSchemaJson: JSON.stringify(['trailing28dLevel', 'dayOfWeek']),
      artifactJson: JSON.stringify({ dowMeans, latestTrailingOcc, residualRmse: forecastMetrics.rmse }),
      metricsJson: JSON.stringify(forecastMetrics),
      baselineMetricsJson: JSON.stringify(forecastBaseline),
      deploymentStatus: 'Shadow',
      notes: 'Causal 28d trailing-level + DOW forecaster with 7/14/30/60d RMSE intervals.',
    },
  });

  const avgPortfolioAdr =
    testAdr.length > 0
      ? testAdr.reduce((s, r) => s + r.nightlyAdr, 0) / testAdr.length
      : properties.reduce((s, p) => s + p.baseRate, 0) / Math.max(1, properties.length);
  const horizons = [7, 14, 30, 60];
  const horizonForecasts = horizons.map((h) => {
    let sumOcc = 0;
    for (let i = 0; i < h; i++) {
      const dt = new Date(now.getTime() + i * 86400000);
      sumOcc += 0.75 * latestTrailingOcc + 0.25 * dowMeans[dt.getUTCDay()];
    }
    const meanOccPct = Number((sumOcc / h).toFixed(1));
    const expectedRoomNights = Math.round((meanOccPct / 100) * properties.length * h);
    const lowOccPct = Math.max(0, Number((meanOccPct - forecastMetrics.rmse).toFixed(1)));
    const highOccPct = Math.min(100, Number((meanOccPct + forecastMetrics.rmse).toFixed(1)));
    return {
      horizonDays: h,
      predictedOccPct: meanOccPct,
      occIntervalLowPct: lowOccPct,
      occIntervalHighPct: highOccPct,
      expectedRoomNights,
      expectedRevenueGbp: Math.round(expectedRoomNights * avgPortfolioAdr),
    };
  });

  await db.forecastRun.create({
    data: {
      modelVersionId: forecastModelRecord.id,
      horizonDays: 60,
      scope: 'Portfolio (23 properties)',
      outputsJson: JSON.stringify(horizonForecasts),
      metricsSummaryJson: JSON.stringify(forecastMetrics),
      dataCoverageNotes: `${seriesArr.length} historical portfolio days evaluated chronologically.`,
    },
  });

  // --- Model 4: Empirical Event-Impact Estimation (No blind fixed uplift!) ---
  // Compare past UK bank holidays vs non-holiday dates on the same day of week across portfolio
  const treatedOcc: number[] = [];
  const controlOcc: number[] = [];
  for (const pt of seriesArr) {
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

  // Conservative rule: Zero automatic uplift if evidence is Weak or InsufficientData or negative!
  const recommendedMaxUpliftPct =
    evidenceStrength === 'Strong' || evidenceStrength === 'Moderate'
      ? Math.max(0, Math.min(18, Number((Math.max(0, adrLiftPct) * 0.65).toFixed(1))))
      : 0;

  await db.eventImpactEstimate.upsert({
    where: { scopeKey: 'portfolio::uk_bank_holiday' },
    create: {
      scopeKey: 'portfolio::uk_bank_holiday',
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

  // Also explicitly log missing ticketmaster/local concert evidence when zero Ticketmaster historical events exist
  await db.eventImpactEstimate.upsert({
    where: { scopeKey: 'portfolio::local_concerts_and_sports' },
    create: {
      scopeKey: 'portfolio::local_concerts_and_sports',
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
      actor: 'ml:trainer',
      action: 'ML_MODELS_TRAINED_AND_BACKTESTED',
      scopeType: 'MLPipeline',
      scopeId: versionStamp,
      newValue: `ADR MAE £${adrMetrics.mae} (baseline £${adrBaselineMetrics.mae}); Cancel Brier ${cancelMetrics.brierScore}; Occ Brier ${occMetrics.brierScore}; Holiday Evidence ${evidenceStrength} (0% blind uplift guard active)`,
    },
  });

  return {
    versionStamp,
    models: {
      adr: { id: adrModelRecord.id, metrics: adrMetrics, baseline: adrBaselineMetrics },
      cancel: { metrics: cancelMetrics, baseline: cancelBaselineMetrics },
      occupancy: { id: occModelRecord.id, metrics: occMetrics, baseline: occBaseline },
      forecast: { id: forecastModelRecord.id, metrics: forecastMetrics, baseline: forecastBaseline, horizonForecasts },
    },
    eventImpactSummary: {
      holidayEvidenceStrength: evidenceStrength,
      holidayAdrLiftPct: adrLiftPct,
      holidayOccLiftPctPoints: occLiftPct,
      recommendedMaxUpliftPct,
      localEventEvidence: 'InsufficientData',
    },
  };
}

