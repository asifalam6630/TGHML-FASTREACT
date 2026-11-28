/**
 * TURAG Planning Board - Type Definitions
 */

export type UserRole = 'Lead Planner' | 'Merchandiser' | 'Factory Manager' | 'IE Engineer';
export type AccessRole = 'Admin' | 'Data Recorder' | 'Management';

export type ThemeMode = 'light' | 'dark' | 'navy' | 'emerald' | 'charcoal' | 'amber' | 'system';

export type ModuleTab =
  | 'planning'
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
  | 'order'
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
