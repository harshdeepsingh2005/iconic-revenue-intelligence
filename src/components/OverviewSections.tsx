'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  History,
  Search,
  TrendingUp,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge';

export interface MatrixPropertyRow {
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
}

export interface OpportunityRec {
  id: string;
  propertyId: string;
  stayDate: string;
  baseRate: number;
  recommendedRate: number;
  approvedRate?: number | null;
  currentKnownRate: number | null;
  confidenceScore: number;
  lifecycleState: string;
  explanation: string;
  factorEvent: number;
  property: { id: string; name: string; code: string; city: string | null };
}

const formatGbp = (n: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n);

export function PricingOpportunitiesSection({
  recommendations,
  onApproveSingle,
  onApproveBatch,
  onInspect,
  busy,
}: {
  recommendations: OpportunityRec[];
  onApproveSingle: (id: string) => void;
  onApproveBatch: (ids: string[]) => void;
  onInspect: (rec: OpportunityRec) => void;
  busy: boolean;
}) {
  // Pick up to 4 distinct properties with highest delta % in NeedsReview state
  const topFour = useMemo(() => {
    const seenProps = new Set<string>();
    const pending = recommendations.filter((r) => r.lifecycleState === 'NeedsReview');
    const sorted = [...pending].sort((a, b) => {
      const baseA = a.currentKnownRate || a.baseRate || 1;
      const baseB = b.currentKnownRate || b.baseRate || 1;
      const deltaA = Math.abs((a.recommendedRate - baseA) / baseA);
      const deltaB = Math.abs((b.recommendedRate - baseB) / baseB);
      return deltaB - deltaA;
    });
    const out: OpportunityRec[] = [];
    for (const item of sorted) {
      if (seenProps.has(item.propertyId)) continue;
      seenProps.add(item.propertyId);
      out.push(item);
      if (out.length === 4) break;
    }
    return out;
  }, [recommendations]);

  return (
    <section className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--primary)' }}>
            Pricing Opportunities
          </h2>
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
            style={{ backgroundColor: 'var(--tertiary-container)', color: 'var(--on-tertiary)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full animate-ping" style={{ backgroundColor: 'var(--tertiary-fixed-dim)' }} />
            V1 DETERMINISTIC ENGINE · REVIEW REQUIRED
          </span>
        </div>

        <button
          disabled={topFour.length === 0 || busy}
          onClick={() => onApproveBatch(topFour.map((t) => t.id))}
          className="self-start sm:self-auto px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity disabled:opacity-40"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
        >
          Approve Shown ({topFour.length})
        </button>
      </div>

      {topFour.length === 0 ? (
        <div
          className="p-6 rounded-xl border text-center text-xs"
          style={{
            backgroundColor: 'var(--surface-container-lowest)',
            borderColor: 'var(--card-border)',
            color: 'var(--on-surface-variant)',
          }}
        >
          No pending <code>NeedsReview</code> recommendations. Click <strong>Run Re-Pricing Engine</strong> above to evaluate the next 30 days.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {topFour.map((rec) => {
            const compareBase = rec.currentKnownRate ?? rec.baseRate;
            const deltaPct = compareBase > 0 ? ((rec.recommendedRate - compareBase) / compareBase) * 100 : 0;
            const isPositive = deltaPct >= 0;
            const score = Math.round(rec.confidenceScore * 100);
            const tag =
              rec.factorEvent > 1.01
                ? 'Bank Holiday'
                : deltaPct >= 10
                ? 'High Uplift'
                : deltaPct < 0
                ? 'Pacing Soften'
                : 'Optimal Band';

            return (
              <div
                key={rec.id}
                className="rounded-xl p-4 border flex flex-col justify-between transition-shadow hover:shadow-md"
                style={{
                  backgroundColor: 'var(--surface-container-lowest)',
                  borderColor: 'var(--card-border)',
                  boxShadow: 'var(--card-shadow)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span
                      className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        backgroundColor: isPositive ? 'var(--secondary-fixed)' : 'var(--error-container)',
                        color: isPositive ? 'var(--on-secondary-fixed)' : 'var(--on-error-container)',
                      }}
                    >
                      {tag}
                    </span>
                    <span
                      className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded tnum"
                      style={{
                        backgroundColor: 'var(--surface-container-low)',
                        color: 'var(--on-tertiary-container)',
                      }}
                    >
                      Conf {score}%
                    </span>
                  </div>

                  <h3 className="text-sm font-bold mt-1.5 truncate" style={{ color: 'var(--primary)' }}>
                    {rec.property.name}
                  </h3>
                  <div className="text-[11px] tnum" style={{ color: 'var(--outline)' }}>
                    Stay {rec.stayDate} · {rec.property.city || 'Cardiff'}
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 my-3 px-3 py-2 rounded-lg"
                    style={{ backgroundColor: 'var(--surface-container-low)' }}
                  >
                    <div>
                      <div className="text-[10px]" style={{ color: 'var(--outline)' }}>
                        {rec.currentKnownRate ? 'Known' : 'Base'}
                      </div>
                      <div className="text-xs font-mono line-through tnum" style={{ color: 'var(--outline)' }}>
                        £{compareBase}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--outline)' }} />
                    <div className="text-right">
                      <div className="text-[10px] font-bold" style={{ color: 'var(--secondary)' }}>
                        Recommended
                      </div>
                      <div className="text-base font-bold font-mono tnum" style={{ color: 'var(--primary)' }}>
                        £{rec.recommendedRate}{' '}
                        <span
                          className="text-xs font-semibold"
                          style={{ color: isPositive ? 'var(--on-tertiary-container)' : 'var(--error)' }}
                        >
                          ({isPositive ? '+' : ''}
                          {deltaPct.toFixed(1)}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs line-clamp-2" style={{ color: 'var(--on-surface-variant)' }}>
                    {rec.explanation}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-3 mt-2">
                  <button
                    disabled={busy}
                    onClick={() => onApproveSingle(rec.id)}
                    className="flex-1 py-1.5 rounded-lg text-xs font-semibold transition-opacity disabled:opacity-50"
                    style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                  >
                    Approve Rate
                  </button>
                  <button
                    onClick={() => onInspect(rec)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border"
                    style={{
                      backgroundColor: 'var(--surface-container-low)',
                      borderColor: 'var(--card-border)',
                      color: 'var(--on-surface)',
                    }}
                  >
                    Review
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function PropertyPerformanceMatrix({
  properties,
  recommendations,
  onSelectPropertyForCalendar,
  onOpenDynamicPricing,
}: {
  properties: MatrixPropertyRow[];
  recommendations: OpportunityRec[];
  onSelectPropertyForCalendar: (propertyId: string) => void;
  onOpenDynamicPricing: (propertyId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'revenue' | 'adr' | 'baseRate'>('revenue');
  const [page, setPage] = useState(1);
  const pageSize = 5;

  const nextRecByProp = useMemo(() => {
    const map = new Map<string, OpportunityRec>();
    for (const r of recommendations) {
      if (!map.has(r.propertyId)) map.set(r.propertyId, r);
    }
    return map;
  }, [recommendations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return properties
      .filter((p) => {
        if (channelFilter !== 'ALL' && p.primaryChannel !== channelFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          (p.city || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b[sortBy] - a[sortBy]);
  }, [properties, query, channelFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <section
      className="rounded-xl border overflow-hidden flex flex-col"
      style={{
        backgroundColor: 'var(--surface-container-lowest)',
        borderColor: 'var(--card-border)',
        boxShadow: 'var(--card-shadow)',
      }}
    >
      {/* Matrix Controls */}
      <div
        className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b"
        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
      >
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-2.5" style={{ color: 'var(--outline)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={`Search ${properties.length} residences by name, code, city...`}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg text-xs border"
            style={{
              backgroundColor: 'var(--surface-container-lowest)',
              borderColor: 'var(--card-border)',
              color: 'var(--on-surface)',
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter matrix by primary channel"
            value={channelFilter}
            onChange={(e) => {
              setChannelFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 px-2.5 rounded-lg text-xs font-medium border"
            style={{
              backgroundColor: 'var(--surface-container-lowest)',
              borderColor: 'var(--card-border)',
              color: 'var(--on-surface)',
            }}
          >
            <option value="ALL">Channel: All</option>
            <option value="Booking.com">Booking.com</option>
            <option value="Airbnb">Airbnb</option>
            <option value="VRBO">VRBO</option>
            <option value="Direct">Direct</option>
          </select>

          <select
            aria-label="Sort matrix"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'revenue' | 'adr' | 'baseRate')}
            className="h-8 px-2.5 rounded-lg text-xs font-medium border"
            style={{
              backgroundColor: 'var(--surface-container-lowest)',
              borderColor: 'var(--card-border)',
              color: 'var(--on-surface)',
            }}
          >
            <option value="revenue">Sort: Revenue (High → Low)</option>
            <option value="adr">Sort: Realized ADR</option>
            <option value="baseRate">Sort: Base Rate</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="w-full overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr
              className="text-[11px] font-bold uppercase tracking-wider border-b"
              style={{
                backgroundColor: 'var(--surface-container-low)',
                borderColor: 'var(--card-border)',
                color: 'var(--outline)',
              }}
            >
              <th className="py-2.5 px-4">Property Name &amp; Unit Tier</th>
              <th className="py-2.5 px-4">Location</th>
              <th className="py-2.5 px-4">Primary OTA</th>
              <th className="py-2.5 px-4 text-right">Nightly Rate</th>
              <th className="py-2.5 px-4">30d Pace</th>
              <th className="py-2.5 px-4 text-right">Booked Revenue</th>
              <th className="py-2.5 px-4 text-right">Realized ADR</th>
              <th className="py-2.5 px-4 text-center">Pipeline Status</th>
              <th className="py-2.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="text-[13px] font-medium">
            {slice.map((p) => {
              const rec = nextRecByProp.get(p.id);
              const displayRate = rec ? rec.recommendedRate : p.baseRate;
              const deltaPct =
                rec && p.baseRate > 0 ? Math.round(((rec.recommendedRate - p.baseRate) / p.baseRate) * 100) : 0;
              const occPct = Math.round((p.next30OccupiedNights / 30) * 100);
              const initials = p.name
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || '')
                .join('');

              return (
                <tr
                  key={p.id}
                  className="border-b transition-colors"
                  style={{ borderColor: 'var(--surface-container)' }}
                >
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center text-xs font-bold"
                        style={{
                          backgroundColor: 'var(--secondary-fixed)',
                          color: 'var(--on-secondary-fixed)',
                        }}
                      >
                        {initials}
                      </div>
                      <div className="min-w-0 max-w-[190px]">
                        <div className="font-bold truncate" style={{ color: 'var(--primary)' }}>
                          {p.name}
                        </div>
                        <div className="text-[10px] truncate" style={{ color: 'var(--outline)' }}>
                          {p.type} · {p.bedrooms} Bed · {p.code}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-xs whitespace-nowrap" style={{ color: 'var(--on-surface-variant)' }}>
                    {p.city || 'Cardiff'}, UK
                  </td>
                  <td className="py-2.5 px-4">
                    <span
                      className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={{
                        backgroundColor: 'var(--surface-container)',
                        color: 'var(--primary)',
                      }}
                    >
                      {p.primaryChannel}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold tnum" style={{ color: 'var(--primary)' }}>
                    £{displayRate}{' '}
                    {rec && deltaPct !== 0 && (
                      <span
                        className="text-[10px] font-semibold ml-0.5"
                        style={{ color: deltaPct > 0 ? 'var(--on-tertiary-container)' : 'var(--error)' }}
                      >
                        {deltaPct > 0 ? '+' : ''}
                        {deltaPct}%
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2">
                      <div className="w-20 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface-container)' }}>
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(4, occPct)}%`,
                            backgroundColor:
                              occPct >= 60 ? 'var(--tertiary-fixed-dim)' : occPct >= 20 ? 'var(--secondary-container)' : 'var(--warning)',
                          }}
                        />
                      </div>
                      <span className="font-mono text-[10px] font-bold tnum" style={{ color: 'var(--primary)' }}>
                        {occPct}% ({p.next30OccupiedNights}/30)
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold tnum" style={{ color: 'var(--primary)' }}>
                    {formatGbp(p.revenue)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tnum" style={{ color: 'var(--on-surface-variant)' }}>
                    £{p.adr.toFixed(0)}
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    <StatusBadge state={rec ? rec.lifecycleState : 'Recommended'} />
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => onOpenDynamicPricing(p.id)}
                        className="px-2.5 py-1 rounded text-xs font-semibold border"
                        style={{
                          backgroundColor: 'var(--surface-container-low)',
                          borderColor: 'var(--card-border)',
                          color: 'var(--primary)',
                        }}
                      >
                        Adjust Rate
                      </button>
                      <button
                        onClick={() => onSelectPropertyForCalendar(p.id)}
                        title="Preview Calendar"
                        className="p-1 rounded"
                        style={{ color: 'var(--outline)' }}
                      >
                        <History className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div
        className="px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-2 border-t"
        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
      >
        <span className="text-xs tnum" style={{ color: 'var(--on-surface-variant)' }}>
          Showing <strong style={{ color: 'var(--primary)' }}>{filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)}</strong> of{' '}
          <strong style={{ color: 'var(--primary)' }}>{filtered.length}</strong> properties
        </span>
        <div className="flex items-center gap-1">
          <button
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-2.5 py-1 rounded text-xs font-semibold border disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            Previous
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
            <button
              key={num}
              onClick={() => setPage(num)}
              className="w-7 h-7 rounded text-xs font-bold border"
              style={{
                backgroundColor: num === safePage ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
                color: num === safePage ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                borderColor: 'var(--card-border)',
              }}
            >
              {num}
            </button>
          ))}
          <button
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-2.5 py-1 rounded text-xs font-semibold border disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}

export function BottomCalendarAndIntelligence({
  selectedProperty,
  recommendations,
  holidays,
  avgBaseRate,
  minFloorAvg,
  maxCeilingAvg,
  adr,
  avgLeadTimeDays,
  occupancyNext30Pct,
  cancellationRatePct,
  pendingCount,
  onOpenCalendarTab,
  onInspectRec,
}: {
  selectedProperty: { id: string; name: string; baseRate: number } | null;
  recommendations: OpportunityRec[];
  holidays: Array<{ date: string; title: string }>;
  avgBaseRate: number;
  minFloorAvg: number;
  maxCeilingAvg: number;
  adr: number;
  avgLeadTimeDays: number;
  occupancyNext30Pct: number;
  cancellationRatePct: number;
  pendingCount: number;
  onOpenCalendarTab: () => void;
  onInspectRec: (rec: OpportunityRec) => void;
}) {
  const [offsetWeeks, setOffsetWeeks] = useState(0);
  const holidaySet = useMemo(() => new Map(holidays.map((h) => [h.date, h.title])), [holidays]);

  const propRecs = useMemo(() => {
    if (!selectedProperty) return new Map<string, OpportunityRec>();
    return new Map(
      recommendations
        .filter((r) => r.propertyId === selectedProperty.id)
        .map((r) => [r.stayDate, r])
    );
  }, [recommendations, selectedProperty]);

  const calendarDays = useMemo(() => {
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + offsetWeeks * 7);
    const out: Array<{ dateStr: string; dayNum: string; dow: string; rec?: OpportunityRec; holiday?: string }> = [];
    const dowNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 0; i < 14; i++) {
      const d = new Date(start.getTime() + i * 86400000);
      const dateStr = d.toISOString().slice(0, 10);
      out.push({
        dateStr,
        dayNum: dateStr.slice(8, 10),
        dow: dowNames[d.getUTCDay()],
        rec: propRecs.get(dateStr),
        holiday: holidaySet.get(dateStr),
      });
    }
    return out;
  }, [offsetWeeks, propRecs, holidaySet]);

  const spreadSpan = Math.max(1, maxCeilingAvg - minFloorAvg);
  const adrPosPct = Math.min(96, Math.max(4, Math.round(((adr - minFloorAvg) / spreadSpan) * 100)));

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 pb-6">
      {/* Calendar Preview: 7 cols */}
      <div
        className="lg:col-span-7 rounded-xl p-5 border flex flex-col justify-between"
        style={{
          backgroundColor: 'var(--surface-container-lowest)',
          borderColor: 'var(--card-border)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold" style={{ color: 'var(--primary)' }}>
                Dynamic Pricing Calendar
              </h2>
              <div
                className="flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold border"
                style={{ backgroundColor: 'var(--surface-container)', borderColor: 'var(--card-border)' }}
              >
                <button aria-label="Previous week" onClick={() => setOffsetWeeks((w) => Math.max(0, w - 1))}>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="truncate max-w-[160px]">{selectedProperty?.name || 'Portfolio'}</span>
                <button aria-label="Next week" onClick={() => setOffsetWeeks((w) => Math.min(3, w + 1))}>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 text-[10px] font-semibold" style={{ color: 'var(--outline)' }}>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'var(--tertiary-fixed-dim)' }} /> Uplift
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'var(--secondary-fixed)' }} /> Normal
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: 'var(--surface-container-highest)' }} /> Booked / N/A
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 pt-1">
            {calendarDays.map((cell, idx) => {
              const rec = cell.rec;
              const isBooked = !rec;
              const isHigh = rec && rec.recommendedRate > (selectedProperty?.baseRate || 120) * 1.1;
              const bg = isBooked
                ? 'var(--surface-container)'
                : idx === 0 && offsetWeeks === 0
                ? 'var(--secondary-container)'
                : isHigh
                ? 'var(--tertiary-fixed)'
                : 'var(--surface-container-low)';
              const fg =
                idx === 0 && offsetWeeks === 0 && !isBooked
                  ? 'var(--on-secondary)'
                  : isHigh
                  ? 'var(--on-tertiary-container)'
                  : 'var(--primary)';

              return (
                <button
                  key={cell.dateStr}
                  disabled={!rec}
                  onClick={() => rec && onInspectRec(rec)}
                  className="p-2 rounded-lg text-left border transition-transform hover:scale-[1.02] disabled:opacity-65 disabled:hover:scale-100"
                  style={{
                    backgroundColor: bg,
                    borderColor: cell.holiday ? 'var(--warning)' : 'var(--card-border)',
                  }}
                  title={cell.holiday ? `${cell.dateStr} — ${cell.holiday}` : cell.dateStr}
                >
                  <div className="flex items-center justify-between text-[10px]" style={{ color: idx === 0 && offsetWeeks === 0 && !isBooked ? '#ffffff' : 'var(--outline)' }}>
                    <span className="font-bold">{cell.dayNum}</span>
                    <span>{cell.dow}</span>
                  </div>
                  <div className="font-mono text-xs font-bold tnum mt-1" style={{ color: fg }}>
                    {rec ? `£${rec.approvedRate ?? rec.recommendedRate}` : 'Booked'}
                  </div>
                  <div className="text-[9px] font-semibold truncate mt-0.5" style={{ color: idx === 0 && offsetWeeks === 0 && !isBooked ? '#dbeafe' : 'var(--on-surface-variant)' }}>
                    {cell.holiday ? 'Holiday' : rec ? rec.lifecycleState : 'Occupied'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="pt-3 mt-4 border-t flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--card-border)' }}
        >
          <span className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
            Click any open night to inspect its factor trace or edit &amp; approve via PMS.
          </span>
          <button
            onClick={onOpenCalendarTab}
            className="text-xs font-bold inline-flex items-center gap-1 shrink-0"
            style={{ color: 'var(--secondary)' }}
          >
            <span>Open Full Calendar</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Portfolio Intelligence & Policy Spread: 5 cols */}
      <div
        className="lg:col-span-5 rounded-xl p-5 border flex flex-col justify-between"
        style={{
          backgroundColor: 'var(--surface-container-lowest)',
          borderColor: 'var(--card-border)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        <div>
          <div className="flex items-center justify-between pb-3">
            <h2 className="text-base font-bold" style={{ color: 'var(--primary)' }}>
              Portfolio Pricing Intelligence
            </h2>
            <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--secondary)' }}>
              CARDIFF · LIVE PMS
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--outline)' }}>Avg Portfolio Base</div>
              <div className="text-lg font-bold font-mono tnum mt-0.5" style={{ color: 'var(--primary)' }}>£{avgBaseRate.toFixed(0)}/nt</div>
              <div className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>Configured across 23 units</div>
            </div>
            <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--outline)' }}>Realized ADR</div>
              <div className="text-lg font-bold font-mono tnum mt-0.5" style={{ color: 'var(--primary)' }}>£{adr.toFixed(0)}/nt</div>
              <div className="text-[11px]" style={{ color: 'var(--on-tertiary-container)' }}>Historical sold nights</div>
            </div>
            <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--outline)' }}>Booking Lead Time</div>
              <div className="text-lg font-bold font-mono tnum mt-0.5" style={{ color: 'var(--primary)' }}>{avgLeadTimeDays} Days</div>
              <div className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>Smoobu + PMS bookings</div>
            </div>
            <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--outline)' }}>30d Forward Occ.</div>
              <div className="text-lg font-bold font-mono tnum mt-0.5" style={{ color: 'var(--primary)' }}>{occupancyNext30Pct}%</div>
              <div className="text-[11px]" style={{ color: 'var(--secondary)' }}>Next 30 days</div>
            </div>
            <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--outline)' }}>Cancellation Rate</div>
              <div className="text-lg font-bold font-mono tnum mt-0.5" style={{ color: 'var(--warning)' }}>{cancellationRatePct}%</div>
              <div className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>Observed portfolio rate</div>
            </div>
            <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--outline)' }}>External Comp-Set</div>
              <div className="text-sm font-bold mt-1" style={{ color: 'var(--on-surface-variant)' }}>Deferred (V1)</div>
              <div className="text-[11px]" style={{ color: 'var(--outline)' }}>Phase 2+ provider</div>
            </div>
          </div>

          {/* Policy Spread Bar */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-[10px] font-bold mb-1" style={{ color: 'var(--outline)' }}>
              <span>POLICY GUARDRAIL SPREAD</span>
              <span className="font-mono tnum" style={{ color: 'var(--primary)' }}>
                £{minFloorAvg.toFixed(0)} Floor · £{maxCeilingAvg.toFixed(0)} Ceiling
              </span>
            </div>
            <div className="w-full h-2 rounded-full relative overflow-hidden" style={{ backgroundColor: 'var(--surface-container)' }}>
              <div
                className="h-full rounded-full"
                style={{ width: `${adrPosPct}%`, backgroundColor: 'var(--secondary-container)' }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] mt-1 tnum" style={{ color: 'var(--on-surface-variant)' }}>
              <span>Avg Floor: £{minFloorAvg.toFixed(0)}</span>
              <span className="font-bold" style={{ color: 'var(--secondary)' }}>Our ADR: £{adr.toFixed(0)}</span>
              <span>Avg Ceiling: £{maxCeilingAvg.toFixed(0)}</span>
            </div>
          </div>
        </div>

        <div
          className="p-3 rounded-lg mt-4 flex items-center gap-2.5 border"
          style={{ backgroundColor: 'var(--surface-container)', borderColor: 'var(--card-border)' }}
        >
          <TrendingUp className="w-5 h-5 shrink-0" style={{ color: 'var(--secondary)' }} />
          <div className="text-xs">
            <div className="font-bold" style={{ color: 'var(--primary)' }}>
              {pendingCount} Recommendations Ready for Operator Review
            </div>
            <div style={{ color: 'var(--on-surface-variant)' }}>
              Automation remains disabled by default until per-property policy &amp; Beds24 mappings are verified.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
