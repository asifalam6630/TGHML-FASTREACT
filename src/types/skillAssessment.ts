/**
 * Turag Sewing Operator Skill Matrix V7 — Assessment, Rules, Daily Production/DHU,
 * Dual-Code Operation Library (Turag + GSD), Employee Master, and Quarterly/Yearly Review Types.
 */

export type QuarterId = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type ProcessLevel = 'Basic' | 'Semi-Critical' | 'Critical' | 'Super-Critical';

export type OperatorGradeCode = 'A+' | 'A' | 'B' | 'C' | 'D';

export type FinalDecisionStatus =
  | 'Pending'
  | 'Approved - Promote'
  | 'Approved - Upgrade'
  | 'Approved - Retain'
  | 'Training Required'
  | 'Hold';

export interface ProcessLevelRule {
  level: ProcessLevel;
  shortCode: string;
  weightFactor: number; // e.g., 1.0, 1.25, 1.5, 2.0
  minSkillPct: number; // Process-wise minimum skill % for mastery
  targetEfficiencyPct: number; // Benchmark efficiency for this process complexity
  maxAllowedDhuPct: number;
  gradePoints: number;
}

export interface GradeMarkingRule {
  grade: OperatorGradeCode;
  label: string;
  minScore: number; // 0..100
  maxScore: number; // 0..100
  minEfficiencyPct: number;
  maxDhuPct: number;
  minProcessCount: number;
  minCriticalProcessCount: number;
  eligibleDesignation: string;
  recommendation: string;
  incrementBand: string;
}

export interface ServiceBracketRule {
  id: string;
  label: string;
  minMonths: number;
  maxMonths: number | null; // null = unbounded
  scorePct: number; // 0..100
}

export interface DhuQualityBracketRule {
  id: string;
  label: string;
  maxDhuPct: number | null; // null = above previous max
  qualityAccuracyPct: number; // 0..100
}

export interface AttendanceBracketRule {
  id: string;
  label: string;
  minAttendancePct: number;
  scorePct: number; // 0..100
}

export interface BehaviourRatingRule {
  id: string;
  rating: string; // e.g., 'Excellent' | 'Very Good' | 'Good' | 'Average' | 'Poor'
  marks: number; // e.g., 5, 4, 3, 2, 0
  guideline: string;
}

export interface CriteriaWeights {
  targetEfficiencyPct: number; // Default 60
  qualityAccuracyPct: number; // Default 20
  serviceLengthPct: number; // Default 5
  attendancePct: number; // Default 10
  behavioralPct: number; // Default 5
}

export interface SkillMatrixSettings {
  weights: CriteriaWeights;
  defaultWorkingMinutesPerDay: number; // Default 480
  dhuScoringMode: 'bracket' | 'formula';
  dhuPenaltyMultiplier: number; // Used when formula mode: max(0, 100 - dhu * multiplier)
  yearlyAggregationMode: 'average_active_quarters' | 'sum_divided_by_4';
  quarterCutoffMonthDay: Record<QuarterId, string>; // e.g. Q1: '03-31'
  processLevelRules: ProcessLevelRule[];
  gradeMarkingRules: GradeMarkingRule[];
  serviceBrackets: ServiceBracketRule[];
  dhuBrackets: DhuQualityBracketRule[];
  attendanceBrackets: AttendanceBracketRule[];
  behaviourMaxMarks: number; // Default 5 (C5 Marks)
  behaviourRatingRules: BehaviourRatingRule[];
  updatedBy: string;
  updatedAt: string;
}

export interface OperationLibraryItem {
  id: string;
  turagCode: string; // Turag unique basis code e.g. TRG-SEW-001
  gsdCode: string; // GSD basis code e.g. GSD-4OL-101
  operationName: string;
  machineType: string;
  smv: number; // Standard Minute Value (SMB)
  processLevel: ProcessLevel;
  processWeightFactor: number;
  targetSkillPct: number; // Expected process-wise skill %
  garmentCategory: string;
  active: boolean;
  updatedAt: string;
}

export interface EmployeeMasterRecord {
  sn: number;
  empId: string;
  empName: string;
  designation: string;
  company: string;
  department: string;
  section: string;
  subSection: string; // Sewing Line e.g. "Line 01"
  joinDateRaw: string; // e.g. "12-May-2012"
  joinDateIso: string; // YYYY-MM-DD
  category: string;
  gender: string;
  factorySewingLine?: string;
  currentGrade: OperatorGradeCode;
  machineSpecializations?: string[];
  source: 'csv' | 'manual' | 'imported';
  active: boolean;
}

export type DailyEntryType = 'combined' | 'efficiency' | 'quality';

export interface DailyOperatorProductionDhuEntry {
  id: string;
  entryType?: DailyEntryType; // 'efficiency' | 'quality' | 'combined' (default)
  date: string; // YYYY-MM-DD
  year: number;
  quarter: QuarterId;
  line: string;
  empId: string;
  empName: string;
  operationId: string;
  turagCode: string;
  gsdCode: string;
  operationName: string;
  processLevel: ProcessLevel;
  machineType?: string;
  smv: number;
  workingMinutes: number;
  targetQty: number;
  actualQty: number;
  efficiencyPct: number; // (actualQty * smv / workingMinutes) * 100
  checkedQty: number;
  defectCount: number;
  dhuPct: number; // (defectCount / checkedQty) * 100 or direct entry
  qualityAccuracyPct: number;
  remarks?: string;
  enteredBy: string;
  updatedAt: string;
}

export type ExpertiseLevel = 'Trainee' | 'Skilled' | 'Expert' | 'Trainer';

export interface SkilledProcessRecord {
  operationId: string;
  turagCode: string;
  gsdCode: string;
  operationName: string;
  machineType: string;
  processLevel: ProcessLevel;
  skillPct: number; // 0..100
  expertiseLevel: ExpertiseLevel;
  certifiedDate?: string;
}

export interface MachineExpertiseRecord {
  machineCode: string;
  expertiseLevel: ExpertiseLevel;
}

export interface OperatorExpertiseProfile {
  empId: string;
  skilledProcesses: SkilledProcessRecord[];
  machineExpertise: MachineExpertiseRecord[];
  updatedBy: string;
  updatedAt: string;
}

export interface QuarterlyAttendanceBehavioralRecord {
  id: string; // `${year}_${quarter}_${empId}`
  year: number;
  quarter: QuarterId;
  empId: string;
  line: string;
  // Attendance (Payroll Summary)
  workingDays: number;
  presentDays: number;
  leaveDays: number;
  absentDays: number;
  attendancePct: number;
  payrollSource?: string;
  // Behavioral (Quarter-basis selection from C5 Behaviour rules)
  behaviourRating?: string; // e.g., 'Excellent' | 'Very Good' | 'Good' | 'Average' | 'Poor'
  behaviourMarks?: number; // e.g., 5, 4, 3, 2, 0
  disciplineScore: number; // 0..100 (legacy compatible)
  teamworkScore: number; // 0..100 (legacy compatible)
  safety5sScore: number; // 0..100 (legacy compatible)
  attitudeScore: number; // 0..100 (legacy compatible)
  behavioralScorePct: number; // 0..100 derived from behaviourMarks / behaviourMaxMarks
  behaviourReviewer?: string; // Logged-in user who reviewed/submitted behaviour rating
  remarks?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface OperatorAssessmentDecision {
  id: string; // `${year}_${scope}_${empId}` where scope is 'YEAR' or QuarterId
  year: number;
  scope: 'YEAR' | QuarterId;
  empId: string;
  status: FinalDecisionStatus;
  approvedGrade?: OperatorGradeCode;
  decisionBy: string;
  decisionDate: string;
  remarks?: string;
}

export interface ProcessSkillBreakdown {
  operationId: string;
  turagCode: string;
  gsdCode: string;
  operationName: string;
  processLevel: ProcessLevel;
  smv: number;
  entriesCount: number;
  totalTargetQty: number;
  totalActualQty: number;
  avgEfficiencyPct: number;
  avgDhuPct: number;
  processSkillPct: number;
  weightFactor: number;
}

export interface OperatorQuarterlyAssessment {
  empId: string;
  year: number;
  quarter: QuarterId;
  assessmentDateIso: string;
  hasDailyEntries: boolean;
  entryCount: number;
  totalTargetQty: number;
  totalActualQty: number;
  totalWorkingMinutes: number;
  totalEarnedMinutes: number;
  // Raw metric values
  efficiencyPct: number; // Weighted by working minutes across quarter
  dhuPct: number; // Aggregated DHU % across quarter
  qualityAccuracyPct: number; // 0..100 derived from DHU %
  serviceMonths: number;
  serviceYearsLabel: string;
  serviceScorePct: number; // 0..100
  attendancePct: number; // 0..100 from Payroll
  attendanceScorePct: number; // 0..100
  behavioralScorePct: number; // 0..100
  // Process-level metrics
  processSkillPct: number; // Weighted process-wise skill %
  distinctProcessCount: number;
  criticalProcessCount: number;
  processBreakdown: ProcessSkillBreakdown[];
  // Weighted contributions
  weightedEfficiencyPts: number;
  weightedQualityPts: number;
  weightedServicePts: number;
  weightedAttendancePts: number;
  weightedBehavioralPts: number;
  totalQuarterScore: number; // 0..100
  eligibleGrade: OperatorGradeCode;
  eligibleDesignation: string;
  recommendation: string;
  hasPayrollRecord: boolean;
  hasBehavioralRecord: boolean;
}

export interface OperatorYearlyAssessment {
  employee: EmployeeMasterRecord;
  year: number;
  quarters: Record<QuarterId, OperatorQuarterlyAssessment>;
  activeQuarterCount: number;
  q1Score: number;
  q2Score: number;
  q3Score: number;
  q4Score: number;
  fourQuarterSum: number;
  finalYearlyScore: number; // 0..100
  avgEfficiencyPct: number;
  avgDhuPct: number;
  avgQualityAccuracyPct: number;
  avgAttendancePct: number;
  avgBehavioralPct: number;
  serviceMonths: number;
  serviceYearsLabel: string;
  serviceScorePct: number;
  processSkillPct: number;
  distinctProcessCount: number;
  criticalProcessCount: number;
  eligibleGrade: OperatorGradeCode;
  eligibleDesignation: string;
  recommendation: string;
  decision?: OperatorAssessmentDecision;
}

export interface SkillAssessmentPersistedData {
  version: number;
  settings: SkillMatrixSettings;
  operationLibrary: OperationLibraryItem[];
  customEmployees: EmployeeMasterRecord[]; // Manual or migrated HR overrides/additions
  employeeGradeOverrides: Record<string, OperatorGradeCode>;
  dailyEntries: DailyOperatorProductionDhuEntry[];
  quarterlyRecords: QuarterlyAttendanceBehavioralRecord[];
  decisions: OperatorAssessmentDecision[];
  operatorExpertise: Record<string, OperatorExpertiseProfile>;
}
