/**
 * Section 10 Acceptance Test Suite — Pure verification against LAYOUT_FORMET_V4.xlsm
 * Compares every OBD header, row, machine requirement, costing block, and Thread consumption
 * calculation against the exact Excel values from the user's attached workbook.
 */

import { calculateOperationBulletin } from './ob';
import { calculateThreadConsumption } from './thread';
import {
  DEFAULT_IE_LOOKUPS,
  DEFAULT_IE_SETTINGS,
  SEED_IE_BULLETINS,
  SEED_IE_CHASSIS,
  SEED_IE_MACHINES,
  SEED_IE_MACHINE_ALIASES
} from '../data/ieCadSeedData';

export interface AcceptanceComparisonRow {
  section: 'OBD Header' | 'OBD Row' | 'Machine Req' | 'Costing' | 'Thread';
  metric: string;
  excelValue: string;
  systemValue: string;
  match: boolean;
}

export interface AcceptanceTestReport {
  passed: boolean;
  totalChecks: number;
  passedChecks: number;
  obdRows: AcceptanceComparisonRow[];
  threadRows: AcceptanceComparisonRow[];
}

export function runSection10AcceptanceTest(): AcceptanceTestReport {
  const sampleBulletin = SEED_IE_BULLETINS[0]; // HANES Touser, Chassis-B1, ATPML, Ashik, 8 ops

  const obResult = calculateOperationBulletin({
    operations: sampleBulletin.operations,
    chassisId: sampleBulletin.chassisId,
    chassisList: SEED_IE_CHASSIS,
    machines: SEED_IE_MACHINES,
    machineAliases: SEED_IE_MACHINE_ALIASES,
    targetEfficiencyPct: sampleBulletin.targetEfficiencyPct,
    estimatedQty: sampleBulletin.estimatedQty,
    buyer: sampleBulletin.customer,
    styleNo: sampleBulletin.styleNo,
    costingBasis: sampleBulletin.costingBasis,
    qtyEfficiencyBands: DEFAULT_IE_LOOKUPS.qtyEfficiencyBands,
    settings: DEFAULT_IE_SETTINGS
  });

  const s = obResult.summary;
  const c = obResult.costing;

  const check = (
    section: AcceptanceComparisonRow['section'],
    metric: string,
    excelValue: string,
    systemValue: string
  ): AcceptanceComparisonRow => ({
    section,
    metric,
    excelValue,
    systemValue,
    match: excelValue.trim() === systemValue.trim()
  });

  const fmtFixed = (val: number, decimals: number): string => {
    const factor = 10 ** decimals;
    return (Math.round((val + 1e-12) * factor) / factor).toFixed(decimals);
  };

  const obdRows: AcceptanceComparisonRow[] = [
    check('OBD Header', 'Sewing SMV (C6)', '5.55', fmtFixed(s.sewingSmv, 2)),
    check('OBD Header', 'Manpower (C7)', '26', String(s.manpower)),
    check('OBD Header', 'Target Efficiency (C8)', '100%', `${Math.round(s.targetEfficiencyPct)}%`),
    check('OBD Header', 'PCS Per Hour (C9)', '281', String(Math.round(s.pcsPerHour))),
    check('OBD Header', 'Actual Balancing % (J3)', '100%', `${Math.round(s.actualBalancingPct)}%`),
    check('OBD Header', 'Pitch Time (J4)', '0.213', fmtFixed(s.pitchTime, 3)),
    check('OBD Header', 'Line Balance SMV (J5)', '5.55', fmtFixed(s.lineBalanceSmv, 2)),
    check('OBD Header', 'Actual Balancing PCS (J6)', '281', String(Math.round(s.actualBalancingPcs))),
    check('OBD Header', 'Std Hours Per Garment (I7)', '0.0924', fmtFixed(s.stdHoursPerGarment, 4)),
    check('OBD Header', 'Planned STD Hours/Day (I8)', '208', String(Math.round(s.plannedStdHoursPerDay))),
    check('OBD Header', 'Available Std Hours (I9)', '208', String(Math.round(s.availableStdHours))),
    check('OBD Header', 'MC OP / Machine Operators', '26', String(Math.round(s.machineOperators))),
    check('OBD Header', 'Manual Operators', '0', String(Math.round(s.manualOperators))),
    check('OBD Header', 'Total Manpower (K9 / J37)', '26.0', fmtFixed(s.totalManpower, 1)),
    check('OBD Header', 'Theoretical Total (I37)', '26', String(Math.round(s.theoreticalTotal)))
  ];

  // Expected row-level values from LAYOUT_FORMET_V4 OBD rows 12-19
  const expectedRowMetrics = [
    { sl: 1, smv: '0.34', tgt100: '174', load: '1.6', tgtAct: '281', sec: '20.64' },
    { sl: 2, smv: '1.11', tgt100: '54', load: '5.2', tgtAct: '281' },
    { sl: 3, smv: '0.73', tgt100: '82', load: '3.4', tgtAct: '281' },
    { sl: 4, smv: '0.73', tgt100: '82', load: '3.4', tgtAct: '281' },
    { sl: 5, smv: '0.70', tgt100: '86', load: '3.3', tgtAct: '281' },
    { sl: 6, smv: '0.60', tgt100: '100', load: '2.8', tgtAct: '281' },
    { sl: 7, smv: '0.73', tgt100: '82', load: '3.4', tgtAct: '281' },
    { sl: 8, smv: '0.60', tgt100: '100', load: '2.8', tgtAct: '281' }
  ];

  expectedRowMetrics.forEach((exp, idx) => {
    const r = obResult.rows[idx];
    obdRows.push(
      check(
        'OBD Row',
        `Row ${exp.sl} (TGT@100% / Load / TGT)`,
        `${exp.tgt100} / ${exp.load} / ${exp.tgtAct}`,
        `${Math.round(r.targetAt100)} / ${r.actualLoading.toFixed(1)} / ${Math.round(r.tgtForActualLoading)}`
      )
    );
    if (exp.sec) {
      obdRows.push(
        check('OBD Row', `Row ${exp.sl} SMV Seconds (Col M)`, exp.sec, r.smvSeconds.toFixed(2))
      );
    }
  });

  // Machine Requirements (N:O)
  const expectedMachines = [
    { code: 'PICOT', count: '10' },
    { code: 'SNCH', count: '4' },
    { code: 'SNLS', count: '13' }
  ];
  expectedMachines.forEach(em => {
    const found = obResult.machineRequirements.find(m => m.machineCode === em.code);
    obdRows.push(
      check('Machine Req', `Machine ${em.code} Req`, em.count, found ? String(found.requiredCount) : '0')
    );
  });

  // Costing Block (Row 46)
  obdRows.push(
    check('Costing', 'Costing SMV (5% RFT)', '5.82', c.costingSmv.toFixed(2)),
    check('Costing', 'Efficiency % (Qty 10,000)', '55%', `${c.efficiencyPct}%`),
    check('Costing', 'Per Hour PCS', '147', String(Math.round(c.perHourPcs)))
  );

  // Thread Consumption Verification with auto-parsed lengths from the 8 HANES operations:
  // Row 1: SNLS, 10 cm * (PP 3.0, NY 0) = 30 cm PP, 0 NY
  // Row 2: SNLS, 120 cm * (PP 3.0, NY 0) = 360 cm PP, 0 NY
  // Row 3: SNCH, 120 cm * (PP 6.0, NY 0) = 720 cm PP, 0 NY
  // Row 4: PICOT, 120 cm * (PP 6.5, NY 5.5) = 780 cm PP, 660 cm NY
  // Row 5: SNLS, 120 cm * (PP 3.0, NY 0) = 360 cm PP, 0 NY
  // Row 6: PICOT, 120 cm * (PP 6.5, NY 5.5) = 780 cm PP, 660 cm NY
  // Row 7: PICOT, 120 cm * (PP 6.5, NY 5.5) = 780 cm PP, 660 cm NY
  // Row 8: SNLS, 120 cm * (PP 3.0, NY 0) = 360 cm PP, 0 NY
  // Grand Total PP = 4,170 cm -> 41.70 m/garment; Grand Total NY = 1,980 cm -> 19.80 m/garment
  const threadRes = calculateThreadConsumption({
    operations: sampleBulletin.operations,
    threadOverrides: {},
    machines: SEED_IE_MACHINES,
    machineAliases: SEED_IE_MACHINE_ALIASES,
    orderQty: sampleBulletin.estimatedQty,
    wastagePct: 0,
    metersPerCone: 5000,
    autoParseLength: true
  });

  const threadRows: AcceptanceComparisonRow[] = [
    check('Thread', 'Row 1 Auto Length (-10 CM)', '10 cm', `${threadRes.rows[0].sewingLengthCm} cm`),
    check('Thread', 'Row 2 Auto Length (-60 CM*2)', '120 cm', `${threadRes.rows[1].sewingLengthCm} cm`),
    check('Thread', 'All 8 OB Operations Linked', '8 rows', `${threadRes.rows.length} rows`),
    check('Thread', 'Row 3 SNCH Exact PP Rate', '6.0', threadRes.rows[2].ppPerCm.toFixed(1)),
    check('Thread', 'Grand Total PP (cm)', '4170', String(Math.round(threadRes.grandTotalPpCm))),
    check('Thread', 'Grand Total NY (cm)', '1980', String(Math.round(threadRes.grandTotalNyCm))),
    check('Thread', 'TTL PP per Garment (m)', '41.70 m', `${threadRes.ttlPpMeters.toFixed(2)} m`),
    check('Thread', 'TTL NY per Garment (m)', '19.80 m', `${threadRes.ttlNyMeters.toFixed(2)} m`),
    check(
      'Thread',
      'Order Total PP (10,000 pcs, 0% wast.)',
      '417,000 m',
      `${Math.round(threadRes.orderTotalPpMeters).toLocaleString('en-US')} m`
    ),
    check(
      'Thread',
      'Order Total NY (10,000 pcs, 0% wast.)',
      '198,000 m',
      `${Math.round(threadRes.orderTotalNyMeters).toLocaleString('en-US')} m`
    )
  ];

  const allChecks = [...obdRows, ...threadRows];
  const passedChecks = allChecks.filter(r => r.match).length;

  return {
    passed: passedChecks === allChecks.length,
    totalChecks: allChecks.length,
    passedChecks,
    obdRows,
    threadRows
  };
}
