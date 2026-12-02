import { describe, it, expect } from 'vitest';
import {
  computeBinaryMetrics,
  computeRegressionMetrics,
  fitLogisticRegression,
  fitRidgeRegression,
  predictLogisticProb,
  predictRidge,
} from './math';
import { optimiseRateConstrained } from './pipeline';
import {
  computeRelevanceScore,
  estimateTravelTimesProxy,
  haversineKm,
} from '../demand/geo';

describe('ML Math, Geo Relevance & Constrained Shadow Optimiser', () => {
  it('fits Ridge regression and improves MAE over naive baseline on synthetic linear data', () => {
    const X: number[][] = [];
    const y: number[] = [];
    for (let i = 0; i < 60; i++) {
      const f1 = 100 + i * 2;
      const f2 = i % 7 >= 5 ? 1 : 0;
      X.push([f1, f2]);
      y.push(f1 * 1.1 + f2 * 35);
    }
    const model = fitRidgeRegression(X.slice(0, 45), y.slice(0, 45), 0.1);
    const preds = X.slice(45).map((r) => predictRidge(model, r));
    const metrics = computeRegressionMetrics(y.slice(45), preds);
    expect(metrics.mae).toBeLessThan(3);
    expect(metrics.r2).toBeGreaterThan(0.98);
  });

  it('fits Logistic regression and calibrates binary probabilities cleanly', () => {
    const X: number[][] = [];
    const y: number[] = [];
    for (let i = 0; i < 80; i++) {
      const highRisk = i % 2 === 0;
      X.push([highRisk ? 90 : 5, highRisk ? 1 : 0]);
      y.push(highRisk ? 1 : 0);
    }
    const cls = fitLogisticRegression(X.slice(0, 60), y.slice(0, 60), { lambda: 0.5, epochs: 250 });
    const probs = X.slice(60).map((r) => predictLogisticProb(cls, r));
    const bin = computeBinaryMetrics(y.slice(60), probs);
    expect(bin.accuracy).toBe(1);
    expect(bin.brierScore).toBeLessThan(0.05);
  });

  it('computes spatial Haversine distance, proxy travel time, and bounded ML relevance', () => {
    const principality = { latitude: 51.4782, longitude: -3.1826 };
    const sloperRoadApprox = { latitude: 51.4728, longitude: -3.2031 };
    const km = haversineKm(principality, sloperRoadApprox);
    expect(km).toBeGreaterThan(1);
    expect(km).toBeLessThan(2.5);

    const tt = estimateTravelTimesProxy(km);
    expect(tt.routingSource).toBe('haversine_proxy');
    expect(tt.estimatedDriveMinutes).toBeGreaterThan(0);

    const highRel = computeRelevanceScore({
      travelMinutes: 5,
      capacity: 74500,
      sourceConfidence: 0.95,
    });
    const lowRel = computeRelevanceScore({
      travelMinutes: 60,
      capacity: 1500,
      sourceConfidence: 0.5,
    });
    expect(highRel).toBeGreaterThan(lowRel);
  });

  it('enforces property floor, ceiling, and daily max change bounds in Constrained Shadow Optimiser', () => {
    const out = optimiseRateConstrained({
      baseRate: 300,
      bedrooms: 3,
      stayDate: '2026-12-19',
      minFloorRate: 80,
      maxCeilingRate: 150,
      maxDailyChangePct: 15,
      currentKnownRate: 100,
      roundingStep: 5,
      daysUntilStay: 10,
      isBankHoliday: false,
      histPropertyOccPct: 65,
      eventImpactLiftPct: 20,
      suite: { adrModel: null, cancelModel: null, occModel: null, versionTag: 'test' },
    });
    expect(out.shadowRate).toBeGreaterThanOrEqual(85);
    expect(out.shadowRate).toBeLessThanOrEqual(115);
    expect(out.shadowRate % 5).toBe(0);
  });
});

