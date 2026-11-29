/**
 * Seed Data for Operator Skill Matrix, Learning Curve Configuration,
 * Training History & Sample Daily Production Performance.
 * Turag Garments & Hosiery Mills Ltd. — Operation Bulletin ERP
 */

import {
  DailyProductionEntry,
  LearningCurveConfig,
  OperatorMaster,
  OperatorSkillAssessment,
  SkillAssessmentHistoryEntry,
  SkillLevel,
  TrainingRecord
} from '../types/ieCad';

const SEED_TS = '2026-11-29T08:00:00.000Z';
const STAMP = {
  createdBy: 'Ashik (IE)',
  updatedBy: 'Ashik (IE)',
  createdAt: SEED_TS,
  updatedAt: SEED_TS
};

export const DEFAULT_LEARNING_CURVE_CONFIG: LearningCurveConfig = {
  defaultModelType: 'linear',
  workingMinutesPerDay: 480,
  historicalCalibrationWeight: 0.3,
  lineInitialEfficiencyPct: 40,
  lineTargetEfficiencyPct: 75,
  lineLearningDurationDays: 8,
  profiles: [
    {
      id: 'prof-basic',
      name: 'Basic Operation Profile',
      complexity: 'Basic',
      modelType: 'linear',
      initialEfficiencyPct: 55,
      targetEfficiencyPct: 85,
      learningDurationDays: 4,
      nonLinearExponent: 0.65,
      description: 'Simple straight seams, label tacking, and manual trim operations'
    },
    {
      id: 'prof-semi',
      name: 'Semi-Critical Operation Profile',
      complexity: 'Semi-Critical',
      modelType: 'linear',
      initialEfficiencyPct: 48,
      targetEfficiencyPct: 80,
      learningDurationDays: 6,
      nonLinearExponent: 0.68,
      description: 'Standard overlock, hem folding, and open binding operations'
    },
    {
      id: 'prof-moderate',
      name: 'Moderate Operation Profile',
      complexity: 'Moderate',
      modelType: 'linear',
      initialEfficiencyPct: 42,
      targetEfficiencyPct: 75,
      learningDurationDays: 8,
      nonLinearExponent: 0.7,
      description: 'Elasticated leg/waist binding, neck rib attach, and curve joining'
    },
    {
      id: 'prof-complex',
      name: 'Complex / Critical Operation Profile',
      complexity: 'Complex',
      modelType: 'linear',
      initialEfficiencyPct: 35,
      targetEfficiencyPct: 72,
      learningDurationDays: 10,
      nonLinearExponent: 0.75,
      description: 'Close elastic binding, multi-layer placket/gusset, and high-tolerance seams'
    }
  ],
  skillAdjustmentRules: [
    {
      id: 'rule-plus2',
      gapDelta: 2,
      label: '+2 Levels Above Required (Expert Fast-Track)',
      durationMultiplier: 0.6,
      initialEffDeltaPct: 12,
      flagForTraining: false,
      recommendReassignment: false
    },
    {
      id: 'rule-plus1',
      gapDelta: 1,
      label: '+1 Level Above Required (Accelerated Ramp)',
      durationMultiplier: 0.75,
      initialEffDeltaPct: 8,
      flagForTraining: false,
      recommendReassignment: false
    },
    {
      id: 'rule-match',
      gapDelta: 0,
      label: 'Exact Skill Match (Standard Learning Profile)',
      durationMultiplier: 1.0,
      initialEffDeltaPct: 0,
      flagForTraining: false,
      recommendReassignment: false
    },
    {
      id: 'rule-minus1',
      gapDelta: -1,
      label: '1 Level Below Required (Extended Ramp + Coaching)',
      durationMultiplier: 1.35,
      initialEffDeltaPct: -8,
      flagForTraining: true,
      recommendReassignment: false
    },
    {
      id: 'rule-minus2',
      gapDelta: -2,
      label: '2 Levels Below Required (Training / Reassignment Alert)',
      durationMultiplier: 1.7,
      initialEffDeltaPct: -15,
      flagForTraining: true,
      recommendReassignment: true
    },
    {
      id: 'rule-minus3',
      gapDelta: -3,
      label: '3+ Levels Below Required (Critical Shortage — Reassign)',
      durationMultiplier: 2.0,
      initialEffDeltaPct: -20,
      flagForTraining: true,
      recommendReassignment: true
    }
  ]
};

export const SEED_OPERATORS: OperatorMaster[] = [
  {
    id: 'opm-001',
    operatorId: 'OP-001',
    name: 'Mst. Rahima Akter',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 01',
    designation: 'Sr. Sewing Operator',
    joiningDate: '2021-03-14',
    machineSpecializations: ['SNLS', 'SNCH', 'PICOT'],
    historicalEfficiencyPct: 82,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-002',
    operatorId: 'OP-002',
    name: 'Md. Karim Hossain',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 01',
    designation: 'Sr. Sewing Operator',
    joiningDate: '2020-07-02',
    machineSpecializations: ['SNLS', 'OL4TH', 'FLBI'],
    historicalEfficiencyPct: 79,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-003',
    operatorId: 'OP-003',
    name: 'Mst. Sultana Begum',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 01',
    designation: 'Line Trainer / Expert',
    joiningDate: '2019-01-20',
    machineSpecializations: ['SNCH', 'SNLS', 'FLCB', 'OL3TH'],
    historicalEfficiencyPct: 88,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-004',
    operatorId: 'OP-004',
    name: 'Md. Nasir Uddin',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 01',
    designation: 'Sewing Operator',
    joiningDate: '2023-05-10',
    machineSpecializations: ['SNLS', 'PICOT'],
    historicalEfficiencyPct: 71,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-005',
    operatorId: 'OP-005',
    name: 'Mst. Farida Yasmin',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 01',
    designation: 'Sr. Sewing Operator',
    joiningDate: '2021-11-05',
    machineSpecializations: ['PICOT', 'SNLS', 'ZZ'],
    historicalEfficiencyPct: 78,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-006',
    operatorId: 'OP-006',
    name: 'Md. Hasan Mia',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 01',
    designation: 'Jr. Sewing Operator',
    joiningDate: '2025-04-01',
    machineSpecializations: ['SNLS', 'OL4TH'],
    historicalEfficiencyPct: 62,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-007',
    operatorId: 'OP-007',
    name: 'Mst. Taslima Khatun',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 02',
    designation: 'Sr. Sewing Operator',
    joiningDate: '2022-02-18',
    machineSpecializations: ['SNCH', 'SNLS', 'PICOT'],
    historicalEfficiencyPct: 77,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-008',
    operatorId: 'OP-008',
    name: 'Md. Jahangir Alam',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 02',
    designation: 'Sewing Operator',
    joiningDate: '2023-09-12',
    machineSpecializations: ['SNLS', 'BARTACK'],
    historicalEfficiencyPct: 73,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-009',
    operatorId: 'OP-009',
    name: 'Mst. Roksana Parvin',
    department: 'Sewing - Knit',
    sewingLine: 'Line 04',
    designation: 'Line Trainer / Expert',
    joiningDate: '2018-08-15',
    machineSpecializations: ['OL4TH', 'OL3TH', '4OL', '3OLRB', 'FLBI', '3FLBI'],
    historicalEfficiencyPct: 86,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-010',
    operatorId: 'OP-010',
    name: 'Md. Rubel Islam',
    department: 'Sewing - Knit',
    sewingLine: 'Line 04',
    designation: 'Sr. Sewing Operator',
    joiningDate: '2021-06-21',
    machineSpecializations: ['4OL', 'OL4TH', 'FLCB', '4FLFBRC'],
    historicalEfficiencyPct: 80,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-011',
    operatorId: 'OP-011',
    name: 'Mst. Sharmin Akter',
    department: 'Sewing - Knit',
    sewingLine: 'Line 04',
    designation: 'Sewing Operator',
    joiningDate: '2024-01-08',
    machineSpecializations: ['3OLRB', '3FLBI', 'FLCB'],
    historicalEfficiencyPct: 68,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-012',
    operatorId: 'OP-012',
    name: 'Md. Sohel Rana',
    department: 'Sewing - Knit',
    sewingLine: 'Line 04',
    designation: 'Trainee Operator',
    joiningDate: '2026-06-01',
    machineSpecializations: ['SNLS', 'MANUAL'],
    historicalEfficiencyPct: 48,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-013',
    operatorId: 'OP-013',
    name: 'Mst. Nasima Begum',
    department: 'Sewing - Knit',
    sewingLine: 'Line 06',
    designation: 'Sr. Sewing Operator',
    joiningDate: '2020-10-11',
    machineSpecializations: ['FLCB', '4FLFBRC', 'FLBI', 'SNLS'],
    historicalEfficiencyPct: 81,
    active: true,
    ...STAMP
  },
  {
    id: 'opm-014',
    operatorId: 'OP-014',
    name: 'Md. Liton Mia',
    department: 'Sewing - Finishing',
    sewingLine: 'Line 01',
    designation: 'Helper / Trainee',
    joiningDate: '2026-08-15',
    machineSpecializations: ['MANUAL', 'MANUSIT'],
    historicalEfficiencyPct: 52,
    active: true,
    ...STAMP
  }
];

interface SeedAssessmentTuple {
  opId: string;
  key: string;
  title: string;
  mc: string;
  level: SkillLevel;
  status?: 'Approved' | 'Pending';
}

const SEED_ASSESSMENT_ROWS: SeedAssessmentTuple[] = [
  // HANES Touser operations
  { opId: 'opm-001', key: 'LBL-010', title: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM', mc: 'SNLS', level: 'L5' },
  { opId: 'opm-001', key: 'LEG-060C', title: 'ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2', mc: 'SNLS', level: 'L4' },
  { opId: 'opm-001', key: 'LEG-060EL', title: 'ATTACH BINDING AT LEG WITH ELASTIC (LINING)-60 CM*2', mc: 'SNLS', level: 'L4' },
  { opId: 'opm-001', key: 'LEG-060OP', title: 'ATTACH BINDING AT LEG (OPEN)-60 CM*2', mc: 'PICOT', level: 'L4' },

  { opId: 'opm-002', key: 'LBL-010', title: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM', mc: 'SNLS', level: 'L4' },
  { opId: 'opm-002', key: 'LEG-060C', title: 'ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2', mc: 'SNLS', level: 'L4' },
  { opId: 'opm-002', key: 'LEG-060EL', title: 'ATTACH BINDING AT LEG WITH ELASTIC (LINING)-60 CM*2', mc: 'SNLS', level: 'L3' },
  { opId: 'opm-002', key: 'LEG-060OP', title: 'ATTACH BINDING AT LEG (OPEN)-60 CM*2', mc: 'PICOT', level: 'L3' },

  { opId: 'opm-003', key: 'LEG-060IO', title: 'ATTACH BINDING AT LEG (INSEAM OPEN)-60 CM*2', mc: 'SNCH', level: 'L5' },
  { opId: 'opm-003', key: 'LEG-060C', title: 'ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2', mc: 'SNLS', level: 'L5' },
  { opId: 'opm-003', key: 'LBL-010', title: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM', mc: 'SNLS', level: 'L5' },
  { opId: 'opm-003', key: 'LEG-060EL', title: 'ATTACH BINDING AT LEG WITH ELASTIC (LINING)-60 CM*2', mc: 'SNLS', level: 'L4' },

  { opId: 'opm-004', key: 'LEG-060EL', title: 'ATTACH BINDING AT LEG WITH ELASTIC (LINING)-60 CM*2', mc: 'SNLS', level: 'L3' },
  { opId: 'opm-004', key: 'LEG-060OP', title: 'ATTACH BINDING AT LEG (OPEN)-60 CM*2', mc: 'PICOT', level: 'L3' },
  { opId: 'opm-004', key: 'LBL-010', title: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM', mc: 'SNLS', level: 'L4' },

  { opId: 'opm-005', key: 'LEG-060OP', title: 'ATTACH BINDING AT LEG (OPEN)-60 CM*2', mc: 'PICOT', level: 'L5' },
  { opId: 'opm-005', key: 'LEG-060C', title: 'ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2', mc: 'SNLS', level: 'L3' },
  { opId: 'opm-005', key: 'LEG-060EL', title: 'ATTACH BINDING AT LEG WITH ELASTIC (LINING)-60 CM*2', mc: 'SNLS', level: 'L4' },

  { opId: 'opm-006', key: 'LEG-060C', title: 'ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2', mc: 'SNLS', level: 'L2' },
  { opId: 'opm-006', key: 'LBL-010', title: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM', mc: 'SNLS', level: 'L3' },
  { opId: 'opm-006', key: 'LEG-060EL', title: 'ATTACH BINDING AT LEG WITH ELASTIC (LINING)-60 CM*2', mc: 'SNLS', level: 'L2', status: 'Pending' },

  { opId: 'opm-007', key: 'LEG-060IO', title: 'ATTACH BINDING AT LEG (INSEAM OPEN)-60 CM*2', mc: 'SNCH', level: 'L4' },
  { opId: 'opm-007', key: 'LEG-060OP', title: 'ATTACH BINDING AT LEG (OPEN)-60 CM*2', mc: 'PICOT', level: 'L4' },
  { opId: 'opm-007', key: 'LBL-010', title: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM', mc: 'SNLS', level: 'L4' },

  { opId: 'opm-008', key: 'LEG-060OP', title: 'ATTACH BINDING AT LEG (OPEN)-60 CM*2', mc: 'SNLS', level: 'L3' },
  { opId: 'opm-008', key: 'LBL-010', title: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM', mc: 'SNLS', level: 'L4' },
  { opId: 'opm-008', key: 'LEG-060C', title: 'ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2', mc: 'SNLS', level: 'L3' },

  // H&M T-Shirt core knit operations (Shoulder Join, Neck Rib, Sleeve Attach, Side Seam, Bottom Hem)
  { opId: 'opm-009', key: 'SHD-030', title: 'JOIN SHOULDER WITH MOBILON TAPE -30 CM*2', mc: '4OL', level: 'L5' },
  { opId: 'opm-009', key: 'NCK-052', title: 'ATTACH NECK RIB ROUND -52 CM', mc: '3OLRB', level: 'L5' },
  { opId: 'opm-009', key: 'SLV-048', title: 'ATTACH SLEEVE TO ARMHOLE -48 CM*2', mc: '4OL', level: 'L4' },
  { opId: 'opm-009', key: 'SDM-065', title: 'CLOSE SIDE SEAM WITH CARE LABEL -65 CM*2', mc: '4OL', level: 'L5' },

  { opId: 'opm-010', key: 'SHD-030', title: 'JOIN SHOULDER WITH MOBILON TAPE -30 CM*2', mc: '4OL', level: 'L4' },
  { opId: 'opm-010', key: 'SLV-048', title: 'ATTACH SLEEVE TO ARMHOLE -48 CM*2', mc: '4OL', level: 'L5' },
  { opId: 'opm-010', key: 'SDM-065', title: 'CLOSE SIDE SEAM WITH CARE LABEL -65 CM*2', mc: '4OL', level: 'L4' },
  { opId: 'opm-010', key: 'HEM-090', title: 'BOTTOM HEM FOLD & STITCH -90 CM', mc: '4FLFBRC', level: 'L4' },

  { opId: 'opm-011', key: 'NCK-052', title: 'ATTACH NECK RIB ROUND -52 CM', mc: '3OLRB', level: 'L3' },
  { opId: 'opm-011', key: 'NCK-052B', title: 'BINDING NECK BACK TAPE -26 CM', mc: '3FLBI', level: 'L3' },
  { opId: 'opm-011', key: 'HEM-034', title: 'SLEEVE HEM FOLD & STITCH -34 CM*2', mc: 'FLCB', level: 'L4' },

  { opId: 'opm-012', key: 'SHD-030', title: 'JOIN SHOULDER WITH MOBILON TAPE -30 CM*2', mc: '4OL', level: 'L1' },
  { opId: 'opm-012', key: 'MAN-002', title: 'THREAD TRIMMING & INLINE CHECK', mc: 'MANUAL', level: 'L2' },

  { opId: 'opm-013', key: 'HEM-090', title: 'BOTTOM HEM FOLD & STITCH -90 CM', mc: '4FLFBRC', level: 'L5' },
  { opId: 'opm-013', key: 'HEM-034', title: 'SLEEVE HEM FOLD & STITCH -34 CM*2', mc: 'FLCB', level: 'L5' },
  { opId: 'opm-013', key: 'NCK-052B', title: 'BINDING NECK BACK TAPE -26 CM', mc: '3FLBI', level: 'L4' },

  { opId: 'opm-014', key: 'MAN-002', title: 'THREAD TRIMMING & INLINE CHECK', mc: 'MANUAL', level: 'L2' },
  { opId: 'opm-014', key: 'LBL-010', title: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM', mc: 'SNLS', level: 'L1', status: 'Pending' }
];

export const SEED_SKILL_ASSESSMENTS: OperatorSkillAssessment[] = SEED_ASSESSMENT_ROWS.map(
  (row, idx) => ({
    id: `ska-${idx + 1}`,
    operatorId: row.opId,
    operationKey: row.key,
    operationTitle: row.title,
    machineCode: row.mc,
    skillLevel: row.level,
    status: row.status || 'Approved',
    assessedBy: 'Ashik (IE)',
    assessedAt: SEED_TS,
    approvedBy: row.status === 'Pending' ? undefined : 'Chief IE Manager',
    approvedAt: row.status === 'Pending' ? undefined : SEED_TS,
    notes: 'Baseline IE skill certification audit',
    ...STAMP
  })
);

export const SEED_ASSESSMENT_HISTORY: SkillAssessmentHistoryEntry[] = [
  {
    id: 'skh-1',
    assessmentId: 'ska-1',
    operatorId: 'opm-001',
    operationKey: 'LBL-010',
    operationTitle: 'ATTACH AND TOP STITCH LABEL AT WAIST WITH MAKE MARK -10 CM',
    previousLevel: 'L4',
    newLevel: 'L5',
    status: 'Approved',
    actor: 'Chief IE Manager',
    timestamp: '2026-11-15T10:30:00.000Z',
    note: 'Promoted to Expert/Trainer after 3 consecutive months above 85% eff & zero rework'
  },
  {
    id: 'skh-2',
    assessmentId: 'ska-20',
    operatorId: 'opm-006',
    operationKey: 'LEG-060C',
    operationTitle: 'ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2',
    previousLevel: 'L1',
    newLevel: 'L2',
    status: 'Approved',
    actor: 'Ashik (IE)',
    timestamp: '2026-11-22T14:00:00.000Z',
    note: 'Completed 2-week elastic folder guided training'
  }
];

export const SEED_TRAINING_HISTORY: TrainingRecord[] = [
  {
    id: 'trn-1',
    operatorId: 'opm-006',
    operationKey: 'LEG-060C',
    operationTitle: 'ATTACH BINDING AT LEG WITH ELASTIC (CLOSE)-60 CM*2',
    currentLevel: 'L2',
    targetLevel: 'L3',
    trainerName: 'Mst. Sultana Begum (OP-003)',
    startDate: '2026-11-25',
    expectedEndDate: '2026-12-06',
    status: 'In Progress',
    remarks: 'Focus on elastic tension uniformity and needle-stop handling',
    ...STAMP
  },
  {
    id: 'trn-2',
    operatorId: 'opm-012',
    operationKey: 'SHD-030',
    operationTitle: 'JOIN SHOULDER WITH MOBILON TAPE -30 CM*2',
    currentLevel: 'L1',
    targetLevel: 'L3',
    trainerName: 'Mst. Roksana Parvin (OP-009)',
    startDate: '2026-11-28',
    expectedEndDate: '2026-12-10',
    status: 'Planned',
    remarks: 'Mobilon tape feeder alignment drill before H&M Line 04 feeding',
    ...STAMP
  }
];

/**
 * Sample Daily Production Performance logs for the HANES Touser sample bulletin (ob-hanes-v4)
 * Style SMV = 5.545 min, Manpower = 26, Working Minutes = 480.
 */
export const SEED_DAILY_PRODUCTION_LOGS: DailyProductionEntry[] = [
  {
    id: 'dpl-1',
    bulletinId: 'ob-hanes-v4',
    dayNumber: 1,
    date: '2026-12-02',
    manpower: 26,
    workingMinutes: 480,
    actualOutputPcs: 860, // Actual eff = (860 * 5.545) / (26 * 480) = 38.2%
    operationActuals: {
      'hns-op-1': { actualEfficiencyPct: 54, actualOutputPcs: 910, operatorId: 'opm-001' },
      'hns-op-2': { actualEfficiencyPct: 37, actualOutputPcs: 860, operatorId: 'opm-006' },
      'hns-op-3': { actualEfficiencyPct: 49, actualOutputPcs: 920, operatorId: 'opm-003' }
    },
    remarks: 'Day 1 style feeding & folder setup calibration',
    ...STAMP
  },
  {
    id: 'dpl-2',
    bulletinId: 'ob-hanes-v4',
    dayNumber: 2,
    date: '2026-12-03',
    manpower: 26,
    workingMinutes: 480,
    actualOutputPcs: 1020, // Actual eff = 45.3%
    operationActuals: {
      'hns-op-1': { actualEfficiencyPct: 62, actualOutputPcs: 1080, operatorId: 'opm-001' },
      'hns-op-2': { actualEfficiencyPct: 44, actualOutputPcs: 1020, operatorId: 'opm-006' },
      'hns-op-3': { actualEfficiencyPct: 56, actualOutputPcs: 1060, operatorId: 'opm-003' }
    },
    remarks: 'Improved elastic leg binding rhythm',
    ...STAMP
  },
  {
    id: 'dpl-3',
    bulletinId: 'ob-hanes-v4',
    dayNumber: 3,
    date: '2026-12-05',
    manpower: 26,
    workingMinutes: 480,
    actualOutputPcs: 1185, // Actual eff = 52.7%
    operationActuals: {
      'hns-op-1': { actualEfficiencyPct: 71, actualOutputPcs: 1240, operatorId: 'opm-001' },
      'hns-op-2': { actualEfficiencyPct: 51, actualOutputPcs: 1185, operatorId: 'opm-006' },
      'hns-op-3': { actualEfficiencyPct: 64, actualOutputPcs: 1210, operatorId: 'opm-003' }
    },
    remarks: 'Line balancing bottleneck cleared on Row 2',
    ...STAMP
  },
  {
    id: 'dpl-4',
    bulletinId: 'ob-hanes-v4',
    dayNumber: 4,
    date: '2026-12-06',
    manpower: 26,
    workingMinutes: 480,
    actualOutputPcs: 1320, // Actual eff = 58.7%
    operationActuals: {
      'hns-op-1': { actualEfficiencyPct: 78, actualOutputPcs: 1380, operatorId: 'opm-001' },
      'hns-op-2': { actualEfficiencyPct: 58, actualOutputPcs: 1320, operatorId: 'opm-006' },
      'hns-op-3': { actualEfficiencyPct: 70, actualOutputPcs: 1350, operatorId: 'opm-003' }
    },
    remarks: 'Tracking ahead of baseline learning curve',
    ...STAMP
  }
];
