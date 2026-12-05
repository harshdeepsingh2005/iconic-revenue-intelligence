import { db } from '@/lib/db';
import { getPortfolioAnalytics } from '@/lib/analytics/portfolio';
import { loadActiveMlSuite, optimiseRateConstrained } from '@/lib/ml/pipeline';
import { calculateNightlyRecommendation, RULE_SET_VERSION } from './engine';

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function expandOccupiedDates(
  reservations: Array<{ propertyId: string; checkInDate: Date; checkOutDate: Date; status: string }>,
  blockedDates: Array<{ propertyId: string; startDate: Date; endDate: Date }>
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  const markRange = (propertyId: string, start: Date, end: Date, inclusiveEnd: boolean) => {
    let set = map.get(propertyId);
    if (!set) {
      set = new Set<string>();
      map.set(propertyId, set);
    }
    const cursor = new Date(`${toDateStr(start)}T00:00:00.000Z`);
    const endDay = new Date(`${toDateStr(end)}T00:00:00.000Z`);
    let guard = 0;
    while (
      (inclusiveEnd ? cursor <= endDay : cursor < endDay) &&
      guard < 365
    ) {
      set.add(toDateStr(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      guard++;
    }
  };

  for (const r of reservations) {
    if (r.status === 'Cancelled') continue;
    markRange(r.propertyId, r.checkInDate, r.checkOutDate, false);
  }
  for (const b of blockedDates) {
    markRange(b.propertyId, b.startDate, b.endDate, true);
  }
  return map;
}

export async function runPricingEngine(options?: {
  propertyId?: string;
  propertyIds?: string[];
  horizonDays?: number;
  actor?: string;
  organisationId?: string;
}) {
  const organisationId = options?.organisationId || 'org_iconic_spaces';
  const horizonDays = Math.min(90, Math.max(1, options?.horizonDays ?? 30));
  const actor = options?.actor || 'system:pricing-run';
  const now = new Date();
  const todayStr = toDateStr(now);
  const horizonEnd = new Date(now.getTime() + horizonDays * 86400000);
  const scopedIds =
    options?.propertyIds && options.propertyIds.length > 0
      ? options.propertyIds
      : options?.propertyId
      ? [options.propertyId]
      : null;

  const run = await db.pricingRun.create({
    data: {
      organisationId,
      ruleSetVersion: RULE_SET_VERSION,
      horizonDays,
      status: 'Running',
      notes: scopedIds ? `Scoped to ${scopedIds.length} properties` : 'Portfolio-wide V1 run',
    },
  });

  try {
    const [properties, holidays, snapshots, reservations, blockedDates, analytics, lastBackfill, mlSuite, holidayImpact, relLinks] =
      await Promise.all([
        db.property.findMany({
          where: scopedIds
            ? { organisationId, id: { in: scopedIds } }
            : { organisationId, status: 'Active' },
          include: { policy: true },
          orderBy: { name: 'asc' },
        }),
        db.ukBankHoliday.findMany(),
        db.dailyRateSnapshot.findMany({
          where: {
            stayDate: { gte: todayStr, lte: toDateStr(horizonEnd) },
            property: { organisationId },
            ...(scopedIds ? { propertyId: { in: scopedIds } } : {}),
          },
        }),
        db.reservation.findMany({
          where: {
            status: { not: 'Cancelled' },
            checkOutDate: { gte: now },
            checkInDate: { lte: horizonEnd },
            property: { organisationId },
            ...(scopedIds ? { propertyId: { in: scopedIds } } : {}),
          },
          select: { propertyId: true, checkInDate: true, checkOutDate: true, status: true },
        }),
        db.blockedDate.findMany({
          where: {
            endDate: { gte: now },
            startDate: { lte: horizonEnd },
            property: { organisationId },
            ...(scopedIds ? { propertyId: { in: scopedIds } } : {}),
          },
          select: { propertyId: true, startDate: true, endDate: true },
        }),
        getPortfolioAnalytics(organisationId),
        db.$queryRaw<Array<{ value: unknown }>>`SELECT value FROM SystemConfig WHERE key IN (${`lastBackfillAt:${organisationId}`}, 'lastBackfillAt') ORDER BY updatedAt DESC LIMIT 1`
          .then((rows) => {
            const v = rows[0]?.value;
            if (!v) return null;
            return { value: v instanceof Date ? v.toISOString() : String(v) };
          })
          .catch(() => null),
        loadActiveMlSuite(organisationId),
        db.eventImpactEstimate.findUnique({
          where: {
            scopeKey:
              organisationId === 'org_iconic_spaces'
                ? 'portfolio::uk_bank_holiday'
                : `${organisationId}::uk_bank_holiday`,
          },
        }),
        db.propertyLocationRelevance.findMany({ where: { targetType: 'attraction', property: { organisationId } } }),
      ]);

    const existingProtectedRecs = await db.pricingRecommendation.findMany({
      where: {
        propertyId: { in: properties.map((p) => p.id) },
        stayDate: { gte: todayStr, lte: toDateStr(horizonEnd) },
        lifecycleState: { in: ['EditedAndApproved', 'Approved', 'Queued', 'Submitted', 'Accepted', 'Verified'] },
      },
      select: { propertyId: true, stayDate: true, lifecycleState: true },
    });
    const protectedRecSet = new Set(
      existingProtectedRecs.map((r) => `${r.propertyId}::${r.stayDate}`)
    );

    const attractionScoreMap = new Map<string, number>();
    for (const l of relLinks) {
      attractionScoreMap.set(
        l.propertyId,
        Math.max(attractionScoreMap.get(l.propertyId) || 0, l.relevanceScore)
      );
    }

    const holidayMap = new Map(holidays.map((h) => [h.date, h.title]));
    const occupiedMap = expandOccupiedDates(reservations, blockedDates);

    // Prefer pms_override over smoobu_calendar for currentKnownRate
    const knownRateMap = new Map<string, number>();
    for (const s of snapshots) {
      const key = `${s.propertyId}::${s.stayDate}`;
      if (!knownRateMap.has(key) || s.source === 'pms_override' || s.source === 'beds24_verified') {
        knownRateMap.set(key, s.rate);
      }
    }

    const lastIngestionAt = lastBackfill?.value ? new Date(lastBackfill.value) : now;
    const upserts = [];

    for (const property of properties) {
      const policy = property.policy;
      const minFloorRate = policy?.minFloorRate ?? Math.max(45, Math.round(property.baseRate * 0.6));
      const maxCeilingRate = policy?.maxCeilingRate ?? Math.max(500, Math.round(property.baseRate * 2.5));
      const maxDailyChangePct = policy?.maxDailyChangePct ?? 25;
      const weekendMultiplier = policy?.weekendMultiplier ?? 1.2;
      const roundingStep = policy?.roundingStep ?? 1;
      const defaultMinStay = policy?.defaultMinStay ?? 2;

      let excludedDates: string[] = [];
      let manualOverrides: Record<string, { price: number; minStay?: number; reason?: string }> = {};
      try {
        if (policy?.excludedDatesJson) excludedDates = JSON.parse(policy.excludedDatesJson);
      } catch {}
      try {
        if (policy?.manualOverridesJson) manualOverrides = JSON.parse(policy.manualOverridesJson);
      } catch {}

      const occDates = occupiedMap.get(property.id);

      for (let i = 0; i < horizonDays; i++) {
        const stayDt = new Date(now.getTime() + i * 86400000);
        const stayDate = toDateStr(stayDt);
        if (protectedRecSet.has(`${property.id}::${stayDate}`)) {
          continue; // Never silently overwrite manual overrides, approved, or published recommendations
        }
        const isOccupiedOrBlocked = occDates?.has(stayDate) ?? false;
        const currentKnownRate = knownRateMap.get(`${property.id}::${stayDate}`) ?? null;

        const out = calculateNightlyRecommendation({
          propertyId: property.id,
          stayDate,
          currency: property.currency,
          baseRate: property.baseRate,
          weekendRate: property.weekendRate,
          currentKnownRate,
          defaultMinStay,
          minFloorRate,
          maxCeilingRate,
          maxDailyChangePct,
          weekendMultiplier,
          roundingStep,
          excludedDates,
          manualOverride: manualOverrides[stayDate] ?? null,
          isOccupiedOrBlocked,
          daysUntilStay: i,
          portfolioOccupancyNext30Pct: analytics.next30DaysOccupancyPct,
          holidayTitle: holidayMap.get(stayDate) ?? null,
          lastIngestionAt,
          now,
        });

        if (!out.eligible) continue;

        // Safe default: autoPublishEnabled is false unless explicitly turned on & passes confidence/change gates
        const changePct =
          currentKnownRate && currentKnownRate > 0
            ? Math.abs(((out.recommendedRate - currentKnownRate) / currentKnownRate) * 100)
            : 0;
        const autoQualified =
          Boolean(policy?.autoPublishEnabled) &&
          out.dataQualityStatus === 'Valid' &&
          out.confidenceScore >= (policy?.minConfidenceThreshold ?? 0.75) &&
          changePct <= (policy?.autoApproveMaxChangePct ?? 10) &&
          !manualOverrides[stayDate];

        const hasTrainedMl = Boolean(
          mlSuite.adrModels?.length ||
            mlSuite.cancelModels?.length ||
            mlSuite.occModels?.length ||
            mlSuite.adrModel ||
            mlSuite.cancelModel ||
            mlSuite.occModel
        );
        const propStat = analytics.byProperty.find((bp) => bp.id === property.id);
        const histOccPct = propStat ? Math.round((propStat.next30OccupiedNights / 30) * 100) : analytics.next30DaysOccupancyPct;
        const holidayTitle = holidayMap.get(stayDate) ?? null;
        const eventLiftPct = holidayTitle && holidayImpact ? holidayImpact.recommendedMaxUpliftPct : 0;

        const shadow = hasTrainedMl
          ? optimiseRateConstrained({
              baseRate: property.baseRate,
              bedrooms: property.bedrooms,
              stayDate,
              minFloorRate,
              maxCeilingRate,
              maxDailyChangePct,
              currentKnownRate,
              roundingStep,
              daysUntilStay: i,
              isBankHoliday: Boolean(holidayTitle),
              histPropertyOccPct: histOccPct,
              eventImpactLiftPct: eventLiftPct,
              attractionScore: attractionScoreMap.get(property.id) ?? 0.35,
              suite: mlSuite,
            })
          : null;

        upserts.push(
          db.pricingRecommendation.upsert({
            where: { propertyId_stayDate: { propertyId: property.id, stayDate } },
            create: {
              runId: run.id,
              propertyId: property.id,
              stayDate,
              currency: out.currency,
              baseRate: out.baseRate,
              calculatedRate: out.calculatedRate,
              recommendedRate: out.recommendedRate,
              currentKnownRate: out.currentKnownRate,
              minStay: out.minStay,
              factorSeasonality: out.factors.seasonality,
              factorDayOfWeek: out.factors.dayOfWeek,
              factorOccupancy: out.factors.occupancy,
              factorLeadTime: out.factors.leadTime,
              factorEvent: out.factors.event,
              factorMarket: out.factors.market,
              constraintsAppliedJson: JSON.stringify(out.constraintsApplied),
              explanation: out.explanation,
              confidenceScore: out.confidenceScore,
              dataQualityStatus: out.dataQualityStatus,
              lifecycleState: autoQualified ? 'Approved' : 'NeedsReview',
              approvedRate: autoQualified ? out.recommendedRate : null,
              approvedBy: autoQualified ? 'policy:auto-approved' : null,
              approvedAt: autoQualified ? now : null,
              shadowModelRate: shadow?.shadowRate ?? null,
              mlBookingProb: shadow?.predictedBookingProb ?? null,
              mlCancelProb: shadow?.predictedCancelProb ?? null,
              mlExpectedRevenue: shadow?.expectedNetRevenue ?? null,
              mlEventImpactLiftPct: shadow ? eventLiftPct : null,
              mlModelVersion: shadow ? mlSuite.versionTag : null,
            },
            update: {
              runId: run.id,
              baseRate: out.baseRate,
              calculatedRate: out.calculatedRate,
              recommendedRate: out.recommendedRate,
              currentKnownRate: out.currentKnownRate,
              minStay: out.minStay,
              factorSeasonality: out.factors.seasonality,
              factorDayOfWeek: out.factors.dayOfWeek,
              factorOccupancy: out.factors.occupancy,
              factorLeadTime: out.factors.leadTime,
              factorEvent: out.factors.event,
              factorMarket: out.factors.market,
              constraintsAppliedJson: JSON.stringify(out.constraintsApplied),
              explanation: out.explanation,
              confidenceScore: out.confidenceScore,
              dataQualityStatus: out.dataQualityStatus,
              // Do not clobber already-verified or manually approved future rates unless still in review
              lifecycleState: autoQualified ? 'Approved' : 'NeedsReview',
              shadowModelRate: shadow?.shadowRate ?? null,
              mlBookingProb: shadow?.predictedBookingProb ?? null,
              mlCancelProb: shadow?.predictedCancelProb ?? null,
              mlExpectedRevenue: shadow?.expectedNetRevenue ?? null,
              mlEventImpactLiftPct: shadow ? eventLiftPct : null,
              mlModelVersion: shadow ? mlSuite.versionTag : null,
            },
          })
        );
      }
    }

    for (let i = 0; i < upserts.length; i += 200) {
      await db.$transaction(upserts.slice(i, i + 200));
    }

    const completed = await db.pricingRun.update({
      where: { id: run.id },
      data: {
        status: 'Completed',
        propertyCount: properties.length,
        recommendationCount: upserts.length,
        completedAt: new Date(),
      },
    });

    await db.auditEvent.create({
      data: {
        organisationId,
        actor,
        action: 'PRICING_RUN_COMPLETED',
        scopeType: options?.propertyId ? 'Property' : 'Portfolio',
        scopeId: options?.propertyId || organisationId,
        correlationId: run.id,
        details: JSON.stringify({
          horizonDays,
          propertyCount: properties.length,
          recommendationCount: upserts.length,
        }),
      },
    });

    return completed;
  } catch (err: unknown) {
    await db.pricingRun.update({
      where: { id: run.id },
      data: {
        status: 'Failed',
        notes: err instanceof Error ? err.message : String(err),
        completedAt: new Date(),
      },
    });
    throw err;
  }
}

