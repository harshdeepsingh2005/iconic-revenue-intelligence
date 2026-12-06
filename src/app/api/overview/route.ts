import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeActiveRequest } from '@/lib/auth/session';
import { getPortfolioAnalytics } from '@/lib/analytics/portfolio';
import { isPmsBridgeConfigured } from '@/lib/pms-client';
import { isGlobalEmergencyPauseActive } from '@/lib/publishing/service';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeActiveRequest(req, 'view');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const orgId = auth.actor.organisationId;

    const [
      analytics,
      emergencyPause,
      lastRun,
      lastBackfill,
      recCounts,
      jobs,
      auditEvents,
      propertiesWithPolicy,
      holidays,
      localEvents,
      latestForecast,
      modelCounts,
    ] = await Promise.all([
      getPortfolioAnalytics(orgId),
      isGlobalEmergencyPauseActive(orgId),
      db.pricingRun.findFirst({ where: { organisationId: orgId }, orderBy: { startedAt: 'desc' } }),
      db.$queryRaw<Array<{ value: unknown }>>`SELECT value FROM SystemConfig WHERE key = 'lastBackfillAt' LIMIT 1`
        .then((rows) => {
          const v = rows[0]?.value;
          if (!v) return null;
          return { value: v instanceof Date ? v.toISOString() : String(v) };
        })
        .catch(() => null),
      db.pricingRecommendation.groupBy({
        by: ['lifecycleState'],
        where: { property: { organisationId: orgId } },
        _count: { _all: true },
      }),
      db.publishingJob.findMany({
        where: { property: { organisationId: orgId } },
        include: { property: { select: { name: true, code: true } } },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      db.auditEvent.findMany({
        where: { organisationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      db.property.findMany({
        where: { organisationId: orgId },
        include: { policy: true },
        orderBy: { name: 'asc' },
      }),
      db.ukBankHoliday.findMany({ orderBy: { date: 'asc' } }),
      db.localEvent.findMany({
        where: { source: { not: 'uk_bank_holiday' } },
        orderBy: { startAt: 'asc' },
        take: 100,
      }),
      db.forecastRun.findFirst({
        where: { organisationId: orgId },
        orderBy: { generatedAt: 'desc' },
        select: { outputsJson: true, metricsSummaryJson: true, generatedAt: true },
      }),
      db.modelVersion.groupBy({
        by: ['deploymentStatus'],
        where: { organisationId: orgId },
        _count: { _all: true },
      }),
    ]);

    const stateCounts: Record<string, number> = {};
    for (const row of recCounts) {
      stateCounts[row.lifecycleState] = row._count._all;
    }

    const modelStatusCounts: Record<string, number> = {};
    for (const row of modelCounts) {
      modelStatusCounts[row.deploymentStatus] = row._count._all;
    }

    let forecast30d: { expectedRevenue: number; expectedOccPct: number; expectedNights: number } | null = null;
    let elasticityStatus: string | null = null;
    if (latestForecast?.outputsJson) {
      try {
        const horizons = JSON.parse(latestForecast.outputsJson) as Array<{
          horizonDays: number;
          expectedRevenueGbp?: number;
          predictedOccPct?: number;
          expectedRoomNights?: number;
        }>;
        const h30 = horizons.find((h) => h.horizonDays === 30) || horizons[0];
        if (h30 && Number.isFinite(h30.expectedRevenueGbp) && Number.isFinite(h30.predictedOccPct)) {
          forecast30d = {
            expectedRevenue: h30.expectedRevenueGbp ?? 0,
            expectedOccPct: h30.predictedOccPct ?? 0,
            expectedNights: h30.expectedRoomNights ?? 0,
          };
        }
      } catch {}
    }
    if (latestForecast?.metricsSummaryJson) {
      try {
        const sum = JSON.parse(latestForecast.metricsSummaryJson) as { elasticity?: { status?: string } };
        elasticityStatus = sum.elasticity?.status ?? null;
      } catch {}
    }

    return NextResponse.json({
      success: true,
      data: {
        analytics,
        emergencyPause,
        pmsBridgeConfigured: isPmsBridgeConfigured(),
        lastRun,
        lastBackfillAt: lastBackfill?.value || null,
        stateCounts,
        properties: propertiesWithPolicy,
        jobs,
        auditEvents,
        holidays,
        localEvents,
        mlSummary: {
          activeModels: modelStatusCounts['Active'] ?? 0,
          shadowModels: modelStatusCounts['Shadow'] ?? 0,
          forecast30d,
          elasticityStatus,
          lastTrainedAt: latestForecast?.generatedAt ?? null,
        },
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
