'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Inbox,
  MapPin,
  RefreshCw,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { StatusBadge } from '../StatusBadge';

export interface MlWorkspacePayload {
  providers: Array<{
    provider: string;
    category: string;
    configured: boolean;
    envVar: string;
    status: string;
    note: string;
  }>;
  models: Array<{
    id: string;
    name: string;
    modelFamily: string;
    version: string;
    targetMetric: string;
    trainWindowStart: string;
    trainWindowEnd: string;
    testWindowStart: string;
    testWindowEnd: string;
    sampleCount: number;
    metricsJson: string;
    baselineMetricsJson: string;
    elasticityJson?: string | null;
    elasticityStatus?: string | null;
    deploymentStatus: string;
    notes: string | null;
    createdAt: string;
  }>;
  latestForecast: {
    id: string;
    horizonDays: number;
    scope: string;
    outputsJson: string;
    metricsSummaryJson?: string | null;
    dataCoverageNotes: string | null;
    generatedAt: string;
  } | null;
  eventImpacts: Array<{
    id: string;
    scopeKey: string;
    eventType: string;
    treatedNights: number;
    controlNights: number;
    treatedOccPct: number;
    controlOccPct: number;
    occLiftPctPoints: number;
    treatedAdr: number;
    controlAdr: number;
    adrLiftPct: number;
    evidenceStrength: string;
    recommendedMaxUpliftPct: number;
    confidenceScore: number;
    evaluatedWindow: string;
  }>;
  attractions: Array<{
    id: string;
    name: string;
    category: string;
    city: string;
    capacity: number | null;
    latitude?: number | null;
    longitude?: number | null;
    seasonalRelevance: string;
    isProxySignal: boolean;
    sourceConfidence: number;
  }>;
  relevanceSample: Array<{
    id: string;
    targetType: string;
    haversineKm: number;
    estimatedDriveMinutes: number | null;
    estimatedWalkMinutes: number | null;
    routingSource: string;
    relevanceScore: number;
    property: { name: string; city: string | null; coordinateStatus: string };
    attraction: { name: string; category: string; isProxySignal: boolean } | null;
    event: { name: string; category: string; source: string } | null;
  }>;
  inboxItems: Array<{
    id: string;
    eventId: string;
    eventType: string;
    status: string;
    attempts: number;
    lastError: string | null;
    receivedAt: string;
    processedAt: string | null;
  }>;
  inboxStatusCounts: Record<string, number>;
  featureCount: number;
  missingCoordCount: number;
  featureQualityCounts?: Record<string, number>;
  trainingDatasets?: Array<{
    id: string;
    version: string;
    windowStart: string;
    windowEnd: string;
    bookingRowCount: number;
    dailyGridRowCount: number;
    featureCount: number;
    createdAt: string;
  }>;
  competitorObsCount?: number;
  forecastCount?: number;
  shadowSamples?: Array<{
    id: string;
    stayDate: string;
    baseRate: number;
    recommendedRate: number;
    shadowModelRate: number | null;
    mlBookingProb: number | null;
    mlCancelProb: number | null;
    mlExpectedRevenue: number | null;
    mlModelVersion: string | null;
    lifecycleState: string;
    property: { name: string; code: string };
  }>;
}

async function safeJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Server returned HTTP ${res.status} (non-JSON response)`);
  }
}

export function useMlWorkspaceData() {
  const [data, setData] = useState<MlWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/ml', { cache: 'no-store' });
      const json = await safeJson<{ success?: boolean; data?: MlWorkspacePayload }>(res);
      if (json.success && json.data) setData(json.data);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Unable to load ML workspace');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runMlAction = useCallback(
    async (payload: Record<string, unknown>, label: string) => {
      setBusyAction(String(payload.action));
      setFeedback(null);
      try {
        const res = await fetch('/api/ml', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await safeJson<{ success?: boolean; error?: string }>(res);
        if (!res.ok || !json.success) {
          setFeedback(json.error || `${label} failed (HTTP ${res.status})`);
        } else {
          setFeedback(`${label} completed.`);
          await reload();
        }
      } catch (e) {
        setFeedback(e instanceof Error ? e.message : `${label} failed`);
      } finally {
        setBusyAction(null);
      }
    },
    [reload]
  );

  return { data, loading, busyAction, feedback, runMlAction, reload };
}

export function LiveDemandIntelligenceSection({
  sharedState,
}: {
  sharedState?: ReturnType<typeof useMlWorkspaceData>;
} = {}) {
  const ownState = useMlWorkspaceData();
  const { data, busyAction, feedback, runMlAction } = sharedState || ownState;

  if (!data) return null;

  return (
    <div className="space-y-4">
      <div
        className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div>
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
            <h3 className="text-sm font-bold" style={{ color: 'var(--primary)' }}>
              Live Local Demand Intelligence &amp; Geographic Relevance
            </h3>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            Discovers events &amp; POIs, computes distance/travel-time ML features ({data.featureCount.toLocaleString()} Property×Date feature rows). Never applies fixed blind percentage uplifts.
          </p>
        </div>
        <button
          disabled={Boolean(busyAction)}
          onClick={() => void runMlAction({ action: 'sync_demand_and_features' }, 'Demand & Feature Sync')}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`} />
          <span>Sync Events, POIs &amp; Features</span>
        </button>
      </div>

      {feedback && (
        <div
          className="px-3 py-2 rounded-lg border text-xs"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          {feedback}
        </div>
      )}

      {data.missingCoordCount > 0 && (
        <div
          className="p-3.5 rounded-xl border text-xs flex items-start gap-2.5"
          style={{ backgroundColor: 'var(--warning-bg)', borderColor: 'var(--warning)', color: 'var(--warning)' }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Property Coordinate Gap:</strong> {data.missingCoordCount} properties have `coordinateStatus: Missing`. Distances below use explicit `haversine_proxy` city-centroid approximations until exact PMS coordinates &amp; Google Routes API credentials are supplied.
          </div>
        </div>
      )}

      {/* External Provider Readiness */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {data.providers.map((p) => (
          <div
            key={p.provider}
            className="rounded-xl border p-3.5 space-y-1.5"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
                {p.category}
              </span>
              <StatusBadge state={p.status} />
            </div>
            <div className="text-xs font-bold" style={{ color: 'var(--primary)' }}>{p.provider}</div>
            <div className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>{p.note}</div>
          </div>
        ))}
      </div>

      {/* Geo Distance & Travel-Time Proximity Matrix (Verified Coordinates) */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--card-border)' }}>
          <div>
            <h4 className="text-sm font-bold">Spatial Demand Relevance Links (Verified GPS → Landmark / Venue)</h4>
            <p className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>
              Sorted by composite spatial-scale-confidence weight (`0..1`) used as an ML demand feature — zero fixed rate uplifts applied.
            </p>
          </div>
          <span className="text-[11px] font-semibold tnum" style={{ color: 'var(--tertiary-fixed-dim)' }}>
            Top {data.relevanceSample.length} proximity links
          </span>
        </div>
        <div className="overflow-x-auto max-h-[300px]">
          <table className="w-full text-xs">
            <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
              <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                <th className="p-3">Property</th>
                <th className="p-3">Venue / Event</th>
                <th className="p-3 text-right">Distance</th>
                <th className="p-3 text-right">Drive / Walk</th>
                <th className="p-3">Source</th>
                <th className="p-3 text-right">Feature Score</th>
              </tr>
            </thead>
            <tbody>
              {data.relevanceSample.slice(0, 18).map((link) => (
                <tr key={link.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                  <td className="p-3 font-medium">
                    <div>{link.property.name}</div>
                    <div className="text-[10px]" style={{ color: 'var(--outline)' }}>
                      {link.property.city || 'Cardiff'} · GPS {link.property.coordinateStatus}
                    </div>
                  </td>
                  <td className="p-3">
                    <div>{link.attraction?.name || link.event?.name || 'Local Target'}</div>
                    <div className="text-[10px]" style={{ color: 'var(--outline)' }}>
                      {link.attraction?.category || link.event?.category || link.targetType}
                    </div>
                  </td>
                  <td className="p-3 text-right tnum font-mono">{link.haversineKm.toFixed(2)} km</td>
                  <td className="p-3 text-right tnum">
                    {link.estimatedDriveMinutes ?? '—'}m / {link.estimatedWalkMinutes ?? '—'}m
                  </td>
                  <td className="p-3 text-[11px]" style={{ color: 'var(--outline)' }}>{link.routingSource}</td>
                  <td className="p-3 text-right tnum font-bold" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                    {link.relevanceScore.toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Empirical Event Impact Table + Attractions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          className="lg:col-span-6 rounded-xl border overflow-hidden"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="p-4 border-b" style={{ borderColor: 'var(--card-border)' }}>
            <h4 className="text-sm font-bold">Empirical Event-Impact Evidence (No Fixed Uplift)</h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
                <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                  <th className="p-3">Segment</th>
                  <th className="p-3">Evidence</th>
                  <th className="p-3 text-right">Obs. Occ Δ</th>
                  <th className="p-3 text-right">Obs. ADR Δ</th>
                  <th className="p-3 text-right">Safe Cap</th>
                </tr>
              </thead>
              <tbody>
                {data.eventImpacts.map((ei) => (
                  <tr key={ei.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="p-3 font-medium">
                      <div>{ei.eventType}</div>
                      <div className="text-[10px]" style={{ color: 'var(--outline)' }}>
                        {ei.treatedNights} treated / {ei.controlNights} control nights
                      </div>
                    </td>
                    <td className="p-3">
                      <StatusBadge state={ei.evidenceStrength} />
                    </td>
                    <td className="p-3 text-right tnum">{ei.occLiftPctPoints > 0 ? '+' : ''}{ei.occLiftPctPoints} pts</td>
                    <td className="p-3 text-right tnum">{ei.adrLiftPct > 0 ? '+' : ''}{ei.adrLiftPct}%</td>
                    <td className="p-3 text-right tnum font-bold">{ei.recommendedMaxUpliftPct}%</td>
                  </tr>
                ))}
                {data.eventImpacts.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-4 text-center" style={{ color: 'var(--outline)' }}>
                      Run ML Training &amp; Backtest to compute empirical event-impact estimates.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div
          className="lg:col-span-6 rounded-xl border overflow-hidden"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--card-border)' }}>
            <h4 className="text-sm font-bold">Cardiff &amp; London Venue Catalog ({data.attractions.length})</h4>
            <span className="text-[10px] px-2 py-0.5 rounded-full border" style={{ borderColor: 'var(--card-border)', color: 'var(--outline)' }}>
              Proxy POIs · Not live footfall
            </span>
          </div>
          <div className="overflow-x-auto max-h-[280px]">
            <table className="w-full text-xs">
              <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
                <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                  <th className="p-3">Venue / Landmark</th>
                  <th className="p-3">City</th>
                  <th className="p-3">Category</th>
                  <th className="p-3 text-right">Capacity</th>
                </tr>
              </thead>
              <tbody>
                {data.attractions.map((a) => (
                  <tr key={a.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="p-3 font-medium">{a.name}</td>
                    <td className="p-3">{a.city}</td>
                    <td className="p-3">{a.category}</td>
                    <td className="p-3 text-right tnum">{a.capacity ? a.capacity.toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MlHorizonForecastStrip({
  scenarioFactor = 1.0,
}: {
  scenarioFactor?: number;
}) {
  const { data } = useMlWorkspaceData();
  if (!data?.latestForecast?.outputsJson) return null;

  let horizonOutputs: Array<{
    horizonDays: number;
    predictedOccPct: number;
    occIntervalLowPct: number;
    occIntervalHighPct: number;
    expectedRoomNights: number;
    expectedRevenueGbp: number;
  }> = [];
  try {
    horizonOutputs = JSON.parse(data.latestForecast.outputsJson);
  } catch {}

  if (horizonOutputs.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {horizonOutputs.map((hf) => {
        const occScaled = Math.min(100, Math.max(0, Number((hf.predictedOccPct * scenarioFactor).toFixed(1))));
        const revScaled = Math.round(hf.expectedRevenueGbp * scenarioFactor);
        const nightsScaled = Math.round(hf.expectedRoomNights * scenarioFactor);
        return (
          <div
            key={hf.horizonDays}
            className="rounded-xl border p-4 space-y-1"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
              {hf.horizonDays}-Day Horizon Forecast
            </div>
            <div className="text-xl font-bold tnum" style={{ color: 'var(--primary)' }}>
              £{revScaled.toLocaleString()}
            </div>
            <div className="text-xs tnum" style={{ color: 'var(--tertiary-fixed-dim)' }}>
              {occScaled}% Occ ({hf.occIntervalLowPct}–{hf.occIntervalHighPct}% band)
            </div>
            <div className="text-[11px] tnum" style={{ color: 'var(--on-surface-variant)' }}>
              Est. {nightsScaled.toLocaleString()} portfolio room nights
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MlShadowLabView() {
  const { data, busyAction, feedback, runMlAction } = useMlWorkspaceData();
  if (!data) return null;

  const shadows = data.shadowSamples || [];
  const validFeats = data.featureQualityCounts?.Valid || 0;
  const partialFeats = data.featureQualityCounts?.Partial || 0;
  const avgDiffPct =
    shadows.length > 0
      ? shadows.reduce((acc, s) => {
          const base = s.recommendedRate || 1;
          const diff = s.shadowModelRate != null ? ((s.shadowModelRate - base) / base) * 100 : 0;
          return acc + diff;
        }, 0) / shadows.length
      : 0;

  return (
    <div className="space-y-5">
      {/* Top Action Strip */}
      <div
        className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div>
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
            <h3 className="text-sm font-bold" style={{ color: 'var(--primary)' }}>
              ML Model Registry, Feature Store &amp; Shadow Optimiser Lab
            </h3>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            Dedicated validation workspace across chronological splits, Property×Date features, and shadow rate divergence before promoting any model out of Shadow Mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={Boolean(busyAction)}
            onClick={() => void runMlAction({ action: 'sync_demand_and_features' }, 'Feature Store Refresh')}
            className="px-3 py-2 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 disabled:opacity-50"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Rebuild Feature Store</span>
          </button>
          <button
            disabled={Boolean(busyAction)}
            onClick={() => void runMlAction({ action: 'train_and_backtest' }, 'Full ML Train & Backtest')}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Train &amp; Backtest All Models</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className="px-3 py-2 rounded-lg border text-xs"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          {feedback}
        </div>
      )}

      {/* Governance & Feature Readiness Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}>
          <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>Registered Models</div>
          <div className="text-2xl font-bold tnum mt-1" style={{ color: 'var(--primary)' }}>{data.models.length}</div>
          <div className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            {data.models.filter((m) => m.deploymentStatus === 'Shadow').length} Shadow · {data.models.filter((m) => m.deploymentStatus === 'RolledBack').length} Rolled Back
          </div>
        </div>
        <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}>
          <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>Property×Date Features</div>
          <div className="text-2xl font-bold tnum mt-1" style={{ color: 'var(--primary)' }}>{data.featureCount.toLocaleString()}</div>
          <div className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            {validFeats} Valid · {partialFeats} Partial
          </div>
        </div>
        <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}>
          <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>Avg Shadow vs V1 Delta</div>
          <div className="text-2xl font-bold tnum mt-1" style={{ color: avgDiffPct >= 0 ? 'var(--positive)' : 'var(--warning)' }}>
            {avgDiffPct >= 0 ? '+' : ''}{avgDiffPct.toFixed(1)}%
          </div>
          <div className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            Across {shadows.length} sampled eligible nights
          </div>
        </div>
        <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}>
          <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>Production Gate</div>
          <div className="text-lg font-bold mt-1" style={{ color: 'var(--tertiary-fixed-dim)' }}>Shadow Inspection</div>
          <div className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            Does not alter live OTA rates
          </div>
        </div>
      </div>

      <MlGovernanceAndBacktestSection />

      {/* Live Shadow Divergence Sample Table */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b" style={{ borderColor: 'var(--card-border)' }}>
          <h4 className="text-sm font-bold">Live Shadow Optimiser vs Deterministic V1 Comparison</h4>
          <p className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            Side-by-side nightly evaluation inside property [Floor, Ceiling] and Max Daily Change bounds.
          </p>
        </div>
        <div className="overflow-x-auto max-h-[360px]">
          <table className="w-full text-xs">
            <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
              <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                <th className="p-3">Date</th>
                <th className="p-3">Property</th>
                <th className="p-3 text-right">Base</th>
                <th className="p-3 text-right">V1 Rule Rec</th>
                <th className="p-3 text-right">ML Shadow</th>
                <th className="p-3 text-right">Delta</th>
                <th className="p-3 text-right">P(Book)</th>
                <th className="p-3 text-right">P(Cancel)</th>
                <th className="p-3 text-right">Exp. Net Rev</th>
              </tr>
            </thead>
            <tbody>
              {shadows.map((s) => {
                const diff = s.shadowModelRate != null ? s.shadowModelRate - s.recommendedRate : 0;
                return (
                  <tr key={s.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="p-3 font-mono tnum">{s.stayDate}</td>
                    <td className="p-3 font-medium">{s.property.name}</td>
                    <td className="p-3 text-right tnum" style={{ color: 'var(--outline)' }}>£{s.baseRate}</td>
                    <td className="p-3 text-right tnum font-bold">£{s.recommendedRate}</td>
                    <td className="p-3 text-right tnum font-bold" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                      {s.shadowModelRate != null ? `£${s.shadowModelRate}` : '—'}
                    </td>
                    <td className="p-3 text-right tnum font-semibold" style={{ color: diff >= 0 ? 'var(--positive)' : 'var(--warning)' }}>
                      {diff > 0 ? `+£${diff}` : diff < 0 ? `-£${Math.abs(diff)}` : '£0'}
                    </td>
                    <td className="p-3 text-right tnum">{Math.round((s.mlBookingProb ?? 0) * 100)}%</td>
                    <td className="p-3 text-right tnum">{Math.round((s.mlCancelProb ?? 0) * 100)}%</td>
                    <td className="p-3 text-right tnum font-bold">£{(s.mlExpectedRevenue ?? 0).toFixed(0)}</td>
                  </tr>
                );
              })}
              {shadows.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-5 text-center" style={{ color: 'var(--outline)' }}>
                    Run Re-Pricing Engine after training models to populate live shadow comparisons.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function PriceElasticityAndPropertyForecastSection() {
  const { data } = useMlWorkspaceData();
  if (!data?.latestForecast?.metricsSummaryJson) return null;

  let summary: {
    elasticity?: {
      status: string;
      elasticity: number;
      fallbackUsed: boolean;
      isFallbackAssumption?: boolean;
      usableForOptimisation?: boolean;
      ciLow?: number;
      ciHigh?: number;
      dataQuality?: string;
      sampleCount: number;
      reason: string;
    };
    propertyForecasts?: Array<{
      propertyId: string;
      name: string;
      city: string;
      bedrooms: number;
      predictedOcc30Pct: number;
      predictedAdr30: number;
      expectedNights30: number;
      expectedRevenue30: number;
    }>;
  } = {};
  try {
    summary = JSON.parse(data.latestForecast.metricsSummaryJson);
  } catch {}

  const el = summary.elasticity;
  const propForecasts = summary.propertyForecasts || [];

  return (
    <div className="space-y-4">
      {el && (
        <div
          className="p-4 rounded-xl border flex flex-wrap items-start justify-between gap-3 text-xs"
          style={{
            backgroundColor: el.fallbackUsed ? 'var(--warning-bg)' : 'var(--surface-container-lowest)',
            borderColor: el.fallbackUsed ? 'var(--warning)' : 'var(--card-border)',
          }}
        >
          <div className="space-y-1">
            <div className="font-bold flex items-center gap-2" style={{ color: el.fallbackUsed ? 'var(--warning)' : 'var(--primary)' }}>
              <span>Price Elasticity Estimator ({el.sampleCount.toLocaleString()} deduplicated paired exposures)</span>
              <StatusBadge state={el.fallbackUsed ? 'Weak' : 'Verified'} />
            </div>
            {el.fallbackUsed && (
              <p className="font-semibold" style={{ color: 'var(--warning)' }}>
                Insufficient evidence for reliable elasticity optimisation. Optimiser constrained to conservative ±8% band.
              </p>
            )}
            <p style={{ color: el.fallbackUsed ? 'var(--warning)' : 'var(--on-surface-variant)' }}>
              {el.reason}
              {el.ciLow !== undefined && el.ciHigh !== undefined && !el.fallbackUsed
                ? ` · 95% CI [${el.ciLow}, ${el.ciHigh}] · Quality: ${el.dataQuality || 'Moderate'}`
                : ''}
            </p>
          </div>
          <div className="text-right tnum">
            <div className="text-[10px] uppercase font-bold" style={{ color: 'var(--outline)' }}>
              {el.fallbackUsed ? 'Fallback Assumption' : 'Estimated Elasticity'}
            </div>
            <div className="text-xl font-bold" style={{ color: 'var(--primary)' }}>{el.elasticity}</div>
          </div>
        </div>
      )}

      {propForecasts.length > 0 && (
        <div
          className="rounded-xl border overflow-hidden"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="p-4 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--card-border)' }}>
            <div>
              <h4 className="text-sm font-bold">Property-Level 30-Day ML Forecasts ({propForecasts.length} Properties)</h4>
              <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                Generated from each property&apos;s causal 7d/28d momentum, verified GPS proximity, and active GBDT occupancy/ADR models.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[340px]">
            <table className="w-full text-xs">
              <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
                <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                  <th className="p-3">Property</th>
                  <th className="p-3">City / Tier</th>
                  <th className="p-3 text-right">Pred. 30d Occ</th>
                  <th className="p-3 text-right">Est. Room Nights</th>
                  <th className="p-3 text-right">Pred. ADR</th>
                  <th className="p-3 text-right">Proj. 30d Revenue</th>
                </tr>
              </thead>
              <tbody>
                {propForecasts.map((pf) => (
                  <tr key={pf.propertyId} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="p-3 font-semibold">{pf.name}</td>
                    <td className="p-3" style={{ color: 'var(--on-surface-variant)' }}>{pf.city} · {pf.bedrooms} Bed</td>
                    <td className="p-3 text-right tnum font-semibold">{pf.predictedOcc30Pct}%</td>
                    <td className="p-3 text-right tnum">{pf.expectedNights30}/30n</td>
                    <td className="p-3 text-right tnum">£{pf.predictedAdr30}</td>
                    <td className="p-3 text-right tnum font-bold">£{pf.expectedRevenue30.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function OperatorAuthGovernanceCard({
  onRoleChanged,
}: {
  onRoleChanged?: () => void;
}) {
  const [actor, setActor] = useState<{ userId?: string; name: string; email: string; role: string; authenticated: boolean } | null>(null);
  const [users, setUsers] = useState<Array<{ id: string; email: string; name: string; role: string; isActive?: boolean }>>([]);
  const [devSwitchAllowed, setDevSwitchAllowed] = useState(false);
  const [enforceAuth, setEnforceAuth] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'Admin' | 'RevenueManager' | 'Operator' | 'Viewer'>('Operator');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth', { cache: 'no-store' });
      const json = await safeJson<{
        success?: boolean;
        data?: {
          actor: typeof actor;
          users: typeof users;
          enforceAuth?: boolean;
          devRoleSwitchAllowed?: boolean;
        };
      }>(res);
      if (json.success && json.data) {
        setActor(json.data.actor);
        setUsers(json.data.users || []);
        setEnforceAuth(Boolean(json.data.enforceAuth));
        setDevSwitchAllowed(Boolean(json.data.devRoleSwitchAllowed));
      }
    } catch {}
  }, []);

  useEffect(() => {
    void loadAuth();
  }, [loadAuth]);

  const switchRole = async (role: string) => {
    setBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'switch_role', role }),
      });
      const j = await safeJson<{ success?: boolean; error?: string }>(res);
      if (!j.success) setAuthError(j.error || 'Role switch rejected');
      await loadAuth();
      onRoleChanged?.();
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Role switch rejected');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', email, password }),
      });
      const j = await safeJson<{ success?: boolean; error?: string }>(res);
      if (!j.success) {
        setAuthError(j.error || 'Sign in failed');
      } else {
        setPassword('');
        setAuthNotice('Signed in successfully.');
        await loadAuth();
        onRoleChanged?.();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
      await loadAuth();
      onRoleChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_user',
          name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
        }),
      });
      const j = await safeJson<{ success?: boolean; error?: string }>(res);
      if (!j.success) {
        setAuthError(j.error || 'Failed to create user');
      } else {
        setNewName('');
        setNewEmail('');
        setNewPassword('');
        setAuthNotice(`Created user (${newRole}).`);
        await loadAuth();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateUserRole = async (targetUserId: string, role: string) => {
    setBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_user_role', targetUserId, role }),
      });
      const j = await safeJson<{ success?: boolean; error?: string }>(res);
      if (!j.success) setAuthError(j.error || 'Role update failed');
      else {
        setAuthNotice(`Updated role to ${role}.`);
        await loadAuth();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Role update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserStatus = async (targetUserId: string, isActive: boolean) => {
    setBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_user_status', targetUserId, isActive }),
      });
      const j = await safeJson<{ success?: boolean; error?: string }>(res);
      if (!j.success) setAuthError(j.error || 'Status update failed');
      else {
        setAuthNotice(isActive ? 'User activated.' : 'User deactivated.');
        await loadAuth();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusy(false);
    }
  };

  const isAdmin = actor?.role === 'Admin';

  return (
    <div
      className="rounded-xl border p-4 space-y-4"
      style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold">Roles, Users &amp; Operator Session (RBAC)</h4>
          <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
            Active session: <strong>{actor?.name || 'Unauthenticated'}</strong> ({actor?.role || 'None'}){' '}
            {actor?.authenticated
              ? '· Signed HttpOnly Cookie'
              : enforceAuth
              ? '· Auth Enforced (Fail-Closed)'
              : '· Local Dev Scope'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {devSwitchAllowed &&
            (['Admin', 'RevenueManager', 'Operator', 'Viewer'] as const).map((r) => (
              <button
                key={r}
                disabled={busy}
                onClick={() => void switchRole(r)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border"
                style={{
                  backgroundColor: actor?.role === r ? 'var(--secondary-container)' : 'var(--surface-container-low)',
                  borderColor: actor?.role === r ? 'var(--secondary-container)' : 'var(--card-border)',
                  color: actor?.role === r ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                }}
              >
                {r}
              </button>
            ))}
          <a
            href="/login"
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border"
            style={{
              backgroundColor: 'var(--surface-container-low)',
              borderColor: 'var(--card-border)',
              color: 'var(--on-surface)',
            }}
          >
            Login Page
          </a>
          {actor?.authenticated && (
            <button
              disabled={busy}
              onClick={() => void handleLogout()}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border"
              style={{
                backgroundColor: 'var(--surface-container-low)',
                borderColor: 'var(--card-border)',
                color: 'var(--on-surface)',
              }}
            >
              Sign Out
            </button>
          )}
        </div>
      </div>

      {!actor?.authenticated && (
        <form onSubmit={(e) => void handleLogin(e)} className="flex flex-wrap items-center gap-2">
          <input
            type="email"
            required
            placeholder="Operator email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg text-xs border"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg text-xs border"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          />
          <button
            type="submit"
            disabled={busy}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold"
            style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
          >
            Sign In
          </button>
        </form>
      )}

      {authError && (
        <div className="text-xs font-medium" style={{ color: 'var(--error)' }}>
          {authError}
        </div>
      )}
      {authNotice && (
        <div className="text-xs font-medium" style={{ color: 'var(--positive)' }}>
          {authNotice}
        </div>
      )}

      {/* RBAC Permissions Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
        {[
          { role: 'Admin', desc: 'Full access: manage users/roles, auto-publish, emergency pause, models & PMS sync' },
          { role: 'RevenueManager', desc: 'Run pricing, approve/edit, publish to PMS, rules, auto-publish & ML models' },
          { role: 'Operator', desc: 'Run pricing, approve, reject & edit nightly rates (no PMS publish/ML)' },
          { role: 'Viewer', desc: 'Read-only access across all 8 intelligence workspaces' },
        ].map((item) => (
          <div key={item.role} className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
            <div className="font-bold">{item.role}</div>
            <div className="mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>{item.desc}</div>
          </div>
        ))}
      </div>

      {/* User Directory & Role Assignment */}
      {users.length > 0 && (
        <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--card-border)' }}>
          <table className="w-full text-xs">
            <thead>
              <tr style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
                <th className="text-left py-2 px-3">User</th>
                <th className="text-left py-2 px-3">Email</th>
                <th className="text-left py-2 px-3">Role</th>
                <th className="text-left py-2 px-3">Status</th>
                {isAdmin && <th className="text-right py-2 px-3">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const active = u.isActive !== false;
                return (
                  <tr key={u.id} className="border-t" style={{ borderColor: 'var(--card-border)' }}>
                    <td className="py-2 px-3 font-semibold">{u.name}</td>
                    <td className="py-2 px-3" style={{ color: 'var(--on-surface-variant)' }}>{u.email}</td>
                    <td className="py-2 px-3">
                      {isAdmin ? (
                        <select
                          disabled={busy}
                          value={u.role}
                          onChange={(e) => void handleUpdateUserRole(u.id, e.target.value)}
                          className="px-2 py-1 rounded border text-xs"
                          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                        >
                          <option value="Admin">Admin</option>
                          <option value="RevenueManager">RevenueManager</option>
                          <option value="Operator">Operator</option>
                          <option value="Viewer">Viewer</option>
                        </select>
                      ) : (
                        <span className="font-semibold">{u.role}</span>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <StatusBadge state={active ? 'Active' : 'Rejected'} />
                    </td>
                    {isAdmin && (
                      <td className="py-2 px-3 text-right">
                        <button
                          disabled={busy || u.id === actor?.userId}
                          onClick={() => void handleToggleUserStatus(u.id, !active)}
                          className="px-2.5 py-1 rounded border text-[11px] font-semibold disabled:opacity-45"
                          style={{
                            backgroundColor: 'var(--surface-container-low)',
                            borderColor: 'var(--card-border)',
                          }}
                        >
                          {active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Admin Create User Form */}
      {isAdmin && (
        <form onSubmit={(e) => void handleCreateUser(e)} className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--card-border)' }}>
          <div className="text-xs font-bold">Add Operator / Team Member</div>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input
              type="text"
              required
              placeholder="Full name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Password (min 8 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as typeof newRole)}
              className="px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            >
              <option value="Operator">Operator</option>
              <option value="RevenueManager">RevenueManager</option>
              <option value="Viewer">Viewer</option>
              <option value="Admin">Admin</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold"
              style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
            >
              Create User
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function MlGovernanceAndBacktestSection() {
  const { data, busyAction, feedback, runMlAction } = useMlWorkspaceData();

  if (!data) return null;

  let horizonOutputs: Array<{
    horizonDays: number;
    predictedOccPct: number;
    occIntervalLowPct: number;
    occIntervalHighPct: number;
    expectedRoomNights: number;
    expectedRevenueGbp: number;
  }> = [];
  if (data.latestForecast?.outputsJson) {
    try {
      horizonOutputs = JSON.parse(data.latestForecast.outputsJson);
    } catch {}
  }

  return (
    <div className="space-y-4">
      <div
        className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div>
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
            <h3 className="text-sm font-bold" style={{ color: 'var(--primary)' }}>
              ML Model Registry, Time-Split Backtesting &amp; Shadow Mode
            </h3>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
            Trains chronological 70/15/15 splits against trailing baselines. Models default to <strong>Shadow</strong> mode; roll back cleanly to V1 rules anytime.
          </p>
        </div>
        <button
          disabled={Boolean(busyAction)}
          onClick={() => void runMlAction({ action: 'train_and_backtest' }, 'Chronological ML Training & Backtest')}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>{busyAction === 'train_and_backtest' ? 'Training & Evaluating...' : 'Train & Backtest Models'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className="px-3 py-2 rounded-lg border text-xs"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          {feedback}
        </div>
      )}

      {/* Horizon Forecasts (7, 14, 30, 60d) */}
      {horizonOutputs.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {horizonOutputs.map((hf) => (
            <div
              key={hf.horizonDays}
              className="rounded-xl border p-4 space-y-1"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            >
              <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--outline)' }}>
                {hf.horizonDays}-Day Horizon Forecast
              </div>
              <div className="text-xl font-bold tnum" style={{ color: 'var(--primary)' }}>
                £{hf.expectedRevenueGbp.toLocaleString()}
              </div>
              <div className="text-xs tnum" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                {hf.predictedOccPct}% Occ ({hf.occIntervalLowPct}–{hf.occIntervalHighPct}% band)
              </div>
              <div className="text-[11px] tnum" style={{ color: 'var(--on-surface-variant)' }}>
                Est. {hf.expectedRoomNights.toLocaleString()} portfolio room nights
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Model Version Lineage & Held-Out Metrics */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b" style={{ borderColor: 'var(--card-border)' }}>
          <h4 className="text-sm font-bold">Measured Held-Out Backtest Lineage ({data.models.length} versions)</h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
              <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                <th className="p-3">Model</th>
                <th className="p-3">Train → Test Split</th>
                <th className="p-3 text-right">Samples</th>
                <th className="p-3">Held-Out Test vs Baseline</th>
                <th className="p-3">Mode</th>
                <th className="p-3 text-right">Governance</th>
              </tr>
            </thead>
            <tbody>
              {data.models.map((m) => {
                let met: Record<string, number> = {};
                let baseMet: Record<string, number> = {};
                try {
                  met = JSON.parse(m.metricsJson);
                  baseMet = JSON.parse(m.baselineMetricsJson);
                } catch {}
                const metricSummary =
                  met.mae !== undefined
                    ? `MAE ${met.mae} (base ${baseMet.mae}) · RMSE ${met.rmse}`
                    : `Brier ${met.brierScore} (base ${baseMet.brierScore}) · Acc ${Math.round((met.accuracy || 0) * 100)}%`;

                return (
                  <tr key={m.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="p-3">
                      <div className="font-bold">{m.name}</div>
                      <div className="text-[10px]" style={{ color: 'var(--outline)' }}>
                        {m.modelFamily} · {m.version}
                      </div>
                    </td>
                    <td className="p-3 font-mono text-[11px] tnum">
                      {m.trainWindowStart}..{m.trainWindowEnd} → {m.testWindowStart}..{m.testWindowEnd}
                    </td>
                    <td className="p-3 text-right tnum">{m.sampleCount.toLocaleString()}</td>
                    <td className="p-3 tnum font-medium">{metricSummary}</td>
                    <td className="p-3">
                      <StatusBadge state={m.deploymentStatus} />
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {m.deploymentStatus !== 'Active' && (
                          <button
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              void runMlAction(
                                { action: 'toggle_model_status', modelId: m.id, deploymentStatus: 'Active' },
                                `Started ${m.name} (In-app inference only, no publish)`
                              )
                            }
                            className="px-2 py-1 rounded border text-[11px] font-semibold"
                            style={{ borderColor: 'var(--tertiary-fixed-dim)', color: 'var(--tertiary-fixed-dim)' }}
                          >
                            Start
                          </button>
                        )}
                        <button
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            void runMlAction(
                              {
                                action: 'toggle_model_status',
                                modelId: m.id,
                                deploymentStatus: m.deploymentStatus === 'RolledBack' ? 'Shadow' : 'RolledBack',
                              },
                              m.deploymentStatus === 'RolledBack' ? 'Restore Shadow Mode' : 'Rollback to Rules Fallback'
                            )
                          }
                          className="px-2.5 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1"
                          style={{ borderColor: 'var(--card-border)' }}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{m.deploymentStatus === 'RolledBack' ? 'Shadow' : 'Rollback'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {data.models.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-5 text-center" style={{ color: 'var(--outline)' }}>
                    No trained models persisted yet. Click &ldquo;Train &amp; Backtest Models&rdquo; above to fit chronological baselines on real data.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function PmsInboxCard() {
  const { data, busyAction, runMlAction } = useMlWorkspaceData();
  if (!data) return null;

  return (
    <div
      className="rounded-xl border overflow-hidden"
      style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
    >
      <div className="p-4 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--card-border)' }}>
        <div className="flex items-center gap-2">
          <Inbox className="w-4 h-4" style={{ color: 'var(--secondary)' }} />
          <div>
            <h3 className="text-sm font-bold">Durable PMS Domain Event Inbox (Idempotency &amp; Retry)</h3>
            <p className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>
              Pending: {data.inboxStatusCounts.Pending || 0} · Processed: {data.inboxStatusCounts.Processed || 0} · Failed: {data.inboxStatusCounts.Failed || 0} · DeadLetter: {data.inboxStatusCounts.DeadLetter || 0}
            </p>
          </div>
        </div>
        <button
          disabled={Boolean(busyAction)}
          onClick={() => void runMlAction({ action: 'process_inbox' }, 'Process PMS Event Inbox')}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Process Pending Events</span>
        </button>
      </div>
      <div className="overflow-x-auto max-h-[260px]">
        <table className="w-full text-xs">
          <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
            <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
              <th className="p-3">Event ID</th>
              <th className="p-3">Type</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Attempts</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {data.inboxItems.map((item) => (
              <tr key={item.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                <td className="p-3 font-mono text-[11px]">{item.eventId}</td>
                <td className="p-3">{item.eventType}</td>
                <td className="p-3">
                  <StatusBadge state={item.status} />
                </td>
                <td className="p-3 text-right tnum">{item.attempts}</td>
                <td className="p-3 text-right">
                  {(item.status === 'Failed' || item.status === 'DeadLetter') && (
                    <button
                      onClick={() => void runMlAction({ action: 'replay_inbox_event', inboxId: item.id }, 'Replay Event')}
                      className="px-2 py-0.5 rounded border text-[11px]"
                      style={{ borderColor: 'var(--card-border)' }}
                    >
                      Replay
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {data.inboxItems.length === 0 && (
              <tr>
                <td colSpan={5} className="p-4 text-center" style={{ color: 'var(--outline)' }}>
                  No PMS domain webhook events enqueued yet. Events arriving at POST /api/webhooks/pms appear here.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
