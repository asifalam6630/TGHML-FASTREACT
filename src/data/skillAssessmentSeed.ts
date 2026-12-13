/**
 * Default Rules, Dual-Code Operation Library (Turag + GSD), and Realistic Seed Data
 * tied directly to actual Turag Sewing Operators from the attached HR CSV.
 */

import {
  DailyOperatorProductionDhuEntry,
  OperationLibraryItem,
  OperatorAssessmentDecision,
  QuarterlyAttendanceBehavioralRecord,
  SkillAssessmentPersistedData,
  SkillMatrixSettings
} from '../types/skillAssessment';
import {
  calculateDailyTargetAndEfficiency,
  calculateDhuAndQualityAccuracy
} from '../calc/skillAssessmentEngine';

const NOW_ISO = new Date().toISOString();

export const DEFAULT_SKILL_MATRIX_SETTINGS: SkillMatrixSettings = {
  weights: {
    targetEfficiencyPct: 60,
    qualityAccuracyPct: 20,
    serviceLengthPct: 5,
    attendancePct: 10,
    behavioralPct: 5
  },
  defaultWorkingMinutesPerDay: 480,
  dhuScoringMode: 'bracket',
  dhuPenaltyMultiplier: 8,
  yearlyAggregationMode: 'average_active_quarters',
  quarterCutoffMonthDay: {
    Q1: '03-31',
    Q2: '06-30',
    Q3: '09-30',
    Q4: '12-31'
  },
  processLevelRules: [
    {
      level: 'Basic',
      shortCode: 'L1-BSC',
      weightFactor: 1.0,
      minSkillPct: 70,
      targetEfficiencyPct: 80,
      maxAllowedDhuPct: 4.0,
      gradePoints: 70
    },
    {
      level: 'Semi-Critical',
      shortCode: 'L2-SEM',
      weightFactor: 1.25,
      minSkillPct: 75,
      targetEfficiencyPct: 78,
      maxAllowedDhuPct: 3.0,
      gradePoints: 80
    },
    {
      level: 'Critical',
      shortCode: 'L3-CRT',
      weightFactor: 1.5,
      minSkillPct: 80,
      targetEfficiencyPct: 75,
      maxAllowedDhuPct: 2.0,
      gradePoints: 90
    },
    {
      level: 'Super-Critical',
      shortCode: 'L4-SUP',
      weightFactor: 2.0,
      minSkillPct: 85,
      targetEfficiencyPct: 72,
      maxAllowedDhuPct: 1.5,
      gradePoints: 100
    }
  ],
  gradeMarkingRules: [
    {
      grade: 'A+',
      label: 'Grade A+ (Master / Multi-Skill Trainer)',
      minScore: 88,
      maxScore: 100,
      minEfficiencyPct: 85,
      maxDhuPct: 1.5,
      minProcessCount: 3,
      minCriticalProcessCount: 1,
      eligibleDesignation: 'Sr. Sewing M/C. Operator (A+)',
      recommendation: 'Promote to Multi-Skill Trainer / Top Grade',
      incrementBand: '12% - 15% Merit Increment'
    },
    {
      grade: 'A',
      label: 'Grade A (Senior Operator)',
      minScore: 78,
      maxScore: 87.99,
      minEfficiencyPct: 75,
      maxDhuPct: 2.5,
      minProcessCount: 2,
      minCriticalProcessCount: 1,
      eligibleDesignation: 'Sewing M/C. Operator (Grade A)',
      recommendation: 'Upgrade to Grade A & Critical Operations',
      incrementBand: '9% - 11% Increment'
    },
    {
      grade: 'B',
      label: 'Grade B (Standard Operator)',
      minScore: 66,
      maxScore: 77.99,
      minEfficiencyPct: 65,
      maxDhuPct: 4.0,
      minProcessCount: 1,
      minCriticalProcessCount: 0,
      eligibleDesignation: 'Sewing M/C. Operator (Grade B)',
      recommendation: 'Retain Grade B / Cross-Train on Critical Process',
      incrementBand: '6% - 8% Standard Increment'
    },
    {
      grade: 'C',
      label: 'Grade C (Junior Operator)',
      minScore: 52,
      maxScore: 65.99,
      minEfficiencyPct: 52,
      maxDhuPct: 6.0,
      minProcessCount: 1,
      minCriticalProcessCount: 0,
      eligibleDesignation: 'Jr. S. M/c Operator (Grade C)',
      recommendation: 'Targeted Speed & Quality Coaching Required',
      incrementBand: '4% - 5% Base Increment'
    },
    {
      grade: 'D',
      label: 'Grade D (Helper / Trainee)',
      minScore: 0,
      maxScore: 51.99,
      minEfficiencyPct: 0,
      maxDhuPct: 100,
      minProcessCount: 0,
      minCriticalProcessCount: 0,
      eligibleDesignation: 'Asst. S. Operator / Trainee',
      recommendation: 'Enroll in Basic Sewing Training Center',
      incrementBand: 'Probation / Statutory Minimum'
    }
  ],
  serviceBrackets: [
    { id: 'srv-1', label: '0 - 6 Months', minMonths: 0, maxMonths: 6, scorePct: 40 },
    { id: 'srv-2', label: '7 - 12 Months', minMonths: 7, maxMonths: 12, scorePct: 55 },
    { id: 'srv-3', label: '1 - 2 Years', minMonths: 13, maxMonths: 24, scorePct: 70 },
    { id: 'srv-4', label: '2 - 4 Years', minMonths: 25, maxMonths: 48, scorePct: 85 },
    { id: 'srv-5', label: '4+ Years', minMonths: 49, maxMonths: null, scorePct: 100 }
  ],
  dhuBrackets: [
    { id: 'dhu-1', label: '0.0% - 1.0% DHU (Zero-Defect Tier)', maxDhuPct: 1.0, qualityAccuracyPct: 100 },
    { id: 'dhu-2', label: '1.01% - 2.0% DHU (Excellent)', maxDhuPct: 2.0, qualityAccuracyPct: 92 },
    { id: 'dhu-3', label: '2.01% - 3.5% DHU (Acceptable)', maxDhuPct: 3.5, qualityAccuracyPct: 82 },
    { id: 'dhu-4', label: '3.51% - 5.0% DHU (Warning)', maxDhuPct: 5.0, qualityAccuracyPct: 68 },
    { id: 'dhu-5', label: '5.01% - 8.0% DHU (Rework Alert)', maxDhuPct: 8.0, qualityAccuracyPct: 50 },
    { id: 'dhu-6', label: '> 8.0% DHU (Critical Defect)', maxDhuPct: null, qualityAccuracyPct: 30 }
  ],
  attendanceBrackets: [
    { id: 'att-1', label: '98% - 100% Attendance', minAttendancePct: 98, scorePct: 100 },
    { id: 'att-2', label: '95% - 97.9% Attendance', minAttendancePct: 95, scorePct: 92 },
    { id: 'att-3', label: '90% - 94.9% Attendance', minAttendancePct: 90, scorePct: 82 },
    { id: 'att-4', label: '85% - 89.9% Attendance', minAttendancePct: 85, scorePct: 68 },
    { id: 'att-5', label: 'Below 85% Attendance', minAttendancePct: 0, scorePct: 45 }
  ],
  behaviourMaxMarks: 5,
  behaviourRatingRules: [
    {
      id: 'beh-1',
      rating: 'Excellent',
      marks: 5,
      guideline: 'Role model; follows SOP, helps line'
    },
    {
      id: 'beh-2',
      rating: 'Very Good',
      marks: 4,
      guideline: 'Consistently disciplined & cooperative'
    },
    {
      id: 'beh-3',
      rating: 'Good',
      marks: 3,
      guideline: 'Meets expectations'
    },
    {
      id: 'beh-4',
      rating: 'Average',
      marks: 2,
      guideline: 'Needs reminders / coaching'
    },
    {
      id: 'beh-5',
      rating: 'Poor',
      marks: 0,
      guideline: 'Repeated misconduct or warnings'
    }
  ],
  updatedBy: 'IE Admin',
  updatedAt: NOW_ISO
};

export const SEED_OPERATION_LIBRARY: OperationLibraryItem[] = [
  {
    id: 'opl-01',
    turagCode: 'TRG-KN-001',
    gsdCode: 'GSD-4OL-101',
    operationName: 'Shoulder Join with Mobilon Tape',
    machineType: '4OL (4-Thread Overlock)',
    smv: 0.42,
    processLevel: 'Semi-Critical',
    processWeightFactor: 1.25,
    targetSkillPct: 78,
    garmentCategory: 'Knit Tops / T-Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-02',
    turagCode: 'TRG-KN-002',
    gsdCode: 'GSD-4OL-104',
    operationName: 'Neck Rib Attach Round (All-Around)',
    machineType: '4OL (4-Thread Overlock)',
    smv: 0.58,
    processLevel: 'Critical',
    processWeightFactor: 1.5,
    targetSkillPct: 82,
    garmentCategory: 'Knit Tops / T-Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-03',
    turagCode: 'TRG-KN-003',
    gsdCode: 'GSD-SNLS-112',
    operationName: 'Back Neck Tape Attach & Top Stitch',
    machineType: 'SNLS (Single Needle Lockstitch)',
    smv: 0.68,
    processLevel: 'Critical',
    processWeightFactor: 1.5,
    targetSkillPct: 82,
    garmentCategory: 'Knit Tops / T-Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-04',
    turagCode: 'TRG-KN-004',
    gsdCode: 'GSD-4OL-118',
    operationName: 'Sleeve Attach to Armhole',
    machineType: '4OL (4-Thread Overlock)',
    smv: 0.64,
    processLevel: 'Critical',
    processWeightFactor: 1.5,
    targetSkillPct: 80,
    garmentCategory: 'Knit Tops / T-Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-05',
    turagCode: 'TRG-KN-005',
    gsdCode: 'GSD-4OL-125',
    operationName: 'Side Seam Close with Care Label Insert',
    machineType: '4OL (4-Thread Overlock)',
    smv: 0.72,
    processLevel: 'Semi-Critical',
    processWeightFactor: 1.25,
    targetSkillPct: 78,
    garmentCategory: 'Knit Tops / T-Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-06',
    turagCode: 'TRG-KN-006',
    gsdCode: 'GSD-FL-130',
    operationName: 'Sleeve Hem Fold & Coverstitch',
    machineType: 'FL (Flatlock Cylinder Bed)',
    smv: 0.48,
    processLevel: 'Semi-Critical',
    processWeightFactor: 1.25,
    targetSkillPct: 76,
    garmentCategory: 'Knit Tops / T-Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-07',
    turagCode: 'TRG-KN-007',
    gsdCode: 'GSD-FL-134',
    operationName: 'Bottom Hem Fold & Coverstitch',
    machineType: 'FL (Flatlock Flat Bed)',
    smv: 0.52,
    processLevel: 'Semi-Critical',
    processWeightFactor: 1.25,
    targetSkillPct: 78,
    garmentCategory: 'Knit Tops / T-Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-08',
    turagCode: 'TRG-PL-008',
    gsdCode: 'GSD-SNLS-205',
    operationName: 'Polo Placket Attach & Box Tack',
    machineType: 'SNLS (Single Needle Lockstitch)',
    smv: 1.25,
    processLevel: 'Super-Critical',
    processWeightFactor: 2.0,
    targetSkillPct: 88,
    garmentCategory: 'Polo Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-09',
    turagCode: 'TRG-PL-009',
    gsdCode: 'GSD-SNLS-210',
    operationName: 'Polo Collar Attach & Close',
    machineType: 'SNLS (Single Needle Lockstitch)',
    smv: 1.05,
    processLevel: 'Super-Critical',
    processWeightFactor: 2.0,
    targetSkillPct: 86,
    garmentCategory: 'Polo Shirt',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-10',
    turagCode: 'TRG-IN-010',
    gsdCode: 'GSD-SNLS-301',
    operationName: 'Waist Label Attach & Top Stitch (10 cm)',
    machineType: 'SNLS (Single Needle Lockstitch)',
    smv: 0.36,
    processLevel: 'Basic',
    processWeightFactor: 1.0,
    targetSkillPct: 72,
    garmentCategory: 'Intimates / Trouser',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-11',
    turagCode: 'TRG-IN-011',
    gsdCode: 'GSD-ELB-308',
    operationName: 'Leg Binding with Elastic (Close) 60cm*2',
    machineType: 'FLBI (Flatlock Elastic Binder)',
    smv: 0.94,
    processLevel: 'Super-Critical',
    processWeightFactor: 2.0,
    targetSkillPct: 86,
    garmentCategory: 'Intimates / Trouser',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-12',
    turagCode: 'TRG-IN-012',
    gsdCode: 'GSD-ZZ-314',
    operationName: 'Picot Elastic Waistband Join & Zigzag',
    machineType: 'ZZ (3-Step Zigzag)',
    smv: 0.78,
    processLevel: 'Critical',
    processWeightFactor: 1.5,
    targetSkillPct: 82,
    garmentCategory: 'Intimates / Trouser',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-13',
    turagCode: 'TRG-BT-013',
    gsdCode: 'GSD-KNS-401',
    operationName: 'Waistband Multi-Needle Kansai Elastic',
    machineType: 'KANSAI (4-Needle Waistband)',
    smv: 0.85,
    processLevel: 'Critical',
    processWeightFactor: 1.5,
    targetSkillPct: 82,
    garmentCategory: 'Bottoms / Jogger',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-14',
    turagCode: 'TRG-BT-014',
    gsdCode: 'GSD-SNLS-408',
    operationName: 'Welt / Side Pocket Bag Attach & Top Stitch',
    machineType: 'SNLS (Single Needle Lockstitch)',
    smv: 1.15,
    processLevel: 'Super-Critical',
    processWeightFactor: 2.0,
    targetSkillPct: 86,
    garmentCategory: 'Bottoms / Jogger',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-15',
    turagCode: 'TRG-BT-015',
    gsdCode: 'GSD-BTK-415',
    operationName: 'Pocket Corner & Fly Bartack',
    machineType: 'BARTACK (Electronic Bartack)',
    smv: 0.32,
    processLevel: 'Basic',
    processWeightFactor: 1.0,
    targetSkillPct: 75,
    garmentCategory: 'Bottoms / Jogger',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-16',
    turagCode: 'TRG-HD-016',
    gsdCode: 'GSD-SNLS-502',
    operationName: 'Zipper Attach Center Front (Hoodie)',
    machineType: 'SNLS (Single Needle Lockstitch)',
    smv: 1.48,
    processLevel: 'Super-Critical',
    processWeightFactor: 2.0,
    targetSkillPct: 88,
    garmentCategory: 'Fleece / Hoodie',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-17',
    turagCode: 'TRG-HD-017',
    gsdCode: 'GSD-5OL-509',
    operationName: 'Kangaroo Pocket Attach & Hem',
    machineType: 'SNLS + 4OL',
    smv: 0.92,
    processLevel: 'Critical',
    processWeightFactor: 1.5,
    targetSkillPct: 80,
    garmentCategory: 'Fleece / Hoodie',
    active: true,
    updatedAt: NOW_ISO
  },
  {
    id: 'opl-18',
    turagCode: 'TRG-GN-018',
    gsdCode: 'GSD-MAN-601',
    operationName: 'Thread Trimming, Match Pairing & Inline Prep',
    machineType: 'MANUAL',
    smv: 0.28,
    processLevel: 'Basic',
    processWeightFactor: 1.0,
    targetSkillPct: 70,
    garmentCategory: 'General / Helper',
    active: true,
    updatedAt: NOW_ISO
  }
];

function makeSeedDailyEntry(
  id: string,
  date: string,
  year: number,
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4',
  line: string,
  empId: string,
  empName: string,
  op: OperationLibraryItem,
  actualQty: number,
  checkedQty: number,
  defectCount: number
): DailyOperatorProductionDhuEntry {
  const workingMinutes = 480;
  const { targetQty, efficiencyPct } = calculateDailyTargetAndEfficiency(
    op.smv,
    workingMinutes,
    actualQty
  );
  const { dhuPct, qualityAccuracyPct } = calculateDhuAndQualityAccuracy(
    checkedQty,
    defectCount,
    null,
    DEFAULT_SKILL_MATRIX_SETTINGS
  );

  return {
    id,
    date,
    year,
    quarter,
    line,
    empId,
    empName,
    operationId: op.id,
    turagCode: op.turagCode,
    gsdCode: op.gsdCode,
    operationName: op.operationName,
    processLevel: op.processLevel,
    smv: op.smv,
    workingMinutes,
    targetQty,
    actualQty,
    efficiencyPct,
    checkedQty,
    defectCount,
    dhuPct,
    qualityAccuracyPct,
    enteredBy: 'IT Data Entry',
    updatedAt: NOW_ISO
  };
}

/**
 * Generates realistic multi-quarter daily production & DHU records for real Sewing operators
 * from Line 01 & Line 02 of the attached Turag CSV so Q1–Q4 & Yearly Rating work out of the box.
 */
function buildSeedDailyAndQuarterlyData(): {
  dailyEntries: DailyOperatorProductionDhuEntry[];
  quarterlyRecords: QuarterlyAttendanceBehavioralRecord[];
  decisions: OperatorAssessmentDecision[];
} {
  const year = new Date().getFullYear();
  const opById = new Map(SEED_OPERATION_LIBRARY.map(o => [o.id, o]));

  const sampleOperators: Array<{
    empId: string;
    empName: string;
    line: string;
    ops: string[];
    effRange: [number, number]; // ratio of target
    defectRate: number; // fraction e.g. 0.01 = 1% DHU
    attPct: number;
    behBase: number;
  }> = [
    {
      empId: 'TGSO010152',
      empName: 'Most. Monija',
      line: 'Line 01',
      ops: ['opl-02', 'opl-08', 'opl-04'],
      effRange: [0.89, 0.95],
      defectRate: 0.008,
      attPct: 98.5,
      behBase: 94
    },
    {
      empId: 'TGSO010155',
      empName: 'Most. Khaleda Khatun',
      line: 'Line 01',
      ops: ['opl-03', 'opl-11', 'opl-02'],
      effRange: [0.84, 0.91],
      defectRate: 0.014,
      attPct: 96.8,
      behBase: 90
    },
    {
      empId: 'TGSO010202',
      empName: 'Most. Lovely Akter',
      line: 'Line 01',
      ops: ['opl-04', 'opl-05', 'opl-07'],
      effRange: [0.78, 0.85],
      defectRate: 0.019,
      attPct: 95.5,
      behBase: 88
    },
    {
      empId: 'TGSO010222',
      empName: 'Most. Nasima',
      line: 'Line 01',
      ops: ['opl-01', 'opl-06'],
      effRange: [0.72, 0.79],
      defectRate: 0.026,
      attPct: 93.2,
      behBase: 84
    },
    {
      empId: 'TGSO010276',
      empName: 'Md. Milton Hossain',
      line: 'Line 01',
      ops: ['opl-09', 'opl-14', 'opl-03'],
      effRange: [0.86, 0.93],
      defectRate: 0.011,
      attPct: 97.4,
      behBase: 92
    },
    {
      empId: 'TGSO010339',
      empName: 'Most. Sanjida Begum',
      line: 'Line 01',
      ops: ['opl-01', 'opl-10'],
      effRange: [0.61, 0.69],
      defectRate: 0.038,
      attPct: 91.0,
      behBase: 80
    },
    {
      empId: 'TGSO010351',
      empName: 'Most.Bobita Begum',
      line: 'Line 01',
      ops: ['opl-05', 'opl-07', 'opl-02'],
      effRange: [0.79, 0.86],
      defectRate: 0.018,
      attPct: 96.0,
      behBase: 87
    },
    {
      empId: 'TGSO010353',
      empName: 'Most. Shapla Begum',
      line: 'Line 01',
      ops: ['opl-12', 'opl-11'],
      effRange: [0.75, 0.82],
      defectRate: 0.022,
      attPct: 94.5,
      behBase: 85
    },
    {
      empId: 'TGSO010371',
      empName: 'Most. Sabnur',
      line: 'Line 01',
      ops: ['opl-06', 'opl-07'],
      effRange: [0.68, 0.75],
      defectRate: 0.031,
      attPct: 92.4,
      behBase: 82
    },
    {
      empId: 'TGSO010375',
      empName: 'Most. Lipi Begum',
      line: 'Line 01',
      ops: ['opl-10', 'opl-15'],
      effRange: [0.56, 0.64],
      defectRate: 0.044,
      attPct: 88.5,
      behBase: 76
    },
    {
      empId: 'TGSH010277',
      empName: 'Most. Jannati Khatun',
      line: 'Line 01',
      ops: ['opl-18'],
      effRange: [0.46, 0.55],
      defectRate: 0.052,
      attPct: 86.0,
      behBase: 74
    },
    {
      empId: 'TGSO010396',
      empName: 'Md. Motaleb Hosen',
      line: 'Line 01',
      ops: ['opl-13', 'opl-16', 'opl-04'],
      effRange: [0.83, 0.90],
      defectRate: 0.015,
      attPct: 97.0,
      behBase: 90
    }
  ];

  const quarterDates: Array<{ q: 'Q1' | 'Q2' | 'Q3' | 'Q4'; dates: string[] }> = [
    { q: 'Q1', dates: [`${year}-02-12`, `${year}-03-18`] },
    { q: 'Q2', dates: [`${year}-05-14`, `${year}-06-19`] },
    { q: 'Q3', dates: [`${year}-08-11`, `${year}-09-16`] },
    { q: 'Q4', dates: [`${year}-11-10`, `${year}-12-08`] }
  ];

  const dailyEntries: DailyOperatorProductionDhuEntry[] = [];
  const quarterlyRecords: QuarterlyAttendanceBehavioralRecord[] = [];
  let seq = 1;

  for (const sop of sampleOperators) {
    quarterDates.forEach((qd, qIdx) => {
      // Slight quarter-over-quarter improvement trend
      const qBoost = qIdx * 0.015;
      qd.dates.forEach((dt, dIdx) => {
        const opId = sop.ops[(qIdx + dIdx) % sop.ops.length];
        const op = opById.get(opId) || SEED_OPERATION_LIBRARY[0];
        const target = Math.round(480 / op.smv);
        const effFactor = Math.min(
          1.05,
          sop.effRange[0] + ((sop.effRange[1] - sop.effRange[0]) * ((dIdx + 1) / 2)) + qBoost
        );
        const actualQty = Math.round(target * effFactor);
        const checkedQty = Math.min(actualQty, 200);
        const defectCount = Math.max(0, Math.round(checkedQty * Math.max(0.004, sop.defectRate - qIdx * 0.001)));

        dailyEntries.push(
          makeSeedDailyEntry(
            `dpe-seed-${seq++}`,
            dt,
            year,
            qd.q,
            sop.line,
            sop.empId,
            sop.empName,
            op,
            actualQty,
            checkedQty,
            defectCount
          )
        );
      });

      const workingDays = 76;
      const attPct = Math.min(100, Math.max(75, Math.round((sop.attPct + (qIdx - 1.5) * 0.6) * 10) / 10));
      const presentDays = Math.round((workingDays * attPct) / 100);
      const leaveDays = Math.min(2, workingDays - presentDays);
      const absentDays = Math.max(0, workingDays - presentDays - leaveDays);

      const behRule =
        sop.behBase >= 92
          ? DEFAULT_SKILL_MATRIX_SETTINGS.behaviourRatingRules[0] // Excellent (5)
          : sop.behBase >= 85
            ? DEFAULT_SKILL_MATRIX_SETTINGS.behaviourRatingRules[1] // Very Good (4)
            : sop.behBase >= 78
              ? DEFAULT_SKILL_MATRIX_SETTINGS.behaviourRatingRules[2] // Good (3)
              : DEFAULT_SKILL_MATRIX_SETTINGS.behaviourRatingRules[3]; // Average (2)
      const behScorePct = Math.round((behRule.marks / DEFAULT_SKILL_MATRIX_SETTINGS.behaviourMaxMarks) * 10000) / 100;

      quarterlyRecords.push({
        id: `${year}_${qd.q}_${sop.empId}`,
        year,
        quarter: qd.q,
        empId: sop.empId,
        line: sop.line,
        workingDays,
        presentDays,
        leaveDays,
        absentDays,
        attendancePct: Math.round((presentDays / workingDays) * 10000) / 100,
        payrollSource: `Turag Payroll ${qd.q} ${year}`,
        behaviourRating: behRule.rating,
        behaviourMarks: behRule.marks,
        disciplineScore: behScorePct,
        teamworkScore: behScorePct,
        safety5sScore: behScorePct,
        attitudeScore: behScorePct,
        behavioralScorePct: behScorePct,
        remarks: behRule.guideline,
        updatedBy: 'HR / IE Review',
        updatedAt: NOW_ISO
      });
    });
  }

  const decisions: OperatorAssessmentDecision[] = [
    {
      id: `${year}_YEAR_TGSO010152`,
      year,
      scope: 'YEAR',
      empId: 'TGSO010152',
      status: 'Approved - Promote',
      approvedGrade: 'A+',
      decisionBy: 'Production & IE Manager',
      decisionDate: `${year}-12-12`,
      remarks: 'Consistent 90%+ efficiency and <1% DHU across all 4 quarters on Critical/Super-Critical processes.'
    },
    {
      id: `${year}_YEAR_TGSO010276`,
      year,
      scope: 'YEAR',
      empId: 'TGSO010276',
      status: 'Approved - Upgrade',
      approvedGrade: 'A',
      decisionBy: 'Production & IE Manager',
      decisionDate: `${year}-12-12`,
      remarks: 'Strong multi-skill mastery on collar & pocket operations.'
    }
  ];

  return { dailyEntries, quarterlyRecords, decisions };
}

export function createInitialSkillAssessmentData(): SkillAssessmentPersistedData {
  const { dailyEntries, quarterlyRecords, decisions } = buildSeedDailyAndQuarterlyData();
  // Derive baseline Process & Machine Expertise profiles for seeded Line 01 operators
  const operatorExpertise: SkillAssessmentPersistedData['operatorExpertise'] = {};
  const opById = new Map(SEED_OPERATION_LIBRARY.map(o => [o.id, o]));
  dailyEntries.forEach(entry => {
    const op = opById.get(entry.operationId);
    if (!op) return;
    if (!operatorExpertise[entry.empId]) {
      operatorExpertise[entry.empId] = {
        empId: entry.empId,
        skilledProcesses: [],
        machineExpertise: [],
        updatedBy: 'IE Seed',
        updatedAt: NOW_ISO
      };
    }
    const prof = operatorExpertise[entry.empId];
    if (!prof.skilledProcesses.some(p => p.operationId === op.id)) {
      const skillPct = Math.min(100, Math.max(60, Math.round(entry.efficiencyPct)));
      prof.skilledProcesses.push({
        operationId: op.id,
        turagCode: op.turagCode,
        gsdCode: op.gsdCode,
        operationName: op.operationName,
        machineType: op.machineType,
        processLevel: op.processLevel,
        skillPct,
        expertiseLevel: skillPct >= 88 ? 'Trainer' : skillPct >= 78 ? 'Expert' : skillPct >= 65 ? 'Skilled' : 'Trainee',
        certifiedDate: entry.date
      });
    }
    const mcShort = op.machineType.split(' ')[0].trim();
    if (mcShort && !prof.machineExpertise.some(m => m.machineCode === mcShort)) {
      prof.machineExpertise.push({
        machineCode: mcShort,
        expertiseLevel: entry.efficiencyPct >= 80 ? 'Expert' : 'Skilled'
      });
    }
  });

  return {
    version: 1,
    settings: DEFAULT_SKILL_MATRIX_SETTINGS,
    operationLibrary: SEED_OPERATION_LIBRARY,
    customEmployees: [],
    employeeGradeOverrides: {},
    dailyEntries,
    quarterlyRecords,
    decisions,
    operatorExpertise
  };
}
