/**
 * TURAG Planning Board - Type Definitions
 */

export type UserRole = 'Lead Planner' | 'Merchandiser' | 'Factory Manager' | 'IE Engineer';
export type AccessRole = 'Admin' | 'Management' | 'User' | 'Guest' | 'Data Recorder';

export type ThemeMode = 'light' | 'dark' | 'navy' | 'emerald' | 'charcoal' | 'amber' | 'system';

export type ModuleTab =
  | 'planning'
  | 'engine'
  | 'production_tracking'
  | 'ie_cad'
  | 'operator_skill_matrix'
  | 'orders'
  | 'import'
  | 'allocation'
  | 'factory'
  | 'master'
  | 'reports'
  | 'audit'
  | 'user_control';

export type TimeScale = 'monthly' | 'weekly' | 'daily';

export type CardColorMode =
  | 'style'
  | 'ob_covered_status'
  | 'style_buyer_change'
  | 'present_status'
  | 'buyer'
  | 'etd_risk'
  | 'capacity'
  | 'process_route';

export type PresentStatus =
  | 'Fabric'
  | 'Cutting'
  | 'Printing'
  | 'Embroidery'
  | 'Sewing'
  | 'Finishing'
  | 'Packed'
  | 'Shipout'
  | 'Shipped';

export type RunStatus = 'Running' | 'Not started' | 'Finished';

export type ProcessRoute = 'Solid' | 'Prt' | 'Emb' | 'Prt+Emb';

export type ProcessKey =
  | 'FAB_SOLID'
  | 'FAB_PE'
  | 'CUT_SOLID'
  | 'CUT_PE'
  | 'PRINT'
  | 'EMB'
  | 'SEW'
  | 'FIN';

export type PrtEmbMode = 'parallel' | 'sequential';

export interface SplitInfo {
  isSplit: boolean;
  parentPoNumber?: string;
  splitIndex?: number;
  originalQty?: number;
  portionQty?: number;
}

export interface DayOverrideEntry {
  qty: number;
  reason: string;
  note?: string;
  locked: boolean;
  overriddenBy?: string;
  overriddenAt?: string;
}

export interface ProcessStartOverride {
  date: string;
  reason: string;
  note?: string;
  overriddenBy?: string;
  overriddenAt?: string;
}

export interface PlanCard {
  id: string;
  poNumber: string;
  buyer: string;
  style: string;
  category: string;
  color: string;
  combo: string;
  orderQty: number;
  sewnQty: number;
  smv: number;
  fob: number; // USD per piece
  cm: number; // USD or Tk per piece (legacy USD field)
  startDate: string; // YYYY-MM-DD (Sewing PSD)
  endDate: string; // YYYY-MM-DD (Sewing PED)
  lineId: string;
  presentStatus: PresentStatus;
  runStatus: RunStatus;
  etd: string; // YYYY-MM-DD
  updatedEtd: string; // YYYY-MM-DD
  shippedQty: number;
  splitInfo?: SplitInfo;
  notes?: string;
  plannedPcsPerDay?: number;
  efficiencyPercent?: number;

  // Phase 1+ Extended Turag Line Plan & FRP fields
  erpNos?: string[];
  merchandiser?: string;
  item?: string;
  route?: ProcessRoute;
  cmPerPc?: number; // Tk per piece (for Plan Amount Tk = Plan Qty * CM per pc)
  shipDate?: string; // YYYY-MM-DD
  shipMonth?: string; // e.g. "Nov'26"
  originalQty?: number;
  priority?: number;
  operators?: number;
  helpers?: number;
  hoursPerDay?: number;
  planEff?: number;
  dayTarget?: number;
  rampProfileId?: string;
  autoSuggested?: boolean;
  atRisk?: boolean;
  atRiskReason?: string;
  /** Manual sewing/process day overrides keyed by `${process}:${YYYY-MM-DD}` (or `YYYY-MM-DD` for SEW) */
  overrides?: Record<string, DayOverrideEntry>;
  /** Process start date overrides (e.g. Fabric arriving late) */
  processStartOverrides?: Partial<Record<ProcessKey, ProcessStartOverride>>;
  /** Recorded daily actuals keyed by `${process}:${YYYY-MM-DD}` */
  actuals?: Record<string, number>;

  // Forward & Backward Production Planning Engine extensions (backward-compatible)
  planningMode?: PlanningMode;
  feasibilityStatus?: PlanFeasibilityStatus;
  requiredWorkingDays?: number;
  fabricReadyDate?: string; // YYYY-MM-DD
  fabricInspected?: boolean;
  cuttingDailyCapacity?: number;
  tnaMilestones?: TNAMilestone[];
  revisions?: PlanRevision[];
  // Operation Bulletin & Real-Time Production Lifecycle Integration (backward-compatible)
  styleId?: string;
  operationBulletinId?: string;
  productionStage?: OverallProductionStatus;
  productionCompletedAt?: string;
  productionHistory?: ProductionTransaction[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Factory {
  id: string;
  name: string;
  code: string;
  location: string;
  weeklyOffDay: number; // 5 = Friday
  isBulkCapacityOnly?: boolean;
  status: 'Operational' | 'Expanded' | 'Maintenance';
}

export interface Unit {
  id: string;
  factoryId: string;
  name: string;
  code: string;
  floorNo?: number;
}

export interface SewingLine {
  id: string;
  factoryId: string;
  unitId: string;
  lineNo: string; // Text: "1", "5A", "20/21", "28+29"
  isMerged: boolean;
  mergedOf: string[];
  machines: number;
  operators: number;
  helpers: number;
  hoursPerDay: number;
  targetEff: number;
  supervisor: string;
  productCapabilities?: string[];
  effectiveFrom?: string;
  status: 'Active' | 'Inactive' | 'Under Setup';
}

export interface ProductionLine {
  id: string;
  lineNo: string;
  plantId: string;
  floorId: string;
  machinesCount: number;
  manpower: number; // operators + helpers
  workingHours: number;
  targetEfficiency: number; // e.g., 60%
  supervisor: string;
  status: 'Active' | 'Maintenance' | 'Idle' | 'Inactive' | 'Under Setup';
  // Extended Turag hierarchy fields
  factoryId?: string;
  unitId?: string;
  operators?: number;
  helpers?: number;
  isMerged?: boolean;
  mergedOf?: string[];
  productCapabilities?: string[];
  effectiveFrom?: string;
}

export interface Plant {
  id: string;
  name: string;
  code: string;
  location: string;
  totalLines: number;
  status: 'Operational' | 'Expanded' | 'Maintenance';
  weeklyOffDay?: number;
  isBulkCapacityOnly?: boolean;
}

export interface Floor {
  id: string;
  name: string;
  plantId: string;
  floorNo: number;
  lineCount: number;
}

export interface Buyer {
  id: string;
  name: string;
  code: string;
  country: string;
  contactEmail: string;
  paymentTerms: string;
  defaultRampProfileId?: string;
}

export interface MachineBreakdown {
  lockstitch: number;
  overlock: number;
  flatlock: number;
  barTack: number;
  special: number;
}

export interface Style {
  id: string;
  code: string;
  buyer: string;
  category: string;
  smv: number;
  description: string;
  standardManpower: number;
  targetEfficiency: number;
  machineBreakdown: MachineBreakdown;
  learningCurve: string;
  route?: ProcessRoute;
  color?: string;
  fob?: number;
  cmPerPc?: number;
  sourcePo?: string;
  syncedFromOrder?: boolean;
  // Unified IE & CAD Operation Bulletin fields
  unit?: string;
  chassisId?: string;
  layoutBy?: string;
  size?: string;
  estimatedQty?: number;
  costingBasis?: string;
  imageDataUrl?: string;
  bulletinStatus?: 'Draft' | 'Approved' | 'Locked';
  syncedFromIE?: boolean;
}

export interface Category {
  id: string;
  name: string;
  code: string;
  defaultSmv: number;
}

export type MachineType = 'Lockstitch' | 'Overlock' | 'Flatlock' | 'Bar Tack' | 'Specialty';

export interface Machine {
  id: string;
  code: string;
  type: MachineType;
  brand: string;
  assignedLine: string;
  status: 'Operational' | 'Under Repair' | 'Spare';
}

export interface CalendarDay {
  dateStr: string; // YYYY-MM-DD
  workingHours: number;
  shifts: number;
  otHours: number;
  isHoliday: boolean;
  holidayName?: string;
  isFridayWorkingOverride?: boolean;
  efficiencyOverride?: number;
}

export interface HolidayEntry {
  id: string;
  dateStr: string; // YYYY-MM-DD
  name: string;
  factoryId?: string; // undefined = all factories
  isWorkingOverride?: boolean; // true = "Friday working" override
}

export interface RampProfile {
  id: string;
  name: string;
  mode: 'pcs' | 'percent';
  values: number[]; // Day 1, Day 2, Day 3... remaining days use Day Target (100%)
  description?: string;
  defaultForBuyers?: string[];
  defaultForItems?: string[];
}

export interface ProcessOffsetSetting {
  id: string;
  process: ProcessKey;
  label: string;
  routes: ProcessRoute[];
  offsetWorkingDays: number; // negative = before sewing start, positive = after sewing start
  sequentialOffsetWorkingDays?: number; // used when Prt+Emb is set to Sequential
  factoryId?: string;
  buyer?: string;
}

export interface LineAllocation {
  id: string;
  orderId: string;
  lineId: string;
  priority: number;
  allocatedQty: number;
  operators: number;
  helpers: number;
  hours: number;
  planEff: number;
  dayTarget: number;
  rampProfileId: string;
  psd: string;
  ped: string;
  autoSuggested: boolean;
  overrides: Record<string, DayOverrideEntry>;
  processStartOverrides: Partial<Record<ProcessKey, ProcessStartOverride>>;
}

export interface DailyPlan {
  allocationId: string;
  process: ProcessKey;
  date: string; // YYYY-MM-DD
  planQty: number;
  actualQty?: number;
  isManual: boolean;
  locked: boolean;
  overrideReason?: string;
  overriddenBy?: string;
  overriddenAt?: string;
}

export interface LineSuggestion {
  lineId: string;
  lineNo: string;
  factoryName: string;
  unitName: string;
  freeFromDate: string;
  proposedPsd: string;
  proposedPed: string;
  dayTarget: number;
  currentLoadPct: number;
  capabilityMatch: boolean;
  etdAtRisk: boolean;
  score: number;
}

export interface DownstreamImpactWarning {
  allocationId: string;
  erpLabel: string;
  triggerProcess: ProcessKey;
  triggerProcessLabel: string;
  newUpstreamStart: string;
  currentSewingStart: string;
  requiredSewingStart: string;
  delayWorkingDays: number;
  message: string;
}

export type ExceptionSeverity = 'error' | 'warning';

export interface PlanException {
  id: string;
  code: string;
  severity: ExceptionSeverity;
  cardId?: string;
  poNumber?: string;
  erpNo?: string;
  lineNo?: string;
  message: string;
}

export interface ImportLog {
  id: string;
  fileName: string;
  targetModule: string;
  totalRows: number;
  validRows: number;
  duplicateCount: number;
  timestamp: string;
  userRole: UserRole;
  status: 'Success' | 'Partial Warning' | 'Failed';
}

export interface AuditLog {
  id: string;
  userRole: UserRole;
  userName: string;
  moduleName: string;
  actionType:
    | 'Create'
    | 'Update'
    | 'Delete'
    | 'Split'
    | 'Auto-Resolve'
    | 'Import'
    | 'Export'
    | 'AUTO_PLAN'
    | 'MANUAL_OVERRIDE'
    | 'RESET_TO_AUTO'
    | 'ACTUAL_ENTRY';
  timestamp: string;
  details: string;
}

export interface ConflictRecord {
  lineId: string;
  lineNo: string;
  dateStr: string;
  totalPlannedSmv: number;
  capacitySmv: number;
  overloadPercent: number;
  conflictingCards: PlanCard[];
}

export interface AutoResolveProposal {
  id: string;
  conflictsResolved: number;
  reallocationsCount: number;
  originalPlans: PlanCard[];
  newPlans: PlanCard[];
  summary: string;
}

// ============================================================================
// Forward & Backward Production Planning Engine Models (FastReactPlan-inspired)
// ============================================================================

export type PlanningMode = 'FORWARD' | 'BACKWARD';

export type PlanFeasibilityStatus = 'DRAFT' | 'FEASIBLE' | 'AT_RISK' | 'OVERLOADED';

export interface ProductionPlan {
  id: string;
  orderNo: string;
  buyer: string;
  styleNo: string;
  productCategory: string;

  orderQty: number;
  smv: number;

  lineId: string;
  manpower: number;
  workingHours: number;
  plannedEfficiency: number;

  planningMode: PlanningMode;

  plannedSewingStartDate: string | null;
  plannedSewingEndDate: string | null;
  plannedExFactoryDate: string | null;

  dailyCapacity: number;
  requiredWorkingDays: number;

  status: PlanFeasibilityStatus;

  createdAt: string;
  updatedAt: string;

  // Optional process routing & material readiness fields
  route?: ProcessRoute;
  fabricReadyDate?: string | null;
  fabricInspected?: boolean;
  cuttingDailyCapacity?: number;
  existingMilestones?: TNAMilestone[];
}

export interface FactoryCalendar {
  date: string; // YYYY-MM-DD (Asia/Dhaka)
  isWorkingDay: boolean;
  workingHours: number;
  efficiencyOverride?: number;
  overtimeHours?: number;
  holidayName?: string;
}

export type TNAMilestoneStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'DELAYED';

export interface TNAMilestone {
  id: string;
  orderNo: string;
  activity: string;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  actualStartDate: string | null;
  actualEndDate: string | null;
  responsibleDepartment: string;
  status: TNAMilestoneStatus;
  varianceDays: number;
  dependsOn?: string[];
  isOptional?: boolean;
  isActive?: boolean;
}

export interface TNALeadTimeConfig {
  finishingDays: number;
  finalInspectionDays: number;
  packingDays: number;
  dispatchLeadDays: number;
  cuttingBufferDays: number;
  printingLeadDays: number;
  embroideryLeadDays: number;
  fabricInspectionDays: number;
  fabricInhouseBeforeCutDays: number;
  yarnReadinessBeforeFabricDays: number;
  fabricBookingBeforeYarnDays: number;
  ppMeetingBeforeCutDays: number;
  orderConfirmBeforeBookingDays: number;
}

export interface DailyCuttingOutput {
  date: string;
  cuttingQty: number;
  cumulativeCuttingQty: number;
  sewingInputQty: number;
  cumulativeSewingQty: number;
  wipBalance: number;
}

export interface CuttingPlan {
  orderNo: string;
  cuttingStartDate: string;
  cuttingEndDate: string;
  dailyCuttingCapacity: number;
  totalCuttingQty: number;
  requiredCuttingDays: number;
  fabricReadyDate?: string | null;
  fabricInspected?: boolean;
  materialShortageAlert?: string | null;
  capacityShortageAlert?: string | null;
  dailySchedule: DailyCuttingOutput[];
}

export interface LineLoading {
  lineId: string;
  lineNo?: string;
  date: string;
  allocatedOrder: string[];
  availableManpower: number;
  requiredManpower?: number;
  plannedCapacity: number; // pcs or SMV-equivalent pcs
  plannedOutput: number;
  loadingPercentage: number;
  isOverloaded?: boolean;
  hasOverlap?: boolean;
  manpowerShortage?: number;
}

export interface DailyProductionEntry {
  date: string;
  workingHours: number;
  overtimeHours: number;
  effectiveEfficiency: number;
  dailyCapacity: number;
  plannedQty: number;
  cumulativeQty: number;
  remainingQty: number;
  actualQty?: number;
}

export interface ScheduleConflictAlert {
  id: string;
  severity: 'error' | 'warning';
  type: 'LINE_OVERLAP' | 'LINE_OVERLOAD' | 'MANPOWER_SHORTAGE' | 'MATERIAL_RISK' | 'DELIVERY_IMPOSSIBLE' | 'CUTTING_SHORTAGE';
  lineId?: string;
  orderNo: string;
  date?: string;
  message: string;
}

export interface PlanGenerationResult {
  planningMode: PlanningMode;
  sewingStartDate: string | null;
  sewingEndDate: string | null;
  exFactoryDate: string | null;
  projectedExFactoryDate: string | null;
  dailyCapacity: number;
  requiredWorkingDays: number;
  bufferDays: number;
  dailyProductionPlan: DailyProductionEntry[];
  cuttingPlan: CuttingPlan | null;
  tnaMilestones: TNAMilestone[];
  alerts: ScheduleConflictAlert[];
  feasibilityStatus: PlanFeasibilityStatus;
}

export interface PlanRevision {
  version: number;
  timestamp: string;
  changedBy: string;
  planningMode: PlanningMode;
  summary: string;
  sewingStartDate: string | null;
  sewingEndDate: string | null;
  exFactoryDate: string | null;
  orderQty: number;
  lineId: string;
  manpower: number;
  plannedEfficiency: number;
  feasibilityStatus: PlanFeasibilityStatus;
}

export type ProductionStageKey = 'CUT' | 'SEW' | 'FIN';

export type StageProgressStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Partially Completed'
  | 'Completed';

export type OverallProductionStatus =
  | 'Order Created'
  | 'Planning'
  | 'Cutting In Progress'
  | 'Sewing In Progress'
  | 'Finishing In Progress'
  | 'Production Completed';

export interface ProductionTransaction {
  id: string;
  /** Deterministic key `${orderId}:${stage}:${date}` prevents duplicate daily transactions */
  transactionKey: string;
  orderId: string;
  poNumber: string;
  styleCode: string;
  stage: ProductionStageKey;
  date: string; // YYYY-MM-DD
  qty: number;
  lineId?: string;
  recordedBy: string;
  recordedAt: string; // ISO timestamp
  note?: string;
}

export interface ProductionCompletionCriteria {
  requireCuttingComplete: boolean;
  requireSewingComplete: boolean;
  requireFinishingComplete: boolean;
  completionThresholdPct: number; // Default 100
}


