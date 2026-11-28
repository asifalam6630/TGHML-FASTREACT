/**
 * TURAG Planning Board — Pure Line Planning & Process Timeline (FRP) Engine
 * All date operations use UTC calendar math on YYYY-MM-DD strings so Friday weekly off
 * is 100% consistent across all browser/server timezones.
 */

import {
  CalendarDay,
  DailyPlan,
  DayOverrideEntry,
  DownstreamImpactWarning,
  Factory,
  HolidayEntry,
  LineSuggestion,
  PlanCard,
  PlanException,
  ProcessKey,
  ProcessOffsetSetting,
  ProcessRoute,
  ProcessStartOverride,
  ProductionLine,
  PrtEmbMode,
  RampProfile,
  Unit
} from '../types';

export const OVERRIDE_REASONS: string[] = [
  'Fabric delay',
  'Print/Emb delay',
  'Line absenteeism',
  'Machine breakdown',
  'Buyer change',
  'Power/Gas outage',
  'Other'
];

export const DEFAULT_RAMP_PROFILES: RampProfile[] = [
  {
    id: 'ramp-standard-500',
    name: 'Standard 500 (Default)',
    mode: 'pcs',
    values: [500, 800, 1000],
    description: 'Day 1: 500 pcs · Day 2: 800 pcs · Day 3+: Day Target'
  },
  {
    id: 'ramp-percent-50-80',
    name: '% of Target (50/80/100%)',
    mode: 'percent',
    values: [50, 80, 100],
    description: 'Day 1: 50% · Day 2: 80% · Day 3+: 100% of Day Target'
  },
  {
    id: 'ramp-complex-style',
    name: 'Complex Style',
    mode: 'pcs',
    values: [150, 350, 550, 734, 800],
    description: 'Day 1: 150 · Day 2: 350 · Day 3: 550 · Day 4: 734 · Day 5: 800 · Day 6+: Day Target'
  }
];

export const DEFAULT_PROCESS_OFFSETS: ProcessOffsetSetting[] = [
  {
    id: 'off-fab-solid',
    process: 'FAB_SOLID',
    label: 'Finish Fabric Delv (Solid)',
    routes: ['Solid'],
    offsetWorkingDays: -3,
    sequentialOffsetWorkingDays: -3
  },
  {
    id: 'off-fab-pe',
    process: 'FAB_PE',
    label: 'Finish Fabric Delv (Prt/Emb)',
    routes: ['Prt', 'Emb', 'Prt+Emb'],
    offsetWorkingDays: -4,
    sequentialOffsetWorkingDays: -5
  },
  {
    id: 'off-cut-solid',
    process: 'CUT_SOLID',
    label: 'Cutting (Solid)',
    routes: ['Solid'],
    offsetWorkingDays: -2,
    sequentialOffsetWorkingDays: -2
  },
  {
    id: 'off-cut-pe',
    process: 'CUT_PE',
    label: 'Cutting (Prt/Emb)',
    routes: ['Prt', 'Emb', 'Prt+Emb'],
    offsetWorkingDays: -3,
    sequentialOffsetWorkingDays: -4
  },
  {
    id: 'off-print',
    process: 'PRINT',
    label: 'Printing',
    routes: ['Prt', 'Prt+Emb'],
    offsetWorkingDays: -2,
    sequentialOffsetWorkingDays: -3
  },
  {
    id: 'off-emb',
    process: 'EMB',
    label: 'Embroidery',
    routes: ['Emb', 'Prt+Emb'],
    offsetWorkingDays: -2,
    sequentialOffsetWorkingDays: -2
  },
  {
    id: 'off-sew',
    process: 'SEW',
    label: 'Sewing',
    routes: ['Solid', 'Prt', 'Emb', 'Prt+Emb'],
    offsetWorkingDays: 0,
    sequentialOffsetWorkingDays: 0
  },
  {
    id: 'off-fin',
    process: 'FIN',
    label: 'Finishing',
    routes: ['Solid', 'Prt', 'Emb', 'Prt+Emb'],
    offsetWorkingDays: 1,
    sequentialOffsetWorkingDays: 1
  }
];

export const PROCESS_ORDER: ProcessKey[] = [
  'FAB_SOLID',
  'FAB_PE',
  'CUT_SOLID',
  'CUT_PE',
  'PRINT',
  'EMB',
  'SEW',
  'FIN'
];

export const PROCESS_LABELS: Record<ProcessKey, string> = {
  FAB_SOLID: 'Finish Fabric Delv (Solid)',
  FAB_PE: 'Finish Fabric Delv (Prt/Emb)',
  CUT_SOLID: 'Cutting (Solid)',
  CUT_PE: 'Cutting (Prt/Emb)',
  PRINT: 'Printing',
  EMB: 'Embroidery',
  SEW: 'Sewing',
  FIN: 'Finishing'
};

export interface CalendarContext {
  weeklyOffDay?: number; // Default 5 = Friday
  holidays?: HolidayEntry[];
  calendarData?: Record<string, CalendarDay>;
  factoryId?: string;
}

/** Parse YYYY-MM-DD into a UTC Date (midnight UTC) */
export function parseIsoDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

/** Format a UTC Date into YYYY-MM-DD */
export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Add calendar days to YYYY-MM-DD */
export function addCalendarDays(dateStr: string, days: number): string {
  const dt = parseIsoDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatIsoDate(dt);
}

/** Day of week in UTC: 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat */
export function getDayOfWeekUtc(dateStr: string): number {
  return parseIsoDate(dateStr).getUTCDay();
}

/** Determine whether a date (YYYY-MM-DD) is a factory working day */
export function isWorkingDay(dateStr: string, ctx: CalendarContext = {}): boolean {
  const weeklyOff = ctx.weeklyOffDay ?? 5; // Friday default
  const dow = getDayOfWeekUtc(dateStr);

  // Check explicit HolidayEntry list first (including Friday working overrides)
  if (ctx.holidays && ctx.holidays.length > 0) {
    const match = ctx.holidays.find(
      h => h.dateStr === dateStr && (!h.factoryId || !ctx.factoryId || h.factoryId === ctx.factoryId)
    );
    if (match) {
      return Boolean(match.isWorkingOverride);
    }
  }

  // Check calendarData map if provided
  if (ctx.calendarData && ctx.calendarData[dateStr]) {
    const day = ctx.calendarData[dateStr];
    if (day.isFridayWorkingOverride) return true;
    return !day.isHoliday;
  }

  return dow !== weeklyOff;
}

/** Advance or rewind by N working days (offset can be negative, zero, or positive) */
export function shiftWorkingDays(dateStr: string, offset: number, ctx: CalendarContext = {}): string {
  let current = dateStr;
  if (offset === 0) {
    while (!isWorkingDay(current, ctx)) {
      current = addCalendarDays(current, 1);
    }
    return current;
  }

  const step = offset > 0 ? 1 : -1;
  let remaining = Math.abs(offset);
  let guard = 0;

  while (remaining > 0 && guard < 1500) {
    current = addCalendarDays(current, step);
    if (isWorkingDay(current, ctx)) {
      remaining--;
    }
    guard++;
  }
  return current;
}

/** Count working days inclusively between startDate and endDate */
export function countWorkingDays(startDate: string, endDate: string, ctx: CalendarContext = {}): number {
  if (endDate < startDate) return 0;
  let count = 0;
  let cur = startDate;
  let guard = 0;
  while (cur <= endDate && guard < 2000) {
    if (isWorkingDay(cur, ctx)) count++;
    cur = addCalendarDays(cur, 1);
    guard++;
  }
  return count;
}

/** Return all working dates (YYYY-MM-DD) inclusively in [startDate, endDate] */
export function getWorkingDaysInRange(startDate: string, endDate: string, ctx: CalendarContext = {}): string[] {
  const result: string[] = [];
  if (endDate < startDate) return result;
  let cur = startDate;
  let guard = 0;
  while (cur <= endDate && guard < 2000) {
    if (isWorkingDay(cur, ctx)) result.push(cur);
    cur = addCalendarDays(cur, 1);
    guard++;
  }
  return result;
}

/**
 * Day Target (pcs) = ROUND( (Operators + Helpers) * Hours/Day * 60 * PlanEff% / SMV )
 */
export function calcDayTarget(
  operators: number,
  helpers: number,
  hoursPerDay: number,
  planEffPct: number,
  smv: number
): number {
  const manpower = Math.max(0, operators) + Math.max(0, helpers);
  if (manpower <= 0 || hoursPerDay <= 0 || planEffPct <= 0 || smv <= 0) return 0;
  return Math.round((manpower * hoursPerDay * 60 * (planEffPct / 100)) / smv);
}

export function calcPlanMinutes(planQty: number, smv: number): number {
  return Math.round(planQty * smv);
}

export function calcPlanAmountTk(planQty: number, cmPerPc: number): number {
  return Math.round(planQty * cmPerPc);
}

/** Returns which of the 8 FRP processes apply to a given ProcessRoute */
export function applicableProcessesForRoute(route: ProcessRoute): ProcessKey[] {
  switch (route) {
    case 'Solid':
      return ['FAB_SOLID', 'CUT_SOLID', 'SEW', 'FIN'];
    case 'Prt':
      return ['FAB_PE', 'CUT_PE', 'PRINT', 'SEW', 'FIN'];
    case 'Emb':
      return ['FAB_PE', 'CUT_PE', 'EMB', 'SEW', 'FIN'];
    case 'Prt+Emb':
      return ['FAB_PE', 'CUT_PE', 'PRINT', 'EMB', 'SEW', 'FIN'];
    default:
      return ['FAB_SOLID', 'CUT_SOLID', 'SEW', 'FIN'];
  }
}

/** Get the configured working-day offset for a process */
export function getProcessOffset(
  process: ProcessKey,
  route: ProcessRoute,
  offsets: ProcessOffsetSetting[] = DEFAULT_PROCESS_OFFSETS,
  prtEmbMode: PrtEmbMode = 'parallel',
  scope?: { factoryId?: string; buyer?: string }
): number {
  // Prefer scoped setting (buyer + factory > factory > global)
  const matching = offsets.filter(o => o.process === process);
  const scoped =
    matching.find(o => o.buyer && scope?.buyer && o.buyer === scope.buyer && (!o.factoryId || o.factoryId === scope.factoryId)) ||
    matching.find(o => o.factoryId && scope?.factoryId && o.factoryId === scope.factoryId && !o.buyer) ||
    matching.find(o => !o.factoryId && !o.buyer) ||
    DEFAULT_PROCESS_OFFSETS.find(o => o.process === process);

  if (!scoped) return 0;
  if (route === 'Prt+Emb' && prtEmbMode === 'sequential' && scoped.sequentialOffsetWorkingDays !== undefined) {
    return scoped.sequentialOffsetWorkingDays;
  }
  return scoped.offsetWorkingDays;
}

/** Resolve day N's (0-indexed) ramp-up capacity, capped at dayTarget */
export function getRampDayCapacity(dayIndex: number, dayTarget: number, profile?: RampProfile): number {
  const safeTarget = Math.max(1, dayTarget);
  if (!profile || profile.values.length === 0) {
    return safeTarget;
  }
  if (dayIndex >= profile.values.length) {
    return safeTarget;
  }
  const val = profile.values[dayIndex];
  if (profile.mode === 'percent') {
    return Math.min(safeTarget, Math.max(1, Math.round((safeTarget * val) / 100)));
  }
  return Math.min(safeTarget, Math.max(1, Math.round(val)));
}

export interface FillSewingPlanParams {
  allocationId: string;
  orderQty: number;
  startDate: string;
  dayTarget: number;
  rampProfile?: RampProfile;
  calendar?: CalendarContext;
  /** Manual sewing overrides keyed by YYYY-MM-DD or `SEW:YYYY-MM-DD` */
  overrides?: Record<string, DayOverrideEntry>;
  /** Remaining capacity available on startDate when sharing a same-day changeover */
  firstDayRemainingCap?: number;
  /** Recorded sewing actuals keyed by YYYY-MM-DD or `SEW:YYYY-MM-DD` */
  actuals?: Record<string, number>;
}

export interface FillSewingPlanResult {
  psd: string;
  ped: string;
  dailyPlans: DailyPlan[];
  totalPlanned: number;
  lastDayUsedQty: number;
}

/**
 * Generates day-wise sewing quantities with ramp-up, optional same-day changeover cap,
 * locked manual overrides, and exact order quantity balancing (never drops pcs).
 */
export function fillSewingPlan(params: FillSewingPlanParams): FillSewingPlanResult {
  const {
    allocationId,
    orderQty,
    startDate,
    dayTarget,
    rampProfile = DEFAULT_RAMP_PROFILES[0],
    calendar = {},
    overrides = {},
    firstDayRemainingCap,
    actuals = {}
  } = params;

  const safeTarget = Math.max(1, Math.round(dayTarget));
  const safeStart = isWorkingDay(startDate, calendar) ? startDate : shiftWorkingDays(startDate, 0, calendar);

  if (orderQty <= 0) {
    return { psd: safeStart, ped: safeStart, dailyPlans: [], totalPlanned: 0, lastDayUsedQty: 0 };
  }

  // Extract sewing overrides (support both "YYYY-MM-DD" and "SEW:YYYY-MM-DD")
  const sewOverrides = new Map<string, DayOverrideEntry>();
  Object.entries(overrides).forEach(([key, entry]) => {
    if (!entry) return;
    if (key.startsWith('SEW:')) {
      sewOverrides.set(key.slice(4), entry);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
      sewOverrides.set(key, entry);
    }
  });

  // Extract sewing actuals
  const sewActuals = new Map<string, number>();
  Object.entries(actuals).forEach(([key, val]) => {
    if (key.startsWith('SEW:')) sewActuals.set(key.slice(4), val);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(key)) sewActuals.set(key, val);
  });

  // Compute locked totals first (sorted chronologically) so we reserve their quantities accurately
  const lockedDates = Array.from(sewOverrides.entries())
    .filter(([date, ov]) => ov.locked && date >= safeStart)
    .sort(([a], [b]) => a.localeCompare(b));

  // Build daily allocation forward from safeStart until remainingQty === 0 and all locked dates placed
  let remaining = orderQty;
  const lockedSumTotal = lockedDates.reduce((acc, [, ov]) => acc + Math.max(0, ov.qty), 0);
  // Unlocked pool available to assign before hitting locked dates
  let unlockedBudget = Math.max(0, orderQty - lockedSumTotal);

  const lockedDateSet = new Set(lockedDates.map(([d]) => d));
  const maxLockedDate = lockedDates.length > 0 ? lockedDates[lockedDates.length - 1][0] : '';

  const dailyPlans: DailyPlan[] = [];
  let current = safeStart;
  let workingDayIndex = 0;
  let guard = 0;

  while ((remaining > 0 || (maxLockedDate && current <= maxLockedDate)) && guard < 1200) {
    if (isWorkingDay(current, calendar) || lockedDateSet.has(current)) {
      const ov = sewOverrides.get(current);
      const act = sewActuals.get(current);

      if (ov && ov.locked) {
        const assigned = Math.max(0, Math.round(ov.qty));
        remaining = Math.max(0, remaining - assigned);
        if (assigned > 0 || ov.qty === 0) {
          dailyPlans.push({
            allocationId,
            process: 'SEW',
            date: current,
            planQty: assigned,
            actualQty: act,
            isManual: true,
            locked: true,
            overrideReason: ov.reason,
            overriddenBy: ov.overriddenBy,
            overriddenAt: ov.overriddenAt
          });
        }
        workingDayIndex++;
      } else if (unlockedBudget > 0 && remaining > 0) {
        let cap = getRampDayCapacity(workingDayIndex, safeTarget, rampProfile);
        if (workingDayIndex === 0 && firstDayRemainingCap !== undefined && firstDayRemainingCap > 0) {
          cap = Math.min(cap, firstDayRemainingCap);
        }
        const assigned = Math.min(cap, unlockedBudget, remaining);
        if (assigned > 0) {
          dailyPlans.push({
            allocationId,
            process: 'SEW',
            date: current,
            planQty: assigned,
            actualQty: act,
            isManual: false,
            locked: false
          });
          unlockedBudget -= assigned;
          remaining -= assigned;
          workingDayIndex++;
        }
      }
    }
    current = addCalendarDays(current, 1);
    guard++;
  }

  // Filter out trailing zero-qty unlocked days if any
  const nonEmpty = dailyPlans.filter(d => d.planQty > 0 || d.locked);
  const psd = nonEmpty.length > 0 ? nonEmpty[0].date : safeStart;
  const ped = nonEmpty.length > 0 ? nonEmpty[nonEmpty.length - 1].date : safeStart;
  const totalPlanned = nonEmpty.reduce((s, d) => s + d.planQty, 0);
  const lastDayUsedQty = nonEmpty.length > 0 ? nonEmpty[nonEmpty.length - 1].planQty : 0;

  return { psd, ped, dailyPlans: nonEmpty, totalPlanned, lastDayUsedQty };
}

/**
 * Generates day-wise plans for ALL applicable FRP processes from the sewing anchor.
 * Formula: Qty[process][day D] = Qty[sewing][ shiftWorkingDays(D, -offset[process]) ]
 * Equivalent forward form: each sewing entry on date S maps to date shiftWorkingDays(S, +offset[process]).
 * Respects processStartOverrides and locked individual process cells.
 */
export function generateProcessPlans(params: {
  allocationId: string;
  route: ProcessRoute;
  sewingDays: DailyPlan[];
  calendar?: CalendarContext;
  offsets?: ProcessOffsetSetting[];
  prtEmbMode?: PrtEmbMode;
  scope?: { factoryId?: string; buyer?: string };
  processStartOverrides?: Partial<Record<ProcessKey, ProcessStartOverride>>;
  overrides?: Record<string, DayOverrideEntry>;
  actuals?: Record<string, number>;
}): Record<ProcessKey, DailyPlan[]> {
  const {
    allocationId,
    route,
    sewingDays,
    calendar = {},
    offsets = DEFAULT_PROCESS_OFFSETS,
    prtEmbMode = 'parallel',
    scope,
    processStartOverrides = {},
    overrides = {},
    actuals = {}
  } = params;

  const applicable = new Set(applicableProcessesForRoute(route));
  const result: Record<ProcessKey, DailyPlan[]> = {
    FAB_SOLID: [],
    FAB_PE: [],
    CUT_SOLID: [],
    CUT_PE: [],
    PRINT: [],
    EMB: [],
    SEW: sewingDays,
    FIN: []
  };

  if (sewingDays.length === 0) return result;
  const sewingStart = sewingDays[0].date;

  PROCESS_ORDER.forEach(proc => {
    if (proc === 'SEW') {
      result.SEW = sewingDays;
      return;
    }
    if (!applicable.has(proc)) {
      result[proc] = [];
      return;
    }

    const baseOffset = getProcessOffset(proc, route, offsets, prtEmbMode, scope);
    const startOverride = processStartOverrides[proc];

    // If the planner overrode the process start date, shift every day relative to the new start date
    const mappedDays: DailyPlan[] = [];
    if (startOverride?.date) {
      const overrideStart = isWorkingDay(startOverride.date, calendar)
        ? startOverride.date
        : shiftWorkingDays(startOverride.date, 0, calendar);
      let cursor = overrideStart;

      sewingDays.forEach((sewDay, idx) => {
        if (idx > 0) {
          // Preserve working-day spacing between sewing days
          const gapWorkingDays = Math.max(1, countWorkingDays(sewingDays[idx - 1].date, sewDay.date, calendar) - 1);
          cursor = shiftWorkingDays(cursor, gapWorkingDays, calendar);
        }
        const cellKey = `${proc}:${cursor}`;
        const cellOverride = overrides[cellKey];
        const act = actuals[cellKey];

        mappedDays.push({
          allocationId,
          process: proc,
          date: cursor,
          planQty: cellOverride?.locked ? cellOverride.qty : sewDay.planQty,
          actualQty: act,
          isManual: Boolean(cellOverride?.locked || idx === 0),
          locked: Boolean(cellOverride?.locked),
          overrideReason: cellOverride?.reason || (idx === 0 ? startOverride.reason : undefined),
          overriddenBy: cellOverride?.overriddenBy || startOverride.overriddenBy,
          overriddenAt: cellOverride?.overriddenAt || startOverride.overriddenAt
        });
      });
    } else {
      sewingDays.forEach(sewDay => {
        const procDate = shiftWorkingDays(sewDay.date, baseOffset, calendar);
        const cellKey = `${proc}:${procDate}`;
        const cellOverride = overrides[cellKey];
        const act = actuals[cellKey];

        mappedDays.push({
          allocationId,
          process: proc,
          date: procDate,
          planQty: cellOverride?.locked ? cellOverride.qty : sewDay.planQty,
          actualQty: act,
          isManual: Boolean(cellOverride?.locked),
          locked: Boolean(cellOverride?.locked),
          overrideReason: cellOverride?.reason,
          overriddenBy: cellOverride?.overriddenBy,
          overriddenAt: cellOverride?.overriddenAt
        });
      });
    }

    // Rebalance if any individual process cell was manually locked so total qty still matches sewing total
    const targetTotal = sewingDays.reduce((s, d) => s + d.planQty, 0);
    const currentTotal = mappedDays.reduce((s, d) => s + d.planQty, 0);
    const diff = targetTotal - currentTotal;
    if (diff !== 0 && mappedDays.length > 0) {
      let rem = diff;
      // Distribute positive shortfall to unlocked days after locked days (or append extra working days)
      if (rem > 0) {
        const maxQty = Math.max(...sewingDays.map(d => d.planQty), 1);
        let lastDate = mappedDays[mappedDays.length - 1].date;
        let guard = 0;
        while (rem > 0 && guard < 300) {
          lastDate = shiftWorkingDays(lastDate, 1, calendar);
          const chunk = Math.min(maxQty, rem);
          mappedDays.push({
            allocationId,
            process: proc,
            date: lastDate,
            planQty: chunk,
            isManual: false,
            locked: false
          });
          rem -= chunk;
          guard++;
        }
      } else {
        // Excess: trim from trailing unlocked days
        let excess = Math.abs(rem);
        for (let i = mappedDays.length - 1; i >= 0 && excess > 0; i--) {
          if (!mappedDays[i].locked) {
            const cut = Math.min(mappedDays[i].planQty, excess);
            mappedDays[i].planQty -= cut;
            excess -= cut;
          }
        }
      }
    }

    // Remove unlocked zero-qty rows
    result[proc] = mappedDays.filter(d => d.planQty > 0 || d.locked);
    void sewingStart;
  });

  return result;
}

/**
 * Re-sequences all orders assigned to a single sewing line in priority order (1, 2, 3...).
 * Priority n starts on the PED of Priority n-1 using same-day changeover remaining capacity.
 */
export function resequenceLine(params: {
  line: ProductionLine;
  lineCards: PlanCard[];
  rampProfiles?: RampProfile[];
  calendar?: CalendarContext;
  offsets?: ProcessOffsetSetting[];
  prtEmbMode?: PrtEmbMode;
}): {
  updatedCards: PlanCard[];
  dailyPlansByCard: Record<string, Record<ProcessKey, DailyPlan[]>>;
} {
  const {
    line,
    lineCards,
    rampProfiles = DEFAULT_RAMP_PROFILES,
    calendar = {},
    offsets = DEFAULT_PROCESS_OFFSETS,
    prtEmbMode = 'parallel'
  } = params;

  const sorted = [...lineCards].sort((a, b) => {
    const pa = a.priority ?? 999;
    const pb = b.priority ?? 999;
    if (pa !== pb) return pa - pb;
    return a.startDate.localeCompare(b.startDate);
  });

  const updatedCards: PlanCard[] = [];
  const dailyPlansByCard: Record<string, Record<ProcessKey, DailyPlan[]>> = {};

  let prevPed: string | null = null;
  let prevLastDayRemainingCap: number | undefined = undefined;

  sorted.forEach((card, idx) => {
    const operators = card.operators ?? line.operators ?? Math.max(1, Math.round(line.manpower * 0.8));
    const helpers = card.helpers ?? line.helpers ?? Math.max(0, line.manpower - operators);
    const hours = card.hoursPerDay ?? line.workingHours ?? 11;
    const planEff = card.planEff ?? card.efficiencyPercent ?? line.targetEfficiency ?? 60;
    const dayTarget =
      card.dayTarget && card.dayTarget > 0 && card.smv <= 0
        ? card.dayTarget
        : calcDayTarget(operators, helpers, hours, planEff, card.smv || 10) || card.plannedPcsPerDay || 500;

    const rampProfile =
      rampProfiles.find(r => r.id === card.rampProfileId) || rampProfiles[0] || DEFAULT_RAMP_PROFILES[0];

    // Priority 1 uses entered startDate; Priority n >= 2 chains from prevPed with same-day changeover
    // unless card has explicit start date strictly later than prevPed or manual sewing override on its startDate
    const hasManualStart = Boolean(
      card.overrides &&
        (card.overrides[card.startDate]?.locked || card.overrides[`SEW:${card.startDate}`]?.locked)
    );

    let effectiveStart = card.startDate;
    let changeoverCap: number | undefined = undefined;

    if (idx > 0 && prevPed && !hasManualStart) {
      if (effectiveStart <= prevPed) {
        effectiveStart = prevPed;
        if (prevLastDayRemainingCap !== undefined && prevLastDayRemainingCap > 0) {
          changeoverCap = prevLastDayRemainingCap;
        } else {
          effectiveStart = shiftWorkingDays(prevPed, 1, calendar);
        }
      }
    }

    const sewResult = fillSewingPlan({
      allocationId: card.id,
      orderQty: card.orderQty,
      startDate: effectiveStart,
      dayTarget,
      rampProfile,
      calendar,
      overrides: card.overrides,
      firstDayRemainingCap: changeoverCap,
      actuals: card.actuals
    });

    const route: ProcessRoute = card.route || 'Solid';
    const allProcs = generateProcessPlans({
      allocationId: card.id,
      route,
      sewingDays: sewResult.dailyPlans,
      calendar,
      offsets,
      prtEmbMode,
      scope: { factoryId: line.factoryId || line.plantId, buyer: card.buyer },
      processStartOverrides: card.processStartOverrides,
      overrides: card.overrides,
      actuals: card.actuals
    });

    const finDays = allProcs.FIN || [];
    const finEnd = finDays.length > 0 ? finDays[finDays.length - 1].date : sewResult.ped;
    const shipDate = card.shipDate || card.updatedEtd || card.etd;
    const bufferDate = shiftWorkingDays(finEnd, 2, calendar);
    const etdRisk = Boolean(shipDate && bufferDate > shipDate);

    const nextCard: PlanCard = {
      ...card,
      priority: card.priority ?? idx + 1,
      operators,
      helpers,
      hoursPerDay: hours,
      planEff,
      efficiencyPercent: planEff,
      dayTarget,
      plannedPcsPerDay: dayTarget,
      rampProfileId: rampProfile.id,
      route,
      startDate: sewResult.psd,
      endDate: sewResult.ped,
      atRisk: card.atRisk || etdRisk
    };

    updatedCards.push(nextCard);
    dailyPlansByCard[card.id] = allProcs;

    prevPed = sewResult.ped;
    const leftoverOnLastDay = Math.max(0, dayTarget - sewResult.lastDayUsedQty);
    prevLastDayRemainingCap = leftoverOnLastDay >= 100 ? leftoverOnLastDay : 0;
  });

  return { updatedCards, dailyPlansByCard };
}

/**
 * Rebalance remaining sewing plan after daily actuals are entered.
 * Shortfalls carry forward to the next working days (capped at dayTarget); locked overrides stay untouched.
 */
export function rebalanceAfterActuals(params: {
  allocationId: string;
  orderQty: number;
  dayTarget: number;
  shipDate?: string;
  sewingDays: DailyPlan[];
  actualsByDate: Record<string, number>;
  calendar?: CalendarContext;
}): {
  updatedSewingDays: DailyPlan[];
  newPed: string;
  etdAtRisk: boolean;
  shortfallCarried: number;
} {
  const { allocationId, orderQty, dayTarget, shipDate, sewingDays, actualsByDate, calendar = {} } = params;
  const safeTarget = Math.max(1, dayTarget);
  let cumulativeShortfall = 0;
  const updated: DailyPlan[] = [];

  for (const day of sewingDays) {
    const actual = actualsByDate[day.date];
    if (actual !== undefined) {
      const diff = day.planQty - actual;
      cumulativeShortfall += diff;
      updated.push({ ...day, actualQty: actual });
    } else if (day.locked) {
      updated.push({ ...day });
    } else {
      let nextQty = day.planQty;
      if (cumulativeShortfall > 0) {
        const room = Math.max(0, safeTarget - nextQty);
        const add = Math.min(room, cumulativeShortfall);
        nextQty += add;
        cumulativeShortfall -= add;
      } else if (cumulativeShortfall < 0) {
        const trim = Math.min(nextQty, Math.abs(cumulativeShortfall));
        nextQty -= trim;
        cumulativeShortfall += trim;
      }
      updated.push({ ...day, planQty: nextQty });
    }
  }

  let cursor = updated.length > 0 ? updated[updated.length - 1].date : formatIsoDate(new Date());
  let guard = 0;
  while (cumulativeShortfall > 0 && guard < 200) {
    cursor = shiftWorkingDays(cursor, 1, calendar);
    const add = Math.min(safeTarget, cumulativeShortfall);
    updated.push({
      allocationId,
      process: 'SEW',
      date: cursor,
      planQty: add,
      isManual: false,
      locked: false
    });
    cumulativeShortfall -= add;
    guard++;
  }

  const finalDays = updated.filter(d => d.planQty > 0 || d.actualQty !== undefined || d.locked);
  const newPed = finalDays.length > 0 ? finalDays[finalDays.length - 1].date : cursor;
  const finPlusBuffer = shiftWorkingDays(newPed, 3, calendar);
  const etdAtRisk = Boolean(shipDate && finPlusBuffer > shipDate);
  const totalActualPlusFuture = finalDays.reduce((s, d) => s + (d.actualQty ?? d.planQty), 0);

  return {
    updatedSewingDays: finalDays,
    newPed,
    etdAtRisk,
    shortfallCarried: Math.max(0, orderQty - totalActualPlusFuture)
  };
}

/**
 * Checks whether an upstream process start override makes current sewing start impossible.
 * Example (Test H): Moving FAB_PE (offset -4) from 30-Aug to 01-Sep requires Sewing start = 06-Sep (Fri 04-Sep skipped).
 */
export function checkDownstreamImpact(params: {
  allocationId: string;
  erpLabel: string;
  route: ProcessRoute;
  triggerProcess: ProcessKey;
  newUpstreamStart: string;
  currentSewingStart: string;
  calendar?: CalendarContext;
  offsets?: ProcessOffsetSetting[];
  prtEmbMode?: PrtEmbMode;
}): DownstreamImpactWarning | null {
  const {
    allocationId,
    erpLabel,
    route,
    triggerProcess,
    newUpstreamStart,
    currentSewingStart,
    calendar = {},
    offsets = DEFAULT_PROCESS_OFFSETS,
    prtEmbMode = 'parallel'
  } = params;

  const offset = getProcessOffset(triggerProcess, route, offsets, prtEmbMode);
  // Only upstream processes (offset < 0) constrain sewing start
  if (offset >= 0) return null;

  const leadWorkingDays = Math.abs(offset);
  const requiredSewingStart = shiftWorkingDays(newUpstreamStart, leadWorkingDays, calendar);

  if (requiredSewingStart <= currentSewingStart) {
    return null;
  }

  const delayWorkingDays = Math.max(1, countWorkingDays(currentSewingStart, requiredSewingStart, calendar) - 1);
  const procLabel = PROCESS_LABELS[triggerProcess] || triggerProcess;

  return {
    allocationId,
    erpLabel,
    triggerProcess,
    triggerProcessLabel: procLabel,
    newUpstreamStart,
    currentSewingStart,
    requiredSewingStart,
    delayWorkingDays,
    message: `${procLabel} for ERP ${erpLabel} now starts ${formatDisplayShort(newUpstreamStart)}; sewing start must move from ${formatDisplayShort(currentSewingStart)} to ${formatDisplayShort(requiredSewingStart)}.`
  };
}

export function formatDisplayShort(dateStr: string): string {
  const dt = parseIsoDate(dateStr);
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d}-${months[dt.getUTCMonth()]}`;
}

/**
 * Auto-suggest top 3 lines across ALL factory units ranked by:
 * 1) Earliest free date meeting Ship Date (no ETD risk)
 * 2) Product capability match
 * 3) Lowest current load %
 */
export function suggestLines(params: {
  orderQty: number;
  smv: number;
  item?: string;
  shipDate?: string;
  referenceDate?: string;
  lines: ProductionLine[];
  plans: PlanCard[];
  factories: Factory[];
  units: Unit[];
  rampProfile?: RampProfile;
  calendar?: CalendarContext;
}): LineSuggestion[] {
  const {
    orderQty,
    smv,
    item = '',
    shipDate,
    referenceDate = '2026-11-11',
    lines,
    plans,
    factories,
    units,
    rampProfile = DEFAULT_RAMP_PROFILES[0],
    calendar = {}
  } = params;

  const activeLines = lines.filter(l => l.status === 'Active');
  const factoryMap = new Map(factories.map(f => [f.id, f]));
  const unitMap = new Map(units.map(u => [u.id, u]));

  const candidates: LineSuggestion[] = activeLines.map(line => {
    const linePlans = plans.filter(p => p.lineId === line.id && p.runStatus !== 'Finished');
    const latestPed = linePlans.reduce((max, p) => (p.endDate > max ? p.endDate : max), '');
    const freeFrom = latestPed ? shiftWorkingDays(latestPed, 1, calendar) : referenceDate;

    const ops = line.operators ?? Math.max(1, Math.round(line.manpower * 0.8));
    const hlp = line.helpers ?? Math.max(0, line.manpower - ops);
    const hrs = line.workingHours || 11;
    const eff = line.targetEfficiency || 60;
    const dayTarget = calcDayTarget(ops, hlp, hrs, eff, smv || 10) || 500;

    const sim = fillSewingPlan({
      allocationId: 'sim',
      orderQty,
      startDate: freeFrom,
      dayTarget,
      rampProfile,
      calendar
    });

    const finPlusBuffer = shiftWorkingDays(sim.ped, 3, calendar);
    const etdAtRisk = Boolean(shipDate && finPlusBuffer > shipDate);

    // Load % over a 26-day planning month
    const totalLoadedDays = linePlans.reduce(
      (sum, p) => sum + countWorkingDays(p.startDate, p.endDate, calendar),
      0
    );
    const currentLoadPct = Math.min(100, Math.round((totalLoadedDays / 26) * 100));

    const itemLower = item.toLowerCase();
    const capabilityMatch =
      !itemLower ||
      !line.productCapabilities ||
      line.productCapabilities.length === 0 ||
      line.productCapabilities.some(tag => itemLower.includes(tag.toLowerCase()) || tag.toLowerCase().includes(itemLower));

    // Higher score = better suggestion
    let score = 100;
    if (!etdAtRisk) score += 50;
    if (capabilityMatch) score += 25;
    score -= currentLoadPct * 0.4;
    // Earlier finish preferred
    const daysFromRef = countWorkingDays(referenceDate, sim.ped, calendar);
    score -= daysFromRef * 0.6;

    const factory = factoryMap.get(line.factoryId || line.plantId);
    const unit = unitMap.get(line.unitId || line.floorId);

    return {
      lineId: line.id,
      lineNo: line.lineNo,
      factoryName: factory?.name || 'Turag',
      unitName: unit?.name || 'Unit # 01',
      freeFromDate: freeFrom,
      proposedPsd: sim.psd,
      proposedPed: sim.ped,
      dayTarget,
      currentLoadPct,
      capabilityMatch,
      etdAtRisk,
      score
    };
  });

  return candidates.sort((a, b) => b.score - a.score).slice(0, 3);
}

/** Validate a proposed allocation before saving */
export function validateAllocation(params: {
  allocatedQty: number;
  orderBalance: number;
  ped: string;
  shipDate?: string;
  route: ProcessRoute;
  psd: string;
  referenceToday?: string;
  calendar?: CalendarContext;
}): string[] {
  const {
    allocatedQty,
    orderBalance,
    ped,
    shipDate,
    route,
    psd,
    referenceToday = '2026-11-11',
    calendar = {}
  } = params;

  const warnings: string[] = [];
  if (allocatedQty <= 0) {
    warnings.push('Allocated quantity must be greater than 0.');
  }
  if (allocatedQty > orderBalance) {
    warnings.push(`Allocation (${allocatedQty.toLocaleString()} pcs) exceeds remaining order balance (${orderBalance.toLocaleString()} pcs).`);
  }
  if (shipDate) {
    const finWithBuffer = shiftWorkingDays(ped, 3, calendar); // +1 Finishing + 2-day buffer
    if (finWithBuffer > shipDate) {
      warnings.push(`ETD at risk: PED (${ped}) + finishing & 2-day buffer (${finWithBuffer}) exceeds Ship Date (${shipDate}).`);
    }
  }
  const fabOffset = route === 'Solid' ? -3 : -4;
  const fabStart = shiftWorkingDays(psd, fabOffset, calendar);
  if (fabStart < referenceToday) {
    warnings.push(`Fabric delivery start date (${fabStart}) for ${route} route is already in the past.`);
  }
  return warnings;
}

/** Compute all Phase 7 Plan Exceptions across current orders, lines, and daily plans */
export function computePlanExceptions(
  plans: PlanCard[],
  lines: ProductionLine[],
  dailyPlansByCard: Record<string, Record<ProcessKey, DailyPlan[]>> = {}
): PlanException[] {
  const exceptions: PlanException[] = [];
  const lineMap = new Map(lines.map(l => [l.id, l]));

  // Track ERP+Item -> SMV consistency
  const erpItemSmv = new Map<string, { smv: number; po: string }>();
  // Track Line -> Priorities for duplicates
  const linePriorities = new Map<string, Map<number, string>>();
  // Track originalQty vs allocated sum by parent ERP/PO group
  const erpQtySums = new Map<string, { originalQty: number; allocated: number; card: PlanCard }>();

  const monthAbbr = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  plans.forEach(card => {
    const lineNo = lineMap.get(card.lineId)?.lineNo || (card.lineId || 'Unallocated');
    const erpStr = card.erpNos?.join('/') || '';

    // 1. Missing Buyer / SMV / Manpower
    if (!card.buyer || card.buyer.trim() === '' || card.buyer === '(blank)') {
      exceptions.push({
        id: `exc-buyer-${card.id}`,
        code: 'MISSING_BUYER',
        severity: 'error',
        cardId: card.id,
        poNumber: card.poNumber,
        erpNo: erpStr,
        lineNo,
        message: `Order ${card.poNumber} is missing Buyer.`
      });
    }
    if (!card.smv || card.smv <= 0) {
      exceptions.push({
        id: `exc-smv-${card.id}`,
        code: 'MISSING_SMV',
        severity: 'error',
        cardId: card.id,
        poNumber: card.poNumber,
        erpNo: erpStr,
        lineNo,
        message: `Order ${card.poNumber} has missing or zero SMV.`
      });
    }
    const mp = (card.operators ?? 0) + (card.helpers ?? 0) || (lineMap.get(card.lineId)?.manpower ?? 0);
    if (card.lineId && mp <= 0) {
      exceptions.push({
        id: `exc-mp-${card.id}`,
        code: 'MISSING_MANPOWER',
        severity: 'error',
        cardId: card.id,
        poNumber: card.poNumber,
        erpNo: erpStr,
        lineNo,
        message: `Order ${card.poNumber} on ${lineNo} has zero manpower.`
      });
    }

    // 2. Blank Process Route
    if (!card.route) {
      exceptions.push({
        id: `exc-route-${card.id}`,
        code: 'BLANK_ROUTE',
        severity: 'warning',
        cardId: card.id,
        poNumber: card.poNumber,
        erpNo: erpStr,
        lineNo,
        message: `Order ${card.poNumber} has no Process Route (Solid / Prt / Emb / Prt+Emb).`
      });
    }

    // 3. Malformed ERP (must be 4-digit numbers when provided)
    if (card.erpNos && card.erpNos.length > 0) {
      card.erpNos.forEach(code => {
        const trimmed = code.trim();
        if (trimmed && !/^\d{4}$/.test(trimmed)) {
          exceptions.push({
            id: `exc-erp-${card.id}-${trimmed}`,
            code: 'MALFORMED_ERP',
            severity: 'error',
            cardId: card.id,
            poNumber: card.poNumber,
            erpNo: trimmed,
            lineNo,
            message: `Malformed ERP "${trimmed}" on ${card.poNumber} (expected 4-digit ERP numbers).`
          });
        }
      });
    }

    // 4. Ship Date before PED
    const shipDate = card.shipDate || card.updatedEtd || card.etd;
    if (shipDate && card.endDate && shipDate < card.endDate && card.runStatus !== 'Finished') {
      exceptions.push({
        id: `exc-etd-${card.id}`,
        code: 'SHIP_BEFORE_PED',
        severity: 'error',
        cardId: card.id,
        poNumber: card.poNumber,
        erpNo: erpStr,
        lineNo,
        message: `Ship Date (${shipDate}) is before Sewing PED (${card.endDate}) on ${lineNo}.`
      });
    }

    // 5. Ship Month != Ship Date month
    if (shipDate && card.shipMonth) {
      const dt = parseIsoDate(shipDate);
      const expectedMonth = monthAbbr[dt.getUTCMonth()];
      if (!card.shipMonth.toLowerCase().includes(expectedMonth.toLowerCase())) {
        exceptions.push({
          id: `exc-shipmonth-${card.id}`,
          code: 'SHIP_MONTH_MISMATCH',
          severity: 'warning',
          cardId: card.id,
          poNumber: card.poNumber,
          erpNo: erpStr,
          lineNo,
          message: `Ship Month "${card.shipMonth}" does not match Ship Date "${shipDate}" (${expectedMonth}).`
        });
      }
    }

    // 6. Same ERP + Item with different SMV
    if (erpStr && (card.item || card.category) && card.smv > 0) {
      const key = `${erpStr}::${(card.item || card.category).toLowerCase()}`;
      const existing = erpItemSmv.get(key);
      if (existing && Math.abs(existing.smv - card.smv) > 0.01) {
        exceptions.push({
          id: `exc-smvdiff-${card.id}`,
          code: 'SMV_MISMATCH',
          severity: 'warning',
          cardId: card.id,
          poNumber: card.poNumber,
          erpNo: erpStr,
          lineNo,
          message: `ERP ${erpStr} (${card.item || card.category}) has conflicting SMV (${card.smv} vs ${existing.smv} on ${existing.po}).`
        });
      } else if (!existing) {
        erpItemSmv.set(key, { smv: card.smv, po: card.poNumber });
      }
    }

    // 7. Priority missing or duplicated on a line
    if (card.lineId && lineMap.has(card.lineId)) {
      if (card.priority === undefined || card.priority <= 0) {
        exceptions.push({
          id: `exc-pri-missing-${card.id}`,
          code: 'PRIORITY_MISSING',
          severity: 'warning',
          cardId: card.id,
          poNumber: card.poNumber,
          erpNo: erpStr,
          lineNo,
          message: `Order ${card.poNumber} on ${lineNo} is missing a line priority number.`
        });
      } else {
        let pMap = linePriorities.get(card.lineId);
        if (!pMap) {
          pMap = new Map();
          linePriorities.set(card.lineId, pMap);
        }
        const prevPo = pMap.get(card.priority);
        if (prevPo) {
          exceptions.push({
            id: `exc-pri-dup-${card.id}`,
            code: 'PRIORITY_DUPLICATE',
            severity: 'error',
            cardId: card.id,
            poNumber: card.poNumber,
            erpNo: erpStr,
            lineNo,
            message: `Duplicate priority #${card.priority} on ${lineNo} (${prevPo} and ${card.poNumber}).`
          });
        } else {
          pMap.set(card.priority, card.poNumber);
        }
      }
    }

    // 8. Daily qty > Day Target without a reason
    const cardTarget = card.dayTarget || card.plannedPcsPerDay || 0;
    const sewDays = dailyPlansByCard[card.id]?.SEW || [];
    if (cardTarget > 0) {
      sewDays.forEach(d => {
        if (d.planQty > cardTarget && (!d.overrideReason || d.overrideReason.trim() === '')) {
          exceptions.push({
            id: `exc-overtarget-${card.id}-${d.date}`,
            code: 'QTY_OVER_TARGET',
            severity: 'warning',
            cardId: card.id,
            poNumber: card.poNumber,
            erpNo: erpStr,
            lineNo,
            message: `${card.poNumber} on ${d.date} plans ${d.planQty} pcs > Day Target (${cardTarget}) without override reason.`
          });
        }
      });
    }

    // 9. Track allocated over/under originalQty for split groups
    if (card.originalQty && card.originalQty > 0 && erpStr) {
      const k = `${card.buyer}::${erpStr}::${card.item || card.category}`;
      const agg = erpQtySums.get(k) || { originalQty: card.originalQty, allocated: 0, card };
      agg.allocated += card.orderQty;
      erpQtySums.set(k, agg);
    }
  });

  erpQtySums.forEach((agg, k) => {
    if (agg.allocated > agg.originalQty) {
      exceptions.push({
        id: `exc-overalloc-${k}`,
        code: 'OVER_ALLOCATED',
        severity: 'warning',
        cardId: agg.card.id,
        poNumber: agg.card.poNumber,
        erpNo: agg.card.erpNos?.join('/'),
        message: `ERP ${agg.card.erpNos?.join('/')} allocated ${agg.allocated.toLocaleString()} pcs exceeds original order qty (${agg.originalQty.toLocaleString()} pcs).`
      });
    }
  });

  return exceptions;
}

// ============================================================================
// Phase 7 — Turag Nov-2026 CSV Parser ("Sewing line Production Plan Month Of Nov-2026 (Turag).csv")
// ============================================================================

export interface ParsedTuragCsvRow {
  rowIndex: number;
  factory: string;
  unit: string;
  lineNo: string;
  priority: number;
  buyer: string;
  erpRaw: string;
  erpNos: string[];
  merchandiser: string;
  item: string;
  originalOrderQty: number;
  smv: number;
  routeRaw: string;
  route: ProcessRoute;
  operators: number;
  helpers: number;
  workingHours: number;
  planEff: number;
  dayTarget: number;
  sewingStartDate: string;
  sewingEndDate: string;
  shipDate: string;
  shipMonth: string;
  dailySewingQty: Record<string, number>;
  monthTotalPcs: number;
  monthTotalMin: number;
  monthTotalTk: number;
  cmPerPc: number;
}

export interface ParsedTuragCsvResult {
  rows: ParsedTuragCsvRow[];
  workingDates: string[];
  errors: { rowIndex: number; message: string }[];
  factoryTotals: Record<string, { pcs: number; min: number; tk: number }>;
  grandTotal: { pcs: number; min: number; tk: number };
}

/** Minimal RFC-4180 CSV line parser handling quoted commas and escaped quotes */
export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result;
}

const SHORT_MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12
};

export function parseTuragNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[,%\s"]/g, '').trim();
  if (!cleaned || cleaned.toLowerCase() === '(blank)') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

/** Parses dates like "24/Oct", "30/Oct/26", "01-Nov", "2026-11-01" into YYYY-MM-DD */
export function parseTuragDate(raw: string | undefined, defaultYear: number = 2026): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^"|"$/g, '');
  if (!cleaned || cleaned.toLowerCase() === '(blank)') return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;

  const parts = cleaned.split(/[\/\-]/).map(s => s.trim());
  if (parts.length >= 2) {
    const day = parseInt(parts[0], 10);
    const monKey = parts[1].slice(0, 3).toLowerCase();
    const month = SHORT_MONTHS[monKey];
    if (!Number.isNaN(day) && month) {
      let year = defaultYear;
      if (parts[2]) {
        const yNum = parseInt(parts[2], 10);
        if (!Number.isNaN(yNum)) {
          year = yNum < 100 ? 2000 + yNum : yNum;
        }
      }
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return '';
}

export function normalizeRoute(raw: string | undefined): ProcessRoute {
  const s = (raw || '').trim().toLowerCase();
  if (!s || s === 'xxx' || s === '(blank)' || s === 'solid') return 'Solid';
  const hasPrt = s.includes('prt') || s.includes('print');
  const hasEmb = s.includes('emb');
  if (hasPrt && hasEmb) return 'Prt+Emb';
  if (hasPrt) return 'Prt';
  if (hasEmb) return 'Emb';
  return 'Solid';
}

export function parseTuragPlanCsv(csvText: string, yearHint: number = 2026): ParsedTuragCsvResult {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rawLines = cleanText.split(/\r?\n/);

  // Locate header row (row 5 in Turag format, containing "Factory" and "Line No.")
  let headerRowIdx = rawLines.findIndex(l => l.includes('Factory') && l.includes('Line No.'));
  if (headerRowIdx === -1) headerRowIdx = 4;

  const headers = parseCsvLine(rawLines[headerRowIdx] || '').map(h => h.trim());

  // Identify date columns (e.g. "01-Nov" .. "30-Nov")
  const dayColIndices: { idx: number; dateStr: string }[] = [];
  let totalPcsCol = -1;
  let totalMinCol = -1;
  let totalTkCol = -1;

  headers.forEach((h, idx) => {
    if (/^\d{1,2}[\/\-][A-Za-z]{3}/.test(h)) {
      const iso = parseTuragDate(h, yearHint);
      if (iso) dayColIndices.push({ idx, dateStr: iso });
    } else if (/total\s*plan\s*\(\s*pcs/i.test(h)) {
      totalPcsCol = idx;
    } else if (/total\s*plan\s*\(\s*min/i.test(h)) {
      totalMinCol = idx;
    } else if (/total\s*amount\s*in\s*tk/i.test(h)) {
      totalTkCol = idx;
    }
  });

  const rows: ParsedTuragCsvRow[] = [];
  const errors: { rowIndex: number; message: string }[] = [];
  const factoryTotals: Record<string, { pcs: number; min: number; tk: number }> = {};

  let lastFactory = '';
  let lastUnit = '';
  let lastLine = '';
  let lastPriority = 1;
  let lastBuyer = '';

  for (let r = headerRowIdx + 1; r < rawLines.length; r++) {
    const line = rawLines[r];
    if (!line || line.replace(/,/g, '').trim() === '') continue;

    const cols = parseCsvLine(line);
    const rawFactory = (cols[0] || '').trim();
    const rawUnit = (cols[1] || '').trim();
    const rawLine = (cols[2] || '').trim();
    const rawPriority = (cols[3] || '').trim();
    const rawBuyer = (cols[4] || '').trim();
    const rawErp = (cols[5] || '').trim();
    const rawMerch = (cols[6] || '').trim();
    const rawItem = (cols[7] || '').trim();

    // Skip Total rows (Line Total, Unit Total, Factory Total, Grand Total)
    if (
      /total/i.test(rawFactory) ||
      /total/i.test(rawUnit) ||
      /total/i.test(rawLine)
    ) {
      continue;
    }

    // Forward-fill Factory, Unit, Line
    if (rawFactory) {
      lastFactory = rawFactory;
      // Reset unit/line when switching factory
      if (rawUnit) lastUnit = rawUnit;
      else lastUnit = '';
      if (rawLine) lastLine = rawLine;
      else lastLine = '';
      lastPriority = 1;
      lastBuyer = '';
    } else {
      if (rawUnit) {
        lastUnit = rawUnit;
        lastLine = rawLine || '';
        lastPriority = 1;
        lastBuyer = '';
      } else if (rawLine) {
        lastLine = rawLine;
        lastPriority = 1;
        lastBuyer = '';
      }
    }

    // Skip pure "(blank)" factory blocks (like the orphaned blank section between Turag and AZM)
    if (!lastFactory || lastFactory.toLowerCase() === '(blank)') {
      continue;
    }

    const priorityNum = parseTuragNumber(rawPriority);
    if (priorityNum > 0) lastPriority = priorityNum;
    if (rawBuyer && rawBuyer.toLowerCase() !== '(blank)') lastBuyer = rawBuyer;

    // Extract daily sewing plan quantities
    const dailySewingQty: Record<string, number> = {};
    let daySum = 0;
    dayColIndices.forEach(({ idx, dateStr }) => {
      const q = parseTuragNumber(cols[idx]);
      if (q > 0) {
        dailySewingQty[dateStr] = q;
        daySum += q;
      }
    });

    const csvTotalPcs = totalPcsCol >= 0 ? parseTuragNumber(cols[totalPcsCol]) : daySum;
    const csvTotalMin = totalMinCol >= 0 ? parseTuragNumber(cols[totalMinCol]) : 0;
    const csvTotalTk = totalTkCol >= 0 ? parseTuragNumber(cols[totalTkCol]) : 0;

    // Skip completely empty rows
    if (!rawItem && !rawErp && csvTotalPcs === 0 && daySum === 0) continue;

    const monthTotalPcs = csvTotalPcs > 0 ? csvTotalPcs : daySum;
    const smv = parseTuragNumber(cols[9]);
    const exactMin = smv > 0 ? monthTotalPcs * smv : csvTotalMin;
    const monthTotalMin = Math.round(exactMin);
    const monthTotalTk = csvTotalTk;
    const cmPerPc = monthTotalPcs > 0 && monthTotalTk > 0 ? Number((monthTotalTk / monthTotalPcs).toFixed(4)) : 0;

    const operators = parseTuragNumber(cols[11]);
    const helpers = parseTuragNumber(cols[12]);
    const workingHours = parseTuragNumber(cols[13]) || 11;
    const planEff = parseTuragNumber(cols[14]) || 60;
    const csvDayTarget = parseTuragNumber(cols[15]);
    const calcTarget = calcDayTarget(operators, helpers, workingHours, planEff, smv);
    const dayTarget = csvDayTarget > 0 ? csvDayTarget : calcTarget;

    const routeRaw = (cols[10] || '').trim();
    const route = normalizeRoute(routeRaw);
    const sewingStartDate = parseTuragDate(cols[16], yearHint);
    const sewingEndDate = parseTuragDate(cols[17], yearHint);
    const shipDate = parseTuragDate(cols[18], yearHint);
    const shipMonth = (cols[19] || '').replace(/""/g, "'").replace(/"/g, '').trim();

    const erpNos =
      rawErp && rawErp.toLowerCase() !== '(blank)'
        ? rawErp.split('/').map(s => s.trim()).filter(Boolean)
        : [];

    // Collect row-level validation warnings/errors for preview
    if (routeRaw.toLowerCase() === '(blank)' || routeRaw === '') {
      errors.push({ rowIndex: r + 1, message: `Row ${r + 1} (Line ${lastLine}, ERP ${rawErp || '—'}): Process route is blank.` });
    }
    erpNos.forEach(code => {
      if (!/^\d{4}$/.test(code)) {
        errors.push({ rowIndex: r + 1, message: `Row ${r + 1} (Line ${lastLine}): Malformed ERP "${code}" (expected 4 digits).` });
      }
    });
    if (shipDate && sewingEndDate && shipDate < sewingEndDate && monthTotalPcs > 0) {
      errors.push({ rowIndex: r + 1, message: `Row ${r + 1} (Line ${lastLine}, ERP ${rawErp}): Ship Date (${shipDate}) is before PED (${sewingEndDate}).` });
    }

    const parsedRow: ParsedTuragCsvRow = {
      rowIndex: r + 1,
      factory: lastFactory,
      unit: lastUnit && lastUnit.toLowerCase() !== '(blank)' ? lastUnit : 'Bulk Unit',
      lineNo: lastLine && lastLine.toLowerCase() !== '(blank)' ? lastLine : 'Bulk',
      priority: lastPriority,
      buyer: lastBuyer || 'Unassigned',
      erpRaw: rawErp && rawErp.toLowerCase() !== '(blank)' ? rawErp : '',
      erpNos,
      merchandiser: rawMerch && rawMerch.toLowerCase() !== '(blank)' ? rawMerch : '',
      item: rawItem && rawItem.toLowerCase() !== '(blank)' ? rawItem : 'Garment',
      originalOrderQty: parseTuragNumber(cols[8]) || monthTotalPcs,
      smv,
      routeRaw,
      route,
      operators,
      helpers,
      workingHours,
      planEff,
      dayTarget,
      sewingStartDate,
      sewingEndDate,
      shipDate,
      shipMonth,
      dailySewingQty,
      monthTotalPcs,
      monthTotalMin,
      monthTotalTk,
      cmPerPc
    };

    rows.push(parsedRow);

    if (!factoryTotals[lastFactory]) {
      factoryTotals[lastFactory] = { pcs: 0, min: 0, tk: 0 };
    }
    factoryTotals[lastFactory].pcs += monthTotalPcs;
    factoryTotals[lastFactory].min += exactMin;
    factoryTotals[lastFactory].tk += monthTotalTk;
  }

  Object.keys(factoryTotals).forEach(k => {
    factoryTotals[k].min = Math.round(factoryTotals[k].min);
    factoryTotals[k].tk = Math.round(factoryTotals[k].tk);
  });

  const grandTotal = Object.values(factoryTotals).reduce(
    (acc, ft) => ({
      pcs: acc.pcs + ft.pcs,
      min: acc.min + ft.min,
      tk: acc.tk + ft.tk
    }),
    { pcs: 0, min: 0, tk: 0 }
  );

  return {
    rows,
    workingDates: dayColIndices.map(c => c.dateStr),
    errors,
    factoryTotals,
    grandTotal
  };
}

/** Format large numbers in Bangladeshi Lac / Crore notation */
export function formatLacCrore(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 10_000_000) {
    return `${(value / 10_000_000).toFixed(2)} Crore`;
  }
  if (abs >= 100_000) {
    return `${(value / 100_000).toFixed(2)} Lac`;
  }
  return Math.round(value).toLocaleString();
}
