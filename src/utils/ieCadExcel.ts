/**
 * SheetJS Excel Importer & Exporter for LAYOUT_FORMET_V4.xlsm (.xlsm / .xlsx / .csv)
 * - Imports `Data` and `Operation Data` sheets into IE & CAD Master Data
 * - Detects duplicate machine keys (e.g., SNCH with 3/6 vs 6) for user conflict resolution
 * - Ignores broken defined names (sasas, SH, ss)
 * - Exports Operation Bulletin (OBD), Thread Consumption (Thread), and OP Allocation to .xlsx
 */

import * as XLSX from 'xlsx';
import {
  IEChassis,
  IEMachine,
  IEOperation,
  IEQtyEfficiencyBand,
  OperationBulletin
} from '../types/ieCad';
import { OBCalculationResult } from '../calc/ob';
import { ThreadCalculationResult } from '../calc/thread';

export interface DuplicateMachineConflict {
  code: string;
  options: Array<{
    sourceRow: number;
    rpm: number;
    ppPerCm: number;
    nyPerCm: number;
    label: string;
  }>;
  selectedIndex: number;
}

export interface ParsedWorkbookPreview {
  fileName: string;
  sheetNames: string[];
  ignoredBrokenNames: string[];
  chassis: IEChassis[];
  machines: IEMachine[];
  duplicateMachineConflicts: DuplicateMachineConflict[];
  operations: IEOperation[];
  duplicateOperationTitles: string[];
  buyers: string[];
  productTypes: string[];
  layoutByUsers: string[];
  costingBases: string[];
  qtyEfficiencyBands: IEQtyEfficiencyBand[];
  unmappedOperationMachines: string[];
  warnings: string[];
}

const BROKEN_DEFINED_NAMES = new Set(['sasas', 'SH', 'ss']);
const MANUAL_CODES = new Set(['MANUAL', 'MANUSIT', 'MANUSND']);

function toStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function toNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const cleaned = String(val ?? '')
    .replace(/,/g, '')
    .replace(/%/g, '')
    .trim();
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseQtyBandLabel(rawLabel: string, effRaw: unknown, idx: number): IEQtyEfficiencyBand | null {
  const label = toStr(rawLabel);
  if (!label) return null;
  let effPct = toNum(effRaw, 0);
  if (effPct > 0 && effPct <= 1) effPct = Math.round(effPct * 100);
  if (effPct <= 0) return null;

  const nums = label.match(/\d[\d,]*/g)?.map(n => parseInt(n.replace(/,/g, ''), 10)) || [];
  const hasPlus = label.includes('+');

  if (nums.length >= 2) {
    return {
      id: `imp-band-${idx}`,
      label,
      minQty: nums[0],
      maxQty: nums[1],
      efficiencyPct: effPct
    };
  }
  if (nums.length === 1) {
    if (hasPlus) {
      return {
        id: `imp-band-${idx}`,
        label,
        minQty: nums[0],
        maxQty: null,
        efficiencyPct: effPct
      };
    }
    return {
      id: `imp-band-${idx}`,
      label,
      minQty: 0,
      maxQty: nums[0],
      efficiencyPct: effPct
    };
  }
  return null;
}

/**
 * Parses an uploaded `LAYOUT_FORMET_V4.xlsm` / `.xlsx` file into structured preview records.
 */
export async function parseIECadWorkbook(
  file: File,
  actorName: string
): Promise<ParsedWorkbookPreview> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellFormula: false, cellStyles: false });

  const now = new Date().toISOString();
  const stamp = {
    createdBy: actorName,
    updatedBy: actorName,
    createdAt: now,
    updatedAt: now
  };

  // Detect & ignore known broken defined names (Issue #8)
  const definedNames = wb.Workbook?.Names || [];
  const ignoredBrokenNames = definedNames
    .filter(n => BROKEN_DEFINED_NAMES.has(n.Name) || (n.Ref && n.Ref.includes('#REF!')))
    .map(n => n.Name);

  const warnings: string[] = [];
  if (ignoredBrokenNames.length > 0) {
    warnings.push(`Ignored broken Excel defined names: ${ignoredBrokenNames.join(', ')}`);
  }

  const chassis: IEChassis[] = [];
  const machineRpmMap = new Map<string, number[]>();
  const machineRateEntries = new Map<
    string,
    Array<{ sourceRow: number; ppPerCm: number; nyPerCm: number }>
  >();

  const layoutBySet = new Set<string>();
  const buyerSet = new Set<string>();
  const productTypeSet = new Set<string>();
  const costingBasisSet = new Set<string>();
  const rawBands: IEQtyEfficiencyBand[] = [];

  // 1. Parse `Data` sheet if present
  const dataSheetName = wb.SheetNames.find(n => n.trim().toLowerCase() === 'data');
  if (dataSheetName) {
    const ws = wb.Sheets[dataSheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r] || [];

      // Table1 A:B -> Chassis -> MP (rows 2..15+)
      const chassisName = toStr(row[0]);
      const chassisMp = toNum(row[1], 0);
      if (chassisName && chassisMp > 0) {
        chassis.push({
          id: `imp-chassis-${chassisName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: chassisName,
          manpower: Math.round(chassisMp),
          active: true,
          ...stamp
        });
      }

      // Table2 D:E -> Machine -> RPM
      const mcCodeD = toStr(row[3]).toUpperCase();
      const mcRpmE = toNum(row[4], 0);
      if (mcCodeD) {
        const list = machineRpmMap.get(mcCodeD) || [];
        list.push(mcRpmE);
        machineRpmMap.set(mcCodeD, list);
      }

      // Table4 G -> Layout By
      const layoutVal = toStr(row[6]);
      if (layoutVal && layoutVal.toLowerCase() !== 'layout by') layoutBySet.add(layoutVal);

      // Table5 I -> Buyers
      const buyerVal = toStr(row[8]);
      if (buyerVal && buyerVal.toLowerCase() !== 'buyer') buyerSet.add(buyerVal);

      // Table6 K -> Product Types
      const prodVal = toStr(row[10]);
      if (prodVal && prodVal.toLowerCase() !== 'product type') productTypeSet.add(prodVal);

      // M2:M5 -> Costing Basis
      if (r <= 10) {
        const cbVal = toStr(row[12]);
        if (cbVal && cbVal.toLowerCase() !== 'costing basis') costingBasisSet.add(cbVal);
      }

      // O2:P7 -> Estimated Qty -> Efficiency band
      if (r <= 15) {
        const band = parseQtyBandLabel(toStr(row[14]), row[15], r);
        if (band) rawBands.push(band);
      }

      // R2:T42 -> Machine -> PP & NY cm/cm
      const rateCode = toStr(row[17]).toUpperCase();
      if (rateCode && rateCode !== 'MACHINE' && rateCode !== 'MACHINE NAME') {
        const pp = toNum(row[18], 0);
        const ny = toNum(row[19], 0);
        const entries = machineRateEntries.get(rateCode) || [];
        entries.push({ sourceRow: r + 1, ppPerCm: pp, nyPerCm: ny });
        machineRateEntries.set(rateCode, entries);
      }
    }
  } else {
    warnings.push('Sheet "Data" not found in workbook; existing masters will be preserved.');
  }

  // Normalize sequential range bands so minQty..maxQty have zero gaps
  const qtyEfficiencyBands: IEQtyEfficiencyBand[] = [];
  if (rawBands.length > 0) {
    const sorted = [...rawBands].sort((a, b) => (a.maxQty ?? a.minQty) - (b.maxQty ?? b.minQty));
    let prevMax = -1;
    sorted.forEach((b, idx) => {
      const isLast = idx === sorted.length - 1 && b.maxQty === null;
      const minQty = prevMax < 0 ? 0 : prevMax + 1;
      const maxQty = isLast ? null : b.maxQty ?? b.minQty;
      qtyEfficiencyBands.push({
        ...b,
        minQty,
        maxQty
      });
      if (maxQty !== null) prevMax = maxQty;
    });
  }

  // Build unique Machine Master + detect duplicate keys (e.g., SNCH appearing twice — Issue #3)
  const allMachineCodes = new Set<string>([
    ...Array.from(machineRpmMap.keys()),
    ...Array.from(machineRateEntries.keys())
  ]);
  const machines: IEMachine[] = [];
  const duplicateMachineConflicts: DuplicateMachineConflict[] = [];

  Array.from(allMachineCodes)
    .sort()
    .forEach(code => {
      const rpms = machineRpmMap.get(code) || [0];
      const rateRows = machineRateEntries.get(code) || [];

      const uniqueRateSignatures = new Map<
        string,
        { sourceRow: number; rpm: number; ppPerCm: number; nyPerCm: number; label: string }
      >();

      if (rateRows.length > 0) {
        rateRows.forEach((entry, idx) => {
          const rpm = rpms[idx] ?? rpms[0] ?? 0;
          const sig = `${entry.ppPerCm}|${entry.nyPerCm}|${rpm}`;
          if (!uniqueRateSignatures.has(sig)) {
            uniqueRateSignatures.set(sig, {
              sourceRow: entry.sourceRow,
              rpm,
              ppPerCm: entry.ppPerCm,
              nyPerCm: entry.nyPerCm,
              label: `Row ${entry.sourceRow}: PP ${entry.ppPerCm} cm/cm · NY ${entry.nyPerCm} cm/cm${rpm ? ` · ${rpm} RPM` : ''}`
            });
          }
        });
      }

      const distinctOptions = Array.from(uniqueRateSignatures.values());
      if (distinctOptions.length > 1) {
        duplicateMachineConflicts.push({
          code,
          options: distinctOptions,
          selectedIndex: 0
        });
        warnings.push(
          `Duplicate machine key "${code}" found with differing rates (${distinctOptions.length} variants) — pick one before importing.`
        );
      }

      const chosen = distinctOptions[0] || { rpm: rpms[0] || 0, ppPerCm: 0, nyPerCm: 0 };
      machines.push({
        id: `imp-mc-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        code,
        description: code,
        rpm: chosen.rpm,
        ppPerCm: chosen.ppPerCm,
        nyPerCm: chosen.nyPerCm,
        isManual: MANUAL_CODES.has(code),
        stitchType: MANUAL_CODES.has(code) ? 'NONE' : '',
        active: true,
        ...stamp
      });
    });

  // 2. Parse `Operation Data` sheet (13 columns A:M)
  const opSheetName = wb.SheetNames.find(n => n.trim().toLowerCase() === 'operation data');
  const operations: IEOperation[] = [];
  const titleCounts = new Map<string, number>();

  if (opSheetName) {
    const ws = wb.Sheets[opSheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const title = toStr(row[0]);
      if (!title) continue;

      const customId = toStr(row[1]) || `OP-${String(r).padStart(3, '0')}`;
      const smv = toNum(row[2], 0);
      const totalTmu = toNum(row[3], Math.round(smv * 1666.67));
      const machineName = toStr(row[4]).toUpperCase();

      const normTitle = title.toUpperCase();
      titleCounts.set(normTitle, (titleCounts.get(normTitle) || 0) + 1);

      operations.push({
        id: `imp-op-${r}-${customId.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        title,
        customId,
        smv,
        totalTmu,
        machineName,
        stitchType: toStr(row[5]),
        rpm: toNum(row[6], 0),
        trimmingDevice: toStr(row[7]),
        createdDateSource: toStr(row[8]) || undefined,
        createdBySource: toStr(row[9]) || undefined,
        lockedBy: toStr(row[10]) || undefined,
        videoLink: toStr(row[11]) || undefined,
        costedGsdId: toStr(row[12]) || undefined,
        active: true,
        ...stamp
      });
    }
  } else {
    warnings.push('Sheet "Operation Data" not found in workbook.');
  }

  const duplicateOperationTitles = Array.from(titleCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([title]) => title);

  if (duplicateOperationTitles.length > 0) {
    warnings.push(
      `Found ${duplicateOperationTitles.length} duplicate operation title(s) in Operation Data — keyed uniquely by Custom Id + Title.`
    );
  }

  // Flag operation machine codes not present in the imported thread-rate machine master
  const unmappedSet = new Set<string>();
  operations.forEach(op => {
    const mc = op.machineName.trim().toUpperCase();
    if (mc && !machineRateEntries.has(mc) && !MANUAL_CODES.has(mc)) {
      unmappedSet.add(mc);
    }
  });
  const unmappedOperationMachines = Array.from(unmappedSet).sort();
  if (unmappedOperationMachines.length > 0) {
    warnings.push(
      `${unmappedOperationMachines.length} operation machine code(s) have no direct thread rate and should be mapped in Machine Aliases.`
    );
  }

  return {
    fileName: file.name,
    sheetNames: wb.SheetNames,
    ignoredBrokenNames,
    chassis,
    machines,
    duplicateMachineConflicts,
    operations,
    duplicateOperationTitles,
    buyers: Array.from(buyerSet),
    productTypes: Array.from(productTypeSet),
    layoutByUsers: Array.from(layoutBySet),
    costingBases: Array.from(costingBasisSet),
    qtyEfficiencyBands,
    unmappedOperationMachines,
    warnings
  };
}

/**
 * Export Operation Bulletin (`OBD`), Thread Consumption (`Thread`), and `OP Allocation`
 * to a multi-sheet `.xlsx` workbook matching LAYOUT_FORMET_V4 structure.
 */
export function exportBulletinToExcel(params: {
  bulletin: OperationBulletin;
  chassisName: string;
  obResult: OBCalculationResult;
  threadResult: ThreadCalculationResult;
}): void {
  const { bulletin, chassisName, obResult, threadResult } = params;
  const wb = XLSX.utils.book_new();
  const todayStr = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: '2-digit'
  });

  // 1. OBD Sheet
  const s = obResult.summary;
  const c = obResult.costing;
  const obdRows: (string | number)[][] = [
    ['Turag Garments & Hosiery Limited'],
    ['Operation Bulletin'],
    ['Style No', bulletin.styleNo, '', 'Chassis', chassisName, 'Actual Balancing %', `${Math.round(s.actualBalancingPct)}%`],
    ['Unit', bulletin.unit, '', 'Customer', bulletin.customer, 'Pitch Time', Number(s.pitchTime.toFixed(3))],
    ['Layout By', bulletin.layoutBy, '', 'Product Type', bulletin.productType, 'Line Balance SMV', Number(s.lineBalanceSmv.toFixed(2))],
    ['Sewing SMV', Number(s.sewingSmv.toFixed(2)), '', 'Printed Date', todayStr, 'Actual Balancing PCS', Math.round(s.actualBalancingPcs)],
    ['Manpower', s.manpower, '', 'Standard Hours Per Garment', Number(s.stdHoursPerGarment.toFixed(4)), 'MC OP', Number(s.machineOperators.toFixed(1))],
    ['Target Efficiency', `${Math.round(s.targetEfficiencyPct)}%`, '', 'Planned STD Hours Per Day', Math.round(s.plannedStdHoursPerDay), 'Manual', Number(s.manualOperators.toFixed(1))],
    ['PCS Per Hour', Math.round(s.pcsPerHour), '', 'Available Standard Hours', Math.round(s.availableStdHours), 'TTL M/Power', Number(s.totalManpower.toFixed(1))],
    [],
    [
      'No',
      'Operation Description',
      'RFA',
      'Machine Name',
      'SMV',
      'Target @100%',
      'Target Efficiency',
      'Theoretical Loading',
      'Actual Loading',
      'TGT for Actual Loading',
      'Remark',
      'SMV (Sec)',
      '',
      'Machine Code',
      'Machine Requirement'
    ]
  ];

  const maxGridRows = Math.max(obResult.rows.length, obResult.machineRequirements.length);
  for (let i = 0; i < maxGridRows; i++) {
    const r = obResult.rows[i];
    const mc = obResult.machineRequirements[i];
    obdRows.push([
      r ? r.sl : '',
      r ? r.operationDescription : '',
      r ? (r.rfaFlag ? 'RFA' : '') : '',
      r ? r.machineCode : '',
      r ? Number(r.smv.toFixed(3)) : '',
      r ? Math.round(r.targetAt100) : '',
      r ? Math.round(r.targetAtEff) : '',
      r && r.theoreticalLoading !== null ? Number(r.theoreticalLoading.toFixed(2)) : '',
      r ? Number(r.actualLoading.toFixed(2)) : '',
      r ? Math.round(r.tgtForActualLoading) : '',
      r ? r.remark : '',
      r ? Number(r.smvSeconds.toFixed(2)) : '',
      '',
      mc ? mc.machineCode : '',
      mc ? mc.requiredCount : ''
    ]);
  }

  obdRows.push([
    '',
    'TOTAL',
    '',
    '',
    Number(s.sewingSmv.toFixed(2)),
    '',
    '',
    Number(s.theoreticalTotal.toFixed(1)),
    Number(s.totalManpower.toFixed(1)),
    Math.round(s.actualBalancingPcs),
    '',
    '',
    '',
    'Total Machines',
    obResult.machineRequirements.reduce((acc, m) => acc + (m.isManual ? 0 : m.requiredCount), 0)
  ]);

  obdRows.push([]);
  obdRows.push(['', 'Machine Operators', Number(s.machineOperators.toFixed(1)), '', 'Line Number:', bulletin.lineNumber]);
  obdRows.push(['', 'Manual Operators', Number(s.manualOperators.toFixed(1)), '', 'Feeding Date:', bulletin.feedingDate]);
  obdRows.push([]);
  obdRows.push(['Costing Information', '', '', '', '', '', '', '', '', '', '', 'RFT', `${c.rftAllowancePct}%`]);
  obdRows.push(['SL', 'Buyer', 'Style', 'Qty', 'Costing SMV', 'TTL MC', 'Manual', 'TTL Manpower', 'Per Hour PCS', 'Efficiency %', 'Remark']);
  obdRows.push([
    1,
    c.buyer,
    c.styleNo,
    c.estimatedQty,
    Number(c.costingSmv.toFixed(2)),
    Number(c.totalMachines.toFixed(1)),
    Number(c.manualOperators.toFixed(1)),
    Number(c.totalManpower.toFixed(1)),
    Math.round(c.perHourPcs),
    `${c.efficiencyPct}%`,
    c.costingBasis
  ]);

  const wsObd = XLSX.utils.aoa_to_sheet(obdRows);
  XLSX.utils.book_append_sheet(wb, wsObd, 'OBD');

  // 2. Thread Sheet
  const threadSheetRows: (string | number)[][] = [
    ['TURAG GARMENTS & HOSIERY LIMITED'],
    ['Thread Consumption'],
    ['Buyer', bulletin.customer, '', 'Size', bulletin.size],
    ['Style', bulletin.styleNo, '', 'Date', todayStr],
    ['Item', bulletin.productType, '', 'Prepared By', bulletin.preparedBy || bulletin.layoutBy],
    ['Body Colour', bulletin.bodyColour, '', 'Order Qty', bulletin.estimatedQty],
    ['Wastage %', `${threadResult.wastagePct}%`, '', 'Meters / Cone', threadResult.metersPerCone],
    [],
    ['SL', 'Process Name', 'Machine Type', 'Sewing Length (cm)', 'PP cm/cm', 'NY cm/cm', 'Total PP (cm)', 'Total NY (cm)', 'Remarks']
  ];

  threadResult.rows.forEach(tr => {
    threadSheetRows.push([
      tr.sl,
      tr.processName,
      tr.machineType,
      Number(tr.sewingLengthCm.toFixed(2)),
      Number(tr.ppPerCm.toFixed(2)),
      Number(tr.nyPerCm.toFixed(2)),
      Number(tr.totalPpCm.toFixed(2)),
      Number(tr.totalNyCm.toFixed(2)),
      tr.remarks
    ]);
  });

  threadSheetRows.push([
    '',
    'Grand Total (cm)',
    '',
    '',
    '',
    '',
    Number(threadResult.grandTotalPpCm.toFixed(2)),
    Number(threadResult.grandTotalNyCm.toFixed(2)),
    ''
  ]);
  threadSheetRows.push([]);
  threadSheetRows.push(['Sewing Thread Make Against Size Set Sample']);
  threadSheetRows.push(['Body Colour', 'TTL PP (m / garment)', 'TTL NY (m / garment)', 'Order Total PP (m)', 'Order Total NY (m)', 'PP Cones', 'NY Cones']);
  threadSheetRows.push([
    bulletin.bodyColour || 'Standard',
    Number(threadResult.ttlPpMeters.toFixed(2)),
    Number(threadResult.ttlNyMeters.toFixed(2)),
    Math.round(threadResult.orderTotalPpMeters),
    Math.round(threadResult.orderTotalNyMeters),
    threadResult.conesPp,
    threadResult.conesNy
  ]);

  const wsThread = XLSX.utils.aoa_to_sheet(threadSheetRows);
  XLSX.utils.book_append_sheet(wb, wsThread, 'Thread');

  // 3. OP Allocation Sheet
  const allocRows: (string | number)[][] = [
    ['Turag Garments & Hosiery Limited — Manpower Allocation (OP Allocation)'],
    ['Style No', bulletin.styleNo, 'Unit', bulletin.unit, 'Customer', bulletin.customer, 'Target Efficiency', `${Math.round(s.targetEfficiencyPct)}%`],
    ['Line Number', bulletin.lineNumber, 'Feeding Date', bulletin.feedingDate, 'Chassis', chassisName, 'Revision', `Rev ${bulletin.revision}`],
    [],
    ['No', 'Operation Description', 'Machine', 'SMV', 'Target @Eff', 'Actual Loading', 'TGT', 'Operator Name', 'Machine No', 'Quality Confirmation', 'Remarks']
  ];

  obResult.rows.forEach((r, idx) => {
    const rawOp = bulletin.operations[idx];
    allocRows.push([
      r.sl,
      r.operationDescription,
      r.machineCode,
      Number(r.smv.toFixed(3)),
      Math.round(r.targetAtEff),
      Number(r.actualLoading.toFixed(2)),
      Math.round(r.tgtForActualLoading),
      rawOp?.operatorName || '',
      rawOp?.machineNo || '',
      rawOp?.qualityConfirmed ? 'Confirmed' : 'Pending',
      rawOp?.allocationRemark || r.remark
    ]);
  });

  const wsAlloc = XLSX.utils.aoa_to_sheet(allocRows);
  XLSX.utils.book_append_sheet(wb, wsAlloc, 'OP Allocation');

  const safeStyle = (bulletin.styleNo || 'Turag_OB').replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(wb, `${safeStyle}_Rev${bulletin.revision}_OBD_Thread.xlsx`);
}
