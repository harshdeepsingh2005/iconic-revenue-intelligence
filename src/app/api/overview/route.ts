import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getPortfolioAnalytics } from '@/lib/analytics/portfolio';
import { isPmsBridgeConfigured } from '@/lib/pms-client';
import { isGlobalEmergencyPauseActive } from '@/lib/publishing/service';

export async function GET() {
  try {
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
    ] = await Promise.all([
      getPortfolioAnalytics(),
      isGlobalEmergencyPauseActive(),
      db.pricingRun.findFirst({ orderBy: { startedAt: 'desc' } }),
      db.systemConfig.findUnique({ where: { key: 'lastBackfillAt' } }),
      db.pricingRecommendation.groupBy({
        by: ['lifecycleState'],
        _count: { _all: true },
      }),
      db.publishingJob.findMany({
        include: { property: { select: { name: true, code: true } } },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      db.auditEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      db.property.findMany({
        include: { policy: true },
        orderBy: { name: 'asc' },
      }),
      db.ukBankHoliday.findMany({ orderBy: { date: 'asc' } }),
    ]);

    const stateCounts: Record<string, number> = {};
    for (const row of recCounts) {
      stateCounts[row.lifecycleState] = row._count._all;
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
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

