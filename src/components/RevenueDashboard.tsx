'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarDays,
  Check,
  CheckCheck,
  Cpu,
  Download,
  FileBarChart2,
  Info,
  LayoutDashboard,
  LineChart,
  Menu,
  Moon,
  Network,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  MiniSparkline,
  PortfolioDistributionCard,
  RevenuePacingChart,
} from './OverviewCharts';
import {
  BottomCalendarAndIntelligence,
  MatrixPropertyRow,
  PricingOpportunitiesSection,
  PropertyPerformanceMatrix,
} from './OverviewSections';
import {
  PipelineConfidenceMeter,
  StatusBadge,
  WaterfallDeltaBar,
} from './StatusBadge';
import { PropertiesView } from './pages/PropertiesView';
import { PricingCalendarView } from './pages/PricingCalendarView';
import { RuleSimulatorPanel } from './pages/RuleSimulatorPanel';
import {
  CompetitorAnalysisView,
  MarketIntelligenceView,
  PerformanceReportsView,
  RevenueForecastingView,
} from './pages/AnalyticsSubPages';
import {
  IntegrationsView,
  PricingRulesView,
  PublishingAndAuditView,
  WorkspaceSettingsView,
} from './pages/OperationsSubPages';
import { MlShadowLabView } from './pages/MlLiveDemandPanels';
import { StrategySimulationView } from './pages/StrategySimulationView';

type NavId =
  | 'overview'
  | 'pricing-command'
  | 'market-demand'
  | 'predictive-ml'
  | 'strategy-sim'
  | 'portfolio-props'
  | 'automation-dist'
  | 'governance-control';

type ThemeMode = 'light' | 'dark';

interface PropertyWithPolicy {
  id: string;
  code: string;
  name: string;
  type: string;
  city: string | null;
  bedrooms: number;
  baseRate: number;
  weekendRate: number | null;
  currency: string;
  beds24Mapped: boolean;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string;
  coordinateStatus?: string;
  policy: {
    minFloorRate: number;
    maxCeilingRate: number;
    maxDailyChangePct: number;
    weekendMultiplier: number;
    defaultMinStay: number;
    autoPublishEnabled: boolean;
    autoApproveMaxChangePct: number;
    isCalibrated: boolean;
  } | null;
}

interface RecommendationRow {
  id: string;
  propertyId: string;
  stayDate: string;
  currency: string;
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
  constraintsAppliedJson: string;
  explanation: string;
  confidenceScore: number;
  dataQualityStatus: string;
  lifecycleState: string;
  approvedRate: number | null;
  approvedBy: string | null;
  channelStatus: string | null;
  lastSubmittedRate: number | null;
  lastVerifiedRate: number | null;
  verificationError: string | null;
  shadowModelRate: number | null;
  mlBookingProb: number | null;
  mlCancelProb: number | null;
  mlExpectedRevenue: number | null;
  mlEventImpactLiftPct: number | null;
  mlModelVersion: string | null;
  property: {
    id: string;
    name: string;
    code: string;
    city: string | null;
    beds24Mapped: boolean;
  };
}

interface OverviewPayload {
  analytics: {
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
    byChannel: Array<{ channel: string; bookings: number; cancelled: number; revenue: number }>;
    monthlyTrend: Array<{ month: string; revenue: number; bookings: number; cancelled: number }>;
    byProperty: MatrixPropertyRow[];
    byTier: Array<{ tier: string; unitCount: number; adr: number; revenue: number }>;
    byDayOfWeek: Array<{ day: string; bookings: number; revenue: number; adr: number }>;
    leadTimeBuckets: Array<{ bucket: string; total: number; cancelled: number; cancelRatePct: number; adr: number }>;
    forwardOnTheBooks30d: { bookings: number; nights: number; revenue: number };
  };
  emergencyPause: boolean;
  pmsBridgeConfigured: boolean;
  lastRun: {
    id: string;
    ruleSetVersion: string;
    horizonDays: number;
    status: string;
    propertyCount: number;
    recommendationCount: number;
    startedAt: string;
  } | null;
  lastBackfillAt: string | null;
  stateCounts: Record<string, number>;
  properties: PropertyWithPolicy[];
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
  holidays: Array<{ date: string; title: string }>;
}

const formatGbp = (n: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n);

const NAV_GROUPS: Array<{
  heading: string;
  items: Array<{ id: NavId; label: string; icon: typeof LayoutDashboard }>;
}> = [
  {
    heading: 'Intelligence & Pricing',
    items: [
      { id: 'overview', label: '01 · Executive Intelligence', icon: LayoutDashboard },
      { id: 'pricing-command', label: '02 · Pricing Command', icon: CalendarDays },
      { id: 'market-demand', label: '03 · Market & Demand', icon: LineChart },
      { id: 'predictive-ml', label: '04 · Predictive ML', icon: Sparkles },
    ],
  },
  {
    heading: 'Strategy & Assets',
    items: [
      { id: 'strategy-sim', label: '05 · Strategy & Sim', icon: TrendingUp },
      { id: 'portfolio-props', label: '06 · Portfolio & Assets', icon: Building2 },
    ],
  },
  {
    heading: 'Operations & Governance',
    items: [
      { id: 'automation-dist', label: '07 · Automation & Dist.', icon: Network },
      { id: 'governance-control', label: '08 · Governance & Control', icon: ShieldCheck },
    ],
  },
];

export function RevenueDashboard() {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [activeNav, setActiveNav] = useState<NavId>('overview');
  const [cmdTab, setCmdTab] = useState<'calendar' | 'queue'>('queue');
  const [marketTab, setMarketTab] = useState<'demand' | 'competitors'>('demand');
  const [mlTab, setMlTab] = useState<'forecasts' | 'models' | 'reports'>('forecasts');
  const [autoTab, setAutoTab] = useState<'rules' | 'integrations' | 'publishing'>('rules');
  const [govTab, setGovTab] = useState<'registry' | 'settings' | 'audit'>('registry');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendationRow[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('ALL');
  const [headerChannel, setHeaderChannel] = useState<string>('ALL');
  const [selectedState, setSelectedState] = useState<string>('ALL');
  const [selectedRecIds, setSelectedRecIds] = useState<Set<string>>(new Set());
  const [inspectedRec, setInspectedRec] = useState<RecommendationRow | null>(null);
  const [editRates, setEditRates] = useState<Record<string, string>>({});
  const [showSimulator, setShowSimulator] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem('iconic_theme') as ThemeMode | null;
    const mode: ThemeMode = saved === 'light' || saved === 'dark' ? saved : 'dark';
    setTheme(mode);
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.classList.toggle('dark', mode === 'dark');
  }, []);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    window.localStorage.setItem('iconic_theme', next);
  };

  const notify = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadData = useCallback(async () => {
    const [ovRes, recRes] = await Promise.all([
      fetch('/api/overview', { cache: 'no-store' }),
      fetch(
        `/api/recommendations?propertyId=${encodeURIComponent(selectedPropertyId)}&state=${encodeURIComponent(
          selectedState
        )}&limit=300`,
        { cache: 'no-store' }
      ),
    ]);
    const ovJson = await ovRes.json();
    const recJson = await recRes.json();
    if (ovRes.status === 401 || recRes.status === 401) {
      setAuthRequired(true);
      setOverview(null);
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.replace('/login');
      }
      return;
    }
    setAuthRequired(false);
    if (ovJson.success) setOverview(ovJson.data);
    if (recJson.success) {
      setRecommendations(recJson.data);
      if (recJson.data.length > 0 && !inspectedRec) {
        setInspectedRec(recJson.data[0]);
      }
    }
  }, [selectedPropertyId, selectedState, inspectedRec]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRunEngine = async () => {
    setBusyMessage('Running deterministic V1 pricing engine (30-day horizon)...');
    try {
      const res = await fetch('/api/pricing/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          horizonDays: 30,
          ...(selectedPropertyId !== 'ALL' ? { propertyId: selectedPropertyId } : {}),
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      notify(
        'ok',
        `Generated ${json.data.recommendationCount} recommendations across ${json.data.propertyCount} properties.`
      );
      await loadData();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Run failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleAction = async (payload: Record<string, unknown>, successText: string) => {
    setBusyMessage('Applying action...');
    try {
      const res = await fetch('/api/recommendations/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      notify('ok', successText);
      setSelectedRecIds(new Set());
      await loadData();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleToggleEmergencyPause = async () => {
    if (!overview) return;
    const next = !overview.emergencyPause;
    setBusyMessage(next ? 'Enabling emergency pause...' : 'Clearing emergency pause...');
    try {
      const res = await fetch('/api/rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'emergency_pause', emergencyPause: next }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      notify('ok', next ? 'Emergency publishing pause ACTIVE.' : 'Emergency pause cleared.');
      await loadData();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Failed to update emergency pause');
    } finally {
      setBusyMessage(null);
    }
  };

  const handlePolicySave = async (propertyId: string, patch: Record<string, number | boolean | string>) => {
    setBusyMessage('Saving property policy...');
    try {
      const res = await fetch('/api/rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'property_policy', propertyId, ...patch }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      notify('ok', 'Property pricing policy updated and audited.');
      await loadData();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Policy update failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSyncPmsNow = async () => {
    setBusyMessage('Syncing live snapshot from Iconic PMS...');
    try {
      const res = await fetch('/api/integrations/sync-pms', { method: 'POST' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      notify('ok', `Synced ${json.data.propertiesSynced} properties from Iconic PMS.`);
      await loadData();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Live PMS sync unavailable');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportCsv = () => {
    if (!overview) return;
    const rows = [
      ['Property', 'Code', 'BaseRate', 'Bookings', 'Cancellations', 'ADR', 'Revenue'],
      ...overview.analytics.byProperty.map((p) => [
        `"${p.name.replace(/"/g, '""')}"`,
        p.code,
        String(p.baseRate),
        String(p.bookings),
        String(p.cancellations),
        String(p.adr),
        String(p.revenue),
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iconic-revenue-portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const a = overview?.analytics;
  const approvedIds = useMemo(
    () =>
      recommendations
        .filter((r) => r.lifecycleState === 'Approved' || r.lifecycleState === 'EditedAndApproved')
        .map((r) => r.id),
    [recommendations]
  );

  const pendingAttentionCount =
    (overview?.stateCounts['NeedsReview'] ?? 0) + (overview?.stateCounts['Failed'] ?? 0);

  const calendarProperty = useMemo(() => {
    if (!overview?.properties.length) return null;
    if (selectedPropertyId !== 'ALL') {
      return overview.properties.find((p) => p.id === selectedPropertyId) || overview.properties[0];
    }
    return overview.properties[0];
  }, [overview, selectedPropertyId]);

  const channelFilteredAnalytics = useMemo(() => {
    if (!a) return null;
    if (headerChannel === 'ALL') return a;
    const ch = a.byChannel.find((c) => c.channel.toLowerCase() === headerChannel.toLowerCase());
    return {
      ...a,
      grossBookedRevenue: ch?.revenue ?? 0,
      activeBookingsCount: ch?.bookings ?? 0,
      cancelledCount: ch?.cancelled ?? 0,
    };
  }, [a, headerChannel]);

  const policyStats = useMemo(() => {
    const props = overview?.properties || [];
    if (props.length === 0) return { avgBase: 0, minFloor: 0, maxCeiling: 0 };
    const avgBase = props.reduce((acc, p) => acc + p.baseRate, 0) / props.length;
    const minFloor =
      props.reduce((acc, p) => acc + (p.policy?.minFloorRate ?? p.baseRate * 0.6), 0) / props.length;
    const maxCeiling =
      props.reduce((acc, p) => acc + (p.policy?.maxCeilingRate ?? p.baseRate * 2.5), 0) / props.length;
    return { avgBase, minFloor, maxCeiling };
  }, [overview]);

  const revSparkValues = useMemo(
    () => (a?.monthlyTrend.slice(-10).map((m) => m.revenue) || [10, 20]),
    [a]
  );
  const adrSparkValues = useMemo(
    () =>
      a?.monthlyTrend.slice(-10).map((m) => (m.bookings > 0 ? m.revenue / m.bookings : 0)) || [10, 20],
    [a]
  );

  const activeNavLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeNav)?.label || 'Overview';

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--surface)', color: 'var(--on-surface)' }}>
      {/* Fixed Left Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-screen w-64 z-50 flex flex-col justify-between overflow-y-auto border-r transition-transform lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{
          backgroundColor: 'var(--sidebar-bg)',
          borderColor: 'var(--card-border)',
          boxShadow: theme === 'dark' ? '0 20px 40px rgba(0,0,0,0.45)' : '0 1px 8px rgba(0,0,0,0.04)',
        }}
      >
        <div>
          {/* Brand Logo */}
          <div
            className="h-16 px-4 flex items-center justify-between border-b"
            style={{ borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs"
                style={{
                  backgroundColor: 'var(--secondary-container)',
                  color: 'var(--on-secondary)',
                }}
              >
                IS
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight leading-none" style={{ color: 'var(--primary)' }}>
                  ICONIC SPACES
                </div>
                <div
                  className="text-[10px] font-bold uppercase tracking-wider mt-1"
                  style={{ color: 'var(--tertiary-fixed-dim)' }}
                >
                  Revenue Intelligence
                </div>
              </div>
            </div>
            <button
              aria-label="Close sidebar"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 rounded"
              style={{ color: 'var(--outline)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Nav Groups */}
          <div className="px-3 py-2 space-y-3">
            {NAV_GROUPS.map((group) => (
              <div key={group.heading} className="space-y-0.5">
                <div
                  className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--outline)' }}
                >
                  {group.heading}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveNav(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-all text-left"
                      style={{
                        backgroundColor: active ? 'var(--secondary-fixed)' : 'transparent',
                        color: active ? 'var(--on-secondary-fixed)' : 'var(--on-surface-variant)',
                        border: active ? '1px solid var(--secondary-container)' : '1px solid transparent',
                        fontWeight: active ? 600 : 500,
                      }}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Portfolio & Controls Footer */}
        <div
          className="p-3 border-t space-y-2.5"
          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
        >
          <div
            className="flex items-center justify-between px-2.5 py-2 rounded-lg border"
            style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
          >
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 shrink-0" style={{ color: 'var(--tertiary-fixed-dim)' }} />
              <div>
                <div className="text-xs font-semibold" style={{ color: 'var(--primary)' }}>
                  Iconic Spaces UK
                </div>
                <div className="text-[10px] tnum" style={{ color: 'var(--on-surface-variant)' }}>
                  {overview?.analytics.totalProperties ?? 23} Cardiff Units
                </div>
              </div>
            </div>
            <ShieldCheck className="w-4 h-4" style={{ color: 'var(--secondary)' }} />
          </div>

          <button
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border"
            style={{
              backgroundColor: 'var(--surface-container-lowest)',
              borderColor: 'var(--card-border)',
              color: 'var(--on-surface)',
            }}
          >
            <span className="flex items-center gap-1.5">
              {theme === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Obsidian Meridian' : 'Enterprise Light'}</span>
            </span>
            <span style={{ color: 'var(--secondary)' }}>Switch</span>
          </button>

          <button
            onClick={() => {
              setActiveNav('governance-control');
              setGovTab('settings');
              setMobileMenuOpen(false);
            }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border"
            style={{
              backgroundColor: 'var(--surface-container-lowest)',
              borderColor: 'var(--card-border)',
              color: 'var(--on-surface)',
            }}
          >
            <span>Settings, Roles &amp; Users</span>
            <span style={{ color: 'var(--tertiary)' }}>Open</span>
          </button>

          <button
            onClick={handleToggleEmergencyPause}
            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border"
            style={{
              backgroundColor: overview?.emergencyPause
                ? 'var(--error-container)'
                : 'var(--surface-container-lowest)',
              borderColor: overview?.emergencyPause ? 'var(--error)' : 'var(--card-border)',
              color: overview?.emergencyPause ? 'var(--on-error-container)' : 'var(--on-surface-variant)',
            }}
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            <span>{overview?.emergencyPause ? 'Emergency Pause: ACTIVE' : 'Emergency Pause: Off'}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="lg:pl-64 min-h-screen flex flex-col">
        {/* Sticky Top Header */}
        <header
          className="sticky top-0 h-16 z-40 px-4 lg:px-6 border-b backdrop-blur-xl flex items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--header-bg)', borderColor: 'var(--card-border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border"
              style={{ borderColor: 'var(--card-border)' }}
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-bold uppercase tracking-wider hidden sm:inline" style={{ color: 'var(--outline)' }}>
              Portfolio
            </span>
            <span className="text-[11px] hidden sm:inline" style={{ color: 'var(--outline)' }}>
              /
            </span>
            <span className="text-sm font-bold truncate" style={{ color: 'var(--primary)' }}>
              {activeNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap justify-end">
            <div
              className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
            >
              <span className="relative flex h-2 w-2">
                <span
                  className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                  style={{ backgroundColor: 'var(--tertiary-fixed-dim)' }}
                />
                <span
                  className="relative inline-flex rounded-full h-2 w-2"
                  style={{ backgroundColor: 'var(--tertiary-fixed-dim)' }}
                />
              </span>
              <span style={{ color: 'var(--on-surface-variant)' }}>
                {overview?.pmsBridgeConfigured ? 'Live PMS Bridge' : 'Local DB Backfilled'}
              </span>
            </div>

            <select
              aria-label="Filter by property"
              value={selectedPropertyId}
              onChange={(e) => setSelectedPropertyId(e.target.value)}
              className="h-8 px-2.5 rounded-lg text-xs font-medium border max-w-[180px]"
              style={{
                backgroundColor: 'var(--surface-container-lowest)',
                borderColor: 'var(--card-border)',
                color: 'var(--on-surface)',
              }}
            >
              <option value="ALL">All {overview?.properties.length ?? 23} Properties</option>
              {overview?.properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <div
              className="hidden md:flex items-center p-0.5 rounded-lg border"
              style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
            >
              {(
                [
                  ['ALL', 'All Channels'],
                  ['Airbnb', 'Airbnb'],
                  ['Booking.com', 'Booking.com'],
                  ['VRBO', 'Vrbo'],
                ] as const
              ).map(([chId, label]) => (
                <button
                  key={chId}
                  onClick={() => setHeaderChannel(chId)}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: headerChannel === chId ? 'var(--secondary-container)' : 'transparent',
                    color: headerChannel === chId ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="p-1.5 rounded-lg border"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
              title="Switch theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              aria-label="Pending review notifications"
              onClick={() => {
                setCmdTab('queue');
                setActiveNav('pricing-command');
              }}
              className="relative p-1.5 rounded-lg border"
              style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
              title={`${pendingAttentionCount} recommendations awaiting review/attention`}
            >
              <Bell className="w-4 h-4" />
              {pendingAttentionCount > 0 && (
                <span
                  className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full text-[9px] font-bold flex items-center justify-center tnum"
                  style={{ backgroundColor: 'var(--error)', color: 'var(--on-error)' }}
                >
                  {pendingAttentionCount > 99 ? '99+' : pendingAttentionCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 px-4 lg:px-8 py-6 max-w-[1720px] w-full mx-auto space-y-6">
          {/* Operational Header Bar */}
          <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
                <span style={{ color: 'var(--tertiary-fixed-dim)' }}>Enterprise Yield Analytics</span>
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--tertiary-fixed-dim)' }} />
                <span style={{ color: 'var(--outline)' }}>ICONIC SPACES CARDIFF · PMS SOURCE OF TRUTH</span>
              </div>
              <h1 className="text-2xl md:text-[30px] font-bold tracking-tight mt-0.5" style={{ color: 'var(--primary)' }}>
                {activeNav === 'overview' ? 'Revenue Overview' : activeNavLabel}
              </h1>
              <p className="text-xs md:text-sm mt-0.5" style={{ color: 'var(--on-surface-variant)' }}>
                Proprietary dynamic pricing engine · Authorised commands route through Iconic PMS without bypassing PMS controls.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={() => setShowSimulator((s) => !s)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap"
                style={{
                  backgroundColor: showSimulator ? 'var(--secondary-fixed)' : 'var(--surface-container-lowest)',
                  borderColor: showSimulator ? 'var(--secondary-container)' : 'var(--card-border)',
                  color: showSimulator ? 'var(--on-secondary-fixed)' : 'var(--on-surface)',
                }}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--outline)' }} />
                <span>Rule Simulator</span>
              </button>

              <button
                onClick={handleExportCsv}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--surface-container-lowest)',
                  borderColor: 'var(--card-border)',
                  color: 'var(--on-surface)',
                }}
              >
                <Download className="w-3.5 h-3.5" style={{ color: 'var(--outline)' }} />
                <span>Export CSV</span>
              </button>

              <button
                onClick={handleRunEngine}
                disabled={Boolean(busyMessage)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-opacity disabled:opacity-55"
                style={{
                  backgroundColor: 'var(--secondary-container)',
                  color: 'var(--on-secondary)',
                  boxShadow: 'var(--glow-primary)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Run Re-Pricing Engine</span>
              </button>
            </div>
          </section>

          {busyMessage && (
            <div
              className="px-4 py-2.5 rounded-lg text-xs font-semibold border"
              style={{
                backgroundColor: 'var(--secondary-fixed)',
                borderColor: 'var(--secondary-container)',
                color: 'var(--on-secondary-fixed)',
              }}
            >
              {busyMessage}
            </div>
          )}

          {toast && (
            <div
              className="px-4 py-2.5 rounded-lg text-xs font-semibold border"
              style={{
                backgroundColor: toast.kind === 'ok' ? 'var(--positive-bg)' : 'var(--error-container)',
                borderColor: toast.kind === 'ok' ? 'var(--positive)' : 'var(--error)',
                color: toast.kind === 'ok' ? 'var(--positive)' : 'var(--on-error-container)',
              }}
            >
              {toast.text}
            </div>
          )}

          {authRequired && !overview && (
            <div
              className="max-w-md mx-auto my-12 rounded-2xl border p-6 space-y-4"
              style={{
                backgroundColor: 'var(--surface-container-lowest)',
                borderColor: 'var(--card-border)',
                boxShadow: 'var(--card-shadow)',
              }}
            >
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--tertiary)' }}>
                  ICONIC SPACES · OPERATOR AUTHENTICATION
                </div>
                <h2 className="text-xl font-bold mt-1" style={{ color: 'var(--primary)' }}>
                  Sign in to Revenue Intelligence
                </h2>
                <p className="text-xs mt-1" style={{ color: 'var(--on-surface-variant)' }}>
                  Production authentication is active. Sign in with your Iconic Spaces operator account to load live portfolio data, PMS sync, and ML controls.
                </p>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setLoginBusy(true);
                  setLoginError(null);
                  try {
                    const res = await fetch('/api/auth', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'login', email: loginEmail, password: loginPassword }),
                    });
                    const j = (await res.json()) as { success?: boolean; error?: string };
                    if (!j.success) {
                      setLoginError(j.error || 'Invalid credentials');
                    } else {
                      setLoginPassword('');
                      setAuthRequired(false);
                      await loadData();
                    }
                  } finally {
                    setLoginBusy(false);
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--on-surface-variant)' }}>
                    Operator Email
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="admin@iconic-spaces.co.uk"
                    className="w-full px-3 py-2 rounded-lg text-sm border"
                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)', color: 'var(--on-surface)' }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--on-surface-variant)' }}>
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter operator password"
                    className="w-full px-3 py-2 rounded-lg text-sm border"
                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)', color: 'var(--on-surface)' }}
                  />
                </div>
                {loginError && (
                  <div className="text-xs font-semibold" style={{ color: 'var(--error)' }}>
                    {loginError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loginBusy}
                  className="w-full py-2.5 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-55"
                  style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                >
                  {loginBusy ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            </div>
          )}

          {showSimulator && overview && (
            <RuleSimulatorPanel properties={overview.properties} holidays={overview.holidays} />
          )}

          {/* ===================== OVERVIEW ===================== */}
          {activeNav === 'overview' && a && channelFilteredAnalytics && (
            <div className="space-y-6">
              {/* 4 KPI Cards */}
              <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {/* KPI 1 */}
                <div
                  className="rounded-xl p-4 border flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--surface-container-lowest)',
                    borderColor: 'var(--card-border)',
                    boxShadow: 'var(--card-shadow)',
                  }}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                        Total Booked Revenue {headerChannel !== 'ALL' ? `(${headerChannel})` : ''}
                      </span>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="text-[28px] font-bold tnum metric-value" style={{ color: 'var(--primary)' }}>
                          {formatGbp(channelFilteredAnalytics.grossBookedRevenue)}
                        </span>
                        <span
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                          style={{ backgroundColor: 'var(--tertiary-fixed)', color: 'var(--on-tertiary-container)' }}
                        >
                          <ArrowUpRight className="w-3 h-3" />
                          {channelFilteredAnalytics.activeBookingsCount.toLocaleString()} stays
                        </span>
                      </div>
                    </div>
                    <Info className="w-4 h-4" style={{ color: 'var(--outline)' }} />
                  </div>
                  <div className="my-2">
                    <MiniSparkline values={revSparkValues} stroke="#3b82f6" fillId="kpiRevGrad" />
                  </div>
                  <div
                    className="flex items-center justify-between text-xs pt-2 border-t tnum"
                    style={{ borderColor: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}
                  >
                    <span>Sold nights: {a.soldRoomNights.toLocaleString()}</span>
                    <span className="font-semibold" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                      Real PMS + Smoobu
                    </span>
                  </div>
                </div>

                {/* KPI 2 */}
                <div
                  className="rounded-xl p-4 border flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--surface-container-lowest)',
                    borderColor: 'var(--card-border)',
                    boxShadow: 'var(--card-shadow)',
                  }}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                        Average Daily Rate (ADR)
                      </span>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="text-[28px] font-bold tnum metric-value" style={{ color: 'var(--primary)' }}>
                          £{a.adr.toFixed(0)}
                        </span>
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                          style={{ backgroundColor: 'var(--secondary-fixed)', color: 'var(--on-secondary-fixed)' }}
                        >
                          Base avg £{policyStats.avgBase.toFixed(0)}
                        </span>
                      </div>
                    </div>
                    <Info className="w-4 h-4" style={{ color: 'var(--outline)' }} />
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

                {/* KPI 3 */}
                <div
                  className="rounded-xl p-4 border flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--surface-container-lowest)',
                    borderColor: 'var(--card-border)',
                    boxShadow: 'var(--card-shadow)',
                  }}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                        Next 30-Day Occupancy
                      </span>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="text-[28px] font-bold tnum metric-value" style={{ color: 'var(--primary)' }}>
                          {a.next30DaysOccupancyPct}%
                        </span>
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                          style={{ backgroundColor: 'var(--warning-bg)', color: 'var(--warning)' }}
                        >
                          {a.cancellationRatePct}% cancel hist
                        </span>
                      </div>
                    </div>
                    <Info className="w-4 h-4" style={{ color: 'var(--outline)' }} />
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
                          title={`${m.month}: ${m.bookings} bookings`}
                        />
                      );
                    })}
                  </div>
                  <div
                    className="flex items-center justify-between text-xs pt-2 border-t tnum"
                    style={{ borderColor: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}
                  >
                    <span>{a.totalProperties} active units</span>
                    <span className="font-semibold" style={{ color: 'var(--secondary)' }}>
                      {a.cancelledCount.toLocaleString()} cancelled
                    </span>
                  </div>
                </div>

                {/* KPI 4 */}
                <div
                  className="rounded-xl p-4 border flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--surface-container-lowest)',
                    borderColor: 'var(--card-border)',
                    boxShadow: 'var(--card-shadow)',
                  }}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--outline)' }}>
                        RevPAR (30d Forward Est.)
                      </span>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="text-[28px] font-bold tnum metric-value" style={{ color: 'var(--primary)' }}>
                          £{((a.adr * a.next30DaysOccupancyPct) / 100).toFixed(0)}
                        </span>
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tnum"
                          style={{ backgroundColor: 'var(--tertiary-fixed)', color: 'var(--on-tertiary-container)' }}
                        >
                          {a.beds24MappedCount}/{a.totalProperties} Beds24
                        </span>
                      </div>
                    </div>
                    <Info className="w-4 h-4" style={{ color: 'var(--outline)' }} />
                  </div>
                  <div className="my-2">
                    <MiniSparkline values={revSparkValues.map((v) => v * 0.78)} stroke="#14b8a6" fillId="kpiRevparGrad" />
                  </div>
                  <div
                    className="flex items-center justify-between text-xs pt-2 border-t tnum"
                    style={{ borderColor: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}
                  >
                    <span>Pending review: {overview?.stateCounts['NeedsReview'] ?? 0}</span>
                    <span className="font-semibold" style={{ color: 'var(--primary)' }}>
                      Verified: {overview?.stateCounts['Verified'] ?? 0}
                    </span>
                  </div>
                </div>
              </section>

              {/* Section 3: Chart + Portfolio Distribution */}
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

              {/* Section 4: 4 Pricing Opportunity Cards */}
              <PricingOpportunitiesSection
                recommendations={recommendations}
                onApproveSingle={(id) =>
                  void handleAction({ action: 'approve', ids: [id] }, 'Approved recommendation.')
                }
                onApproveBatch={(ids) =>
                  void handleAction({ action: 'approve', ids }, `Approved ${ids.length} recommendations.`)
                }
                onInspect={(rec) => {
                  const full = recommendations.find((r) => r.id === rec.id);
                  if (full) setInspectedRec(full);
                  setCmdTab('queue');
                  setActiveNav('pricing-command');
                }}
                busy={Boolean(busyMessage)}
              />

              {/* Section 5: Property Performance Matrix */}
              <PropertyPerformanceMatrix
                properties={a.byProperty}
                recommendations={recommendations}
                onSelectPropertyForCalendar={(pid) => {
                  setSelectedPropertyId(pid);
                  setCmdTab('calendar');
                  setActiveNav('pricing-command');
                }}
                onOpenDynamicPricing={(pid) => {
                  setSelectedPropertyId(pid);
                  setCmdTab('queue');
                  setActiveNav('pricing-command');
                }}
              />

              {/* Section 6: Bottom Calendar Preview & Pricing Intelligence */}
              <BottomCalendarAndIntelligence
                selectedProperty={calendarProperty}
                recommendations={recommendations}
                holidays={overview?.holidays || []}
                avgBaseRate={policyStats.avgBase}
                minFloorAvg={policyStats.minFloor}
                maxCeilingAvg={policyStats.maxCeiling}
                adr={a.adr}
                avgLeadTimeDays={a.avgLeadTimeDays}
                occupancyNext30Pct={a.next30DaysOccupancyPct}
                cancellationRatePct={a.cancellationRatePct}
                pendingCount={overview?.stateCounts['NeedsReview'] ?? 0}
                onOpenCalendarTab={() => {
                  setCmdTab('calendar');
                  setActiveNav('pricing-command');
                }}
                onInspectRec={(rec) => {
                  const full = recommendations.find((r) => r.id === rec.id);
                  if (full) setInspectedRec(full);
                  setCmdTab('queue');
                  setActiveNav('pricing-command');
                }}
              />
            </div>
          )}

          {/* ===================== 06 PORTFOLIO & PROPERTY INTELLIGENCE ===================== */}
          {activeNav === 'portfolio-props' && a && overview && (
            <PropertiesView
              properties={overview.properties}
              matrixRows={a.byProperty}
              recommendations={recommendations}
              onRunForProperty={(pid) => {
                setBusyMessage('Running 30-day pricing for property...');
                void fetch('/api/pricing/run', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ propertyId: pid, horizonDays: 30 }),
                })
                  .then((r) => r.json())
                  .then((j) => {
                    if (!j.success) throw new Error(j.error);
                    notify('ok', `Generated ${j.data.recommendationCount} recommendations.`);
                    return loadData();
                  })
                  .catch((e) => notify('err', e instanceof Error ? e.message : 'Run failed'))
                  .finally(() => setBusyMessage(null));
              }}
              onBatchRunForProperties={(pids) => {
                setBusyMessage(`Batch re-pricing ${pids.length} properties...`);
                void fetch('/api/pricing/run', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ propertyIds: pids, horizonDays: 30 }),
                })
                  .then((r) => r.json())
                  .then((j) => {
                    if (!j.success) throw new Error(j.error);
                    notify('ok', `Batch generated ${j.data.recommendationCount} recommendations across ${pids.length} properties.`);
                    return loadData();
                  })
                  .catch((e) => notify('err', e instanceof Error ? e.message : 'Batch run failed'))
                  .finally(() => setBusyMessage(null));
              }}
              onOpenCalendar={(pid) => {
                setSelectedPropertyId(pid);
                setCmdTab('calendar');
                setActiveNav('pricing-command');
              }}
              onOpenDynamicPricing={(pid) => {
                setSelectedPropertyId(pid);
                setCmdTab('queue');
                setActiveNav('pricing-command');
              }}
              onOpenRules={() => {
                setAutoTab('rules');
                setActiveNav('automation-dist');
              }}
              busy={Boolean(busyMessage)}
            />
          )}

          {/* ===================== 02 PRICING COMMAND CENTRE (CALENDAR + QUEUE) ===================== */}
          {activeNav === 'pricing-command' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['queue', 'Nightly Queue & Factor Breakdown'],
                    ['calendar', 'Interactive 28-Day Yield Calendar'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setCmdTab(id)}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap !h-auto"
                    style={{
                      backgroundColor: cmdTab === id ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
                      borderColor: cmdTab === id ? 'var(--secondary-container)' : 'var(--card-border)',
                      color: cmdTab === id ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {cmdTab === 'calendar' && overview && (
                <PricingCalendarView
                  properties={overview.properties}
                  selectedPropertyId={calendarProperty?.id || overview.properties[0]?.id || ''}
                  onSelectProperty={(pid) => setSelectedPropertyId(pid)}
                  recommendations={recommendations}
                  holidays={overview.holidays}
                  onApproveIds={(ids) =>
                    void handleAction({ action: 'approve', ids }, `Approved ${ids.length} recommendations.`)
                  }
                  onEditApprove={(id, rate, reason) =>
                    void handleAction({ action: 'edit_approve', id, rate, reason }, `Edited & approved £${rate}.`)
                  }
                  onReject={(id, reason) =>
                    void handleAction({ action: 'reject', id, reason }, 'Rejected recommendation.')
                  }
                  onPushApproved={(ids) =>
                    void handleAction(
                      { action: 'publish', ids, publishToChannels: false },
                      `Dispatched ${ids.length} approved rates to Iconic PMS.`
                    )
                  }
                  busy={Boolean(busyMessage)}
                />
              )}

              {cmdTab === 'queue' && (
                <div className="space-y-4">
              <div
                className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3"
                style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by lifecycle state"
                    value={selectedState}
                    onChange={(e) => setSelectedState(e.target.value)}
                    className="h-8 px-2.5 rounded-lg text-xs font-medium border"
                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                  >
                    <option value="ALL">All States</option>
                    <option value="NeedsReview">NeedsReview</option>
                    <option value="Approved">Approved</option>
                    <option value="EditedAndApproved">EditedAndApproved</option>
                    <option value="Queued">Queued</option>
                    <option value="Submitted">Submitted</option>
                    <option value="Verified">Verified</option>
                    <option value="Failed">Failed</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                  <span className="text-xs tnum" style={{ color: 'var(--on-surface-variant)' }}>
                    {recommendations.length} eligible nights · {selectedRecIds.size} selected
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    disabled={selectedRecIds.size === 0 || Boolean(busyMessage)}
                    onClick={() =>
                      void handleAction(
                        { action: 'approve', ids: Array.from(selectedRecIds) },
                        `Approved ${selectedRecIds.size} recommendations.`
                      )
                    }
                    className="h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border disabled:opacity-40"
                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Approve Selected</span>
                  </button>

                  <button
                    disabled={approvedIds.length === 0 || Boolean(busyMessage)}
                    onClick={() =>
                      void handleAction(
                        {
                          action: 'publish',
                          ids: selectedRecIds.size > 0 ? Array.from(selectedRecIds) : approvedIds,
                          publishToChannels: false,
                        },
                        'Dispatched approved rates to Iconic PMS.'
                      )
                    }
                    className="h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                    style={{ backgroundColor: 'var(--secondary-container)', color: 'var(--on-secondary)' }}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Push Approved to PMS ({selectedRecIds.size > 0 ? selectedRecIds.size : approvedIds.length})</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div
                  className="xl:col-span-2 rounded-xl border overflow-hidden"
                  style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
                >
                  <div className="overflow-x-auto max-h-[620px]">
                    <table className="w-full text-xs">
                      <thead
                        className="sticky top-0 border-b"
                        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)', color: 'var(--outline)' }}
                      >
                        <tr className="text-left">
                          <th className="p-2.5 w-7">
                            <input
                              type="checkbox"
                              aria-label="Select all visible"
                              checked={
                                recommendations.length > 0 &&
                                recommendations.every((r) => selectedRecIds.has(r.id))
                              }
                              onChange={(e) => {
                                if (e.target.checked) setSelectedRecIds(new Set(recommendations.map((r) => r.id)));
                                else setSelectedRecIds(new Set());
                              }}
                            />
                          </th>
                          <th className="p-2.5">Date</th>
                          <th className="p-2.5">Property</th>
                          <th className="p-2.5 text-right">Base</th>
                          <th className="p-2.5 text-right">Known</th>
                          <th className="p-2.5 text-right">Rec.</th>
                          <th className="p-2.5 text-right">Shadow</th>
                          <th className="p-2.5">State</th>
                          <th className="p-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recommendations.map((rec) => {
                          const isSelected = inspectedRec?.id === rec.id;
                          const editVal = editRates[rec.id] ?? String(rec.approvedRate ?? rec.recommendedRate);
                          return (
                            <tr
                              key={rec.id}
                              onClick={() => setInspectedRec(rec)}
                              className="border-b cursor-pointer transition-colors"
                              style={{
                                borderColor: 'var(--surface-container)',
                                backgroundColor: isSelected ? 'var(--secondary-fixed)' : 'transparent',
                              }}
                            >
                              <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${rec.property.name} ${rec.stayDate}`}
                                  checked={selectedRecIds.has(rec.id)}
                                  onChange={(e) => {
                                    const next = new Set(selectedRecIds);
                                    if (e.target.checked) next.add(rec.id);
                                    else next.delete(rec.id);
                                    setSelectedRecIds(next);
                                  }}
                                />
                              </td>
                              <td className="p-2.5 tnum font-medium whitespace-nowrap">{rec.stayDate}</td>
                              <td className="p-2.5 font-semibold max-w-[160px] truncate">{rec.property.name}</td>
                              <td className="p-2.5 text-right tnum" style={{ color: 'var(--outline)' }}>£{rec.baseRate}</td>
                              <td className="p-2.5 text-right tnum" style={{ color: 'var(--outline)' }}>
                                {rec.currentKnownRate ? `£${rec.currentKnownRate}` : '—'}
                              </td>
                              <td className="p-2.5 text-right tnum font-bold">£{rec.approvedRate ?? rec.recommendedRate}</td>
                              <td className="p-2.5 text-right tnum" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                                {rec.shadowModelRate != null ? `£${rec.shadowModelRate}` : '—'}
                              </td>
                              <td className="p-2.5"><StatusBadge state={rec.lifecycleState} /></td>
                              <td className="p-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="number"
                                    aria-label={`Edit rate for ${rec.stayDate}`}
                                    value={editVal}
                                    onChange={(e) => setEditRates((prev) => ({ ...prev, [rec.id]: e.target.value }))}
                                    className="w-16 h-7 px-1.5 rounded border text-right tnum text-xs"
                                    style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                                  />
                                  <button
                                    title="Approve / Save Edited Rate"
                                    onClick={() => {
                                      const num = Number(editVal);
                                      if (num === rec.recommendedRate) {
                                        void handleAction({ action: 'approve', ids: [rec.id] }, 'Approved.');
                                      } else {
                                        void handleAction(
                                          { action: 'edit_approve', id: rec.id, rate: num, reason: 'Manual review adjustment' },
                                          `Edited & approved £${num}.`
                                        );
                                      }
                                    }}
                                    className="p-1.5 rounded border"
                                    style={{ borderColor: 'var(--card-border)', color: 'var(--positive)' }}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    title="Reject Recommendation"
                                    onClick={() =>
                                      void handleAction(
                                        { action: 'reject', id: rec.id, reason: 'Rejected in operator review' },
                                        'Rejected.'
                                      )
                                    }
                                    className="p-1.5 rounded border"
                                    style={{ borderColor: 'var(--card-border)', color: 'var(--error)' }}
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div
                  className="p-5 rounded-xl border space-y-4 h-fit"
                  style={{ backgroundColor: 'var(--surface-container-lowest)', borderColor: 'var(--card-border)' }}
                >
                  {inspectedRec ? (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                            Recommendation Explainability
                          </div>
                          <h3 className="text-base font-bold mt-0.5">{inspectedRec.property.name}</h3>
                          <div className="text-xs tnum" style={{ color: 'var(--on-surface-variant)' }}>
                            Stay date: {inspectedRec.stayDate} · Min stay: {inspectedRec.minStay}n
                          </div>
                        </div>
                        <StatusBadge state={inspectedRec.lifecycleState} />
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-3 border-t" style={{ borderColor: 'var(--card-border)' }}>
                        <div>
                          <div className="text-[11px]" style={{ color: 'var(--outline)' }}>Calculated</div>
                          <div className="text-lg font-bold tnum">£{inspectedRec.calculatedRate.toFixed(0)}</div>
                        </div>
                        <div>
                          <div className="text-[11px]" style={{ color: 'var(--outline)' }}>Recommended</div>
                          <div className="text-lg font-bold tnum" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                            £{inspectedRec.recommendedRate}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px]" style={{ color: 'var(--outline)' }}>Verified</div>
                          <div className="text-lg font-bold tnum">
                            {inspectedRec.lastVerifiedRate ? `£${inspectedRec.lastVerifiedRate}` : '—'}
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-semibold mb-2">Waterfall Delta Bar (Factor Trace)</div>
                        <WaterfallDeltaBar
                          baseRate={inspectedRec.baseRate}
                          recommendedRate={inspectedRec.recommendedRate}
                          factors={{
                            seasonality: inspectedRec.factorSeasonality,
                            dayOfWeek: inspectedRec.factorDayOfWeek,
                            occupancy: inspectedRec.factorOccupancy,
                            leadTime: inspectedRec.factorLeadTime,
                            event: inspectedRec.factorEvent,
                            market: inspectedRec.factorMarket,
                          }}
                        />
                      </div>

                      <div>
                        <div className="text-xs font-semibold mb-1.5">Pipeline Confidence Meter</div>
                        <PipelineConfidenceMeter
                          score={inspectedRec.confidenceScore}
                          quality={inspectedRec.dataQualityStatus}
                        />
                      </div>

                      <div
                        className="p-3 rounded-lg text-xs border"
                        style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--card-border)' }}
                      >
                        <div className="font-semibold mb-1">Calculation Summary (Deterministic Baseline)</div>
                        <p style={{ color: 'var(--on-surface-variant)' }}>{inspectedRec.explanation}</p>
                      </div>

                      {inspectedRec.shadowModelRate != null && (
                        <div
                          className="p-3 rounded-lg text-xs border space-y-1.5"
                          style={{ backgroundColor: 'var(--surface-container-low)', borderColor: 'var(--tertiary-fixed-dim)' }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold" style={{ color: 'var(--tertiary-fixed-dim)' }}>
                              ML Constrained Shadow Comparison
                            </span>
                            <span className="font-mono text-[10px]" style={{ color: 'var(--outline)' }}>
                              {inspectedRec.mlModelVersion}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 tnum">
                            <div>
                              <div className="text-[10px]" style={{ color: 'var(--outline)' }}>Shadow Rate</div>
                              <div className="font-bold">£{inspectedRec.shadowModelRate}</div>
                            </div>
                            <div>
                              <div className="text-[10px]" style={{ color: 'var(--outline)' }}>P(Book)</div>
                              <div className="font-bold">{Math.round((inspectedRec.mlBookingProb ?? 0) * 100)}%</div>
                            </div>
                            <div>
                              <div className="text-[10px]" style={{ color: 'var(--outline)' }}>P(Cancel)</div>
                              <div className="font-bold">{Math.round((inspectedRec.mlCancelProb ?? 0) * 100)}%</div>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                      Select a recommendation row to inspect its factor trace.
                    </p>
                  )}
                </div>
              </div>
            </div>
              )}
            </div>
          )}

          {/* ===================== 03 MARKET & DEMAND INTELLIGENCE ===================== */}
          {activeNav === 'market-demand' && a && overview && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['demand', 'Live Demand Radar & Geo Map'],
                    ['competitors', 'Competitor Monitoring & Peer Benchmarks'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setMarketTab(id)}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap !h-auto"
                    style={{
                      backgroundColor: marketTab === id ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
                      borderColor: marketTab === id ? 'var(--secondary-container)' : 'var(--card-border)',
                      color: marketTab === id ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {marketTab === 'demand' ? (
                <MarketIntelligenceView analytics={a} holidays={overview.holidays} properties={overview.properties} />
              ) : (
                <CompetitorAnalysisView
                  analytics={a}
                  onInspectProperty={(pid) => {
                    setSelectedPropertyId(pid);
                    setCmdTab('queue');
                    setActiveNav('pricing-command');
                  }}
                />
              )}
            </div>
          )}

          {/* ===================== 04 PREDICTIVE INTELLIGENCE ===================== */}
          {activeNav === 'predictive-ml' && a && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['forecasts', 'Forecasts, Elasticity & Lead-Time Risk'],
                    ['models', 'ML Models & Shadow Divergence'],
                    ['reports', 'Performance Ledger & CSV Export'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setMlTab(id)}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap !h-auto"
                    style={{
                      backgroundColor: mlTab === id ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
                      borderColor: mlTab === id ? 'var(--secondary-container)' : 'var(--card-border)',
                      color: mlTab === id ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {mlTab === 'forecasts' && (
                <RevenueForecastingView analytics={a} totalRecommendations={recommendations.length} />
              )}
              {mlTab === 'models' && <MlShadowLabView />}
              {mlTab === 'reports' && (
                <PerformanceReportsView analytics={a} onExportCsv={handleExportCsv} />
              )}
            </div>
          )}

          {/* ===================== 05 REVENUE STRATEGY & SIMULATION ===================== */}
          {activeNav === 'strategy-sim' && a && overview && (
            <StrategySimulationView
              analytics={a}
              properties={overview.properties}
              holidays={overview.holidays}
            />
          )}

          {/* ===================== 07 AUTOMATION & DISTRIBUTION ===================== */}
          {activeNav === 'automation-dist' && overview && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['rules', 'Pricing Rules & Safeguards'],
                    ['integrations', 'PMS & Channel Integrations'],
                    ['publishing', 'Publishing Queue & Rollback'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setAutoTab(id)}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap !h-auto"
                    style={{
                      backgroundColor: autoTab === id ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
                      borderColor: autoTab === id ? 'var(--secondary-container)' : 'var(--card-border)',
                      color: autoTab === id ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {autoTab === 'rules' && (
                <PricingRulesView
                  properties={overview.properties}
                  onSavePolicy={(pid, patch) => void handlePolicySave(pid, patch)}
                  onOpenSimulator={() => setActiveNav('strategy-sim')}
                  busy={Boolean(busyMessage)}
                />
              )}
              {autoTab === 'integrations' && (
                <IntegrationsView
                  pmsBridgeConfigured={overview.pmsBridgeConfigured}
                  properties={overview.properties}
                  totalReservations={overview.analytics.totalReservations}
                  holidayCount={overview.holidays.length}
                  onSyncPmsNow={() => void handleSyncPmsNow()}
                  busy={Boolean(busyMessage)}
                />
              )}
              {autoTab === 'publishing' && (
                <PublishingAndAuditView
                  jobs={overview.jobs}
                  auditEvents={overview.auditEvents}
                  onRollback={(jobId, propName, stayDate) =>
                    void handleAction(
                      { action: 'rollback', jobId },
                      `Rolled back ${propName} (${stayDate}) via PMS.`
                    )
                  }
                  busy={Boolean(busyMessage)}
                />
              )}
            </div>
          )}

          {/* ===================== 08 MODEL GOVERNANCE & SYSTEM CONTROL ===================== */}
          {activeNav === 'governance-control' && overview && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['registry', 'Model Registry & Shadow Lab'],
                    ['settings', 'Settings, Roles & Users'],
                    ['audit', 'Publishing & Audit Trail'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setGovTab(id)}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap !h-auto"
                    style={{
                      backgroundColor: govTab === id ? 'var(--secondary-container)' : 'var(--surface-container-lowest)',
                      borderColor: govTab === id ? 'var(--secondary-container)' : 'var(--card-border)',
                      color: govTab === id ? 'var(--on-secondary)' : 'var(--on-surface-variant)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {govTab === 'registry' && <MlShadowLabView />}
              {govTab === 'settings' && (
                <WorkspaceSettingsView
                  properties={overview.properties}
                  emergencyPause={overview.emergencyPause}
                  pmsBridgeConfigured={overview.pmsBridgeConfigured}
                  onToggleEmergencyPause={() => void handleToggleEmergencyPause()}
                  onOpenMlLab={() => setGovTab('registry')}
                  busy={Boolean(busyMessage)}
                />
              )}
              {govTab === 'audit' && (
                <PublishingAndAuditView
                  jobs={overview.jobs}
                  auditEvents={overview.auditEvents}
                  onRollback={(jobId, propName, stayDate) =>
                    void handleAction(
                      { action: 'rollback', jobId },
                      `Rolled back ${propName} (${stayDate}) via PMS.`
                    )
                  }
                  busy={Boolean(busyMessage)}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
