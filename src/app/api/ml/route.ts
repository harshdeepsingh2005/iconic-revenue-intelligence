import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeRequest, checkRateLimit } from '@/lib/auth/session';
import { getExternalSignalReadiness, syncLocalAttractionsAndBankHolidayEvents } from '@/lib/demand/live-demand';
import { buildPropertyDateFeatures } from '@/lib/demand/features';
import { trainAndBacktestAllModels } from '@/lib/ml/pipeline';
import { processPendingPmsEvents, replayPmsEvent } from '@/lib/events/pms-inbox';
import { refreshIntegrationConfigsSnapshot } from '@/lib/providers/adapters';

export async function GET() {
  try {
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
      db.modelVersion.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
      db.forecastRun.findFirst({ orderBy: { generatedAt: 'desc' } }),
      db.eventImpactEstimate.findMany({ orderBy: { computedAt: 'desc' } }),
      db.localAttraction.findMany({ orderBy: { capacity: 'desc' } }),
      db.localEvent.findMany({ orderBy: { startAt: 'asc' }, take: 40 }),
      db.propertyLocationRelevance.findMany({
        include: {
          property: { select: { name: true, city: true, coordinateStatus: true, latitude: true, longitude: true } },
          attraction: { select: { name: true, category: true, isProxySignal: true, latitude: true, longitude: true } },
          event: { select: { name: true, category: true, source: true } },
        },
        orderBy: { relevanceScore: 'desc' },
        take: 40,
      }),
      db.pmsDomainEventInbox.findMany({ orderBy: { receivedAt: 'desc' }, take: 25 }),
      db.propertyDateFeature.count(),
      db.property.count({ where: { coordinateStatus: { not: 'Verified' } } }),
      db.pricingRecommendation.findMany({
        where: { shadowModelRate: { not: null } },
        include: { property: { select: { name: true, code: true } } },
        orderBy: [{ stayDate: 'asc' }, { propertyId: 'asc' }],
        take: 60,
      }),
      db.propertyDateFeature.groupBy({
        by: ['dataQualityStatus'],
        _count: { _all: true },
      }),
      db.trainingDataset.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
      refreshIntegrationConfigsSnapshot(),
      db.competitorObservation.count(),
      db.forecastRun.count(),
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
    const ip = req.headers.get('x-forwarded-for') || 'local';
    if (!checkRateLimit(`ml:${ip}`, 20, 60000)) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }
    const auth = authorizeRequest(req, 'manage_models');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      modelId?: string;
      deploymentStatus?: 'Shadow' | 'Active' | 'RolledBack';
      inboxId?: string;
      horizonDays?: number;
    };

    switch (body.action) {
      case 'sync_demand_and_features': {
        const demandRes = await syncLocalAttractionsAndBankHolidayEvents();
        const featRes = await buildPropertyDateFeatures({ horizonDays: body.horizonDays ?? 30 });
        return NextResponse.json({ success: true, data: { demandRes, featRes } });
      }
      case 'train_and_backtest': {
        await syncLocalAttractionsAndBankHolidayEvents();
        const featRes = await buildPropertyDateFeatures({ horizonDays: body.horizonDays ?? 30 });
        const mlRes = await trainAndBacktestAllModels();
        return NextResponse.json({ success: true, data: { featRes, mlRes } });
      }
      case 'process_inbox': {
        const inboxRes = await processPendingPmsEvents(25);
        return NextResponse.json({ success: true, data: inboxRes });
      }
      case 'replay_inbox_event': {
        if (!body.inboxId) {
          return NextResponse.json({ success: false, error: 'inboxId required' }, { status: 400 });
        }
        const replayRes = await replayPmsEvent(body.inboxId);
        return NextResponse.json({ success: true, data: replayRes });
      }
      case 'toggle_model_status': {
        if (!body.modelId || !body.deploymentStatus) {
          return NextResponse.json(
            { success: false, error: 'modelId and deploymentStatus required' },
            { status: 400 }
          );
        }
        const updated = await db.modelVersion.update({
          where: { id: body.modelId },
          data: { deploymentStatus: body.deploymentStatus },
        });
        await db.auditEvent.create({
          data: {
            actor: 'operator:ml-governance',
            action: `MODEL_STATUS_${body.deploymentStatus.toUpperCase()}`,
            scopeType: 'ModelVersion',
            scopeId: updated.id,
            newValue: `${updated.name} -> ${updated.deploymentStatus}`,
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

