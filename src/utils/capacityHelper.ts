import { PlanCard, ProductionLine, ConflictRecord, AutoResolveProposal } from '../types';

/**
 * Calculates line daily capacity in SMV minutes.
 * Capacity (Minutes) = Manpower * Working Hours * 60 * (Target Efficiency / 100)
 */
export function calculateLineDailyCapacitySMV(line: ProductionLine): number {
  const totalRawMinutes = line.manpower * line.workingHours * 60;
  return totalRawMinutes * (line.targetEfficiency / 100);
}

/**
 * Calculates daily planned SMV for a PO card.
 * Daily SMV = Planned Pcs Per Day * SMV
 */
export function calculateCardDailySMV(card: PlanCard): number {
  if (card.plannedPcsPerDay && card.plannedPcsPerDay > 0) {
    return card.plannedPcsPerDay * card.smv;
  }
  // Fallback if pcs per day not set: orderQty / total working days
  const start = new Date(card.startDate).getTime();
  const end = new Date(card.endDate).getTime();
  const days = Math.max(1, Math.round((end - start) / 86400000) + 1);
  const dailyPcs = card.orderQty / days;
  return dailyPcs * card.smv;
}

/**
 * Detects finite capacity conflicts across all lines and date ranges.
 */
export function detectCapacityConflicts(
  plans: PlanCard[],
  lines: ProductionLine[]
): ConflictRecord[] {
  const lineMap = new Map<string, ProductionLine>();
  lines.forEach(l => lineMap.set(l.id, l));

  // Map: lineId -> dateStr -> cards[]
  const lineDateMap = new Map<string, Map<string, PlanCard[]>>();

  plans.forEach(card => {
    if (card.runStatus === 'Finished') return; // finished plans don't count towards active conflict
    if (!card.startDate || !card.endDate) return;

    const start = new Date(card.startDate);
    const end = new Date(card.endDate);

    for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
      const dateStr = dt.toISOString().split('T')[0];
      if (!lineDateMap.has(card.lineId)) {
        lineDateMap.set(card.lineId, new Map());
      }
      const dateMap = lineDateMap.get(card.lineId)!;
      if (!dateMap.has(dateStr)) {
        dateMap.set(dateStr, []);
      }
      dateMap.get(dateStr)!.push(card);
    }
  });

  const conflicts: ConflictRecord[] = [];

  lineDateMap.forEach((dateMap, lineId) => {
    const line = lineMap.get(lineId);
    if (!line) return;
    const lineCapacitySMV = calculateLineDailyCapacitySMV(line);

    dateMap.forEach((cards, dateStr) => {
      // Direct overlap count check or SMV overload check
      let totalDailySmv = 0;
      cards.forEach(c => {
        totalDailySmv += calculateCardDailySMV(c);
      });

      const overloadPercent = lineCapacitySMV > 0 ? (totalDailySmv / lineCapacitySMV) * 100 : 0;

      // Conflict if more than 1 running card scheduled simultaneously or SMV exceeds 115% capacity
      if (cards.length > 1 || overloadPercent > 115) {
        conflicts.push({
          lineId,
          lineNo: line.lineNo,
          dateStr,
          totalPlannedSmv: Math.round(totalDailySmv),
          capacitySmv: Math.round(lineCapacitySMV),
          overloadPercent: Math.round(overloadPercent),
          conflictingCards: cards
        });
      }
    });
  });

  return conflicts;
}

/**
 * Finite Capacity Scheduler Auto-Resolver.
 * Automatically reallocates overlapping/overloaded PO cards across available lines and date slots.
 */
export function autoResolveCapacityConflicts(
  currentPlans: PlanCard[],
  lines: ProductionLine[]
): AutoResolveProposal {
  const conflictsBefore = detectCapacityConflicts(currentPlans, lines);
  if (conflictsBefore.length === 0) {
    return {
      id: `prop-${Date.now()}`,
      conflictsResolved: 0,
      reallocationsCount: 0,
      originalPlans: [...currentPlans],
      newPlans: [...currentPlans],
      summary: 'No capacity conflicts found. All line schedules are operating within finite limits.'
    };
  }

  // Clone plans for auto-scheduling
  const newPlans = JSON.parse(JSON.stringify(currentPlans)) as PlanCard[];
  let reallocationsCount = 0;

  // Find all lines
  const activeLines = lines.filter(l => l.status !== 'Maintenance');

  // Identify cards involved in conflicts
  const conflictCardIds = new Set<string>();
  conflictsBefore.forEach(c => {
    c.conflictingCards.forEach(card => conflictCardIds.add(card.id));
  });

  // Helper to check line occupancy range
  const isLineOccupied = (lineId: string, startDateStr: string, endDateStr: string, excludeCardId: string): boolean => {
    const s1 = new Date(startDateStr).getTime();
    const e1 = new Date(endDateStr).getTime();

    return newPlans.some(p => {
      if (p.id === excludeCardId || p.lineId !== lineId) return false;
      const s2 = new Date(p.startDate).getTime();
      const e2 = new Date(p.endDate).getTime();

      // Check date range intersection
      return Math.max(s1, s2) <= Math.min(e1, e2);
    });
  };

  // Process conflict cards
  conflictCardIds.forEach(cardId => {
    const card = newPlans.find(p => p.id === cardId);
    if (!card || card.runStatus === 'Finished') return;

    // Check if currently overlapping
    const cardStart = new Date(card.startDate).getTime();
    const cardEnd = new Date(card.endDate).getTime();
    const durationDays = Math.max(1, Math.round((cardEnd - cardStart) / 86400000));

    // Try finding another active line with zero overlap
    let resolved = false;
    for (const line of activeLines) {
      if (!isLineOccupied(line.id, card.startDate, card.endDate, card.id)) {
        if (card.lineId !== line.id) {
          card.lineId = line.id;
          reallocationsCount++;
          resolved = true;
          break;
        }
      }
    }

    // If no line is free at the exact same dates, shift start date forward to nearest free slot
    if (!resolved) {
      for (const line of activeLines) {
        let testStart = new Date(card.startDate);
        for (let shiftDays = 1; shiftDays <= 30; shiftDays++) {
          testStart.setDate(testStart.getDate() + 1);
          const testStartStr = testStart.toISOString().split('T')[0];
          const testEnd = new Date(testStart.getTime() + durationDays * 86400000);
          const testEndStr = testEnd.toISOString().split('T')[0];

          if (!isLineOccupied(line.id, testStartStr, testEndStr, card.id)) {
            card.lineId = line.id;
            card.startDate = testStartStr;
            card.endDate = testEndStr;
            reallocationsCount++;
            resolved = true;
            break;
          }
        }
        if (resolved) break;
      }
    }
  });

  const conflictsAfter = detectCapacityConflicts(newPlans, lines);
  const resolvedCount = Math.max(0, conflictsBefore.length - conflictsAfter.length);

  return {
    id: `prop-${Date.now()}`,
    conflictsResolved: resolvedCount,
    reallocationsCount,
    originalPlans: currentPlans,
    newPlans,
    summary: `Successfully resolved ${resolvedCount} capacity bottleneck(s) by reallocating ${reallocationsCount} order card(s) to free line slots.`
  };
}

/**
 * Calculate card end date based on line manpower, working hours, SMV, target efficiency and order quantity.
 */
export function calculateEndDate(
  startDateStr: string,
  orderQty: number,
  smv: number,
  line: ProductionLine
): { endDateStr: string; plannedPcsPerDay: number } {
  const lineCapacitySMV = calculateLineDailyCapacitySMV(line);
  const totalRequiredSMV = orderQty * smv;

  const neededWorkingDays = Math.max(1, Math.ceil(totalRequiredSMV / lineCapacitySMV));
  const plannedPcsPerDay = Math.round(lineCapacitySMV / smv);

  const start = new Date(startDateStr);
  const end = new Date(start.getTime() + (neededWorkingDays - 1) * 86400000);

  return {
    endDateStr: end.toISOString().split('T')[0],
    plannedPcsPerDay
  };
}
