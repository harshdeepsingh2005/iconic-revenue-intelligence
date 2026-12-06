'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Download, ShieldAlert, TrendingUp } from 'lucide-react';
import { PortfolioDistributionCard, RevenuePacingChart } from '../OverviewCharts';
import { MatrixPropertyRow } from '../OverviewSections';
import {
  LiveDemandIntelligenceSection,
  MlGovernanceAndBacktestSection,
  MlHorizonForecastStrip,
  PriceElasticityAndPropertyForecastSection,
  useMlWorkspaceData,
} from './MlLiveDemandPanels';
import { GeoDemandMap } from './GeoDemandMap';
import { StatusBadge } from '../StatusBadge';

export interface AnalyticsData {
  totalProperties: number;
  totalReservations: number;
  activeBookingsCount: number;
  cancelledCount: number;
  cancellationRatePct: number;
  grossBookedRevenue: number;
  soldRoomNights: number;
  adr: number;
  avgLeadTimeDays: number;
  next30DaysOccupancyPct: number;
  byChannel: Array<{ channel: string; bookings: number; cancelled: number; revenue: number }>;
  monthlyTrend: Array<{ month: string; revenue: number; bookings: number; cancelled: number }>;
  byProperty: MatrixPropertyRow[];
  byTier: Array<{ tier: string; unitCount: number; adr: number; revenue: number }>;
  byDayOfWeek: Array<{ day: string; bookings: number; revenue: number; adr: number }>;
  leadTimeBuckets: Array<{ bucket: string; total: number; cancelled: number; cancelRatePct: number; adr: number }>;
  forwardOnTheBooks30d: { bookings: number; nights: number; revenue: number };
}

const formatGbp = (n: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n);

async function safeJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Server returned HTTP ${res.status} (non-JSON response)`);
  }
}

export function MarketIntelligenceView({
  analytics,
  holidays,
  properties = [],
}: {
  analytics: AnalyticsData;
  holidays: Array<{ date: string; title: string }>;
  properties?: Array<{
    id: string;
    name: string;
    city: string | null;
    bedrooms: number;
    baseRate: number;
    latitude?: number | null;
    longitude?: number | null;
    coordinateStatus?: string;
  }>;
}) {
  const maxDowAdr = Math.max(...analytics.byDayOfWeek.map((d) => d.adr), 1);
  const mlState = useMlWorkspaceData();
  const { data: mlData } = mlState;

  const submarkets = useMemo(() => {
    const groups = new Map<string, MatrixPropertyRow[]>();
    for (const p of analytics.byProperty) {
      const market = (p.city || 'Cardiff').toLowerCase().includes('london')
        ? 'London Greenwich'
        : 'Cardiff Metro';
      const arr = groups.get(market) || [];
      arr.push(p);
      groups.set(market, arr);
    }
    return Array.from(groups.entries()).map(([market, rows]) => {
      const rev = rows.reduce((s, r) => s + r.revenue, 0);
      const sold = rows.reduce((s, r) => s + r.soldNights, 0);
      const occ30 =
        rows.length > 0
          ? Math.round((rows.reduce((s, r) => s + r.next30OccupiedNights, 0) / (rows.length * 30)) * 100)
          : 0;
      return {
        market,
        units: rows.length,
        adr: sold > 0 ? Math.round(rev / sold) : 0,
        rev,
        occ30,
      };
    });
  }, [analytics.byProperty]);

  // Real observed Price Bracket vs Realized Sold Nights / Revenue Frontier across properties
  const priceFrontier = useMemo(() => {
    const sorted = [...analytics.byProperty].sort((a, b) => a.adr - b.adr);
    const maxAdr = Math.max(...sorted.map((p) => p.adr), 1);
    const maxRev = Math.max(...sorted.map((p) => p.revenue), 1);
    return { sorted, maxAdr, maxRev };
  }, [analytics.byProperty]);

  return (
    <div className="space-y-5">
      {/* Submarket Performance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {submarkets.map((sm) => (
          <div
            key={sm.market}
            className="rounded-xl border p-4 space-y-1"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
              Submarket · {sm.units} units
            </div>
            <div className="text-base font-bold" style={{ color: 'var(--primary)' }}>
              {sm.market}
            </div>
            <div className="text-xl font-bold tnum" style={{ color: 'var(--tertiary-fixed-dim)' }}>
              £{sm.adr} ADR · {sm.occ30}% 30d Occ
            </div>
            <div className="text-xs tnum" style={{ color: 'var(--on-surface-variant)' }}>
              {formatGbp(sm.rev)} realized revenue
            </div>
          </div>
        ))}

        <div
          className="md:col-span-2 rounded-xl border p-4 flex items-start gap-2.5 text-xs"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          <Calendar className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--secondary)' }} />
          <div>
            <strong style={{ color: 'var(--primary)' }}>Empirical Demand Intelligence Scope:</strong>{' '}
            <span style={{ color: 'var(--on-surface-variant)' }}>
              23/23 property GPS coordinates verified (`smoobu_export_2_years`), 24 England &amp; Wales Bank Holidays active, and historical day-of-week ADR calculated across {analytics.activeBookingsCount.toLocaleString()} bookings. Paid live ticketing/weather feeds remain pluggable below.
            </span>
          </div>
        </div>
      </div>

      {/* Realized Price vs Revenue Dispersion Frontier */}
      <div
        className="rounded-xl border p-5 space-y-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold" style={{ color: 'var(--primary)' }}>
              Realized Portfolio ADR vs Booked Revenue Dispersion
            </h3>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Each plotted point represents an active Iconic Spaces property (`Realized ADR` vs `Cumulative Booked Revenue`).
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <svg viewBox="0 0 720 175" className="w-full h-44 min-w-[520px]">
            <line x1="40" y1="145" x2="695" y2="145" stroke="var(--card-border)" strokeWidth="1" />
            <line x1="40" y1="20" x2="40" y2="145" stroke="var(--card-border)" strokeWidth="1" />
            {priceFrontier.sorted.map((p) => {
              const cx = 50 + (p.adr / priceFrontier.maxAdr) * 620;
              const cy = 140 - (p.revenue / priceFrontier.maxRev) * 110;
              return (
                <g key={p.id}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={Math.max(4, Math.min(10, p.bedrooms + 3))}
                    fill="var(--secondary-container)"
                    fillOpacity="0.82"
                    stroke="var(--tertiary-fixed-dim)"
                    strokeWidth="1.5"
                  >
                    <title>{`${p.name}: £${p.adr.toFixed(0)} ADR, ${formatGbp(p.revenue)} (${p.next30OccupiedNights}/30n forward)`}</title>
                  </circle>
                </g>
              );
            })}
            <text x="40" y="164" fontSize="10" fill="var(--outline)">
              Lower ADR (£{Math.round(priceFrontier.sorted[0]?.adr || 0)})
            </text>
            <text x="585" y="164" fontSize="10" fill="var(--outline)">
              Higher ADR (£{Math.round(priceFrontier.maxAdr)})
            </text>
          </svg>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Real Day-of-Week ADR & Demand */}
        <div
          className="lg:col-span-6 rounded-xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div>
            <h3 className="text-base font-bold" style={{ color: 'var(--primary)' }}>
              Realized Day-of-Week Performance (Check-In Day)
            </h3>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Computed from {analytics.activeBookingsCount.toLocaleString()} active/completed reservations
            </p>
          </div>
          <div className="space-y-2.5">
            {analytics.byDayOfWeek.map((d) => (
              <div key={d.day} className="space-y-1">
                <div className="flex items-center justify-between text-xs tnum">
                  <span className="font-bold">{d.day}</span>
                  <span style={{ color: 'var(--on-surface-variant)' }}>
                    {d.bookings} bookings · <strong>£{d.adr} ADR</strong> ({formatGbp(d.revenue)})
                  </span>
                </div>
                <div className="w-full h-2 rounded-full" style={{ backgroundColor: 'var(--surface-container)' }}>
                  <div
                    className="h-2 rounded-full"
                    style={{
                      width: `${Math.max(10, Math.round((d.adr / maxDowAdr) * 100))}%`,
                      backgroundColor: d.day === 'Fri' || d.day === 'Sat' ? 'var(--tertiary-fixed-dim)' : 'var(--secondary-container)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* UK Bank Holidays Schedule */}
        <div
          className="lg:col-span-6 rounded-xl border p-5 space-y-3"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div>
            <h3 className="text-base font-bold" style={{ color: 'var(--primary)' }}>
              UK Bank Holidays (England &amp; Wales · {holidays.length} dates)
            </h3>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Tracked in event feature store; empirical event-impact check avoids fixed blind uplift when historical lift is negative
            </p>
          </div>
          <div className="overflow-x-auto max-h-[340px]">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: 'var(--card-border)', color: 'var(--outline)' }}>
                  <th className="py-2">Date</th>
                  <th className="py-2">Bank Holiday</th>
                </tr>
              </thead>
              <tbody>
                {holidays.map((h) => (
                  <tr key={h.date} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="py-2 font-mono tnum font-semibold">{h.date}</td>
                    <td className="py-2">{h.title}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <GeoDemandMap
        properties={properties}
        attractions={mlData?.attractions || []}
      />

      <LiveDemandIntelligenceSection sharedState={mlState} />
    </div>
  );
}

interface CompetitorComparisonRow {
  id: string;
  competitorName: string;
  propertyId: string | null;
  submarket: string;
  stayDate: string;
  observedRate: number;
  available: boolean;
  minStay: number | null;
  currency: string;
  source: string;
  observedAt: string;
  iconicPropertyName: string | null;
  iconicPropertyCode: string | null;
  iconicBaseRate: number | null;
  iconicDynamicRate: number | null;
  iconicShadowRate: number | null;
  iconicLifecycleState: string | null;
  variancePct: number | null;
}

export function CompetitorAnalysisView({
  analytics,
  onInspectProperty,
}: {
  analytics: AnalyticsData;
  onInspectProperty?: (propertyId: string) => void;
}) {
  const [subFilter, setSubFilter] = useState<'all' | 'cardiff' | 'london' | 'large'>('all');
  const [compRows, setCompRows] = useState<CompetitorComparisonRow[]>([]);
  const [compLoading, setCompLoading] = useState(true);
  const [compError, setCompError] = useState<string | null>(null);
  const [compName, setCompName] = useState('');
  const [compPropId, setCompPropId] = useState(analytics.byProperty[0]?.id || '');
  const [compDate, setCompDate] = useState(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [compRate, setCompRate] = useState('');
  const [compSource, setCompSource] = useState('Airbnb Observed');
  const [compBusy, setCompBusy] = useState(false);

  const loadCompetitors = useCallback(async () => {
    setCompLoading(true);
    try {
      const res = await fetch('/api/competitors', { cache: 'no-store' });
      const json = await safeJson<{ success?: boolean; data?: CompetitorComparisonRow[]; error?: string }>(res);
      if (json.success && json.data) {
        setCompRows(json.data);
        setCompError(null);
      } else if (json.error) {
        setCompError(json.error);
      }
    } catch {
      setCompError('Unable to load competitor observations.');
    } finally {
      setCompLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCompetitors();
  }, [loadCompetitors]);

  const handleAddCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    const rateNum = Number(compRate);
    if (!compName.trim() || !compPropId || !Number.isFinite(rateNum) || rateNum <= 0) return;
    setCompBusy(true);
    setCompError(null);
    try {
      const res = await fetch('/api/competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competitorName: compName.trim(),
          propertyId: compPropId,
          stayDate: compDate,
          observedRate: rateNum,
          source: compSource,
        }),
      });
      const json = await safeJson<{ success?: boolean; error?: string }>(res);
      if (!json.success) {
        setCompError(json.error || 'Failed to save competitor rate');
      } else {
        setCompName('');
        setCompRate('');
        await loadCompetitors();
      }
    } catch (err) {
      setCompError(err instanceof Error ? err.message : 'Failed to save competitor rate');
    } finally {
      setCompBusy(false);
    }
  };

  const handleDeleteCompetitor = async (id: string) => {
    setCompBusy(true);
    try {
      await fetch(`/api/competitors?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadCompetitors();
    } finally {
      setCompBusy(false);
    }
  };

  const tierAdrMap = useMemo(() => {
    const m = new Map<number, number[]>();
    for (const p of analytics.byProperty) {
      const list = m.get(p.bedrooms) || [];
      if (p.adr > 0) list.push(p.adr);
      m.set(p.bedrooms, list);
    }
    const avg = new Map<number, number>();
    for (const [k, arr] of m.entries()) {
      avg.set(k, arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length));
    }
    return avg;
  }, [analytics.byProperty]);

  const rows = useMemo(() => {
    return analytics.byProperty.filter((p) => {
      if (subFilter === 'cardiff') return !(p.city || '').toLowerCase().includes('london');
      if (subFilter === 'london') return (p.city || '').toLowerCase().includes('london');
      if (subFilter === 'large') return p.bedrooms >= 3;
      return true;
    });
  }, [analytics.byProperty, subFilter]);

  return (
    <div className="space-y-5">
      <div
        className="p-4 rounded-xl border text-xs flex items-start gap-2.5"
        style={{ backgroundColor: 'var(--warning-bg)', borderColor: 'var(--warning)', color: 'var(--warning)' }}
      >
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <strong>Automated External Feed Disconnected (`MARKET_DATA_API_KEY` unset):</strong>{' '}
          No synthetic competitor rates are invented. Use the <strong>Observed Competitor vs Dynamic Rate Comparison</strong> below to log actual competitor property rates you check on Airbnb / Booking.com and compare them directly against Iconic&apos;s dynamic recommended rates.
        </div>
      </div>

      {/* Actual Competitor Property vs Dynamic Rate Comparison */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--card-border)' }}>
          <div>
            <h3 className="text-sm font-bold">Observed Competitor Property vs Dynamic Rate Comparison ({compRows.length})</h3>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              External competitor rates logged by your team or licensed feed, compared against Iconic&apos;s Base &amp; Dynamic Recommended rates for the exact stay date.
            </p>
          </div>
          <StatusBadge state={compRows.length > 0 ? 'Verified' : 'NeedsReview'} />
        </div>

        <form onSubmit={(e) => void handleAddCompetitor(e)} className="p-4 border-b grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end" style={{ borderColor: 'var(--card-border)', backgroundColor: 'var(--surface-container-low)' }}>
          <div>
            <label className="block text-[10px] font-bold uppercase mb-1" style={{ color: 'var(--outline)' }}>Competitor Property</label>
            <input
              type="text"
              required
              placeholder="e.g. Cardiff Bay 2BR Loft"
              value={compName}
              onChange={(e) => setCompName(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase mb-1" style={{ color: 'var(--outline)' }}>Compare Against Iconic Unit</label>
            <select
              value={compPropId}
              onChange={(e) => setCompPropId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            >
              {analytics.byProperty.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (£{p.baseRate} base)</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase mb-1" style={{ color: 'var(--outline)' }}>Stay Date</label>
            <input
              type="date"
              required
              value={compDate}
              onChange={(e) => setCompDate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase mb-1" style={{ color: 'var(--outline)' }}>Observed Rate (£)</label>
            <input
              type="number"
              required
              min={1}
              step="1"
              placeholder="165"
              value={compRate}
              onChange={(e) => setCompRate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg text-xs border tnum"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase mb-1" style={{ color: 'var(--outline)' }}>Source</label>
            <select
              value={compSource}
              onChange={(e) => setCompSource(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            >
              <option value="Airbnb Observed">Airbnb Observed</option>
              <option value="Booking.com Observed">Booking.com Observed</option>
              <option value="Direct Website Observed">Direct Website Observed</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={compBusy}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap"
            style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
          >
            {compBusy ? 'Saving...' : 'Log & Compare'}
          </button>
        </form>

        {compError && (
          <div className="px-4 py-2 text-xs font-semibold" style={{ color: 'var(--error)' }}>
            {compError}
          </div>
        )}

        <div className="overflow-x-auto">
          {compLoading ? (
            <div className="p-6 text-center text-xs" style={{ color: 'var(--on-surface-variant)' }}>Loading competitor comparisons...</div>
          ) : compRows.length === 0 ? (
            <div className="p-6 text-center text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              No observed competitor property rates logged yet. Enter a competitor listing rate above to compare against your dynamic nightly recommendations.
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
                <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                  <th className="p-3">Competitor Property</th>
                  <th className="p-3">Iconic Comparable Unit</th>
                  <th className="p-3">Stay Date</th>
                  <th className="p-3 text-right">Competitor Rate</th>
                  <th className="p-3 text-right">Iconic Base</th>
                  <th className="p-3 text-right">Iconic Dynamic Rate</th>
                  <th className="p-3 text-right">Positioning</th>
                  <th className="p-3">Source</th>
                  <th className="p-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody>
                {compRows.map((c) => (
                  <tr key={c.id} className="border-t" style={{ borderColor: 'var(--card-border)' }}>
                    <td className="p-3 font-semibold">{c.competitorName}</td>
                    <td className="p-3" style={{ color: 'var(--on-surface-variant)' }}>{c.iconicPropertyName || 'Submarket Only'}</td>
                    <td className="p-3 font-mono">{c.stayDate}</td>
                    <td className="p-3 text-right tnum font-bold">£{c.observedRate.toFixed(0)}</td>
                    <td className="p-3 text-right tnum">{c.iconicBaseRate != null ? `£${c.iconicBaseRate.toFixed(0)}` : '—'}</td>
                    <td className="p-3 text-right tnum font-bold" style={{ color: 'var(--primary)' }}>
                      {c.iconicDynamicRate != null ? `£${c.iconicDynamicRate.toFixed(0)}` : 'No rec'}
                    </td>
                    <td
                      className="p-3 text-right tnum font-semibold"
                      style={{
                        color:
                          c.variancePct == null
                            ? 'var(--outline)'
                            : c.variancePct > 0
                            ? 'var(--positive)'
                            : 'var(--warning)',
                      }}
                    >
                      {c.variancePct != null ? `${c.variancePct >= 0 ? '+' : ''}${c.variancePct}%` : '—'}
                    </td>
                    <td className="p-3 text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>{c.source}</td>
                    <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                      {c.propertyId && onInspectProperty && (
                        <button
                          onClick={() => onInspectProperty(c.propertyId!)}
                          className="px-2 py-0.5 rounded border text-[11px] font-semibold"
                          style={{ borderColor: 'var(--card-border)', color: 'var(--secondary)' }}
                        >
                          Calendar
                        </button>
                      )}
                      <button
                        disabled={compBusy}
                        onClick={() => void handleDeleteCompetitor(c.id)}
                        className="px-2 py-0.5 rounded border text-[11px]"
                        style={{ borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {analytics.byTier.map((t) => (
          <div
            key={t.tier}
            className="rounded-xl border p-5 space-y-2"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
              {t.tier}
            </div>
            <div className="text-2xl font-bold tnum" style={{ color: 'var(--primary)' }}>
              £{t.adr} Peer Realized ADR
            </div>
            <div className="text-xs tnum" style={{ color: 'var(--on-surface-variant)' }}>
              {t.unitCount} properties · {formatGbp(t.revenue)} cumulative booked revenue
            </div>
          </div>
        ))}
      </div>

      {/* Submarket filter bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['all', `All Assets (${analytics.byProperty.length})`],
            ['cardiff', 'Cardiff Metro'],
            ['london', 'London Greenwich'],
            ['large', '3+ Bed Houses'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubFilter(id)}
            className="px-3 py-1 rounded-full text-xs font-semibold border"
            style={{
              backgroundColor: subFilter === id ? 'var(--secondary-fixed)' : 'var(--surface-container-lowest)',
              borderColor: subFilter === id ? 'var(--secondary-container)' : 'var(--card-border)',
              color: subFilter === id ? 'var(--on-secondary-fixed)' : 'var(--on-surface-variant)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b" style={{ borderColor: 'var(--card-border)' }}>
          <h3 className="text-sm font-bold">Internal Peer Comp-Set Spread &amp; Rate Positioning ({rows.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
              <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                <th className="p-3">Property</th>
                <th className="p-3">Submarket</th>
                <th className="p-3 text-right">Base Rate</th>
                <th className="p-3 text-right">Realized ADR</th>
                <th className="p-3 text-right">Peer Avg ADR</th>
                <th className="p-3 text-right">Spread vs Peer</th>
                <th className="p-3 text-right">30d Pace</th>
                <th className="p-3">Primary Channel</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const peerAdr = tierAdrMap.get(p.bedrooms) || p.adr || p.baseRate;
                const peerSpread = peerAdr > 0 ? ((p.adr - peerAdr) / peerAdr) * 100 : 0;
                return (
                  <tr key={p.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="p-3 font-semibold">
                      <div>{p.name}</div>
                      <div className="text-[10px]" style={{ color: 'var(--outline)' }}>{p.bedrooms} Bed · {p.code}</div>
                    </td>
                    <td className="p-3" style={{ color: 'var(--on-surface-variant)' }}>{p.city || 'Cardiff'}</td>
                    <td className="p-3 text-right tnum">£{p.baseRate}</td>
                    <td className="p-3 text-right tnum font-bold">£{p.adr.toFixed(0)}</td>
                    <td className="p-3 text-right tnum" style={{ color: 'var(--outline)' }}>£{peerAdr.toFixed(0)}</td>
                    <td
                      className="p-3 text-right tnum font-semibold"
                      style={{ color: peerSpread >= 0 ? 'var(--positive)' : 'var(--warning)' }}
                    >
                      {peerSpread >= 0 ? '+' : ''}
                      {peerSpread.toFixed(1)}%
                    </td>
                    <td className="p-3 text-right tnum">{p.next30OccupiedNights}/30n</td>
                    <td className="p-3">{p.primaryChannel}</td>
                    <td className="p-3 text-right">
                      {onInspectProperty && (
                        <button
                          onClick={() => onInspectProperty(p.id)}
                          className="px-2.5 py-1 rounded border text-[11px] font-semibold"
                          style={{ borderColor: 'var(--card-border)' }}
                        >
                          Open Calendar
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function RevenueForecastingView({
  analytics,
  totalRecommendations,
}: {
  analytics: AnalyticsData;
  totalRecommendations: number;
}) {
  const [scenario, setScenario] = useState<'baseline' | 'conservative' | 'upside'>('baseline');
  const scenarioFactor = scenario === 'conservative' ? 0.9 : scenario === 'upside' ? 1.1 : 1.0;

  return (
    <div className="space-y-5">
      {/* Top KPI Summary + Scenario Stress-Tester */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          className="rounded-xl border p-5"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
            Next 30d Confirmed OTB Revenue
          </div>
          <div className="text-2xl font-bold tnum mt-1" style={{ color: 'var(--primary)' }}>
            {formatGbp(analytics.forwardOnTheBooks30d.revenue)}
          </div>
          <div className="text-xs mt-1 tnum" style={{ color: 'var(--on-surface-variant)' }}>
            {analytics.forwardOnTheBooks30d.bookings} confirmed bookings · {analytics.forwardOnTheBooks30d.nights} nights
          </div>
        </div>

        <div
          className="rounded-xl border p-5"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
            Historical Cancellation Exposure
          </div>
          <div className="text-2xl font-bold tnum mt-1" style={{ color: 'var(--warning)' }}>
            {analytics.cancellationRatePct}%
          </div>
          <div className="text-xs mt-1 tnum" style={{ color: 'var(--on-surface-variant)' }}>
            {analytics.cancelledCount.toLocaleString()} cancelled of {analytics.totalReservations.toLocaleString()} bookings
          </div>
        </div>

        <div
          className="rounded-xl border p-5 space-y-2"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
              Horizon Stress-Test Scenario
            </span>
            <TrendingUp className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {(
              [
                ['baseline', 'ML Baseline'],
                ['conservative', 'Conservative -10%'],
                ['upside', 'Upside +10%'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setScenario(id)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border"
                style={{
                  backgroundColor: scenario === id ? 'var(--secondary-container)' : 'var(--surface-container-low)',
                  borderColor: scenario === id ? 'var(--secondary-container)' : 'var(--card-border)',
                  color: scenario === id ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 7 / 14 / 30 / 60-Day Probabilistic Horizon Strip */}
      <MlHorizonForecastStrip scenarioFactor={scenarioFactor} />

      {/* Property-Level 30d Forecasts & Evidence-Based Elasticity */}
      <PriceElasticityAndPropertyForecastSection />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <RevenuePacingChart
          monthlyTrend={analytics.monthlyTrend}
          avgLeadTimeDays={analytics.avgLeadTimeDays}
          cancellationRatePct={analytics.cancellationRatePct}
          totalRecommendations={totalRecommendations}
        />

        <div
          className="lg:col-span-4 rounded-xl border p-5 space-y-3"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <h3 className="text-base font-bold" style={{ color: 'var(--primary)' }}>
            Lead-Time &amp; Cancellation Risk Curve
          </h3>
          <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
            Real cancellation rates by booking lead window (`bookedAt` → `checkInDate`):
          </p>
          <div className="space-y-2.5 pt-1">
            {analytics.leadTimeBuckets.map((b) => (
              <div key={b.bucket} className="space-y-1 text-xs">
                <div className="flex items-center justify-between tnum">
                  <span className="font-bold">{b.bucket}</span>
                  <span style={{ color: 'var(--on-surface-variant)' }}>
                    {b.cancelRatePct}% cancel ({b.cancelled}/{b.total}) · £{b.adr} ADR
                  </span>
                </div>
                <div className="w-full h-2 rounded-full" style={{ backgroundColor: 'var(--surface-container)' }}>
                  <div
                    className="h-2 rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(4, b.cancelRatePct))}%`,
                      backgroundColor: b.cancelRatePct >= 45 ? 'var(--error)' : 'var(--warning)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <MlGovernanceAndBacktestSection />
    </div>
  );
}

export function PerformanceReportsView({
  analytics,
  onExportCsv,
}: {
  analytics: AnalyticsData;
  onExportCsv: () => void;
}) {
  return (
    <div className="space-y-5">
      <div
        className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div>
          <h3 className="text-sm font-bold">Executive Portfolio Performance Ledger &amp; Channel Breakdown</h3>
          <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
            Authoritative figures derived from {analytics.totalReservations.toLocaleString()} ingested Iconic PMS &amp; Smoobu 2-year reservation records.
          </p>
        </div>
        <button
          onClick={onExportCsv}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
          style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download CSV Report</span>
        </button>
      </div>

      {/* Channel Volume & Revenue Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {analytics.byChannel.map((c) => {
          const tot = c.bookings + c.cancelled;
          const cancelPct = tot > 0 ? ((c.cancelled / tot) * 100).toFixed(1) : '0.0';
          return (
            <div
              key={c.channel}
              className="rounded-xl border p-4 space-y-1"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold" style={{ color: 'var(--primary)' }}>{c.channel}</span>
                <span className="text-[11px] tnum" style={{ color: 'var(--outline)' }}>{c.bookings} active</span>
              </div>
              <div className="text-xl font-bold tnum" style={{ color: 'var(--primary)' }}>{formatGbp(c.revenue)}</div>
              <div className="text-[11px] tnum" style={{ color: 'var(--on-surface-variant)' }}>
                {c.cancelled} cancelled ({cancelPct}% cancel rate)
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          className="lg:col-span-8 rounded-xl border overflow-hidden"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="p-4 border-b" style={{ borderColor: 'var(--card-border)' }}>
            <h3 className="text-sm font-bold">Monthly Portfolio Trajectory</h3>
          </div>
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs">
              <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
                <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                  <th className="p-3">Month</th>
                  <th className="p-3 text-right">Active Bookings</th>
                  <th className="p-3 text-right">Cancelled</th>
                  <th className="p-3 text-right">Cancel %</th>
                  <th className="p-3 text-right">Booked Revenue</th>
                </tr>
              </thead>
              <tbody>
                {analytics.monthlyTrend.map((m) => {
                  const tot = m.bookings + m.cancelled;
                  const pct = tot > 0 ? ((m.cancelled / tot) * 100).toFixed(1) : '0.0';
                  return (
                    <tr key={m.month} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                      <td className="p-3 font-mono font-semibold tnum">{m.month}</td>
                      <td className="p-3 text-right tnum">{m.bookings}</td>
                      <td className="p-3 text-right tnum" style={{ color: 'var(--warning)' }}>{m.cancelled}</td>
                      <td className="p-3 text-right tnum">{pct}%</td>
                      <td className="p-3 text-right tnum font-bold">{formatGbp(m.revenue)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <PortfolioDistributionCard
          totalRevenue={analytics.grossBookedRevenue}
          byChannel={analytics.byChannel}
          byTier={analytics.byTier}
          occupancyNext30Pct={analytics.next30DaysOccupancyPct}
        />
      </div>

      {/* Asset-Level Performance Ledger */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--card-border)' }}>
          <h3 className="text-sm font-bold">Asset-Level Performance Ledger ({analytics.byProperty.length} Properties)</h3>
          <StatusBadge state="Applied" />
        </div>
        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-xs">
            <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
              <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                <th className="p-3">Residence &amp; City</th>
                <th className="p-3 text-right">Active Bookings</th>
                <th className="p-3 text-right">Sold Nights</th>
                <th className="p-3 text-right">Cancelled</th>
                <th className="p-3 text-right">Realized ADR</th>
                <th className="p-3 text-right">30d Pace</th>
                <th className="p-3 text-right">Total Booked Revenue</th>
              </tr>
            </thead>
            <tbody>
              {analytics.byProperty.map((p) => (
                <tr key={p.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                  <td className="p-3 font-medium">
                    <div>{p.name}</div>
                    <div className="text-[10px]" style={{ color: 'var(--outline)' }}>{p.city || 'Cardiff'} · {p.bedrooms} Bed</div>
                  </td>
                  <td className="p-3 text-right tnum">{p.bookings}</td>
                  <td className="p-3 text-right tnum">{p.soldNights}</td>
                  <td className="p-3 text-right tnum" style={{ color: 'var(--warning)' }}>{p.cancellations}</td>
                  <td className="p-3 text-right tnum font-semibold">£{p.adr.toFixed(0)}</td>
                  <td className="p-3 text-right tnum">{p.next30OccupiedNights}/30n</td>
                  <td className="p-3 text-right tnum font-bold">{formatGbp(p.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
