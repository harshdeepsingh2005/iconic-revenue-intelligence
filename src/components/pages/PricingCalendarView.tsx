'use client';

import { useMemo, useState } from 'react';
import { Check, CheckCheck, ChevronLeft, ChevronRight, Send, X } from 'lucide-react';
import { PipelineConfidenceMeter, StatusBadge, WaterfallDeltaBar } from '../StatusBadge';

export interface CalendarRec {
  id: string;
  propertyId: string;
  stayDate: string;
  baseRate: number;
  calculatedRate: number;
  recommendedRate: number;
  currentKnownRate: number | null;
  minStay: number;
  factorSeasonality: number;
  factorDayOfWeek: number;
  factorOccupancy: number;
  factorLeadTime: number;
  factorEvent: number;
  factorMarket: number;
  explanation: string;
  confidenceScore: number;
  dataQualityStatus: string;
  lifecycleState: string;
  approvedRate: number | null;
  shadowModelRate?: number | null;
  mlBookingProb?: number | null;
  mlCancelProb?: number | null;
  mlModelVersion?: string | null;
}

export function PricingCalendarView({
  properties,
  selectedPropertyId,
  onSelectProperty,
  recommendations,
  holidays,
  onApproveIds,
  onEditApprove,
  onReject,
  onPushApproved,
  busy,
}: {
  properties: Array<{ id: string; name: string; baseRate: number; code: string }>;
  selectedPropertyId: string;
  onSelectProperty: (id: string) => void;
  recommendations: CalendarRec[];
  holidays: Array<{ date: string; title: string }>;
  onApproveIds: (ids: string[]) => void;
  onEditApprove: (id: string, rate: number, reason?: string) => void;
  onReject: (id: string, reason: string) => void;
  onPushApproved: (ids: string[]) => void;
  busy: boolean;
}) {
  const activeProp =
    properties.find((p) => p.id === selectedPropertyId) || properties[0] || null;
  const [startOffsetDays, setStartOffsetDays] = useState(0);
  const [activeRecId, setActiveRecId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');

  const holidayMap = useMemo(() => new Map(holidays.map((h) => [h.date, h.title])), [holidays]);

  const propRecs = useMemo(() => {
    if (!activeProp) return [];
    return recommendations.filter((r) => r.propertyId === activeProp.id);
  }, [recommendations, activeProp]);

  const recByDate = useMemo(
    () => new Map(propRecs.map((r) => [r.stayDate, r])),
    [propRecs]
  );

  // Build 28-day (4-week Mon..Sun) aligned grid starting from startOffsetDays
  const gridCells = useMemo(() => {
    const base = new Date();
    const cells: Array<{
      dateStr: string;
      label: string;
      dow: string;
      rec?: CalendarRec;
      holiday?: string;
    }> = [];
    const dowNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 0; i < 28; i++) {
      const d = new Date(base.getTime() + (startOffsetDays + i) * 86400000);
      const dateStr = d.toISOString().slice(0, 10);
      cells.push({
        dateStr,
        label: dateStr.slice(5),
        dow: dowNames[d.getUTCDay()],
        rec: recByDate.get(dateStr),
        holiday: holidayMap.get(dateStr),
      });
    }
    return cells;
  }, [startOffsetDays, recByDate, holidayMap]);

  const activeRec =
    propRecs.find((r) => r.id === activeRecId) ||
    gridCells.find((c) => c.rec)?.rec ||
    null;

  const pendingPropIds = propRecs
    .filter((r) => r.lifecycleState === 'NeedsReview')
    .map((r) => r.id);
  const approvedPropIds = propRecs
    .filter((r) => r.lifecycleState === 'Approved' || r.lifecycleState === 'EditedAndApproved')
    .map((r) => r.id);

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div
        className="p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Calendar property"
            value={activeProp?.id || ''}
            onChange={(e) => {
              onSelectProperty(e.target.value);
              setActiveRecId(null);
            }}
            className="h-9 px-3 rounded-lg text-xs font-semibold border"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Base £{p.baseRate})
              </option>
            ))}
          </select>

          <div
            className="flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            <button
              aria-label="Earlier window"
              disabled={startOffsetDays <= 0}
              onClick={() => setStartOffsetDays((d) => Math.max(0, d - 7))}
              className="p-0.5 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-1 tnum">Days +{startOffsetDays} to +{startOffsetDays + 28}</span>
            <button
              aria-label="Later window"
              onClick={() => setStartOffsetDays((d) => d + 7)}
              className="p-0.5"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={pendingPropIds.length === 0 || busy}
            onClick={() => onApproveIds(pendingPropIds)}
            className="h-8 px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Approve All Pending ({pendingPropIds.length})</span>
          </button>
          <button
            disabled={approvedPropIds.length === 0 || busy}
            onClick={() => onPushApproved(approvedPropIds)}
            className="h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
            style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Push Approved to PMS ({approvedPropIds.length})</span>
          </button>
        </div>
      </div>

      {/* 28-Day Grid + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div
          className="xl:col-span-2 p-4 rounded-xl border"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
            {gridCells.map((cell) => {
              const r = cell.rec;
              const isSelected = activeRec && r?.id === activeRec.id;
              const displayRate = r ? r.approvedRate ?? r.recommendedRate : null;
              const isUplift = r && activeProp && (displayRate || 0) > activeProp.baseRate * 1.1;

              return (
                <button
                  key={cell.dateStr}
                  disabled={!r}
                  onClick={() => {
                    if (!r) return;
                    setActiveRecId(r.id);
                    setEditValue(String(r.approvedRate ?? r.recommendedRate));
                  }}
                  className="p-2.5 rounded-lg border text-left transition-all disabled:opacity-55"
                  style={{
                    backgroundColor: !r
                      ? 'var(--surface-container)'
                      : isUplift
                      ? 'var(--tertiary-fixed)'
                      : 'var(--surface-container-low)',
                    borderColor: isSelected
                      ? 'var(--secondary-container)'
                      : cell.holiday
                      ? 'var(--warning)'
                      : 'var(--card-border)',
                    boxShadow: isSelected ? 'var(--glow-primary)' : undefined,
                  }}
                >
                  <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--outline)' }}>
                    <span className="font-bold tnum">{cell.label}</span>
                    <span>{cell.dow}</span>
                  </div>
                  <div className="text-base font-bold font-mono tnum mt-1" style={{ color: 'var(--primary)' }}>
                    {displayRate !== null ? `£${displayRate}` : 'Booked'}
                  </div>
                  <div className="text-[10px] truncate mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
                    {cell.holiday ? cell.holiday : r ? `${r.minStay}n · ${r.lifecycleState}` : 'Unavailable'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Nightly Inspector */}
        <div
          className="p-5 rounded-xl border space-y-4 h-fit"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          {activeRec ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                    Nightly Rate Inspector
                  </div>
                  <h3 className="text-base font-bold mt-0.5">{activeRec.stayDate}</h3>
                  <div className="text-xs tnum" style={{ color: 'var(--outline)' }}>
                    Base £{activeRec.baseRate} · Known {activeRec.currentKnownRate ? `£${activeRec.currentKnownRate}` : '—'} · {activeRec.minStay}n min
                  </div>
                </div>
                <StatusBadge state={activeRec.lifecycleState} />
              </div>

              <WaterfallDeltaBar
                baseRate={activeRec.baseRate}
                recommendedRate={activeRec.recommendedRate}
                factors={{
                  seasonality: activeRec.factorSeasonality,
                  dayOfWeek: activeRec.factorDayOfWeek,
                  occupancy: activeRec.factorOccupancy,
                  leadTime: activeRec.factorLeadTime,
                  event: activeRec.factorEvent,
                  market: activeRec.factorMarket,
                }}
              />

              <PipelineConfidenceMeter
                score={activeRec.confidenceScore}
                quality={activeRec.dataQualityStatus}
              />

              <p className="text-xs p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}>
                {activeRec.explanation}
              </p>

              {activeRec.shadowModelRate != null && (
                <div
                  className="p-2.5 rounded-lg border text-xs grid grid-cols-3 gap-2 tnum"
                  style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--tertiary-fixed-dim)' }}
                >
                  <div>
                    <div className="text-[10px]" style={{ color: 'var(--outline)' }}>ML Shadow</div>
                    <div className="font-bold" style={{ color: 'var(--tertiary-fixed-dim)' }}>£{activeRec.shadowModelRate}</div>
                  </div>
                  <div>
                    <div className="text-[10px]" style={{ color: 'var(--outline)' }}>P(Book)</div>
                    <div className="font-bold">{Math.round((activeRec.mlBookingProb ?? 0) * 100)}%</div>
                  </div>
                  <div>
                    <div className="text-[10px]" style={{ color: 'var(--outline)' }}>P(Cancel)</div>
                    <div className="font-bold">{Math.round((activeRec.mlCancelProb ?? 0) * 100)}%</div>
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--card-border)' }}>
                <label className="block text-[11px] font-bold" style={{ color: 'var(--outline)' }}>
                  Override / Approved Rate (£)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={editValue || String(activeRec.approvedRate ?? activeRec.recommendedRate)}
                    onChange={(e) => setEditValue(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg border font-mono font-bold text-sm tnum"
                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                  />
                  <button
                    disabled={busy}
                    onClick={() => {
                      const val = Number(editValue || activeRec.recommendedRate);
                      if (val === activeRec.recommendedRate) onApproveIds([activeRec.id]);
                      else onEditApprove(activeRec.id, val, 'Calendar inspector override');
                    }}
                    className="h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                    style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => onReject(activeRec.id, 'Rejected in calendar view')}
                    className="h-9 px-2.5 rounded-lg border"
                    style={{ borderColor: 'var(--card-border)', color: 'var(--error)' }}
                    title="Reject"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              No generated recommendations found for this property yet. Click <strong>Run Re-Pricing Engine</strong> above.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

