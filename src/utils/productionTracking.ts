/**
 * Real-Time Operation Bulletin Matching & Production Lifecycle Engine
 * Connects Style Library, Operation Bulletins (IE & CAD), Cutting, Sewing, and Finishing
 * directly with the Turag Planning Board using the Order Master as the single source of truth.
 */

import {
  DailyPlan,
  OverallProductionStatus,
  PlanCard,
  ProcessKey,
  ProductionCompletionCriteria,
  ProductionLine,
  ProductionStageKey,
  StageProgressStatus,
  Style
} from '../types';
import { OperationBulletin } from '../types/ieCad';

export const DEFAULT_COMPLETION_CRITERIA: ProductionCompletionCriteria = {
  requireCuttingComplete: true,
  requireSewingComplete: true,
  requireFinishingComplete: true,
  completionThresholdPct: 100
};

export interface BulletinMatchInfo {
  available: boolean;
  label: 'OB Available' | 'OB Pending';
  bulletin: OperationBulletin | null;
  bulletinId: string | null;
  styleId: string | null;
  revision: number | null;
  status: OperationBulletin['status'] | null;
}

export interface StageProgressMetrics {
  planQty: number;
  actualQty: number;
  balanceQty: number;
  achievementPct: number;
  startDate: string | null;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  status: StageProgressStatus;
  dailyEntriesCount: number;
}

export interface OrderProductionSnapshot {
  card: PlanCard;
  line: ProductionLine | null;
  styleId: string | null;
  ob: BulletinMatchInfo;
  cutting: StageProgressMetrics;
  sewing: StageProgressMetrics & { lineNo: string };
  finishing: StageProgressMetrics;
  overallStatus: OverallProductionStatus;
  isProductionCompleted: boolean;
  completedAt: string | null;
  completionBlockers: string[];
}

function normalizeCode(val: string | undefined | null): string {
  return (val || '').trim().toUpperCase();
}

/**
 * Matches an order/PlanCard to its Style Library entry and Operation Bulletin
 * without creating duplicates. Uses direct ID match first, then Style Code + Buyer,
 * then Style Code fallback.
 */
export function matchBulletinForPlanCard(
  card: PlanCard,
  bulletins: OperationBulletin[],
  styles: Style[]
): BulletinMatchInfo {
  const normCardStyle = normalizeCode(card.style);
  const normCardBuyer = normalizeCode(card.buyer);

  const matchedStyle =
    (card.styleId ? styles.find(s => s.id === card.styleId) : undefined) ||
    styles.find(s => normalizeCode(s.code) === normCardStyle) ||
    null;

  let matchedBulletin: OperationBulletin | null = null;

  if (card.operationBulletinId) {
    matchedBulletin = bulletins.find(b => b.id === card.operationBulletinId) || null;
  }

  if (!matchedBulletin && normCardStyle) {
    // Prefer exact styleNo + buyer match, highest revision first
    const byStyle = bulletins
      .filter(b => normalizeCode(b.styleNo) === normCardStyle)
      .sort((a, b) => (b.revision || 1) - (a.revision || 1));

    if (byStyle.length > 0) {
      matchedBulletin =
        byStyle.find(b => normalizeCode(b.customer) === normCardBuyer) || byStyle[0];
    }
  }

  if (matchedBulletin) {
    return {
      available: true,
      label: 'OB Available',
      bulletin: matchedBulletin,
      bulletinId: matchedBulletin.id,
      styleId: matchedStyle?.id || matchedBulletin.styleId || null,
      revision: matchedBulletin.revision,
      status: matchedBulletin.status
    };
  }

  return {
    available: false,
    label: 'OB Pending',
    bulletin: null,
    bulletinId: null,
    styleId: matchedStyle?.id || null,
    revision: null,
    status: null
  };
}

function extractStageActuals(
  card: PlanCard,
  stage: ProductionStageKey
): { totalQty: number; earliestDate: string | null; entriesCount: number } {
  const actuals = card.actuals || {};
  const byDate = new Map<string, number>();

  Object.entries(actuals).forEach(([key, rawQty]) => {
    const qty = Math.max(0, Number(rawQty) || 0);
    if (qty <= 0) return;

    if (stage === 'CUT') {
      if (key.startsWith('CUT_SOLID:')) {
        const d = key.slice('CUT_SOLID:'.length);
        byDate.set(d, (byDate.get(d) || 0) + qty);
      } else if (key.startsWith('CUT_PE:')) {
        const d = key.slice('CUT_PE:'.length);
        byDate.set(d, (byDate.get(d) || 0) + qty);
      } else if (key.startsWith('CUT:')) {
        const d = key.slice('CUT:'.length);
        byDate.set(d, (byDate.get(d) || 0) + qty);
      }
    } else if (stage === 'SEW') {
      if (key.startsWith('SEW:')) {
        const d = key.slice('SEW:'.length);
        byDate.set(d, (byDate.get(d) || 0) + qty);
      }
    } else if (stage === 'FIN') {
      if (key.startsWith('FIN:')) {
        const d = key.slice('FIN:'.length);
        byDate.set(d, (byDate.get(d) || 0) + qty);
      }
    }
  });

  let totalQty = 0;
  let earliestDate: string | null = null;
  byDate.forEach((qty, date) => {
    totalQty += qty;
    if (!earliestDate || date < earliestDate) {
      earliestDate = date;
    }
  });

  // Preserve legacy sewnQty / shippedQty data for backwards compatibility
  if (stage === 'SEW' && (card.sewnQty || 0) > totalQty) {
    totalQty = Math.round(card.sewnQty || 0);
  }
  if (
    stage === 'FIN' &&
    (card.presentStatus === 'Shipped' || card.presentStatus === 'Packed') &&
    (card.shippedQty || 0) > totalQty
  ) {
    totalQty = Math.round(card.shippedQty || 0);
  }

  return {
    totalQty,
    earliestDate,
    entriesCount: byDate.size
  };
}

function deriveStageStatus(params: {
  planQty: number;
  actualQty: number;
  achievementPct: number;
  thresholdPct: number;
  downstreamStarted: boolean;
  plannedEndDate: string | null;
  todayStr: string;
}): StageProgressStatus {
  const {
    planQty,
    actualQty,
    achievementPct,
    thresholdPct,
    downstreamStarted,
    plannedEndDate,
    todayStr
  } = params;

  if (actualQty <= 0) return 'Not Started';
  if (planQty > 0 && achievementPct >= thresholdPct) return 'Completed';
  if (
    downstreamStarted ||
    achievementPct >= 60 ||
    (Boolean(plannedEndDate) && plannedEndDate! < todayStr)
  ) {
    return 'Partially Completed';
  }
  return 'In Progress';
}

export function getStageProcessKeyForRoute(
  stage: ProductionStageKey,
  route?: PlanCard['route']
): ProcessKey {
  if (stage === 'CUT') {
    return !route || route === 'Solid' ? 'CUT_SOLID' : 'CUT_PE';
  }
  if (stage === 'FIN') return 'FIN';
  return 'SEW';
}

/**
 * Computes real-time Cutting, Sewing, Finishing progress and automatic Production Lifecycle
 * for a single PlanCard against configured completion criteria.
 */
export function computeOrderProductionSnapshot(params: {
  card: PlanCard;
  line: ProductionLine | null;
  processPlans?: Record<ProcessKey, DailyPlan[]>;
  bulletins: OperationBulletin[];
  styles: Style[];
  criteria?: ProductionCompletionCriteria;
  todayStr: string;
}): OrderProductionSnapshot {
  const {
    card,
    line,
    processPlans,
    bulletins,
    styles,
    criteria = DEFAULT_COMPLETION_CRITERIA,
    todayStr
  } = params;

  const threshold = Math.max(50, Math.min(100, criteria.completionThresholdPct || 100));
  const ob = matchBulletinForPlanCard(card, bulletins, styles);

  // Plan quantities & scheduled windows from existing FRP daily process engine
  const cutEntries = [
    ...(processPlans?.CUT_SOLID || []),
    ...(processPlans?.CUT_PE || [])
  ].filter(e => e.planQty > 0);
  const sewEntries = (processPlans?.SEW || []).filter(e => e.planQty > 0);
  const finEntries = (processPlans?.FIN || []).filter(e => e.planQty > 0);

  const cutDates = cutEntries.map(e => e.date).sort();
  const sewDates = sewEntries.map(e => e.date).sort();
  const finDates = finEntries.map(e => e.date).sort();

  const cutPlannedStart = cutDates[0] || null;
  const cutPlannedEnd = cutDates[cutDates.length - 1] || null;
  const sewPlannedStart = sewDates[0] || card.startDate || null;
  const sewPlannedEnd = sewDates[sewDates.length - 1] || card.endDate || null;
  const finPlannedStart = finDates[0] || null;
  const finPlannedEnd = finDates[finDates.length - 1] || null;

  const cuttingPlanQty = Math.max(
    0,
    card.orderQty || cutEntries.reduce((s, e) => s + e.planQty, 0)
  );
  const sewingPlanQty = Math.max(0, card.orderQty);
  const finishingPlanQty = Math.max(0, card.orderQty);

  const cutActualInfo = extractStageActuals(card, 'CUT');
  const sewActualInfo = extractStageActuals(card, 'SEW');
  const finActualInfo = extractStageActuals(card, 'FIN');

  // Cutting actual: if order has explicit cutting actuals, use them.
  const cuttingActualQty = cutActualInfo.totalQty;
  const sewingActualQty = sewActualInfo.totalQty;
  const finishingActualQty = finActualInfo.totalQty;

  const cuttingAchievementPct =
    cuttingPlanQty > 0 ? Math.min(999, (cuttingActualQty / cuttingPlanQty) * 100) : 0;
  const sewingAchievementPct =
    sewingPlanQty > 0 ? Math.min(999, (sewingActualQty / sewingPlanQty) * 100) : 0;
  const finishingAchievementPct =
    finishingPlanQty > 0 ? Math.min(999, (finishingActualQty / finishingPlanQty) * 100) : 0;

  const finishingStatus = deriveStageStatus({
    planQty: finishingPlanQty,
    actualQty: finishingActualQty,
    achievementPct: finishingAchievementPct,
    thresholdPct: threshold,
    downstreamStarted: card.presentStatus === 'Shipped',
    plannedEndDate: finPlannedEnd,
    todayStr
  });

  const sewingStatus = deriveStageStatus({
    planQty: sewingPlanQty,
    actualQty: sewingActualQty,
    achievementPct: sewingAchievementPct,
    thresholdPct: threshold,
    downstreamStarted: finishingActualQty > 0,
    plannedEndDate: sewPlannedEnd,
    todayStr
  });

  const cuttingStatus = deriveStageStatus({
    planQty: cuttingPlanQty,
    actualQty: cuttingActualQty,
    achievementPct: cuttingAchievementPct,
    thresholdPct: threshold,
    downstreamStarted: sewingActualQty > 0,
    plannedEndDate: cutPlannedEnd,
    todayStr
  });

  // Evaluate strict completion criteria (NEVER complete solely on Cutting=100% or Sewing=100% alone)
  const completionBlockers: string[] = [];
  if (criteria.requireCuttingComplete && cuttingAchievementPct < threshold) {
    completionBlockers.push(`Cutting ${cuttingAchievementPct.toFixed(0)}% < ${threshold}%`);
  }
  if (criteria.requireSewingComplete && sewingAchievementPct < threshold) {
    completionBlockers.push(`Sewing ${sewingAchievementPct.toFixed(0)}% < ${threshold}%`);
  }
  if (criteria.requireFinishingComplete && finishingAchievementPct < threshold) {
    completionBlockers.push(`Finishing ${finishingAchievementPct.toFixed(0)}% < ${threshold}%`);
  }

  const hasAnyCriterion =
    criteria.requireCuttingComplete ||
    criteria.requireSewingComplete ||
    criteria.requireFinishingComplete;

  const isProductionCompleted =
    (hasAnyCriterion && completionBlockers.length === 0 && card.orderQty > 0) ||
    card.productionStage === 'Production Completed';

  // Automatic Lifecycle Flow:
  // Order Created → Planning → Cutting In Progress → Sewing In Progress → Finishing In Progress → Production Completed
  let overallStatus: OverallProductionStatus;
  if (isProductionCompleted) {
    overallStatus = 'Production Completed';
  } else if (finishingActualQty > 0 || card.presentStatus === 'Finishing' || card.presentStatus === 'Packed') {
    overallStatus = 'Finishing In Progress';
  } else if (sewingActualQty > 0) {
    overallStatus = 'Sewing In Progress';
  } else if (cuttingActualQty > 0) {
    overallStatus = 'Cutting In Progress';
  } else if (card.lineId) {
    overallStatus = 'Planning';
  } else {
    overallStatus = 'Order Created';
  }

  return {
    card,
    line,
    styleId: ob.styleId,
    ob,
    cutting: {
      planQty: cuttingPlanQty,
      actualQty: cuttingActualQty,
      balanceQty: Math.max(0, cuttingPlanQty - cuttingActualQty),
      achievementPct: cuttingAchievementPct,
      startDate: cutActualInfo.earliestDate || cutPlannedStart,
      plannedStartDate: cutPlannedStart,
      plannedEndDate: cutPlannedEnd,
      status: cuttingStatus,
      dailyEntriesCount: cutActualInfo.entriesCount
    },
    sewing: {
      planQty: sewingPlanQty,
      actualQty: sewingActualQty,
      balanceQty: Math.max(0, sewingPlanQty - sewingActualQty),
      achievementPct: sewingAchievementPct,
      startDate: sewActualInfo.earliestDate || sewPlannedStart,
      plannedStartDate: sewPlannedStart,
      plannedEndDate: sewPlannedEnd,
      status: sewingStatus,
      dailyEntriesCount: sewActualInfo.entriesCount,
      lineNo: line?.lineNo || 'Unassigned'
    },
    finishing: {
      planQty: finishingPlanQty,
      actualQty: finishingActualQty,
      balanceQty: Math.max(0, finishingPlanQty - finishingActualQty),
      achievementPct: finishingAchievementPct,
      startDate: finActualInfo.earliestDate || finPlannedStart,
      plannedStartDate: finPlannedStart,
      plannedEndDate: finPlannedEnd,
      status: finishingStatus,
      dailyEntriesCount: finActualInfo.entriesCount
    },
    overallStatus,
    isProductionCompleted,
    completedAt: isProductionCompleted ? card.productionCompletedAt || card.updatedAt || null : null,
    completionBlockers
  };
}
