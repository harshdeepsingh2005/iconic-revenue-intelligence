'use client';

import { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { calculateNightlyRecommendation } from '@/lib/pricing-engine/engine';
import { PipelineConfidenceMeter, WaterfallDeltaBar } from '../StatusBadge';

export function RuleSimulatorPanel({
  properties,
  holidays,
}: {
  properties: Array<{
    id: string;
    name: string;
    baseRate: number;
    weekendRate: number | null;
    policy: {
      minFloorRate: number;
      maxCeilingRate: number;
      maxDailyChangePct: number;
      weekendMultiplier: number;
      defaultMinStay: number;
    } | null;
  }>;
  holidays: Array<{ date: string; title: string }>;
}) {
  const [propId, setPropId] = useState(properties[0]?.id || '');
  const prop = properties.find((p) => p.id === propId) || properties[0];

  const [stayDate, setStayDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [baseRate, setBaseRate] = useState<number>(prop?.baseRate ?? 140);
  const [floorRate, setFloorRate] = useState<number>(prop?.policy?.minFloorRate ?? 80);
  const [ceilingRate, setCeilingRate] = useState<number>(prop?.policy?.maxCeilingRate ?? 400);
  const [occPct, setOccPct] = useState<number>(62);
  const [daysUntil, setDaysUntil] = useState<number>(7);
  const [simulatedHoliday, setSimulatedHoliday] = useState<string>('');

  const holidayMatch = useMemo(() => {
    if (simulatedHoliday.trim()) return simulatedHoliday.trim();
    return holidays.find((h) => h.date === stayDate)?.title || null;
  }, [simulatedHoliday, holidays, stayDate]);

  const result = useMemo(
    () =>
      calculateNightlyRecommendation({
        propertyId: prop?.id || 'sim',
        stayDate,
        currency: 'GBP',
        baseRate,
        weekendRate: prop?.weekendRate ?? null,
        currentKnownRate: baseRate,
        defaultMinStay: prop?.policy?.defaultMinStay ?? 2,
        minFloorRate: floorRate,
        maxCeilingRate: ceilingRate,
        maxDailyChangePct: prop?.policy?.maxDailyChangePct ?? 25,
        weekendMultiplier: prop?.policy?.weekendMultiplier ?? 1.2,
        roundingStep: 1,
        excludedDates: [],
        manualOverride: null,
        isOccupiedOrBlocked: false,
        daysUntilStay: daysUntil,
        portfolioOccupancyNext30Pct: occPct,
        holidayTitle: holidayMatch,
        lastIngestionAt: new Date(),
      }),
    [prop, stayDate, baseRate, floorRate, ceilingRate, daysUntil, occPct, holidayMatch]
  );

  return (
    <div
      className="rounded-xl border p-5 space-y-4"
      style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--secondary)' }} />
          <h3 className="text-sm font-bold" style={{ color: 'var(--primary)' }}>
            Interactive V1 Rule Simulator (Dry-Run Only — Zero PMS Mutations)
          </h3>
        </div>
        <select
          aria-label="Simulator property preset"
          value={prop?.id || ''}
          onChange={(e) => {
            const next = properties.find((x) => x.id === e.target.value);
            setPropId(e.target.value);
            if (next) {
              setBaseRate(next.baseRate);
              setFloorRate(next.policy?.minFloorRate ?? Math.round(next.baseRate * 0.6));
              setCeilingRate(next.policy?.maxCeilingRate ?? Math.round(next.baseRate * 2.5));
            }
          }}
          className="h-8 px-2.5 rounded-lg text-xs font-medium border"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} (£{p.baseRate})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1" style={{ color: 'var(--outline)' }}>Stay Date</label>
            <input
              type="date"
              value={stayDate}
              onChange={(e) => setStayDate(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border tnum"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1" style={{ color: 'var(--outline)' }}>Base Rate (£)</label>
            <input
              type="number"
              value={baseRate}
              onChange={(e) => setBaseRate(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 rounded-lg border tnum"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1" style={{ color: 'var(--outline)' }}>Days Until Stay</label>
            <input
              type="number"
              min={0}
              max={365}
              value={daysUntil}
              onChange={(e) => setDaysUntil(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 rounded-lg border tnum"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1" style={{ color: 'var(--outline)' }}>Floor (£)</label>
            <input
              type="number"
              value={floorRate}
              onChange={(e) => setFloorRate(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 rounded-lg border tnum"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1" style={{ color: 'var(--outline)' }}>Ceiling (£)</label>
            <input
              type="number"
              value={ceilingRate}
              onChange={(e) => setCeilingRate(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 rounded-lg border tnum"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1" style={{ color: 'var(--outline)' }}>Portfolio Occ %</label>
            <input
              type="number"
              min={0}
              max={100}
              value={occPct}
              onChange={(e) => setOccPct(Number(e.target.value) || 0)}
              className="w-full h-9 px-2.5 rounded-lg border tnum"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
          </div>
          <div className="col-span-2 sm:col-span-3">
            <label className="block font-semibold mb-1" style={{ color: 'var(--outline)' }}>
              Test UK Bank Holiday / Event Override (optional)
            </label>
            <input
              type="text"
              value={simulatedHoliday}
              onChange={(e) => setSimulatedHoliday(e.target.value)}
              placeholder="Leave blank to auto-detect GOV.UK holiday, or type event name"
              className="w-full h-9 px-2.5 rounded-lg border"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
          </div>
        </div>

        <div
          className="lg:col-span-6 p-4 rounded-xl border space-y-3"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
                Simulated Nightly Output
              </div>
              <div className="text-2xl font-bold font-mono tnum" style={{ color: 'var(--primary)' }}>
                £{result.recommendedRate}{' '}
                <span className="text-xs font-normal" style={{ color: 'var(--on-surface-variant)' }}>
                  (raw £{result.calculatedRate.toFixed(0)} · min {result.minStay}n)
                </span>
              </div>
            </div>
            <PipelineConfidenceMeter score={result.confidenceScore} quality={result.dataQualityStatus} />
          </div>

          <WaterfallDeltaBar
            baseRate={result.baseRate}
            recommendedRate={result.recommendedRate}
            factors={result.factors}
          />

          <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
            {result.explanation}
          </p>
        </div>
      </div>
    </div>
  );
}

