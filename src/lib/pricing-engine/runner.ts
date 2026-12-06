import crypto from 'crypto';
import { db } from '@/lib/db';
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
  startOffsetDays?: number;
  actor?: string;
  organisationId?: string;
}) {
  const organisationId = options?.organisationId || 'org_iconic_spaces';
  const startOffset = Math.min(150, Math.max(0, options?.startOffsetDays ?? 0));
  const horizonDays = Math.min(150, Math.max(1, options?.horizonDays ?? 120));
  const actor = options?.actor || 'system:pricing-run';
  const now = new Date();
  const windowStart = new Date(now.getTime() + startOffset * 86400000);
  const todayStr = toDateStr(windowStart);
  const horizonEnd = new Date(now.getTime() + (startOffset + horizonDays) * 86400000);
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
    const [properties, holidays, localEvents, snapshots, reservations, blockedDates, lastBackfill, mlSuite, holidayImpact, relLinks] =
      await Promise.all([
        db.property.findMany({
          where: scopedIds
            ? { organisationId, id: { in: scopedIds } }
            : { organisationId, status: 'Active' },
          include: { policy: true },
          orderBy: { name: 'asc' },
        }),
        db.ukBankHoliday.findMany(),
        db.localEvent.findMany({
          where: {
            source: { not: 'uk_bank_holiday' },
            endAt: { gte: now },
            startAt: { lte: horizonEnd },
          },
        }),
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
    const localEventByCityDate = new Map<string, { name: string; multiplier: number }>();
    for (const ev of localEvents) {
      const cityKey = (ev.city || 'all').toLowerCase();
      let dates: string[] = [];
      try {
        dates = JSON.parse(ev.affectedNightsJson || '[]') as string[];
      } catch {}
      if (dates.length === 0) dates = [toDateStr(ev.startAt)];
      const mult =
        ev.ticketSignal === 'SoldOut'
          ? 1.18
          : ev.ticketSignal === 'High'
          ? 1.14
          : ev.ticketSignal === 'Medium'
          ? 1.09
          : 1.0 + Math.min(0.14, ev.sourceConfidence * 0.12);
      for (const ds of dates) {
        const key = `${cityKey}::${ds}`;
        const existing = localEventByCityDate.get(key);
        if (!existing || mult > existing.multiplier) {
          localEventByCityDate.set(key, { name: ev.name, multiplier: Number(mult.toFixed(2)) });
        }
      }
    }
    const occupiedMap = expandOccupiedDates(reservations, blockedDates);

    // Compute next-30-day occupancy directly from occupiedMap (avoids scanning all historical reservations)
    const next30Dates: string[] = [];
    for (let dIdx = 0; dIdx < 30; dIdx++) {
      next30Dates.push(toDateStr(new Date(now.getTime() + dIdx * 86400000)));
    }
    let totalNext30Occ = 0;
    const propNext30OccMap = new Map<string, number>();
    for (const p of properties) {
      const pOcc = occupiedMap.get(p.id);
      let occCount = 0;
      if (pOcc) {
        for (const ds of next30Dates) {
          if (pOcc.has(ds)) occCount++;
        }
      }
      totalNext30Occ += occCount;
      propNext30OccMap.set(p.id, Math.round((occCount / 30) * 100));
    }
    const portfolioNext30OccPct =
      properties.length > 0 ? Math.round((totalNext30Occ / (properties.length * 30)) * 100) : 0;

    // Prefer pms_override over smoobu_calendar for currentKnownRate
    const knownRateMap = new Map<string, number>();
    for (const s of snapshots) {
      const key = `${s.propertyId}::${s.stayDate}`;
      if (!knownRateMap.has(key) || s.source === 'pms_override' || s.source === 'beds24_verified') {
        knownRateMap.set(key, s.rate);
      }
    }

    const lastIngestionAt = lastBackfill?.value ? new Date(lastBackfill.value) : now;
    const upsertRows: Array<{
      id: string;
      runId: string;
      propertyId: string;
      stayDate: string;
      currency: string;
      baseRate: number;
      calculatedRate: number;
      recommendedRate: number;
      currentKnownRate: number | null;
      minStay: number;
      factorSeasonality: number;
      factorDayOfWeek: number;
      factorOccupancy: number;
      factorLeadTime: number;
      factorEvent: number;
      factorMarket: number;
      constraintsAppliedJson: string;
      explanation: string;
      confidenceScore: number;
      dataQualityStatus: string;
      lifecycleState: string;
      approvedRate: number | null;
      approvedBy: string | null;
      approvedAt: Date | null;
      shadowModelRate: number | null;
      mlBookingProb: number | null;
      mlCancelProb: number | null;
      mlExpectedRevenue: number | null;
      mlEventImpactLiftPct: number | null;
      mlModelVersion: string | null;
    }> = [];
    const shadowUpdates: ReturnType<typeof db.pricingRecommendation.update>[] = [];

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
      const propNext30OccPct = propNext30OccMap.get(property.id) ?? portfolioNext30OccPct;
      const blendedOccPct = Math.round(propNext30OccPct * 0.7 + portfolioNext30OccPct * 0.3);
      const cityKey = (property.city || 'Cardiff').toLowerCase();

      const hasTrainedMl = Boolean(
        mlSuite.adrModels?.length ||
          mlSuite.cancelModels?.length ||
          mlSuite.occModels?.length ||
          mlSuite.adrModel ||
          mlSuite.cancelModel ||
          mlSuite.occModel
      );

      for (let i = startOffset; i < startOffset + horizonDays; i++) {
        const stayDt = new Date(now.getTime() + i * 86400000);
        const stayDate = toDateStr(stayDt);
        const isOccupiedOrBlocked = occDates?.has(stayDate) ?? false;
        const currentKnownRate = knownRateMap.get(`${property.id}::${stayDate}`) ?? null;
        const holidayTitle = holidayMap.get(stayDate) ?? null;
        const cityEv = localEventByCityDate.get(`${cityKey}::${stayDate}`) ?? null;
        const allEv = localEventByCityDate.get(`all::${stayDate}`) ?? null;
        const localEv =
          cityEv && allEv
            ? cityEv.multiplier >= allEv.multiplier
              ? cityEv
              : allEv
            : cityEv || allEv;
        const eventLiftPct =
          (holidayTitle || localEv) && holidayImpact
            ? holidayImpact.recommendedMaxUpliftPct
            : localEv
            ? Math.round((localEv.multiplier - 1) * 100)
            : 0;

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
              isBankHoliday: Boolean(holidayTitle || localEv),
              histPropertyOccPct: propNext30OccPct,
              eventImpactLiftPct: eventLiftPct,
              attractionScore: attractionScoreMap.get(property.id) ?? 0.35,
              suite: mlSuite,
            })
          : null;

        if (protectedRecSet.has(`${property.id}::${stayDate}`)) {
          // Refresh ML shadow insights without mutating approved/published rates or lifecycle state
          if (shadow) {
            shadowUpdates.push(
              db.pricingRecommendation.update({
                where: { propertyId_stayDate: { propertyId: property.id, stayDate } },
                data: {
                  shadowModelRate: shadow.shadowRate,
                  mlBookingProb: shadow.predictedBookingProb,
                  mlCancelProb: shadow.predictedCancelProb,
                  mlExpectedRevenue: shadow.expectedNetRevenue,
                  mlEventImpactLiftPct: eventLiftPct,
                  mlModelVersion: mlSuite.versionTag,
                },
              })
            );
          }
          continue;
        }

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
          // Compute full dynamic rate & demand factors even on booked nights (stored as 'Booked', never published)
          isOccupiedOrBlocked: false,
          daysUntilStay: i,
          portfolioOccupancyNext30Pct: portfolioNext30OccPct,
          propertyOccupancyNext30Pct: blendedOccPct,
          holidayTitle,
          localEventTitle: localEv?.name ?? null,
          localEventMultiplier: localEv?.multiplier ?? null,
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
          !isOccupiedOrBlocked &&
          Boolean(policy?.autoPublishEnabled) &&
          out.dataQualityStatus === 'Valid' &&
          out.confidenceScore >= (policy?.minConfidenceThreshold ?? 0.75) &&
          changePct <= (policy?.autoApproveMaxChangePct ?? 10) &&
          !manualOverrides[stayDate];

        upsertRows.push({
          id: `rec_${crypto.randomBytes(10).toString('hex')}`,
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
          lifecycleState: isOccupiedOrBlocked
            ? 'Booked'
            : autoQualified
            ? 'Approved'
            : 'NeedsReview',
          approvedRate: autoQualified ? out.recommendedRate : null,
          approvedBy: autoQualified ? 'policy:auto-approved' : null,
          approvedAt: autoQualified ? now : null,
          shadowModelRate: shadow?.shadowRate ?? null,
          mlBookingProb: shadow?.predictedBookingProb ?? null,
          mlCancelProb: shadow?.predictedCancelProb ?? null,
          mlExpectedRevenue: shadow?.expectedNetRevenue ?? null,
          mlEventImpactLiftPct: shadow ? eventLiftPct : null,
          mlModelVersion: shadow ? mlSuite.versionTag : null,
        });
      }
    }

    // Batch multi-row SQLite/D1 INSERT..ON CONFLICT (3 rows = 96 params < 100 D1 bind limit)
    const sqlStatements = [];
    for (let i = 0; i < upsertRows.length; i += 3) {
      const chunk = upsertRows.slice(i, i + 3);
      const placeholders = chunk
        .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .join(', ');
      const params: unknown[] = [];
      for (const r of chunk) {
        params.push(
          r.id,
          r.runId,
          r.propertyId,
          r.stayDate,
          r.currency,
          r.baseRate,
          r.calculatedRate,
          r.recommendedRate,
          r.currentKnownRate,
          r.minStay,
          r.factorSeasonality,
          r.factorDayOfWeek,
          r.factorOccupancy,
          r.factorLeadTime,
          r.factorEvent,
          r.factorMarket,
          r.constraintsAppliedJson,
          r.explanation,
          r.confidenceScore,
          r.dataQualityStatus,
          r.lifecycleState,
          r.approvedRate,
          r.approvedBy,
          r.approvedAt,
          r.shadowModelRate,
          r.mlBookingProb,
          r.mlCancelProb,
          r.mlExpectedRevenue,
          r.mlEventImpactLiftPct,
          r.mlModelVersion,
          now,
          now
        );
      }
      sqlStatements.push(
        db.$executeRawUnsafe(
          `INSERT INTO PricingRecommendation (
            id, runId, propertyId, stayDate, currency, baseRate, calculatedRate, recommendedRate,
            currentKnownRate, minStay, factorSeasonality, factorDayOfWeek, factorOccupancy,
            factorLeadTime, factorEvent, factorMarket, constraintsAppliedJson, explanation,
            confidenceScore, dataQualityStatus, lifecycleState, approvedRate, approvedBy, approvedAt,
            shadowModelRate, mlBookingProb, mlCancelProb, mlExpectedRevenue, mlEventImpactLiftPct,
            mlModelVersion, createdAt, updatedAt
          ) VALUES ${placeholders}
          ON CONFLICT(propertyId, stayDate) DO UPDATE SET
            runId = excluded.runId,
            baseRate = excluded.baseRate,
            calculatedRate = excluded.calculatedRate,
            recommendedRate = excluded.recommendedRate,
            currentKnownRate = excluded.currentKnownRate,
            minStay = excluded.minStay,
            factorSeasonality = excluded.factorSeasonality,
            factorDayOfWeek = excluded.factorDayOfWeek,
            factorOccupancy = excluded.factorOccupancy,
            factorLeadTime = excluded.factorLeadTime,
            factorEvent = excluded.factorEvent,
            factorMarket = excluded.factorMarket,
            constraintsAppliedJson = excluded.constraintsAppliedJson,
            explanation = excluded.explanation,
            confidenceScore = excluded.confidenceScore,
            dataQualityStatus = excluded.dataQualityStatus,
            lifecycleState = excluded.lifecycleState,
            shadowModelRate = excluded.shadowModelRate,
            mlBookingProb = excluded.mlBookingProb,
            mlCancelProb = excluded.mlCancelProb,
            mlExpectedRevenue = excluded.mlExpectedRevenue,
            mlEventImpactLiftPct = excluded.mlEventImpactLiftPct,
            mlModelVersion = excluded.mlModelVersion,
            updatedAt = excluded.updatedAt`,
          ...params
        )
      );
    }

    const allOps = [...sqlStatements, ...shadowUpdates];
    for (let i = 0; i < allOps.length; i += 40) {
      await db.$transaction(allOps.slice(i, i + 40));
    }

    const totalUpdated = upsertRows.length + shadowUpdates.length;
    const completed = await db.pricingRun.update({
      where: { id: run.id },
      data: {
        status: 'Completed',
        propertyCount: properties.length,
        recommendationCount: totalUpdated,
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
          recommendationCount: totalUpdated,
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

