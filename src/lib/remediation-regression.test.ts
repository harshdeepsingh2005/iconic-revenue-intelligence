import { describe, it, expect, afterAll } from 'vitest';
import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { db } from './db';
import {
  checkRateLimitAsync,
  getRateLimiterHealth,
  pruneRateLimitBuckets,
  signSessionToken,
} from './auth/session';
import {
  loadActiveMlSuite,
  promoteModelVersion,
  rollbackModelVersion,
  trainAndBacktestAllModels,
} from './ml/pipeline';
import { estimatePriceElasticity } from './ml/elasticity';
import { recomputePropertyLocationRelevance } from './demand/live-demand';
import { buildPropertyDateFeatures } from './demand/features';
import { syncExternalCompetitorMarketProvider } from './providers/adapters';
import { publishRecommendationsViaPms } from './publishing/service';
import { enqueuePmsDomainEvent, replayPmsEvent } from './events/pms-inbox';
import { runPricingEngine } from './pricing-engine/runner';
import { POST as actionRoutePost } from '@/app/api/recommendations/action/route';
import { POST as pmsWebhookPost } from '@/app/api/webhooks/pms/route';
import { GET as healthGet } from '@/app/api/health/route';

const ORG_A = 'org_reg_a';
const ORG_B = 'org_reg_b';
const PROP_A = 'prop_reg_a';
const PROP_B = 'prop_reg_b';
const RUN_B = 'run_reg_b';
const REC_B = 'rec_reg_b';
const USER_A = 'usr_reg_a';

afterAll(async () => {
  await db.pmsDomainEventInbox.deleteMany({
    where: { organisationId: { in: [ORG_A, ORG_B] } },
  });
  await db.pricingRecommendation.deleteMany({ where: { propertyId: { in: [PROP_A, PROP_B] } } });
  await db.pricingRun.deleteMany({ where: { organisationId: { in: [ORG_A, ORG_B] } } });
  await db.propertyDateFeature.deleteMany({ where: { propertyId: { in: [PROP_A, PROP_B] } } });
  await db.propertyLocationRelevance.deleteMany({ where: { propertyId: { in: [PROP_A, PROP_B] } } });
  await db.pricingPolicyConfig.deleteMany({ where: { propertyId: { in: [PROP_A, PROP_B] } } });
  await db.property.deleteMany({ where: { id: { in: [PROP_A, PROP_B] } } });
  await db.modelVersion.deleteMany({ where: { organisationId: { in: [ORG_A, ORG_B] } } });
  await db.competitorObservation.deleteMany({ where: { organisationId: { in: [ORG_A, ORG_B] } } });
  await db.integrationConfig.deleteMany({ where: { organisationId: { in: [ORG_A, ORG_B] } } });
  await db.auditEvent.deleteMany({ where: { organisationId: { in: [ORG_A, ORG_B] } } });
  await db.user.deleteMany({ where: { id: USER_A } });
  await db.organisation.deleteMany({ where: { id: { in: [ORG_A, ORG_B] } } });
});

describe('P0 — Multi-Tenant ML Model Isolation, Lifecycle & Geographic Isolation', () => {
  it('isolates loadActiveMlSuite, promoteModelVersion, rollbackModelVersion, and failed training across organisations', async () => {
    await db.organisation.upsert({ where: { id: ORG_A }, create: { id: ORG_A, name: 'Org A' }, update: {} });
    await db.organisation.upsert({ where: { id: ORG_B }, create: { id: ORG_B, name: 'Org B' }, update: {} });

    const dummyArtifact = JSON.stringify({ featureNames: ['x'], weights: [1], means: [0], stds: [1], intercept: 120 });

    const mA1 = await db.modelVersion.create({
      data: {
        organisationId: ORG_A,
        name: 'Org A ADR v1',
        modelFamily: 'RidgeRegression',
        version: 'org-a-v1',
        targetMetric: 'adr_demand',
        trainWindowStart: '2026-01-01',
        trainWindowEnd: '2026-06-01',
        valWindowStart: '2026-06-02',
        valWindowEnd: '2026-08-01',
        testWindowStart: '2026-08-02',
        testWindowEnd: '2026-10-01',
        sampleCount: 100,
        featureSchemaJson: '["x"]',
        artifactJson: dummyArtifact,
        metricsJson: '{"mae":12}',
        baselineMetricsJson: '{"mae":18}',
        deploymentStatus: 'Active',
      },
    });
    const mA2 = await db.modelVersion.create({
      data: {
        organisationId: ORG_A,
        name: 'Org A ADR v2',
        modelFamily: 'RidgeRegression',
        version: 'org-a-v2',
        targetMetric: 'adr_demand',
        trainWindowStart: '2026-01-01',
        trainWindowEnd: '2026-06-01',
        valWindowStart: '2026-06-02',
        valWindowEnd: '2026-08-01',
        testWindowStart: '2026-08-02',
        testWindowEnd: '2026-10-01',
        sampleCount: 120,
        featureSchemaJson: '["x"]',
        artifactJson: dummyArtifact,
        metricsJson: '{"mae":10}',
        baselineMetricsJson: '{"mae":18}',
        deploymentStatus: 'Shadow',
      },
    });
    const mB1 = await db.modelVersion.create({
      data: {
        organisationId: ORG_B,
        name: 'Org B ADR v1',
        modelFamily: 'RidgeRegression',
        version: 'org-b-v1',
        targetMetric: 'adr_demand',
        trainWindowStart: '2026-01-01',
        trainWindowEnd: '2026-06-01',
        valWindowStart: '2026-06-02',
        valWindowEnd: '2026-08-01',
        testWindowStart: '2026-08-02',
        testWindowEnd: '2026-10-01',
        sampleCount: 90,
        featureSchemaJson: '["x"]',
        artifactJson: dummyArtifact,
        metricsJson: '{"mae":14}',
        baselineMetricsJson: '{"mae":19}',
        deploymentStatus: 'Active',
      },
    });

    // Empty org fails closed
    await expect(loadActiveMlSuite('')).rejects.toThrow();

    // Org A sees ONLY Org A models, Org B sees ONLY Org B models
    const suiteA = await loadActiveMlSuite(ORG_A);
    const suiteB = await loadActiveMlSuite(ORG_B);
    expect(suiteA.versionTag).toBe('org-a-v1');
    expect(suiteB.versionTag).toBe('org-b-v1');

    // Org A cannot promote Org B's model
    await expect(promoteModelVersion(mB1.id, 'admin@orga.test', ORG_A)).rejects.toThrow();

    // Promoting mA2 transactionally archives mA1 and leaves only 1 Active model for (ORG_A, adr_demand)
    await promoteModelVersion(mA2.id, 'admin@orga.test', ORG_A);
    const activeA = await db.modelVersion.findMany({
      where: { organisationId: ORG_A, targetMetric: 'adr_demand', deploymentStatus: 'Active' },
    });
    expect(activeA.map((m) => m.id)).toEqual([mA2.id]);
    const archivedA1 = await db.modelVersion.findUnique({ where: { id: mA1.id } });
    expect(archivedA1?.deploymentStatus).toBe('Archived');

    // Failed training (<40 reservations in ORG_A) preserves mA2 as Active!
    await expect(trainAndBacktestAllModels({ organisationId: ORG_A })).rejects.toThrow(/Insufficient/);
    const stillActiveA2 = await db.modelVersion.findUnique({ where: { id: mA2.id } });
    expect(stillActiveA2?.deploymentStatus).toBe('Active');

    // Rollback mA2 restores mA1 without deleting history
    const rb = await rollbackModelVersion(mA2.id, 'admin@orga.test', ORG_A);
    expect(rb.restoredId).toBe(mA1.id);
    const restoredA1 = await db.modelVersion.findUnique({ where: { id: mA1.id } });
    expect(restoredA1?.deploymentStatus).toBe('Active');
  });

  it('scopes geographic relevance recomputation and feature building strictly by organisation', async () => {
    await db.property.upsert({
      where: { id: PROP_A },
      create: {
        id: PROP_A,
        organisationId: ORG_A,
        code: 'REGA',
        name: 'Reg Prop A',
        type: 'Apartment',
        city: 'Cardiff',
        bedrooms: 2,
        bathrooms: 1,
        maxGuests: 4,
        baseRate: 120,
        latitude: 51.4816,
        longitude: -3.1791,
        coordinateStatus: 'Verified',
      },
      update: {},
    });
    await db.property.upsert({
      where: { id: PROP_B },
      create: {
        id: PROP_B,
        organisationId: ORG_B,
        code: 'REGB',
        name: 'Reg Prop B',
        type: 'Apartment',
        city: 'Cardiff',
        bedrooms: 2,
        bathrooms: 1,
        maxGuests: 4,
        baseRate: 140,
        latitude: 51.4816,
        longitude: -3.1791,
        coordinateStatus: 'Verified',
      },
      update: {},
    });

    await expect(recomputePropertyLocationRelevance('')).rejects.toThrow();

    // Seed an attraction link on PROP_B directly, then recompute ORG_A only
    const anyAttraction = await db.localAttraction.findFirst();
    if (anyAttraction) {
      await db.propertyLocationRelevance.create({
        data: {
          propertyId: PROP_B,
          targetType: 'attraction',
          attractionId: anyAttraction.id,
          haversineKm: 1.1,
          estimatedDriveMinutes: 5,
          estimatedWalkMinutes: 13,
          estimatedTransitMinutes: 8,
          routingSource: 'test_seed',
          relevanceScore: 0.77,
        },
      });
    }

    await recomputePropertyLocationRelevance(ORG_A);
    const countB = await db.propertyLocationRelevance.count({ where: { propertyId: PROP_B } });
    if (anyAttraction) {
      expect(countB).toBeGreaterThanOrEqual(1);
    }

    const featRes = await buildPropertyDateFeatures({ organisationId: ORG_A, horizonDays: 3 });
    expect(featRes.createdOrUpdated).toBe(3);
    const featB = await db.propertyDateFeature.count({ where: { propertyId: PROP_B } });
    expect(featB).toBe(0);
  });
});

describe('P0/P1 — Elasticity Deduplication/Unknown Availability, Rate Limiter, Providers & Cross-Tenant API', () => {
  it('deduplicates repeated snapshots and excludes unknown availability from elasticity', () => {
    const baseObs = Array.from({ length: 80 }, (_, i) => ({
      propertyId: 'p1',
      stayDate: '2026-08-01', // ALL duplicate snapshots of the exact same (propertyId, stayDate)!
      offeredRate: 100 + (i % 5) * 15,
      baseRate: 120,
      bedrooms: 2,
      isWeekend: true,
      month: 8,
      available: true as const,
      booked: i % 2,
      observationTimestamp: `2026-07-01T00:${String(i).padStart(2, '0')}:00.000Z`,
    }));
    const dupRes = estimatePriceElasticity(baseObs);
    expect(dupRes.duplicateSnapshotsDropped).toBe(79);
    expect(dupRes.sampleCount).toBe(1);
    expect(dupRes.usableForOptimisation).toBe(false);
    expect(dupRes.isFallbackAssumption).toBe(true);

    const unknownAvailObs = Array.from({ length: 90 }, (_, i) => ({
      propertyId: 'p1',
      stayDate: `2026-08-${String((i % 28) + 1).padStart(2, '0')}`,
      offeredRate: i % 2 === 0 ? 180 : 90,
      baseRate: 120,
      bedrooms: 2,
      isWeekend: false,
      month: 8,
      available: 'unknown' as const,
      booked: 0,
    }));
    const unkRes = estimatePriceElasticity(unknownAvailObs);
    expect(unkRes.unknownAvailabilityCount).toBeGreaterThan(0);
    expect(unkRes.unbookedCount).toBe(0);
    expect(unkRes.usableForOptimisation).toBe(false);
  });

  it('fails closed on Redis outage in production and prunes memory buckets cleanly', async () => {
    const origUrl = process.env.UPSTASH_REDIS_REST_URL;
    const origTok = process.env.UPSTASH_REDIS_REST_TOKEN;

    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.invalid';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';

    const okRes = await checkRateLimitAsync('k1', 5, 60000, {
      fetcher: async () => new Response(JSON.stringify([{ result: 1 }]), { status: 200 }),
      failClosedOnRedisOutage: true,
    });
    expect(okRes).toEqual({ allowed: true, backend: 'redis' });

    const outageProd = await checkRateLimitAsync('k1', 5, 60000, {
      fetcher: async () => {
        throw new Error('Redis timeout');
      },
      failClosedOnRedisOutage: true,
    });
    expect(outageProd).toEqual({ allowed: false, backend: 'redis_unavailable' });

    const malformedProd = await checkRateLimitAsync('k1', 5, 60000, {
      fetcher: async () => new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
      failClosedOnRedisOutage: true,
    });
    expect(malformedProd).toEqual({ allowed: false, backend: 'redis_unavailable' });

    expect(getRateLimiterHealth().redisConfigured).toBe(true);
    expect(pruneRateLimitBuckets(Date.now() + 999999)).toBeGreaterThanOrEqual(0);

    if (origUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = origUrl;
    else delete process.env.UPSTASH_REDIS_REST_URL;
    if (origTok !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = origTok;
    else delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  it('handles provider 401 auth failure, 429 retry, currency mismatch, and stale observations', async () => {
    const origKey = process.env.MARKET_DATA_API_KEY;
    const origUrl = process.env.MARKET_DATA_API_URL;
    process.env.MARKET_DATA_API_KEY = 'k';
    process.env.MARKET_DATA_API_URL = 'https://market.example.invalid/feed';

    const authFail = await syncExternalCompetitorMarketProvider(
      ORG_B,
      async () => new Response('Unauthorized', { status: 401 })
    );
    expect(authFail.status).toBe('Error');

    const badCurrency = await syncExternalCompetitorMarketProvider(
      ORG_B,
      async () =>
        new Response(
          JSON.stringify({
            observations: [
              {
                submarket: 'Cardiff Metro',
                competitorName: 'Comp USD',
                stayDate: '2026-12-25',
                observedRate: 180,
                currency: 'USD',
                source: 'TestFeed',
              },
            ],
          }),
          { status: 200 }
        )
    );
    expect(badCurrency.status).toBe('Error');

    const staleObs = await syncExternalCompetitorMarketProvider(
      ORG_B,
      async () =>
        new Response(
          JSON.stringify({
            observations: [
              {
                submarket: 'Cardiff Metro',
                competitorName: 'Comp Stale',
                stayDate: '2026-12-25',
                observedRate: 180,
                currency: 'GBP',
                source: 'TestFeed',
                observedAt: '2025-01-01T00:00:00.000Z',
              },
            ],
          }),
          { status: 200 }
        )
    );
    expect(staleObs.status).toBe('Error');

    let calls = 0;
    const retryOk = await syncExternalCompetitorMarketProvider(ORG_B, async () => {
      calls++;
      if (calls === 1) return new Response('Too Many Requests', { status: 429 });
      return new Response(
        JSON.stringify({
          observations: [
            {
              submarket: 'Cardiff Metro',
              competitorName: 'Comp Retry OK',
              stayDate: '2026-12-25',
              observedRate: 185,
              currency: 'GBP',
              source: 'TestFeed',
              observedAt: new Date().toISOString(),
            },
          ],
        }),
        { status: 200 }
      );
    });
    expect(calls).toBe(2);
    expect(retryOk.status).toBe('Active');

    if (origKey !== undefined) process.env.MARKET_DATA_API_KEY = origKey;
    else delete process.env.MARKET_DATA_API_KEY;
    if (origUrl !== undefined) process.env.MARKET_DATA_API_URL = origUrl;
    else delete process.env.MARKET_DATA_API_URL;
  });

  it('blocks cross-tenant API action and channel auto-publishing when org authorization is disabled', async () => {
    await db.user.upsert({
      where: { id: USER_A },
      create: {
        id: USER_A,
        organisationId: ORG_A,
        email: 'admin.reg@orga.test',
        name: 'Admin A',
        role: 'Admin',
        passwordHash: 'unused',
        isActive: true,
      },
      update: {},
    });
    await db.pricingRun.upsert({
      where: { id: RUN_B },
      create: { id: RUN_B, organisationId: ORG_B, ruleSetVersion: 'v1', horizonDays: 7 },
      update: {},
    });
    await db.pricingRecommendation.upsert({
      where: { id: REC_B },
      create: {
        id: REC_B,
        runId: RUN_B,
        propertyId: PROP_B,
        stayDate: '2026-12-28',
        baseRate: 140,
        calculatedRate: 150,
        recommendedRate: 150,
        approvedRate: 150,
        explanation: 'Org B rec',
        lifecycleState: 'Approved',
      },
      update: { lifecycleState: 'Approved' },
    });

    const tokenA = signSessionToken({
      userId: USER_A,
      email: 'admin.reg@orga.test',
      name: 'Admin A',
      role: 'Admin',
      organisationId: ORG_A,
    });

    // Cross-tenant API route POST attempt: Admin of ORG_A cannot approve/publish ORG_B's REC_B
    const apiReq = new NextRequest('http://localhost:3002/api/recommendations/action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        host: 'localhost:3002',
        origin: 'http://localhost:3002',
        cookie: `iconic_session=${tokenA}`,
      },
      body: JSON.stringify({ action: 'approve', ids: [REC_B] }),
    });
    const apiRes = await actionRoutePost(apiReq);
    expect(apiRes.status).toBe(400);

    // Org B cannot channel-publish when Organisation.autoPublishEnabled is false (default)
    await expect(
      publishRecommendationsViaPms({
        recommendationIds: [REC_B],
        actor: 'admin@orgb.test',
        publishToChannels: true,
        organisationId: ORG_B,
      })
    ).rejects.toThrow(/Organisation-level automatic channel publishing is disabled/);
  });

  it('isolates PMS replay to ONLY the target event & organisation and verifies webhook signatures + deduplication', async () => {
    const targetEvt = await enqueuePmsDomainEvent({
      organisationId: ORG_A,
      eventId: `evt_replay_target_${Date.now()}`,
      eventType: 'reservation.updated',
      propertyIds: [PROP_A],
      payload: { test: true },
    });
    const unrelatedEvt = await enqueuePmsDomainEvent({
      organisationId: ORG_A,
      eventId: `evt_unrelated_pending_${Date.now()}`,
      eventType: 'reservation.updated',
      propertyIds: [PROP_A],
      payload: { test: true },
    });

    // Cross-org replay must fail
    await expect(replayPmsEvent(targetEvt.inboxItem.id, ORG_B)).rejects.toThrow();

    // Replaying targetEvt processes ONLY targetEvt (scanned: 1); unrelatedEvt stays Pending
    const replayRes = await replayPmsEvent(targetEvt.inboxItem.id, ORG_A);
    expect(replayRes.result.scanned).toBe(1);
    expect(replayRes.result.processed).toBe(1);

    const unrelatedAfter = await db.pmsDomainEventInbox.findUnique({
      where: { id: unrelatedEvt.inboxItem.id },
    });
    expect(unrelatedAfter?.status).toBe('Pending');

    // PMS webhook signature verification + deduplication
    const origWebhookSecret = process.env.PMS_WEBHOOK_SECRET;
    process.env.PMS_WEBHOOK_SECRET = 'test_webhook_hmac_secret_123';
    const bodyStr = JSON.stringify({
      eventId: `wh_evt_${Date.now()}`,
      event: 'rates.updated',
      propertyIds: [PROP_A],
    });
    const badReq = new NextRequest('http://localhost:3002/api/webhooks/pms', {
      method: 'POST',
      body: bodyStr,
      headers: { 'x-pms-signature': 'invalid_sig' },
    });
    const badRes = await pmsWebhookPost(badReq);
    expect(badRes.status).toBe(401);

    const validSig = crypto
      .createHmac('sha256', process.env.PMS_WEBHOOK_SECRET)
      .update(bodyStr)
      .digest('hex');

    const okRes1 = await pmsWebhookPost(
      new NextRequest('http://localhost:3002/api/webhooks/pms', {
        method: 'POST',
        body: bodyStr,
        headers: { 'x-pms-signature': validSig },
      })
    );
    expect(okRes1.status).toBe(200);
    const okJson1 = (await okRes1.json()) as { deduplicated?: boolean };
    expect(okJson1.deduplicated).toBe(false);

    const okRes2 = await pmsWebhookPost(
      new NextRequest('http://localhost:3002/api/webhooks/pms', {
        method: 'POST',
        body: bodyStr,
        headers: { 'x-pms-signature': validSig },
      })
    );
    const okJson2 = (await okRes2.json()) as { deduplicated?: boolean };
    expect(okJson2.deduplicated).toBe(true);

    if (origWebhookSecret !== undefined) process.env.PMS_WEBHOOK_SECRET = origWebhookSecret;
    else delete process.env.PMS_WEBHOOK_SECRET;
  });

  it('preserves manually edited/approved recommendations during pricing re-runs and exposes /api/health', async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const preRun = await db.pricingRun.create({
      data: { organisationId: ORG_A, ruleSetVersion: 'v1', horizonDays: 3 },
    });
    const editedRec = await db.pricingRecommendation.upsert({
      where: { propertyId_stayDate: { propertyId: PROP_A, stayDate: todayStr } },
      create: {
        runId: preRun.id,
        propertyId: PROP_A,
        stayDate: todayStr,
        baseRate: 120,
        calculatedRate: 130,
        recommendedRate: 130,
        approvedRate: 299,
        approvedBy: 'admin@orga.test',
        explanation: 'Manual override test',
        lifecycleState: 'EditedAndApproved',
      },
      update: {
        approvedRate: 299,
        lifecycleState: 'EditedAndApproved',
      },
    });

    await runPricingEngine({
      organisationId: ORG_A,
      propertyId: PROP_A,
      horizonDays: 3,
      actor: 'admin@orga.test',
    });

    const afterRec = await db.pricingRecommendation.findUnique({ where: { id: editedRec.id } });
    expect(afterRec?.lifecycleState).toBe('EditedAndApproved');
    expect(afterRec?.approvedRate).toBe(299);

    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { status?: string; db?: string };
    expect(healthJson.status).toBe('ok');
    expect(healthJson.db).toBe('connected');
  });
});
