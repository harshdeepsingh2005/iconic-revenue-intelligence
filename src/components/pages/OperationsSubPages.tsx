'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Lock,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { PropertyFull } from './PropertiesView';
import { StatusBadge } from '../StatusBadge';
import { OperatorAuthGovernanceCard, PmsInboxCard, useMlWorkspaceData } from './MlLiveDemandPanels';

const RULE_PRECEDENCE = [
  { rank: 1, title: 'Excluded Dates', desc: 'Owner/maintenance blocked or policy-excluded nights never price dynamically.' },
  { rank: 2, title: 'Manual Operator Overrides', desc: 'Explicit property/date overrides take precedence within hard floor & ceiling.' },
  { rank: 3, title: 'Hard Floor & Ceiling Clamps', desc: 'Rates cannot breach per-property minFloorRate / maxCeilingRate guardrails.' },
  { rank: 4, title: 'Max Daily % Change Bound', desc: 'Bounds single-run jump relative to currentKnownRate (default ±25%).' },
  { rank: 5, title: 'Seasonality, DOW & Pace', desc: 'UK hospitality calendar, Friday/Saturday multipliers & 30d occupancy pace.' },
  { rank: 6, title: 'Empirical Event Guard', desc: 'Only uplifts events with Moderate/Strong historical lift; 0% fixed uplift.' },
];

export function PricingRulesView({
  properties,
  onSavePolicy,
  onOpenSimulator,
  busy,
}: {
  properties: PropertyFull[];
  onSavePolicy: (propertyId: string, patch: Record<string, number | boolean | string>) => void;
  onOpenSimulator?: () => void;
  busy: boolean;
}) {
  return (
    <div className="space-y-5">
      {/* Stitch Rule Priority & Guardrails Header */}
      <div
        className="rounded-xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
            <div>
              <h3 className="text-sm font-bold">Deterministic Rule Priority &amp; Guardrail Precedence</h3>
              <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                Evaluated in strict top-down order. ML Shadow Optimiser respects the exact same floor, ceiling, and daily delta bounds.
              </p>
            </div>
          </div>
          {onOpenSimulator && (
            <button
              onClick={onOpenSimulator}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            >
              Simulate Rule Impact
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {RULE_PRECEDENCE.map((r) => (
            <div
              key={r.rank}
              className="p-3 rounded-lg border text-xs space-y-1"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold" style={{ color: 'var(--primary)' }}>
                  P{r.rank} · {r.title}
                </span>
                <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--tertiary-fixed-dim)' }} />
              </div>
              <p className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>{r.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Per-Property Editable Guardrail Matrix */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--card-border)' }}>
          <div>
            <h3 className="text-sm font-bold">Property Pricing Policies, Bounds &amp; Automation Scope</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
              Safe default: automatic channel publishing is OFF until explicitly authorised per property. Edit numeric bounds and blur to save.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
              <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                <th className="p-3">Property</th>
                <th className="p-3 text-right">Base</th>
                <th className="p-3 text-right">Floor (£)</th>
                <th className="p-3 text-right">Ceiling (£)</th>
                <th className="p-3 text-right">Max Daily Δ%</th>
                <th className="p-3 text-right">Wknd Mult</th>
                <th className="p-3 text-right">Min Stay</th>
                <th className="p-3 text-center">Calibrated</th>
                <th className="p-3 text-center">Auto-Publish</th>
              </tr>
            </thead>
            <tbody>
              {properties.map((p) => {
                const pol = p.policy;
                return (
                  <tr key={p.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="p-3 font-medium">
                      <div className="font-bold" style={{ color: 'var(--primary)' }}>{p.name}</div>
                      <div className="text-[11px]" style={{ color: 'var(--outline)' }}>{p.code}</div>
                    </td>
                    <td className="p-3 text-right tnum">£{p.baseRate}</td>
                    <td className="p-3 text-right tnum">
                      <input
                        type="number"
                        defaultValue={pol?.minFloorRate ?? 45}
                        onBlur={(e) => onSavePolicy(p.id, { minFloorRate: Number(e.target.value) })}
                        className="w-20 h-7 px-2 rounded border text-right tnum"
                        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                      />
                    </td>
                    <td className="p-3 text-right tnum">
                      <input
                        type="number"
                        defaultValue={pol?.maxCeilingRate ?? 500}
                        onBlur={(e) => onSavePolicy(p.id, { maxCeilingRate: Number(e.target.value) })}
                        className="w-20 h-7 px-2 rounded border text-right tnum"
                        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                      />
                    </td>
                    <td className="p-3 text-right tnum">
                      <input
                        type="number"
                        defaultValue={pol?.maxDailyChangePct ?? 25}
                        onBlur={(e) => onSavePolicy(p.id, { maxDailyChangePct: Number(e.target.value) })}
                        className="w-16 h-7 px-2 rounded border text-right tnum"
                        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                      />
                    </td>
                    <td className="p-3 text-right tnum">
                      <input
                        type="number"
                        step="0.05"
                        defaultValue={pol?.weekendMultiplier ?? 1.2}
                        onBlur={(e) => onSavePolicy(p.id, { weekendMultiplier: Number(e.target.value) })}
                        className="w-16 h-7 px-2 rounded border text-right tnum"
                        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                      />
                    </td>
                    <td className="p-3 text-right tnum">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        defaultValue={pol?.defaultMinStay ?? 2}
                        onBlur={(e) => onSavePolicy(p.id, { defaultMinStay: Number(e.target.value) })}
                        className="w-14 h-7 px-2 rounded border text-right tnum"
                        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                      />
                    </td>
                    <td className="p-3 text-center">
                      <button
                        disabled={busy}
                        onClick={() => onSavePolicy(p.id, { isCalibrated: !(pol?.isCalibrated ?? false) })}
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                        style={{
                          backgroundColor: pol?.isCalibrated ? 'var(--tertiary-fixed)' : 'var(--surface-container)',
                          borderColor: 'var(--card-border)',
                          color: pol?.isCalibrated ? 'var(--on-tertiary-container)' : 'var(--outline)',
                        }}
                      >
                        {pol?.isCalibrated ? 'Calibrated' : 'Baseline'}
                      </button>
                    </td>
                    <td className="p-3 text-center">
                      <button
                        disabled={busy}
                        onClick={() => onSavePolicy(p.id, { autoPublishEnabled: !(pol?.autoPublishEnabled ?? false) })}
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold border"
                        style={{
                          backgroundColor: pol?.autoPublishEnabled ? 'var(--positive-bg)' : 'var(--surface-container)',
                          borderColor: pol?.autoPublishEnabled ? 'var(--positive)' : 'var(--card-border)',
                          color: pol?.autoPublishEnabled ? 'var(--positive)' : 'var(--on-surface-variant)',
                        }}
                      >
                        {pol?.autoPublishEnabled ? 'Authorised' : 'Disabled'}
                      </button>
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

export function IntegrationsView({
  pmsBridgeConfigured,
  properties,
  totalReservations,
  holidayCount,
  onSyncPmsNow,
  busy,
}: {
  pmsBridgeConfigured: boolean;
  properties: PropertyFull[];
  totalReservations: number;
  holidayCount: number;
  onSyncPmsNow: () => void;
  busy: boolean;
}) {
  const [catFilter, setCatFilter] = useState<'all' | 'pms' | 'demand'>('all');
  const { data: mlData } = useMlWorkspaceData();
  const mappedCount = properties.filter((p) => p.beds24Mapped).length;
  const gpsCount = properties.filter((p) => p.coordinateStatus === 'Verified').length;

  return (
    <div className="space-y-5">
      {/* Category Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['all', 'All Connectors'],
            ['pms', 'PMS & OTA Channels'],
            ['demand', 'Local Demand & ML Feeds'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setCatFilter(id)}
            className="px-3 py-1 rounded-full text-xs font-semibold border"
            style={{
              backgroundColor: catFilter === id ? 'var(--secondary-fixed)' : 'var(--surface-container-lowest)',
              borderColor: catFilter === id ? 'var(--secondary-container)' : 'var(--card-border)',
              color: catFilter === id ? 'var(--on-secondary-fixed)' : 'var(--on-surface-variant)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Core Connector Cards */}
      {(catFilter === 'all' || catFilter === 'pms') && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div
            className="rounded-xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Iconic PMS Two-Way Bridge</h3>
              <StatusBadge state={pmsBridgeConfigured ? 'Verified' : 'NeedsReview'} />
            </div>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Authoritative PMS source of truth (`GET /api/integrations/revenue/snapshot`, `POST /api/webhooks/pms`, `POST /api/integrations/revenue/commands`).
            </p>
            <button
              disabled={busy}
              onClick={onSyncPmsNow}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync Live PMS Snapshot</span>
            </button>
          </div>

          <div
            className="rounded-xl border p-5 space-y-2.5"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Smoobu 2-Year History Export</h3>
              <StatusBadge state="Verified" />
            </div>
            <ul className="text-xs space-y-1 tnum" style={{ color: 'var(--on-surface-variant)' }}>
              <li>• <strong>Verified GPS Coords:</strong> {gpsCount}/{properties.length} properties</li>
              <li>• <strong>Reservations Ingested:</strong> {totalReservations.toLocaleString()} records</li>
              <li>• <strong>UK Bank Holidays:</strong> {holidayCount} dates</li>
            </ul>
          </div>

          <div
            className="rounded-xl border p-5 space-y-2.5"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Beds24 Channel Engine (via PMS)</h3>
              <StatusBadge state={mappedCount === properties.length && properties.length > 0 ? 'Verified' : 'NeedsReview'} />
            </div>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              PriceLabs remains active in `pms-app` as transitional infra until cutover. Configure `beds24_config` mappings in PMS before production dispatch (`{mappedCount}/{properties.length}` mapped).
            </p>
          </div>
        </div>
      )}

      {(catFilter === 'all' || catFilter === 'demand') && mlData && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {mlData.providers.map((p) => (
            <div
              key={p.provider}
              className="rounded-xl border p-4 space-y-1.5"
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
      )}

      <PmsInboxCard />

      {/* 23 Property Beds24 Mapping & Coordinate Audit */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="p-4 border-b" style={{ borderColor: 'var(--card-border)' }}>
          <h3 className="text-sm font-bold">
            PMS ↔ Beds24 Mapping &amp; GPS Verification ({mappedCount}/{properties.length} Beds24 · {gpsCount}/{properties.length} GPS)
          </h3>
        </div>
        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-xs">
            <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
              <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                <th className="p-3">Property</th>
                <th className="p-3">PMS ID</th>
                <th className="p-3">GPS Status</th>
                <th className="p-3">Beds24 Status</th>
                <th className="p-3">Auto-Publish Policy</th>
              </tr>
            </thead>
            <tbody>
              {properties.map((p) => (
                <tr key={p.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                  <td className="p-3 font-medium">{p.name}</td>
                  <td className="p-3 font-mono text-[11px]" style={{ color: 'var(--outline)' }}>{p.id}</td>
                  <td className="p-3"><StatusBadge state={p.coordinateStatus || 'Missing'} /></td>
                  <td className="p-3"><StatusBadge state={p.beds24Mapped ? 'Verified' : 'NeedsReview'} /></td>
                  <td className="p-3 text-[11px]">
                    {p.policy?.autoPublishEnabled ? 'Authorised' : 'Manual Approval Only'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function PublishingAndAuditView({
  jobs,
  auditEvents,
  onRollback,
  busy,
}: {
  jobs: Array<{
    id: string;
    propertyId: string;
    stayDate: string;
    commandType: string;
    intendedRate: number;
    status: string;
    pmsStatus: string | null;
    channelStatus: string | null;
    errorMessage: string | null;
    rollbackPayloadJson: string | null;
    createdAt: string;
    property: { name: string; code: string };
  }>;
  auditEvents: Array<{
    id: string;
    actor: string;
    action: string;
    scopeType: string;
    scopeId: string;
    previousValue: string | null;
    newValue: string | null;
    createdAt: string;
  }>;
  onRollback: (jobId: string, propName: string, stayDate: string) => void;
  busy: boolean;
}) {
  const [jobFilter, setJobFilter] = useState<string>('ALL');
  const filteredJobs = jobs.filter((j) => jobFilter === 'ALL' || j.status === jobFilter);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div
        className="rounded-xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Publishing Jobs &amp; Rollback ({filteredJobs.length})</h3>
          <select
            aria-label="Filter publishing jobs"
            value={jobFilter}
            onChange={(e) => setJobFilter(e.target.value)}
            className="h-7 px-2 rounded border text-xs"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            <option value="ALL">All Statuses</option>
            <option value="Queued">Queued</option>
            <option value="Submitted">Submitted</option>
            <option value="Verified">Verified</option>
            <option value="Failed">Failed</option>
          </select>
        </div>
        {filteredJobs.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
            No publishing jobs match this status filter.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: 'var(--card-border)', color: 'var(--outline)' }}>
                  <th className="py-2">Property / Date</th>
                  <th className="py-2 text-right">Rate</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Rollback</th>
                </tr>
              </thead>
              <tbody>
                {filteredJobs.map((job) => (
                  <tr key={job.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="py-2">
                      <div className="font-medium">{job.property.name}</div>
                      <div className="tnum text-[11px]" style={{ color: 'var(--outline)' }}>
                        {job.stayDate} · {job.commandType}
                      </div>
                    </td>
                    <td className="py-2 text-right tnum font-semibold">£{job.intendedRate}</td>
                    <td className="py-2"><StatusBadge state={job.status} /></td>
                    <td className="py-2 text-right">
                      {job.rollbackPayloadJson && job.commandType === 'APPLY_RATES' ? (
                        <button
                          disabled={busy}
                          onClick={() => onRollback(job.id, job.property.name, job.stayDate)}
                          className="px-2 py-1 rounded border text-[11px] inline-flex items-center gap-1 disabled:opacity-40"
                          style={{ borderColor: 'var(--card-border)' }}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Revert</span>
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div
        className="rounded-xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <h3 className="text-sm font-bold">Immutable Audit Trail (Recent 40)</h3>
        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: 'var(--card-border)', color: 'var(--outline)' }}>
                <th className="py-2">Time</th>
                <th className="py-2">Actor</th>
                <th className="py-2">Action</th>
                <th className="py-2">Transition</th>
              </tr>
            </thead>
            <tbody>
              {auditEvents.map((ev) => (
                <tr key={ev.id} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                  <td className="py-2 tnum whitespace-nowrap" style={{ color: 'var(--outline)' }}>
                    {new Date(ev.createdAt).toLocaleString('en-GB')}
                  </td>
                  <td className="py-2 font-mono text-[11px]">{ev.actor}</td>
                  <td className="py-2 font-semibold">{ev.action}</td>
                  <td className="py-2 text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>
                    {ev.previousValue || ev.newValue ? `${ev.previousValue || '—'} → ${ev.newValue || '—'}` : ev.scopeId}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function WorkspaceSettingsView({
  properties,
  emergencyPause,
  pmsBridgeConfigured,
  onToggleEmergencyPause,
  onOpenMlLab,
  busy,
}: {
  properties: PropertyFull[];
  emergencyPause: boolean;
  pmsBridgeConfigured: boolean;
  onToggleEmergencyPause: () => void;
  onOpenMlLab: () => void;
  busy: boolean;
}) {
  const [tab, setTab] = useState<'rbac' | 'general' | 'safety'>('rbac');
  const { data: mlData } = useMlWorkspaceData();
  const autoEnabledCount = properties.filter((p) => p.policy?.autoPublishEnabled).length;
  const [orgName, setOrgName] = useState('Iconic Spaces Cardiff Ltd.');
  const [orgTimezone, setOrgTimezone] = useState('Europe/London');
  const [orgCurrency, setOrgCurrency] = useState('GBP');
  const [orgAutoPublish, setOrgAutoPublish] = useState(false);
  const [orgSaving, setOrgSaving] = useState(false);
  const [orgMsg, setOrgMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveOrgSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrgSaving(true);
    setOrgMsg(null);
    try {
      const res = await fetch('/api/rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'organisation_settings',
          orgName,
          timezone: orgTimezone,
          currency: orgCurrency,
          autoPublishEnabled: orgAutoPublish,
        }),
      });
      const text = await res.text();
      let json: { success?: boolean; error?: string };
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(`Server returned HTTP ${res.status}`);
      }
      if (!json.success) {
        setOrgMsg({ kind: 'err', text: json.error || 'Failed to save organisation settings' });
      } else {
        setOrgMsg({ kind: 'ok', text: 'Organisation settings saved.' });
      }
    } catch {
      setOrgMsg({ kind: 'err', text: 'Network error while saving settings.' });
    } finally {
      setOrgSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['rbac', 'Roles, Users & Access'],
            ['general', 'Organisation Settings'],
            ['safety', 'Safety, ML & Automation'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border"
            style={{
              backgroundColor: tab === id ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
              borderColor: tab === id ? 'var(--secondary-container)' : 'var(--card-border)',
              color: tab === id ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={(e) => void handleSaveOrgSettings(e)}
            className="rounded-xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
                <h3 className="text-sm font-bold">Organisation Settings &amp; Publishing Gate</h3>
              </div>
              <StatusBadge state={orgAutoPublish ? 'Active' : 'Shadow'} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <label className="block text-[10px] font-bold uppercase mb-1" style={{ color: 'var(--outline)' }}>Organisation Name</label>
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs"
                  style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase mb-1" style={{ color: 'var(--outline)' }}>Timezone</label>
                <input
                  type="text"
                  required
                  value={orgTimezone}
                  onChange={(e) => setOrgTimezone(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs"
                  style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase mb-1" style={{ color: 'var(--outline)' }}>Currency</label>
                <input
                  type="text"
                  required
                  maxLength={3}
                  value={orgCurrency}
                  onChange={(e) => setOrgCurrency(e.target.value.toUpperCase())}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono"
                  style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                />
              </div>
              <div className="flex items-center gap-2 pt-4">
                <input
                  id="org-autopublish"
                  type="checkbox"
                  checked={orgAutoPublish}
                  onChange={(e) => setOrgAutoPublish(e.target.checked)}
                />
                <label htmlFor="org-autopublish" className="text-xs font-semibold">
                  Organisation Auto-Publish Authorisation
                </label>
              </div>
            </div>
            {orgMsg && (
              <div className="text-xs font-semibold" style={{ color: orgMsg.kind === 'ok' ? 'var(--positive)' : 'var(--error)' }}>
                {orgMsg.text}
              </div>
            )}
            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] tnum" style={{ color: 'var(--on-surface-variant)' }}>
                {properties.length} properties · {properties.filter((p) => p.coordinateStatus === 'Verified').length}/{properties.length} GPS verified
              </span>
              <button
                type="submit"
                disabled={orgSaving}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
              >
                {orgSaving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>

          <div
            className="rounded-xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <h3 className="text-sm font-bold">Source-of-Truth &amp; Transition Status</h3>
            <ul className="text-xs space-y-2" style={{ color: 'var(--on-surface-variant)' }}>
              <li>• <strong>Primary Operational PMS:</strong> Iconic PMS (`pms-app`) — all OTA/Beds24 rate dispatches go strictly through PMS.</li>
              <li>• <strong>Transitional Infra:</strong> PriceLabs remains active inside `pms-app` until Revenue Intelligence calibration &amp; Beds24 mappings pass verification.</li>
              <li>• <strong>PMS HTTP/Webhook Bridge:</strong> {pmsBridgeConfigured ? 'Configured in .env' : 'Awaiting PMS_BASE_URL / PMS_API_SECRET for runtime push'}</li>
            </ul>
          </div>
        </div>
      )}

      {tab === 'safety' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" style={{ color: 'var(--tertiary-fixed-dim)' }} />
                <h3 className="text-sm font-bold">Publishing Kill Switch &amp; Auto-Publish Scope</h3>
              </div>
              <StatusBadge state={emergencyPause ? 'Failed' : 'Verified'} />
            </div>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              <strong>Auto-Publish Enabled:</strong> {autoEnabledCount}/{properties.length} properties. Safe non-negotiable default stays OFF until Beds24 mappings, floor/ceiling policies, and shadow validation pass.
            </p>
            <button
              disabled={busy}
              onClick={onToggleEmergencyPause}
              className="px-4 py-2 rounded-lg text-xs font-semibold border"
              style={{
                backgroundColor: emergencyPause ? 'var(--error-container)' : 'var(--surface-container-low)',
                borderColor: emergencyPause ? 'var(--error)' : 'var(--card-border)',
                color: emergencyPause ? 'var(--on-error-container)' : 'var(--primary)',
              }}
            >
              {emergencyPause ? 'Clear Global Emergency Pause' : 'Activate Global Emergency Pause'}
            </button>
          </div>

          <div
            className="rounded-xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4" style={{ color: 'var(--secondary)' }} />
                <h3 className="text-sm font-bold">ML Shadow Governance &amp; Fallback</h3>
              </div>
              <StatusBadge state="Shadow" />
            </div>
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              {mlData ? `${mlData.models.length} model versions registered (${mlData.featureCount} Property×Date features).` : 'Loading ML state...'}{' '}
              Any model degradation rolls back instantly to the deterministic V1 rules baseline.
            </p>
            <button
              onClick={onOpenMlLab}
              className="px-4 py-2 rounded-lg text-xs font-semibold"
              style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
            >
              Open ML Models &amp; Shadow Lab
            </button>
          </div>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="space-y-4">
          <OperatorAuthGovernanceCard />
          <div
            className="rounded-xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4" style={{ color: 'var(--warning)' }} />
            <h3 className="text-sm font-bold">Pre-Production Release Gates &amp; Operator Access</h3>
          </div>
          <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
            Honest posture check before multi-user deployment outside local localhost:
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead style={{ backgroundColor: 'var(--surface-container-low)', color: 'var(--outline)' }}>
                <tr className="text-left border-b" style={{ borderColor: 'var(--card-border)' }}>
                  <th className="p-3">Control Gate</th>
                  <th className="p-3">Current Status</th>
                  <th className="p-3">Verification Detail</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Operator Auth & RBAC', 'Verified', 'Signed HttpOnly HMAC session cookie, PBKDF2-SHA512 hashing, CSRF checks & 4-role RBAC active.'],
                  ['Live Beds24 Property Mappings', 'NeedsReview', `${properties.filter((p) => p.beds24Mapped).length}/${properties.length} properties mapped in runtime bridge.`],
                  ['Verified Property Coordinates', 'Verified', '23/23 property GPS coordinates imported from smoobu_export_2_years.'],
                  ['ML Shadow & Backtesting', 'Shadow', 'Chronological 70/15/15 validation active; never pushes OTA rates automatically.'],
                  ['Emergency Pause & Audit', 'Verified', 'Global pause toggle, idempotent commands & immutable AuditEvent log operational.'],
                ].map(([gate, state, detail]) => (
                  <tr key={gate} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                    <td className="p-3 font-medium">{gate}</td>
                    <td className="p-3"><StatusBadge state={state} /></td>
                    <td className="p-3" style={{ color: 'var(--on-surface-variant)' }}>{detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
