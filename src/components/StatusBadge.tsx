'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  HelpCircle,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';

export function StatusBadge({ state }: { state: string }) {
  const s = state || 'Unknown';
  let color = 'var(--secondary)';
  let bg = 'var(--secondary-fixed)';
  let border = 'transparent';
  let Icon = Clock;

  if (s === 'Verified' || s === 'Applied' || s === 'Optimised' || s === 'Active' || s === 'Strong' || s === 'Processed') {
    color = 'var(--on-tertiary-container)';
    bg = 'var(--tertiary-fixed)';
    Icon = CheckCircle2;
  } else if (s === 'Approved' || s === 'Accepted' || s === 'High Demand' || s === 'Shadow' || s === 'Moderate') {
    color = 'var(--on-secondary-fixed)';
    bg = 'var(--secondary-fixed)';
    Icon = CheckCircle2;
  } else if (s === 'EditedAndApproved') {
    color = 'var(--on-secondary-fixed)';
    bg = 'var(--secondary-fixed)';
    Icon = Edit3;
  } else if (s === 'Submitted' || s === 'Queued' || s === 'ProxyFallback' || s === 'Pending') {
    color = 'var(--secondary)';
    bg = 'var(--surface-container)';
    Icon = Send;
  } else if (s === 'NeedsReview' || s === 'Recommended' || s === 'Stale' || s === 'Review Required' || s === 'Weak' || s === 'MissingCredential') {
    color = 'var(--warning)';
    bg = 'var(--warning-bg)';
    Icon = AlertTriangle;
  } else if (s === 'Failed' || s === 'VerificationMismatch' || s === 'Rejected' || s === 'RolledBack' || s === 'DeadLetter' || s === 'InsufficientData') {
    color = 'var(--on-error-container)';
    bg = 'var(--error-container)';
    Icon = s === 'Rejected' || s === 'RolledBack' ? XCircle : ShieldAlert;
  } else if (s === 'Unknown') {
    color = 'var(--on-surface-variant)';
    bg = 'var(--surface-container)';
    Icon = HelpCircle;
  }

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap tracking-wide"
      style={{ color, backgroundColor: bg, border: `1px solid ${border}` }}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{s}</span>
    </span>
  );
}

export function PipelineConfidenceMeter({
  score,
  quality,
}: {
  score: number;
  quality: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(score * 100)));
  const barColor =
    quality !== 'Valid' || pct < 60
      ? 'var(--warning)'
      : pct >= 80
      ? 'var(--positive)'
      : 'var(--tertiary-fixed-dim)';

  return (
    <div className="flex items-center gap-2 min-w-[120px]" title={`Confidence ${pct}% (${quality})`}>
      <div
        className="h-2 flex-1 rounded-full overflow-hidden"
        style={{ backgroundColor: 'var(--surface-container-highest)' }}
      >
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
      </div>
      <span className="tnum text-[11px] font-semibold" style={{ color: 'var(--on-surface-variant)' }}>
        {pct}% · {quality}
      </span>
    </div>
  );
}

export function WaterfallDeltaBar({
  baseRate,
  recommendedRate,
  factors,
}: {
  baseRate: number;
  recommendedRate: number;
  factors: {
    seasonality: number;
    dayOfWeek: number;
    occupancy: number;
    leadTime: number;
    event: number;
    market: number;
  };
}) {
  const steps = [
    { label: 'Base', mult: 1, val: baseRate },
    { label: 'Season', mult: factors.seasonality, val: baseRate * factors.seasonality },
    {
      label: 'DOW',
      mult: factors.dayOfWeek,
      val: baseRate * factors.seasonality * factors.dayOfWeek,
    },
    {
      label: 'Pace',
      mult: factors.occupancy,
      val: baseRate * factors.seasonality * factors.dayOfWeek * factors.occupancy,
    },
    {
      label: 'Lead',
      mult: factors.leadTime,
      val:
        baseRate *
        factors.seasonality *
        factors.dayOfWeek *
        factors.occupancy *
        factors.leadTime,
    },
    { label: 'Event', mult: factors.event, val: recommendedRate },
  ];

  const maxVal = Math.max(baseRate, recommendedRate, ...steps.map((s) => s.val), 1);

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-6 gap-1.5 items-end h-12">
        {steps.map((s) => {
          const h = Math.max(18, Math.round((s.val / maxVal) * 100));
          const isLift = s.mult > 1.001;
          const isDrop = s.mult < 0.999;
          const color = isLift
            ? 'var(--tertiary-fixed-dim)'
            : isDrop
            ? 'var(--warning)'
            : 'var(--secondary-container)';
          return (
            <div key={s.label} className="flex flex-col items-center gap-0.5 h-full justify-end">
              <div
                className="w-full rounded-t"
                style={{ height: `${h}%`, backgroundColor: color, opacity: 0.9 }}
                title={`${s.label}: ${s.mult.toFixed(2)}x (£${Math.round(s.val)})`}
              />
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-6 gap-1.5 text-center">
        {steps.map((s) => (
          <div key={s.label} className="text-[10px] tnum" style={{ color: 'var(--on-surface-variant)' }}>
            <div>{s.label}</div>
            <div className="font-semibold" style={{ color: 'var(--on-surface)' }}>
              {s.label === 'Base' ? `£${Math.round(baseRate)}` : `${s.mult.toFixed(2)}x`}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
