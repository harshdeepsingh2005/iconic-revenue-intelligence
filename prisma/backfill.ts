try {
  process.loadEnvFile?.();
} catch {}
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { UK_ENGLAND_WALES_BANK_HOLIDAYS } from '../src/lib/uk-holidays';

const prisma = new PrismaClient();

function parseSmoobuDateTime(val?: string | null): Date | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const withT = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const iso =
    withT.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(withT)
      ? withT
      : withT.length === 16
      ? `${withT}:00.000Z`
      : withT.length === 10
      ? `${withT}T12:00:00.000Z`
      : `${withT}.000Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function normalizeChannel(name?: string | null): string {
  const s = (name || '').toLowerCase();
  if (s.includes('booking')) return 'Booking.com';
  if (s.includes('airbnb')) return 'Airbnb';
  if (s.includes('vrbo')) return 'Vrbo';
  if (s.includes('direct') || s.includes('website')) return 'Direct';
  return name?.trim() || 'Direct';
}

function deriveStatus(type?: string | null, arrival?: string, departure?: string, now = new Date()): string {
  if (type === 'cancellation') return 'Cancelled';
  const arr = arrival ? new Date(`${arrival}T15:00:00.000Z`) : null;
  const dep = departure ? new Date(`${departure}T11:00:00.000Z`) : null;
  if (dep && dep < now) return 'CheckedOut';
  if (arr && dep && arr <= now && dep >= now) return 'CheckedIn';
  return 'Confirmed';
}

interface SmoobuApartment {
  id: number;
  name: string;
  location?: {
    street?: string;
    zip?: string;
    city?: string;
    latitude?: number | null;
    longitude?: number | null;
  };
  timeZone?: string | null;
  rooms?: {
    maxOccupancy?: number | null;
    bedrooms?: number | null;
    bathrooms?: number | null;
  };
  currency?: string;
  price?: {
    minimal?: string | null;
    maximal?: string | null;
  };
  type?: { name?: string };
}

interface SmoobuReservation {
  id: number;
  'reference-id'?: string | null;
  type?: string | null;
  arrival: string;
  departure: string;
  'created-at'?: string | null;
  modifiedAt?: string | null;
  apartment?: { id: number; name?: string };
  channel?: { id?: number; name?: string };
  adults?: number | null;
  children?: number | null;
  price?: number | null;
  'price-paid'?: string | null;
  prepayment?: number | null;
  'is-blocked-booking'?: boolean;
}

async function main() {
  // Scope stays strictly inside dynamic_engine/smoobu_export_2_years
  const smoobuDir = path.resolve(process.cwd(), 'smoobu_export_2_years');
  if (!fs.existsSync(smoobuDir)) {
    throw new Error(`smoobu_export_2_years not found at ${smoobuDir}`);
  }

  console.log('1. Seeding UK Bank Holidays (England & Wales 2025-2027)...');
  for (const h of UK_ENGLAND_WALES_BANK_HOLIDAYS) {
    await prisma.ukBankHoliday.upsert({
      where: { date: h.date },
      create: h,
      update: h,
    });
  }

  console.log('2. Ingesting Smoobu 23 properties with verified coordinates & timezone...');
  const aptsPath = path.join(smoobuDir, 'raw_json', 'apartments.json');
  const apartments = JSON.parse(fs.readFileSync(aptsPath, 'utf-8')) as SmoobuApartment[];
  const propIdSet = new Set<string>();

  for (const apt of apartments) {
    const propertyId = `prop_smoobu_${apt.id}`;
    propIdSet.add(propertyId);
    const lat = typeof apt.location?.latitude === 'number' ? apt.location.latitude : null;
    const lng = typeof apt.location?.longitude === 'number' ? apt.location.longitude : null;
    const hasCoords = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
    const rawCity = (apt.location?.city || '').trim();
    const zip = (apt.location?.zip || '').trim().toUpperCase();
    const normalizedCity =
      rawCity && rawCity.toLowerCase() !== 'trevethick street'
        ? rawCity
        : zip.startsWith('CF')
        ? 'Cardiff'
        : rawCity || 'Cardiff';

    const existing = await prisma.property.findUnique({ where: { id: propertyId } });
    const minimalParsed = apt.price?.minimal ? parseFloat(apt.price.minimal) : 0;
    const baseRate = existing?.baseRate && existing.baseRate > 0 ? existing.baseRate : minimalParsed > 0 ? minimalParsed : 140;
    const code =
      existing?.code ||
      apt.name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

    await prisma.property.upsert({
      where: { id: propertyId },
      create: {
        id: propertyId,
        code,
        name: apt.name,
        type: apt.type?.name || 'Apartment',
        city: normalizedCity,
        bedrooms: apt.rooms?.bedrooms ?? 1,
        bathrooms: apt.rooms?.bathrooms ?? 1,
        maxGuests: apt.rooms?.maxOccupancy ?? 2,
        baseRate,
        currency: apt.currency || 'GBP',
        status: 'Active',
        isPublished: true,
        latitude: lat,
        longitude: lng,
        timezone: apt.timeZone || 'Europe/London',
        coordinateStatus: hasCoords ? 'Verified' : 'Missing',
        syncedAt: new Date(),
      },
      update: {
        name: apt.name,
        city: normalizedCity,
        bedrooms: apt.rooms?.bedrooms ?? existing?.bedrooms ?? 1,
        bathrooms: apt.rooms?.bathrooms ?? existing?.bathrooms ?? 1,
        maxGuests: apt.rooms?.maxOccupancy ?? existing?.maxGuests ?? 2,
        latitude: lat,
        longitude: lng,
        timezone: apt.timeZone || 'Europe/London',
        coordinateStatus: hasCoords ? 'Verified' : 'Missing',
        syncedAt: new Date(),
      },
    });

    await prisma.pricingPolicyConfig.upsert({
      where: { propertyId },
      create: {
        propertyId,
        minFloorRate: minimalParsed >= 45 ? minimalParsed : Math.max(45, Math.round(baseRate * 0.6)),
        maxCeilingRate: Math.max(500, Math.round(baseRate * 2.5)),
        maxDailyChangePct: 25,
        weekendMultiplier: 1.2,
        roundingStep: 1,
        defaultMinStay: 2,
        autoPublishEnabled: false,
        isCalibrated: false,
      },
      update: {},
    });
  }
  console.log(`   -> Verified coordinates & metadata for ${apartments.length} properties.`);

  console.log('3. Ingesting all Smoobu reservations, cancellations, modifications & blocks...');
  const resPath = path.join(smoobuDir, 'raw_json', 'reservations.json');
  const rawReservations = JSON.parse(fs.readFileSync(resPath, 'utf-8')) as SmoobuReservation[];

  // Build existing reservation lookup by id and reservationNum so we enrich existing rows without duplicates
  const existingRows = await prisma.reservation.findMany({
    select: { id: true, reservationNum: true },
  });
  const usedResNums = new Map(existingRows.map((r) => [r.reservationNum, r.id]));
  const existingIdSet = new Set(existingRows.map((r) => r.id));

  const now = new Date();
  let enrichedRes = 0;
  let insertedRes = 0;
  let blockCount = 0;

  const resOps: Array<{
    id: string;
    reservationNum: string;
    propertyId: string;
    source: string;
    status: string;
    checkInDate: Date;
    checkOutDate: Date;
    nights: number;
    numberOfGuests: number;
    totalAmount: number;
    amountPaid: number;
    bookedAt: Date | null;
    modifiedAt: Date | null;
    cancelledAt: Date | null;
    isUpdate: boolean;
  }> = [];

  const blockOps: Array<{
    id: string;
    propertyId: string;
    startDate: Date;
    endDate: Date;
    reason: string;
  }> = [];

  for (const r of rawReservations) {
    if (!r.apartment?.id) continue;
    const propertyId = `prop_smoobu_${r.apartment.id}`;
    if (!propIdSet.has(propertyId)) continue;

    const checkInDate = new Date(`${r.arrival}T15:00:00.000Z`);
    const checkOutDate = new Date(`${r.departure}T11:00:00.000Z`);
    if (Number.isNaN(checkInDate.getTime()) || Number.isNaN(checkOutDate.getTime())) continue;

    if (r['is-blocked-booking']) {
      blockOps.push({
        id: `blk_smoobu_${r.id}`,
        propertyId,
        startDate: checkInDate,
        endDate: checkOutDate,
        reason: r.channel?.name || 'Smoobu blocked booking',
      });
      blockCount++;
      continue;
    }

    const nights = Math.max(1, Math.round((checkOutDate.getTime() - checkInDate.getTime()) / 86400000));
    const bookedAt = parseSmoobuDateTime(r['created-at']);
    const modifiedAt = parseSmoobuDateTime(r.modifiedAt);
    const status = deriveStatus(r.type, r.arrival, r.departure, now);
    const cancelledAt = status === 'Cancelled' ? modifiedAt ?? bookedAt : null;
    const canonicalId = `res_smoobu_${r.id}`;
    const rawRef = r['reference-id']?.trim() || `SMOOBU-${r.id}`;
    const totalAmount = typeof r.price === 'number' && Number.isFinite(r.price) ? r.price : 0;
    const amountPaid = r['price-paid'] === 'Yes' ? totalAmount : r.prepayment ?? 0;

    if (existingIdSet.has(canonicalId)) {
      resOps.push({
        id: canonicalId,
        reservationNum: rawRef,
        propertyId,
        source: normalizeChannel(r.channel?.name),
        status,
        checkInDate,
        checkOutDate,
        nights,
        numberOfGuests: Math.max(1, (r.adults ?? 1) + (r.children ?? 0)),
        totalAmount,
        amountPaid,
        bookedAt,
        modifiedAt,
        cancelledAt,
        isUpdate: true,
      });
      enrichedRes++;
    } else {
      // Check if an existing row holds rawRef (or legacy SMB-<id>) on a different id
      const holderByRef = usedResNums.get(rawRef);
      const holderBySmb = usedResNums.get(`SMB-${r.id}`);
      const targetId = holderByRef || holderBySmb || canonicalId;
      const safeNum =
        holderByRef || holderBySmb
          ? usedResNums.get(rawRef) === targetId
            ? rawRef
            : `SMB-${r.id}`
          : usedResNums.has(rawRef)
          ? `${rawRef}-${r.id}`
          : rawRef;

      if (!usedResNums.has(safeNum)) {
        usedResNums.set(safeNum, targetId);
      }

      resOps.push({
        id: targetId,
        reservationNum: safeNum,
        propertyId,
        source: normalizeChannel(r.channel?.name),
        status,
        checkInDate,
        checkOutDate,
        nights,
        numberOfGuests: Math.max(1, (r.adults ?? 1) + (r.children ?? 0)),
        totalAmount,
        amountPaid,
        bookedAt,
        modifiedAt,
        cancelledAt,
        isUpdate: Boolean(holderByRef || holderBySmb),
      });
      if (holderByRef || holderBySmb) enrichedRes++;
      else insertedRes++;
    }
  }

  for (let i = 0; i < resOps.length; i += 250) {
    const chunk = resOps.slice(i, i + 250);
    await prisma.$transaction(
      chunk.map((row) =>
        prisma.reservation.upsert({
          where: { id: row.id },
          create: {
            id: row.id,
            reservationNum: row.reservationNum,
            propertyId: row.propertyId,
            source: row.source,
            status: row.status,
            checkInDate: row.checkInDate,
            checkOutDate: row.checkOutDate,
            nights: row.nights,
            numberOfGuests: row.numberOfGuests,
            totalAmount: row.totalAmount,
            amountPaid: row.amountPaid,
            bookedAt: row.bookedAt,
            modifiedAt: row.modifiedAt,
            cancelledAt: row.cancelledAt,
          },
          update: {
            source: row.source,
            status: row.status,
            checkInDate: row.checkInDate,
            checkOutDate: row.checkOutDate,
            nights: row.nights,
            numberOfGuests: row.numberOfGuests,
            totalAmount: row.totalAmount,
            amountPaid: row.amountPaid,
            bookedAt: row.bookedAt,
            modifiedAt: row.modifiedAt,
            cancelledAt: row.cancelledAt,
          },
        })
      )
    );
  }

  for (let i = 0; i < blockOps.length; i += 200) {
    const chunk = blockOps.slice(i, i + 200);
    await prisma.$transaction(
      chunk.map((b) =>
        prisma.blockedDate.upsert({
          where: { id: b.id },
          create: b,
          update: { startDate: b.startDate, endDate: b.endDate, reason: b.reason },
        })
      )
    );
  }
  console.log(`   -> Enriched ${enrichedRes} + inserted ${insertedRes} reservations; ${blockCount} blocked intervals.`);

  console.log('4. Importing Smoobu daily rate calendar matrix...');
  const ratesCalPath = path.join(smoobuDir, 'raw_json', 'rates_calendar.json');
  const rawCal = JSON.parse(fs.readFileSync(ratesCalPath, 'utf-8')) as Record<
    string,
    Record<string, { price?: number; min_length_of_stay?: number; available?: number }>
  >;

  const snapRows: Array<{
    propertyId: string;
    stayDate: string;
    rate: number;
    minStay: number;
    available: boolean;
    source: string;
  }> = [];

  for (const [smoobuPropId, dates] of Object.entries(rawCal)) {
    const propertyId = `prop_smoobu_${smoobuPropId}`;
    if (!propIdSet.has(propertyId)) continue;
    for (const [stayDate, info] of Object.entries(dates)) {
      if (typeof info.price !== 'number' || info.price <= 0) continue;
      snapRows.push({
        propertyId,
        stayDate,
        rate: info.price,
        minStay: info.min_length_of_stay || 1,
        available: info.available !== 0,
        source: 'smoobu_calendar',
      });
    }
  }

  for (let i = 0; i < snapRows.length; i += 400) {
    const chunk = snapRows.slice(i, i + 400);
    await prisma.$transaction(
      chunk.map((row) =>
        prisma.dailyRateSnapshot.upsert({
          where: {
            propertyId_stayDate_source: {
              propertyId: row.propertyId,
              stayDate: row.stayDate,
              source: row.source,
            },
          },
          create: row,
          update: { rate: row.rate, minStay: row.minStay, available: row.available },
        })
      )
    );
  }

  await prisma.systemConfig.upsert({
    where: { key: 'lastBackfillAt' },
    create: { key: 'lastBackfillAt', value: new Date().toISOString() },
    update: { value: new Date().toISOString() },
  });

  await prisma.auditEvent.create({
    data: {
      actor: 'system:backfill',
      action: 'SMOOBU_2YR_LOCAL_BACKFILL_COMPLETED',
      scopeType: 'Portfolio',
      scopeId: 'org_iconic_spaces',
      details: JSON.stringify({
        properties: apartments.length,
        enrichedReservations: enrichedRes,
        insertedReservations: insertedRes,
        blockedIntervals: blockCount,
        rateSnapshots: snapRows.length,
      }),
    },
  });

  console.log(`Backfill complete: ${snapRows.length} rate snapshots stored.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
