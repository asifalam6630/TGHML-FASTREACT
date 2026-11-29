/**
 * TURAG Planning Board — Forward & Backward Production Planning Engine
 * FastReactPlan-inspired production planning, factory calendar (Asia/Dhaka),
 * cutting-sewing synchronization, dynamic 19-milestone T&A generator,
 * and finite sewing line loading / conflict validation engine.
 */

import {
  CalendarDay,
  CuttingPlan,
  DailyCuttingOutput,
  DailyProductionEntry,
  FactoryCalendar,
  HolidayEntry,
  LineLoading,
  PlanCard,
  PlanFeasibilityStatus,
  PlanGenerationResult,
  PlanningMode,
  ProcessRoute,
  ProductionLine,
  ProductionPlan,
  ScheduleConflictAlert,
  TNALeadTimeConfig,
  TNAMilestone,
  TNAMilestoneStatus
} from '../types';

export const DHAKA_TIMEZONE = 'Asia/Dhaka';

export const DEFAULT_TNA_LEAD_TIMES: TNALeadTimeConfig = {
  finishingDays: 2,
  finalInspectionDays: 1,
  packingDays: 1,
  dispatchLeadDays: 1,
  cuttingBufferDays: 2,
  printingLeadDays: 2,
  embroideryLeadDays: 2,
  fabricInspectionDays: 1,
  fabricInhouseBeforeCutDays: 3,
  yarnReadinessBeforeFabricDays: 5,
  fabricBookingBeforeYarnDays: 4,
  ppMeetingBeforeCutDays: 6,
  orderConfirmBeforeBookingDays: 3
};

export const TNA_MILESTONE_DEFINITIONS: Array<{
  activity: string;
  department: string;
  dependsOn: string[];
  isOptional?: boolean;
}> = [
  { activity: 'Order Confirmation', department: 'Merchandising', dependsOn: [] },
  { activity: 'PP Meeting', department: 'Merchandising / QA', dependsOn: ['Order Confirmation'] },
  { activity: 'Fabric Booking', department: 'Procurement', dependsOn: ['Order Confirmation'] },
  { activity: 'Yarn Readiness', department: 'Yarn Store', dependsOn: ['Fabric Booking'] },
  { activity: 'Fabric In-house', department: 'Fabric Store', dependsOn: ['Yarn Readiness'] },
  { activity: 'Fabric Inspection', department: 'Quality Assurance', dependsOn: ['Fabric In-house'] },
  { activity: 'Cutting Start', department: 'Cutting', dependsOn: ['Fabric Inspection', 'PP Meeting'] },
  { activity: 'Cutting End', department: 'Cutting', dependsOn: ['Cutting Start'] },
  { activity: 'Printing Start', department: 'Printing', dependsOn: ['Cutting Start'], isOptional: true },
  { activity: 'Printing End', department: 'Printing', dependsOn: ['Printing Start'], isOptional: true },
  { activity: 'Embroidery Start', department: 'Embroidery', dependsOn: ['Cutting Start'], isOptional: true },
  { activity: 'Embroidery End', department: 'Embroidery', dependsOn: ['Embroidery Start'], isOptional: true },
  { activity: 'Sewing Start', department: 'Sewing', dependsOn: ['Cutting Start'] },
  { activity: 'Sewing End', department: 'Sewing', dependsOn: ['Sewing Start', 'Cutting End'] },
  { activity: 'Finishing Start', department: 'Finishing', dependsOn: ['Sewing Start'] },
  { activity: 'Finishing End', department: 'Finishing', dependsOn: ['Sewing End', 'Finishing Start'] },
  { activity: 'Final Inspection', department: 'Quality Assurance', dependsOn: ['Finishing End'] },
  { activity: 'Packing Completion', department: 'Finishing / Packing', dependsOn: ['Final Inspection'] },
  { activity: 'Ex-factory', department: 'Logistics / Commercial', dependsOn: ['Packing Completion'] }
];

// ============================================================================
// SECTION 3: PRODUCTION CAPACITY ENGINE
// ============================================================================

/**
 * Calculates daily sewing output capacity in pieces.
 * Formula: (manpower * workingHours * 60 * (efficiency / 100)) / smv
 */
export function calculateDailyCapacity(
  manpower: number,
  workingHours: number,
  efficiency: number,
  smv: number
): number {
  if (
    !Number.isFinite(manpower) ||
    !Number.isFinite(workingHours) ||
    !Number.isFinite(efficiency) ||
    !Number.isFinite(smv) ||
    manpower <= 0 ||
    workingHours <= 0 ||
    smv <= 0 ||
    efficiency <= 0
  ) {
    throw new Error('Invalid production capacity inputs');
  }

  return (manpower * workingHours * 60 * (efficiency / 100)) / smv;
}

/**
 * Calculates initial estimated working days required to complete an order.
 * Final scheduling uses actual day-by-day capacity and factory calendar.
 */
export function calculateRequiredDays(
  orderQty: number,
  dailyCapacity: number
): number {
  if (
    !Number.isFinite(orderQty) ||
    !Number.isFinite(dailyCapacity) ||
    orderQty <= 0 ||
    dailyCapacity <= 0
  ) {
    throw new Error('Invalid order quantity or capacity');
  }

  return Math.ceil(orderQty / dailyCapacity);
}

// ============================================================================
// SECTION 4: FACTORY CALENDAR ENGINE (Asia/Dhaka Timezone)
// ============================================================================

/** Returns current date (YYYY-MM-DD) in Asia/Dhaka timezone */
export function getDhakaTodayIso(): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: DHAKA_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return formatter.format(new Date());
  } catch {
    // Fallback UTC+6
    const now = new Date(Date.now() + 6 * 60 * 60 * 1000);
    return now.toISOString().slice(0, 10);
  }
}

/** Parse YYYY-MM-DD using Asia/Dhaka noon anchor (immune to DST/browser TZ shifts) */
function parseDhakaDate(dateStr: string): Date {
  const parts = dateStr.split('-').map(Number);
  const y = parts[0] || 2026;
  const m = (parts[1] || 1) - 1;
  const d = parts[2] || 1;
  // Use UTC noon for calendar arithmetic; Asia/Dhaka is UTC+6 with no DST
  return new Date(Date.UTC(y, m, d, 6, 0, 0));
}

function formatDhakaDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addRawCalendarDays(dateStr: string, days: number): string {
  const dt = parseDhakaDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDhakaDate(dt);
}

/** Returns day of week (0=Sun ... 5=Fri ... 6=Sat) for an Asia/Dhaka YYYY-MM-DD date */
export function getDhakaDayOfWeek(dateStr: string): number {
  return parseDhakaDate(dateStr).getUTCDay();
}

function buildCalendarLookup(calendar: FactoryCalendar[] = []): Map<string, FactoryCalendar> {
  const map = new Map<string, FactoryCalendar>();
  for (const entry of calendar) {
    if (entry && entry.date) {
      map.set(entry.date, entry);
    }
  }
  return map;
}

/**
 * Converts existing AppContext calendarData + holidays into FactoryCalendar[]
 * spanning [startDate, endDate] while supporting weekly off, factory holidays,
 * special working days, overtime, date-specific hours, and date-specific efficiency.
 */
export function buildFactoryCalendar(
  calendarData: Record<string, CalendarDay> = {},
  holidays: HolidayEntry[] = [],
  startDate: string = '2026-08-01',
  endDate: string = '2027-06-30',
  defaultWorkingHours: number = 8,
  weeklyOffDay: number = 5,
  factoryId?: string
): FactoryCalendar[] {
  const holidayMap = new Map<string, HolidayEntry>();
  holidays.forEach(h => {
    if (!h.factoryId || !factoryId || h.factoryId === factoryId) {
      holidayMap.set(h.dateStr, h);
    }
  });

  const result: FactoryCalendar[] = [];
  let cursor = startDate;
  let guard = 0;

  while (cursor <= endDate && guard < 1500) {
    const dow = getDhakaDayOfWeek(cursor);
    const isWeeklyOff = dow === weeklyOffDay;
    const hRec = holidayMap.get(cursor);
    const cDay = calendarData[cursor];

    let isWorking = !isWeeklyOff;
    let holidayName: string | undefined = isWeeklyOff ? 'Weekly Holiday (Friday)' : undefined;
    let workingHours = isWorking ? defaultWorkingHours : 0;
    let overtimeHours = 0;
    let efficiencyOverride: number | undefined = cDay?.efficiencyOverride;

    if (cDay) {
      if (cDay.isFridayWorkingOverride) {
        isWorking = true;
        holidayName = cDay.holidayName || 'Special Working Day';
      } else {
        isWorking = !cDay.isHoliday;
        holidayName = cDay.isHoliday ? cDay.holidayName || holidayName : undefined;
      }

      if (isWorking) {
        const ot = Math.max(0, cDay.otHours || 0);
        // Existing CalendarDay stores gross workingHours (including OT); split cleanly so workingHours + overtimeHours = total
        const baseHrs = cDay.workingHours > 0 ? Math.max(1, cDay.workingHours - ot) : defaultWorkingHours;
        workingHours = baseHrs;
        overtimeHours = ot;
      } else {
        workingHours = 0;
        overtimeHours = 0;
      }
    }

    // Explicit HolidayEntry overrides take top precedence
    if (hRec) {
      if (hRec.isWorkingOverride) {
        isWorking = true;
        holidayName = hRec.name;
        if (workingHours <= 0) workingHours = defaultWorkingHours;
      } else {
        isWorking = false;
        holidayName = hRec.name;
        workingHours = 0;
        overtimeHours = 0;
      }
    }

    result.push({
      date: cursor,
      isWorkingDay: isWorking,
      workingHours,
      overtimeHours,
      efficiencyOverride,
      holidayName
    });

    cursor = addRawCalendarDays(cursor, 1);
    guard++;
  }

  return result;
}

export function getCalendarDayInfo(
  date: string,
  calendar: FactoryCalendar[] = [],
  fallbackWorkingHours: number = 8,
  weeklyOffDay: number = 5,
  lookup?: Map<string, FactoryCalendar>
): FactoryCalendar {
  const map = lookup || buildCalendarLookup(calendar);
  const found = map.get(date);
  if (found) return found;

  const dow = getDhakaDayOfWeek(date);
  const isWorking = dow !== weeklyOffDay;
  return {
    date,
    isWorkingDay: isWorking,
    workingHours: isWorking ? fallbackWorkingHours : 0,
    overtimeHours: 0,
    holidayName: isWorking ? undefined : 'Weekly Holiday (Friday)'
  };
}

export function isFactoryWorkingDay(
  date: string,
  calendar: FactoryCalendar[] = [],
  weeklyOffDay: number = 5,
  lookup?: Map<string, FactoryCalendar>
): boolean {
  return getCalendarDayInfo(date, calendar, 8, weeklyOffDay, lookup).isWorkingDay;
}

/** Returns the next working day strictly AFTER `date` */
export function getNextWorkingDay(
  date: string,
  calendar: FactoryCalendar[] = [],
  weeklyOffDay: number = 5
): string {
  const lookup = buildCalendarLookup(calendar);
  let cursor = addRawCalendarDays(date, 1);
  let guard = 0;
  while (!isFactoryWorkingDay(cursor, calendar, weeklyOffDay, lookup) && guard < 1000) {
    cursor = addRawCalendarDays(cursor, 1);
    guard++;
  }
  return cursor;
}

/** Returns the previous working day strictly BEFORE `date` */
export function getPreviousWorkingDay(
  date: string,
  calendar: FactoryCalendar[] = [],
  weeklyOffDay: number = 5
): string {
  const lookup = buildCalendarLookup(calendar);
  let cursor = addRawCalendarDays(date, -1);
  let guard = 0;
  while (!isFactoryWorkingDay(cursor, calendar, weeklyOffDay, lookup) && guard < 1000) {
    cursor = addRawCalendarDays(cursor, -1);
    guard++;
  }
  return cursor;
}

/** Returns `date` if it is a working day, otherwise the next working day */
export function alignToWorkingDayForward(
  date: string,
  calendar: FactoryCalendar[] = [],
  weeklyOffDay: number = 5
): string {
  const lookup = buildCalendarLookup(calendar);
  if (isFactoryWorkingDay(date, calendar, weeklyOffDay, lookup)) return date;
  return getNextWorkingDay(date, calendar, weeklyOffDay);
}

/** Returns `date` if it is a working day, otherwise the previous working day */
export function alignToWorkingDayBackward(
  date: string,
  calendar: FactoryCalendar[] = [],
  weeklyOffDay: number = 5
): string {
  const lookup = buildCalendarLookup(calendar);
  if (isFactoryWorkingDay(date, calendar, weeklyOffDay, lookup)) return date;
  return getPreviousWorkingDay(date, calendar, weeklyOffDay);
}

/** Adds `workingDays` working days starting from `startDate` */
export function addWorkingDays(
  startDate: string,
  workingDays: number,
  calendar: FactoryCalendar[] = [],
  weeklyOffDay: number = 5
): string {
  if (workingDays < 0) {
    return subtractWorkingDays(startDate, Math.abs(workingDays), calendar, weeklyOffDay);
  }
  const lookup = buildCalendarLookup(calendar);
  let cursor = startDate;
  if (workingDays === 0) {
    return isFactoryWorkingDay(cursor, calendar, weeklyOffDay, lookup)
      ? cursor
      : getNextWorkingDay(cursor, calendar, weeklyOffDay);
  }
  let remaining = Math.round(workingDays);
  let guard = 0;
  while (remaining > 0 && guard < 1500) {
    cursor = addRawCalendarDays(cursor, 1);
    if (isFactoryWorkingDay(cursor, calendar, weeklyOffDay, lookup)) {
      remaining--;
    }
    guard++;
  }
  return cursor;
}

/** Subtracts `workingDays` working days ending at `endDate` */
export function subtractWorkingDays(
  endDate: string,
  workingDays: number,
  calendar: FactoryCalendar[] = [],
  weeklyOffDay: number = 5
): string {
  if (workingDays < 0) {
    return addWorkingDays(endDate, Math.abs(workingDays), calendar, weeklyOffDay);
  }
  const lookup = buildCalendarLookup(calendar);
  let cursor = endDate;
  if (workingDays === 0) {
    return isFactoryWorkingDay(cursor, calendar, weeklyOffDay, lookup)
      ? cursor
      : getPreviousWorkingDay(cursor, calendar, weeklyOffDay);
  }
  let remaining = Math.round(workingDays);
  let guard = 0;
  while (remaining > 0 && guard < 1500) {
    cursor = addRawCalendarDays(cursor, -1);
    if (isFactoryWorkingDay(cursor, calendar, weeklyOffDay, lookup)) {
      remaining--;
    }
    guard++;
  }
  return cursor;
}

/** Signed working-day difference: positive if dateB > dateA, negative if dateB < dateA */
export function workingDayDiff(
  dateA: string,
  dateB: string,
  calendar: FactoryCalendar[] = [],
  weeklyOffDay: number = 5
): number {
  if (dateA === dateB) return 0;
  const lookup = buildCalendarLookup(calendar);
  const forward = dateB > dateA;
  let cursor = dateA;
  let count = 0;
  let guard = 0;
  while ((forward ? cursor < dateB : cursor > dateB) && guard < 1500) {
    cursor = addRawCalendarDays(cursor, forward ? 1 : -1);
    if (isFactoryWorkingDay(cursor, calendar, weeklyOffDay, lookup)) {
      count += forward ? 1 : -1;
    }
    guard++;
  }
  return count;
}

// ============================================================================
// SECTION 8: CUTTING & SEWING SYNCHRONIZATION
// ============================================================================

export function generateCuttingPlan(params: {
  order: ProductionPlan;
  sewingSchedule: DailyProductionEntry[];
  calendar: FactoryCalendar[];
  leadTimes?: TNALeadTimeConfig;
}): CuttingPlan | null {
  const { order, sewingSchedule, calendar, leadTimes = DEFAULT_TNA_LEAD_TIMES } = params;
  if (!sewingSchedule || sewingSchedule.length === 0) return null;

  const sewingStart = sewingSchedule[0].date;
  const sewingEnd = sewingSchedule[sewingSchedule.length - 1].date;
  const route: ProcessRoute = order.route || 'Solid';

  const peakSewingDaily = Math.max(...sewingSchedule.map(d => d.plannedQty), 1);
  const dailyCuttingCapacity =
    order.cuttingDailyCapacity && order.cuttingDailyCapacity > 0
      ? Math.round(order.cuttingDailyCapacity)
      : Math.max(Math.round(peakSewingDaily * 1.25), 1000);

  // Route-aware lead days before sewing start (includes Print / Embroidery lead time)
  let preSewingLeadDays = leadTimes.cuttingBufferDays;
  if (route === 'Prt') preSewingLeadDays += leadTimes.printingLeadDays;
  else if (route === 'Emb') preSewingLeadDays += leadTimes.embroideryLeadDays;
  else if (route === 'Prt+Emb') {
    preSewingLeadDays += Math.max(leadTimes.printingLeadDays, leadTimes.embroideryLeadDays) + 1;
  }

  const requiredCuttingDays = calculateRequiredDays(order.orderQty, dailyCuttingCapacity);

  // Latest cutting end must be before sewing finishes (by at least cuttingBufferDays)
  const targetCuttingEnd = subtractWorkingDays(
    sewingEnd,
    Math.min(leadTimes.cuttingBufferDays, Math.max(1, sewingSchedule.length - 1)),
    calendar
  );

  // Cutting start must precede sewing start by preSewingLeadDays
  const cuttingStartBySewLead = subtractWorkingDays(sewingStart, preSewingLeadDays, calendar);
  const cuttingStartByEndTarget =
    requiredCuttingDays > 1
      ? subtractWorkingDays(targetCuttingEnd, requiredCuttingDays - 1, calendar)
      : targetCuttingEnd;

  // Choose the earlier start so cutting starts before sewing input AND finishes before sewing ends
  const cuttingStartDate =
    cuttingStartBySewLead <= cuttingStartByEndTarget ? cuttingStartBySewLead : cuttingStartByEndTarget;

  // Build day-by-day cutting schedule
  const cuttingByDate = new Map<string, number>();
  let remainingCut = order.orderQty;
  let cursor = alignToWorkingDayForward(cuttingStartDate, calendar);
  let cuttingEndDate = cursor;
  let guard = 0;

  while (remainingCut > 0 && guard < 1200) {
    if (isFactoryWorkingDay(cursor, calendar)) {
      const qty = Math.min(remainingCut, dailyCuttingCapacity);
      cuttingByDate.set(cursor, qty);
      remainingCut -= qty;
      cuttingEndDate = cursor;
    }
    cursor = addRawCalendarDays(cursor, 1);
    guard++;
  }

  // Merge Cutting & Sewing dates into a synchronized timeline
  const sewByDate = new Map<string, number>();
  sewingSchedule.forEach(s => sewByDate.set(s.date, s.plannedQty));

  const allDates = Array.from(new Set([...cuttingByDate.keys(), ...sewByDate.keys()])).sort();
  let cumCut = 0;
  let cumSew = 0;
  const dailySchedule: DailyCuttingOutput[] = allDates.map(d => {
    const cQty = cuttingByDate.get(d) || 0;
    const sQty = sewByDate.get(d) || 0;
    cumCut += cQty;
    cumSew += sQty;
    return {
      date: d,
      cuttingQty: cQty,
      cumulativeCuttingQty: cumCut,
      sewingInputQty: sQty,
      cumulativeSewingQty: cumSew,
      wipBalance: cumCut - cumSew
    };
  });

  // Check material & capacity alerts
  let materialShortageAlert: string | null = null;
  if (order.fabricReadyDate) {
    const requiredFabricReady = subtractWorkingDays(
      cuttingStartDate,
      leadTimes.fabricInspectionDays,
      calendar
    );
    if (order.fabricReadyDate > requiredFabricReady) {
      materialShortageAlert = `Fabric ready date (${order.fabricReadyDate}) is later than required pre-inspection date (${requiredFabricReady}) for cutting start (${cuttingStartDate}).`;
    }
  }
  if (order.fabricInspected === false) {
    materialShortageAlert = materialShortageAlert
      ? `${materialShortageAlert} Fabric inspection is also pending.`
      : `Fabric inspection has not been cleared ahead of cutting start (${cuttingStartDate}).`;
  }

  let capacityShortageAlert: string | null = null;
  const minWip = Math.min(...dailySchedule.map(d => d.wipBalance));
  if (dailyCuttingCapacity < peakSewingDaily) {
    capacityShortageAlert = `Daily cutting capacity (${dailyCuttingCapacity.toLocaleString()} pcs/d) is below peak sewing demand (${peakSewingDaily.toLocaleString()} pcs/d).`;
  } else if (minWip < 0) {
    capacityShortageAlert = `Cutting-to-sewing WIP goes negative (${minWip.toLocaleString()} pcs); start cutting earlier or increase cutting capacity.`;
  } else if (cuttingEndDate > sewingEnd) {
    capacityShortageAlert = `Cutting finishes (${cuttingEndDate}) after sewing end (${sewingEnd}).`;
  }

  return {
    orderNo: order.orderNo,
    cuttingStartDate,
    cuttingEndDate,
    dailyCuttingCapacity,
    totalCuttingQty: order.orderQty,
    requiredCuttingDays,
    fabricReadyDate: order.fabricReadyDate,
    fabricInspected: order.fabricInspected,
    materialShortageAlert,
    capacityShortageAlert,
    dailySchedule
  };
}

// ============================================================================
// SECTION 7: AUTOMATIC T&A GENERATION (19 Milestones)
// ============================================================================

export function generateTNAMilestones(params: {
  order: ProductionPlan;
  sewingStartDate: string;
  sewingEndDate: string;
  exFactoryDate: string;
  cuttingPlan: CuttingPlan | null;
  calendar: FactoryCalendar[];
  leadTimes?: TNALeadTimeConfig;
  referenceToday?: string;
}): TNAMilestone[] {
  const {
    order,
    sewingStartDate,
    sewingEndDate,
    exFactoryDate,
    cuttingPlan,
    calendar,
    leadTimes = DEFAULT_TNA_LEAD_TIMES,
    referenceToday = getDhakaTodayIso()
  } = params;

  const route: ProcessRoute = order.route || 'Solid';
  const hasPrinting = route === 'Prt' || route === 'Prt+Emb';
  const hasEmbroidery = route === 'Emb' || route === 'Prt+Emb';

  const cutStart = cuttingPlan?.cuttingStartDate || subtractWorkingDays(sewingStartDate, leadTimes.cuttingBufferDays, calendar);
  const cutEnd = cuttingPlan?.cuttingEndDate || subtractWorkingDays(sewingEndDate, 1, calendar);

  // Upstream milestones derived backward from Cutting Start
  const fabricInspectionEnd = subtractWorkingDays(cutStart, 1, calendar);
  const fabricInspectionStart =
    leadTimes.fabricInspectionDays > 1
      ? subtractWorkingDays(fabricInspectionEnd, leadTimes.fabricInspectionDays - 1, calendar)
      : fabricInspectionEnd;
  const fabricInhouseDate = subtractWorkingDays(cutStart, leadTimes.fabricInhouseBeforeCutDays, calendar);
  const yarnReadinessDate = subtractWorkingDays(fabricInhouseDate, leadTimes.yarnReadinessBeforeFabricDays, calendar);
  const fabricBookingDate = subtractWorkingDays(yarnReadinessDate, leadTimes.fabricBookingBeforeYarnDays, calendar);
  const ppMeetingDate = subtractWorkingDays(cutStart, leadTimes.ppMeetingBeforeCutDays, calendar);
  const orderConfirmDate = subtractWorkingDays(fabricBookingDate, leadTimes.orderConfirmBeforeBookingDays, calendar);

  // Optional Print & Embroidery milestones between Cutting and Sewing
  const printStart = hasPrinting ? addWorkingDays(cutStart, 1, calendar) : null;
  const printEnd = hasPrinting ? subtractWorkingDays(sewingEndDate, 1, calendar) : null;
  const embStart = hasEmbroidery
    ? addWorkingDays(cutStart, route === 'Prt+Emb' ? 2 : 1, calendar)
    : null;
  const embEnd = hasEmbroidery ? subtractWorkingDays(sewingEndDate, 1, calendar) : null;

  // Downstream milestones derived forward from Sewing
  const finishingStart = addWorkingDays(sewingStartDate, 1, calendar);
  const finishingEnd = addWorkingDays(sewingEndDate, leadTimes.finishingDays, calendar);
  const finalInspectionStart = addWorkingDays(finishingEnd, 1, calendar);
  const finalInspectionEnd =
    leadTimes.finalInspectionDays > 1
      ? addWorkingDays(finalInspectionStart, leadTimes.finalInspectionDays - 1, calendar)
      : finalInspectionStart;
  const packingStart = addWorkingDays(finalInspectionEnd, 1, calendar);
  const packingEnd =
    leadTimes.packingDays > 1
      ? addWorkingDays(packingStart, leadTimes.packingDays - 1, calendar)
      : packingStart;

  const computedDates: Record<string, { start: string | null; end: string | null; active: boolean }> = {
    'Order Confirmation': { start: orderConfirmDate, end: orderConfirmDate, active: true },
    'PP Meeting': { start: ppMeetingDate, end: ppMeetingDate, active: true },
    'Fabric Booking': { start: fabricBookingDate, end: fabricBookingDate, active: true },
    'Yarn Readiness': { start: yarnReadinessDate, end: yarnReadinessDate, active: true },
    'Fabric In-house': { start: fabricInhouseDate, end: fabricInhouseDate, active: true },
    'Fabric Inspection': { start: fabricInspectionStart, end: fabricInspectionEnd, active: true },
    'Cutting Start': { start: cutStart, end: cutStart, active: true },
    'Cutting End': { start: cutEnd, end: cutEnd, active: true },
    'Printing Start': { start: printStart, end: printStart, active: hasPrinting },
    'Printing End': { start: printEnd, end: printEnd, active: hasPrinting },
    'Embroidery Start': { start: embStart, end: embStart, active: hasEmbroidery },
    'Embroidery End': { start: embEnd, end: embEnd, active: hasEmbroidery },
    'Sewing Start': { start: sewingStartDate, end: sewingStartDate, active: true },
    'Sewing End': { start: sewingEndDate, end: sewingEndDate, active: true },
    'Finishing Start': { start: finishingStart, end: finishingStart, active: true },
    'Finishing End': { start: finishingEnd, end: finishingEnd, active: true },
    'Final Inspection': { start: finalInspectionStart, end: finalInspectionEnd, active: true },
    'Packing Completion': { start: packingStart, end: packingEnd, active: true },
    'Ex-factory': { start: exFactoryDate, end: exFactoryDate, active: true }
  };

  // Deduplicated lookup of existing milestones to preserve actual dates & completed history
  const existingByActivity = new Map<string, TNAMilestone>();
  (order.existingMilestones || []).forEach(m => {
    if (m && m.activity && !existingByActivity.has(m.activity)) {
      existingByActivity.set(m.activity, m);
    }
  });

  return TNA_MILESTONE_DEFINITIONS.map((def, idx) => {
    const existing = existingByActivity.get(def.activity);
    const dates = computedDates[def.activity] || { start: null, end: null, active: true };

    const plannedStartDate = dates.start;
    const plannedEndDate = dates.end;

    // NEVER overwrite actual milestone dates
    const actualStartDate = existing?.actualStartDate ?? null;
    const actualEndDate = existing?.actualEndDate ?? null;

    let status: TNAMilestoneStatus = 'PENDING';
    let varianceDays = 0;

    if (!dates.active) {
      status = 'PENDING';
      varianceDays = 0;
    } else if (existing?.status === 'COMPLETED' || actualEndDate) {
      // Preserve completed milestone history
      status = 'COMPLETED';
      if (actualEndDate && plannedEndDate) {
        varianceDays = workingDayDiff(plannedEndDate, actualEndDate, calendar);
      }
    } else if (actualStartDate) {
      if (plannedEndDate && referenceToday > plannedEndDate) {
        status = 'DELAYED';
        varianceDays = workingDayDiff(plannedEndDate, referenceToday, calendar);
      } else {
        status = 'IN_PROGRESS';
        varianceDays = 0;
      }
    } else if (plannedEndDate && referenceToday > plannedEndDate) {
      status = 'DELAYED';
      varianceDays = workingDayDiff(plannedEndDate, referenceToday, calendar);
    } else {
      status = 'PENDING';
      varianceDays = 0;
    }

    return {
      id: existing?.id || `tna-${order.id}-${idx + 1}`,
      orderNo: order.orderNo,
      activity: def.activity,
      plannedStartDate,
      plannedEndDate,
      actualStartDate,
      actualEndDate,
      responsibleDepartment: existing?.responsibleDepartment || def.department,
      status,
      varianceDays,
      dependsOn: def.dependsOn,
      isOptional: Boolean(def.isOptional),
      isActive: dates.active
    };
  });
}

// ============================================================================
// SECTION 9: SEWING LINE LOADING & CONFLICT VALIDATION ENGINE
// ============================================================================

export function validateLineConflicts(params: {
  candidate: ProductionPlan;
  candidateSchedule: DailyProductionEntry[];
  existingPlans: PlanCard[];
  lines: ProductionLine[];
  calendar: FactoryCalendar[];
}): ScheduleConflictAlert[] {
  const { candidate, candidateSchedule, existingPlans, lines, calendar } = params;
  const alerts: ScheduleConflictAlert[] = [];

  if (!candidate.lineId || candidateSchedule.length === 0) return alerts;

  const line = lines.find(l => l.id === candidate.lineId);
  if (line && candidate.manpower > line.manpower) {
    alerts.push({
      id: `alert-mp-${candidate.id}`,
      severity: 'error',
      type: 'MANPOWER_SHORTAGE',
      lineId: line.id,
      orderNo: candidate.orderNo,
      message: `Manpower shortage on Line ${line.lineNo}: order requires ${candidate.manpower} MP, line capacity is ${line.manpower} MP.`
    });
  }

  const candidateStart = candidateSchedule[0].date;
  const candidateEnd = candidateSchedule[candidateSchedule.length - 1].date;

  // Check overlapping orders on the same line
  const sameLineOthers = existingPlans.filter(
    p =>
      p.id !== candidate.id &&
      p.lineId === candidate.lineId &&
      p.runStatus !== 'Finished' &&
      p.startDate &&
      p.endDate
  );

  const overlappedOrders: string[] = [];
  let firstOverlapDate: string | undefined;

  sameLineOthers.forEach(other => {
    const overlapStart = candidateStart > other.startDate ? candidateStart : other.startDate;
    const overlapEnd = candidateEnd < other.endDate ? candidateEnd : other.endDate;
    if (overlapStart <= overlapEnd) {
      // Allow single-day same-day changeover only if strictly touching at boundary; multi-day or full overlap is a conflict
      const overlapWorkingDays = workingDayDiff(overlapStart, overlapEnd, calendar) + (isFactoryWorkingDay(overlapStart, calendar) ? 1 : 0);
      if (overlapWorkingDays >= 1) {
        overlappedOrders.push(other.poNumber);
        if (!firstOverlapDate || overlapStart < firstOverlapDate) {
          firstOverlapDate = overlapStart;
        }
      }
    }
  });

  if (overlappedOrders.length > 0) {
    alerts.push({
      id: `alert-overlap-${candidate.id}`,
      severity: 'error',
      type: 'LINE_OVERLAP',
      lineId: candidate.lineId,
      orderNo: candidate.orderNo,
      date: firstOverlapDate,
      message: `Line ${line?.lineNo || candidate.lineId} is already occupied (${overlappedOrders.join(', ')}) starting ${firstOverlapDate}.`
    });
  }

  // Check daily line overload (>100% of line available minutes)
  if (line) {
    const lineDailyCapacityMins = line.manpower * (line.workingHours || 8) * 60 * ((line.targetEfficiency || 60) / 100);
    const overloadedDay = candidateSchedule.find(day => {
      const orderMins = day.plannedQty * candidate.smv;
      return lineDailyCapacityMins > 0 && orderMins > lineDailyCapacityMins * 1.05;
    });
    if (overloadedDay) {
      const pct = Math.round(((overloadedDay.plannedQty * candidate.smv) / lineDailyCapacityMins) * 100);
      alerts.push({
        id: `alert-overload-${candidate.id}`,
        severity: 'warning',
        type: 'LINE_OVERLOAD',
        lineId: line.id,
        orderNo: candidate.orderNo,
        date: overloadedDay.date,
        message: `Line ${line.lineNo} exceeds finite capacity (${pct}% load) on ${overloadedDay.date}.`
      });
    }
  }

  return alerts;
}

/**
 * Computes line-wise daily loading records for heatmap & daily output charts.
 */
export function computeLineLoading(params: {
  plans: PlanCard[];
  lines: ProductionLine[];
  calendar: FactoryCalendar[];
  startDate: string;
  endDate: string;
}): LineLoading[] {
  const { plans, lines, calendar, startDate, endDate } = params;
  const lookup = buildCalendarLookup(calendar);
  const results: LineLoading[] = [];

  const activePlans = plans.filter(p => p.lineId && p.runStatus !== 'Finished' && p.startDate && p.endDate);

  // Build list of dates in range
  const dates: string[] = [];
  let cur = startDate;
  let guard = 0;
  while (cur <= endDate && guard < 180) {
    dates.push(cur);
    cur = addRawCalendarDays(cur, 1);
    guard++;
  }

  lines
    .filter(l => l.status === 'Active')
    .forEach(line => {
      const linePlans = activePlans.filter(p => p.lineId === line.id);

      dates.forEach(date => {
        const cal = getCalendarDayInfo(date, calendar, line.workingHours || 8, 5, lookup);
        const dayOrders = linePlans.filter(p => p.startDate <= date && p.endDate >= date);
        const totalHours = cal.isWorkingDay ? cal.workingHours + (cal.overtimeHours || 0) : 0;
        const effectiveEff = cal.efficiencyOverride ?? line.targetEfficiency ?? 60;

        // Baseline reference SMV for capacity conversion (avg SMV of loaded orders or 12)
        const avgSmv =
          dayOrders.length > 0
            ? dayOrders.reduce((s, o) => s + (o.smv || 12), 0) / dayOrders.length
            : 12;

        const plannedCapacity =
          cal.isWorkingDay && totalHours > 0
            ? Math.round((line.manpower * totalHours * 60 * (effectiveEff / 100)) / avgSmv)
            : 0;

        let plannedOutput = 0;
        let requiredManpower = 0;
        dayOrders.forEach(o => {
          const mp = (o.operators ?? 0) + (o.helpers ?? 0) || line.manpower;
          requiredManpower = Math.max(requiredManpower, mp);
          if (cal.isWorkingDay) {
            const hrs = o.hoursPerDay || totalHours || 8;
            const eff = cal.efficiencyOverride ?? o.planEff ?? o.efficiencyPercent ?? effectiveEff;
            const dayCap =
              o.dayTarget && o.dayTarget > 0
                ? o.dayTarget
                : Math.round((mp * hrs * 60 * (eff / 100)) / (o.smv || 12));
            plannedOutput += dayCap;
          }
        });

        const loadingPercentage =
          plannedCapacity > 0
            ? Math.round((plannedOutput / plannedCapacity) * 100)
            : plannedOutput > 0
              ? 100
              : 0;

        const manpowerShortage = Math.max(0, requiredManpower - line.manpower);

        results.push({
          lineId: line.id,
          lineNo: line.lineNo,
          date,
          allocatedOrder: dayOrders.map(o => o.poNumber),
          availableManpower: line.manpower,
          requiredManpower,
          plannedCapacity,
          plannedOutput,
          loadingPercentage,
          isOverloaded: loadingPercentage > 100,
          hasOverlap: dayOrders.length > 1,
          manpowerShortage
        });
      });
    });

  return results;
}

// ============================================================================
// SECTION 5 & 6: FORWARD & BACKWARD PLANNING ENGINES
// ============================================================================

export interface PlanningEngineOptions {
  existingPlans?: PlanCard[];
  lines?: ProductionLine[];
  leadTimes?: TNALeadTimeConfig;
  referenceToday?: string;
}

function getPostSewingLeadDays(leadTimes: TNALeadTimeConfig): number {
  return (
    Math.max(0, leadTimes.finishingDays) +
    Math.max(0, leadTimes.finalInspectionDays) +
    Math.max(0, leadTimes.packingDays) +
    Math.max(0, leadTimes.dispatchLeadDays)
  );
}

/**
 * SECTION 5 — FORWARD PLANNING ENGINE
 * Starts from Planned Sewing Start Date, accumulates actual day-by-day capacity
 * using factory calendar (holidays, OT, date-specific hours & efficiency),
 * determines exact Sewing End Date, synchronizes Cutting & 19 T&A milestones,
 * and validates delivery feasibility & line conflicts.
 */
export function generateForwardPlan(
  order: ProductionPlan,
  calendar: FactoryCalendar[],
  options: PlanningEngineOptions = {}
): PlanGenerationResult {
  const {
    existingPlans = [],
    lines = [],
    leadTimes = DEFAULT_TNA_LEAD_TIMES,
    referenceToday = getDhakaTodayIso()
  } = options;

  const baseDailyCapacity = calculateDailyCapacity(
    order.manpower,
    order.workingHours,
    order.plannedEfficiency,
    order.smv
  );

  if (!order.plannedSewingStartDate) {
    return {
      planningMode: 'FORWARD',
      sewingStartDate: null,
      sewingEndDate: null,
      exFactoryDate: order.plannedExFactoryDate,
      projectedExFactoryDate: null,
      dailyCapacity: Math.round(baseDailyCapacity),
      requiredWorkingDays: calculateRequiredDays(order.orderQty, baseDailyCapacity),
      bufferDays: 0,
      dailyProductionPlan: [],
      cuttingPlan: null,
      tnaMilestones: [],
      alerts: [],
      feasibilityStatus: 'DRAFT'
    };
  }

  const lookup = buildCalendarLookup(calendar);
  const startDate = alignToWorkingDayForward(order.plannedSewingStartDate, calendar);

  // Accumulate actual day-by-day production output until orderQty is completed
  const dailyProductionPlan: DailyProductionEntry[] = [];
  let remaining = order.orderQty;
  let cumulative = 0;
  let cursor = startDate;
  let guard = 0;

  while (remaining > 0 && guard < 1500) {
    const dayInfo = getCalendarDayInfo(cursor, calendar, order.workingHours, 5, lookup);
    if (dayInfo.isWorkingDay) {
      const regularHrs = dayInfo.workingHours > 0 ? dayInfo.workingHours : order.workingHours;
      const otHrs = Math.max(0, dayInfo.overtimeHours || 0);
      const totalDayHrs = regularHrs + otHrs;
      const eff = dayInfo.efficiencyOverride ?? order.plannedEfficiency;
      const actualDayCap = calculateDailyCapacity(order.manpower, totalDayHrs, eff, order.smv);
      const roundedCap = Math.max(1, Math.round(actualDayCap));
      const plannedQty = Math.min(remaining, roundedCap);

      cumulative += plannedQty;
      remaining -= plannedQty;

      dailyProductionPlan.push({
        date: cursor,
        workingHours: regularHrs,
        overtimeHours: otHrs,
        effectiveEfficiency: eff,
        dailyCapacity: roundedCap,
        plannedQty,
        cumulativeQty: cumulative,
        remainingQty: remaining
      });
    }
    cursor = addRawCalendarDays(cursor, 1);
    guard++;
  }

  const sewingStartDate = dailyProductionPlan[0]?.date || startDate;
  const sewingEndDate = dailyProductionPlan[dailyProductionPlan.length - 1]?.date || startDate;
  const requiredWorkingDays = dailyProductionPlan.length;

  const postSewingLeadDays = getPostSewingLeadDays(leadTimes);
  const projectedExFactoryDate = addWorkingDays(sewingEndDate, postSewingLeadDays, calendar);
  const targetExFactory = order.plannedExFactoryDate || projectedExFactoryDate;

  const bufferDays = order.plannedExFactoryDate
    ? workingDayDiff(projectedExFactoryDate, order.plannedExFactoryDate, calendar)
    : 0;

  // Synchronize Cutting & T&A Milestones
  const cuttingPlan = generateCuttingPlan({
    order,
    sewingSchedule: dailyProductionPlan,
    calendar,
    leadTimes
  });

  const tnaMilestones = generateTNAMilestones({
    order,
    sewingStartDate,
    sewingEndDate,
    exFactoryDate: targetExFactory,
    cuttingPlan,
    calendar,
    leadTimes,
    referenceToday
  });

  // Collect feasibility, material, cutting, and line conflict alerts
  const alerts: ScheduleConflictAlert[] = validateLineConflicts({
    candidate: order,
    candidateSchedule: dailyProductionPlan,
    existingPlans,
    lines,
    calendar
  });

  if (order.plannedExFactoryDate && projectedExFactoryDate > order.plannedExFactoryDate) {
    const lateDays = Math.abs(bufferDays);
    alerts.push({
      id: `alert-deliv-${order.id}`,
      severity: 'error',
      type: 'DELIVERY_IMPOSSIBLE',
      orderNo: order.orderNo,
      date: projectedExFactoryDate,
      message: `Delivery date impossible: projected Ex-factory (${projectedExFactoryDate}) misses commitment (${order.plannedExFactoryDate}) by ${lateDays} working day(s).`
    });
  }

  if (cuttingPlan?.materialShortageAlert) {
    alerts.push({
      id: `alert-mat-${order.id}`,
      severity: 'error',
      type: 'MATERIAL_RISK',
      orderNo: order.orderNo,
      date: cuttingPlan.cuttingStartDate,
      message: cuttingPlan.materialShortageAlert
    });
  }

  if (cuttingPlan?.capacityShortageAlert) {
    alerts.push({
      id: `alert-cut-${order.id}`,
      severity: 'warning',
      type: 'CUTTING_SHORTAGE',
      orderNo: order.orderNo,
      date: cuttingPlan.cuttingStartDate,
      message: cuttingPlan.capacityShortageAlert
    });
  }

  const hasError = alerts.some(a => a.severity === 'error');
  const hasLineOverload = alerts.some(a => a.type === 'LINE_OVERLOAD' || a.type === 'LINE_OVERLAP' || a.type === 'MANPOWER_SHORTAGE');
  const hasWarning = alerts.some(a => a.severity === 'warning') || (order.plannedExFactoryDate !== null && bufferDays >= 0 && bufferDays <= 1);

  let feasibilityStatus: PlanFeasibilityStatus = 'FEASIBLE';
  if (hasLineOverload) feasibilityStatus = 'OVERLOADED';
  else if (hasError || hasWarning) feasibilityStatus = 'AT_RISK';

  return {
    planningMode: 'FORWARD',
    sewingStartDate,
    sewingEndDate,
    exFactoryDate: targetExFactory,
    projectedExFactoryDate,
    dailyCapacity: Math.round(baseDailyCapacity),
    requiredWorkingDays,
    bufferDays,
    dailyProductionPlan,
    cuttingPlan,
    tnaMilestones,
    alerts,
    feasibilityStatus
  };
}

/**
 * SECTION 6 — BACKWARD PLANNING ENGINE
 * Starts from Planned Ex-factory Date, deducts configurable finishing,
 * inspection, packing & dispatch lead times to determine latest sewing completion,
 * walks backward using actual daily capacities to identify the latest feasible
 * sewing start date, generates synchronized cutting & 19 T&A milestones, and validates conflicts.
 */
export function generateBackwardPlan(
  order: ProductionPlan,
  calendar: FactoryCalendar[],
  options: PlanningEngineOptions = {}
): PlanGenerationResult {
  const {
    existingPlans = [],
    lines = [],
    leadTimes = DEFAULT_TNA_LEAD_TIMES,
    referenceToday = getDhakaTodayIso()
  } = options;

  const baseDailyCapacity = calculateDailyCapacity(
    order.manpower,
    order.workingHours,
    order.plannedEfficiency,
    order.smv
  );

  if (!order.plannedExFactoryDate) {
    return {
      planningMode: 'BACKWARD',
      sewingStartDate: null,
      sewingEndDate: null,
      exFactoryDate: null,
      projectedExFactoryDate: null,
      dailyCapacity: Math.round(baseDailyCapacity),
      requiredWorkingDays: calculateRequiredDays(order.orderQty, baseDailyCapacity),
      bufferDays: 0,
      dailyProductionPlan: [],
      cuttingPlan: null,
      tnaMilestones: [],
      alerts: [],
      feasibilityStatus: 'DRAFT'
    };
  }

  const lookup = buildCalendarLookup(calendar);
  const exFactoryDate = alignToWorkingDayBackward(order.plannedExFactoryDate, calendar);
  const postSewingLeadDays = getPostSewingLeadDays(leadTimes);

  // 2 & 3. Deduct finishing, inspection, packing & dispatch lead times -> latest sewing completion date
  const latestSewingEndDate = subtractWorkingDays(exFactoryDate, postSewingLeadDays, calendar);

  // 4 & 5. Walk backward day-by-day accumulating actual daily capacities until orderQty is satisfied
  const backwardDays: Array<{
    date: string;
    workingHours: number;
    overtimeHours: number;
    effectiveEfficiency: number;
    dailyCapacity: number;
  }> = [];

  let accumulatedCap = 0;
  let cursor = latestSewingEndDate;
  let guard = 0;

  while (accumulatedCap < order.orderQty && guard < 1500) {
    const dayInfo = getCalendarDayInfo(cursor, calendar, order.workingHours, 5, lookup);
    if (dayInfo.isWorkingDay) {
      const regularHrs = dayInfo.workingHours > 0 ? dayInfo.workingHours : order.workingHours;
      const otHrs = Math.max(0, dayInfo.overtimeHours || 0);
      const totalDayHrs = regularHrs + otHrs;
      const eff = dayInfo.efficiencyOverride ?? order.plannedEfficiency;
      const actualDayCap = Math.max(
        1,
        Math.round(calculateDailyCapacity(order.manpower, totalDayHrs, eff, order.smv))
      );

      backwardDays.push({
        date: cursor,
        workingHours: regularHrs,
        overtimeHours: otHrs,
        effectiveEfficiency: eff,
        dailyCapacity: actualDayCap
      });
      accumulatedCap += actualDayCap;
    }
    cursor = addRawCalendarDays(cursor, -1);
    guard++;
  }

  // Reverse to chronological order and allocate exact order quantities forward
  const chronological = backwardDays.reverse();
  let remaining = order.orderQty;
  let cumulative = 0;
  const dailyProductionPlan: DailyProductionEntry[] = [];

  for (const d of chronological) {
    if (remaining <= 0) break;
    const plannedQty = Math.min(remaining, d.dailyCapacity);
    cumulative += plannedQty;
    remaining -= plannedQty;
    dailyProductionPlan.push({
      date: d.date,
      workingHours: d.workingHours,
      overtimeHours: d.overtimeHours,
      effectiveEfficiency: d.effectiveEfficiency,
      dailyCapacity: d.dailyCapacity,
      plannedQty,
      cumulativeQty: cumulative,
      remainingQty: remaining
    });
  }

  const sewingStartDate = dailyProductionPlan[0]?.date || latestSewingEndDate;
  const sewingEndDate = dailyProductionPlan[dailyProductionPlan.length - 1]?.date || latestSewingEndDate;
  const requiredWorkingDays = dailyProductionPlan.length;
  const projectedExFactoryDate = addWorkingDays(sewingEndDate, postSewingLeadDays, calendar);
  const bufferDays = workingDayDiff(referenceToday, sewingStartDate, calendar);

  // 6. Cutting & Material Readiness + T&A Milestones
  const cuttingPlan = generateCuttingPlan({
    order,
    sewingSchedule: dailyProductionPlan,
    calendar,
    leadTimes
  });

  const tnaMilestones = generateTNAMilestones({
    order,
    sewingStartDate,
    sewingEndDate,
    exFactoryDate,
    cuttingPlan,
    calendar,
    leadTimes,
    referenceToday
  });

  // 7. Validate line allocations, delivery impossibility & material readiness
  const alerts: ScheduleConflictAlert[] = validateLineConflicts({
    candidate: order,
    candidateSchedule: dailyProductionPlan,
    existingPlans,
    lines,
    calendar
  });

  if (sewingStartDate < referenceToday) {
    const overdueDays = Math.abs(workingDayDiff(sewingStartDate, referenceToday, calendar));
    alerts.push({
      id: `alert-deliv-back-${order.id}`,
      severity: 'error',
      type: 'DELIVERY_IMPOSSIBLE',
      orderNo: order.orderNo,
      date: sewingStartDate,
      message: `Delivery date impossible: latest feasible Sewing Start (${sewingStartDate}) is ${overdueDays} working day(s) in the past relative to ${referenceToday}.`
    });
  } else if (cuttingPlan && cuttingPlan.cuttingStartDate < referenceToday) {
    alerts.push({
      id: `alert-cut-past-${order.id}`,
      severity: 'warning',
      type: 'DELIVERY_IMPOSSIBLE',
      orderNo: order.orderNo,
      date: cuttingPlan.cuttingStartDate,
      message: `Tight schedule: Cutting Start (${cuttingPlan.cuttingStartDate}) is already before ${referenceToday}.`
    });
  }

  if (cuttingPlan?.materialShortageAlert) {
    alerts.push({
      id: `alert-mat-${order.id}`,
      severity: 'error',
      type: 'MATERIAL_RISK',
      orderNo: order.orderNo,
      date: cuttingPlan.cuttingStartDate,
      message: cuttingPlan.materialShortageAlert
    });
  }

  if (cuttingPlan?.capacityShortageAlert) {
    alerts.push({
      id: `alert-cut-${order.id}`,
      severity: 'warning',
      type: 'CUTTING_SHORTAGE',
      orderNo: order.orderNo,
      date: cuttingPlan.cuttingStartDate,
      message: cuttingPlan.capacityShortageAlert
    });
  }

  const hasError = alerts.some(a => a.severity === 'error');
  const hasLineOverload = alerts.some(
    a => a.type === 'LINE_OVERLOAD' || a.type === 'LINE_OVERLAP' || a.type === 'MANPOWER_SHORTAGE'
  );
  const hasWarning = alerts.some(a => a.severity === 'warning');

  let feasibilityStatus: PlanFeasibilityStatus = 'FEASIBLE';
  if (hasLineOverload) feasibilityStatus = 'OVERLOADED';
  else if (hasError || hasWarning) feasibilityStatus = 'AT_RISK';

  return {
    planningMode: 'BACKWARD',
    sewingStartDate,
    sewingEndDate,
    exFactoryDate,
    projectedExFactoryDate,
    dailyCapacity: Math.round(baseDailyCapacity),
    requiredWorkingDays,
    bufferDays,
    dailyProductionPlan,
    cuttingPlan,
    tnaMilestones,
    alerts,
    feasibilityStatus
  };
}

/** Unified entry point dispatching Forward or Backward mode */
export function runProductionPlanEngine(
  order: ProductionPlan,
  calendar: FactoryCalendar[],
  options: PlanningEngineOptions = {}
): PlanGenerationResult {
  if (order.planningMode === 'BACKWARD') {
    return generateBackwardPlan(order, calendar, options);
  }
  return generateForwardPlan(order, calendar, options);
}

/** Helper converting an existing PlanCard + ProductionLine into a ProductionPlan model */
export function planCardToProductionPlan(
  card: PlanCard,
  line?: ProductionLine
): ProductionPlan {
  const manpower =
    (card.operators ?? 0) + (card.helpers ?? 0) ||
    line?.manpower ||
    40;
  const workingHours = card.hoursPerDay || line?.workingHours || 8;
  const plannedEfficiency = card.planEff || card.efficiencyPercent || line?.targetEfficiency || 60;
  const smv = card.smv > 0 ? card.smv : 10;
  const dailyCapacity = Math.round(calculateDailyCapacity(manpower, workingHours, plannedEfficiency, smv));
  const requiredWorkingDays = calculateRequiredDays(Math.max(1, card.orderQty), Math.max(1, dailyCapacity));
  const mode: PlanningMode = card.planningMode || 'FORWARD';

  return {
    id: card.id,
    orderNo: card.poNumber,
    buyer: card.buyer,
    styleNo: card.style,
    productCategory: card.item || card.category,
    orderQty: card.orderQty,
    smv,
    lineId: card.lineId,
    manpower,
    workingHours,
    plannedEfficiency,
    planningMode: mode,
    plannedSewingStartDate: card.startDate || null,
    plannedSewingEndDate: card.endDate || null,
    plannedExFactoryDate: card.shipDate || card.updatedEtd || card.etd || null,
    dailyCapacity,
    requiredWorkingDays,
    status: card.feasibilityStatus || (card.atRisk ? 'AT_RISK' : 'FEASIBLE'),
    createdAt: card.createdAt || new Date().toISOString(),
    updatedAt: card.updatedAt || new Date().toISOString(),
    route: card.route || 'Solid',
    fabricReadyDate: card.fabricReadyDate || null,
    fabricInspected: card.fabricInspected,
    cuttingDailyCapacity: card.cuttingDailyCapacity,
    existingMilestones: card.tnaMilestones
  };
}
