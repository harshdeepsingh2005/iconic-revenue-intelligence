'use client';

import { useMemo, useState } from 'react';
import { Building2, CalendarDays, LayoutGrid, MapPin, Play, Table2, TrendingUp } from 'lucide-react';
import { MatrixPropertyRow, OpportunityRec, PropertyPerformanceMatrix } from '../OverviewSections';
import { StatusBadge } from '../StatusBadge';

export interface PropertyFull {
  id: string;
  code: string;
  name: string;
  type: string;
  city: string | null;
  bedrooms: number;
  baseRate: number;
  weekendRate: number | null;
  currency: string;
  beds24Mapped: boolean;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string;
  coordinateStatus?: string;
  policy: {
    minFloorRate: number;
    maxCeilingRate: number;
    maxDailyChangePct: number;
    weekendMultiplier: number;
    defaultMinStay: number;
    autoPublishEnabled: boolean;
    autoApproveMaxChangePct?: number;
    isCalibrated: boolean;
  } | null;
}

const formatGbp = (n: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n);

export function PropertiesView({
  properties,
  matrixRows,
  recommendations,
  onRunForProperty,
  onBatchRunForProperties,
  onOpenCalendar,
  onOpenDynamicPricing,
  onOpenRules,
  busy,
}: {
  properties: PropertyFull[];
  matrixRows: MatrixPropertyRow[];
  recommendations: OpportunityRec[];
  onRunForProperty: (propertyId: string) => void;
  onBatchRunForProperties?: (propertyIds: string[]) => void;
  onOpenCalendar: (propertyId: string) => void;
  onOpenDynamicPricing: (propertyId: string) => void;
  onOpenRules: () => void;
  busy: boolean;
}) {
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [tierFilter, setTierFilter] = useState<'all' | 'cardiff' | 'london' | 'compact' | 'large'>('all');
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string>(properties[0]?.id || '');

  const filteredProperties = useMemo(() => {
    return properties.filter((p) => {
      if (tierFilter === 'cardiff') return (p.city || 'Cardiff').toLowerCase().includes('cardiff');
      if (tierFilter === 'london') return (p.city || '').toLowerCase().includes('london');
      if (tierFilter === 'compact') return p.bedrooms <= 2;
      if (tierFilter === 'large') return p.bedrooms >= 3;
      return true;
    });
  }, [properties, tierFilter]);

  const filteredIds = useMemo(() => new Set(filteredProperties.map((p) => p.id)), [filteredProperties]);
  const filteredMatrixRows = useMemo(
    () => matrixRows.filter((m) => filteredIds.has(m.id)),
    [matrixRows, filteredIds]
  );

  const matrixMap = useMemo(() => new Map(matrixRows.map((m) => [m.id, m])), [matrixRows]);
  const selectedProp = filteredProperties.find((p) => p.id === selectedId) || filteredProperties[0] || properties[0] || null;
  const selectedStats = selectedProp ? matrixMap.get(selectedProp.id) : null;
  const verifiedCoordsCount = properties.filter((p) => p.coordinateStatus === 'Verified').length;

  return (
    <div className="space-y-4">
      {/* Top Toolbar (Stitch Enterprise Alignment) */}
      <div
        className="p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold" style={{ color: 'var(--primary)' }}>
            {properties.length} Active Residences
          </span>
          <span style={{ color: 'var(--outline)' }}>·</span>
          <span style={{ color: 'var(--on-surface-variant)' }}>
            GPS Verified: <strong>{verifiedCoordsCount}/{properties.length}</strong>
          </span>
          <span style={{ color: 'var(--outline)' }}>·</span>
          <span style={{ color: 'var(--on-surface-variant)' }}>
            Beds24: <strong>{properties.filter((p) => p.beds24Mapped).length}/{properties.length}</strong>
          </span>
          <span style={{ color: 'var(--outline)' }}>·</span>
          <span style={{ color: 'var(--on-surface-variant)' }}>
            Auto-Publish: <strong>{properties.filter((p) => p.policy?.autoPublishEnabled).length}/{properties.length}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBatchRunForProperties && selectedBatchIds.size > 0 && (
            <button
              disabled={busy}
              onClick={() => onBatchRunForProperties(Array.from(selectedBatchIds))}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Batch Re-Price ({selectedBatchIds.size})</span>
            </button>
          )}

          <div
            className="flex items-center p-0.5 rounded-lg border"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            <button
              onClick={() => setViewMode('cards')}
              className="px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5"
              style={{
                backgroundColor: viewMode === 'cards' ? 'var(--surface-container-lowest)' : 'transparent',
                color: viewMode === 'cards' ? 'var(--primary)' : 'var(--on-surface-variant)',
              }}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards + Inspector</span>
            </button>
            <button
              onClick={() => setViewMode('table')}
              className="px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5"
              style={{
                backgroundColor: viewMode === 'table' ? 'var(--surface-container-lowest)' : 'transparent',
                color: viewMode === 'table' ? 'var(--primary)' : 'var(--on-surface-variant)',
              }}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Matrix Table</span>
            </button>
          </div>
        </div>
      </div>

      {/* Submarket & Bedroom Tier Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `All (${properties.length})`],
              ['cardiff', 'Cardiff Metro'],
              ['london', 'London Greenwich'],
              ['compact', '1–2 Bedrooms'],
              ['large', '3+ Bedrooms'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTierFilter(id)}
              className="px-3 py-1 rounded-full text-xs font-semibold border transition-colors"
              style={{
                backgroundColor: tierFilter === id ? 'var(--secondary-fixed)' : 'var(--surface-container-lowest)',
                borderColor: tierFilter === id ? 'var(--secondary-container)' : 'var(--card-border)',
                color: tierFilter === id ? 'var(--on-secondary-fixed)' : 'var(--on-surface-variant)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={() => {
            if (selectedBatchIds.size === filteredProperties.length) setSelectedBatchIds(new Set());
            else setSelectedBatchIds(new Set(filteredProperties.map((p) => p.id)));
          }}
          className="text-xs font-semibold underline"
          style={{ color: 'var(--secondary)' }}
        >
          {selectedBatchIds.size === filteredProperties.length ? 'Clear batch selection' : 'Select visible for batch re-price'}
        </button>
      </div>

      {viewMode === 'table' ? (
        <PropertyPerformanceMatrix
          properties={filteredMatrixRows}
          recommendations={recommendations}
          onSelectPropertyForCalendar={onOpenCalendar}
          onOpenDynamicPricing={onOpenDynamicPricing}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Property Cards */}
          <div className="xl:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3 h-fit">
            {filteredProperties.map((p) => {
              const stats = matrixMap.get(p.id);
              const isSelected = selectedProp?.id === p.id;
              const isChecked = selectedBatchIds.has(p.id);
              return (
                <div
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className="p-4 rounded-xl border text-left transition-all cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-container-lowest)',
                    borderColor: isSelected ? 'var(--secondary-container)' : 'var(--card-border)',
                    boxShadow: isSelected ? 'var(--glow-primary)' : 'var(--card-shadow)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <input
                        type="checkbox"
                        aria-label={`Batch select ${p.name}`}
                        checked={isChecked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const next = new Set(selectedBatchIds);
                          if (e.target.checked) next.add(p.id);
                          else next.delete(p.id);
                          setSelectedBatchIds(next);
                        }}
                        className="mt-1 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate" style={{ color: 'var(--primary)' }}>
                          {p.name}
                        </div>
                        <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--outline)' }}>
                          {p.code} · {p.bedrooms} Bed · {p.city || 'Cardiff'}
                        </div>
                      </div>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold tnum shrink-0"
                      style={{ backgroundColor: 'var(--secondary-fixed)', color: 'var(--on-secondary-fixed)' }}
                    >
                      Base £{p.baseRate}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t text-xs tnum" style={{ borderColor: 'var(--surface-container)' }}>
                    <div>
                      <div className="text-[10px]" style={{ color: 'var(--outline)' }}>Revenue</div>
                      <div className="font-bold" style={{ color: 'var(--primary)' }}>
                        {formatGbp(stats?.revenue || 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px]" style={{ color: 'var(--outline)' }}>ADR</div>
                      <div className="font-bold" style={{ color: 'var(--primary)' }}>
                        £{stats?.adr.toFixed(0) || 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px]" style={{ color: 'var(--outline)' }}>30d Pace</div>
                      <div className="font-bold" style={{ color: 'var(--on-tertiary-container)' }}>
                        {stats?.next30OccupiedNights || 0}/30n
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Inspector */}
          {selectedProp && (
            <div
              className="rounded-xl border p-5 space-y-4 h-fit sticky top-20"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                    Property Asset Inspector
                  </div>
                  <h3 className="text-lg font-bold mt-0.5" style={{ color: 'var(--primary)' }}>
                    {selectedProp.name}
                  </h3>
                  <div className="text-xs" style={{ color: 'var(--outline)' }}>
                    {selectedProp.type} · {selectedProp.bedrooms} Bed · {selectedProp.timezone || 'Europe/London'}
                  </div>
                </div>
                <Building2 className="w-5 h-5" style={{ color: 'var(--secondary)' }} />
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
                  <div style={{ color: 'var(--outline)' }}>Base / Weekend</div>
                  <div className="font-bold tnum text-sm mt-0.5">
                    £{selectedProp.baseRate} / £{selectedProp.weekendRate ?? Math.round(selectedProp.baseRate * 1.2)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
                  <div style={{ color: 'var(--outline)' }}>Policy Guardrails</div>
                  <div className="font-bold tnum text-sm mt-0.5">
                    £{selectedProp.policy?.minFloorRate ?? 45} – £{selectedProp.policy?.maxCeilingRate ?? 500}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
                  <div style={{ color: 'var(--outline)' }}>Bookings / Cancels</div>
                  <div className="font-bold tnum text-sm mt-0.5">
                    {selectedStats?.bookings ?? 0} / {selectedStats?.cancellations ?? 0}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
                  <div style={{ color: 'var(--outline)' }}>Beds24 Mapping</div>
                  <div className="mt-1">
                    <StatusBadge state={selectedProp.beds24Mapped ? 'Verified' : 'NeedsReview'} />
                  </div>
                </div>
              </div>

              <div
                className="p-3 rounded-lg border text-xs flex items-center justify-between gap-2"
                style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-4 h-4 shrink-0" style={{ color: 'var(--tertiary-fixed-dim)' }} />
                  <div className="truncate font-mono text-[11px] tnum">
                    {selectedProp.latitude != null && selectedProp.longitude != null
                      ? `${selectedProp.latitude.toFixed(4)}, ${selectedProp.longitude.toFixed(4)}`
                      : 'Coordinates unverified'}
                  </div>
                </div>
                <StatusBadge state={selectedProp.coordinateStatus || 'Missing'} />
              </div>

              <div className="space-y-2 pt-2">
                <button
                  disabled={busy}
                  onClick={() => onRunForProperty(selectedProp.id)}
                  className="w-full py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Run 30-Day Pricing for Property</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => onOpenCalendar(selectedProp.id)}
                    className="py-2 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5"
                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>30d Calendar</span>
                  </button>
                  <button
                    onClick={() => onOpenDynamicPricing(selectedProp.id)}
                    className="py-2 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5"
                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Review Rates</span>
                  </button>
                </div>
                <button
                  onClick={onOpenRules}
                  className="w-full py-1.5 rounded-lg text-xs font-semibold border"
                  style={{ borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}
                >
                  Edit Policy Bounds &amp; Auto-Publish Permission
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

