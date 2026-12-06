import { db } from '@/lib/db';
import { fetchOpenMeteoDailyForecast } from './live-demand';

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Generates leakage-free Property×StayDate feature vectors (`PropertyDateFeature`)
 * from canonical PMS data, historical occupancy/lead-time/cancellation stats, and Live Demand links.
 * Explicitly tracks `missingFieldsJson` and `dataQualityStatus`.
 */
export async function buildPropertyDateFeatures(options: {
  organisationId: string;
  propertyId?: string;
  horizonDays?: number;
  asOfDate?: Date;
}): Promise<{ createdOrUpdated: number; missingCoordsCount: number }> {
  const organisationId = options.organisationId?.trim();
  if (!organisationId) {
    throw new Error('buildPropertyDateFeatures requires a non-empty organisationId.');
  }
  const asOf = options.asOfDate ?? new Date();
  const asOfMs = asOf.getTime();
  const pace7CutoffMs = asOfMs - 7 * 86400000;
  const pace14CutoffMs = asOfMs - 14 * 86400000;
  const horizonDays = Math.min(90, Math.max(1, options.horizonDays ?? 30));
  const horizonEnd = new Date(asOfMs + horizonDays * 86400000);

  const [properties, reservations, blockedDates, snapshots, holidays, events, links] =
    await Promise.all([
      db.property.findMany({
        where: {
          organisationId,
          ...(options.propertyId ? { id: options.propertyId } : { status: 'Active' }),
        },
      }),
      db.reservation.findMany({
        where: {
          property: { organisationId },
          ...(options.propertyId ? { propertyId: options.propertyId } : {}),
        },
        select: {
          propertyId: true,
          status: true,
          checkInDate: true,
          checkOutDate: true,
          nights: true,
          totalAmount: true,
          bookedAt: true,
          cancelledAt: true,
        },
      }),
      db.blockedDate.findMany({
        where: {
          property: { organisationId },
          ...(options.propertyId ? { propertyId: options.propertyId } : {}),
        },
      }),
      db.dailyRateSnapshot.findMany({
        where: {
          stayDate: { gte: toDateStr(asOf), lte: toDateStr(horizonEnd) },
          property: { organisationId },
          ...(options.propertyId ? { propertyId: options.propertyId } : {}),
        },
      }),
      db.ukBankHoliday.findMany(),
      db.localEvent.findMany(),
      db.propertyLocationRelevance.findMany({
        where: {
          property: { organisationId },
          ...(options.propertyId ? { propertyId: options.propertyId } : {}),
        },
      }),
    ]);

  const holidaySet = new Set(holidays.map((h) => h.date));
  const knownRateMap = new Map<string, number>();
  for (const s of snapshots) {
    const key = `${s.propertyId}::${s.stayDate}`;
    if (!knownRateMap.has(key) || s.source === 'pms_override' || s.source === 'beds24_verified') {
      knownRateMap.set(key, s.rate);
    }
  }

  // Group events by affected stayDate & property relevance
  const eventsByDate = new Map<string, Array<{ id: string; city: string }>>();
  for (const ev of events) {
    let nights: string[] = [];
    try {
      nights = JSON.parse(ev.affectedNightsJson);
    } catch {}
    for (const d of nights) {
      const list = eventsByDate.get(d) || [];
      list.push({ id: ev.id, city: ev.city });
      eventsByDate.set(d, list);
    }
  }

  const eventLinkMap = new Map<string, { km: number; driveMin: number | null; relevance: number }>();
  const propertyAttractionScore = new Map<string, number>();
  for (const l of links) {
    if (l.targetType === 'event' && l.eventId) {
      eventLinkMap.set(`${l.propertyId}::${l.eventId}`, {
        km: l.haversineKm,
        driveMin: l.estimatedDriveMinutes,
        relevance: l.relevanceScore,
      });
    } else if (l.targetType === 'attraction') {
      propertyAttractionScore.set(
        l.propertyId,
        Math.max(propertyAttractionScore.get(l.propertyId) || 0, l.relevanceScore)
      );
    }
  }

  const blockedSet = new Map<string, Set<string>>();
  for (const b of blockedDates) {
    const set = blockedSet.get(b.propertyId) || new Set<string>();
    const cur = new Date(`${toDateStr(b.startDate)}T00:00:00.000Z`);
    const end = new Date(`${toDateStr(b.endDate)}T00:00:00.000Z`);
    let g = 0;
    while (cur <= end && g < 365) {
      set.add(toDateStr(cur));
      cur.setUTCDate(cur.getUTCDate() + 1);
      g++;
    }
    blockedSet.set(b.propertyId, set);
  }

  const [cardiffWeather, londonWeather] = await Promise.all([
    fetchOpenMeteoDailyForecast('Cardiff'),
    fetchOpenMeteoDailyForecast('London'),
  ]);
  const hasMarketCred = Boolean(process.env.MARKET_DATA_API_KEY);

  let upserted = 0;
  let missingCoordsCount = 0;

  for (const prop of properties) {
    const cityWeather = (prop.city || 'Cardiff').toLowerCase().includes('london')
      ? londonWeather
      : cardiffWeather;
    if (prop.coordinateStatus !== 'Verified') missingCoordsCount++;
    const propRes = reservations.filter((r) => r.propertyId === prop.id);

    // Precompute historical (strictly before `asOf`) stats per property
    let histTotal = 0;
    let histCancelled = 0;
    let histSoldNights = 0;
    let histRev = 0;
    let leadSum = 0;
    let leadCount = 0;
    const occupiedOnBooks = new Map<string, boolean>();
    const pace7Map = new Map<string, number>();
    const pace14Map = new Map<string, number>();
    const monthOccCounts = new Map<number, number>();

    for (const r of propRes) {
      const bookedMs = r.bookedAt?.getTime() ?? null;
      const inFutureOrActiveAsOf = bookedMs === null || bookedMs <= asOfMs;
      if (!inFutureOrActiveAsOf) continue;

      const wasCancelledByAsOf =
        r.status === 'Cancelled' && (!r.cancelledAt || r.cancelledAt.getTime() <= asOfMs);

      if (r.checkInDate.getTime() < asOfMs) {
        histTotal++;
        if (wasCancelledByAsOf) {
          histCancelled++;
        } else {
          histSoldNights += r.nights;
          histRev += r.totalAmount;
          const m = r.checkInDate.getUTCMonth() + 1;
          monthOccCounts.set(m, (monthOccCounts.get(m) || 0) + r.nights);
          if (bookedMs !== null) {
            const lt = (r.checkInDate.getTime() - bookedMs) / 86400000;
            if (lt >= 0 && lt <= 730) {
              leadSum += lt;
              leadCount++;
            }
          }
        }
      }

      if (!wasCancelledByAsOf) {
        const cur = new Date(`${toDateStr(r.checkInDate)}T00:00:00.000Z`);
        const end = new Date(`${toDateStr(r.checkOutDate)}T00:00:00.000Z`);
        let g = 0;
        while (cur < end && g < 180) {
          const ds = toDateStr(cur);
          occupiedOnBooks.set(ds, true);
          if (bookedMs !== null && bookedMs >= pace7CutoffMs && bookedMs <= asOfMs) {
            pace7Map.set(ds, (pace7Map.get(ds) || 0) + 1);
          }
          if (bookedMs !== null && bookedMs >= pace14CutoffMs && bookedMs <= asOfMs) {
            pace14Map.set(ds, (pace14Map.get(ds) || 0) + 1);
          }
          cur.setUTCDate(cur.getUTCDate() + 1);
          g++;
        }
      }
    }

    const histPropertyAdr = histSoldNights > 0 ? Number((histRev / histSoldNights).toFixed(2)) : null;
    const avgLeadTimeDays = leadCount > 0 ? Number((leadSum / leadCount).toFixed(1)) : null;
    const cancelRatePropertyPct =
      histTotal > 0 ? Number(((histCancelled / histTotal) * 100).toFixed(1)) : null;

    const batch = [];
    for (let i = 0; i < horizonDays; i++) {
      const dt = new Date(asOfMs + i * 86400000);
      const stayDate = toDateStr(dt);
      const dow = dt.getUTCDay();
      const month = dt.getUTCMonth() + 1;
      const isWeekend = dow === 5 || dow === 6;
      const isBankHoliday = holidaySet.has(stayDate);
      const isOccupiedOrBlocked =
        Boolean(occupiedOnBooks.get(stayDate)) || Boolean(blockedSet.get(prop.id)?.has(stayDate));

      const dateEvents = (eventsByDate.get(stayDate) || []).filter((e) =>
        eventLinkMap.has(`${prop.id}::${e.id}`)
      );
      let maxEventRelevance = 0;
      let nearestEventKm: number | null = null;
      let nearestEventTravelMin: number | null = null;

      for (const e of dateEvents) {
        const link = eventLinkMap.get(`${prop.id}::${e.id}`);
        if (link) {
          maxEventRelevance = Math.max(maxEventRelevance, link.relevance);
          if (nearestEventKm === null || link.km < nearestEventKm) {
            nearestEventKm = link.km;
            nearestEventTravelMin = link.driveMin;
          }
        }
      }

      const hasWeatherForDate = cityWeather.has(stayDate);
      const missingFields: string[] = [];
      if (prop.coordinateStatus !== 'Verified') missingFields.push('property_coordinates');
      if (!hasMarketCred) missingFields.push('competitor_rates');
      if (!hasWeatherForDate) missingFields.push('weather_forecast');
      const currentKnownRate = knownRateMap.get(`${prop.id}::${stayDate}`) ?? null;
      if (currentKnownRate === null) missingFields.push('current_known_rate');

      const dataQualityStatus = missingFields.includes('current_known_rate') ? 'Partial' : 'Valid';
      const histMonthNights = monthOccCounts.get(month) || 0;
      const histMonthOccPct = histMonthNights > 0 ? Math.min(100, Number(((histMonthNights / 30) * 100).toFixed(1))) : null;

      const payload = {
        capturedAt: asOf,
        featureSource: 'pms_reconciled+live_demand',
        dataQualityStatus,
        daysToArrival: i,
        dayOfWeek: dow,
        month,
        isWeekend,
        isBankHoliday,
        isOccupiedOrBlocked,
        baseRate: prop.baseRate,
        currentKnownRate,
        onTheBooksPct: isOccupiedOrBlocked ? 100 : 0,
        pace7dBookings: pace7Map.get(stayDate) || 0,
        pace14dBookings: pace14Map.get(stayDate) || 0,
        histMonthOccPct,
        histPropertyAdr,
        avgLeadTimeDays,
        cancelRatePropertyPct,
        nearbyEventCount: dateEvents.length,
        maxEventRelevance,
        nearestEventKm,
        nearestEventTravelMin,
        attractionScore: propertyAttractionScore.get(prop.id) || 0,
        competitorSignalStatus: hasMarketCred ? 'Active' : 'Missing',
        weatherSignalStatus: hasWeatherForDate ? 'Active' : 'Missing',
        missingFieldsJson: JSON.stringify(missingFields),
      };

      batch.push(
        db.propertyDateFeature.upsert({
          where: { propertyId_stayDate: { propertyId: prop.id, stayDate } },
          create: { propertyId: prop.id, stayDate, ...payload },
          update: payload,
        })
      );
    }

    for (let b = 0; b < batch.length; b += 100) {
      await db.$transaction(batch.slice(b, b + 100));
    }
    upserted += batch.length;
  }

  return { createdOrUpdated: upserted, missingCoordsCount };
}

