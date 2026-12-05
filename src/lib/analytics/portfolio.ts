import { db } from '@/lib/db';

export interface PortfolioAnalyticsSummary {
  totalProperties: number;
  beds24MappedCount: number;
  totalReservations: number;
  activeBookingsCount: number;
  cancelledCount: number;
  cancellationRatePct: number;
  grossBookedRevenue: number;
  soldRoomNights: number;
  adr: number;
  avgLeadTimeDays: number;
  next30DaysOccupancyPct: number;
  forwardOtbRevpar30d: number;
  revenueGrowthMomPct: number | null;
  revenueGrowthLabel: string | null;
  byChannel: Array<{ channel: string; bookings: number; cancelled: number; revenue: number; nights: number }>;
  monthlyTrend: Array<{ month: string; revenue: number; bookings: number; cancelled: number; revpar: number }>;
  byProperty: Array<{
    id: string;
    name: string;
    code: string;
    city: string | null;
    type: string;
    bedrooms: number;
    baseRate: number;
    primaryChannel: string;
    bookings: number;
    cancellations: number;
    revenue: number;
    soldNights: number;
    next30OccupiedNights: number;
    adr: number;
  }>;
  byTier: Array<{ tier: string; unitCount: number; adr: number; revenue: number }>;
  byDayOfWeek: Array<{ day: string; bookings: number; revenue: number; adr: number }>;
  leadTimeBuckets: Array<{ bucket: string; total: number; cancelled: number; cancelRatePct: number; adr: number }>;
  forwardOnTheBooks30d: { bookings: number; nights: number; revenue: number };
}

/**
 * Computes real historical KPIs from ingested PMS & Smoobu reservations.
 * Does not fabricate targets or missing payment records.
 */
export async function getPortfolioAnalytics(
  organisationId = 'org_iconic_spaces'
): Promise<PortfolioAnalyticsSummary> {
  const [properties, reservations, blockedDates] = await Promise.all([
    db.property.findMany({ where: { organisationId }, orderBy: { name: 'asc' } }),
    db.reservation.findMany({
      where: { property: { organisationId } },
      select: {
        propertyId: true,
        source: true,
        status: true,
        checkInDate: true,
        checkOutDate: true,
        nights: true,
        totalAmount: true,
        bookedAt: true,
      },
    }),
    db.blockedDate.findMany({ where: { property: { organisationId } } }),
  ]);

  const now = new Date();
  const next30End = new Date(now.getTime() + 30 * 86400000);

  let activeBookingsCount = 0;
  let cancelledCount = 0;
  let grossBookedRevenue = 0;
  let soldRoomNights = 0;
  let leadTimeSumDays = 0;
  let leadTimeSamples = 0;
  let next30OccupiedNights = 0;

  const channelMap = new Map<string, { bookings: number; cancelled: number; revenue: number; nights: number }>();
  const monthMap = new Map<string, { revenue: number; bookings: number; cancelled: number }>();
  const dowLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dowStats = dowLabels.map((day) => ({ day, bookings: 0, revenue: 0, nights: 0 }));
  const ltOrder = ['0-2d', '3-7d', '8-14d', '15-30d', '31-60d', '60+d'];
  const ltStats = new Map(ltOrder.map((b) => [b, { total: 0, cancelled: 0, revenue: 0, nights: 0 }]));
  let forwardBookings30d = 0;
  let forwardNights30d = 0;
  let forwardRevenue30d = 0;
  const propMap = new Map<
    string,
    {
      bookings: number;
      cancellations: number;
      revenue: number;
      soldNights: number;
      next30OccupiedNights: number;
      channels: Map<string, number>;
    }
  >();

  for (const r of reservations) {
    const ch = channelMap.get(r.source) || { bookings: 0, cancelled: 0, revenue: 0, nights: 0 };
    const monthKey = r.checkInDate.toISOString().slice(0, 7);
    const mo = monthMap.get(monthKey) || { revenue: 0, bookings: 0, cancelled: 0 };
    const pm = propMap.get(r.propertyId) || {
      bookings: 0,
      cancellations: 0,
      revenue: 0,
      soldNights: 0,
      next30OccupiedNights: 0,
      channels: new Map<string, number>(),
    };

    const leadDays = r.bookedAt
      ? (r.checkInDate.getTime() - r.bookedAt.getTime()) / 86400000
      : null;
    const ltKey =
      leadDays === null || leadDays < 0
        ? null
        : leadDays <= 2
        ? '0-2d'
        : leadDays <= 7
        ? '3-7d'
        : leadDays <= 14
        ? '8-14d'
        : leadDays <= 30
        ? '15-30d'
        : leadDays <= 60
        ? '31-60d'
        : '60+d';
    const ltEntry = ltKey ? ltStats.get(ltKey) : undefined;
    if (ltEntry) ltEntry.total++;

    if (r.status === 'Cancelled') {
      cancelledCount++;
      ch.cancelled++;
      mo.cancelled++;
      pm.cancellations++;
      if (ltEntry) ltEntry.cancelled++;
    } else {
      activeBookingsCount++;
      grossBookedRevenue += r.totalAmount;
      soldRoomNights += r.nights;
      ch.bookings++;
      ch.revenue += r.totalAmount;
      ch.nights += r.nights;
      mo.bookings++;
      mo.revenue += r.totalAmount;
      pm.bookings++;
      pm.revenue += r.totalAmount;
      pm.soldNights += r.nights;
      pm.channels.set(r.source, (pm.channels.get(r.source) || 0) + 1);

      const dowIdx = r.checkInDate.getUTCDay();
      dowStats[dowIdx].bookings++;
      dowStats[dowIdx].revenue += r.totalAmount;
      dowStats[dowIdx].nights += r.nights;

      if (ltEntry) {
        ltEntry.revenue += r.totalAmount;
        ltEntry.nights += r.nights;
      }

      if (leadDays !== null && leadDays >= 0 && leadDays <= 730) {
        leadTimeSumDays += leadDays;
        leadTimeSamples++;
      }

      // Overlap with [now, next30End]
      const overlapStart = Math.max(r.checkInDate.getTime(), now.getTime());
      const overlapEnd = Math.min(r.checkOutDate.getTime(), next30End.getTime());
      if (overlapEnd > overlapStart) {
        const nights30 = Math.round((overlapEnd - overlapStart) / 86400000);
        next30OccupiedNights += nights30;
        pm.next30OccupiedNights += nights30;
        forwardBookings30d++;
        forwardNights30d += nights30;
        forwardRevenue30d += r.nights > 0 ? (r.totalAmount / r.nights) * nights30 : r.totalAmount;
      }
    }

    channelMap.set(r.source, ch);
    monthMap.set(monthKey, mo);
    propMap.set(r.propertyId, pm);
  }

  for (const b of blockedDates) {
    const overlapStart = Math.max(b.startDate.getTime(), now.getTime());
    const overlapEnd = Math.min(b.endDate.getTime(), next30End.getTime());
    if (overlapEnd > overlapStart) {
      const nights30 = Math.max(1, Math.round((overlapEnd - overlapStart) / 86400000));
      next30OccupiedNights += nights30;
      const pm = propMap.get(b.propertyId);
      if (pm) pm.next30OccupiedNights += nights30;
    }
  }

  const totalReservations = reservations.length;
  const capacityNext30 = Math.max(1, properties.length * 30);
  const next30DaysOccupancyPct = Math.min(
    100,
    Number(((next30OccupiedNights / capacityNext30) * 100).toFixed(1))
  );
  const forwardOtbRevpar30d = Number((forwardRevenue30d / capacityNext30).toFixed(2));

  const sortedMonthly = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, stats]) => ({
      month,
      revenue: Number(stats.revenue.toFixed(2)),
      bookings: stats.bookings,
      cancelled: stats.cancelled,
      revpar: Number((stats.revenue / capacityNext30).toFixed(2)),
    }));

  // Compute MoM revenue growth across the latest 2 completed/substantial months (ignore partial current month if < 30% of prior month bookings)
  let revenueGrowthMomPct: number | null = null;
  let revenueGrowthLabel: string | null = null;
  if (sortedMonthly.length >= 3) {
    const last = sortedMonthly[sortedMonthly.length - 1];
    const prev = sortedMonthly[sortedMonthly.length - 2];
    const prev2 = sortedMonthly[sortedMonthly.length - 3];
    const curMonth = last.bookings < prev.bookings * 0.35 ? prev : last;
    const priorMonth = curMonth === prev ? prev2 : prev;
    if (priorMonth.revenue > 0) {
      revenueGrowthMomPct = Number((((curMonth.revenue - priorMonth.revenue) / priorMonth.revenue) * 100).toFixed(1));
      revenueGrowthLabel = `${curMonth.month} vs ${priorMonth.month}`;
    }
  } else if (sortedMonthly.length === 2 && sortedMonthly[0].revenue > 0) {
    revenueGrowthMomPct = Number(
      (((sortedMonthly[1].revenue - sortedMonthly[0].revenue) / sortedMonthly[0].revenue) * 100).toFixed(1)
    );
    revenueGrowthLabel = `${sortedMonthly[1].month} vs ${sortedMonthly[0].month}`;
  }

  return {
    totalProperties: properties.length,
    beds24MappedCount: properties.filter((p) => p.beds24Mapped).length,
    totalReservations,
    activeBookingsCount,
    cancelledCount,
    cancellationRatePct:
      totalReservations > 0 ? Number(((cancelledCount / totalReservations) * 100).toFixed(1)) : 0,
    grossBookedRevenue: Number(grossBookedRevenue.toFixed(2)),
    soldRoomNights,
    adr: soldRoomNights > 0 ? Number((grossBookedRevenue / soldRoomNights).toFixed(2)) : 0,
    avgLeadTimeDays: leadTimeSamples > 0 ? Number((leadTimeSumDays / leadTimeSamples).toFixed(1)) : 0,
    next30DaysOccupancyPct,
    forwardOtbRevpar30d,
    revenueGrowthMomPct,
    revenueGrowthLabel,
    byChannel: Array.from(channelMap.entries())
      .map(([channel, stats]) => ({
        channel,
        bookings: stats.bookings,
        cancelled: stats.cancelled,
        revenue: Number(stats.revenue.toFixed(2)),
        nights: stats.nights,
      }))
      .sort((a, b) => b.revenue - a.revenue),
    monthlyTrend: sortedMonthly,
    byProperty: properties.map((p) => {
      const s = propMap.get(p.id) || {
        bookings: 0,
        cancellations: 0,
        revenue: 0,
        soldNights: 0,
        next30OccupiedNights: 0,
        channels: new Map<string, number>(),
      };
      const primaryChannel =
        Array.from(s.channels.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Direct';
      return {
        id: p.id,
        name: p.name,
        code: p.code,
        city: p.city,
        type: p.type,
        bedrooms: p.bedrooms,
        baseRate: p.baseRate,
        primaryChannel,
        bookings: s.bookings,
        cancellations: s.cancellations,
        revenue: Number(s.revenue.toFixed(2)),
        soldNights: s.soldNights,
        next30OccupiedNights: Math.min(30, s.next30OccupiedNights),
        adr: s.soldNights > 0 ? Number((s.revenue / s.soldNights).toFixed(2)) : 0,
      };
    }),
    byTier: (() => {
      const tiers = new Map<string, { unitCount: number; revenue: number; soldNights: number }>();
      for (const p of properties) {
        const label =
          p.bedrooms >= 3
            ? '3+ Bed Townhouses & Houses'
            : p.bedrooms === 2
            ? '2-Bed City Apartments'
            : '1-Bed & Studios';
        const s = propMap.get(p.id);
        const curr = tiers.get(label) || { unitCount: 0, revenue: 0, soldNights: 0 };
        curr.unitCount += 1;
        curr.revenue += s?.revenue || 0;
        curr.soldNights += s?.soldNights || 0;
        tiers.set(label, curr);
      }
      return Array.from(tiers.entries()).map(([tier, v]) => ({
        tier,
        unitCount: v.unitCount,
        revenue: Number(v.revenue.toFixed(2)),
        adr: v.soldNights > 0 ? Number((v.revenue / v.soldNights).toFixed(0)) : 0,
      }));
    })(),
    byDayOfWeek: [1, 2, 3, 4, 5, 6, 0].map((idx) => {
      const d = dowStats[idx];
      return {
        day: d.day,
        bookings: d.bookings,
        revenue: Number(d.revenue.toFixed(0)),
        adr: d.nights > 0 ? Number((d.revenue / d.nights).toFixed(0)) : 0,
      };
    }),
    leadTimeBuckets: ltOrder.map((bucket) => {
      const v = ltStats.get(bucket)!;
      return {
        bucket,
        total: v.total,
        cancelled: v.cancelled,
        cancelRatePct: v.total > 0 ? Number(((v.cancelled / v.total) * 100).toFixed(1)) : 0,
        adr: v.nights > 0 ? Number((v.revenue / v.nights).toFixed(0)) : 0,
      };
    }),
    forwardOnTheBooks30d: {
      bookings: forwardBookings30d,
      nights: forwardNights30d,
      revenue: Number(forwardRevenue30d.toFixed(0)),
    },
  };
}

