'use client';

import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';

interface GeoPoint {
  id: string;
  name: string;
  kind: 'property' | 'attraction';
  city: string;
  category?: string;
  latitude: number;
  longitude: number;
  detail: string;
}

export function GeoDemandMap({
  properties,
  attractions,
}: {
  properties: Array<{
    id: string;
    name: string;
    city: string | null;
    bedrooms: number;
    baseRate: number;
    latitude?: number | null;
    longitude?: number | null;
    coordinateStatus?: string;
  }>;
  attractions: Array<{
    id: string;
    name: string;
    city: string;
    category: string;
    capacity: number | null;
    latitude?: number | null;
    longitude?: number | null;
  }>;
}) {
  const [metro, setMetro] = useState<'Cardiff' | 'London'>('Cardiff');
  const [selected, setSelected] = useState<GeoPoint | null>(null);

  const points = useMemo(() => {
    const out: GeoPoint[] = [];
    for (const p of properties) {
      if (p.latitude == null || p.longitude == null) continue;
      const isLondon = (p.city || '').toLowerCase().includes('london');
      if ((metro === 'London') !== isLondon) continue;
      out.push({
        id: p.id,
        name: p.name,
        kind: 'property',
        city: p.city || 'Cardiff',
        latitude: p.latitude,
        longitude: p.longitude,
        detail: `${p.bedrooms} Bed · Base £${p.baseRate} · GPS ${p.coordinateStatus || 'Verified'}`,
      });
    }
    for (const a of attractions) {
      if (a.latitude == null || a.longitude == null) continue;
      const isLondon = a.city.toLowerCase().includes('london');
      if ((metro === 'London') !== isLondon) continue;
      out.push({
        id: a.id,
        name: a.name,
        kind: 'attraction',
        city: a.city,
        category: a.category,
        latitude: a.latitude,
        longitude: a.longitude,
        detail: `${a.category}${a.capacity ? ` · Cap ${a.capacity.toLocaleString()}` : ''} (Proxy POI)`,
      });
    }
    return out;
  }, [properties, attractions, metro]);

  const bounds = useMemo(() => {
    if (points.length === 0) return { minLat: 51.45, maxLat: 51.51, minLng: -3.22, maxLng: -3.13 };
    const lats = points.map((p) => p.latitude);
    const lngs = points.map((p) => p.longitude);
    const padLat = Math.max(0.008, (Math.max(...lats) - Math.min(...lats)) * 0.18);
    const padLng = Math.max(0.012, (Math.max(...lngs) - Math.min(...lngs)) * 0.18);
    return {
      minLat: Math.min(...lats) - padLat,
      maxLat: Math.max(...lats) + padLat,
      minLng: Math.min(...lngs) - padLng,
      maxLng: Math.max(...lngs) + padLng,
    };
  }, [points]);

  const project = (lat: number, lng: number) => {
    const x = 40 + ((lng - bounds.minLng) / Math.max(1e-5, bounds.maxLng - bounds.minLng)) * 620;
    const y = 240 - ((lat - bounds.minLat) / Math.max(1e-5, bounds.maxLat - bounds.minLat)) * 200;
    return { x, y };
  };

  return (
    <div
      className="rounded-xl border p-5 space-y-3"
      style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
          <div>
            <h3 className="text-sm font-bold" style={{ color: 'var(--primary)' }}>
              Interactive Property &amp; Demand Catalyst Map ({metro} Cluster)
            </h3>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Plots verified GPS properties (blue) and local stadiums/venues/POIs (teal). Click any marker to inspect.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {(['Cardiff', 'London'] as const).map((m) => (
            <button
              key={m}
              onClick={() => {
                setMetro(m);
                setSelected(null);
              }}
              className="px-3 py-1 rounded-lg text-xs font-semibold border"
              style={{
                backgroundColor: metro === m ? 'var(--secondary-container)' : 'var(--surface-container-low)',
                borderColor: metro === m ? 'var(--secondary-container)' : 'var(--card-border)',
                color: metro === m ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div
          className="lg:col-span-8 rounded-lg border overflow-hidden"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          <svg viewBox="0 0 700 270" className="w-full h-64">
            {/* Subtle coordinate grid */}
            {[60, 120, 180, 240].map((y) => (
              <line key={y} x1="20" y1={y} x2="680" y2={y} stroke="var(--card-border)" strokeDasharray="3 4" />
            ))}
            {[140, 280, 420, 560].map((x) => (
              <line key={x} x1={x} y1="20" x2={x} y2="250" stroke="var(--card-border)" strokeDasharray="3 4" />
            ))}
            {points.map((pt) => {
              const { x, y } = project(pt.latitude, pt.longitude);
              const isSelected = selected?.id === pt.id;
              return (
                <g
                  key={pt.id}
                  onClick={() => setSelected(pt)}
                  className="cursor-pointer"
                >
                  {pt.kind === 'attraction' ? (
                    <polygon
                      points={`${x},${y - 8} ${x + 8},${y + 6} ${x - 8},${y + 6}`}
                      fill="var(--tertiary-fixed-dim)"
                      stroke={isSelected ? 'var(--primary)' : 'var(--surface)'}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    >
                      <title>{pt.name}</title>
                    </polygon>
                  ) : (
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 8 : 6}
                      fill="var(--secondary-container)"
                      stroke={isSelected ? 'var(--tertiary-fixed-dim)' : 'var(--surface)'}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    >
                      <title>{pt.name}</title>
                    </circle>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div
          className="lg:col-span-4 rounded-lg border p-4 space-y-2.5 text-xs h-full flex flex-col justify-between"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          {selected ? (
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                {selected.kind === 'attraction' ? 'Venue / Demand Catalyst' : 'Managed Property'}
              </div>
              <div className="text-sm font-bold" style={{ color: 'var(--primary)' }}>{selected.name}</div>
              <div style={{ color: 'var(--on-surface-variant)' }}>{selected.detail}</div>
              <div className="font-mono text-[11px] tnum pt-1" style={{ color: 'var(--outline)' }}>
                GPS: {selected.latitude.toFixed(5)}, {selected.longitude.toFixed(5)}
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="font-bold" style={{ color: 'var(--primary)' }}>Spatial Summary ({metro})</div>
              <p style={{ color: 'var(--on-surface-variant)' }}>
                Showing {points.filter((p) => p.kind === 'property').length} properties and{' '}
                {points.filter((p) => p.kind === 'attraction').length} POIs. Select any pin to inspect coordinates and capacity.
              </p>
            </div>
          )}

          <div className="flex items-center gap-4 pt-2 border-t text-[11px]" style={{ borderColor: 'var(--card-border)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: 'var(--secondary-container)' }} />
              Property
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 inline-block" style={{ backgroundColor: 'var(--tertiary-fixed-dim)' }} />
              Venue / POI (Proxy)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

