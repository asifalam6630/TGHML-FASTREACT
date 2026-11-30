/**
 * Pure, UI-free Calculation Engine for Operator Skill Matrix & Learning Curve Integration.
 * Turag Garments & Hosiery Mills Ltd. — Operation Bulletin ERP
 */

import {
  DailyProductionEntry,
  IEMachineAlias,
  LearningCurveConfig,
  LearningModelType,
  LearningProfile,
  OBOperationRow,
  OperationBulletin,
  OperationComplexity,
  OperatorMaster,
  OperatorSkillAssessment,
  SkillAdjustmentRule,
  SkillLevel,
  SkillLevelMaster
} from '../types/ieCad';
import { OBCalculationResult } from './ob';

export const SKILL_LEVEL_MASTERS: SkillLevelMaster[] = [
  {
    level: 'L1',
    numericValue: 1,
    classification: 'Trainee',
    description: 'Requires continuous supervision',
    colorKey: 'red'
  },
  {
    level: 'L2',
    numericValue: 2,
    classification: 'Beginner',
    description: 'Can perform with regular support',
    colorKey: 'orange'
  },
  {
    level: 'L3',
    numericValue: 3,
    classification: 'Competent',
    description: 'Can perform independently',
    colorKey: 'yellow'
  },
  {
    level: 'L4',
    numericValue: 4,
    classification: 'Proficient',
    description: 'Maintains good speed and quality',
    colorKey: 'green'
  },
  {
    level: 'L5',
    numericValue: 5,
    classification: 'Expert/Trainer',
    description: 'Highly skilled and capable of training others',
    colorKey: 'blue'
  }
];

export const SKILL_LEVEL_RANK: Record<SkillLevel, number> = {
  L1: 1,
  L2: 2,
  L3: 3,
  L4: 4,
  L5: 5
};

export function normalizeOperationKey(customId?: string, description?: string): string {
  const code = (customId || '').trim().toUpperCase();
  if (code) return code;
  return (description || '').trim().toUpperCase();
}

export function getSkillLevelMaster(level: SkillLevel): SkillLevelMaster {
  return SKILL_LEVEL_MASTERS.find(m => m.level === level) || SKILL_LEVEL_MASTERS[2];
}

export interface AssignedOperatorEntry {
  id?: string;
  name: string;
}

/**
 * Resolves all operators assigned to an Operation Bulletin row (supporting both
 * multi-operator arrays and legacy single-operator fields) with deduplication.
 */
export function getRowAssignedOperators(
  row: Pick<
    OBOperationRow,
    'assignedOperatorIds' | 'operatorNames' | 'assignedOperatorId' | 'operatorName'
  >,
  operators: OperatorMaster[]
): AssignedOperatorEntry[] {
  const entries: AssignedOperatorEntry[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (id: string | undefined, name: string | undefined) => {
    const cleanId = (id || '').trim() || undefined;
    let cleanName = (name || '').trim();
    let resolvedId = cleanId;

    if (resolvedId && !cleanName) {
      const matched = operators.find(o => o.id === resolvedId);
      if (matched) cleanName = matched.name;
    } else if (!resolvedId && cleanName) {
      const matched = operators.find(
        o => o.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (matched) {
        resolvedId = matched.id;
        cleanName = matched.name;
      }
    }

    if (!resolvedId && !cleanName) return;
    const dedupeKey = resolvedId ? `id:${resolvedId}` : `name:${cleanName.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    entries.push({ id: resolvedId, name: cleanName || resolvedId || '' });
  };

  if (Array.isArray(row.assignedOperatorIds) || Array.isArray(row.operatorNames)) {
    const ids = row.assignedOperatorIds || [];
    const names = row.operatorNames || [];
    const maxLen = Math.max(ids.length, names.length);
    for (let i = 0; i < maxLen; i += 1) {
      pushUnique(ids[i], names[i]);
    }
    return entries;
  }

  if (row.assignedOperatorId) {
    const matched = operators.find(o => o.id === row.assignedOperatorId);
    pushUnique(row.assignedOperatorId, matched?.name || row.operatorName);
    return entries;
  }

  if ((row.operatorName || '').trim()) {
    row.operatorName!
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(part => pushUnique(undefined, part));
  }

  return entries;
}

/**
 * Builds a normalized OBOperationRow patch from a list of assigned operators,
 * keeping multi-operator arrays and legacy primary fields in sync.
 */
export function buildRowOperatorPatch(
  entries: AssignedOperatorEntry[]
): Partial<OBOperationRow> {
  const deduped: AssignedOperatorEntry[] = [];
  const seen = new Set<string>();
  entries.forEach(entry => {
    const id = entry.id?.trim() || undefined;
    const name = entry.name.trim();
    if (!id && !name) return;
    const key = id ? `id:${id}` : `name:${name.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    deduped.push({ id, name: name || id || '' });
  });

  return {
    assignedOperatorIds: deduped
      .map(e => e.id)
      .filter((id): id is string => Boolean(id)),
    operatorNames: deduped.map(e => e.name),
    assignedOperatorId: deduped[0]?.id,
    operatorName: deduped.map(e => e.name).join(', ')
  };
}

/**
 * Derive an operator's overall skill classification from their approved assessments.
 */
export function computeOperatorOverallSkill(
  operatorId: string,
  assessments: OperatorSkillAssessment[]
): {
  qualifiedCount: number;
  approvedCount: number;
  multiSkilled: boolean;
  highestLevel: SkillLevel;
  overallLevel: SkillLevel;
  overallClassification: string;
} {
  const approved = assessments.filter(
    a => a.operatorId === operatorId && a.status === 'Approved'
  );
  const qualified = approved.filter(a => SKILL_LEVEL_RANK[a.skillLevel] >= 3);
  if (approved.length === 0) {
    return {
      qualifiedCount: 0,
      approvedCount: 0,
      multiSkilled: false,
      highestLevel: 'L1',
      overallLevel: 'L1',
      overallClassification: 'Trainee'
    };
  }
  const avgRank =
    approved.reduce((sum, a) => sum + SKILL_LEVEL_RANK[a.skillLevel], 0) / approved.length;
  const maxRank = Math.max(...approved.map(a => SKILL_LEVEL_RANK[a.skillLevel]));
  const roundedRank = Math.min(5, Math.max(1, Math.round(avgRank)));
  const overallLevel = (`L${roundedRank}`) as SkillLevel;
  const highestLevel = (`L${maxRank}`) as SkillLevel;

  return {
    qualifiedCount: qualified.length,
    approvedCount: approved.length,
    multiSkilled: qualified.length >= 3,
    highestLevel,
    overallLevel,
    overallClassification: getSkillLevelMaster(overallLevel).classification
  };
}

/**
 * Find the active assessment for a given operator and operation row.
 * Prefers Approved assessments, falls back to Pending if none approved yet.
 */
export function findOperatorAssessmentForOperation(
  operatorId: string,
  row: Pick<OBOperationRow, 'customId' | 'operationDescription'>,
  assessments: OperatorSkillAssessment[]
): OperatorSkillAssessment | null {
  const key = normalizeOperationKey(row.customId, row.operationDescription);
  const titleUpper = (row.operationDescription || '').trim().toUpperCase();

  const matches = assessments.filter(a => {
    if (a.operatorId !== operatorId || a.status === 'Rejected') return false;
    const aKey = a.operationKey.trim().toUpperCase();
    const aTitle = a.operationTitle.trim().toUpperCase();
    return aKey === key || (titleUpper.length > 0 && aTitle === titleUpper);
  });

  if (matches.length === 0) return null;
  const approved = matches.find(m => m.status === 'Approved');
  return approved || matches[0];
}

export type SkillMatrixDropdownTier =
  | 'qualified_op_machine'
  | 'qualified_op_or_machine'
  | 'related_below_skill'
  | 'fallback';

export interface RowSkillMatrixOperatorOption {
  operator: OperatorMaster;
  effectiveLevel: SkillLevel | null;
  effectiveRank: number;
  levelSource: 'operation' | 'machine' | 'overall' | 'none';
  operationMatched: boolean;
  machineMatched: boolean;
  assessmentStatus: 'Approved' | 'Pending' | 'Unassessed';
  meetsReqSkill: boolean;
  alreadyAssignedElsewhere: boolean;
  tier: SkillMatrixDropdownTier;
  matchTag: string;
}

function buildEquivalentMachineSet(
  machineCode: string | undefined,
  machineAliases: IEMachineAlias[]
): Set<string> {
  const normalized = (machineCode || '').trim().toUpperCase();
  const set = new Set<string>();
  if (!normalized) return set;
  set.add(normalized);
  machineAliases.forEach(a => {
    const opMc = a.operationMachineCode.trim().toUpperCase();
    const thMc = a.threadMachineCode.trim().toUpperCase();
    if (opMc === normalized && thMc) set.add(thMc);
    if (thMc === normalized && opMc) set.add(opMc);
  });
  return set;
}

function findFuzzyOperationAssessment(
  operatorId: string,
  row: Pick<OBOperationRow, 'customId' | 'operationDescription'>,
  assessments: OperatorSkillAssessment[]
): OperatorSkillAssessment | null {
  const exact = findOperatorAssessmentForOperation(operatorId, row, assessments);
  if (exact) return exact;

  const desc = (row.operationDescription || '').trim().toUpperCase();
  if (desc.length < 4) return null;

  const stopWords = new Set(['WITH', 'AND', 'AT', 'THE', 'FOR', 'TO', 'OF', 'IN', 'ON', 'CM', 'MM']);
  const rowTokens = desc
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 3 && !stopWords.has(w));
  if (rowTokens.length === 0) return null;

  const opAssessments = assessments.filter(
    a => a.operatorId === operatorId && a.status !== 'Rejected'
  );

  let best: { assessment: OperatorSkillAssessment; score: number } | null = null;
  for (const a of opAssessments) {
    const aTitle = a.operationTitle.trim().toUpperCase();
    let score = 0;
    if (aTitle.includes(desc) || desc.includes(aTitle)) {
      score = 100;
    } else {
      const aTokens = new Set(
        aTitle
          .replace(/[^A-Z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(w => w.length >= 3 && !stopWords.has(w))
      );
      let overlap = 0;
      rowTokens.forEach(tok => {
        if (aTokens.has(tok)) overlap += 1;
      });
      if (overlap >= 2 || (rowTokens.length === 1 && overlap === 1)) {
        score = overlap * 20;
      }
    }
    if (score > 0) {
      const totalScore =
        score +
        (a.status === 'Approved' ? 10 : 0) +
        SKILL_LEVEL_RANK[a.skillLevel];
      if (!best || totalScore > best.score) {
        best = { assessment: a, score: totalScore };
      }
    }
  }
  return best ? best.assessment : null;
}

/**
 * Evaluates all active operators from the Operator Skill Matrix library for a given
 * Operation Bulletin row, matching by operation expertise, machine specialization,
 * and required skill level.
 */
export function getSkillMatrixOperatorsForOperationRow(params: {
  row: Pick<
    OBOperationRow,
    | 'id'
    | 'customId'
    | 'operationDescription'
    | 'machineCode'
    | 'requiredSkillLevel'
    | 'assignedOperatorId'
    | 'operatorName'
  >;
  operators: OperatorMaster[];
  assessments: OperatorSkillAssessment[];
  machineAliases?: IEMachineAlias[];
  otherAssignedOperatorIds?: Set<string>;
}): RowSkillMatrixOperatorOption[] {
  const {
    row,
    operators,
    assessments,
    machineAliases = [],
    otherAssignedOperatorIds = new Set<string>()
  } = params;

  const activeOperators = operators.filter(o => o.active !== false);
  const reqLevel: SkillLevel = row.requiredSkillLevel || 'L3';
  const reqRank = SKILL_LEVEL_RANK[reqLevel];
  const eqMachines = buildEquivalentMachineSet(row.machineCode, machineAliases);

  const evaluated: RowSkillMatrixOperatorOption[] = activeOperators.map(op => {
    const opAssessment = findFuzzyOperationAssessment(op.id, row, assessments);
    const operationMatched = Boolean(opAssessment);

    const specMatched =
      eqMachines.size > 0 &&
      op.machineSpecializations.some(m => eqMachines.has(m.trim().toUpperCase()));

    // Find highest non-rejected assessment on an equivalent machine
    const machineAssessments =
      eqMachines.size > 0
        ? assessments
            .filter(
              a =>
                a.operatorId === op.id &&
                a.status !== 'Rejected' &&
                a.machineCode &&
                eqMachines.has(a.machineCode.trim().toUpperCase())
            )
            .sort((a, b) => {
              const stDiff = (b.status === 'Approved' ? 1 : 0) - (a.status === 'Approved' ? 1 : 0);
              if (stDiff !== 0) return stDiff;
              return SKILL_LEVEL_RANK[b.skillLevel] - SKILL_LEVEL_RANK[a.skillLevel];
            })
        : [];
    const bestMachineAssessment = machineAssessments[0] || null;
    const machineMatched = specMatched || Boolean(bestMachineAssessment);

    let effectiveLevel: SkillLevel | null = null;
    let levelSource: RowSkillMatrixOperatorOption['levelSource'] = 'none';
    let assessmentStatus: RowSkillMatrixOperatorOption['assessmentStatus'] = 'Unassessed';

    if (opAssessment) {
      effectiveLevel = opAssessment.skillLevel;
      levelSource = 'operation';
      assessmentStatus = opAssessment.status === 'Approved' ? 'Approved' : 'Pending';
    } else if (bestMachineAssessment) {
      effectiveLevel = bestMachineAssessment.skillLevel;
      levelSource = 'machine';
      assessmentStatus = bestMachineAssessment.status === 'Approved' ? 'Approved' : 'Pending';
    } else {
      const overall = computeOperatorOverallSkill(op.id, assessments);
      if (overall.approvedCount > 0) {
        effectiveLevel = overall.overallLevel;
        levelSource = 'overall';
        assessmentStatus = 'Approved';
      }
    }

    const effectiveRank = effectiveLevel ? SKILL_LEVEL_RANK[effectiveLevel] : 0;
    const meetsReqSkill = effectiveRank >= reqRank;
    const alreadyAssignedElsewhere = otherAssignedOperatorIds.has(op.id);

    let tier: SkillMatrixDropdownTier = 'fallback';
    if (operationMatched && machineMatched && meetsReqSkill) {
      tier = 'qualified_op_machine';
    } else if ((operationMatched || machineMatched) && meetsReqSkill) {
      tier = 'qualified_op_or_machine';
    } else if (operationMatched || machineMatched) {
      tier = 'related_below_skill';
    }

    let matchTag = 'General';
    if (operationMatched && machineMatched) {
      matchTag = effectiveRank >= 4 ? 'Op + M/C Expert' : 'Op + M/C Match';
    } else if (operationMatched) {
      matchTag = effectiveRank >= 4 ? 'Op Expert' : 'Op Match';
    } else if (machineMatched) {
      matchTag = effectiveRank >= 4 ? `${row.machineCode || 'M/C'} Expert` : `${row.machineCode || 'M/C'} Specialist`;
    }

    return {
      operator: op,
      effectiveLevel,
      effectiveRank,
      levelSource,
      operationMatched,
      machineMatched,
      assessmentStatus,
      meetsReqSkill,
      alreadyAssignedElsewhere,
      tier,
      matchTag
    };
  });

  const tierWeight: Record<SkillMatrixDropdownTier, number> = {
    qualified_op_machine: 4,
    qualified_op_or_machine: 3,
    related_below_skill: 2,
    fallback: 1
  };

  return evaluated.sort((a, b) => {
    const tDiff = tierWeight[b.tier] - tierWeight[a.tier];
    if (tDiff !== 0) return tDiff;
    const opDiff = (b.operationMatched ? 1 : 0) - (a.operationMatched ? 1 : 0);
    if (opDiff !== 0) return opDiff;
    const mcDiff = (b.machineMatched ? 1 : 0) - (a.machineMatched ? 1 : 0);
    if (mcDiff !== 0) return mcDiff;
    const lvlDiff = b.effectiveRank - a.effectiveRank;
    if (lvlDiff !== 0) return lvlDiff;
    const appDiff =
      (b.assessmentStatus === 'Approved' ? 1 : 0) -
      (a.assessmentStatus === 'Approved' ? 1 : 0);
    if (appDiff !== 0) return appDiff;
    return b.operator.historicalEfficiencyPct - a.operator.historicalEfficiencyPct;
  });
}

/**
 * Automatically selects the best matching operator from the Operator Skill Matrix
 * for a given Operation Bulletin row based on its required skill level, operation,
 * and machine specialization.
 */
export function pickBestSkillMatrixOperatorForRow(params: {
  row: Pick<
    OBOperationRow,
    | 'id'
    | 'customId'
    | 'operationDescription'
    | 'machineCode'
    | 'requiredSkillLevel'
    | 'assignedOperatorId'
    | 'operatorName'
  >;
  operators: OperatorMaster[];
  assessments: OperatorSkillAssessment[];
  machineAliases?: IEMachineAlias[];
  otherAssignedOperatorIds?: Set<string>;
}): RowSkillMatrixOperatorOption | null {
  const candidates = getSkillMatrixOperatorsForOperationRow(params);
  if (candidates.length === 0) return null;

  const reqLevel: SkillLevel = params.row.requiredSkillLevel || 'L3';
  const reqRank = SKILL_LEVEL_RANK[reqLevel];

  // Filter to related (operation or machine) candidates first
  const related = candidates.filter(c => c.tier !== 'fallback');
  const pool = related.length > 0 ? related : candidates;

  // Prefer qualified (>= reqRank) operators; within qualified, prioritize:
  // 1) Operation + Machine match over Machine-only
  // 2) Not already assigned to another operation in this bulletin
  // 3) Closest skill level at or above reqRank (so L3 picks L3/L4, L4 picks L4/L5, L5 picks L5)
  // 4) Approved certification & higher historical efficiency
  const qualified = pool.filter(c => c.meetsReqSkill);
  const scoringPool = qualified.length > 0 ? qualified : pool;

  const scored = [...scoringPool].sort((a, b) => {
    const aOpMc = a.operationMatched && a.machineMatched ? 2 : a.operationMatched ? 1 : 0;
    const bOpMc = b.operationMatched && b.machineMatched ? 2 : b.operationMatched ? 1 : 0;
    if (bOpMc !== aOpMc) return bOpMc - aOpMc;

    const aAvail = a.alreadyAssignedElsewhere ? 0 : 1;
    const bAvail = b.alreadyAssignedElsewhere ? 0 : 1;
    if (bAvail !== aAvail) return bAvail - aAvail;

    const aApproved = a.assessmentStatus === 'Approved' ? 1 : 0;
    const bApproved = b.assessmentStatus === 'Approved' ? 1 : 0;
    if (bApproved !== aApproved) return bApproved - aApproved;

    if (qualified.length > 0) {
      // Closest skill level >= reqRank (delta 0 first, then +1, then +2)
      const aDelta = a.effectiveRank - reqRank;
      const bDelta = b.effectiveRank - reqRank;
      if (aDelta !== bDelta) return aDelta - bDelta;
    } else {
      // Below reqRank: pick the highest available level
      if (b.effectiveRank !== a.effectiveRank) return b.effectiveRank - a.effectiveRank;
    }

    return b.operator.historicalEfficiencyPct - a.operator.historicalEfficiencyPct;
  });

  return scored[0] || null;
}

/**
 * Default & configurable learning curve efficiency calculation:
 * Linear baseline: E(d) = E0 + (Et - E0) * MIN((d - 1) / (D - 1), 1)
 * Handles D <= 1 explicitly to prevent division by zero.
 */
export function calculateLearningEfficiencyPct(params: {
  day: number;
  initialEfficiencyPct: number;
  targetEfficiencyPct: number;
  learningDurationDays: number;
  modelType?: LearningModelType;
  nonLinearExponent?: number;
  historicalCalibrationFactor?: number;
}): number {
  const {
    day,
    initialEfficiencyPct: e0,
    targetEfficiencyPct: et,
    learningDurationDays: dTotal,
    modelType = 'linear',
    nonLinearExponent = 0.65,
    historicalCalibrationFactor = 1
  } = params;

  const d = Math.max(1, day);
  let baseEff: number;

  if (dTotal <= 1) {
    // Explicit D = 1 guard to avoid division by zero
    baseEff = et;
  } else {
    const progress = Math.min(Math.max((d - 1) / (dTotal - 1), 0), 1);
    if (modelType === 'exponential') {
      const exp = Math.max(0.2, Math.min(2.5, nonLinearExponent || 0.65));
      baseEff = e0 + (et - e0) * Math.pow(progress, exp);
    } else {
      // Standard linear baseline formula: E(d) = E0 + (Et - E0) * MIN((d - 1) / (D - 1), 1)
      baseEff = e0 + (et - e0) * progress;
    }
  }

  if (modelType === 'historical_calibrated') {
    baseEff = baseEff * historicalCalibrationFactor;
  }

  return Math.max(5, Math.min(130, baseEff));
}

/**
 * Daily Production Output Formula (Section 7):
 * Daily Output = (Manpower * Working Minutes * Planned Efficiency) / Style SMV
 */
export function calculateDailyOutputPcs(params: {
  manpower: number;
  workingMinutes: number;
  efficiencyPct: number;
  styleSmv: number;
}): number {
  const { manpower, workingMinutes, efficiencyPct, styleSmv } = params;
  if (styleSmv <= 0 || manpower <= 0 || workingMinutes <= 0) return 0;
  return (manpower * workingMinutes * (efficiencyPct / 100)) / styleSmv;
}

/**
 * Line-level Actual Efficiency Formula (Section 8):
 * Actual Efficiency (%) = (Actual Output * Style SMV) / (Manpower * Working Minutes) * 100
 */
export function calculateLineActualEfficiencyPct(params: {
  actualOutputPcs: number;
  styleSmv: number;
  manpower: number;
  workingMinutes: number;
}): number {
  const { actualOutputPcs, styleSmv, manpower, workingMinutes } = params;
  const denom = manpower * workingMinutes;
  if (denom <= 0 || styleSmv <= 0) return 0;
  return ((actualOutputPcs * styleSmv) / denom) * 100;
}

export function getLearningProfileForComplexity(
  complexity: OperationComplexity | undefined,
  config: LearningCurveConfig
): LearningProfile {
  const targetComp: OperationComplexity = complexity || 'Moderate';
  return (
    config.profiles.find(p => p.complexity === targetComp) ||
    config.profiles[0] || {
      id: 'fallback',
      name: 'Standard Moderate',
      complexity: 'Moderate',
      modelType: config.defaultModelType,
      initialEfficiencyPct: 45,
      targetEfficiencyPct: 75,
      learningDurationDays: 7,
      nonLinearExponent: 0.7
    }
  );
}

export function getSkillAdjustmentRule(
  gapDelta: number,
  config: LearningCurveConfig
): SkillAdjustmentRule {
  const rules = config.skillAdjustmentRules;
  const exact = rules.find(r => r.gapDelta === gapDelta);
  if (exact) return exact;
  if (gapDelta > 0) {
    const sortedPos = [...rules].filter(r => r.gapDelta > 0).sort((a, b) => b.gapDelta - a.gapDelta);
    if (sortedPos.length > 0) return sortedPos[0];
  }
  if (gapDelta < 0) {
    const sortedNeg = [...rules].filter(r => r.gapDelta < 0).sort((a, b) => a.gapDelta - b.gapDelta);
    if (sortedNeg.length > 0) return sortedNeg[0];
  }
  return {
    id: 'default-match',
    gapDelta: 0,
    label: 'Matched Skill',
    durationMultiplier: 1.0,
    initialEffDeltaPct: 0,
    flagForTraining: false,
    recommendReassignment: false
  };
}

export interface OperatorCandidateMatch {
  operator: OperatorMaster;
  certifiedLevel: SkillLevel | null;
  assessmentStatus: 'Approved' | 'Pending' | 'Unassessed';
  gapDelta: number; // operatorRank - requiredRank
  machineMatched: boolean;
  adjustedLearningDays: number;
  calibratedInitialEffPct: number;
  calibratedTargetEffPct: number;
  suitabilityScore: number;
  alreadyAssignedElsewhere: boolean;
  recommendationNote: string;
}

export interface OperationAllocationAnalysis {
  rowId: string;
  sequence: number;
  operationCode: string;
  operationTitle: string;
  machineCode: string;
  smv: number;
  actualLoading: number;
  complexity: OperationComplexity;
  requiredSkillLevel: SkillLevel;
  qualityCriticality: string;
  baseLearningDays: number;
  baseInitialEffPct: number;
  baseTargetEffPct: number;
  assignedOperator: OperatorMaster | null;
  assignedOperators: OperatorMaster[];
  assignedOperatorLevel: SkillLevel | null;
  assignedAssessmentStatus: 'Approved' | 'Pending' | 'Unassessed';
  gapDelta: number;
  adjustedLearningDays: number;
  extraLearningDaysDueToGap: number;
  calibratedInitialEffPct: number;
  calibratedTargetEffPct: number;
  day1ExpectedPcs: number;
  day1BaselinePcs: number;
  day1OutputGapPcs: number;
  status:
    | 'Unassigned'
    | 'Exceeds'
    | 'Qualified'
    | 'Minor Gap'
    | 'Training Required'
    | 'Reassignment Recommended';
  flagForTraining: boolean;
  recommendReassignment: boolean;
  qualifiedOperatorsCount: number;
  availableQualifiedCount: number;
  shortageCount: number;
  candidates: OperatorCandidateMatch[];
}

export interface StyleSkillGapSummary {
  totalOperations: number;
  assignedOperations: number;
  unassignedOperations: number;
  qualifiedMatches: number;
  minorGaps: number;
  trainingRequiredCount: number;
  reassignmentRecommendedCount: number;
  totalShortageSlots: number;
  avgExtraLearningDays: number;
  maxAdjustedLearningDays: number;
  estimatedDay1OutputLossPcs: number;
  rows: OperationAllocationAnalysis[];
}

export function resolveOperationLearningParams(
  row: OBOperationRow,
  config: LearningCurveConfig
): {
  complexity: OperationComplexity;
  requiredSkillLevel: SkillLevel;
  baseLearningDays: number;
  baseInitialEffPct: number;
  baseTargetEffPct: number;
  modelType: LearningModelType;
  nonLinearExponent: number;
} {
  const complexity: OperationComplexity = row.complexity || (row.smv >= 0.85 ? 'Complex' : row.smv >= 0.55 ? 'Moderate' : row.smv >= 0.35 ? 'Semi-Critical' : 'Basic');
  const profile = getLearningProfileForComplexity(complexity, config);
  const requiredSkillLevel: SkillLevel =
    row.requiredSkillLevel ||
    (complexity === 'Complex'
      ? 'L4'
      : complexity === 'Moderate'
      ? 'L3'
      : complexity === 'Semi-Critical'
      ? 'L3'
      : 'L2');

  return {
    complexity,
    requiredSkillLevel,
    baseLearningDays: Math.max(1, Math.round(row.expectedLearningDays ?? profile.learningDurationDays)),
    baseInitialEffPct: Math.max(5, Math.min(120, row.initialEfficiencyPct ?? profile.initialEfficiencyPct)),
    baseTargetEffPct: Math.max(10, Math.min(130, row.targetEfficiencyPct ?? profile.targetEfficiencyPct)),
    modelType: profile.modelType || config.defaultModelType,
    nonLinearExponent: profile.nonLinearExponent ?? 0.65
  };
}

function calibrateOperatorEfficiency(
  baseEffPct: number,
  targetEffPct: number,
  operator: OperatorMaster | null,
  config: LearningCurveConfig
): number {
  if (!operator || operator.historicalEfficiencyPct <= 0) return baseEffPct;
  const w = Math.max(0, Math.min(1, config.historicalCalibrationWeight));
  // Historical ratio compares operator's actual historical efficiency against standard 75% benchmark
  const historicalRatio = Math.max(0.65, Math.min(1.25, operator.historicalEfficiencyPct / 75));
  const blended = baseEffPct * (1 - w) + baseEffPct * historicalRatio * w;
  return Math.max(10, Math.min(Math.max(targetEffPct * 1.05, 100), blended));
}

export function analyzeBulletinAllocationAndSkillGaps(params: {
  bulletin: OperationBulletin;
  obResult: OBCalculationResult;
  operators: OperatorMaster[];
  assessments: OperatorSkillAssessment[];
  config: LearningCurveConfig;
}): StyleSkillGapSummary {
  const { bulletin, obResult, operators, assessments, config } = params;
  const activeOperators = operators.filter(o => o.active !== false);

  // Track which operator IDs are already assigned across rows in this bulletin
  const assignedOpRowMap = new Map<string, Set<string>>();
  bulletin.operations.forEach(r => {
    getRowAssignedOperators(r, activeOperators).forEach(entry => {
      if (entry.id) {
        let set = assignedOpRowMap.get(entry.id);
        if (!set) {
          set = new Set<string>();
          assignedOpRowMap.set(entry.id, set);
        }
        set.add(r.id);
      }
    });
  });

  const rows: OperationAllocationAnalysis[] = bulletin.operations.map((row, idx) => {
    const obRow = obResult.rows[idx];
    const loading = obRow ? obRow.actualLoading : row.actualLoading ?? 1;
    const base = resolveOperationLearningParams(row, config);
    const reqRank = SKILL_LEVEL_RANK[base.requiredSkillLevel];

    // Match all assigned operators by ID or exact name
    const assignedEntries = getRowAssignedOperators(row, activeOperators);
    const assignedOperators: OperatorMaster[] = [];
    const seenAssignedIds = new Set<string>();
    assignedEntries.forEach(entry => {
      const matched =
        (entry.id ? activeOperators.find(o => o.id === entry.id) : null) ||
        (entry.name
          ? activeOperators.find(
              o => o.name.trim().toLowerCase() === entry.name.trim().toLowerCase()
            )
          : null) ||
        null;
      if (matched && !seenAssignedIds.has(matched.id)) {
        seenAssignedIds.add(matched.id);
        assignedOperators.push(matched);
      }
    });
    const assignedOperator = assignedOperators[0] || null;

    // Evaluate all active operators as candidates
    const candidates: OperatorCandidateMatch[] = activeOperators
      .map(op => {
        const assessment = findOperatorAssessmentForOperation(op.id, row, assessments);
        const certifiedLevel = assessment ? assessment.skillLevel : null;
        const assessmentStatus: 'Approved' | 'Pending' | 'Unassessed' = assessment
          ? assessment.status === 'Approved'
            ? 'Approved'
            : 'Pending'
          : 'Unassessed';
        const opRank = certifiedLevel ? SKILL_LEVEL_RANK[certifiedLevel] : 1;
        const gapDelta = opRank - reqRank;
        const rule = getSkillAdjustmentRule(gapDelta, config);
        const machineMatched = op.machineSpecializations.some(
          m => m.trim().toUpperCase() === row.machineCode.trim().toUpperCase()
        );
        const adjustedLearningDays = Math.max(
          1,
          Math.round(base.baseLearningDays * rule.durationMultiplier)
        );
        const rawInit = Math.max(
          10,
          Math.min(base.baseTargetEffPct, base.baseInitialEffPct + rule.initialEffDeltaPct)
        );
        const calibratedInitialEffPct = calibrateOperatorEfficiency(
          rawInit,
          base.baseTargetEffPct,
          op,
          config
        );
        const calibratedTargetEffPct = calibrateOperatorEfficiency(
          base.baseTargetEffPct,
          base.baseTargetEffPct,
          op,
          config
        );
        const assignedRowSet = assignedOpRowMap.get(op.id);
        const alreadyAssignedElsewhere = Boolean(
          assignedRowSet &&
            (assignedRowSet.size > 1 || (assignedRowSet.size === 1 && !assignedRowSet.has(row.id)))
        );

        // Suitability score for sorting recommendations
        const score =
          (certifiedLevel ? opRank * 22 : 5) +
          (gapDelta >= 0 ? 30 : gapDelta * 18) +
          (assessmentStatus === 'Approved' ? 12 : assessmentStatus === 'Pending' ? 4 : -10) +
          (machineMatched ? 15 : 0) +
          op.historicalEfficiencyPct * 0.25 -
          (alreadyAssignedElsewhere ? 20 : 0);

        let recommendationNote = 'Standard fit';
        if (gapDelta >= 1 && assessmentStatus === 'Approved') {
          recommendationNote = `Exceeds req (${certifiedLevel}) · Faster ramp (${adjustedLearningDays}d)`;
        } else if (gapDelta === 0 && assessmentStatus === 'Approved') {
          recommendationNote = `Qualified (${certifiedLevel}) · Hist. ${op.historicalEfficiencyPct}%`;
        } else if (gapDelta === -1) {
          recommendationNote = `1-level gap (${certifiedLevel || 'Unassessed'}) · +${Math.max(0, adjustedLearningDays - base.baseLearningDays)}d ramp`;
        } else if (gapDelta <= -2) {
          recommendationNote = `Skill shortage (${certifiedLevel || 'Unassessed'}) · Training needed`;
        }

        return {
          operator: op,
          certifiedLevel,
          assessmentStatus,
          gapDelta,
          machineMatched,
          adjustedLearningDays,
          calibratedInitialEffPct,
          calibratedTargetEffPct,
          suitabilityScore: Math.round(score),
          alreadyAssignedElsewhere,
          recommendationNote
        };
      })
      .sort((a, b) => b.suitabilityScore - a.suitabilityScore);

    const qualifiedCandidates = candidates.filter(
      c => c.certifiedLevel && SKILL_LEVEL_RANK[c.certifiedLevel] >= reqRank && c.assessmentStatus === 'Approved'
    );
    const availableQualified = qualifiedCandidates.filter(c => !c.alreadyAssignedElsewhere);

    const assignedCandidates = assignedOperators
      .map(op => candidates.find(c => c.operator.id === op.id))
      .filter((c): c is OperatorCandidateMatch => Boolean(c));
    // For multi-operator rows, evaluate ramp & gap risk against the lowest-skill assigned operator
    const assignedCandidate =
      assignedCandidates.length > 0
        ? assignedCandidates.reduce((worst, curr) =>
            curr.gapDelta < worst.gapDelta ? curr : worst
          )
        : null;

    let status: OperationAllocationAnalysis['status'] = 'Unassigned';
    let flagForTraining = false;
    let recommendReassignment = false;
    let gapDelta = -reqRank;
    let adjustedLearningDays = base.baseLearningDays;
    let calibratedInitialEffPct = base.baseInitialEffPct;
    let calibratedTargetEffPct = base.baseTargetEffPct;

    if (assignedCandidate) {
      gapDelta = assignedCandidate.gapDelta;
      adjustedLearningDays = assignedCandidate.adjustedLearningDays;
      calibratedInitialEffPct = assignedCandidate.calibratedInitialEffPct;
      calibratedTargetEffPct = assignedCandidate.calibratedTargetEffPct;
      const rule = getSkillAdjustmentRule(gapDelta, config);
      flagForTraining = rule.flagForTraining || assignedCandidate.certifiedLevel === 'L1' || assignedCandidate.certifiedLevel === 'L2';
      recommendReassignment =
        rule.recommendReassignment ||
        (assignedCandidate.certifiedLevel !== null &&
          SKILL_LEVEL_RANK[assignedCandidate.certifiedLevel] <= 2 &&
          reqRank >= 4);

      if (recommendReassignment) {
        status = 'Reassignment Recommended';
      } else if (flagForTraining) {
        status = 'Training Required';
      } else if (gapDelta < 0) {
        status = 'Minor Gap';
      } else if (gapDelta > 0) {
        status = 'Exceeds';
      } else {
        status = 'Qualified';
      }
    }

    const extraLearningDaysDueToGap = Math.max(0, adjustedLearningDays - base.baseLearningDays);
    const requiredSlots = Math.max(1, Math.ceil(loading));
    const shortageCount = Math.max(0, requiredSlots - qualifiedCandidates.length);

    const day1BaselinePcs = calculateDailyOutputPcs({
      manpower: Math.max(loading, 0.5),
      workingMinutes: config.workingMinutesPerDay,
      efficiencyPct: base.baseInitialEffPct,
      styleSmv: row.smv
    });
    const day1ExpectedPcs = calculateDailyOutputPcs({
      manpower: Math.max(loading, 0.5),
      workingMinutes: config.workingMinutesPerDay,
      efficiencyPct: calibratedInitialEffPct,
      styleSmv: row.smv
    });
    const day1OutputGapPcs = Math.max(0, day1BaselinePcs - day1ExpectedPcs);

    return {
      rowId: row.id,
      sequence: idx + 1,
      operationCode: row.customId || `OP-${String(idx + 1).padStart(2, '0')}`,
      operationTitle: row.operationDescription || `Operation ${idx + 1}`,
      machineCode: row.machineCode,
      smv: row.smv,
      actualLoading: loading,
      complexity: base.complexity,
      requiredSkillLevel: base.requiredSkillLevel,
      qualityCriticality: row.qualityCriticality || (base.complexity === 'Complex' ? 'Critical' : 'Medium'),
      baseLearningDays: base.baseLearningDays,
      baseInitialEffPct: base.baseInitialEffPct,
      baseTargetEffPct: base.baseTargetEffPct,
      assignedOperator,
      assignedOperators,
      assignedOperatorLevel: assignedCandidate?.certifiedLevel ?? null,
      assignedAssessmentStatus: assignedCandidate?.assessmentStatus ?? 'Unassessed',
      gapDelta,
      adjustedLearningDays,
      extraLearningDaysDueToGap,
      calibratedInitialEffPct,
      calibratedTargetEffPct,
      day1ExpectedPcs,
      day1BaselinePcs,
      day1OutputGapPcs,
      status,
      flagForTraining,
      recommendReassignment,
      qualifiedOperatorsCount: qualifiedCandidates.length,
      availableQualifiedCount: availableQualified.length,
      shortageCount,
      candidates
    };
  });

  const assignedRows = rows.filter(r => r.assignedOperator !== null);
  const avgExtraLearningDays =
    rows.length > 0
      ? rows.reduce((s, r) => s + r.extraLearningDaysDueToGap, 0) / rows.length
      : 0;
  const maxAdjustedLearningDays = Math.max(1, ...rows.map(r => r.adjustedLearningDays));
  const estimatedDay1OutputLossPcs = rows.reduce((s, r) => s + r.day1OutputGapPcs, 0);

  return {
    totalOperations: rows.length,
    assignedOperations: assignedRows.length,
    unassignedOperations: rows.length - assignedRows.length,
    qualifiedMatches: rows.filter(r => r.status === 'Qualified' || r.status === 'Exceeds').length,
    minorGaps: rows.filter(r => r.status === 'Minor Gap').length,
    trainingRequiredCount: rows.filter(r => r.status === 'Training Required').length,
    reassignmentRecommendedCount: rows.filter(r => r.status === 'Reassignment Recommended').length,
    totalShortageSlots: rows.reduce((s, r) => s + r.shortageCount, 0),
    avgExtraLearningDays,
    maxAdjustedLearningDays,
    estimatedDay1OutputLossPcs,
    rows
  };
}

export interface LineForecastDayPoint {
  day: number;
  date: string;
  manpower: number;
  workingMinutes: number;
  plannedEfficiencyPct: number;
  forecastEfficiencyPct: number; // Calibrated future forecast using logged actuals (past days stay unchanged)
  expectedOutputPcs: number;
  calibratedOutputPcs: number;
  actualEfficiencyPct: number | null;
  actualOutputPcs: number | null;
  efficiencyVariancePct: number | null;
  outputVariancePcs: number | null;
  isHistorical: boolean;
}

export interface LineLearningCurveResult {
  lineNumber: string;
  styleNo: string;
  styleSmv: number;
  plannedManpower: number;
  workingMinutesPerDay: number;
  lineInitialEfficiencyPct: number;
  lineTargetEfficiencyPct: number;
  effectiveLearningDurationDays: number;
  latestActualDay: number;
  latestActualEfficiencyPct: number | null;
  learningProgressPct: number;
  expectedStabilizationDay: number;
  expectedStabilizationDate: string;
  calibrationDriftPct: number;
  days: LineForecastDayPoint[];
}

function addWorkingDaysISO(startDateStr: string, offsetDays: number): string {
  const base = startDateStr ? new Date(`${startDateStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  const d = new Date(base);
  let added = 0;
  while (added < offsetDays) {
    d.setDate(d.getDate() + 1);
    // Friday is weekly off in Bangladesh garment factories (day 5)
    if (d.getDay() !== 5) {
      added += 1;
    }
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Line-wise Learning Curve & Daily Production Forecast (Sections 7 & 8).
 * Explicitly computes line-level efficiency from actual line output, available manpower,
 * working minutes, and total garment SMV — NEVER by averaging individual operation efficiencies.
 */
export function computeLineLearningCurveForecast(params: {
  bulletin: OperationBulletin;
  obResult: OBCalculationResult;
  skillGapSummary: StyleSkillGapSummary;
  config: LearningCurveConfig;
  dailyLogs: DailyProductionEntry[];
  overrideManpower?: number;
}): LineLearningCurveResult {
  const { bulletin, obResult, skillGapSummary, config, dailyLogs, overrideManpower } = params;

  const styleSmv = Math.max(0.01, obResult.summary.sewingSmv);
  const plannedManpower = Math.max(
    1,
    overrideManpower ?? (obResult.summary.totalManpower || obResult.summary.manpower || 26)
  );
  const workingMinutesPerDay = Math.max(60, config.workingMinutesPerDay || 480);

  // Skill gaps extend line-level effective learning duration
  const skillGapExtraDays = Math.round(skillGapSummary.avgExtraLearningDays);
  const effectiveLearningDurationDays = Math.max(
    1,
    config.lineLearningDurationDays + skillGapExtraDays
  );

  // Line initial & target efficiency
  const lineInitialEfficiencyPct = config.lineInitialEfficiencyPct;
  const lineTargetEfficiencyPct = config.lineTargetEfficiencyPct;

  // Map existing actual production logs for this bulletin (sorted by dayNumber)
  const bulletinLogs = dailyLogs
    .filter(l => l.bulletinId === bulletin.id)
    .sort((a, b) => a.dayNumber - b.dayNumber);
  const logByDay = new Map<number, DailyProductionEntry>();
  bulletinLogs.forEach(l => logByDay.set(l.dayNumber, l));

  const latestActualDay =
    bulletinLogs.length > 0 ? bulletinLogs[bulletinLogs.length - 1].dayNumber : 0;

  // Compute observed variance drift from actual logged days to adapt FUTURE forecast only
  let calibrationDriftPct = 0;
  if (bulletinLogs.length > 0) {
    const recentLogs = bulletinLogs.slice(-3);
    const variances = recentLogs.map(log => {
      const planned = calculateLearningEfficiencyPct({
        day: log.dayNumber,
        initialEfficiencyPct: lineInitialEfficiencyPct,
        targetEfficiencyPct: lineTargetEfficiencyPct,
        learningDurationDays: effectiveLearningDurationDays,
        modelType: config.defaultModelType
      });
      const actual = calculateLineActualEfficiencyPct({
        actualOutputPcs: log.actualOutputPcs,
        styleSmv,
        manpower: log.manpower,
        workingMinutes: log.workingMinutes
      });
      return actual - planned;
    });
    calibrationDriftPct =
      variances.reduce((sum, v) => sum + v, 0) / Math.max(1, variances.length);
  }

  const horizonDays = Math.max(effectiveLearningDurationDays + 3, latestActualDay + 4, 10);
  const days: LineForecastDayPoint[] = [];

  for (let day = 1; day <= horizonDays; day++) {
    const log = logByDay.get(day);
    const dayDate = log?.date || addWorkingDaysISO(bulletin.feedingDate, day - 1);
    const dayManpower = log?.manpower ?? plannedManpower;
    const dayMinutes = log?.workingMinutes ?? workingMinutesPerDay;

    const plannedEfficiencyPct = calculateLearningEfficiencyPct({
      day,
      initialEfficiencyPct: lineInitialEfficiencyPct,
      targetEfficiencyPct: lineTargetEfficiencyPct,
      learningDurationDays: effectiveLearningDurationDays,
      modelType: config.defaultModelType
    });

    const expectedOutputPcs = calculateDailyOutputPcs({
      manpower: dayManpower,
      workingMinutes: dayMinutes,
      efficiencyPct: plannedEfficiencyPct,
      styleSmv
    });

    const actualEfficiencyPct = log
      ? calculateLineActualEfficiencyPct({
          actualOutputPcs: log.actualOutputPcs,
          styleSmv,
          manpower: dayManpower,
          workingMinutes: dayMinutes
        })
      : null;

    const actualOutputPcs = log ? log.actualOutputPcs : null;
    const isHistorical = log !== undefined;

    // For future days (> latestActualDay), smoothly decay observed drift toward target
    let forecastEfficiencyPct = plannedEfficiencyPct;
    if (!isHistorical && latestActualDay > 0 && day > latestActualDay) {
      const daysAhead = day - latestActualDay;
      const decay = Math.max(0.25, 1 - (daysAhead - 1) * 0.14);
      forecastEfficiencyPct = Math.max(
        10,
        Math.min(lineTargetEfficiencyPct * 1.15, plannedEfficiencyPct + calibrationDriftPct * decay)
      );
    } else if (isHistorical && actualEfficiencyPct !== null) {
      // Historical records remain unaltered
      forecastEfficiencyPct = actualEfficiencyPct;
    }

    const calibratedOutputPcs = calculateDailyOutputPcs({
      manpower: dayManpower,
      workingMinutes: dayMinutes,
      efficiencyPct: forecastEfficiencyPct,
      styleSmv
    });

    days.push({
      day,
      date: dayDate,
      manpower: dayManpower,
      workingMinutes: dayMinutes,
      plannedEfficiencyPct,
      forecastEfficiencyPct,
      expectedOutputPcs,
      calibratedOutputPcs,
      actualEfficiencyPct,
      actualOutputPcs,
      efficiencyVariancePct:
        actualEfficiencyPct !== null ? actualEfficiencyPct - plannedEfficiencyPct : null,
      outputVariancePcs: actualOutputPcs !== null ? actualOutputPcs - expectedOutputPcs : null,
      isHistorical
    });
  }

  // Determine stabilization day (first day forecast reaches >= 98% of target efficiency)
  const threshold = lineTargetEfficiencyPct * 0.98;
  const stabPoint =
    days.find(d => d.forecastEfficiencyPct >= threshold) || days[days.length - 1];

  const latestLogPoint = latestActualDay > 0 ? days.find(d => d.day === latestActualDay) : null;
  const latestActualEfficiencyPct = latestLogPoint?.actualEfficiencyPct ?? null;

  const progressBase = Math.max(1, lineTargetEfficiencyPct - lineInitialEfficiencyPct);
  const currentEff = latestActualEfficiencyPct ?? lineInitialEfficiencyPct;
  const learningProgressPct = Math.max(
    0,
    Math.min(100, ((currentEff - lineInitialEfficiencyPct) / progressBase) * 100)
  );

  return {
    lineNumber: bulletin.lineNumber || 'Unassigned Line',
    styleNo: bulletin.styleNo,
    styleSmv,
    plannedManpower,
    workingMinutesPerDay,
    lineInitialEfficiencyPct,
    lineTargetEfficiencyPct,
    effectiveLearningDurationDays,
    latestActualDay,
    latestActualEfficiencyPct,
    learningProgressPct,
    expectedStabilizationDay: stabPoint.day,
    expectedStabilizationDate: stabPoint.date,
    calibrationDriftPct,
    days
  };
}

export interface OperationLearningSeries {
  rowId: string;
  sequence: number;
  operationCode: string;
  operationTitle: string;
  machineCode: string;
  complexity: OperationComplexity;
  requiredSkillLevel: SkillLevel;
  assignedOperatorName: string;
  assignedSkillLevel: SkillLevel | null;
  adjustedLearningDays: number;
  points: {
    day: number;
    plannedEfficiencyPct: number;
    actualEfficiencyPct: number | null;
  }[];
}

/**
 * Operation-wise Learning Curves (kept strictly separate from Line-wise Learning Curve).
 */
export function computeOperationWiseLearningCurves(params: {
  bulletin: OperationBulletin;
  skillGapSummary: StyleSkillGapSummary;
  config: LearningCurveConfig;
  dailyLogs: DailyProductionEntry[];
  horizonDays: number;
}): OperationLearningSeries[] {
  const { bulletin, skillGapSummary, config, dailyLogs, horizonDays } = params;
  const logByDay = new Map<number, DailyProductionEntry>();
  dailyLogs
    .filter(l => l.bulletinId === bulletin.id)
    .forEach(l => logByDay.set(l.dayNumber, l));

  return skillGapSummary.rows.map(r => {
    const rawRow = bulletin.operations.find(o => o.id === r.rowId);
    const resolved = rawRow
      ? resolveOperationLearningParams(rawRow, config)
      : {
          modelType: config.defaultModelType,
          nonLinearExponent: 0.65
        };

    const points = [];
    for (let day = 1; day <= horizonDays; day++) {
      const plannedEfficiencyPct = calculateLearningEfficiencyPct({
        day,
        initialEfficiencyPct: r.calibratedInitialEffPct,
        targetEfficiencyPct: r.calibratedTargetEffPct,
        learningDurationDays: r.adjustedLearningDays,
        modelType: resolved.modelType,
        nonLinearExponent: resolved.nonLinearExponent
      });
      const opActual = logByDay.get(day)?.operationActuals?.[r.rowId];
      points.push({
        day,
        plannedEfficiencyPct,
        actualEfficiencyPct: opActual ? opActual.actualEfficiencyPct : null
      });
    }

    return {
      rowId: r.rowId,
      sequence: r.sequence,
      operationCode: r.operationCode,
      operationTitle: r.operationTitle,
      machineCode: r.machineCode,
      complexity: r.complexity,
      requiredSkillLevel: r.requiredSkillLevel,
      assignedOperatorName:
        rawRow?.operatorName ||
        (r.assignedOperators.length > 0
          ? r.assignedOperators.map(o => o.name).join(', ')
          : r.assignedOperator?.name) ||
        'Unassigned',
      assignedSkillLevel: r.assignedOperatorLevel,
      adjustedLearningDays: r.adjustedLearningDays,
      points
    };
  });
}
