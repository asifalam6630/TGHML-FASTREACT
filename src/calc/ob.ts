/**
 * Pure Operation Bulletin (OBD) Calculation Engine — zero UI dependencies.
 * Reproduces LAYOUT_FORMET_V4.xlsm OBD formulas with exact floating-point parity.
 */

import {
  IEChassis,
  IEMachine,
  IEMachineAlias,
  IEQtyEfficiencyBand,
  IESettings,
  OBOperationRow
} from '../types/ieCad';

export interface OBOperationCalcRow {
  rowId: string;
  sl: number;
  operationDescription: string;
  rfaFlag: boolean;
  machineCode: string;
  isManualMachine: boolean;
  smv: number;
  smvSeconds: number; // Col M = SMV_i * 60
  targetAt100: number; // 60 / SMV_i
  targetAtEff: number; // (60 / SMV_i) * TargetEfficiency
  theoreticalLoading: number | null; // blank if RFA flag is set; else PcsPerHour / TargetEff_i
  actualLoading: number; // defaults to TheoreticalLoading_i (0 if RFA & blank), user-editable
  actualLoadingIsManual: boolean;
  tgtForActualLoading: number; // (60 / SMV_i) * ActualLoading_i
  isBottleneck: boolean;
  isOverPitch: boolean; // actualLoading > 1.2 * (SMV_i / PitchTime) when pitch > 0, or cycle > 1.2 * pitch
  remark: string;
}

export interface MachineRequirementItem {
  machineCode: string;
  exactLoadingSum: number;
  requiredCount: number; // ROUNDUP(sum ActualLoading, 0)
  isManual: boolean;
}

export interface CostingCalcBlock {
  buyer: string;
  styleNo: string;
  estimatedQty: number;
  rftAllowancePct: number;
  costingSmv: number; // SewingSMV * (1 + RFT%)
  efficiencyPct: number; // Qty -> Efficiency band lookup
  efficiencyBandLabel: string;
  totalMachines: number; // Machine operators / machine count
  manualOperators: number;
  totalManpower: number;
  perHourPcs: number; // (60 / CostingSMV) * TotalManpower * (Efficiency% / 100)
  costingBasis: string;
}

export interface OBHeaderSummary {
  sewingSmv: number; // C6 = Σ SMV_i
  manpower: number; // C7 = Chassis Master MP
  targetEfficiencyPct: number; // C8 (e.g. 100)
  lineBalanceSmv: number; // J5 = SewingSMV
  pcsPerHour: number; // C9 = (60 / LineBalanceSMV) * Manpower * TargetEfficiency
  pitchTime: number; // J4 = SewingSMV / Manpower
  actualBalancingPcs: number; // J6 = MIN(TGTforActualLoading_i)
  actualBalancingPct: number; // J3 = (ActualBalancingPcs * LineBalanceSMV) / (Manpower * 60) * 100
  stdHoursPerGarment: number; // I7 = SewingSMV / 60
  plannedStdHoursPerDay: number; // I8 = PcsPerHour * (SewingSMV / 60) * WorkingHours
  availableStdHours: number; // I9 = Manpower * WorkingHours
  theoreticalTotal: number; // I37 = Σ TheoreticalLoading_i
  totalManpower: number; // K9 / J37 = Σ ActualLoading_i
  manualOperators: number; // Σ ActualLoading where Machine.isManual === true
  machineOperators: number; // TotalManpower - ManualOperators
  workingHoursPerDay: number;
}

export interface OBCalculationResult {
  rows: OBOperationCalcRow[];
  summary: OBHeaderSummary;
  machineRequirements: MachineRequirementItem[];
  costing: CostingCalcBlock;
}

export interface CalculateOBInput {
  operations: OBOperationRow[];
  chassisId: string;
  chassisList: IEChassis[];
  machines: IEMachine[];
  machineAliases?: IEMachineAlias[];
  targetEfficiencyPct: number; // e.g. 100 for 100%
  estimatedQty: number;
  buyer: string;
  styleNo: string;
  costingBasis: string;
  qtyEfficiencyBands: IEQtyEfficiencyBand[];
  settings: Pick<IESettings, 'workingHoursPerDay' | 'rftAllowancePct'>;
}

const DEFAULT_MANUAL_CODES = new Set(['MANUAL', 'MANUSIT', 'MANUSND']);

export function isMachineManual(
  machineCode: string,
  machines: IEMachine[],
  aliases: IEMachineAlias[] = []
): boolean {
  const norm = (machineCode || '').trim().toUpperCase();
  if (!norm) return false;

  const direct = machines.find(m => m.code.trim().toUpperCase() === norm);
  if (direct) return Boolean(direct.isManual);

  const alias = aliases.find(a => a.operationMachineCode.trim().toUpperCase() === norm);
  if (alias) {
    const mapped = machines.find(
      m => m.code.trim().toUpperCase() === alias.threadMachineCode.trim().toUpperCase()
    );
    if (mapped) return Boolean(mapped.isManual);
  }

  return DEFAULT_MANUAL_CODES.has(norm);
}

/**
 * Numeric range lookup for Estimated Qty -> Efficiency % band.
 * Example bands:
 *  0..5,000 -> 50%, 5,001..10,000 -> 55%, 10,001..20,000 -> 65%,
 *  20,001..50,000 -> 70%, 50,001..1,999,999 -> 75%, 2,000,000+ -> 80%
 */
export function lookupQtyEfficiencyBand(
  qty: number,
  bands: IEQtyEfficiencyBand[]
): { efficiencyPct: number; label: string } {
  const safeQty = Math.max(0, Number.isFinite(qty) ? qty : 0);
  if (!bands || bands.length === 0) {
    return { efficiencyPct: 55, label: 'Default' };
  }

  const sorted = [...bands].sort((a, b) => a.minQty - b.minQty);

  for (const band of sorted) {
    const aboveMin = safeQty >= band.minQty;
    const belowMax = band.maxQty === null || safeQty <= band.maxQty;
    if (aboveMin && belowMax) {
      return { efficiencyPct: band.efficiencyPct, label: band.label };
    }
  }

  // If qty falls below the smallest minQty, use the first band; if above all, use the last
  if (safeQty < sorted[0].minQty) {
    return { efficiencyPct: sorted[0].efficiencyPct, label: sorted[0].label };
  }
  const last = sorted[sorted.length - 1];
  return { efficiencyPct: last.efficiencyPct, label: last.label };
}

/**
 * Pure OBD calculation engine reproducing LAYOUT_FORMET_V4.xlsm exact formulas.
 */
export function calculateOperationBulletin(input: CalculateOBInput): OBCalculationResult {
  const {
    operations,
    chassisId,
    chassisList,
    machines,
    machineAliases = [],
    targetEfficiencyPct,
    estimatedQty,
    buyer,
    styleNo,
    costingBasis,
    qtyEfficiencyBands,
    settings
  } = input;

  const workingHours = settings.workingHoursPerDay > 0 ? settings.workingHoursPerDay : 8;
  const rftPct = Math.max(0, settings.rftAllowancePct ?? 5);
  const effRatio = Math.max(0.01, (targetEfficiencyPct || 100) / 100);

  const chassis = chassisList.find(c => c.id === chassisId || c.name === chassisId);
  const manpower = chassis && chassis.manpower > 0 ? chassis.manpower : 26;

  // Header SMV & Line Balance SMV (rounded to 6dp to eliminate IEEE-754 binary sum drift like 5.544999999999999)
  const rawSewingSmv = operations.reduce((acc, op) => acc + Math.max(0, Number(op.smv) || 0), 0);
  const sewingSmv = Math.round(rawSewingSmv * 1e6) / 1e6;
  const lineBalanceSmv = sewingSmv;

  // PcsPerHour (C9) = (60 / LineBalanceSMV) * Manpower * TargetEfficiency
  const pcsPerHour = lineBalanceSmv > 0 ? (60 / lineBalanceSmv) * manpower * effRatio : 0;

  // PitchTime (J4) = SewingSMV / Manpower
  const pitchTime = manpower > 0 ? sewingSmv / manpower : 0;

  // First pass: calculate row-level targets, loadings, and TGT for actual loading
  const draftRows: OBOperationCalcRow[] = operations.map((op, index) => {
    const smv = Math.max(0, Number(op.smv) || 0);
    const smvSeconds = smv * 60;
    const targetAt100 = smv > 0 ? 60 / smv : 0;
    const targetAtEff = targetAt100 * effRatio;

    // TheoreticalLoading_i = blank (null) if RFA flag is set, else PcsPerHour / TargetEff_i
    const theoreticalLoading =
      op.rfaFlag || targetAtEff <= 0 ? null : pcsPerHour / targetAtEff;

    const actualLoadingIsManual = op.actualLoading !== null && op.actualLoading !== undefined;
    const actualLoading = actualLoadingIsManual
      ? Math.max(0, Number(op.actualLoading) || 0)
      : theoreticalLoading ?? 0;

    // TGTforActualLoading_i = (60 / SMV_i) * ActualLoading_i
    const tgtForActualLoading = smv > 0 ? (60 / smv) * actualLoading : 0;

    // Cycle time per unit at this station = SMV / ActualLoading; flag amber if loading deviates >1.2x pitch
    const stationCycleTime = actualLoading > 0 ? smv / actualLoading : 0;
    const isOverPitch =
      pitchTime > 0 &&
      actualLoading > 0 &&
      (stationCycleTime > pitchTime * 1.2 ||
        (theoreticalLoading !== null && theoreticalLoading > 0 && actualLoading > theoreticalLoading * 1.2));

    return {
      rowId: op.id,
      sl: index + 1,
      operationDescription: op.operationDescription,
      rfaFlag: Boolean(op.rfaFlag),
      machineCode: (op.machineCode || '').trim(),
      isManualMachine: isMachineManual(op.machineCode, machines, machineAliases),
      smv,
      smvSeconds,
      targetAt100,
      targetAtEff,
      theoreticalLoading,
      actualLoading,
      actualLoadingIsManual,
      tgtForActualLoading,
      isBottleneck: false,
      isOverPitch,
      remark: op.remark || ''
    };
  });

  // Bottleneck detection: MIN(TGTforActualLoading_i) among active operations with positive TGT
  const positiveTgts = draftRows.filter(r => r.tgtForActualLoading > 0).map(r => r.tgtForActualLoading);
  const actualBalancingPcs = positiveTgts.length > 0 ? Math.min(...positiveTgts) : 0;

  // Highlight bottleneck row(s) — only when actualBalancingPcs > 0 and there is a true min (or all tied)
  const rows: OBOperationCalcRow[] = draftRows.map(r => ({
    ...r,
    isBottleneck:
      actualBalancingPcs > 0 &&
      r.tgtForActualLoading > 0 &&
      Math.abs(r.tgtForActualLoading - actualBalancingPcs) < 1e-6
  }));

  // ActualBalancing% (J3) = (ActualBalancingPcs * LineBalanceSMV) / (Manpower * 60) * 100
  const actualBalancingPct =
    manpower > 0 && lineBalanceSmv > 0
      ? ((actualBalancingPcs * lineBalanceSmv) / (manpower * 60)) * 100
      : 0;

  // Standard Hours
  const stdHoursPerGarment = sewingSmv / 60; // I7
  const plannedStdHoursPerDay = pcsPerHour * (sewingSmv / 60) * workingHours; // I8
  const availableStdHours = manpower * workingHours; // I9

  // Operator Totals (using Machine Master isManual flag consistently everywhere — fixes Issue #5)
  const theoreticalTotal = rows.reduce((sum, r) => sum + (r.theoreticalLoading ?? 0), 0); // I37
  const totalManpower = rows.reduce((sum, r) => sum + r.actualLoading, 0); // K9 / J37
  const manualOperators = rows.reduce(
    (sum, r) => (r.isManualMachine ? sum + r.actualLoading : sum),
    0
  );
  const machineOperators = Math.max(0, totalManpower - manualOperators);

  // Machine Requirement Summary (N:O) — unique sorted list of machines used -> ROUNDUP(Σ ActualLoading, 0)
  const machineLoadingMap = new Map<string, { exact: number; isManual: boolean }>();
  rows.forEach(r => {
    const code = r.machineCode.trim().toUpperCase();
    if (!code) return;
    const prev = machineLoadingMap.get(code) || { exact: 0, isManual: r.isManualMachine };
    prev.exact += r.actualLoading;
    machineLoadingMap.set(code, prev);
  });

  const machineRequirements: MachineRequirementItem[] = Array.from(machineLoadingMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([machineCode, data]) => ({
      machineCode,
      exactLoadingSum: data.exact,
      // Avoid IEEE-754 noise like 4.000000000000001 rounding up to 5
      requiredCount: data.exact > 0 ? Math.ceil(Number(data.exact.toFixed(6))) : 0,
      isManual: data.isManual
    }));

  // Costing Information Block (Row 46)
  const costingSmv = sewingSmv * (1 + rftPct / 100);
  const band = lookupQtyEfficiencyBand(estimatedQty, qtyEfficiencyBands);
  const costingEffRatio = band.efficiencyPct / 100;
  const perHourPcs =
    costingSmv > 0 ? (60 / costingSmv) * totalManpower * costingEffRatio : 0;

  const costing: CostingCalcBlock = {
    buyer,
    styleNo,
    estimatedQty,
    rftAllowancePct: rftPct,
    costingSmv,
    efficiencyPct: band.efficiencyPct,
    efficiencyBandLabel: band.label,
    totalMachines: machineOperators,
    manualOperators,
    totalManpower,
    perHourPcs,
    costingBasis
  };

  return {
    rows,
    summary: {
      sewingSmv,
      manpower,
      targetEfficiencyPct: targetEfficiencyPct || 100,
      lineBalanceSmv,
      pcsPerHour,
      pitchTime,
      actualBalancingPcs,
      actualBalancingPct,
      stdHoursPerGarment,
      plannedStdHoursPerDay,
      availableStdHours,
      theoreticalTotal,
      totalManpower,
      manualOperators,
      machineOperators,
      workingHoursPerDay: workingHours
    },
    machineRequirements,
    costing
  };
}
