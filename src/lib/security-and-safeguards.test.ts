import { describe, it, expect, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { db } from './db';
import {
  checkRateLimit,
  getSessionSecret,
  hasPermission,
  hashPassword,
  isAuthEnforced,
  isDevRoleSwitchAllowed,
  isValidUserRole,
  resolveRequestActor,
  signSessionToken,
  verifyCsrfOrigin,
  verifyPassword,
  verifySessionToken,
} from './auth/session';
import {
  CONSERVATIVE_ELASTICITY_FALLBACK,
  estimatePriceElasticity,
} from './ml/elasticity';
import { getExternalSignalReadiness } from './demand/live-demand';
import { syncExternalCompetitorMarketProvider } from './providers/adapters';
import { approveRecommendations } from './publishing/service';
import { getPortfolioAnalytics } from './analytics/portfolio';

const TEST_ORG_B = 'org_tenant_b_vitest';
const TEST_PROP_B = 'prop_tenant_b_vitest';
const TEST_RUN_B = 'run_tenant_b_vitest';
const TEST_REC_B = 'rec_tenant_b_vitest';

afterAll(async () => {
  await db.pricingRecommendation.deleteMany({ where: { id: TEST_REC_B } });
  await db.pricingRun.deleteMany({ where: { id: TEST_RUN_B } });
  await db.property.deleteMany({ where: { id: TEST_PROP_B } });
  await db.competitorObservation.deleteMany({ where: { organisationId: TEST_ORG_B } });
  await db.integrationConfig.deleteMany({ where: { organisationId: TEST_ORG_B } });
  await db.organisation.deleteMany({ where: { id: TEST_ORG_B } });
});

describe('Phase 1 — Security, Fail-Closed Auth, CSRF, RBAC & Rate Limiting', () => {
  it('enforces RBAC permissions and role allowlist strictly', () => {
    expect(isValidUserRole('Admin')).toBe(true);
    expect(isValidUserRole('RevenueManager')).toBe(true);
    expect(isValidUserRole('Operator')).toBe(true);
    expect(isValidUserRole('Viewer')).toBe(true);
    expect(isValidUserRole('SuperRoot')).toBe(false);

    expect(hasPermission('Admin', 'toggle_auto_publish')).toBe(true);
    expect(hasPermission('RevenueManager', 'publish_to_pms')).toBe(true);
    expect(hasPermission('Operator', 'approve_recommendations')).toBe(true);
    expect(hasPermission('Operator', 'publish_to_pms')).toBe(false);
    expect(hasPermission('Operator', 'toggle_auto_publish')).toBe(false);
    expect(hasPermission('Operator', 'manage_models')).toBe(false);
    expect(hasPermission('Viewer', 'approve_recommendations')).toBe(false);
    expect(hasPermission('Viewer', 'view')).toBe(true);
  });

  it('fails closed in production when SESSION_SECRET is missing or weak, and disables dev role switch', () => {
    const origEnv = process.env.NODE_ENV;
    const origSecret = process.env.SESSION_SECRET;

    process.env = { ...process.env, NODE_ENV: 'production', SESSION_SECRET: 'short' };
    expect(isAuthEnforced()).toBe(true);
    expect(isDevRoleSwitchAllowed()).toBe(false);
    expect(() => getSessionSecret()).toThrow(/SESSION_SECRET/);

    process.env = {
      ...process.env,
      NODE_ENV: 'production',
      SESSION_SECRET: '0123456789abcdef0123456789abcdef_strong_prod_key',
    };
    const reqNoCookie = new NextRequest('http://localhost:3002/api/overview');
    expect(resolveRequestActor(reqNoCookie)).toBeNull();

    process.env = { ...process.env, NODE_ENV: origEnv, SESSION_SECRET: origSecret };
  });

  it('rejects expired or tampered session tokens and validates CSRF origins', () => {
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
    expect(verifySessionToken(token)?.role).toBe('RevenueManager');
    expect(verifySessionToken(`${token}tampered`)).toBeNull();

    const expired = signSessionToken(
      {
        userId: 'u1',
        email: 'rev@iconic.co.uk',
        name: 'Rev Manager',
        role: 'RevenueManager',
        organisationId: 'org_iconic_spaces',
      },
      -1000
    );
    expect(verifySessionToken(expired)).toBeNull();

    const badOriginReq = new NextRequest('http://localhost:3002/api/rules', {
      method: 'PUT',
      headers: {
        host: 'localhost:3002',
        origin: 'https://evil-attacker.example.com',
        cookie: `iconic_session=${token}`,
      },
    });
    expect(verifyCsrfOrigin(badOriginReq)).toBe(false);

    const goodOriginReq = new NextRequest('http://localhost:3002/api/rules', {
      method: 'PUT',
      headers: {
        host: 'localhost:3002',
        origin: 'http://localhost:3002',
        cookie: `iconic_session=${token}`,
      },
    });
    expect(verifyCsrfOrigin(goodOriginReq)).toBe(true);
  });

  it('enforces sliding-window rate limits cleanly', () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10000)).toBe(true);
    expect(checkRateLimit(key, 2, 10000)).toBe(true);
    expect(checkRateLimit(key, 2, 10000)).toBe(false);
  });
});

describe('Phase 2 — Multi-Tenant SaaS Isolation', () => {
  it('prevents Organisation A from approving or reading Organisation B records', async () => {
    await db.organisation.upsert({
      where: { id: TEST_ORG_B },
      create: { id: TEST_ORG_B, name: 'Tenant B Hospitality' },
      update: {},
    });
    await db.property.upsert({
      where: { id: TEST_PROP_B },
      create: {
        id: TEST_PROP_B,
        organisationId: TEST_ORG_B,
        code: 'TENANTB1',
        name: 'Tenant B Villa',
        type: 'Villa',
        city: 'Bristol',
        bedrooms: 2,
        bathrooms: 1,
        maxGuests: 4,
        baseRate: 150,
      },
      update: {},
    });
    await db.pricingRun.upsert({
      where: { id: TEST_RUN_B },
      create: {
        id: TEST_RUN_B,
        organisationId: TEST_ORG_B,
        ruleSetVersion: 'test',
        horizonDays: 7,
      },
      update: {},
    });
    await db.pricingRecommendation.upsert({
      where: { id: TEST_REC_B },
      create: {
        id: TEST_REC_B,
        runId: TEST_RUN_B,
        propertyId: TEST_PROP_B,
        stayDate: '2026-12-20',
        baseRate: 150,
        calculatedRate: 160,
        recommendedRate: 160,
        explanation: 'Tenant B test',
        lifecycleState: 'NeedsReview',
      },
      update: {},
    });

    // Org A attempts to approve Org B's recommendation ID
    await expect(
      approveRecommendations([TEST_REC_B], 'admin@iconic-spaces.co.uk', 'org_iconic_spaces')
    ).rejects.toThrow();

    const recBAfter = await db.pricingRecommendation.findUnique({ where: { id: TEST_REC_B } });
    expect(recBAfter?.lifecycleState).toBe('NeedsReview');

    // Org B analytics only sees Org B property (1 property), never Org A's 23 properties
    const analyticsB = await getPortfolioAnalytics(TEST_ORG_B);
    expect(analyticsB.totalProperties).toBe(1);
    expect(analyticsB.byProperty[0]?.id).toBe(TEST_PROP_B);
  });
});

describe('Phase 3 & 4 — Price Elasticity & Competitor Provider Readiness', () => {
  it('excludes censored unavailable dates and falls back conservatively on insufficient evidence', () => {
    const smallRes = estimatePriceElasticity([
      {
        propertyId: 'p1',
        stayDate: '2026-07-01',
        offeredRate: 120,
        baseRate: 100,
        bedrooms: 2,
        isWeekend: false,
        month: 7,
        booked: 0,
        available: false, // Censored / blocked date
      },
    ]);
    expect(smallRes.status).toBe('InsufficientEvidence_ConservativeFallback');
    expect(smallRes.isFallbackAssumption).toBe(true);
    expect(smallRes.usableForOptimisation).toBe(false);
    expect(smallRes.censoredCount).toBe(1);
    expect(smallRes.elasticity).toBe(CONSERVATIVE_ELASTICITY_FALLBACK);

    const obs = Array.from({ length: 140 }, (_, i) => {
      const highPrice = i % 2 === 0;
      const month = i < 70 ? 7 : 8;
      return {
        propertyId: `p${(i % 5) + 1}`,
        stayDate: `2026-0${month}-${String((i % 28) + 1).padStart(2, '0')}`,
        offeredRate: highPrice ? 185 : 90,
        baseRate: 120,
        bedrooms: 2,
        isWeekend: i % 7 >= 5,
        month,
        available: true,
        booked: highPrice ? (i % 8 === 0 ? 1 : 0) : (i % 4 === 0 ? 0 : 1),
      };
    });
    const estRes = estimatePriceElasticity(obs);
    expect(estRes.status).toBe('Estimated');
    expect(estRes.isFallbackAssumption).toBe(false);
    expect(estRes.estimationMethod).toBe('FixedEffectsLogPriceLogistic');
    expect(estRes.elasticity).toBeLessThan(-0.1);
  });

  it('enforces honest provider states: Disconnected, PendingConfiguration, Error, and Active on validated ingestion', async () => {
    const origKey = process.env.MARKET_DATA_API_KEY;
    const origUrl = process.env.MARKET_DATA_API_URL;
    const origTm = process.env.TICKETMASTER_API_KEY;

    delete process.env.MARKET_DATA_API_KEY;
    delete process.env.MARKET_DATA_API_URL;
    delete process.env.TICKETMASTER_API_KEY;

    const readiness = getExternalSignalReadiness();
    expect(readiness.find((p) => p.envVar === 'TICKETMASTER_API_KEY')?.status).toBe('MissingCredential');

    // 1. Missing key -> Disconnected
    const rDisconnected = await syncExternalCompetitorMarketProvider(TEST_ORG_B);
    expect(rDisconnected.status).toBe('Disconnected');

    // 2. Key without URL -> PendingConfiguration (NEVER Active)
    process.env.MARKET_DATA_API_KEY = 'demo-key';
    const rPending = await syncExternalCompetitorMarketProvider(TEST_ORG_B);
    expect(rPending.status).toBe('PendingConfiguration');

    // 3. Malformed payload -> Error
    process.env.MARKET_DATA_API_URL = 'https://market.example.invalid/feed';
    const rMalformed = await syncExternalCompetitorMarketProvider(
      TEST_ORG_B,
      async () => new Response(JSON.stringify({ wrong: [] }), { status: 200 })
    );
    expect(rMalformed.status).toBe('Error');

    // 4. Zero observations -> Error
    const rEmpty = await syncExternalCompetitorMarketProvider(
      TEST_ORG_B,
      async () => new Response(JSON.stringify({ observations: [] }), { status: 200 })
    );
    expect(rEmpty.status).toBe('Error');

    // 5. Valid payload -> Active + deduplication on second call
    const validPayload = {
      observations: [
        {
          submarket: 'Cardiff Metro',
          competitorName: 'Comp A',
          stayDate: '2026-12-24',
          observedRate: 195,
          available: true,
          minStay: 2,
          currency: 'GBP',
          source: 'MarketFeedTest',
          confidenceScore: 0.9,
        },
      ],
    };
    const rOk1 = await syncExternalCompetitorMarketProvider(
      TEST_ORG_B,
      async () => new Response(JSON.stringify(validPayload), { status: 200 })
    );
    expect(rOk1.status).toBe('Active');
    expect(rOk1.recordsIngested).toBe(1);

    const rOk2 = await syncExternalCompetitorMarketProvider(
      TEST_ORG_B,
      async () => new Response(JSON.stringify(validPayload), { status: 200 })
    );
    expect(rOk2.status).toBe('Active');
    expect(rOk2.recordsIngested).toBe(0);
    expect(rOk2.deduplicatedCount).toBe(1);

    if (origKey !== undefined) process.env.MARKET_DATA_API_KEY = origKey;
    else delete process.env.MARKET_DATA_API_KEY;
    if (origUrl !== undefined) process.env.MARKET_DATA_API_URL = origUrl;
    else delete process.env.MARKET_DATA_API_URL;
    if (origTm !== undefined) process.env.TICKETMASTER_API_KEY = origTm;
    else delete process.env.TICKETMASTER_API_KEY;
  });
});
