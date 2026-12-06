import { db } from '@/lib/db';
import {
  computeRelevanceScore,
  computeRouteTravelTimes,
  estimateTravelTimesProxy,
  haversineKm,
  resolveCityCentroid,
} from './geo';

/**
 * Curated major UK civic/sporting/cultural POIs & transport hubs for Cardiff and London (Greenwich).
 * Marked strictly `isProxySignal: true` — POI proximity is NEVER presented as live footfall.
 */
export const CURATED_LOCAL_ATTRACTIONS = [
  {
    source: 'curated_poi',
    externalPlaceId: 'cardiff_principality_stadium',
    name: 'Principality Stadium',
    category: 'Stadium',
    city: 'Cardiff',
    latitude: 51.4782,
    longitude: -3.1826,
    capacity: 74500,
    seasonalRelevance: 'Rugby & Stadium Concerts',
    isProxySignal: true,
    sourceConfidence: 0.95,
  },
  {
    source: 'curated_poi',
    externalPlaceId: 'cardiff_city_stadium',
    name: 'Cardiff City Stadium',
    category: 'Stadium',
    city: 'Cardiff',
    latitude: 51.4728,
    longitude: -3.2031,
    capacity: 33280,
    seasonalRelevance: 'Football Season & Matches',
    isProxySignal: true,
    sourceConfidence: 0.95,
  },
  {
    source: 'curated_poi',
    externalPlaceId: 'cardiff_utilita_arena',
    name: 'Utilita Arena Cardiff',
    category: 'Arena',
    city: 'Cardiff',
    latitude: 51.4787,
    longitude: -3.1714,
    capacity: 7500,
    seasonalRelevance: 'Concerts & Exhibitions',
    isProxySignal: true,
    sourceConfidence: 0.9,
  },
  {
    source: 'curated_poi',
    externalPlaceId: 'cardiff_castle',
    name: 'Cardiff Castle & Bute Park',
    category: 'Landmark',
    city: 'Cardiff',
    latitude: 51.4822,
    longitude: -3.1812,
    capacity: 15000,
    seasonalRelevance: 'Summer & Heritage Peak',
    isProxySignal: true,
    sourceConfidence: 0.9,
  },
  {
    source: 'curated_poi',
    externalPlaceId: 'cardiff_university_hub',
    name: 'Cardiff University Campus',
    category: 'University',
    city: 'Cardiff',
    latitude: 51.4876,
    longitude: -3.179,
    capacity: 33000,
    seasonalRelevance: 'Term Starts & Graduation',
    isProxySignal: true,
    sourceConfidence: 0.9,
  },
  {
    source: 'curated_poi',
    externalPlaceId: 'cardiff_bay_millennium',
    name: 'Wales Millennium Centre & Cardiff Bay',
    category: 'ConferenceCentre',
    city: 'Cardiff',
    latitude: 51.4648,
    longitude: -3.1639,
    capacity: 4000,
    seasonalRelevance: 'Theatre, Conferences & Waterfront',
    isProxySignal: true,
    sourceConfidence: 0.9,
  },
  {
    source: 'curated_poi',
    externalPlaceId: 'london_o2_arena',
    name: 'The O2 Arena Greenwich',
    category: 'Arena',
    city: 'London',
    latitude: 51.503,
    longitude: 0.0032,
    capacity: 20000,
    seasonalRelevance: 'Year-Round Arena Events',
    isProxySignal: true,
    sourceConfidence: 0.95,
  },
  {
    source: 'curated_poi',
    externalPlaceId: 'london_excel_centre',
    name: 'ExCeL London Conference Centre',
    category: 'ConferenceCentre',
    city: 'London',
    latitude: 51.5085,
    longitude: 0.0298,
    capacity: 68000,
    seasonalRelevance: 'Trade Shows & Expos',
    isProxySignal: true,
    sourceConfidence: 0.95,
  },
];

export interface ExternalProviderStatus {
  provider: string;
  category: string;
  configured: boolean;
  envVar: string;
  status: 'Active' | 'ProxyFallback' | 'MissingCredential';
  note: string;
}

export function getExternalSignalReadiness(): ExternalProviderStatus[] {
  return [
    {
      provider: 'GOV.UK Bank Holidays (England & Wales)',
      category: 'Public Holidays',
      configured: true,
      envVar: 'N/A (canonical dataset)',
      status: 'Active',
      note: '2025-2027 England & Wales dates ingested locally.',
    },
    {
      provider: 'Ticketmaster Discovery API v2',
      category: 'Event Discovery',
      configured: Boolean(process.env.TICKETMASTER_API_KEY),
      envVar: 'TICKETMASTER_API_KEY',
      status: process.env.TICKETMASTER_API_KEY ? 'Active' : 'MissingCredential',
      note: process.env.TICKETMASTER_API_KEY
        ? 'API key present; ready for live Cardiff/London discovery.'
        : 'Add TICKETMASTER_API_KEY to fetch live concerts, rugby & arena events.',
    },
    {
      provider: 'Google Places / Routes API v2',
      category: 'Geo & Travel Time',
      configured: Boolean(process.env.GOOGLE_ROUTES_API_KEY),
      envVar: 'GOOGLE_ROUTES_API_KEY',
      status: process.env.GOOGLE_ROUTES_API_KEY ? 'Active' : 'ProxyFallback',
      note: process.env.GOOGLE_ROUTES_API_KEY
        ? 'Live drive-time routing active.'
        : 'Using labelled haversine_proxy travel-time fallback until API key & verified property coords are supplied.',
    },
    {
      provider: 'Open-Meteo Weather Forecast (Keyless)',
      category: 'Calendar & Environment',
      configured: true,
      envVar: 'NONE (Public Open-Meteo API)',
      status: 'Active',
      note: 'Free keyless 16-day daily forecast (max temp, precipitation, WMO code) active for Cardiff & London.',
    },
    {
      provider: 'Competitor Rates & Availability Feed',
      category: 'Market Intelligence',
      configured: Boolean(process.env.MARKET_DATA_API_KEY),
      envVar: 'MARKET_DATA_API_KEY',
      status: process.env.MARKET_DATA_API_KEY ? 'Active' : 'MissingCredential',
      note: 'Using internal 23-property peer benchmark only until licensed comp-set API is connected.',
    },
  ];
}

export interface OpenMeteoDay {
  tempMaxC: number;
  precipMm: number;
  weatherCode: number;
}

/**
 * Fetches free keyless 16-day daily weather forecast from Open-Meteo for Cardiff or London.
 * Returns an empty Map gracefully if network is unavailable (e.g. offline tests).
 */
export async function fetchOpenMeteoDailyForecast(city: string): Promise<Map<string, OpenMeteoDay>> {
  const out = new Map<string, OpenMeteoDay>();
  const centroid = resolveCityCentroid(city) || { latitude: 51.4816, longitude: -3.1791 };
  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(centroid.latitude));
    url.searchParams.set('longitude', String(centroid.longitude));
    url.searchParams.set('daily', 'temperature_2m_max,precipitation_sum,weather_code');
    url.searchParams.set('forecast_days', '16');
    url.searchParams.set('timezone', 'Europe/London');

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return out;
    const json = (await res.json()) as {
      daily?: {
        time?: string[];
        temperature_2m_max?: number[];
        precipitation_sum?: number[];
        weather_code?: number[];
      };
    };
    const times = json.daily?.time || [];
    const temps = json.daily?.temperature_2m_max || [];
    const precips = json.daily?.precipitation_sum || [];
    const codes = json.daily?.weather_code || [];
    for (let i = 0; i < times.length; i++) {
      out.set(times[i], {
        tempMaxC: Number(temps[i] ?? 12),
        precipMm: Number(precips[i] ?? 0),
        weatherCode: Number(codes[i] ?? 0),
      });
    }
  } catch {
    // Graceful empty fallback offline
  }
  return out;
}

export async function syncLocalAttractionsAndBankHolidayEvents(organisationId = 'org_iconic_spaces') {
  for (const poi of CURATED_LOCAL_ATTRACTIONS) {
    await db.localAttraction.upsert({
      where: {
        source_externalPlaceId: {
          source: poi.source,
          externalPlaceId: poi.externalPlaceId,
        },
      },
      create: poi,
      update: { ...poi, lastUpdatedAt: new Date() },
    });
  }

  // Refresh official England & Wales bank holidays from GOV.UK (free, keyless)
  try {
    const govRes = await fetch('https://www.gov.uk/bank-holidays.json', {
      signal: AbortSignal.timeout(6000),
    });
    if (govRes.ok) {
      const govJson = (await govRes.json()) as {
        'england-and-wales'?: { events?: Array<{ title: string; date: string }> };
      };
      const ewEvents = govJson['england-and-wales']?.events || [];
      for (const ev of ewEvents) {
        if (!ev.date || !ev.title) continue;
        await db.ukBankHoliday.upsert({
          where: { date: ev.date },
          create: { date: ev.date, title: ev.title },
          update: { title: ev.title },
        });
      }
    }
  } catch {
    // Preserve cached UkBankHoliday table on transient network error
  }

  const holidays = await db.ukBankHoliday.findMany();
  for (const h of holidays) {
    const startAt = new Date(`${h.date}T00:00:00.000Z`);
    const endAt = new Date(`${h.date}T23:59:59.000Z`);
    for (const city of ['Cardiff', 'London']) {
      const centroid = resolveCityCentroid(city);
      await db.localEvent.upsert({
        where: {
          source_externalEventId: {
            source: 'uk_bank_holiday',
            externalEventId: `${h.date}_${city.toLowerCase()}`,
          },
        },
        create: {
          source: 'uk_bank_holiday',
          externalEventId: `${h.date}_${city.toLowerCase()}`,
          name: h.title,
          category: 'PublicHoliday',
          venueName: `${city} Metro`,
          city,
          latitude: centroid?.latitude ?? null,
          longitude: centroid?.longitude ?? null,
          startAt,
          endAt,
          affectedNightsJson: JSON.stringify([h.date]),
          ticketSignal: 'Unknown',
          sourceConfidence: 1.0,
          isProxySignal: false,
        },
        update: {
          name: h.title,
          lastUpdatedAt: new Date(),
        },
      });
    }
  }

  let ticketmasterSynced = 0;
  const tmKey = process.env.TICKETMASTER_API_KEY;
  if (tmKey) {
    ticketmasterSynced = await syncTicketmasterDiscovery(tmKey);
  }

  const relevanceLinks = await recomputePropertyLocationRelevance(organisationId);
  return {
    attractionsCount: CURATED_LOCAL_ATTRACTIONS.length,
    holidayEventsCount: holidays.length * 2,
    ticketmasterSynced,
    relevanceLinks,
  };
}

async function syncTicketmasterDiscovery(apiKey: string): Promise<number> {
  let inserted = 0;
  for (const city of ['Cardiff', 'London']) {
    try {
      const url = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
      url.searchParams.set('apikey', apiKey);
      url.searchParams.set('city', city);
      url.searchParams.set('countryCode', 'GB');
      url.searchParams.set('size', '40');
      url.searchParams.set('sort', 'date,asc');

      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        _embedded?: {
          events?: Array<{
            id: string;
            name: string;
            classifications?: Array<{ segment?: { name?: string } }>;
            dates?: { start?: { localDate?: string; dateTime?: string } };
            _embedded?: {
              venues?: Array<{
                name?: string;
                location?: { latitude?: string; longitude?: string };
              }>;
            };
          }>;
        };
      };
      const events = json._embedded?.events || [];
      for (const ev of events) {
        const localDate = ev.dates?.start?.localDate;
        if (!localDate) continue;
        const venue = ev._embedded?.venues?.[0];
        const lat = venue?.location?.latitude ? parseFloat(venue.location.latitude) : null;
        const lng = venue?.location?.longitude ? parseFloat(venue.location.longitude) : null;
        const startAt = new Date(ev.dates?.start?.dateTime || `${localDate}T18:00:00.000Z`);
        const endAt = new Date(startAt.getTime() + 4 * 3600000);

        await db.localEvent.upsert({
          where: {
            source_externalEventId: { source: 'ticketmaster', externalEventId: ev.id },
          },
          create: {
            source: 'ticketmaster',
            externalEventId: ev.id,
            name: ev.name,
            category: ev.classifications?.[0]?.segment?.name || 'LiveEvent',
            venueName: venue?.name || null,
            city,
            latitude: Number.isFinite(lat as number) ? lat : null,
            longitude: Number.isFinite(lng as number) ? lng : null,
            startAt,
            endAt,
            affectedNightsJson: JSON.stringify([localDate]),
            ticketSignal: 'Available',
            sourceConfidence: 0.9,
            isProxySignal: false,
          },
          update: {
            name: ev.name,
            venueName: venue?.name || null,
            latitude: Number.isFinite(lat as number) ? lat : null,
            longitude: Number.isFinite(lng as number) ? lng : null,
            lastUpdatedAt: new Date(),
          },
        });
        inserted++;
      }
    } catch {
      // Preserve existing data on transient discovery error
    }
  }
  return inserted;
}

/**
 * Ownership Model:
 * - `LocalAttraction` and `LocalEvent` are global shared geographic reference tables (public venues, bank holidays).
 * - `PropertyLocationRelevance` is tenant-owned via `Property.organisationId`.
 * Recomputes relevance ONLY for the specified `organisationId` inside a transaction after in-memory computation
 * so a failure never leaves empty data and never touches another tenant's records.
 */
export async function recomputePropertyLocationRelevance(organisationId: string): Promise<number> {
  if (!organisationId || !organisationId.trim()) {
    throw new Error('recomputePropertyLocationRelevance requires a non-empty organisationId.');
  }

  const [properties, attractions, events] = await Promise.all([
    db.property.findMany({ where: { organisationId } }),
    db.localAttraction.findMany(),
    db.localEvent.findMany(),
  ]);

  if (properties.length === 0) {
    return 0;
  }

  const propIds = properties.map((p) => p.id);
  const rows: Array<{
    propertyId: string;
    targetType: string;
    eventId: string | null;
    attractionId: string | null;
    haversineKm: number;
    estimatedDriveMinutes: number;
    estimatedWalkMinutes: number;
    estimatedTransitMinutes: number;
    routingSource: string;
    relevanceScore: number;
  }> = [];

  for (const prop of properties) {
    const propCoords =
      prop.latitude != null && prop.longitude != null
        ? { latitude: prop.latitude, longitude: prop.longitude }
        : resolveCityCentroid(prop.city);
    if (!propCoords) continue;

    for (const poi of attractions) {
      const km = haversineKm(propCoords, { latitude: poi.latitude, longitude: poi.longitude });
      if (km > 25) continue;
      const tt =
        prop.coordinateStatus === 'Verified'
          ? await computeRouteTravelTimes(propCoords, { latitude: poi.latitude, longitude: poi.longitude })
          : estimateTravelTimesProxy(km);
      rows.push({
        propertyId: prop.id,
        targetType: 'attraction',
        eventId: null,
        attractionId: poi.id,
        haversineKm: tt.haversineKm,
        estimatedDriveMinutes: tt.estimatedDriveMinutes,
        estimatedWalkMinutes: tt.estimatedWalkMinutes,
        estimatedTransitMinutes: tt.estimatedTransitMinutes,
        routingSource: prop.coordinateStatus === 'Verified' ? tt.routingSource : 'haversine_proxy',
        relevanceScore: computeRelevanceScore({
          travelMinutes: tt.estimatedDriveMinutes,
          capacity: poi.capacity,
          sourceConfidence: prop.coordinateStatus === 'Verified' ? poi.sourceConfidence : Math.min(0.6, poi.sourceConfidence),
        }),
      });
    }

    for (const ev of events) {
      if (ev.latitude == null || ev.longitude == null) continue;
      const km = haversineKm(propCoords, { latitude: ev.latitude, longitude: ev.longitude });
      if (km > 25) continue;
      const tt =
        prop.coordinateStatus === 'Verified'
          ? await computeRouteTravelTimes(propCoords, { latitude: ev.latitude, longitude: ev.longitude })
          : estimateTravelTimesProxy(km);
      rows.push({
        propertyId: prop.id,
        targetType: 'event',
        eventId: ev.id,
        attractionId: null,
        haversineKm: tt.haversineKm,
        estimatedDriveMinutes: tt.estimatedDriveMinutes,
        estimatedWalkMinutes: tt.estimatedWalkMinutes,
        estimatedTransitMinutes: tt.estimatedTransitMinutes,
        routingSource: prop.coordinateStatus === 'Verified' ? tt.routingSource : 'haversine_proxy',
        relevanceScore: computeRelevanceScore({
          travelMinutes: tt.estimatedDriveMinutes,
          capacity: ev.venueCapacity ?? ev.expectedAttendance,
          sourceConfidence: ev.sourceConfidence,
        }),
      });
    }
  }

  await db.$transaction(async (tx) => {
    await tx.propertyLocationRelevance.deleteMany({
      where: { propertyId: { in: propIds } },
    });
    for (let i = 0; i < rows.length; i += 200) {
      await tx.propertyLocationRelevance.createMany({ data: rows.slice(i, i + 200) });
    }
  });

  return rows.length;
}

