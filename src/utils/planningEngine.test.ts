/**
 * Acceptance Tests (Tests A, B, C, D, F, G, H) for TURAG Planning Engine
 * Run with: npx tsx src/utils/planningEngine.test.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PROCESS_OFFSETS,
  DEFAULT_RAMP_PROFILES,
  calcDayTarget,
  checkDownstreamImpact,
  fillSewingPlan,
  generateProcessPlans,
  parseTuragPlanCsv,
  shiftWorkingDays
} from './planningEngine';

const calendar = { weeklyOffDay: 5 }; // Friday off

function runTests() {
  // =========================================================================
  // Test A — Reference Logic (13,300 pcs, Sewing Start Thu 03-Sep-26, Standard 500 ramp, Fri off)
  // =========================================================================
  const sewA = fillSewingPlan({
    allocationId: 'test-a',
    orderQty: 13300,
    startDate: '2026-09-03',
    dayTarget: 1000,
    rampProfile: DEFAULT_RAMP_PROFILES[0],
    calendar
  });

  assert.equal(sewA.psd, '2026-09-03', 'Test A: Sewing start');
  assert.equal(sewA.ped, '2026-09-19', 'Test A: Sewing end');
  assert.equal(sewA.dailyPlans[0].planQty, 500, 'Test A: Sewing Day 1 = 500');
  assert.equal(sewA.dailyPlans[1].date, '2026-09-05', 'Test A: Sewing Day 2 skips Fri 04-Sep');
  assert.equal(sewA.dailyPlans[1].planQty, 800, 'Test A: Sewing Day 2 = 800');
  assert.equal(sewA.totalPlanned, 13300, 'Test A: Sewing total = 13,300');

  const procsPE = generateProcessPlans({
    allocationId: 'test-a',
    route: 'Prt+Emb',
    sewingDays: sewA.dailyPlans,
    calendar,
    offsets: DEFAULT_PROCESS_OFFSETS,
    prtEmbMode: 'parallel'
  });

  assert.equal(procsPE.FAB_PE[0].date, '2026-08-30', 'Test A: Fab Prt/Emb start 30-Aug');
  assert.equal(procsPE.FAB_PE[0].planQty, 500, 'Test A: Fab Prt/Emb Day 1 = 500');
  assert.equal(procsPE.FAB_PE[procsPE.FAB_PE.length - 1].date, '2026-09-14', 'Test A: Fab Prt/Emb end 14-Sep');
  assert.equal(procsPE.FAB_PE.reduce((s, d) => s + d.planQty, 0), 13300);

  assert.equal(procsPE.CUT_PE[0].date, '2026-08-31', 'Test A: Cut Prt/Emb start 31-Aug');
  assert.equal(procsPE.CUT_PE[procsPE.CUT_PE.length - 1].date, '2026-09-15', 'Test A: Cut Prt/Emb end 15-Sep');

  assert.equal(procsPE.PRINT[0].date, '2026-09-01', 'Test A: Print start 01-Sep');
  assert.equal(procsPE.PRINT[procsPE.PRINT.length - 1].date, '2026-09-16', 'Test A: Print end 16-Sep');

  assert.equal(procsPE.EMB[0].date, '2026-09-01', 'Test A: Emb start 01-Sep');
  assert.equal(procsPE.EMB[procsPE.EMB.length - 1].date, '2026-09-16', 'Test A: Emb end 16-Sep');

  assert.equal(procsPE.FIN[0].date, '2026-09-05', 'Test A: Finishing start 05-Sep (Fri 04-Sep skipped)');
  assert.equal(procsPE.FIN[procsPE.FIN.length - 1].date, '2026-09-20', 'Test A: Finishing end 20-Sep');

  const procsSolid = generateProcessPlans({
    allocationId: 'test-a-solid',
    route: 'Solid',
    sewingDays: sewA.dailyPlans,
    calendar,
    offsets: DEFAULT_PROCESS_OFFSETS
  });

  assert.equal(procsSolid.FAB_SOLID[0].date, '2026-08-31', 'Test A: Fab Solid start 31-Aug');
  assert.equal(procsSolid.FAB_SOLID[procsSolid.FAB_SOLID.length - 1].date, '2026-09-15', 'Test A: Fab Solid end 15-Sep');
  assert.equal(procsSolid.CUT_SOLID[0].date, '2026-09-01', 'Test A: Cut Solid start 01-Sep');
  assert.equal(procsSolid.CUT_SOLID[procsSolid.CUT_SOLID.length - 1].date, '2026-09-16', 'Test A: Cut Solid end 16-Sep');

  // =========================================================================
  // Test B — Real Order (EF ERP 7236 T-Shirt, Prt, Line 4)
  // =========================================================================
  const sewingB = [
    { allocationId: 'b', process: 'SEW' as const, date: '2026-11-24', planQty: 500, isManual: true, locked: true },
    { allocationId: 'b', process: 'SEW' as const, date: '2026-11-25', planQty: 1200, isManual: true, locked: true },
    { allocationId: 'b', process: 'SEW' as const, date: '2026-11-26', planQty: 1500, isManual: true, locked: true },
    { allocationId: 'b', process: 'SEW' as const, date: '2026-11-28', planQty: 1500, isManual: true, locked: true },
    { allocationId: 'b', process: 'SEW' as const, date: '2026-11-29', planQty: 1500, isManual: true, locked: true },
    { allocationId: 'b', process: 'SEW' as const, date: '2026-11-30', planQty: 1800, isManual: true, locked: true }
  ];
  const procsB = generateProcessPlans({
    allocationId: 'b',
    route: 'Prt',
    sewingDays: sewingB,
    calendar
  });
  assert.equal(procsB.FAB_PE[0].date, '2026-11-19', 'Test B: Fabric Delv starts 19-Nov');
  assert.equal(procsB.CUT_PE[0].date, '2026-11-21', 'Test B: Cutting starts 21-Nov');
  assert.equal(procsB.PRINT[0].date, '2026-11-22', 'Test B: Printing starts 22-Nov');
  assert.equal(procsB.FIN[0].date, '2026-11-25', 'Test B: Finishing starts 25-Nov');
  assert.deepEqual(
    procsB.FAB_PE.map(d => d.planQty),
    [500, 1200, 1500, 1500, 1500, 1800],
    'Test B: Upstream repeats exact sewing quantities'
  );

  // =========================================================================
  // Test C & A1 & E — Day Target Checks
  // =========================================================================
  assert.equal(calcDayTarget(42, 10, 11, 55, 25), 755, 'A1 check 1 = 755');
  assert.equal(calcDayTarget(45, 10, 11, 62, 20.87), 1078, 'A1 check 2 = 1,078');
  assert.equal(calcDayTarget(32, 7, 13, 60, 12.53), 1457, 'Test C (Line 2 ERP 7368 Bra) = 1,457');
  assert.equal(calcDayTarget(18, 6, 11, 62, 5.5), 1786, 'Test E (ERP 7236) = 1,786');

  // =========================================================================
  // Test D — Import Totals (Nov-26 CSV)
  // =========================================================================
  const csvPath = path.resolve(
    import.meta.dirname,
    '../../public/assets/aistudio/Sewing_line_Production_Plan_Month_Of_Nov-2026__Turag__cd5cb797.csv'
  );
  if (fs.existsSync(csvPath)) {
    const csvText = fs.readFileSync(csvPath, 'utf8');
    const parsed = parseTuragPlanCsv(csvText, 2026);
    assert.equal(parsed.workingDates.length, 26, 'Test D: Working days in Nov-26 = 26');
    assert.equal(parsed.factoryTotals['Turag']?.pcs, 1180793, 'Test D: Turag Pcs = 1,180,793');
    assert.equal(parsed.factoryTotals['Turag']?.min, 11720713, 'Test D: Turag Min = 11,720,713');
    assert.ok(
      Math.abs((parsed.factoryTotals['Turag']?.tk || 0) - 123211254) <= 5,
      `Test D: Turag Tk ≈ 123,211,254 (got ${parsed.factoryTotals['Turag']?.tk})`
    );
    assert.equal(parsed.grandTotal.pcs, 1876708, 'Test D: Grand Total Pcs = 1,876,708');
  }

  // =========================================================================
  // Test F — Auto-plan Qty Change
  // =========================================================================
  const sewF2 = fillSewingPlan({
    allocationId: 'test-f',
    orderQty: 10000,
    startDate: '2026-09-03',
    dayTarget: 1000,
    rampProfile: DEFAULT_RAMP_PROFILES[0],
    calendar
  });
  assert.ok(sewF2.ped < sewA.ped, 'Test F: Reducing qty from 13,300 to 10,000 moves PED earlier');
  assert.equal(sewF2.totalPlanned, 10000);

  // =========================================================================
  // Test G — Manual Override & Lock
  // =========================================================================
  const sewG = fillSewingPlan({
    allocationId: 'test-g',
    orderQty: 13300,
    startDate: '2026-09-03',
    dayTarget: 1000,
    rampProfile: DEFAULT_RAMP_PROFILES[0],
    calendar,
    overrides: {
      '2026-09-06': { qty: 600, reason: 'Line absenteeism', locked: true }
    }
  });
  const daySep06 = sewG.dailyPlans.find(d => d.date === '2026-09-06');
  assert.equal(daySep06?.planQty, 600, 'Test G: Locked day stays 600');
  assert.equal(daySep06?.locked, true, 'Test G: Locked flag preserved');
  assert.equal(sewG.totalPlanned, 13300, 'Test G: Total still balances to 13,300');
  assert.equal(sewG.ped, '2026-09-20', 'Test G: Remaining 400 spills to Sun 20-Sep');

  // Re-plan with higher Day Target (1,200): locked 600 must remain 600!
  const sewGReplan = fillSewingPlan({
    allocationId: 'test-g',
    orderQty: 13300,
    startDate: '2026-09-03',
    dayTarget: 1200,
    rampProfile: DEFAULT_RAMP_PROFILES[0],
    calendar,
    overrides: {
      '2026-09-06': { qty: 600, reason: 'Line absenteeism', locked: true }
    }
  });
  assert.equal(sewGReplan.dailyPlans.find(d => d.date === '2026-09-06')?.planQty, 600, 'Test G: Locked 600 survives target change');
  assert.equal(sewGReplan.totalPlanned, 13300, 'Test G: Still sums to 13,300');

  // =========================================================================
  // Test H — Downstream Impact
  // =========================================================================
  const impact = checkDownstreamImpact({
    allocationId: 'test-h',
    erpLabel: '7236',
    route: 'Prt',
    triggerProcess: 'FAB_PE',
    newUpstreamStart: '2026-09-01',
    currentSewingStart: '2026-09-03',
    calendar
  });
  assert.ok(impact !== null, 'Test H: Impact warning returned');
  assert.equal(impact.requiredSewingStart, '2026-09-06', 'Test H: Sewing must move to 06-Sep (Fri 04-Sep skipped)');
  assert.equal(shiftWorkingDays('2026-09-01', 4, calendar), '2026-09-06');

  console.log('✅ All TURAG Planning Engine acceptance tests (A, B, C, D, F, G, H) passed!');
}

runTests();
