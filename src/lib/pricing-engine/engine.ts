export const RULE_SET_VERSION = 'v1-deterministic-baseline';

export interface PricingEngineInputs {
  propertyId: string;
  stayDate: string; // YYYY-MM-DD (property-local calendar)
  currency: string;
  baseRate: number;
  weekendRate?: number | null;
  currentKnownRate?: number | null;
  defaultMinStay: number;

  // Policy constraints
  minFloorRate: number;
  maxCeilingRate: number;
  maxDailyChangePct: number;
  weekendMultiplier: number;
  roundingStep: number;
  excludedDates: string[];
  manualOverride?: { price: number; minStay?: number; reason?: string } | null;

  // Demand & calendar context
  isOccupiedOrBlocked: boolean;
  daysUntilStay: number;
  portfolioOccupancyNext30Pct: number; // 0..100
  propertyOccupancyNext30Pct?: number | null; // 0..100
  holidayTitle?: string | null;
  localEventTitle?: string | null;
  localEventMultiplier?: number | null;
  lastIngestionAt?: Date | null;
  now?: Date;
}

export interface PricingEngineOutput {
  eligible: boolean;
  ineligibleReason?: string;
  stayDate: string;
  currency: string;
  baseRate: number;
  calculatedRate: number;
  recommendedRate: number;
  currentKnownRate: number | null;
  minStay: number;
  factors: {
    seasonality: number;
    dayOfWeek: number;
    occupancy: number;
    leadTime: number;
    event: number;
    market: number;
  };
  constraintsApplied: string[];
  explanation: string;
  confidenceScore: number;
  dataQualityStatus: 'Valid' | 'Stale' | 'Insufficient';
}

function roundToStep(value: number, step: number): number {
  const safeStep = step >= 1 ? step : 1;
  return Math.round(value / safeStep) * safeStep;
}

/**
 * Pure deterministic V1 pricing calculation.
 * Never mutates base rates, never accesses UI/provider payloads, and never auto-publishes.
 */
export function calculateNightlyRecommendation(input: PricingEngineInputs): PricingEngineOutput {
  const now = input.now ?? new Date();
  const constraintsApplied: string[] = [];

  if (input.baseRate <= 0 || !Number.isFinite(input.baseRate)) {
    return {
      eligible: false,
      ineligibleReason: 'Missing or invalid property base rate',
      stayDate: input.stayDate,
      currency: input.currency,
      baseRate: input.baseRate,
      calculatedRate: 0,
      recommendedRate: 0,
      currentKnownRate: input.currentKnownRate ?? null,
      minStay: input.defaultMinStay,
      factors: { seasonality: 1, dayOfWeek: 1, occupancy: 1, leadTime: 1, event: 1, market: 1 },
      constraintsApplied: ['INVALID_BASE_RATE'],
      explanation: 'Cannot generate recommendation: configured base rate is missing or non-positive.',
      confidenceScore: 0,
      dataQualityStatus: 'Insufficient',
    };
  }

  if (input.isOccupiedOrBlocked) {
    return {
      eligible: false,
      ineligibleReason: 'Date is already booked or blocked',
      stayDate: input.stayDate,
      currency: input.currency,
      baseRate: input.baseRate,
      calculatedRate: input.currentKnownRate ?? input.baseRate,
      recommendedRate: input.currentKnownRate ?? input.baseRate,
      currentKnownRate: input.currentKnownRate ?? null,
      minStay: input.defaultMinStay,
      factors: { seasonality: 1, dayOfWeek: 1, occupancy: 1, leadTime: 1, event: 1, market: 1 },
      constraintsApplied: ['UNAVAILABLE_INVENTORY'],
      explanation: 'Stay date is already occupied or blocked in PMS; no publishable recommendation emitted.',
      confidenceScore: 1,
      dataQualityStatus: 'Valid',
    };
  }

  if (input.excludedDates.includes(input.stayDate)) {
    return {
      eligible: false,
      ineligibleReason: 'Stay date is in excluded dates list',
      stayDate: input.stayDate,
      currency: input.currency,
      baseRate: input.baseRate,
      calculatedRate: input.currentKnownRate ?? input.baseRate,
      recommendedRate: input.currentKnownRate ?? input.baseRate,
      currentKnownRate: input.currentKnownRate ?? null,
      minStay: input.defaultMinStay,
      factors: { seasonality: 1, dayOfWeek: 1, occupancy: 1, leadTime: 1, event: 1, market: 1 },
      constraintsApplied: ['EXCLUDED_DATE'],
      explanation: 'Stay date is excluded by property pricing policy.',
      confidenceScore: 1,
      dataQualityStatus: 'Valid',
    };
  }

  // Data freshness check (> 48h old -> Stale)
  let dataQualityStatus: 'Valid' | 'Stale' | 'Insufficient' = 'Valid';
  let confidenceScore = 0.82;
  if (!input.lastIngestionAt) {
    dataQualityStatus = 'Stale';
    confidenceScore = 0.55;
    constraintsApplied.push('MISSING_INGESTION_TIMESTAMP');
  } else {
    const ageHours = (now.getTime() - input.lastIngestionAt.getTime()) / 3600000;
    if (ageHours > 48) {
      dataQualityStatus = 'Stale';
      confidenceScore = 0.5;
      constraintsApplied.push('STALE_INPUT_DATA');
    }
  }

  // Precedence 2: Explicit manual date override (still bounded by hard floor/ceiling)
  if (input.manualOverride && input.manualOverride.price > 0) {
    const bounded = Math.min(input.maxCeilingRate, Math.max(input.minFloorRate, input.manualOverride.price));
    const rounded = roundToStep(bounded, input.roundingStep);
    constraintsApplied.push('MANUAL_DATE_OVERRIDE');
    if (bounded !== input.manualOverride.price) {
      constraintsApplied.push('HARD_FLOOR_OR_CEILING_CLAMP');
    }
    return {
      eligible: true,
      stayDate: input.stayDate,
      currency: input.currency,
      baseRate: input.baseRate,
      calculatedRate: input.manualOverride.price,
      recommendedRate: rounded,
      currentKnownRate: input.currentKnownRate ?? null,
      minStay: input.manualOverride.minStay ?? input.defaultMinStay,
      factors: { seasonality: 1, dayOfWeek: 1, occupancy: 1, leadTime: 1, event: 1, market: 1 },
      constraintsApplied,
      explanation: `Manual override applied (${input.manualOverride.reason || 'Operator override'}), bounded to [${input.minFloorRate}, ${input.maxCeilingRate}].`,
      confidenceScore,
      dataQualityStatus,
    };
  }

  const d = new Date(`${input.stayDate}T12:00:00.000Z`);
  const month = d.getUTCMonth() + 1; // 1..12
  const dow = d.getUTCDay(); // 0=Sun..6=Sat

  // F_s: Uncalibrated seasonal curve (UK hospitality baseline; requires Iconic validation)
  const seasonality =
    month >= 6 && month <= 8 ? 1.12 : month === 12 ? 1.08 : month <= 2 ? 0.92 : 1.0;

  // F_d: Day-of-week factor (Friday/Saturday use configured weekendRate ratio or multiplier, capped to prevent extreme compounding)
  let dayOfWeek = 1.0;
  if (dow === 5 || dow === 6) {
    const rawDow =
      input.weekendRate && input.weekendRate > 0
        ? Number((input.weekendRate / input.baseRate).toFixed(3))
        : input.weekendMultiplier;
    dayOfWeek = Math.min(1.45, Math.max(0.85, rawDow));
  } else if (dow === 0) {
    dayOfWeek = 1.03;
  }

  // F_o: Occupancy/demand pace factor (prefers property-level pace when provided)
  const occ = input.propertyOccupancyNext30Pct ?? input.portfolioOccupancyNext30Pct;
  const occupancy = occ >= 75 ? 1.12 : occ >= 55 ? 1.05 : occ <= 25 ? 0.94 : 1.0;

  // F_l: Lead-time factor (moderate last-minute softening, far-out protection)
  const leadTime =
    input.daysUntilStay <= 2
      ? 0.92
      : input.daysUntilStay <= 6
      ? 0.96
      : input.daysUntilStay >= 60
      ? 1.06
      : 1.0;

  // F_e: Bank Holiday or proximity-matched Local Event adjustment
  const event = input.holidayTitle
    ? 1.12
    : input.localEventTitle
    ? Math.min(1.22, Math.max(1.04, input.localEventMultiplier ?? 1.1))
    : 1.0;

  // F_m: Market adjustment neutral (1.0) in V1 until external market provider is connected
  const market = 1.0;

  const combinedMult = Math.min(
    1.65,
    Math.max(0.7, seasonality * dayOfWeek * occupancy * leadTime * event * market)
  );
  const rawCalculated = input.baseRate * combinedMult;
  const calculatedRate = Number(rawCalculated.toFixed(2));

  // Precedence 3: Hard floor & ceiling
  let constrained = Math.min(input.maxCeilingRate, Math.max(input.minFloorRate, rawCalculated));
  if (constrained < rawCalculated) constraintsApplied.push('CEILING_CLAMP');
  if (constrained > rawCalculated) constraintsApplied.push('FLOOR_CLAMP');

  // Max daily change bound vs current known rate (only when known rate is sane and not a multi-night/blocker outlier)
  const knownIsSane = Boolean(
    input.currentKnownRate &&
      input.currentKnownRate >= input.minFloorRate &&
      input.currentKnownRate <= input.maxCeilingRate &&
      input.currentKnownRate <= input.baseRate * 3
  );
  if (knownIsSane && input.currentKnownRate && input.maxDailyChangePct > 0) {
    const maxUp = input.currentKnownRate * (1 + input.maxDailyChangePct / 100);
    const maxDown = input.currentKnownRate * Math.max(0.1, 1 - input.maxDailyChangePct / 100);
    if (constrained > maxUp) {
      constrained = maxUp;
      constraintsApplied.push('MAX_DAILY_INCREASE_BOUND');
    } else if (constrained < maxDown) {
      constrained = maxDown;
      constraintsApplied.push('MAX_DAILY_DECREASE_BOUND');
    }
    // Re-enforce hard floor/ceiling after change bound
    constrained = Math.min(input.maxCeilingRate, Math.max(input.minFloorRate, constrained));
  } else if (input.currentKnownRate && input.currentKnownRate > 0 && !knownIsSane) {
    constraintsApplied.push('OUTLIER_KNOWN_RATE_IGNORED');
  }

  const recommendedRate = roundToStep(constrained, input.roundingStep);

  const reasons: string[] = [`Base £${input.baseRate}`];
  if (seasonality !== 1) reasons.push(`Season ${seasonality.toFixed(2)}x`);
  if (dayOfWeek !== 1) reasons.push(`Day-of-week ${dayOfWeek.toFixed(2)}x`);
  if (occupancy !== 1) reasons.push(`Pace ${occupancy.toFixed(2)}x (${Math.round(occ)}% 30d occ)`);
  if (leadTime !== 1) reasons.push(`Lead time ${leadTime.toFixed(2)}x (${input.daysUntilStay}d)`);
  if (input.holidayTitle) reasons.push(`UK Bank Holiday (${input.holidayTitle}) ${event.toFixed(2)}x`);
  else if (input.localEventTitle) reasons.push(`Local Event (${input.localEventTitle}) ${event.toFixed(2)}x`);
  if (constraintsApplied.length > 0) reasons.push(`Constraints: ${constraintsApplied.join(', ')}`);

  return {
    eligible: true,
    stayDate: input.stayDate,
    currency: input.currency,
    baseRate: input.baseRate,
    calculatedRate,
    recommendedRate,
    currentKnownRate: input.currentKnownRate ?? null,
    minStay:
      input.holidayTitle || input.localEventTitle
        ? Math.max(input.defaultMinStay, 2)
        : input.defaultMinStay,
    factors: {
      seasonality,
      dayOfWeek,
      occupancy,
      leadTime,
      event,
      market,
    },
    constraintsApplied,
    explanation: reasons.join(' · '),
    confidenceScore,
    dataQualityStatus,
  };
}

