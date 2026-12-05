'use client';

import { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Send,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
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

export interface CalendarProperty {
  id: string;
  name: string;
  baseRate: number;
  code: string;
  beds24Mapped?: boolean;
  policy?: {
    minFloorRate: number;
    maxCeilingRate: number;
    defaultMinStay: number;
    isCalibrated: boolean;
    autoPublishEnabled: boolean;
  } | null;
}

type BulkMode = 'fixed' | 'pct_delta' | 'gbp_delta';

function getStateAccent(state?: string): { border: string; dot: string; label: string } {
  switch (state) {
    case 'Approved':
    case 'EditedAndApproved':
      return { border: 'var(--secondary-container)', dot: 'var(--secondary-container)', label: state === 'EditedAndApproved' ? 'Edited' : 'Approved' };
    case 'Verified':
    case 'Submitted':
    case 'Queued':
      return { border: 'var(--tertiary-fixed-dim)', dot: 'var(--tertiary-fixed-dim)', label: state };
    case 'Rejected':
    case 'Failed':
      return { border: 'var(--error)', dot: 'var(--error)', label: state };
    case 'NeedsReview':
      return { border: 'var(--warning)', dot: 'var(--warning)', label: 'Review' };
    default:
      return { border: 'var(--card-border)', dot: 'var(--outline)', label: 'Booked' };
  }
}

export function PricingCalendarView({
  properties,
  selectedPropertyId,
  onSelectProperty,
  recommendations,
  holidays,
  onApproveIds,
  onEditApprove,
  onBulkEditApprove,
  onReject,
  onBulkReject,
  onPushApproved,
  busy,
}: {
  properties: CalendarProperty[];
  selectedPropertyId: string;
  onSelectProperty: (id: string) => void;
  recommendations: CalendarRec[];
  holidays: Array<{ date: string; title: string }>;
  onApproveIds: (ids: string[]) => void;
  onEditApprove: (id: string, rate: number, reason?: string) => void;
  onBulkEditApprove: (ids: string[], mode: BulkMode, value: number, reason?: string) => void;
  onReject: (id: string, reason: string) => void;
  onBulkReject: (ids: string[], reason: string) => void;
  onPushApproved: (ids: string[]) => void;
  busy: boolean;
}) {
  const activeProp =
    properties.find((p) => p.id === selectedPropertyId) || properties[0] || null;
  const [startOffsetDays, setStartOffsetDays] = useState(0);
  const [activeRecId, setActiveRecId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');

  // Bulk selection state ("Monkey see, monkey do" direct manipulation)
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [anchorDate, setAnchorDate] = useState<string | null>(null);
  const [bulkMode, setBulkMode] = useState<BulkMode>('pct_delta');
  const [bulkValue, setBulkValue] = useState<string>('10');

  const holidayMap = useMemo(() => new Map(holidays.map((h) => [h.date, h.title])), [holidays]);

  const propRecs = useMemo(() => {
    if (!activeProp) return [];
    return recommendations
      .filter((r) => r.propertyId === activeProp.id)
      .sort((a, b) => a.stayDate.localeCompare(b.stayDate));
  }, [recommendations, activeProp]);

  const recByDate = useMemo(
    () => new Map(propRecs.map((r) => [r.stayDate, r])),
    [propRecs]
  );

  // Build 28-day grid starting from startOffsetDays
  const gridCells = useMemo(() => {
    const base = new Date();
    const cells: Array<{
      dateStr: string;
      label: string;
      dow: string;
      dowNum: number;
      isWeekend: boolean;
      rec?: CalendarRec;
      holiday?: string;
    }> = [];
    const dowNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 0; i < 28; i++) {
      const d = new Date(base.getTime() + (startOffsetDays + i) * 86400000);
      const dateStr = d.toISOString().slice(0, 10);
      const dowNum = d.getUTCDay();
      cells.push({
        dateStr,
        label: dateStr.slice(5),
        dow: dowNames[dowNum],
        dowNum,
        isWeekend: dowNum === 5 || dowNum === 6,
        rec: recByDate.get(dateStr),
        holiday: holidayMap.get(dateStr),
      });
    }
    return cells;
  }, [startOffsetDays, recByDate, holidayMap]);

  const visibleRecs = useMemo(
    () => gridCells.map((c) => c.rec).filter((r): r is CalendarRec => Boolean(r)),
    [gridCells]
  );

  const activeRec =
    propRecs.find((r) => r.id === activeRecId) ||
    visibleRecs[0] ||
    propRecs[0] ||
    null;

  const selectedRecs = useMemo(
    () => propRecs.filter((r) => selectedIds.has(r.id)),
    [propRecs, selectedIds]
  );

  const selectedApprovedIds = useMemo(
    () =>
      selectedRecs
        .filter((r) => r.lifecycleState === 'Approved' || r.lifecycleState === 'EditedAndApproved')
        .map((r) => r.id),
    [selectedRecs]
  );

  const pendingPropIds = propRecs
    .filter((r) => r.lifecycleState === 'NeedsReview')
    .map((r) => r.id);
  const approvedPropIds = propRecs
    .filter((r) => r.lifecycleState === 'Approved' || r.lifecycleState === 'EditedAndApproved')
    .map((r) => r.id);
  const verifiedPropCount = propRecs.filter((r) => r.lifecycleState === 'Verified').length;

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectRange = (fromDate: string, toDate: string) => {
    const [start, end] = fromDate <= toDate ? [fromDate, toDate] : [toDate, fromDate];
    const inRange = visibleRecs
      .filter((r) => r.stayDate >= start && r.stayDate <= end)
      .map((r) => r.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of inRange) next.add(id);
      return next;
    });
  };

  const handleTileClick = (rec: CalendarRec, shiftKey: boolean) => {
    setActiveRecId(rec.id);
    setEditValue(String(rec.approvedRate ?? rec.recommendedRate));

    if (shiftKey && anchorDate) {
      selectRange(anchorDate, rec.stayDate);
    } else if (multiSelectMode) {
      toggleId(rec.id);
      setAnchorDate(rec.stayDate);
    } else {
      setAnchorDate(rec.stayDate);
    }
  };

  const bulkStats = useMemo(() => {
    if (selectedRecs.length === 0) return null;
    const total = selectedRecs.reduce((s, r) => s + (r.approvedRate ?? r.recommendedRate), 0);
    const avg = total / selectedRecs.length;
    const numVal = Number(bulkValue);
    let previewTotal = total;
    if (Number.isFinite(numVal)) {
      previewTotal = selectedRecs.reduce((s, r) => {
        const cur = r.approvedRate ?? r.recommendedRate;
        const nxt =
          bulkMode === 'fixed'
            ? numVal
            : bulkMode === 'pct_delta'
            ? cur * (1 + numVal / 100)
            : cur + numVal;
        return s + Math.round(nxt);
      }, 0);
    }
    return {
      count: selectedRecs.length,
      total: Math.round(total),
      avg: Math.round(avg),
      previewAvg: Math.round(previewTotal / selectedRecs.length),
      previewTotal: Math.round(previewTotal),
      firstDate: selectedRecs[0].stayDate.slice(5),
      lastDate: selectedRecs[selectedRecs.length - 1].stayDate.slice(5),
    };
  }, [selectedRecs, bulkMode, bulkValue]);

  const currentEditRate = Number(
    editValue !== '' ? editValue : activeRec ? activeRec.approvedRate ?? activeRec.recommendedRate : 0
  );

  const nudgeInspectorRate = (pctDelta: number) => {
    if (!activeRec) return;
    const base = Number(editValue || activeRec.approvedRate || activeRec.recommendedRate);
    setEditValue(String(Math.max(1, Math.round(base * (1 + pctDelta / 100)))));
  };

  return (
    <div className="space-y-3">
      {/* Top Property & Window Command Bar */}
      <div
        className="p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Calendar property"
            value={activeProp?.id || ''}
            onChange={(e) => {
              onSelectProperty(e.target.value);
              setActiveRecId(null);
              setEditValue('');
              setSelectedIds(new Set());
              setAnchorDate(null);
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

          {activeProp?.policy && (
            <span
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border tnum"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}
            >
              <span>Bounds £{activeProp.policy.minFloorRate}–£{activeProp.policy.maxCeilingRate}</span>
              <span>·</span>
              <span>Min {activeProp.policy.defaultMinStay}n</span>
            </span>
          )}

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
            <span className="px-1.5 tnum">
              Days +{startOffsetDays} to +{startOffsetDays + 28}
            </span>
            <button
              aria-label="Later window"
              onClick={() => setStartOffsetDays((d) => d + 7)}
              className="p-0.5"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {startOffsetDays > 0 && (
              <button
                onClick={() => setStartOffsetDays(0)}
                className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold"
                style={{ backgroundColor: 'var(--surface-container)', color: 'var(--primary)' }}
              >
                Today
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] tnum mr-1" style={{ color: 'var(--outline)' }}>
            {pendingPropIds.length} review · {approvedPropIds.length} ready · {verifiedPropCount} verified
          </span>
          <button
            disabled={pendingPropIds.length === 0 || busy}
            onClick={() => onApproveIds(pendingPropIds)}
            className="h-8 px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Approve Pending ({pendingPropIds.length})</span>
          </button>
          <button
            disabled={approvedPropIds.length === 0 || busy}
            onClick={() => onPushApproved(approvedPropIds)}
            className="h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
            style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Push Approved to PMS ({approvedPropIds.length})</span>
          </button>
        </div>
      </div>

      {/* Quick Bulk Selector Strip + Visual Legend */}
      <div
        className="px-3.5 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2"
        style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setMultiSelectMode((m) => !m)}
            className="h-7 px-2.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            style={{
              backgroundColor: multiSelectMode ? 'var(--secondary-container)' : 'var(--surface-container-low)',
              borderColor: multiSelectMode ? 'var(--secondary-container)' : 'var(--card-border)',
              color: multiSelectMode ? 'var(--on-secondary)' : 'var(--primary)',
            }}
            title="When enabled, clicking any date toggles bulk selection. You can also Shift+Click or use checkboxes anytime."
          >
            {multiSelectMode ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
            <span>Bulk Select {multiSelectMode ? 'ON' : 'Mode'}</span>
          </button>

          <span className="text-[11px] px-1 hidden md:inline" style={{ color: 'var(--outline)' }}>
            Quick pick:
          </span>

          <button
            disabled={visibleRecs.length === 0}
            onClick={() => {
              const ids = gridCells.filter((c) => c.isWeekend && c.rec).map((c) => c.rec!.id);
              setSelectedIds(new Set(ids));
            }}
            className="h-7 px-2.5 rounded-md text-[11px] font-semibold border disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            Weekends
          </button>
          <button
            disabled={visibleRecs.length === 0}
            onClick={() => {
              const ids = gridCells.filter((c) => !c.isWeekend && c.rec).map((c) => c.rec!.id);
              setSelectedIds(new Set(ids));
            }}
            className="h-7 px-2.5 rounded-md text-[11px] font-semibold border disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            Weekdays
          </button>
          <button
            disabled={visibleRecs.length === 0}
            onClick={() => {
              const ids = visibleRecs.filter((r) => r.lifecycleState === 'NeedsReview').map((r) => r.id);
              setSelectedIds(new Set(ids));
            }}
            className="h-7 px-2.5 rounded-md text-[11px] font-semibold border disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            NeedsReview
          </button>
          <button
            disabled={visibleRecs.length === 0}
            onClick={() => setSelectedIds(new Set(visibleRecs.map((r) => r.id)))}
            className="h-7 px-2.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            All Visible ({visibleRecs.length})
          </button>

          {selectedIds.size > 0 && (
            <button
              onClick={() => setSelectedIds(new Set())}
              className="h-7 px-2.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0"
              style={{ borderColor: 'var(--card-border)', color: 'var(--error)' }}
            >
              Clear ({selectedIds.size})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold" style={{ color: 'var(--outline)' }}>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--warning)' }} />
            Review
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--secondary-container)' }} />
            Approved
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--tertiary-fixed-dim)' }} />
            Verified / Uplift
          </span>
          <span className="hidden lg:inline">Shift+Click for range</span>
        </div>
      </div>

      {/* Contextual Bulk Action Bar (appears when 1+ nights are selected) */}
      {bulkStats && (
        <div
          className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--surface-container-low)',
            borderColor: 'var(--secondary-container)',
            boxShadow: 'var(--glow-primary)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs tnum">
            <span
              className="px-2 py-0.5 rounded-md font-bold"
              style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
            >
              {bulkStats.count} nights selected
            </span>
            <span className="font-semibold" style={{ color: 'var(--primary)' }}>
              {bulkStats.firstDate} → {bulkStats.lastDate}
            </span>
            <span style={{ color: 'var(--on-surface-variant)' }}>
              Avg £{bulkStats.avg} · Total £{bulkStats.total.toLocaleString()}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              disabled={busy}
              onClick={() => onApproveIds(selectedRecs.map((r) => r.id))}
              className="h-8 px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Approve ({bulkStats.count})</span>
            </button>

            <div
              className="flex items-center gap-1 p-1 rounded-lg border"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            >
              <select
                aria-label="Bulk adjustment mode"
                value={bulkMode}
                onChange={(e) => setBulkMode(e.target.value as BulkMode)}
                className="h-6 px-1.5 rounded text-[11px] font-semibold bg-transparent"
              >
                <option value="pct_delta">% Change</option>
                <option value="gbp_delta">£ Delta</option>
                <option value="fixed">Set Fixed £</option>
              </select>
              <input
                aria-label="Bulk adjustment value"
                type="number"
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
                className="w-16 h-6 px-1.5 rounded border text-xs font-mono font-bold tnum"
                style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
              />
              <button
                disabled={busy || !Number.isFinite(Number(bulkValue))}
                onClick={() =>
                  onBulkEditApprove(
                    selectedRecs.map((r) => r.id),
                    bulkMode,
                    Number(bulkValue),
                    `Calendar bulk ${bulkMode} (${bulkValue})`
                  )
                }
                className="h-7 px-2.5 rounded text-[11px] font-bold whitespace-nowrap shrink-0 disabled:opacity-40"
                style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                title={`Preview new avg £${bulkStats.previewAvg} (total £${bulkStats.previewTotal.toLocaleString()})`}
              >
                Apply (Avg £{bulkStats.previewAvg})
              </button>
            </div>

            {selectedApprovedIds.length > 0 && (
              <button
                disabled={busy}
                onClick={() => onPushApproved(selectedApprovedIds)}
                className="h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
                style={{ backgroundColor: 'var(--tertiary-fixed)', color: 'var(--on-tertiary-container)' }}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Push Ready ({selectedApprovedIds.length})</span>
              </button>
            )}

            <button
              disabled={busy}
              onClick={() => onBulkReject(selectedRecs.map((r) => r.id), 'Rejected in calendar bulk review')}
              className="h-8 px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
              style={{ borderColor: 'var(--card-border)', color: 'var(--error)' }}
            >
              <X className="w-3.5 h-3.5" />
              <span>Reject</span>
            </button>
          </div>
        </div>
      )}

      {/* 28-Day Grid + Direct Nightly Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div
          className="xl:col-span-2 p-4 rounded-xl border"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
            {gridCells.map((cell) => {
              const r = cell.rec;
              const isInspected = Boolean(activeRec && r?.id === activeRec.id);
              const isBulkSelected = Boolean(r && selectedIds.has(r.id));
              const displayRate = r ? r.approvedRate ?? r.recommendedRate : null;
              const deltaPct =
                r && displayRate !== null && r.baseRate > 0
                  ? Math.round(((displayRate - r.baseRate) / r.baseRate) * 100)
                  : null;
              const isUplift = Boolean(r && activeProp && (displayRate || 0) > activeProp.baseRate * 1.1);
              const accent = getStateAccent(r?.lifecycleState);

              return (
                <div
                  key={cell.dateStr}
                  className="relative group"
                >
                  <button
                    type="button"
                    disabled={!r}
                    onClick={(e) => r && handleTileClick(r, e.shiftKey)}
                    className="w-full p-2.5 rounded-lg border text-left transition-all disabled:opacity-55 focus-visible:outline-2"
                    style={{
                      backgroundColor: !r
                        ? 'var(--surface-container)'
                        : isBulkSelected
                        ? 'var(--secondary-fixed)'
                        : isUplift
                        ? 'var(--tertiary-fixed)'
                        : 'var(--surface-container-low)',
                      borderColor: isBulkSelected
                        ? 'var(--secondary-container)'
                        : isInspected
                        ? 'var(--primary)'
                        : cell.holiday
                        ? 'var(--warning)'
                        : 'var(--card-border)',
                      borderLeftWidth: r ? '3px' : '1px',
                      borderLeftColor: r ? accent.border : 'var(--card-border)',
                      boxShadow: isInspected ? 'var(--glow-primary)' : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--outline)' }}>
                      <span className="font-bold tnum">{cell.label}</span>
                      <span className={cell.isWeekend ? 'font-bold' : ''} style={cell.isWeekend ? { color: 'var(--primary)' } : undefined}>
                        {cell.dow}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-1 mt-1">
                      <span className="text-base font-bold font-mono tnum" style={{ color: 'var(--primary)' }}>
                        {displayRate !== null ? `£${displayRate}` : 'Booked'}
                      </span>
                      {deltaPct !== null && (
                        <span
                          className="text-[10px] font-bold tnum"
                          style={{
                            color: deltaPct > 0 ? 'var(--positive)' : deltaPct < 0 ? 'var(--warning)' : 'var(--outline)',
                          }}
                        >
                          {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1 mt-1 text-[10px] truncate" style={{ color: 'var(--on-surface-variant)' }}>
                      <span className="inline-flex items-center gap-1 truncate">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: accent.dot }} />
                        <span className="truncate">{cell.holiday || (r ? `${r.minStay}n · ${accent.label}` : 'Unavailable')}</span>
                      </span>
                    </div>
                  </button>

                  {r && (
                    <button
                      type="button"
                      aria-label={`Select ${cell.dateStr}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleId(r.id);
                        setAnchorDate(r.stayDate);
                      }}
                      className={`absolute top-1.5 right-1.5 w-4 h-4 rounded flex items-center justify-center border transition-opacity ${
                        isBulkSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                      style={{
                        backgroundColor: isBulkSelected ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
                        borderColor: isBulkSelected ? 'var(--secondary-container)' : 'var(--outline)',
                        color: isBulkSelected ? 'var(--on-secondary)' : 'var(--on-surface)',
                      }}
                      title="Toggle night in bulk selection"
                    >
                      {isBulkSelected && <Check className="w-3 h-3" />}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Direct-Manipulation Nightly Inspector */}
        <div
          className="p-5 rounded-xl border space-y-4 h-fit"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          {activeRec ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                    <Calendar className="w-3 h-3" />
                    <span>Nightly Rate Inspector</span>
                  </div>
                  <h3 className="text-base font-bold mt-0.5 tnum">{activeRec.stayDate}</h3>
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

              <p
                className="text-xs p-2.5 rounded-lg border"
                style={{
                  backgroundColor: 'var(--surface-container-low)',
                  borderColor: 'var(--card-border)',
                  color: 'var(--on-surface-variant)',
                }}
              >
                {activeRec.explanation}
              </p>

              {activeRec.shadowModelRate != null && (
                <div
                  className="p-2.5 rounded-lg border text-xs grid grid-cols-3 gap-2 tnum"
                  style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--tertiary-fixed-dim)' }}
                >
                  <div>
                    <div className="text-[10px] flex items-center gap-1" style={{ color: 'var(--outline)' }}>
                      <Sparkles className="w-3 h-3" />
                      <span>ML Shadow</span>
                    </div>
                    <div className="font-bold" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                      £{activeRec.shadowModelRate}
                    </div>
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

              {/* Direct Nudge Chips + Override Input */}
              <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--card-border)' }}>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold" style={{ color: 'var(--outline)' }}>
                    Direct Rate Control (£)
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditValue(String(activeRec.recommendedRate))}
                    className="text-[10px] font-semibold whitespace-nowrap hover:underline"
                    style={{ color: 'var(--secondary)' }}
                  >
                    Reset to £{activeRec.recommendedRate}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[-10, -5, 5, 10].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => nudgeInspectorRate(pct)}
                      className="px-2 py-1 rounded text-[11px] font-bold border tnum"
                      style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                    >
                      {pct > 0 ? `+${pct}%` : `${pct}%`}
                    </button>
                  ))}
                  {activeRec.shadowModelRate != null && (
                    <button
                      type="button"
                      onClick={() => setEditValue(String(activeRec.shadowModelRate))}
                      className="px-2 py-1 rounded text-[11px] font-bold border whitespace-nowrap tnum"
                      style={{
                        backgroundColor: 'var(--surface-container-low)',
                        borderColor: 'var(--tertiary-fixed-dim)',
                        color: 'var(--tertiary-fixed-dim)',
                      }}
                    >
                      Match ML (£{activeRec.shadowModelRate})
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    aria-label="Override rate in GBP"
                    type="number"
                    value={editValue !== '' ? editValue : String(activeRec.approvedRate ?? activeRec.recommendedRate)}
                    onChange={(e) => setEditValue(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-lg border font-mono font-bold text-sm tnum"
                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                  />
                  <button
                    type="button"
                    disabled={busy || !Number.isFinite(currentEditRate) || currentEditRate <= 0}
                    onClick={() => {
                      if (currentEditRate === activeRec.recommendedRate) onApproveIds([activeRec.id]);
                      else onEditApprove(activeRec.id, currentEditRate, 'Calendar inspector override');
                    }}
                    className="h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
                    style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve £{currentEditRate}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onReject(activeRec.id, 'Rejected in calendar view')}
                    className="h-9 px-2.5 rounded-lg border disabled:opacity-40"
                    style={{ borderColor: 'var(--card-border)', color: 'var(--error)' }}
                    title="Reject"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {(activeRec.lifecycleState === 'Approved' || activeRec.lifecycleState === 'EditedAndApproved') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onPushApproved([activeRec.id])}
                    className="w-full h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border disabled:opacity-40"
                    style={{
                      backgroundColor: 'var(--tertiary-fixed)',
                      borderColor: 'var(--tertiary-fixed-dim)',
                      color: 'var(--on-tertiary-container)',
                    }}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Push This Night (£{activeRec.approvedRate ?? activeRec.recommendedRate}) to PMS</span>
                  </button>
                )}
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
