/**
 * Pure geographic distance, travel-time estimation, and demand-feature relevance helpers.
 * Computes spatial relevance ONLY — never applies fixed percentage pricing uplifts.
 */

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface TravelTimeEstimate {
  haversineKm: number;
  estimatedDriveMinutes: number;
  estimatedWalkMinutes: number;
  estimatedTransitMinutes: number;
  routingSource: 'google_routes' | 'haversine_proxy';
}

// Conservative reference centroids used strictly as labelled 'Approximate' city proxies
// when verified property coordinates are missing.
export const CITY_CENTROIDS: Record<string, Coordinates> = {
  cardiff: { latitude: 51.4816, longitude: -3.1791 },
  london: { latitude: 51.4826, longitude: 0.0077 }, // Greenwich area for Greenwich properties
  'trevethick street': { latitude: 51.7478, longitude: -3.3792 },
};

export function resolveCityCentroid(city?: string | null): Coordinates | null {
  if (!city) return null;
  const key = city.trim().toLowerCase();
  if (CITY_CENTROIDS[key]) return CITY_CENTROIDS[key];
  if (key.includes('cardiff')) return CITY_CENTROIDS.cardiff;
  if (key.includes('london')) return CITY_CENTROIDS.london;
  return null;
}

export function haversineKm(a: Coordinates, b: Coordinates): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * sinLng * sinLng;
  const km = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Number(km.toFixed(3));
}

/**
 * Urban detour/speed proxy when Google Routes API key is absent.
 * Explicit `haversine_proxy` source provenance.
 */
export function estimateTravelTimesProxy(km: number): TravelTimeEstimate {
  const safeKm = Math.max(0, km);
  const roadKm = safeKm * 1.28;
  return {
    haversineKm: Number(safeKm.toFixed(2)),
    estimatedDriveMinutes: Math.max(3, Math.round((roadKm / 26) * 60 + 3)),
    estimatedWalkMinutes: Math.max(2, Math.round((roadKm / 4.8) * 60)),
    estimatedTransitMinutes: Math.max(5, Math.round((roadKm / 19) * 60 + 6)),
    routingSource: 'haversine_proxy',
  };
}

/**
 * Optional Google Routes API v2 lookup when GOOGLE_ROUTES_API_KEY is configured.
 * Falls back cleanly to `haversine_proxy` without throwing or failing callers.
 */
export async function computeRouteTravelTimes(
  origin: Coordinates,
  destination: Coordinates
): Promise<TravelTimeEstimate> {
  const km = haversineKm(origin, destination);
  const proxy = estimateTravelTimesProxy(km);
  const apiKey = process.env.GOOGLE_ROUTES_API_KEY;
  if (!apiKey) return proxy;

  try {
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.latitude, longitude: origin.longitude } } },
        destination: {
          location: { latLng: { latitude: destination.latitude, longitude: destination.longitude } },
        },
        travelMode: 'DRIVE',
      }),
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) return proxy;
    const json = (await res.json()) as {
      routes?: Array<{ duration?: string; distanceMeters?: number }>;
    };
    const route = json.routes?.[0];
    if (!route?.duration) return proxy;
    const driveSeconds = parseInt(route.duration.replace('s', ''), 10);
    if (!Number.isFinite(driveSeconds) || driveSeconds <= 0) return proxy;

    return {
      ...proxy,
      estimatedDriveMinutes: Math.max(1, Math.round(driveSeconds / 60)),
      routingSource: 'google_routes',
    };
  } catch {
    return proxy;
  }
}

/**
 * Computes a normalized [0, 1] spatial-demand feature score for ML inputs.
 * Never directly multiplies room rates; consumed solely as a model feature.
 */
export function computeRelevanceScore(params: {
  travelMinutes: number;
  capacity?: number | null;
  sourceConfidence: number;
}): number {
  const travelDecay = Math.exp(-Math.max(0, params.travelMinutes) / 28);
  const cap = params.capacity && params.capacity > 0 ? params.capacity : 2500;
  const scaleWeight = Math.min(1, Math.log10(Math.max(100, cap)) / 5);
  const conf = Math.min(1, Math.max(0.1, params.sourceConfidence));
  return Number((travelDecay * scaleWeight * conf).toFixed(4));
}

