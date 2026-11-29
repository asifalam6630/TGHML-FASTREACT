/**
 * Pure Thread Consumption Calculation Engine — zero UI dependencies.
 * Reproduces LAYOUT_FORMET_V4.xlsm Thread sheet with exact machine matching,
 * alias resolution, auto seam-length parsing, wastage, and cone conversion.
 */

import {
  IEMachine,
  IEMachineAlias,
  OBOperationRow,
  ThreadRowOverride
} from '../types/ieCad';

export interface ParsedSeamLength {
  baseCm: number;
  multiplier: number;
  totalCm: number;
  matchedText: string;
}

export interface MachineThreadRateResolution {
  sourceCode: string;
  resolvedMachineCode: string | null;
  ppPerCm: number;
  nyPerCm: number;
  isUnmapped: boolean;
  usedAlias: boolean;
}

export interface ThreadCalcRow {
  obRowId: string;
  sl: number;
  processName: string;
  machineType: string;
  resolvedMachineCode: string | null;
  usedAlias: boolean;
  isUnmappedMachine: boolean;
  sewingLengthCm: number;
  autoParsedLength: ParsedSeamLength | null;
  lengthSource: 'auto' | 'manual' | 'empty';
  ppPerCm: number;
  nyPerCm: number;
  masterPpPerCm: number;
  masterNyPerCm: number;
  rateOverridden: boolean;
  totalPpCm: number;
  totalNyCm: number;
  remarks: string;
}

export interface ThreadCalculationResult {
  rows: ThreadCalcRow[];
  grandTotalPpCm: number;
  grandTotalNyCm: number;
  ttlPpMeters: number; // per garment
  ttlNyMeters: number; // per garment
  wastagePct: number;
  orderQty: number;
  orderTotalPpMeters: number; // per-garment * orderQty * (1 + wastage)
  orderTotalNyMeters: number;
  metersPerCone: number;
  conesPp: number;
  conesNy: number;
  unmappedMachineCodes: string[];
}

export interface CalculateThreadInput {
  operations: OBOperationRow[];
  threadOverrides: Record<string, ThreadRowOverride>;
  machines: IEMachine[];
  machineAliases: IEMachineAlias[];
  orderQty: number;
  wastagePct?: number; // Default 0 to match Excel exactly
  metersPerCone?: number; // Default 5000
  autoParseLength?: boolean; // Default true; can be switched off
}

/**
 * Parses seam length from operation descriptions like:
 *  - "ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM " -> 10 cm
 *  - "ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2" -> 120 cm
 *  - "HEM BOTTOM -90 CM" -> 90 cm
 *  - "ATTACH TAPE -20.5 CM * 2" -> 41 cm
 */
export function parseSewingLengthFromTitle(title: string): ParsedSeamLength | null {
  if (!title) return null;
  const regex = /-\s*(\d+(?:\.\d+)?)\s*CM(?:\s*\*\s*(\d+))?/i;
  const match = title.match(regex);
  if (!match) return null;

  const baseCm = parseFloat(match[1]);
  const multiplier = match[2] ? parseInt(match[2], 10) : 1;
  if (!Number.isFinite(baseCm) || baseCm <= 0 || !Number.isFinite(multiplier) || multiplier <= 0) {
    return null;
  }

  return {
    baseCm,
    multiplier,
    totalCm: Number((baseCm * multiplier).toFixed(4)),
    matchedText: match[0].trim()
  };
}

/**
 * Exact lookup for Machine PP & NY thread rates (cm per cm of seam).
 * Fixes Excel Issue #1 (replaces approximate VLOOKUP TRUE with exact match)
 * and Issue #2 (checks Machine Alias mapping before flagging unmapped).
 */
export function resolveMachineThreadRate(
  machineCode: string,
  machines: IEMachine[],
  aliases: IEMachineAlias[] = []
): MachineThreadRateResolution {
  const norm = (machineCode || '').trim().toUpperCase();
  if (!norm) {
    return {
      sourceCode: '',
      resolvedMachineCode: null,
      ppPerCm: 0,
      nyPerCm: 0,
      isUnmapped: true,
      usedAlias: false
    };
  }

  // 1. Direct exact match on Machine Master
  const direct = machines.find(m => m.code.trim().toUpperCase() === norm && m.active !== false);
  if (direct) {
    return {
      sourceCode: norm,
      resolvedMachineCode: direct.code,
      ppPerCm: Number.isFinite(direct.ppPerCm) ? direct.ppPerCm : 0,
      nyPerCm: Number.isFinite(direct.nyPerCm) ? direct.nyPerCm : 0,
      isUnmapped: false,
      usedAlias: false
    };
  }

  // 2. Alias lookup (operation-library code -> thread-rate machine code)
  const alias = aliases.find(a => a.operationMachineCode.trim().toUpperCase() === norm);
  if (alias) {
    const targetCode = alias.threadMachineCode.trim().toUpperCase();
    const mapped = machines.find(m => m.code.trim().toUpperCase() === targetCode && m.active !== false);
    if (mapped) {
      return {
        sourceCode: norm,
        resolvedMachineCode: mapped.code,
        ppPerCm: Number.isFinite(mapped.ppPerCm) ? mapped.ppPerCm : 0,
        nyPerCm: Number.isFinite(mapped.nyPerCm) ? mapped.nyPerCm : 0,
        isUnmapped: false,
        usedAlias: true
      };
    }
  }

  // 3. Unmapped machine warning
  return {
    sourceCode: norm,
    resolvedMachineCode: null,
    ppPerCm: 0,
    nyPerCm: 0,
    isUnmapped: true,
    usedAlias: false
  };
}

/**
 * Pure Thread Consumption calculation engine.
 * Covers ALL OB rows (unlimited — fixes Excel Issue #4 where only row 18 was linked & capped at 20).
 */
export function calculateThreadConsumption(input: CalculateThreadInput): ThreadCalculationResult {
  const {
    operations,
    threadOverrides,
    machines,
    machineAliases,
    orderQty,
    wastagePct = 0,
    metersPerCone = 5000,
    autoParseLength = true
  } = input;

  const safeQty = Math.max(0, Number.isFinite(orderQty) ? orderQty : 0);
  const safeWastage = Math.max(0, Number.isFinite(wastagePct) ? wastagePct : 0);
  const safeConeMeters = metersPerCone > 0 ? metersPerCone : 5000;

  const unmappedSet = new Set<string>();

  const rows: ThreadCalcRow[] = operations.map((op, index) => {
    const override = threadOverrides[op.id];
    const rateInfo = resolveMachineThreadRate(op.machineCode, machines, machineAliases);

    if (rateInfo.isUnmapped && op.machineCode.trim()) {
      unmappedSet.add(op.machineCode.trim().toUpperCase());
    }

    const autoParsed = parseSewingLengthFromTitle(op.operationDescription);

    let sewingLengthCm = 0;
    let lengthSource: 'auto' | 'manual' | 'empty' = 'empty';

    if (override && override.lengthIsManual && override.sewingLengthCm !== null && override.sewingLengthCm !== undefined) {
      sewingLengthCm = Math.max(0, Number(override.sewingLengthCm) || 0);
      lengthSource = 'manual';
    } else if (autoParseLength && autoParsed) {
      sewingLengthCm = autoParsed.totalCm;
      lengthSource = 'auto';
    } else if (override && override.sewingLengthCm !== null && override.sewingLengthCm !== undefined && override.sewingLengthCm > 0) {
      sewingLengthCm = Math.max(0, Number(override.sewingLengthCm) || 0);
      lengthSource = 'manual';
    }

    const ppOverrideActive =
      override?.ppPerCmOverride !== null && override?.ppPerCmOverride !== undefined;
    const nyOverrideActive =
      override?.nyPerCmOverride !== null && override?.nyPerCmOverride !== undefined;

    const ppPerCm = ppOverrideActive ? Math.max(0, Number(override!.ppPerCmOverride) || 0) : rateInfo.ppPerCm;
    const nyPerCm = nyOverrideActive ? Math.max(0, Number(override!.nyPerCmOverride) || 0) : rateInfo.nyPerCm;

    const totalPpCm = sewingLengthCm * ppPerCm;
    const totalNyCm = sewingLengthCm * nyPerCm;

    return {
      obRowId: op.id,
      sl: index + 1,
      processName: op.operationDescription,
      machineType: op.machineCode,
      resolvedMachineCode: rateInfo.resolvedMachineCode,
      usedAlias: rateInfo.usedAlias,
      isUnmappedMachine: rateInfo.isUnmapped,
      sewingLengthCm,
      autoParsedLength: autoParsed,
      lengthSource,
      ppPerCm,
      nyPerCm,
      masterPpPerCm: rateInfo.ppPerCm,
      masterNyPerCm: rateInfo.nyPerCm,
      rateOverridden: ppOverrideActive || nyOverrideActive,
      totalPpCm,
      totalNyCm,
      remarks: override?.remarks?.trim() ? override.remarks : 'AS PER SAMPLE'
    };
  });

  const grandTotalPpCm = rows.reduce((s, r) => s + r.totalPpCm, 0);
  const grandTotalNyCm = rows.reduce((s, r) => s + r.totalNyCm, 0);

  const ttlPpMeters = grandTotalPpCm / 100;
  const ttlNyMeters = grandTotalNyCm / 100;

  const wastageFactor = 1 + safeWastage / 100;
  const orderTotalPpMeters = ttlPpMeters * safeQty * wastageFactor;
  const orderTotalNyMeters = ttlNyMeters * safeQty * wastageFactor;

  const conesPp = orderTotalPpMeters > 0 ? Math.ceil(orderTotalPpMeters / safeConeMeters) : 0;
  const conesNy = orderTotalNyMeters > 0 ? Math.ceil(orderTotalNyMeters / safeConeMeters) : 0;

  return {
    rows,
    grandTotalPpCm,
    grandTotalNyCm,
    ttlPpMeters,
    ttlNyMeters,
    wastagePct: safeWastage,
    orderQty: safeQty,
    orderTotalPpMeters,
    orderTotalNyMeters,
    metersPerCone: safeConeMeters,
    conesPp,
    conesNy,
    unmappedMachineCodes: Array.from(unmappedSet).sort()
  };
}
