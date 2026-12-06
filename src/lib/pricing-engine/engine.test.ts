import { describe, it, expect } from 'vitest';
import { calculateNightlyRecommendation, PricingEngineInputs } from './engine';
import { verifyPmsWebhookSignature } from '../pms-client';
import crypto from 'crypto';

function baseInput(overrides: Partial<PricingEngineInputs> = {}): PricingEngineInputs {
  const now = new Date('2026-12-02T00:00:00.000Z');
  return {
    propertyId: 'prop_smoobu_2630083',
    stayDate: '2026-12-10', // Thursday
    currency: 'GBP',
    baseRate: 120,
    weekendRate: 150,
    currentKnownRate: 120,
    defaultMinStay: 2,
    minFloorRate: 70,
    maxCeilingRate: 300,
    maxDailyChangePct: 25,
    weekendMultiplier: 1.25,
    roundingStep: 1,
    excludedDates: [],
    manualOverride: null,
    isOccupiedOrBlocked: false,
    daysUntilStay: 8,
    portfolioOccupancyNext30Pct: 50,
    holidayTitle: null,
    lastIngestionAt: now,
    now,
    ...overrides,
  };
}

describe('Deterministic V1 Pricing Engine', () => {
  it('enforces floor and ceiling constraints', () => {
    const floored = calculateNightlyRecommendation(
      baseInput({ baseRate: 40, minFloorRate: 75, currentKnownRate: null })
    );
    expect(floored.eligible).toBe(true);
    expect(floored.recommendedRate).toBe(75);
    expect(floored.constraintsApplied).toContain('FLOOR_CLAMP');

    const capped = calculateNightlyRecommendation(
      baseInput({
        baseRate: 290,
        maxCeilingRate: 300,
        holidayTitle: 'Christmas Day',
        currentKnownRate: null,
      })
    );
    expect(capped.recommendedRate).toBe(300);
    expect(capped.constraintsApplied).toContain('CEILING_CLAMP');
  });

  it('rejects missing or zero base rates', () => {
    const res = calculateNightlyRecommendation(baseInput({ baseRate: 0 }));
    expect(res.eligible).toBe(false);
    expect(res.dataQualityStatus).toBe('Insufficient');
  });

  it('marks unavailable inventory and excluded dates as ineligible', () => {
    const occupied = calculateNightlyRecommendation(baseInput({ isOccupiedOrBlocked: true }));
    expect(occupied.eligible).toBe(false);
    expect(occupied.constraintsApplied).toContain('UNAVAILABLE_INVENTORY');

    const excluded = calculateNightlyRecommendation(
      baseInput({ excludedDates: ['2026-12-10'] })
    );
    expect(excluded.eligible).toBe(false);
    expect(excluded.constraintsApplied).toContain('EXCLUDED_DATE');
  });

  it('flags stale ingestion timestamps without failing calculation', () => {
    const staleDate = new Date('2026-11-20T00:00:00.000Z');
    const res = calculateNightlyRecommendation(baseInput({ lastIngestionAt: staleDate }));
    expect(res.eligible).toBe(true);
    expect(res.dataQualityStatus).toBe('Stale');
    expect(res.confidenceScore).toBeLessThan(0.6);
    expect(res.constraintsApplied).toContain('STALE_INPUT_DATA');
  });

  it('gives manual override precedence while enforcing hard floor/ceiling', () => {
    const res = calculateNightlyRecommendation(
      baseInput({
        manualOverride: { price: 450, minStay: 4, reason: 'Rugby Match' },
        maxCeilingRate: 300,
      })
    );
    expect(res.eligible).toBe(true);
    expect(res.recommendedRate).toBe(300);
    expect(res.minStay).toBe(4);
    expect(res.constraintsApplied).toContain('MANUAL_DATE_OVERRIDE');
    expect(res.constraintsApplied).toContain('HARD_FLOOR_OR_CEILING_CLAMP');
  });

  it('enforces max daily percentage change bound against currentKnownRate', () => {
    const res = calculateNightlyRecommendation(
      baseInput({
        baseRate: 200,
        currentKnownRate: 100,
        maxDailyChangePct: 20,
        maxCeilingRate: 500,
      })
    );
    expect(res.recommendedRate).toBe(120);
    expect(res.constraintsApplied).toContain('MAX_DAILY_INCREASE_BOUND');
  });

  it('is strictly reproducible for identical inputs', () => {
    const input = baseInput({ stayDate: '2026-12-25', holidayTitle: 'Christmas Day' });
    const run1 = calculateNightlyRecommendation(input);
    const run2 = calculateNightlyRecommendation(input);
    expect(run1).toEqual(run2);
    expect(run1.factors.event).toBeGreaterThan(1);
  });

  it('ignores outlier currentKnownRate blocker values and applies localEventTitle uplift', () => {
    const res = calculateNightlyRecommendation(
      baseInput({
        baseRate: 120,
        currentKnownRate: 3900,
        minFloorRate: 70,
        maxCeilingRate: 300,
        localEventTitle: 'Principality Stadium Concert',
      })
    );
    expect(res.eligible).toBe(true);
    expect(res.constraintsApplied).toContain('OUTLIER_KNOWN_RATE_IGNORED');
    expect(res.recommendedRate).toBeLessThan(200);
    expect(res.factors.event).toBeGreaterThan(1);
    expect(res.minStay).toBeGreaterThanOrEqual(2);
  });

  it('verifies HMAC-SHA256 PMS webhook signatures safely', () => {
    const secret = 'pms-webhook-secret-123';
    const body = JSON.stringify({ event: 'rates.updated' });
    const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');

    expect(verifyPmsWebhookSignature(secret, body, `sha256=${sig}`)).toBe(true);
    expect(verifyPmsWebhookSignature(secret, body, 'sha256=deadbeef')).toBe(false);
    expect(verifyPmsWebhookSignature('', body, `sha256=${sig}`)).toBe(false);
  });
});

