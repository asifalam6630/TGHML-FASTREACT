/**
 * Automated Validation & Test Suite for Forward & Backward Production Planning Engine
 * Covers all Section 3 & Section 12 test cases.
 * Run with: npx tsx src/utils/productionPlanningEngine.test.ts
 */

import assert from 'node:assert/strict';
import {
  DEFAULT_TNA_LEAD_TIMES,
  addWorkingDays,
  calculateDailyCapacity,
  calculateRequiredDays,
  computeLineLoading,
  generateBackwardPlan,
  generateForwardPlan,
  getNextWorkingDay,
  getPreviousWorkingDay,
  subtractWorkingDays
} from './productionPlanningEngine';
import { FactoryCalendar, PlanCard, ProductionLine, ProductionPlan, TNAMilestone } from '../types';

function makeBaseCalendar(start: string, days: number, overrides: Record<string, Partial<FactoryCalendar>> = {}): FactoryCalendar[] {
  const list: FactoryCalendar[] = [];
  const [y, m, d] = start.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 6, 0, 0));

  for (let i = 0; i < days; i++) {
    const iso = dt.toISOString().slice(0, 10);
    const dow = dt.getUTCDay();
    const isFriday = dow === 5;
    const base: FactoryCalendar = {
      date: iso,
      isWorkingDay: !isFriday,
      workingHours: isFriday ? 0 : 8,
      overtimeHours: 0,
      holidayName: isFriday ? 'Weekly Holiday (Friday)' : undefined
    };
    list.push({ ...base, ...(overrides[iso] || {}) });
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return list;
}

function makeOrder(partial: Partial<ProductionPlan> = {}): ProductionPlan {
  return {
    id: 'ord-test-1',
    orderNo: 'PO-9001',
    buyer: 'H&M',
    styleNo: 'ST-401',
    productCategory: 'Polo Shirt',
    orderQty: 4800,
    smv: 12,
    lineId: 'line-1',
    manpower: 40,
    workingHours: 8,
    plannedEfficiency: 60,
    planningMode: 'FORWARD',
    plannedSewingStartDate: '2026-11-15',
    plannedSewingEndDate: null,
    plannedExFactoryDate: '2026-12-05',
    dailyCapacity: 960,
    requiredWorkingDays: 5,
    status: 'DRAFT',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    route: 'Prt',
    fabricReadyDate: '2026-11-01',
    fabricInspected: true,
    ...partial
  };
}

const sampleLine: ProductionLine = {
  id: 'line-1',
  lineNo: '1',
  plantId: 'fac-turag',
  floorId: 'unit-01',
  machinesCount: 35,
  manpower: 40,
  workingHours: 8,
  targetEfficiency: 60,
  supervisor: 'Sup 1',
  status: 'Active'
};

// --------------------------------------------------------------------------
// TEST 0: Section 3 Production Capacity Engine Verification
// --------------------------------------------------------------------------
{
  const cap = calculateDailyCapacity(40, 8, 60, 12);
  assert.equal(cap, 960, 'Expected daily capacity = 960 pcs');
  const days = calculateRequiredDays(50000, cap);
  assert.equal(days, 53, 'Expected required working days = 53');

  assert.throws(() => calculateDailyCapacity(0, 8, 60, 12), /Invalid production capacity inputs/);
  assert.throws(() => calculateRequiredDays(0, 960), /Invalid order quantity or capacity/);
  console.log('PASS [0] Production Capacity Engine (960 pcs/day, 53 days + input validation)');
}

// --------------------------------------------------------------------------
// TEST 1: Forward planning with valid start date -> automatic sewing end date
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const order = makeOrder({
    planningMode: 'FORWARD',
    orderQty: 4800, // 4800 / 960 = exactly 5 working days
    plannedSewingStartDate: '2026-11-15', // Sunday
    plannedExFactoryDate: '2026-12-05'
  });

  const res = generateForwardPlan(order, cal, { lines: [sampleLine], referenceToday: '2026-11-01' });
  // Working days starting Sun Nov 15: Nov 15, 16, 17, 18, 19 (Thu) -> 5 days
  assert.equal(res.sewingStartDate, '2026-11-15');
  assert.equal(res.sewingEndDate, '2026-11-19');
  assert.equal(res.requiredWorkingDays, 5);
  assert.equal(res.dailyProductionPlan.reduce((s, d) => s + d.plannedQty, 0), 4800);
  assert.equal(res.feasibilityStatus, 'FEASIBLE');
  assert.equal(res.tnaMilestones.length, 19, 'All 19 T&A milestones generated');
  console.log('PASS [1] Forward planning with valid start date -> auto sewing end date (2026-11-19)');
}

// --------------------------------------------------------------------------
// TEST 2: Backward planning with delivery date -> latest feasible sewing start
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const order = makeOrder({
    planningMode: 'BACKWARD',
    orderQty: 4800, // 5 working days at 960/day
    plannedSewingStartDate: null,
    plannedExFactoryDate: '2026-12-05' // Saturday
  });

  const res = generateBackwardPlan(order, cal, {
    lines: [sampleLine],
    leadTimes: DEFAULT_TNA_LEAD_TIMES, // 2+1+1+1 = 5 post-sewing working days
    referenceToday: '2026-11-01'
  });

  // Ex-factory Dec 05 (Sat). Subtract 5 working days (skipping Fri Dec 04):
  // -1: Dec 03 (Thu), -2: Dec 02 (Wed), -3: Dec 01 (Tue), -4: Nov 30 (Mon), -5: Nov 29 (Sun) -> latestSewingEnd = 2026-11-29
  assert.equal(res.sewingEndDate, '2026-11-29', 'Sewing end must deduct 5 post-sewing working days');
  // 5 working days ending Nov 29 (Sun), skipping Fri Nov 27: Nov 29, 28 (Sat), 26 (Thu), 25 (Wed), 24 (Tue) -> start = 2026-11-24
  assert.equal(res.sewingStartDate, '2026-11-24', 'Latest feasible sewing start calculated accurately');
  assert.equal(res.requiredWorkingDays, 5);
  assert.equal(res.feasibilityStatus, 'FEASIBLE');
  console.log('PASS [2] Backward planning -> latest feasible sewing start (2026-11-24) & end (2026-11-29)');
}

// --------------------------------------------------------------------------
// TEST 3: Factory holiday during production -> holiday excluded
// --------------------------------------------------------------------------
{
  // Mark Tue Nov 17 as a Factory Holiday
  const cal = makeBaseCalendar('2026-10-01', 120, {
    '2026-11-17': { isWorkingDay: false, workingHours: 0, holidayName: 'Factory Maintenance Holiday' }
  });
  // Verify calendar helpers skip the holiday and Friday Nov 20
  assert.equal(getNextWorkingDay('2026-11-16', cal), '2026-11-18');
  assert.equal(getPreviousWorkingDay('2026-11-18', cal), '2026-11-16');
  assert.equal(addWorkingDays('2026-11-16', 1, cal), '2026-11-18');
  assert.equal(subtractWorkingDays('2026-11-18', 1, cal), '2026-11-16');

  const order = makeOrder({
    orderQty: 4800,
    plannedSewingStartDate: '2026-11-15'
  });
  const res = generateForwardPlan(order, cal, { lines: [sampleLine], referenceToday: '2026-11-01' });
  // Working days: Nov 15, 16, (skip 17 holiday), 18, 19, (skip 20 Fri), 21 (Sat) -> ends Nov 21!
  assert.equal(res.sewingEndDate, '2026-11-21', 'Holiday + Friday skipped cleanly');
  assert.equal(
    res.dailyProductionPlan.some(d => d.date === '2026-11-17' || d.date === '2026-11-20'),
    false,
    'No output scheduled on factory holiday or weekly off'
  );
  console.log('PASS [3] Factory holiday during production -> excluded, end shifts to 2026-11-21');
}

// --------------------------------------------------------------------------
// TEST 4: Efficiency changes -> end date recalculated
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const res60 = generateForwardPlan(makeOrder({ plannedEfficiency: 60, orderQty: 4800 }), cal, {
    referenceToday: '2026-11-01'
  });
  const res40 = generateForwardPlan(makeOrder({ plannedEfficiency: 40, orderQty: 4800 }), cal, {
    referenceToday: '2026-11-01'
  });
  // At 40% eff: 640 pcs/day -> 4800 / 640 = 7.5 -> 8 working days (vs 5 days at 60%)
  assert.equal(res60.requiredWorkingDays, 5);
  assert.equal(res40.requiredWorkingDays, 8);
  assert.ok(res40.sewingEndDate! > res60.sewingEndDate!, 'Lower efficiency pushes out sewing end date');
  console.log('PASS [4] Efficiency changes -> end date recalculated (5d -> 8d)');
}

// --------------------------------------------------------------------------
// TEST 5: Manpower changes -> capacity recalculated
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const res40 = generateForwardPlan(makeOrder({ manpower: 40, orderQty: 4800 }), cal, {
    referenceToday: '2026-11-01'
  });
  const res20 = generateForwardPlan(makeOrder({ manpower: 20, orderQty: 4800 }), cal, {
    referenceToday: '2026-11-01'
  });
  assert.equal(res40.dailyCapacity, 960);
  assert.equal(res20.dailyCapacity, 480);
  assert.equal(res20.requiredWorkingDays, 10);
  console.log('PASS [5] Manpower changes -> capacity (960 -> 480) & days (5 -> 10) recalculated');
}

// --------------------------------------------------------------------------
// TEST 6: Line already occupied -> conflict warning
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const existingCard: PlanCard = {
    id: 'existing-po-1',
    poNumber: 'PO-EXISTING',
    buyer: 'ZARA',
    style: 'ST-100',
    category: 'T-Shirt',
    color: 'Navy',
    combo: 'C1',
    orderQty: 5000,
    sewnQty: 0,
    smv: 10,
    fob: 4,
    cm: 1,
    startDate: '2026-11-16',
    endDate: '2026-11-22',
    lineId: 'line-1',
    presentStatus: 'Sewing',
    runStatus: 'Running',
    etd: '2026-12-05',
    updatedEtd: '2026-12-05',
    shippedQty: 0
  };
  const res = generateForwardPlan(makeOrder({ plannedSewingStartDate: '2026-11-15', lineId: 'line-1' }), cal, {
    existingPlans: [existingCard],
    lines: [sampleLine],
    referenceToday: '2026-11-01'
  });
  assert.ok(res.alerts.some(a => a.type === 'LINE_OVERLAP'), 'Overlap conflict warning emitted');
  assert.equal(res.feasibilityStatus, 'OVERLOADED');

  const loading = computeLineLoading({
    plans: [existingCard],
    lines: [sampleLine],
    calendar: cal,
    startDate: '2026-11-15',
    endDate: '2026-11-22'
  });
  assert.ok(loading.length > 0 && loading.some(l => l.date === '2026-11-16' && l.allocatedOrder.includes('PO-EXISTING')));
  console.log('PASS [6] Line already occupied -> LINE_OVERLAP conflict warning & OVERLOADED status');
}

// --------------------------------------------------------------------------
// TEST 7: Fabric unavailable -> material risk alert
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const order = makeOrder({
    plannedSewingStartDate: '2026-11-15',
    fabricReadyDate: '2026-11-18', // AFTER sewing start & cutting start!
    fabricInspected: false
  });
  const res = generateForwardPlan(order, cal, { lines: [sampleLine], referenceToday: '2026-11-01' });
  assert.ok(res.alerts.some(a => a.type === 'MATERIAL_RISK'), 'Material risk alert emitted');
  assert.equal(res.feasibilityStatus, 'AT_RISK');
  console.log('PASS [7] Fabric unavailable -> MATERIAL_RISK alert triggered');
}

// --------------------------------------------------------------------------
// TEST 8: Delivery date impossible -> red feasibility warning
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const impossibleForward = generateForwardPlan(
    makeOrder({
      orderQty: 15000, // 16 working days
      plannedSewingStartDate: '2026-11-15',
      plannedExFactoryDate: '2026-11-25' // Way too early!
    }),
    cal,
    { lines: [sampleLine], referenceToday: '2026-11-10' }
  );
  assert.ok(impossibleForward.alerts.some(a => a.type === 'DELIVERY_IMPOSSIBLE'), 'Forward delivery impossible alert');
  assert.equal(impossibleForward.feasibilityStatus, 'AT_RISK');

  const impossibleBackward = generateBackwardPlan(
    makeOrder({
      planningMode: 'BACKWARD',
      orderQty: 25000, // 27 working days
      plannedExFactoryDate: '2026-11-25' // Requires starting in Oct, before today Nov 10
    }),
    cal,
    { lines: [sampleLine], referenceToday: '2026-11-10' }
  );
  assert.ok(impossibleBackward.alerts.some(a => a.type === 'DELIVERY_IMPOSSIBLE'), 'Backward delivery impossible alert');
  assert.equal(impossibleBackward.feasibilityStatus, 'AT_RISK');
  console.log('PASS [8] Delivery date impossible -> DELIVERY_IMPOSSIBLE warning in Forward & Backward modes');
}

// --------------------------------------------------------------------------
// TEST 9: Completed T&A milestone -> actual date preserved on recalculation
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const completedMilestone: TNAMilestone = {
    id: 'tna-keep-1',
    orderNo: 'PO-9001',
    activity: 'Fabric Booking',
    plannedStartDate: '2026-10-15',
    plannedEndDate: '2026-10-15',
    actualStartDate: '2026-10-14',
    actualEndDate: '2026-10-16',
    responsibleDepartment: 'Procurement',
    status: 'COMPLETED',
    varianceDays: 1
  };
  const res = generateForwardPlan(
    makeOrder({
      plannedSewingStartDate: '2026-11-22', // Shifted sewing start!
      existingMilestones: [completedMilestone]
    }),
    cal,
    { lines: [sampleLine], referenceToday: '2026-11-10' }
  );
  const fb = res.tnaMilestones.find(m => m.activity === 'Fabric Booking')!;
  assert.equal(res.tnaMilestones.length, 19, 'No duplicate milestones created');
  assert.equal(fb.status, 'COMPLETED', 'Completed status preserved');
  assert.equal(fb.actualStartDate, '2026-10-14', 'Actual start date preserved');
  assert.equal(fb.actualEndDate, '2026-10-16', 'Actual end date preserved');
  console.log('PASS [9] Completed T&A milestone -> actual dates & COMPLETED history preserved without duplicates');
}

// --------------------------------------------------------------------------
// TEST 10: Order quantity changes -> production schedule recalculated
// --------------------------------------------------------------------------
{
  const cal = makeBaseCalendar('2026-10-01', 120);
  const resSmall = generateForwardPlan(makeOrder({ orderQty: 2880 }), cal, { referenceToday: '2026-11-01' }); // 3 days
  const resLarge = generateForwardPlan(makeOrder({ orderQty: 9600 }), cal, { referenceToday: '2026-11-01' }); // 10 days
  assert.equal(resSmall.requiredWorkingDays, 3);
  assert.equal(resLarge.requiredWorkingDays, 10);
  assert.ok(resLarge.sewingEndDate! > resSmall.sewingEndDate!);
  assert.equal(resLarge.cuttingPlan?.totalCuttingQty, 9600);
  console.log('PASS [10] Order quantity changes -> sewing, cutting & T&A schedule recalculated');
}

console.log('\nALL 11 PRODUCTION PLANNING ENGINE TESTS PASSED SUCCESSFULLY!');
