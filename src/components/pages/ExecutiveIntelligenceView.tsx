'use client';

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Cpu,
  Info,
  Sparkles,
} from 'lucide-react';
import {
  MiniSparkline,
  PortfolioDistributionCard,
  RevenuePacingChart,
} from '../OverviewCharts';
import {
  BottomCalendarAndIntelligence,
  MatrixPropertyRow,
  PricingOpportunitiesSection,
  PropertyPerformanceMatrix,
} from '../OverviewSections';
import { StatusBadge } from '../StatusBadge';

export interface ExecutiveAnalytics {
  totalProperties: number;
  beds24MappedCount: number;
  totalReservations: number;
  activeBookingsCount: number;
  cancelledCount: number;
  cancellationRatePct: number;
  grossBookedRevenue: number;
  soldRoomNights: number;
  adr: number;
  avgLeadTimeDays: number;
  next30DaysOccupancyPct: number;
  forwardOtbRevpar30d: number;
  revenueGrowthMomPct: number | null;
  revenueGrowthLabel: string | null;
  byChannel: Array<{ channel: string; bookings: number; cancelled: number; revenue: number; nights?: number }>;
  monthlyTrend: Array<{ month: string; revenue: number; bookings: number; cancelled: number; revpar: number }>;
  byProperty: MatrixPropertyRow[];
  byTier: Array<{ tier: string; unitCount: number; adr: number; revenue: number }>;
  forwardOnTheBooks30d: { bookings: number; nights: number; revenue: number };
}

export interface ExecutiveMlSummary {
  activeModels: number;
  shadowModels: number;
  forecast30d: { expectedRevenue: number; expectedOccPct: number; expectedNights: number } | null;
  elasticityStatus: string | null;
  lastTrainedAt: string | null;
}

interface RecommendationItem {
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
  shadowModelRate: number | null;
  mlBookingProb: number | null;
  mlCancelProb: number | null;
  property: {
    id: string;
    name: string;
    code: string;
    city: string | null;
    beds24Mapped: boolean;
  };
}

function formatGbp(val: number): string {
  return `£${Math.round(val).toLocaleString('en-GB')}`;
}

export function ExecutiveIntelligenceView({
  analytics: a,
  channelFilteredAnalytics,
  headerChannel,
  properties,
  recommendations,
  holidays,
  stateCounts,
  emergencyPause,
  pmsBridgeConfigured,
  mlSummary,
  policyStats,
  calendarProperty,
  busy,
  onApproveSingle,
  onApproveBatch,
  onInspectRec,
  onOpenCalendarTab,
  onOpenDynamicPricing,
  onOpenMl,
  onOpenAutomation,
}: {
  analytics: ExecutiveAnalytics;
  channelFilteredAnalytics: ExecutiveAnalytics;
  headerChannel: string;
  properties: Array<{
    id: string;
    name: string;
    baseRate: number;
    beds24Mapped: boolean;
    policy: { isCalibrated: boolean; autoPublishEnabled: boolean } | null;
  }>;
  recommendations: RecommendationItem[];
  holidays: Array<{ date: string; title: string }>;
  stateCounts: Record<string, number>;
  emergencyPause: boolean;
  pmsBridgeConfigured: boolean;
  mlSummary?: ExecutiveMlSummary;
  policyStats: { avgBase: number; minFloor: number; maxCeiling: number };
  calendarProperty: { id: string; name: string; baseRate: number } | null;
  busy: boolean;
  onApproveSingle: (id: string) => void;
  onApproveBatch: (ids: string[]) => void;
  onInspectRec: (rec: { id: string }) => void;
  onOpenCalendarTab: (propertyId?: string) => void;
  onOpenDynamicPricing: (propertyId?: string) => void;
  onOpenMl: () => void;
  onOpenAutomation: () => void;
}) {
  const revSparkValues = a.monthlyTrend.slice(-10).map((m) => m.revenue);
  const adrSparkValues = a.monthlyTrend.slice(-10).map((m) => (m.bookings > 0 ? m.revenue / m.bookings : 0));
  const revparSparkValues = a.monthlyTrend.slice(-10).map((m) => m.revpar);

  const adrVsBasePct =
    policyStats.avgBase > 0 ? Number((((a.adr - policyStats.avgBase) / policyStats.avgBase) * 100).toFixed(1)) : 0;

  const uncalibratedCount = properties.filter((p) => !p.policy?.isCalibrated).length;
  const unmappedCount = Math.max(0, a.totalProperties - a.beds24MappedCount);
  const pendingReviewCount = stateCounts['NeedsReview'] ?? 0;

  const todayStr = new Date().toISOString().slice(0, 10);
  const upcomingHolidays = holidays.filter((h) => h.date >= todayStr).slice(0, 3);
  const topDemandOpps = recommendations
    .filter(
      (r) =>
        r.lifecycleState === 'NeedsReview' &&
        (r.factorEvent > 1.02 || r.recommendedRate > r.baseRate * 1.12)
    )
    .sort((a, b) => b.recommendedRate - b.baseRate - (a.recommendedRate - a.baseRate))
    .slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Row 1: 4 Real-Data Executive KPI Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Total Booked Revenue + MoM Growth */}
        <div
          className="rounded-xl p-4 border flex flex-col justify-between"
          style={{
            backgroundColor: 'var(--surface-container-lowest)',
            borderColor: 'var(--card-border)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                Total Booked Revenue {headerChannel !== 'ALL' ? `(${headerChannel})` : ''}
              </span>
              <div className="flex flex-wrap items-baseline gap-2 mt-1">
                <span className="text-[28px] font-bold tnum metric-value" style={{ color: 'var(--primary)' }}>
                  {formatGbp(channelFilteredAnalytics.grossBookedRevenue)}
                </span>
                {a.revenueGrowthMomPct !== null ? (
                  <span
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                    title={a.revenueGrowthLabel || 'Month-over-Month revenue change'}
                    style={{
                      backgroundColor: a.revenueGrowthMomPct >= 0 ? 'var(--positive-bg)' : 'var(--warning-bg)',
                      color: a.revenueGrowthMomPct >= 0 ? 'var(--positive)' : 'var(--warning)',
                    }}
                  >
                    {a.revenueGrowthMomPct >= 0 ? (
                      <ArrowUpRight className="w-3 h-3" />
                    ) : (
                      <ArrowDownRight className="w-3 h-3" />
                    )}
                    {a.revenueGrowthMomPct >= 0 ? '+' : ''}
                    {a.revenueGrowthMomPct}% MoM
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                    style={{ backgroundColor: 'var(--tertiary-fixed)', color: 'var(--on-tertiary-container)' }}
                  >
                    {channelFilteredAnalytics.activeBookingsCount.toLocaleString()} stays
                  </span>
                )}
              </div>
            </div>
            <span title="Cumulative gross booked revenue across active PMS & Smoobu reservations">
              <Info className="w-4 h-4" style={{ color: 'var(--outline)' }} />
            </span>
          </div>
          <div className="my-2">
            <MiniSparkline values={revSparkValues} stroke="#3b82f6" fillId="kpiRevGrad" />
          </div>
          <div
            className="flex items-center justify-between text-xs pt-2 border-t tnum"
            style={{ borderColor: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}
          >
            <span>
              Sold nights: {channelFilteredAnalytics.soldRoomNights.toLocaleString()} ({channelFilteredAnalytics.activeBookingsCount.toLocaleString()} stays)
            </span>
            <span className="font-semibold" style={{ color: 'var(--tertiary-fixed-dim)' }}>
              {pmsBridgeConfigured ? 'PMS Connected' : 'Local DB'}
            </span>
          </div>
        </div>

        {/* KPI 2: Realized ADR vs Base */}
        <div
          className="rounded-xl p-4 border flex flex-col justify-between"
          style={{
            backgroundColor: 'var(--surface-container-lowest)',
            borderColor: 'var(--card-border)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                Realized ADR {headerChannel !== 'ALL' ? `(${headerChannel})` : ''}
              </span>
              <div className="flex flex-wrap items-baseline gap-2 mt-1">
                <span className="text-[28px] font-bold tnum metric-value" style={{ color: 'var(--primary)' }}>
                  £{channelFilteredAnalytics.adr.toFixed(0)}
                </span>
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                  style={{ backgroundColor: 'var(--secondary-fixed)', color: 'var(--on-secondary-fixed)' }}
                >
                  Base £{policyStats.avgBase.toFixed(0)} ({adrVsBasePct >= 0 ? '+' : ''}
                  {adrVsBasePct}%)
                </span>
              </div>
            </div>
            <span title="Realized Average Daily Rate = Gross Booked Revenue / Sold Room Nights">
              <Info className="w-4 h-4" style={{ color: 'var(--outline)' }} />
            </span>
          </div>
          <div className="my-2">
            <MiniSparkline values={adrSparkValues} stroke="#38bdf8" />
          </div>
          <div
            className="flex items-center justify-between text-xs pt-2 border-t tnum"
            style={{ borderColor: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}
          >
            <span>Avg lead time: {a.avgLeadTimeDays}d</span>
            <span className="font-semibold" style={{ color: 'var(--positive)' }}>
              Realized yield
            </span>
          </div>
        </div>

        {/* KPI 3: Next 30-Day OTB Occupancy & Pace */}
        <div
          className="rounded-xl p-4 border flex flex-col justify-between"
          style={{
            backgroundColor: 'var(--surface-container-lowest)',
            borderColor: 'var(--card-border)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                Next 30-Day OTB Occupancy
              </span>
              <div className="flex flex-wrap items-baseline gap-2 mt-1">
                <span className="text-[28px] font-bold tnum metric-value" style={{ color: 'var(--primary)' }}>
                  {a.next30DaysOccupancyPct}%
                </span>
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                  style={{ backgroundColor: 'var(--tertiary-fixed)', color: 'var(--on-tertiary-container)' }}
                >
                  {formatGbp(a.forwardOnTheBooks30d.revenue)} OTB
                </span>
              </div>
            </div>
            <span title="On-the-books occupancy across the next 30 calendar days including PMS blocked dates">
              <Info className="w-4 h-4" style={{ color: 'var(--outline)' }} />
            </span>
          </div>
          <div className="h-9 my-2 flex items-end gap-1.5 px-1">
            {a.monthlyTrend.slice(-8).map((m, idx) => {
              const maxB = Math.max(...a.monthlyTrend.slice(-8).map((x) => x.bookings), 1);
              const h = Math.max(18, Math.round((m.bookings / maxB) * 100));
              return (
                <span
                  key={m.month}
                  className="flex-1 rounded-t"
                  style={{
                    height: `${h}%`,
                    backgroundColor: idx >= 6 ? 'var(--tertiary-fixed-dim)' : 'var(--secondary-container)',
                    opacity: idx >= 4 ? 1 : 0.45,
                  }}
                  title={`${m.month}: ${m.bookings} bookings (${formatGbp(m.revenue)})`}
                />
              );
            })}
          </div>
          <div
            className="flex items-center justify-between text-xs pt-2 border-t tnum"
            style={{ borderColor: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}
          >
            <span>{a.forwardOnTheBooks30d.nights} OTB nights / {a.totalProperties} units</span>
            <span className="font-semibold" style={{ color: 'var(--warning)' }}>
              {a.cancellationRatePct}% cancel hist
            </span>
          </div>
        </div>

        {/* KPI 4: Real Forward 30d OTB RevPAR */}
        <div
          className="rounded-xl p-4 border flex flex-col justify-between"
          style={{
            backgroundColor: 'var(--surface-container-lowest)',
            borderColor: 'var(--card-border)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                30d Forward OTB RevPAR
              </span>
              <div className="flex flex-wrap items-baseline gap-2 mt-1">
                <span className="text-[28px] font-bold tnum metric-value" style={{ color: 'var(--primary)' }}>
                  £{a.forwardOtbRevpar30d.toFixed(0)}
                </span>
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                  style={{ backgroundColor: 'var(--tertiary-fixed)', color: 'var(--on-tertiary-container)' }}
                >
                  {a.beds24MappedCount}/{a.totalProperties} Beds24
                </span>
              </div>
            </div>
            <span title="True Forward 30d On-The-Books RevPAR = 30d Forward OTB Revenue / (Active Units × 30)">
              <Info className="w-4 h-4" style={{ color: 'var(--outline)' }} />
            </span>
          </div>
          <div className="my-2">
            <MiniSparkline values={revparSparkValues} stroke="#14b8a6" fillId="kpiRevparGrad" />
          </div>
          <div
            className="flex items-center justify-between text-xs pt-2 border-t tnum"
            style={{ borderColor: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}
          >
            <span>Pending review: {pendingReviewCount}</span>
            <span className="font-semibold" style={{ color: 'var(--primary)' }}>
              Verified: {stateCounts['Verified'] ?? 0}
            </span>
          </div>
        </div>
      </section>

      {/* Row 2: Executive Intelligence Command Strip (Forecasts, Leakage Alerts & Demand Opportunities) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Panel 1: 30d Forecasted Performance & Model Confidence */}
        <div
          className="rounded-xl border p-4 flex flex-col justify-between space-y-3"
          style={{
            backgroundColor: 'var(--surface-container-lowest)',
            borderColor: 'var(--card-border)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4" style={{ color: 'var(--secondary)' }} />
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                30d ML Forecast &amp; Confidence
              </h3>
            </div>
            <StatusBadge state={mlSummary && mlSummary.activeModels > 0 ? 'Active' : 'Shadow'} />
          </div>
          {mlSummary?.forecast30d ? (
            <div className="grid grid-cols-2 gap-3 text-xs tnum">
              <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
                <div style={{ color: 'var(--outline)' }}>Projected 30d Rev</div>
                <div className="text-lg font-bold mt-0.5" style={{ color: 'var(--primary)' }}>
                  {formatGbp(mlSummary.forecast30d.expectedRevenue)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
                <div style={{ color: 'var(--outline)' }}>Projected 30d Occ</div>
                <div className="text-lg font-bold mt-0.5" style={{ color: 'var(--tertiary)' }}>
                  {mlSummary.forecast30d.expectedOccPct}% ({mlSummary.forecast30d.expectedNights}n)
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              No active 30-day forecast run stored yet. Train models in Predictive ML.
            </div>
          )}
          <div className="flex items-center justify-between text-[11px] pt-2 border-t" style={{ borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}>
            <span>
              {mlSummary?.activeModels ?? 0} Active · {mlSummary?.shadowModels ?? 0} Shadow ·{' '}
              {mlSummary?.elasticityStatus === 'Estimated' ? 'Elasticity Estimated' : 'Elasticity Cap ±8%'}
            </span>
            <button onClick={onOpenMl} className="font-bold underline" style={{ color: 'var(--secondary-container)' }}>
              Open ML Lab
            </button>
          </div>
        </div>

        {/* Panel 2: Revenue Leakage & Risk Alerts */}
        <div
          className="rounded-xl border p-4 flex flex-col justify-between space-y-3"
          style={{
            backgroundColor: 'var(--surface-container-lowest)',
            borderColor: 'var(--card-border)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" style={{ color: 'var(--warning)' }} />
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                Revenue Leakage &amp; Control Alerts
              </h3>
            </div>
            <StatusBadge state={emergencyPause ? 'Failed' : pendingReviewCount > 0 || unmappedCount > 0 ? 'NeedsReview' : 'Verified'} />
          </div>
          <ul className="space-y-1.5 text-xs tnum">
            <li className="flex items-center justify-between">
              <span style={{ color: 'var(--on-surface-variant)' }}>Unapproved recommendations</span>
              <span className="font-bold" style={{ color: pendingReviewCount > 0 ? 'var(--warning)' : 'var(--positive)' }}>
                {pendingReviewCount} nights
              </span>
            </li>
            <li className="flex items-center justify-between">
              <span style={{ color: 'var(--on-surface-variant)' }}>Uncalibrated property policies</span>
              <span className="font-bold" style={{ color: uncalibratedCount > 0 ? 'var(--warning)' : 'var(--positive)' }}>
                {uncalibratedCount}/{a.totalProperties} units
              </span>
            </li>
            <li className="flex items-center justify-between">
              <span style={{ color: 'var(--on-surface-variant)' }}>Unmapped Beds24 channels (PMS)</span>
              <span className="font-bold" style={{ color: unmappedCount > 0 ? 'var(--warning)' : 'var(--positive)' }}>
                {unmappedCount}/{a.totalProperties} units
              </span>
            </li>
          </ul>
          <div className="flex items-center justify-between text-[11px] pt-2 border-t" style={{ borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}>
            <span>Emergency Pause: {emergencyPause ? 'ACTIVE' : 'Off'}</span>
            <div className="flex items-center gap-3">
              <button onClick={() => onOpenDynamicPricing()} className="font-bold underline" style={{ color: 'var(--secondary-container)' }}>
                Review Queue
              </button>
              <button onClick={onOpenAutomation} className="font-bold underline" style={{ color: 'var(--tertiary)' }}>
                Automation
              </button>
            </div>
          </div>
        </div>

        {/* Panel 3: Upcoming Demand Opportunities */}
        <div
          className="rounded-xl border p-4 flex flex-col justify-between space-y-3"
          style={{
            backgroundColor: 'var(--surface-container-lowest)',
            borderColor: 'var(--card-border)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4" style={{ color: 'var(--tertiary)' }} />
              <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                Upcoming Demand Opportunities
              </h3>
            </div>
            <span className="text-[11px] font-semibold tnum" style={{ color: 'var(--outline)' }}>
              {upcomingHolidays.length} holidays ahead
            </span>
          </div>
          {topDemandOpps.length > 0 ? (
            <div className="space-y-1.5 text-xs">
              {topDemandOpps.map((opp) => (
                <button
                  key={opp.id}
                  onClick={() => onInspectRec(opp)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-left hover:opacity-90"
                  style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                >
                  <span className="truncate font-semibold">{opp.property.name} · {opp.stayDate}</span>
                  <span className="font-bold tnum shrink-0 ml-2" style={{ color: 'var(--positive)' }}>
                    £{opp.baseRate} → £{opp.recommendedRate}
                  </span>
                </button>
              ))}
            </div>
          ) : upcomingHolidays.length > 0 ? (
            <div className="space-y-1.5 text-xs">
              {upcomingHolidays.map((h) => (
                <div key={h.date} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border" style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}>
                  <span className="font-semibold inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--tertiary)' }} />
                    {h.title}
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--outline)' }}>{h.date}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
              Run the pricing engine to surface high-demand uplift opportunities.
            </div>
          )}
          <div className="flex items-center justify-between text-[11px] pt-2 border-t" style={{ borderColor: 'var(--card-border)', color: 'var(--on-surface-variant)' }}>
            <span>Top uplift nights in queue</span>
            <button onClick={() => onOpenCalendarTab()} className="font-bold underline" style={{ color: 'var(--secondary-container)' }}>
              Open Calendar
            </button>
          </div>
        </div>
      </section>

      {/* Row 3: Chart + Portfolio Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <RevenuePacingChart
          monthlyTrend={a.monthlyTrend}
          avgLeadTimeDays={a.avgLeadTimeDays}
          cancellationRatePct={a.cancellationRatePct}
          totalRecommendations={recommendations.length}
        />
        <PortfolioDistributionCard
          totalRevenue={a.grossBookedRevenue}
          byChannel={a.byChannel}
          byTier={a.byTier}
          occupancyNext30Pct={a.next30DaysOccupancyPct}
        />
      </section>

      {/* Row 4: 4 Pricing Opportunity Cards */}
      <PricingOpportunitiesSection
        recommendations={recommendations}
        onApproveSingle={onApproveSingle}
        onApproveBatch={onApproveBatch}
        onInspect={onInspectRec}
        busy={busy}
      />

      {/* Row 5: Property Performance Matrix */}
      <PropertyPerformanceMatrix
        properties={a.byProperty}
        recommendations={recommendations}
        onSelectPropertyForCalendar={onOpenCalendarTab}
        onOpenDynamicPricing={onOpenDynamicPricing}
      />

      {/* Row 6: Bottom Calendar Preview & Pricing Intelligence */}
      <BottomCalendarAndIntelligence
        selectedProperty={calendarProperty}
        recommendations={recommendations}
        holidays={holidays}
        avgBaseRate={policyStats.avgBase}
        minFloorAvg={policyStats.minFloor}
        maxCeilingAvg={policyStats.maxCeiling}
        adr={a.adr}
        avgLeadTimeDays={a.avgLeadTimeDays}
        occupancyNext30Pct={a.next30DaysOccupancyPct}
        cancellationRatePct={a.cancellationRatePct}
        pendingCount={pendingReviewCount}
        onOpenCalendarTab={() => onOpenCalendarTab()}
        onInspectRec={onInspectRec}
      />
    </div>
  );
}
