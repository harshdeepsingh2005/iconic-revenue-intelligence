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
