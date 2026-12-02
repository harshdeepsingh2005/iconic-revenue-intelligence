import { describe, it, expect } from 'vitest';
import {
  checkRateLimit,
  hasPermission,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './auth/session';
import {
  CONSERVATIVE_ELASTICITY_FALLBACK,
  estimatePriceElasticity,
} from './ml/elasticity';
import { getExternalSignalReadiness } from './demand/live-demand';

describe('Security, RBAC, Elasticity Fallback & External Provider Guards', () => {
  it('enforces RBAC permissions strictly across Admin, RevenueManager, Operator, and Viewer', () => {
    expect(hasPermission('Admin', 'toggle_auto_publish')).toBe(true);
    expect(hasPermission('RevenueManager', 'publish_to_pms')).toBe(true);
    expect(hasPermission('Operator', 'approve_recommendations')).toBe(true);
    expect(hasPermission('Operator', 'publish_to_pms')).toBe(false);
    expect(hasPermission('Operator', 'toggle_auto_publish')).toBe(false);
    expect(hasPermission('Operator', 'manage_models')).toBe(false);
    expect(hasPermission('Viewer', 'approve_recommendations')).toBe(false);
    expect(hasPermission('Viewer', 'view')).toBe(true);
  });

  it('verifies HMAC-signed session tokens and password hashes safely', () => {
    const hash = hashPassword('test-secret-pass');
    expect(verifyPassword('test-secret-pass', hash)).toBe(true);
    expect(verifyPassword('wrong-pass', hash)).toBe(false);

    const token = signSessionToken({
      userId: 'u1',
      email: 'rev@iconic.co.uk',
      name: 'Rev Manager',
      role: 'RevenueManager',
      organisationId: 'org_iconic_spaces',
    });
    const decoded = verifySessionToken(token);
    expect(decoded?.role).toBe('RevenueManager');
    expect(verifySessionToken(`${token}tampered`)).toBeNull();
  });

  it('enforces sliding-window rate limits cleanly', () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10000)).toBe(true);
    expect(checkRateLimit(key, 2, 10000)).toBe(true);
    expect(checkRateLimit(key, 2, 10000)).toBe(false);
  });

  it('falls back conservatively when price elasticity sample size is insufficient or confounded', () => {
    // Case 1: Too few samples (< 60)
    const smallRes = estimatePriceElasticity([
      {
        propertyId: 'p1',
        stayDate: '2026-07-01',
        offeredRate: 120,
        baseRate: 100,
        bedrooms: 2,
        isWeekend: false,
        month: 7,
        booked: 1,
      },
    ]);
    expect(smallRes.status).toBe('InsufficientEvidence_ConservativeFallback');
    expect(smallRes.fallbackUsed).toBe(true);
    expect(smallRes.elasticity).toBe(CONSERVATIVE_ELASTICITY_FALLBACK);

    // Case 2: Genuine negative price-booking relationship (higher price -> lower conversion)
    const obs = Array.from({ length: 120 }, (_, i) => {
      const highPrice = i % 2 === 0;
      return {
        propertyId: 'p1',
        stayDate: `2026-07-${String((i % 28) + 1).padStart(2, '0')}`,
        offeredRate: highPrice ? 180 : 90,
        baseRate: 120,
        bedrooms: 2,
        isWeekend: i % 7 >= 5,
        month: 7,
        booked: highPrice ? (i % 8 === 0 ? 1 : 0) : (i % 4 === 0 ? 0 : 1),
      };
    });
    const estRes = estimatePriceElasticity(obs);
    expect(estRes.status).toBe('Estimated');
    expect(estRes.fallbackUsed).toBe(false);
    expect(estRes.elasticity).toBeLessThan(-0.1);
  });

  it('explicitly flags missing external credentials without claiming connected status', () => {
    const origMarket = process.env.MARKET_DATA_API_KEY;
    const origTm = process.env.TICKETMASTER_API_KEY;
    delete process.env.MARKET_DATA_API_KEY;
    delete process.env.TICKETMASTER_API_KEY;

    const providers = getExternalSignalReadiness();
    const tm = providers.find((p) => p.envVar === 'TICKETMASTER_API_KEY');
    const market = providers.find((p) => p.envVar === 'MARKET_DATA_API_KEY');
    expect(tm?.status).toBe('MissingCredential');
    expect(market?.status).toBe('MissingCredential');

    if (origMarket !== undefined) process.env.MARKET_DATA_API_KEY = origMarket;
    if (origTm !== undefined) process.env.TICKETMASTER_API_KEY = origTm;
  });
});
