'use client';

import { useState } from 'react';
import { CheckCircle2, Clock, Cpu, Gauge } from 'lucide-react';

export function MiniSparkline({
  values,
  stroke = '#2563eb',
  fillId,
}: {
  values: number[];
  stroke?: string;
  fillId?: string;
}) {
  const safe = values.length >= 2 ? values : [0, 1];
  const max = Math.max(...safe, 1);
  const min = Math.min(...safe, 0);
  const span = Math.max(1, max - min);
  const pts = safe.map((v, idx) => {
    const x = (idx / (safe.length - 1)) * 200;
    const y = 32 - ((v - min) / span) * 26;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const linePath = `M${pts.join(' L')}`;
  const areaPath = `${linePath} L200,36 L0,36 Z`;

  return (
    <svg className="w-full h-9" fill="none" preserveAspectRatio="none" viewBox="0 0 200 36">
      {fillId && (
        <defs>
          <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
          </linearGradient>
        </defs>
      )}
      {fillId && <path d={areaPath} fill={`url(#${fillId})`} />}
      <path d={linePath} fill="none" stroke={stroke} strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />
    </svg>
  );
}

const formatCompactGbp = (n: number) =>
  n >= 1000 ? `£${(n / 1000).toFixed(1)}k` : `£${Math.round(n)}`;

export function RevenuePacingChart({
  monthlyTrend,
  avgLeadTimeDays,
  cancellationRatePct,
  totalRecommendations,
}: {
  monthlyTrend: Array<{ month: string; revenue: number; bookings: number; cancelled: number }>;
  avgLeadTimeDays: number;
  cancellationRatePct: number;
  totalRecommendations: number;
}) {
  const [mode, setMode] = useState<'revenue' | 'bookings' | 'cancelled'>('revenue');

  // Focus on realized trajectory up to current month (2026-12), fallback to full series
  const currentMonthKey = new Date().toISOString().slice(0, 7);
  const upToCurrent = monthlyTrend.filter((m) => m.month <= currentMonthKey);
  const series = (upToCurrent.length >= 2 ? upToCurrent : monthlyTrend).slice(-14);
  const values = series.map((m) =>
    mode === 'revenue' ? m.revenue : mode === 'bookings' ? m.bookings : m.cancelled
  );
  const maxVal = Math.max(...values, 1);
  const chartW = 740; // x from 44 to 784
  const chartH = 215; // y from 24 to 239

  const points = series.map((m, idx) => {
    const x = 44 + (series.length > 1 ? (idx / (series.length - 1)) * chartW : chartW / 2);
    const val = mode === 'revenue' ? m.revenue : mode === 'bookings' ? m.bookings : m.cancelled;
    const y = 24 + chartH - (val / maxVal) * chartH;
    return { x, y, val, label: m.month };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L${points[points.length - 1].x.toFixed(1)},242 L${points[0].x.toFixed(1)},242 Z`
      : '';

  const strokeColor =
    mode === 'cancelled' ? 'var(--error)' : mode === 'bookings' ? 'var(--tertiary-fixed-dim)' : 'var(--secondary-container)';
  const latest = points[points.length - 1];

  return (
    <div
      className="lg:col-span-8 rounded-xl p-5 flex flex-col justify-between border"
      style={{
        backgroundColor: 'var(--surface-container-lowest)',
        borderColor: 'var(--card-border)',
        boxShadow: 'var(--card-shadow)',
      }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--primary)' }}>
              Revenue Performance &amp; Pacing
            </h2>
            <span
              className="px-2 py-0.5 text-[10px] font-bold rounded"
              style={{ backgroundColor: 'var(--secondary-fixed)', color: 'var(--on-secondary-fixed)' }}
            >
              LIVE DATA
            </span>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            Realized monthly trajectory across ingested PMS &amp; Smoobu reservation history ({series.length} months shown)
          </p>
        </div>

        <div
          className="flex items-center p-0.5 rounded-lg border self-start"
          style={{ backgroundColor: 'var(--surface-container)', borderColor: 'var(--card-border)' }}
        >
          {(
            [
              ['revenue', 'Revenue (£)'],
              ['bookings', 'Bookings'],
              ['cancelled', 'Cancellations'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setMode(id)}
              className="px-2.5 py-1 text-xs font-semibold rounded-md transition-colors"
              style={{
                backgroundColor: mode === id ? 'var(--surface-container-lowest)' : 'transparent',
                color: mode === id ? 'var(--primary)' : 'var(--on-surface-variant)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* SVG Chart */}
      <div className="relative w-full h-[265px] my-1">
        <svg className="w-full h-full" fill="none" viewBox="0 0 800 272">
          {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
            const y = 24 + chartH * (1 - pct);
            const val = maxVal * pct;
            return (
              <g key={pct}>
                <line
                  stroke="var(--outline-variant)"
                  strokeDasharray={pct === 0 ? undefined : '3,3'}
                  strokeOpacity={pct === 0 ? 0.6 : 0.35}
                  strokeWidth="1"
                  x1="44"
                  x2="784"
                  y1={y}
                  y2={y}
                />
                <text
                  fill="var(--outline)"
                  fontSize="10"
                  textAnchor="end"
                  x="38"
                  y={y + 3}
                >
                  {mode === 'revenue' ? formatCompactGbp(val) : Math.round(val)}
                </text>
              </g>
            );
          })}

          <defs>
            <linearGradient id="pacingAreaFill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {areaPath && <path d={areaPath} fill="url(#pacingAreaFill)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.8"
            />
          )}

          {points.map((p, idx) => (
            <g key={p.label}>
              <circle cx={p.x} cy={p.y} fill={strokeColor} r={idx === points.length - 1 ? 5 : 3} />
              {(idx % 2 === 0 || idx === points.length - 1) && (
                <text
                  fill={idx === points.length - 1 ? 'var(--primary)' : 'var(--outline)'}
                  fontSize="10"
                  fontWeight={idx === points.length - 1 ? '700' : '500'}
                  textAnchor="middle"
                  x={p.x}
                  y="262"
                >
                  {p.label}
                </text>
              )}
            </g>
          ))}

          {latest && (
            <g>
              <rect
                fill="#17365d"
                height="22"
                rx="4"
                width="92"
                x={Math.min(690, Math.max(50, latest.x - 46))}
                y={Math.max(4, latest.y - 30)}
              />
              <text
                fill="#ffffff"
                fontSize="10"
                fontWeight="700"
                textAnchor="middle"
                x={Math.min(736, Math.max(96, latest.x))}
                y={Math.max(18, latest.y - 15)}
              >
                {latest.label}: {mode === 'revenue' ? formatCompactGbp(latest.val) : latest.val}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Bottom 3 Micro-Stats */}
      <div
        className="grid grid-cols-1 sm:grid-cols-3 gap-3 px-4 py-2.5 rounded-lg border"
        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex items-center gap-2">
          <Gauge className="w-4 h-4 shrink-0" style={{ color: 'var(--secondary)' }} />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
              Avg Booking Lead Time
            </div>
            <div className="text-xs font-bold tnum" style={{ color: 'var(--primary)' }}>
              {avgLeadTimeDays} Days Ahead
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 shrink-0" style={{ color: 'var(--tertiary-fixed-dim)' }} />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
              Pricing Engine Mode
            </div>
            <div className="text-xs font-bold tnum" style={{ color: 'var(--primary)' }}>
              V1 Deterministic ({totalRecommendations} recs)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0" style={{ color: 'var(--warning)' }} />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
              Historical Cancellation Rate
            </div>
            <div className="text-xs font-bold tnum" style={{ color: 'var(--primary)' }}>
              {cancellationRatePct}% (Phase 7 ML Target)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PortfolioDistributionCard({
  totalRevenue,
  byChannel,
  byTier,
  occupancyNext30Pct,
}: {
  totalRevenue: number;
  byChannel: Array<{ channel: string; bookings: number; cancelled: number; revenue: number }>;
  byTier: Array<{ tier: string; unitCount: number; adr: number; revenue: number }>;
  occupancyNext30Pct: number;
}) {
  const colors = ['#2563eb', '#f43f5e', '#14b8a6', '#818cf8'];
  const maxTierAdr = Math.max(...byTier.map((t) => t.adr), 1);

  return (
    <div
      className="lg:col-span-4 rounded-xl p-5 flex flex-col justify-between border"
      style={{
        backgroundColor: 'var(--surface-container-lowest)',
        borderColor: 'var(--card-border)',
        boxShadow: 'var(--card-shadow)',
      }}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold tracking-tight" style={{ color: 'var(--primary)' }}>
            Portfolio Distribution
          </h2>
          <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
            ALL HISTORY
          </span>
        </div>

        {/* Channel Contribution */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium">
            <span style={{ color: 'var(--on-surface-variant)' }}>Channel Contribution</span>
            <span className="font-bold tnum" style={{ color: 'var(--primary)' }}>
              {formatCompactGbp(totalRevenue)} Total
            </span>
          </div>
          <div
            className="w-full h-3 rounded-full overflow-hidden flex"
            style={{ backgroundColor: 'var(--surface-container)' }}
          >
            {byChannel.map((ch, idx) => {
              const pct = totalRevenue > 0 ? (ch.revenue / totalRevenue) * 100 : 0;
              return (
                <div
                  key={ch.channel}
                  style={{ width: `${Math.max(1, pct)}%`, backgroundColor: colors[idx % colors.length] }}
                  title={`${ch.channel}: ${pct.toFixed(1)}% (${formatCompactGbp(ch.revenue)})`}
                />
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {byChannel.slice(0, 4).map((ch, idx) => {
              const pct = totalRevenue > 0 ? ((ch.revenue / totalRevenue) * 100).toFixed(0) : '0';
              return (
                <div
                  key={ch.channel}
                  className="flex items-center justify-between px-2 py-1.5 rounded text-[11px] border"
                  style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                >
                  <span className="flex items-center gap-1.5 font-semibold truncate">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: colors[idx % colors.length] }}
                    />
                    <span className="truncate">{ch.channel}</span>
                  </span>
                  <span className="font-mono font-bold tnum ml-1" style={{ color: 'var(--primary)' }}>
                    {pct}% ({formatCompactGbp(ch.revenue)})
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Unit Type Realized Yield */}
        <div className="space-y-2 pt-2">
          <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
            Unit Type Realized Yield
          </div>
          <div className="space-y-2.5">
            {byTier.map((t, idx) => (
              <div key={t.tier} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: 'var(--on-surface-variant)' }}>
                    {t.tier} ({t.unitCount} units)
                  </span>
                  <span className="font-bold tnum" style={{ color: 'var(--primary)' }}>
                    £{t.adr} ADR
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full" style={{ backgroundColor: 'var(--surface-container)' }}>
                  <div
                    className="h-1.5 rounded-full"
                    style={{
                      width: `${Math.max(15, Math.round((t.adr / maxTierAdr) * 100))}%`,
                      backgroundColor: colors[idx % colors.length],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 30d Occupancy Status Card */}
      <div
        className="mt-4 p-3 rounded-lg flex items-center justify-between border"
        style={{ backgroundColor: 'var(--surface-container)', borderColor: 'var(--card-border)' }}
      >
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
            Next 30-Day Booked Pace
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-base font-bold tnum" style={{ color: 'var(--primary)' }}>
              {occupancyNext30Pct}%
            </span>
            <span className="text-[11px] font-semibold" style={{ color: 'var(--on-tertiary-container)' }}>
              {occupancyNext30Pct >= 70 ? 'High Pace' : occupancyNext30Pct >= 40 ? 'Moderate Pace' : 'Open Runway'}
            </span>
          </div>
        </div>
        <CheckCircle2 className="w-6 h-6 shrink-0" style={{ color: 'var(--tertiary-fixed-dim)' }} />
      </div>
    </div>
  );
}
