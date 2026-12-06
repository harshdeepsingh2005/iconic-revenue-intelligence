'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Edit3,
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
  city?: string | null;
  beds24Mapped?: boolean;
  policy?: {
    minFloorRate: number;
    maxCeilingRate: number;
    defaultMinStay: number;
    weekendMultiplier?: number;
    isCalibrated: boolean;
    autoPublishEnabled: boolean;
  } | null;
}

export interface CalendarLocalEvent {
  id: string;
  name: string;
  city: string | null;
  category: string;
  affectedNightsJson: string | null;
  ticketSignal: string;
  source: string;
}

type BulkMode = 'fixed' | 'pct_delta' | 'gbp_delta';

function getStateAccent(state?: string): { border: string; dot: string; label: string } {
  switch (state) {
    case 'Approved':
    case 'EditedAndApproved':
      return {
        border: 'var(--secondary-container)',
        dot: 'var(--secondary-container)',
        label: state === 'EditedAndApproved' ? 'Edited' : 'Approved',
      };
    case 'Verified':
    case 'Submitted':
    case 'Queued':
      return {
        border: 'var(--tertiary-fixed-dim)',
        dot: 'var(--tertiary-fixed-dim)',
        label: state,
      };
    case 'Rejected':
    case 'Failed':
      return { border: 'var(--error)', dot: 'var(--error)', label: state };
    case 'NeedsReview':
      return { border: 'var(--warning)', dot: 'var(--warning)', label: 'Review' };
    case 'Booked':
      return { border: 'var(--tertiary-fixed-dim)', dot: 'var(--outline)', label: 'Booked · AI' };
    default:
      return { border: 'var(--card-border)', dot: 'var(--outline)', label: 'Policy' };
  }
}

function estimateFallbackRate(prop: CalendarProperty | null, isWeekend: boolean): number {
  if (!prop) return 0;
  const mult = isWeekend ? prop.policy?.weekendMultiplier ?? 1.15 : 1;
  const raw = Math.round(prop.baseRate * mult);
  const floor = prop.policy?.minFloorRate ?? 25;
  const ceiling = prop.policy?.maxCeilingRate ?? 5000;
  return Math.min(ceiling, Math.max(floor, raw));
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function PricingCalendarView({
  properties,
  selectedPropertyId,
  onSelectProperty,
  recommendations,
  holidays,
  localEvents = [],
  onApproveIds,
  onEditApprove,
  onBulkEditApprove,
  onReject,
  onBulkReject,
  onPushApproved,
  onAddFestival,
  onDeleteFestival,
  onBulkUpsertOverrides,
  busy,
}: {
  properties: CalendarProperty[];
  selectedPropertyId: string;
  onSelectProperty: (id: string) => void;
  recommendations: CalendarRec[];
  holidays: Array<{ date: string; title: string }>;
  localEvents?: CalendarLocalEvent[];
  onApproveIds: (ids: string[]) => void;
  onEditApprove: (id: string, rate: number, reason?: string) => void;
  onBulkEditApprove: (ids: string[], mode: BulkMode, value: number, reason?: string) => void;
  onReject: (id: string, reason: string) => void;
  onBulkReject: (ids: string[], reason: string) => void;
  onPushApproved: (ids: string[]) => void;
  onAddFestival?: (payload: {
    name: string;
    startDate: string;
    endDate: string;
    city: 'Cardiff' | 'London' | 'All';
    ticketSignal: 'Medium' | 'High' | 'SoldOut';
  }) => Promise<void>;
  onDeleteFestival?: (id: string) => Promise<void>;
  onBulkUpsertOverrides?: (
    propertyId: string,
    items: Array<{ stayDate: string; rate: number }>,
    reason?: string
  ) => Promise<void>;
  busy: boolean;
}) {
  const activeProp =
    properties.find((p) => p.id === selectedPropertyId) || properties[0] || null;

  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();

  const [monthCursor, setMonthCursor] = useState<{ year: number; month: number }>({
    year: currentYear,
    month: currentMonth,
  });
  const [activeDateStr, setActiveDateStr] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [propFetchedRecs, setPropFetchedRecs] = useState<CalendarRec[] | null>(null);

  // Bulk selection state ("Monkey see, monkey do" direct manipulation)
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [anchorDate, setAnchorDate] = useState<string | null>(null);
  const [bulkMode, setBulkMode] = useState<BulkMode>('pct_delta');
  const [bulkValue, setBulkValue] = useState<string>('10');

  // Manual festival / event feed state
  const [showFestivalForm, setShowFestivalForm] = useState(false);
  const [festName, setFestName] = useState('');
  const [festStart, setFestStart] = useState(now.toISOString().slice(0, 10));
  const [festEnd, setFestEnd] = useState(now.toISOString().slice(0, 10));
  const [festCity, setFestCity] = useState<'Cardiff' | 'London' | 'All'>('Cardiff');
  const [festSignal, setFestSignal] = useState<'Medium' | 'High' | 'SoldOut'>('High');

  // Edit All Prices pop-up modal state
  const [showEditAllModal, setShowEditAllModal] = useState(false);
  const [modalRates, setModalRates] = useState<Record<string, string>>({});
  const [modalFixedRate, setModalFixedRate] = useState('');

  const openEditAllModal = () => {
    const initial: Record<string, string> = {};
    for (const c of monthCells) {
      initial[c.dateStr] = String(c.rec ? c.rec.approvedRate ?? c.rec.recommendedRate : c.fallbackRate);
    }
    setModalRates(initial);
    setModalFixedRate('');
    setShowEditAllModal(true);
  };

  // Load full per-property recommendations so switching properties shows the entire month
  useEffect(() => {
    if (!activeProp?.id) return;
    let cancelled = false;
    fetch(`/api/recommendations?propertyId=${encodeURIComponent(activeProp.id)}&limit=400`, {
      cache: 'no-store',
    })
      .then(async (r) => {
        const txt = await r.text();
        return JSON.parse(txt);
      })
      .then((json) => {
        if (!cancelled && json?.success && Array.isArray(json.data)) {
          setPropFetchedRecs(json.data);
        }
      })
      .catch(() => {
        if (!cancelled) setPropFetchedRecs(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProp?.id, recommendations]);

  const holidayMap = useMemo(() => {
    const m = new Map(holidays.map((h) => [h.date, h.title]));
    const propCity = (activeProp?.city || 'Cardiff').toLowerCase();
    for (const ev of localEvents) {
      const evCity = (ev.city || 'all').toLowerCase();
      if (evCity !== 'all' && !propCity.includes(evCity) && !evCity.includes(propCity)) continue;
      let dates: string[] = [];
      try {
        dates = JSON.parse(ev.affectedNightsJson || '[]') as string[];
      } catch {}
      for (const ds of dates) {
        if (!m.has(ds)) m.set(ds, ev.name);
      }
    }
    return m;
  }, [holidays, localEvents, activeProp?.city]);

  const propRecs = useMemo(() => {
    if (!activeProp) return [];
    const baseList =
      propFetchedRecs && propFetchedRecs.every((r) => r.propertyId === activeProp.id)
        ? propFetchedRecs
        : recommendations.filter((r) => r.propertyId === activeProp.id);
    return [...baseList].sort((a, b) => a.stayDate.localeCompare(b.stayDate));
  }, [propFetchedRecs, recommendations, activeProp]);

  const recByDate = useMemo(
    () => new Map(propRecs.map((r) => [r.stayDate, r])),
    [propRecs]
  );

  // Build true Monthly Calendar grid (Mon..Sun aligned with leading empty padding)
  const { leadingEmptyCount, monthCells, monthLabel } = useMemo(() => {
    const { year, month } = monthCursor;
    const firstDay = new Date(Date.UTC(year, month, 1));
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    // Convert Sun(0)..Sat(6) to Mon(0)..Sun(6)
    const leading = (firstDay.getUTCDay() + 6) % 7;
    const dowNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const cells: Array<{
      dateStr: string;
      dayNum: number;
      dow: string;
      isWeekend: boolean;
      rec?: CalendarRec;
      fallbackRate: number;
      holiday?: string;
    }> = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(Date.UTC(year, month, day));
      const dateStr = d.toISOString().slice(0, 10);
      const dowNum = d.getUTCDay();
      const isWeekend = dowNum === 5 || dowNum === 6;
      cells.push({
        dateStr,
        dayNum: day,
        dow: dowNames[dowNum],
        isWeekend,
        rec: recByDate.get(dateStr),
        fallbackRate: estimateFallbackRate(activeProp, isWeekend),
        holiday: holidayMap.get(dateStr),
      });
    }

    return {
      leadingEmptyCount: leading,
      monthCells: cells,
      monthLabel: `${MONTH_NAMES[month]} ${year}`,
    };
  }, [monthCursor, recByDate, activeProp, holidayMap]);

  const visibleRecs = useMemo(
    () => monthCells.map((c) => c.rec).filter((r): r is CalendarRec => Boolean(r)),
    [monthCells]
  );

  const activeCell =
    monthCells.find((c) => c.dateStr === activeDateStr) ||
    monthCells.find((c) => Boolean(c.rec)) ||
    monthCells[0] ||
    null;

  const activeRec = activeCell?.rec || null;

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

  const shiftMonth = (delta: number) => {
    setMonthCursor((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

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

  const handleTileClick = (cell: (typeof monthCells)[number], shiftKey: boolean) => {
    setActiveDateStr(cell.dateStr);
    const r = cell.rec;
    setEditValue(String(r ? r.approvedRate ?? r.recommendedRate : cell.fallbackRate));

    if (!r) return;
    if (shiftKey && anchorDate) {
      selectRange(anchorDate, r.stayDate);
    } else if (multiSelectMode) {
      toggleId(r.id);
      setAnchorDate(r.stayDate);
    } else {
      setAnchorDate(r.stayDate);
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
    editValue !== ''
      ? editValue
      : activeRec
      ? activeRec.approvedRate ?? activeRec.recommendedRate
      : activeCell?.fallbackRate ?? 0
  );

  const nudgeInspectorRate = (pctDelta: number) => {
    if (!activeRec) return;
    const base = Number(editValue || activeRec.approvedRate || activeRec.recommendedRate);
    setEditValue(String(Math.max(1, Math.round(base * (1 + pctDelta / 100)))));
  };

  const isCurrentMonth =
    monthCursor.year === currentYear && monthCursor.month === currentMonth;

  return (
    <div className="space-y-3">
      {/* Top Property & Monthly Navigation Command Bar */}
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
              setActiveDateStr(null);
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
              style={{
                backgroundColor: 'var(--surface-container-low)',
                borderColor: 'var(--card-border)',
                color: 'var(--on-surface-variant)',
              }}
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
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
              className="p-0.5 hover:opacity-80"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 min-w-[116px] text-center">{monthLabel}</span>
            <button
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
              className="p-0.5 hover:opacity-80"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {!isCurrentMonth && (
              <button
                onClick={() => setMonthCursor({ year: currentYear, month: currentMonth })}
                className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap"
                style={{ backgroundColor: 'var(--surface-container)', color: 'var(--primary)' }}
              >
                This Month
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] tnum mr-1" style={{ color: 'var(--outline)' }}>
            {pendingPropIds.length} review · {approvedPropIds.length} ready · {verifiedPropCount} verified
          </span>
          {onBulkUpsertOverrides && activeProp && (
            <button
              type="button"
              onClick={openEditAllModal}
              className="h-8 px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              style={{
                backgroundColor: 'var(--surface-container-low)',
                borderColor: 'var(--card-border)',
                color: 'var(--primary)',
              }}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit All Prices</span>
            </button>
          )}
          {onAddFestival && (
            <button
              type="button"
              onClick={() => setShowFestivalForm((v) => !v)}
              className="h-8 px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              style={{
                backgroundColor: showFestivalForm ? 'var(--warning-bg)' : 'var(--surface-container-low)',
                borderColor: showFestivalForm ? 'var(--warning)' : 'var(--card-border)',
                color: showFestivalForm ? 'var(--warning)' : 'var(--primary)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>+ Add Festival / Event</span>
            </button>
          )}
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

      {/* Manual Festival / Event Feed Drawer */}
      {showFestivalForm && onAddFestival && (
        <div
          className="p-3.5 rounded-xl border space-y-3"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--warning)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold" style={{ color: 'var(--primary)' }}>
                Manual Festival / Event Feed (Live Pricing Uplift)
              </div>
              <div className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>
                Add a festival, concert, or match. Saving automatically re-prices the 4-month calendar so you can approve &amp; push to PMS.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowFestivalForm(false)}
              className="text-xs px-2 py-1 rounded border"
              style={{ borderColor: 'var(--card-border)' }}
            >
              Close
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!festName.trim()) return;
              void onAddFestival({
                name: festName.trim(),
                startDate: festStart,
                endDate: festEnd >= festStart ? festEnd : festStart,
                city: festCity,
                ticketSignal: festSignal,
              }).then(() => {
                setFestName('');
              });
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2"
          >
            <input
              required
              placeholder="Festival / Event name"
              value={festName}
              onChange={(e) => setFestName(e.target.value)}
              className="lg:col-span-2 h-8 px-2.5 rounded-lg border text-xs"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            />
            <input
              type="date"
              aria-label="Festival start date"
              value={festStart}
              onChange={(e) => {
                setFestStart(e.target.value);
                if (festEnd < e.target.value) setFestEnd(e.target.value);
              }}
              className="h-8 px-2 rounded-lg border text-xs tnum"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            />
            <input
              type="date"
              aria-label="Festival end date"
              value={festEnd}
              onChange={(e) => setFestEnd(e.target.value)}
              className="h-8 px-2 rounded-lg border text-xs tnum"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            />
            <div className="flex gap-1.5">
              <select
                aria-label="Festival city"
                value={festCity}
                onChange={(e) => setFestCity(e.target.value as 'Cardiff' | 'London' | 'All')}
                className="flex-1 h-8 px-2 rounded-lg border text-xs"
                style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
              >
                <option value="Cardiff">Cardiff</option>
                <option value="London">London</option>
                <option value="All">All Cities</option>
              </select>
              <select
                aria-label="Festival demand uplift"
                value={festSignal}
                onChange={(e) => setFestSignal(e.target.value as 'Medium' | 'High' | 'SoldOut')}
                className="flex-1 h-8 px-2 rounded-lg border text-xs"
                style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
              >
                <option value="Medium">+9% Med</option>
                <option value="High">+14% High</option>
                <option value="SoldOut">+18% Peak</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy || !festName.trim()}
              className="h-8 px-3 rounded-lg text-xs font-bold whitespace-nowrap disabled:opacity-40"
              style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
            >
              Save &amp; Re-Price
            </button>
          </form>
          {localEvents.filter((e) => e.source === 'manual_festival').length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {localEvents
                .filter((e) => e.source === 'manual_festival')
                .map((ev) => (
                  <span
                    key={ev.id}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                    style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
                  >
                    <span>{ev.name} ({ev.city || 'All'} · {ev.ticketSignal})</span>
                    {onDeleteFestival && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onDeleteFestival(ev.id)}
                        className="hover:opacity-70"
                        style={{ color: 'var(--error)' }}
                        title="Remove festival"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
            </div>
          )}
        </div>
      )}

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
            title="When enabled, clicking any priced date toggles bulk selection. You can also Shift+Click or use checkboxes anytime."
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
              const ids = monthCells.filter((c) => c.isWeekend && c.rec).map((c) => c.rec!.id);
              setSelectedIds(new Set(ids));
            }}
            className="h-7 px-2.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 disabled:opacity-40"
            style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
          >
            Weekends
          </button>
          <button
            disabled={visibleRecs.length === 0}
            onClick={() => {
              const ids = monthCells.filter((c) => !c.isWeekend && c.rec).map((c) => c.rec!.id);
              setSelectedIds(new Set(ids));
            }}
            className="h-7 px-2.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 disabled:opacity-40"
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
            className="h-7 px-2.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 disabled:opacity-40"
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
            All Month ({visibleRecs.length})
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

      {/* Monthly Calendar Grid + Direct Nightly Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div
          className="xl:col-span-2 p-4 rounded-xl border"
          style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
        >
          {/* Weekday Column Headers */}
          <div className="grid grid-cols-7 gap-2 mb-2">
            {WEEKDAY_HEADERS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[10px] font-bold uppercase tracking-wider py-1"
                style={{ color: wd === 'Fri' || wd === 'Sat' ? 'var(--primary)' : 'var(--outline)' }}
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {Array.from({ length: leadingEmptyCount }).map((_, idx) => (
              <div key={`pad-${idx}`} className="rounded-lg min-h-[76px]" />
            ))}

            {monthCells.map((cell) => {
              const r = cell.rec;
              const isInspected = Boolean(activeCell?.dateStr === cell.dateStr);
              const isBulkSelected = Boolean(r && selectedIds.has(r.id));
              const displayRate = r ? r.approvedRate ?? r.recommendedRate : cell.fallbackRate;
              const baseRef = r ? r.baseRate : activeProp?.baseRate ?? 0;
              const deltaPct =
                baseRef > 0 ? Math.round(((displayRate - baseRef) / baseRef) * 100) : null;
              const isUplift = Boolean(activeProp && displayRate > activeProp.baseRate * 1.1);
              const accent = getStateAccent(r?.lifecycleState);

              return (
                <div key={cell.dateStr} className="relative group">
                  <button
                    type="button"
                    onClick={(e) => handleTileClick(cell, e.shiftKey)}
                    className="w-full min-h-[76px] p-2.5 rounded-lg border text-left transition-all focus-visible:outline-2"
                    style={{
                      backgroundColor: isBulkSelected
                        ? 'var(--secondary-fixed)'
                        : isUplift && r
                        ? 'var(--tertiary-fixed)'
                        : r
                        ? 'var(--surface-container-low)'
                        : 'var(--surface-container)',
                      borderColor: isBulkSelected
                        ? 'var(--secondary-container)'
                        : isInspected
                        ? 'var(--primary)'
                        : cell.holiday
                        ? 'var(--warning)'
                        : 'var(--card-border)',
                      borderLeftWidth: '3px',
                      borderLeftColor: accent.border,
                      boxShadow: isInspected ? 'var(--glow-primary)' : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--outline)' }}>
                      <span className="font-bold tnum">{cell.dayNum}</span>
                      <span
                        className={cell.isWeekend ? 'font-bold' : ''}
                        style={cell.isWeekend ? { color: 'var(--primary)' } : undefined}
                      >
                        {cell.dow}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-1 mt-1">
                      <span className="text-base font-bold font-mono tnum" style={{ color: 'var(--primary)' }}>
                        £{displayRate}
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

                    <div
                      className="flex items-center justify-between gap-1 mt-1 text-[10px] truncate"
                      style={{ color: 'var(--on-surface-variant)' }}
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: accent.dot }} />
                        <span className="truncate">
                          {cell.holiday || (r ? `${r.minStay}n · ${accent.label}` : 'Base Policy')}
                        </span>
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
          ) : activeCell ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                    <Calendar className="w-3 h-3" />
                    <span>Nightly Rate Control</span>
                  </div>
                  <h3 className="text-base font-bold mt-0.5 tnum">{activeCell.dateStr}</h3>
                  <div className="text-xs tnum" style={{ color: 'var(--outline)' }}>
                    Base £{activeProp?.baseRate ?? 0} · {activeCell.isWeekend ? 'Weekend policy' : 'Weekday policy'}
                  </div>
                </div>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold border"
                  style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}
                >
                  Base Policy
                </span>
              </div>
              <div
                className="p-3 rounded-lg border text-sm font-mono font-bold tnum"
                style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)', color: 'var(--primary)' }}
              >
                Policy Suggested Rate: £{activeCell.fallbackRate}
              </div>
              {onBulkUpsertOverrides && activeProp && (
                <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--card-border)' }}>
                  <label className="text-[11px] font-bold block" style={{ color: 'var(--outline)' }}>
                    Set &amp; Approve Rate (£)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[-10, -5, 5, 10].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => {
                          const base = Number(editValue || activeCell.fallbackRate);
                          setEditValue(String(Math.max(1, Math.round(base * (1 + pct / 100)))));
                        }}
                        className="px-2 py-1 rounded text-[11px] font-bold border tnum"
                        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                      >
                        {pct > 0 ? `+${pct}%` : `${pct}%`}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="Base policy override rate in GBP"
                      type="number"
                      value={editValue !== '' ? editValue : String(activeCell.fallbackRate)}
                      onChange={(e) => setEditValue(e.target.value)}
                      className="flex-1 h-9 px-3 rounded-lg border font-mono font-bold text-sm tnum"
                      style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                    />
                    <button
                      type="button"
                      disabled={busy || !Number.isFinite(currentEditRate) || currentEditRate <= 0}
                      onClick={() =>
                        void onBulkUpsertOverrides(
                          activeProp.id,
                          [{ stayDate: activeCell.dateStr, rate: currentEditRate }],
                          'Base Policy cell updated from calendar'
                        )
                      }
                      className="h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40"
                      style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Save £{currentEditRate}</span>
                    </button>
                  </div>
                </div>
              )}
              <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                You can edit this date directly above or run <strong>Re-Pricing Engine</strong> for full 4-month ML &amp; demand-factor scoring.
              </p>
            </div>
          ) : (
            <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Select a date to inspect or adjust its nightly rate.
            </p>
          )}
        </div>
      </div>

      {/* Edit All Prices Modal (Pop-Up for entire month including Base Policy cells) */}
      {showEditAllModal && activeProp && onBulkUpsertOverrides && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div
            className="w-full max-w-3xl max-h-[88vh] rounded-2xl border flex flex-col overflow-hidden"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div
              className="p-4 border-b flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--card-border)' }}
            >
              <div>
                <h3 className="text-base font-bold" style={{ color: 'var(--primary)' }}>
                  Edit All Prices · {activeProp.name} ({monthLabel})
                </h3>
                <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                  Adjust any night in {monthLabel} (including Base Policy dates) and save as Edited &amp; Approved.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditAllModal(false)}
                className="p-1.5 rounded-lg border"
                style={{ borderColor: 'var(--card-border)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Bulk Controls inside Modal */}
            <div
              className="px-4 py-2.5 border-b flex flex-wrap items-center gap-2"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            >
              <button
                type="button"
                onClick={() =>
                  setModalRates((prev) => {
                    const next = { ...prev };
                    for (const c of monthCells) {
                      const v = Number(next[c.dateStr] || c.fallbackRate);
                      next[c.dateStr] = String(Math.max(1, Math.round(v * 1.1)));
                    }
                    return next;
                  })
                }
                className="h-7 px-2.5 rounded border text-[11px] font-bold"
                style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
              >
                +10% All
              </button>
              <button
                type="button"
                onClick={() =>
                  setModalRates((prev) => {
                    const next = { ...prev };
                    for (const c of monthCells) {
                      const v = Number(next[c.dateStr] || c.fallbackRate);
                      next[c.dateStr] = String(Math.max(1, Math.round(v * 0.9)));
                    }
                    return next;
                  })
                }
                className="h-7 px-2.5 rounded border text-[11px] font-bold"
                style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
              >
                -10% All
              </button>
              <button
                type="button"
                onClick={() =>
                  setModalRates((prev) => {
                    const next = { ...prev };
                    for (const c of monthCells) {
                      if (c.rec?.shadowModelRate != null) {
                        next[c.dateStr] = String(Math.round(c.rec.shadowModelRate));
                      }
                    }
                    return next;
                  })
                }
                className="h-7 px-2.5 rounded border text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--surface-container-lowest)',
                  borderColor: 'var(--tertiary-fixed-dim)',
                  color: 'var(--tertiary-fixed-dim)',
                }}
              >
                Match AI Shadow
              </button>
              <div className="flex items-center gap-1 ml-auto">
                <input
                  type="number"
                  placeholder="Set all £"
                  value={modalFixedRate}
                  onChange={(e) => setModalFixedRate(e.target.value)}
                  className="w-24 h-7 px-2 rounded border text-xs font-mono tnum"
                  style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
                />
                <button
                  type="button"
                  disabled={!Number.isFinite(Number(modalFixedRate)) || Number(modalFixedRate) <= 0}
                  onClick={() => {
                    const v = String(Math.round(Number(modalFixedRate)));
                    const next: Record<string, string> = {};
                    for (const c of monthCells) next[c.dateStr] = v;
                    setModalRates(next);
                  }}
                  className="h-7 px-2.5 rounded text-[11px] font-bold disabled:opacity-40"
                  style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                >
                  Apply Fixed
                </button>
              </div>
            </div>

            {/* Scrollable Month Table */}
            <div className="flex-1 overflow-y-auto p-4">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left" style={{ borderColor: 'var(--card-border)', color: 'var(--outline)' }}>
                    <th className="py-2">Date</th>
                    <th className="py-2">Day</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Base</th>
                    <th className="py-2 text-right">AI Shadow</th>
                    <th className="py-2 text-right">Current</th>
                    <th className="py-2 text-right">New Rate (£)</th>
                  </tr>
                </thead>
                <tbody>
                  {monthCells.map((c) => {
                    const cur = c.rec ? c.rec.approvedRate ?? c.rec.recommendedRate : c.fallbackRate;
                    const val = modalRates[c.dateStr] ?? String(cur);
                    const changed = Number(val) !== cur;
                    return (
                      <tr key={c.dateStr} className="border-b" style={{ borderColor: 'var(--surface-container)' }}>
                        <td className="py-1.5 font-mono font-semibold tnum">{c.dateStr}</td>
                        <td className="py-1.5">{c.dow}</td>
                        <td className="py-1.5">
                          <span className="text-[11px]" style={{ color: 'var(--on-surface-variant)' }}>
                            {c.holiday || (c.rec ? c.rec.lifecycleState : 'Base Policy')}
                          </span>
                        </td>
                        <td className="py-1.5 text-right tnum">£{activeProp.baseRate}</td>
                        <td className="py-1.5 text-right tnum" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                          {c.rec?.shadowModelRate != null ? `£${c.rec.shadowModelRate}` : '—'}
                        </td>
                        <td className="py-1.5 text-right tnum">£{cur}</td>
                        <td className="py-1.5 text-right">
                          <input
                            type="number"
                            value={val}
                            onChange={(e) =>
                              setModalRates((prev) => ({ ...prev, [c.dateStr]: e.target.value }))
                            }
                            className="w-24 h-7 px-2 rounded border text-right font-mono font-bold text-xs tnum"
                            style={{
                              backgroundColor: 'var(--surface-container-low)',
                              borderColor: changed ? 'var(--secondary-container)' : 'var(--card-border)',
                            }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div
              className="p-4 border-t flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--card-border)' }}
            >
              <button
                type="button"
                onClick={openEditAllModal}
                className="h-8 px-3 rounded-lg text-xs font-semibold border"
                style={{ borderColor: 'var(--card-border)' }}
              >
                Reset
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditAllModal(false)}
                  className="h-8 px-3 rounded-lg text-xs font-semibold border"
                  style={{ borderColor: 'var(--card-border)' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const items = monthCells
                      .map((c) => {
                        const cur = c.rec ? c.rec.approvedRate ?? c.rec.recommendedRate : c.fallbackRate;
                        const next = Number(modalRates[c.dateStr] ?? cur);
                        return { stayDate: c.dateStr, cur, next };
                      })
                      .filter((x) => Number.isFinite(x.next) && x.next > 0 && x.next !== x.cur)
                      .map((x) => ({ stayDate: x.stayDate, rate: Math.round(x.next) }));

                    const payload =
                      items.length > 0
                        ? items
                        : monthCells.map((c) => ({
                            stayDate: c.dateStr,
                            rate: Math.round(
                              Number(modalRates[c.dateStr] ?? (c.rec ? c.rec.approvedRate ?? c.rec.recommendedRate : c.fallbackRate))
                            ),
                          }));

                    void onBulkUpsertOverrides(
                      activeProp.id,
                      payload,
                      `Edit All Prices modal (${monthLabel})`
                    ).then(() => setShowEditAllModal(false));
                  }}
                  className="h-8 px-4 rounded-lg text-xs font-bold disabled:opacity-40"
                  style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                >
                  Save &amp; Approve Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
