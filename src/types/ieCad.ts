/**
 * Turag Integrated Planning, IE & CAD Thread Consumption System — Type Definitions
 */

export type BulletinStatus = 'Draft' | 'Approved' | 'Locked';

export interface AuditStamp {
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface IEStyle extends AuditStamp {
  id: string;
  styleNo: string;
  buyer: string;
  productType: string;
  unit: string;
  chassisId: string;
  layoutBy: string;
  size: string;
  bodyColour: string;
  estimatedQty: number;
  costingBasis: string;
  imageDataUrl?: string;
  status: BulletinStatus;
  active: boolean;
}

export interface IEOperation extends AuditStamp {
  id: string;
  title: string;
  customId: string;
  smv: number;
  totalTmu: number;
  machineName: string;
  stitchType: string;
  rpm: number;
  trimmingDevice: string;
  createdDateSource?: string;
  createdBySource?: string;
  lockedBy?: string;
  videoLink?: string;
  costedGsdId?: string;
  active: boolean;
}

export interface IEMachine extends AuditStamp {
  id: string;
  code: string;
  description: string;
  rpm: number;
  ppPerCm: number;
  nyPerCm: number;
  isManual: boolean;
  stitchType: string;
  active: boolean;
}

export interface IEMachineAlias extends AuditStamp {
  id: string;
  operationMachineCode: string; // Code appearing in Operation Data / OB (e.g., 3FLBI, 3OLRB)
  threadMachineCode: string; // Target code in Machine Master thread table (e.g., FLBI, OL3TH)
  note?: string;
}

export interface IEChassis extends AuditStamp {
  id: string;
  name: string;
  manpower: number;
  active: boolean;
}

export interface IEQtyEfficiencyBand {
  id: string;
  label: string;
  minQty: number;
  maxQty: number | null; // null = unbounded upper limit
  efficiencyPct: number; // e.g., 55 for 55%
}

export interface IELookups {
  buyers: string[];
  productTypes: string[];
  layoutByUsers: string[];
  units: string[];
  costingBases: string[];
  qtyEfficiencyBands: IEQtyEfficiencyBand[];
}

export interface IESettings {
  workingHoursPerDay: number; // Default 8
  rftAllowancePct: number; // Default 5
  defaultTargetEfficiencyPct: number; // Default 100
  defaultWastagePct: number; // Default 0 (so output matches Excel by default)
  defaultMetersPerCone: number; // Default 5000
  autoParseSewingLength: boolean; // Default true (can be toggled off)
  enableConeConversion: boolean; // Default true (can be toggled off)
}

export type SkillLevel = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export type OperationComplexity = 'Basic' | 'Semi-Critical' | 'Moderate' | 'Complex';

export type QualityCriticality = 'Low' | 'Medium' | 'High' | 'Critical';

export type LearningModelType = 'linear' | 'exponential' | 'historical_calibrated';

export type AssessmentApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export interface SkillLevelMaster {
  level: SkillLevel;
  numericValue: number;
  classification: string;
  description: string;
  colorKey: 'red' | 'orange' | 'yellow' | 'green' | 'blue';
}

export interface OperatorMaster extends AuditStamp {
  id: string;
  operatorId: string; // Unique employee/operator ID (e.g., OP-001)
  name: string;
  department: string;
  sewingLine: string;
  designation: string;
  joiningDate: string; // YYYY-MM-DD
  machineSpecializations: string[];
  /** Actual historical production efficiency % (kept strictly separate from certified skill level) */
  historicalEfficiencyPct: number;
  active: boolean;
}

export interface OperatorSkillAssessment extends AuditStamp {
  id: string;
  operatorId: string; // References OperatorMaster.id
  operationKey: string; // Normalized operation customId or title key
  operationTitle: string;
  machineCode?: string;
  skillLevel: SkillLevel;
  status: AssessmentApprovalStatus;
  assessedBy: string;
  assessedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  notes?: string;
}

export interface SkillAssessmentHistoryEntry {
  id: string;
  assessmentId: string;
  operatorId: string;
  operationKey: string;
  operationTitle: string;
  previousLevel?: SkillLevel;
  newLevel: SkillLevel;
  status: AssessmentApprovalStatus;
  actor: string;
  timestamp: string;
  note?: string;
}

export interface TrainingRecord extends AuditStamp {
  id: string;
  operatorId: string;
  operationKey: string;
  operationTitle: string;
  currentLevel: SkillLevel;
  targetLevel: SkillLevel;
  trainerName: string;
  startDate: string;
  expectedEndDate: string;
  status: 'Planned' | 'In Progress' | 'Completed';
  remarks?: string;
}

export interface LearningProfile {
  id: string;
  name: string;
  complexity: OperationComplexity;
  modelType: LearningModelType;
  initialEfficiencyPct: number; // E0 (%)
  targetEfficiencyPct: number; // Et (%)
  learningDurationDays: number; // D (days)
  nonLinearExponent: number; // Used when modelType === 'exponential' (e.g. 0.65)
  description?: string;
}

export interface SkillAdjustmentRule {
  id: string;
  gapDelta: number; // operatorLevel - requiredLevel (e.g., +2, +1, 0, -1, -2, -3)
  label: string;
  durationMultiplier: number; // e.g., 0.75 for L5 on L4, 1.0 for match, 1.35 for -1 gap
  initialEffDeltaPct: number; // e.g., +8 for +1, -10 for -1
  flagForTraining: boolean;
  recommendReassignment: boolean;
}

export interface LearningCurveConfig {
  defaultModelType: LearningModelType;
  workingMinutesPerDay: number; // Default 480
  /** Weight (0..1) applied to operator's historical efficiency when calibrating expected efficiency */
  historicalCalibrationWeight: number;
  /** Default line-level initial efficiency (%) when starting a new style */
  lineInitialEfficiencyPct: number;
  /** Default line-level target efficiency (%) for stabilization */
  lineTargetEfficiencyPct: number;
  /** Default line-level learning duration (days) */
  lineLearningDurationDays: number;
  profiles: LearningProfile[];
  skillAdjustmentRules: SkillAdjustmentRule[];
}

export interface OperationDayActual {
  actualEfficiencyPct: number;
  actualOutputPcs: number;
  operatorId?: string;
}

export interface DailyProductionEntry extends AuditStamp {
  id: string;
  bulletinId: string;
  dayNumber: number; // 1-indexed production day
  date: string; // YYYY-MM-DD
  manpower: number;
  workingMinutes: number;
  actualOutputPcs: number;
  operationActuals?: Record<string, OperationDayActual>; // keyed by OBOperationRow.id
  remarks?: string;
}

export interface OBOperationRow {
  id: string;
  operationId?: string;
  customId?: string;
  operationDescription: string;
  rfaFlag: boolean;
  machineCode: string;
  smv: number;
  masterSmv?: number;
  masterMachineCode?: string;
  smvEdited?: boolean;
  machineEdited?: boolean;
  /** User-editable actual loading. When undefined, defaults to TheoreticalLoading_i */
  actualLoading: number | null;
  remark: string;
  // Manpower Allocation fields (synced by row id)
  operatorName?: string;
  assignedOperatorId?: string; // Primary operator link to OperatorMaster.id
  operatorNames?: string[]; // Supports multiple operators assigned to one operation
  assignedOperatorIds?: string[]; // Links multiple operators directly to OperatorMaster.id
  machineNo?: string;
  qualityConfirmed?: boolean;
  allocationRemark?: string;
  // Extended IE Skill & Learning Curve Operation Bulletin fields (optional, backwards-compatible)
  machineAttachment?: string;
  complexity?: OperationComplexity;
  requiredSkillLevel?: SkillLevel;
  qualityCriticality?: QualityCriticality;
  expectedLearningDays?: number;
  initialEfficiencyPct?: number;
  targetEfficiencyPct?: number;
}

export interface ThreadRowOverride {
  obRowId: string;
  sewingLengthCm: number | null; // null => use auto-parsed (if enabled) or 0
  lengthIsManual?: boolean;
  ppPerCmOverride?: number | null;
  nyPerCmOverride?: number | null;
  remarks: string;
}

export interface OBRevisionSnapshot {
  revision: number;
  savedAt: string;
  savedBy: string;
  status: BulletinStatus;
  summaryNote: string;
  sewingSmv: number;
  pcsPerHour: number;
  totalManpower: number;
  operationsCount: number;
}

export interface OperationBulletin extends AuditStamp {
  id: string;
  styleId: string;
  revision: number;
  status: BulletinStatus;
  // OBD Header inputs
  styleNo: string;
  unit: string;
  layoutBy: string;
  chassisId: string;
  customer: string;
  productType: string;
  targetEfficiencyPct: number; // Default 100 (representing 1.00)
  lineNumber: string;
  feedingDate: string;
  imageDataUrl?: string;
  // Costing inputs
  estimatedQty: number;
  costingBasis: string;
  // Thread header inputs
  size: string;
  bodyColour: string;
  preparedBy: string;
  wastagePct: number; // Default 0
  metersPerCone: number; // Default 5000
  autoParseLength: boolean; // Default true
  showCones: boolean; // Default false/true toggleable
  // Rows
  operations: OBOperationRow[];
  threadOverrides: Record<string, ThreadRowOverride>;
  revisions: OBRevisionSnapshot[];
}

export interface IECadStoreState {
  version: number;
  styles: IEStyle[];
  operations: IEOperation[];
  machines: IEMachine[];
  machineAliases: IEMachineAlias[];
  chassisList: IEChassis[];
  lookups: IELookups;
  settings: IESettings;
  bulletins: OperationBulletin[];
  // Operator Skill Matrix & Learning Curve Governance Collections
  operators: OperatorMaster[];
  skillAssessments: OperatorSkillAssessment[];
  skillAssessmentHistory: SkillAssessmentHistoryEntry[];
  trainingHistory: TrainingRecord[];
  learningCurveConfig: LearningCurveConfig;
  dailyProductionLogs: DailyProductionEntry[];
}
