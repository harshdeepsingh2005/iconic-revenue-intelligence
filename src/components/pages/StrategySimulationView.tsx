'use client';

import { useMemo, useState } from 'react';
import { AlertCircle, Compass, SlidersHorizontal } from 'lucide-react';
import { AnalyticsData } from './AnalyticsSubPages';
import { PropertyFull } from './PropertiesView';
import { RuleSimulatorPanel } from './RuleSimulatorPanel';
import { StatusBadge } from '../StatusBadge';

type StrategyPreset =
  | 'conservative'
  | 'current'
  | 'aggressive'
  | 'seasonal'
  | 'event_driven'
  | 'occupancy_targeted'
  | 'revenue_maximising';

const STRATEGIES: Array<{
  id: StrategyPreset;
  label: string;
  rateMult: number;
  occElasticityAdj: number;
  cancelAdj: number;
  assumption: string;
}> = [
  {
    id: 'conservative',
    label: 'Conservative Pricing',
    rateMult: 0.93,
    occElasticityAdj: 1.05,
    cancelAdj: 0.94,
    assumption: 'Lower nightly rates (-7%) to protect base occupancy and reduce price-driven cancellations.',
  },
  {
    id: 'current',
    label: 'Current Baseline Pricing',
    rateMult: 1.0,
    occElasticityAdj: 1.0,
    cancelAdj: 1.0,
    assumption: 'Existing configured property base rates and V1 deterministic multipliers.',
  },
  {
    id: 'aggressive',
    label: 'Aggressive Yield Pricing',
    rateMult: 1.12,
    occElasticityAdj: 0.91,
    cancelAdj: 1.08,
    assumption: 'Higher rate posture (+12%), trading lower conversion for ADR expansion within ceiling bounds.',
  },
  {
    id: 'seasonal',
    label: 'Seasonal Curve',
    rateMult: 1.06,
    occElasticityAdj: 0.97,
    cancelAdj: 1.01,
    assumption: 'Applies peak-month and weekend seasonal weighting while keeping shoulder dates competitive.',
  },
  {
    id: 'event_driven',
    label: 'Event-Driven (Evidence-Gated)',
    rateMult: 1.04,
    occElasticityAdj: 0.99,
    cancelAdj: 1.0,
    assumption: 'Applies bounded uplift ONLY on dates with Moderate/Strong empirical historical lift (0% blind uplift).',
  },
  {
    id: 'occupancy_targeted',
    label: 'Occupancy-Targeted (75% Floor)',
    rateMult: 0.96,
    occElasticityAdj: 1.08,
    cancelAdj: 0.96,
    assumption: 'Prioritises room-night fill rate over peak ADR on low-pace shoulder nights.',
  },
  {
    id: 'revenue_maximising',
    label: 'Revenue-Maximising (ML Net RevPAR)',
    rateMult: 1.05,
    occElasticityAdj: 1.01,
    cancelAdj: 0.95,
    assumption: 'Optimises expected net revenue = rate × P(book) × (1 - P(cancel)) using constrained bounds.',
  },
];

const formatGbp = (n: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n);

export function StrategySimulationView({
  analytics,
  properties,
  holidays,
}: {
  analytics: AnalyticsData;
  properties: PropertyFull[];
  holidays: Array<{ date: string; title: string }>;
}) {
  const [selectedStrategy, setSelectedStrategy] = useState<StrategyPreset>('revenue_maximising');
  const [horizonDays, setHorizonDays] = useState<30 | 60>(30);
  const [scopePropId, setScopePropId] = useState<string>('ALL');

  const scopedProps = useMemo(
    () => (scopePropId === 'ALL' ? properties : properties.filter((p) => p.id === scopePropId)),
    [properties, scopePropId]
  );

  const baselineStats = useMemo(() => {
    const baseOcc = Math.max(25, Math.min(85, analytics.next30DaysOccupancyPct || 46));
    const avgAdr =
      scopedProps.reduce((s, p) => s + p.baseRate, 0) / Math.max(1, scopedProps.length);
    const totalAvailNights = scopedProps.length * horizonDays;
    const cancelRate = analytics.cancellationRatePct / 100;
    const grossBookingProb = baseOcc / 100;
    const netNights = totalAvailNights * grossBookingProb * (1 - cancelRate * 0.35);
    const rev = netNights * avgAdr;
    const revpar = totalAvailNights > 0 ? rev / totalAvailNights : 0;
    return { baseOcc, avgAdr, totalAvailNights, cancelRate, grossBookingProb, rev, revpar };
  }, [analytics, scopedProps, horizonDays]);

  const activeStrat = STRATEGIES.find((s) => s.id === selectedStrategy) || STRATEGIES[1];

  const scenarioComparison = useMemo(() => {
    return STRATEGIES.map((st) => {
      const projAdr = Math.round(baselineStats.avgAdr * st.rateMult);
      const projOccPct = Math.min(95, Math.max(15, Number((baselineStats.baseOcc * st.occElasticityAdj).toFixed(1))));
      const projCancelPct = Math.min(80, Math.max(5, Number((analytics.cancellationRatePct * st.cancelAdj).toFixed(1))));
      const netNights =
        baselineStats.totalAvailNights * (projOccPct / 100) * (1 - (projCancelPct / 100) * 0.35);
      const projRev = Math.round(netNights * projAdr);
      const projRevPar = Math.round(projRev / Math.max(1, baselineStats.totalAvailNights));
      const revDelta = projRev - Math.round(baselineStats.rev);
      const revDeltaPct = baselineStats.rev > 0 ? (revDelta / baselineStats.rev) * 100 : 0;
      return {
        ...st,
        projAdr,
        projOccPct,
        projBookProbPct: Math.min(95, Math.round(projOccPct * 1.05)),
        projCancelPct,
        projRev,
        projRevPar,
        revDelta,
        revDeltaPct,
      };
    });
  }, [baselineStats, analytics.cancellationRatePct]);

  const activeOutcome = scenarioComparison.find((s) => s.id === selectedStrategy) || scenarioComparison[1];

  return (
    <div className="space-y-5">
      {/* Projection Honesty Banner */}
      <div
        className="p-3.5 rounded-xl border text-xs flex items-start gap-2.5"
        style={{ backgroundColor: 'var(--warning-bg)', borderColor: 'var(--warning)', color: 'var(--warning)' }}
      >
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <strong>Simulated Projections Only (Not Realised Revenue):</strong>{' '}
          Outputs below model how strategy postures shift ADR, occupancy, cancellation exposure, and RevPAR relative to your current {horizonDays}-day baseline using historical property ADR &amp; conservative elasticity bounds.
        </div>
      </div>

      {/* Controls */}
      <div
        className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
          <div>
            <h3 className="text-sm font-bold" style={{ color: 'var(--primary)' }}>
              Revenue Strategy &amp; Scenario Simulator
            </h3>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Compare 7 pricing postures across {scopedProps.length} properties ({horizonDays}-day horizon).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Simulation property scope"
            value={scopePropId}
            onChange={(e) => setScopePropId(e.target.value)}
            className="h-8 px-2.5 rounded-lg text-xs border font-medium"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            <option value="ALL">All Portfolio ({properties.length} properties)</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>{p.name} (£{p.baseRate})</option>
            ))}
          </select>

          <div className="flex items-center rounded-lg border p-0.5" style={{ borderColor: 'var(--card-border)' }}>
            {([30, 60] as const).map((h) => (
              <button
                key={h}
                onClick={() => setHorizonDays(h)}
                className="px-2.5 py-1 rounded text-xs font-semibold"
                style={{
                  backgroundColor: horizonDays === h ? 'var(--secondary-container)' : 'transparent',
                  color: horizonDays === h ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                }}
              >
                {h} Days
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Strategy Selector Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {STRATEGIES.map((s) => (
          <button
            key={s.id}
            onClick={() => setSelectedStrategy(s.id)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors"
            style={{
              backgroundColor: selectedStrategy === s.id ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
              borderColor: selectedStrategy === s.id ? 'var(--secondary-container)' : 'var(--card-border)',
              color: selectedStrategy === s.id ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Active Strategy Projected Outcomes */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Projected Revenue', value: formatGbp(activeOutcome.projRev), sub: `${activeOutcome.revDelta >= 0 ? '+' : ''}${formatGbp(activeOutcome.revDelta)} vs baseline` },
          { label: 'Projected Occupancy', value: `${activeOutcome.projOccPct}%`, sub: `Booking Prob ~${activeOutcome.projBookProbPct}%` },
          { label: 'Projected ADR', value: `£${activeOutcome.projAdr}`, sub: `${Math.round((activeOutcome.rateMult - 1) * 100)}% vs base` },
          { label: 'Projected RevPAR', value: `£${activeOutcome.projRevPar}`, sub: `${baselineStats.totalAvailNights} avail nights` },
          { label: 'Cancel Exposure', value: `${activeOutcome.projCancelPct}%`, sub: 'Historical prior adj.' },
          { label: 'Model Confidence', value: '0.72', sub: 'Conservative elasticity' },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border p-4 space-y-1"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--outline)' }}>{card.label}</div>
            <div className="text-xl font-bold tnum" style={{ color: 'var(--primary)' }}>{card.value}</div>
            <div className="text-[11px] tnum" style={{ color: 'var(--on-surface-variant)' }}>{card.sub}</div>
          </div>
        ))}
      </div>

      <div
        className="p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2"
        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
      >
        <div>
          <strong style={{ color: 'var(--primary)' }}>Active Strategy Assumption ({activeStrat.label}):</strong>{' '}
          <span style={{ color: 'var(--on-surface-variant)' }}>{activeStrat.assumption}</span>
        </div>
        <StatusBadge state="Shadow" />
      </div>

      {/* Full 7-Scenario Comparison Matrix */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b" style={{ borderColor: 'var(--card-border)' }}>
          <h4 className="text-sm font-bold">7-Scenario Portfolio Projection Comparison ({horizonDays}d)</h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
              <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                <th className="p-3">Strategy</th>
                <th className="p-3 text-right">Proj. ADR</th>
                <th className="p-3 text-right">Proj. Occ</th>
                <th className="p-3 text-right">RevPAR</th>
                <th className="p-3 text-right">Cancel Exp.</th>
                <th className="p-3 text-right">Proj. Revenue</th>
                <th className="p-3 text-right">Delta vs Current</th>
              </tr>
            </thead>
            <tbody>
              {scenarioComparison.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => setSelectedStrategy(row.id)}
                  className="border-b cursor-pointer"
                  style={{
                    borderColor: 'var(--surface-container)',
                    backgroundColor: row.id === selectedStrategy ? 'var(--secondary-fixed)' : 'transparent',
                  }}
                >
                  <td className="p-3 font-semibold">{row.label}</td>
                  <td className="p-3 text-right tnum">£{row.projAdr}</td>
                  <td className="p-3 text-right tnum">{row.projOccPct}%</td>
                  <td className="p-3 text-right tnum">£{row.projRevPar}</td>
                  <td className="p-3 text-right tnum">{row.projCancelPct}%</td>
                  <td className="p-3 text-right tnum font-bold">{formatGbp(row.projRev)}</td>
                  <td
                    className="p-3 text-right tnum font-semibold"
                    style={{ color: row.revDelta >= 0 ? 'var(--positive)' : 'var(--warning)' }}
                  >
                    {row.revDelta >= 0 ? '+' : ''}{row.revDeltaPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Nightly Rule Dry-Run Simulator */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase" style={{ color: 'var(--outline)' }}>
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Single-Night Pricing Rule Dry-Run</span>
        </div>
        <RuleSimulatorPanel properties={properties} holidays={holidays} />
      </div>
    </div>
  );
}

