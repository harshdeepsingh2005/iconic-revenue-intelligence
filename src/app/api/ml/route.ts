import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeActiveRequest, checkRateLimitAsync, getClientIp } from '@/lib/auth/session';
import { getExternalSignalReadiness, syncLocalAttractionsAndBankHolidayEvents } from '@/lib/demand/live-demand';
import { buildPropertyDateFeatures } from '@/lib/demand/features';
import {
  promoteModelVersion,
  rollbackModelVersion,
  trainAndBacktestAllModels,
} from '@/lib/ml/pipeline';
import { processPendingPmsEvents, replayPmsEvent } from '@/lib/events/pms-inbox';
import { refreshIntegrationConfigsSnapshot } from '@/lib/providers/adapters';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeActiveRequest(req, 'view');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const orgId = auth.actor.organisationId;

    const [
      models,
      latestForecast,
      eventImpacts,
      attractions,
      events,
      relevanceSample,
      inboxItems,
      featureCount,
      missingCoordCount,
      shadowSamples,
      featureQualityGroups,
      trainingDatasets,
      integrationConfigs,
      competitorObsCount,
      forecastCount,
    ] = await Promise.all([
      db.modelVersion.findMany({
        where: { organisationId: orgId },
        select: {
          id: true,
          name: true,
          modelFamily: true,
          version: true,
          targetMetric: true,
          deploymentStatus: true,
          sampleCount: true,
          trainWindowStart: true,
          trainWindowEnd: true,
          valWindowStart: true,
          valWindowEnd: true,
          testWindowStart: true,
          testWindowEnd: true,
          metricsJson: true,
          baselineMetricsJson: true,
          elasticityJson: true,
          promotedBy: true,
          promotedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      db.forecastRun.findFirst({ where: { organisationId: orgId }, orderBy: { generatedAt: 'desc' } }),
      db.eventImpactEstimate.findMany({ where: { organisationId: orgId }, orderBy: { computedAt: 'desc' } }),
      db.localAttraction.findMany({ orderBy: { capacity: 'desc' } }),
      db.localEvent.findMany({ orderBy: { startAt: 'asc' }, take: 40 }),
      db.propertyLocationRelevance.findMany({
        where: { property: { organisationId: orgId } },
        include: {
          property: { select: { name: true, city: true, coordinateStatus: true, latitude: true, longitude: true } },
          attraction: { select: { name: true, category: true, isProxySignal: true, latitude: true, longitude: true } },
          event: { select: { name: true, category: true, source: true } },
        },
        orderBy: { relevanceScore: 'desc' },
        take: 40,
      }),
      db.pmsDomainEventInbox.findMany({ where: { organisationId: orgId }, orderBy: { receivedAt: 'desc' }, take: 25 }),
      db.propertyDateFeature.count({ where: { property: { organisationId: orgId } } }),
      db.property.count({ where: { organisationId: orgId, coordinateStatus: { not: 'Verified' } } }),
      db.pricingRecommendation.findMany({
        where: { property: { organisationId: orgId }, shadowModelRate: { not: null } },
        include: { property: { select: { name: true, code: true } } },
        orderBy: [{ stayDate: 'asc' }, { propertyId: 'asc' }],
        take: 60,
      }),
      db.propertyDateFeature.groupBy({
        by: ['dataQualityStatus'],
        where: { property: { organisationId: orgId } },
        _count: { _all: true },
      }),
      db.trainingDataset.findMany({ where: { organisationId: orgId }, orderBy: { createdAt: 'desc' }, take: 10 }),
      refreshIntegrationConfigsSnapshot(orgId).catch(() =>
        db.integrationConfig.findMany({ where: { organisationId: orgId }, orderBy: { category: 'asc' } })
      ),
      db.competitorObservation.count({ where: { organisationId: orgId } }),
      db.forecastRun.count({ where: { organisationId: orgId } }),
    ]);

    const inboxStatusCounts: Record<string, number> = {};
    for (const i of inboxItems) {
      inboxStatusCounts[i.status] = (inboxStatusCounts[i.status] || 0) + 1;
    }

    const featureQualityCounts: Record<string, number> = {};
    for (const g of featureQualityGroups) {
      featureQualityCounts[g.dataQualityStatus] = g._count._all;
    }

    return NextResponse.json({
      success: true,
      data: {
        providers: getExternalSignalReadiness(),
        models,
        latestForecast,
        eventImpacts,
        attractions,
        events,
        relevanceSample,
        inboxItems,
        inboxStatusCounts,
        featureCount,
        missingCoordCount,
        shadowSamples,
        featureQualityCounts,
        trainingDatasets,
        integrationConfigs,
        competitorObsCount,
        forecastCount,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`ml:${getClientIp(req)}`, 15, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }
    const auth = await authorizeActiveRequest(req, 'manage_models');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const orgId = auth.actor.organisationId;

    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      modelId?: string;
      deploymentStatus?: 'Shadow' | 'Active' | 'RolledBack';
      inboxId?: string;
      horizonDays?: number;
      activatePassing?: boolean;
    };

    switch (body.action) {
      case 'sync_demand_and_features': {
        const demandRes = await syncLocalAttractionsAndBankHolidayEvents(orgId);
        const featRes = await buildPropertyDateFeatures({
          organisationId: orgId,
          horizonDays: body.horizonDays ?? 30,
        });
        return NextResponse.json({ success: true, data: { demandRes, featRes } });
      }
      case 'train_and_backtest': {
        await syncLocalAttractionsAndBankHolidayEvents(orgId);
        const featRes = await buildPropertyDateFeatures({
          organisationId: orgId,
          horizonDays: body.horizonDays ?? 30,
        });
        const mlRes = await trainAndBacktestAllModels({
          activatePassing: body.activatePassing ?? false,
          organisationId: orgId,
        });
        return NextResponse.json({ success: true, data: { featRes, mlRes } });
      }
      case 'process_inbox': {
        const inboxRes = await processPendingPmsEvents(25, orgId);
        return NextResponse.json({ success: true, data: inboxRes });
      }
      case 'replay_inbox_event': {
        if (!body.inboxId) {
          return NextResponse.json({ success: false, error: 'inboxId required' }, { status: 400 });
        }
        const existingInbox = await db.pmsDomainEventInbox.findFirst({
          where: { id: body.inboxId, organisationId: orgId },
        });
        if (!existingInbox) {
          return NextResponse.json({ success: false, error: 'Inbox event not found for your organisation' }, { status: 404 });
        }
        const replayRes = await replayPmsEvent(body.inboxId, orgId);
        return NextResponse.json({ success: true, data: replayRes });
      }
      case 'toggle_model_status': {
        if (!body.modelId || !body.deploymentStatus) {
          return NextResponse.json(
            { success: false, error: 'modelId and deploymentStatus required' },
            { status: 400 }
          );
        }
        if (body.deploymentStatus === 'Active') {
          const promoted = await promoteModelVersion(body.modelId, auth.actor.email, orgId);
          return NextResponse.json({ success: true, data: promoted });
        }
        if (body.deploymentStatus === 'RolledBack') {
          const rolled = await rollbackModelVersion(body.modelId, auth.actor.email, orgId);
          return NextResponse.json({ success: true, data: rolled.rolled });
        }
        const existing = await db.modelVersion.findFirst({
          where: { id: body.modelId, organisationId: orgId },
        });
        if (!existing) {
          return NextResponse.json({ success: false, error: 'ModelVersion not found' }, { status: 404 });
        }
        const updated = await db.modelVersion.update({
          where: { id: existing.id },
          data: { deploymentStatus: 'Shadow' },
        });
        await db.auditEvent.create({
          data: {
            organisationId: orgId,
            actor: auth.actor.email,
            action: 'MODEL_STATUS_SHADOW',
            scopeType: 'ModelVersion',
            scopeId: updated.id,
            previousValue: existing.deploymentStatus,
            newValue: `${updated.name} -> Shadow`,
          },
        });
        return NextResponse.json({ success: true, data: updated });
      }
      default:
        return NextResponse.json({ success: false, error: 'Unsupported ML action' }, { status: 400 });
    }
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
