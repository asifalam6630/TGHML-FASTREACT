import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import {
  UserRole,
  AccessRole,
  ThemeMode,
  ModuleTab,
  PlanCard,
  ProductionLine,
  Plant,
  Floor,
  Factory,
  Unit,
  Buyer,
  Style,
  Category,
  Machine,
  CalendarDay,
  HolidayEntry,
  RampProfile,
  ProcessOffsetSetting,
  PrtEmbMode,
  ProcessKey,
  ProcessRoute,
  DailyPlan,
  PlanException,
  ImportLog,
  AuditLog,
  ConflictRecord,
  AutoResolveProposal
} from '../types';

import {
  INITIAL_FACTORIES,
  INITIAL_UNITS,
  INITIAL_PLANTS,
  INITIAL_FLOORS,
  INITIAL_LINES,
  INITIAL_BUYERS,
  INITIAL_CATEGORIES,
  INITIAL_STYLES,
  INITIAL_MACHINES,
  INITIAL_PLANS,
  INITIAL_HOLIDAYS,
  INITIAL_IMPORT_LOGS,
  INITIAL_AUDIT_LOGS,
  generateCalendarDays
} from '../data/initialData';

import { detectCapacityConflicts, autoResolveCapacityConflicts } from '../utils/capacityHelper';
import {
  CalendarContext,
  DEFAULT_PROCESS_OFFSETS,
  DEFAULT_RAMP_PROFILES,
  ParsedTuragCsvRow,
  calcDayTarget,
  computePlanExceptions,
  generateProcessPlans,
  rebalanceAfterActuals,
  resequenceLine,
  shiftWorkingDays
} from '../utils/planningEngine';

export interface PlanToastState {
  id: string;
  message: string;
  prevPlans: PlanCard[];
}

export interface AutoPlanScope {
  lineId?: string;
  lineIds?: string[];
  all?: boolean;
}

interface AppContextType {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  previewTheme: ThemeMode | null;
  setPreviewTheme: (mode: ThemeMode | null) => void;
  userRole: UserRole;
  setUserRole: (role: UserRole) => void;
  accessRole: AccessRole;
  setAccessRole: (role: AccessRole) => void;
  userName: string;
  activeTab: ModuleTab;
  setActiveTab: (tab: ModuleTab) => void;

  // Navigation helper (Order Database -> Line Allocation)
  selectedOrderForAllocation: string | null;
  setSelectedOrderForAllocation: (orderId: string | null) => void;

  // Core data
  plans: PlanCard[];
  lines: ProductionLine[];
  factories: Factory[];
  units: Unit[];
  plants: Plant[];
  floors: Floor[];
  buyers: Buyer[];
  styles: Style[];
  categories: Category[];
  machines: Machine[];
  calendarData: Record<string, CalendarDay>;
  holidays: HolidayEntry[];
  rampProfiles: RampProfile[];
  processOffsets: ProcessOffsetSetting[];
  prtEmbMode: PrtEmbMode;
  importLogs: ImportLog[];
  auditLogs: AuditLog[];

  // Derived FRP engine state
  calendarContext: CalendarContext;
  dailyPlansByCard: Record<string, Record<ProcessKey, DailyPlan[]>>;
  exceptions: PlanException[];

  // Auto-plan & Undo toast
  lastPlanToast: PlanToastState | null;
  autoPlan: (scope: AutoPlanScope, summaryLabel?: string) => void;
  undoAutoPlan: () => void;
  dismissPlanToast: () => void;

  // Plan actions
  addPlan: (plan: Omit<PlanCard, 'id'>) => void;
  updatePlan: (id: string, updates: Partial<PlanCard>) => void;
  deletePlan: (id: string) => void;
  splitPlan: (
    planId: string,
    line2Id: string,
    splitQtyLine1: number,
    splitQtyLine2: number,
    startDate2: string,
    endDate2: string,
    portionBOverrides?: { operators?: number; planEff?: number }
  ) => void;
  revertSplitPlan: (planId: string) => void;
  reassignPlanLineDate: (
    planId: string,
    newLineId: string,
    newStartDateStr: string,
    newEndDateStr?: string,
    overrideReason?: string
  ) => void;

  // Allocation & FRP Overrides / Actuals
  allocateOrderToLine: (params: {
    sourceOrderId?: string;
    cardData?: Omit<PlanCard, 'id'>;
    lineId: string;
    allocatedQty: number;
    priority?: number;
    operators: number;
    helpers: number;
    hoursPerDay: number;
    planEff: number;
    rampProfileId: string;
    startDate: string;
    autoSuggested?: boolean;
  }) => void;
  reorderLineAllocations: (lineId: string, orderedCardIds: string[]) => void;
  setManualDayOverride: (
    cardId: string,
    process: ProcessKey,
    date: string,
    qty: number,
    reason: string,
    note?: string
  ) => void;
  toggleCellLock: (cardId: string, process: ProcessKey, date: string) => void;
  resetCellToAuto: (cardId: string, process: ProcessKey, date: string) => void;
  setProcessStartOverride: (
    cardId: string,
    process: ProcessKey,
    newStartDate: string,
    reason: string,
    shiftDownstreamSewing: boolean,
    requiredSewingStart?: string,
    note?: string
  ) => void;
  resetAllocationToAuto: (cardId: string) => void;
  resetLineToAuto: (lineId: string) => void;
  recordProcessActual: (cardId: string, process: ProcessKey, date: string, actualQty: number) => void;
  importTuragCsvRows: (rows: ParsedTuragCsvRow[], fileName: string, replaceExisting?: boolean) => void;

  // Master, Factory, Unit, Line, Calendar, Offset & Ramp actions
  addFactory: (factory: Omit<Factory, 'id'>) => void;
  updateFactory: (id: string, updates: Partial<Factory>) => void;
  addUnit: (unit: Omit<Unit, 'id'>) => void;
  updateUnit: (id: string, updates: Partial<Unit>) => void;
  addLine: (line: Omit<ProductionLine, 'id'>) => void;
  updateLine: (id: string, updates: Partial<ProductionLine>) => void;
  deleteLine: (id: string) => void;
  addBuyer: (buyer: Omit<Buyer, 'id'>) => void;
  updateBuyer: (id: string, updates: Partial<Buyer>) => void;
  addStyle: (style: Omit<Style, 'id'>) => void;
  addMachine: (machine: Omit<Machine, 'id'>) => void;
  updateMachine: (id: string, updates: Partial<Machine>) => void;
  updateCalendarDay: (dateStr: string, updates: Partial<CalendarDay>) => void;
  bulkUpdateCalendar: (days: CalendarDay[]) => void;
  addHoliday: (holiday: Omit<HolidayEntry, 'id'>) => void;
  removeHoliday: (id: string) => void;
  updateProcessOffset: (id: string, updates: Partial<ProcessOffsetSetting>) => void;
  setPrtEmbMode: (mode: PrtEmbMode) => void;
  addRampProfile: (profile: Omit<RampProfile, 'id'>) => void;
  updateRampProfile: (id: string, updates: Partial<RampProfile>) => void;
  deleteRampProfile: (id: string) => void;

  // Import & Audit
  addImportLog: (log: Omit<ImportLog, 'id'>) => void;
  logAction: (actionType: AuditLog['actionType'], moduleName: string, details: string) => void;
  clearAuditLogs: () => void;

  // Capacity Auto-Resolver
  conflicts: ConflictRecord[];
  lastAutoResolveProposal: AutoResolveProposal | null;
  autoResolveCapacity: () => AutoResolveProposal;
  undoAutoResolve: () => void;

  // Demo reset
  resetToDemoData: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const LOCAL_STORAGE_KEY_PREFIX = 'turag_v4_';

function getInitialState<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY_PREFIX + key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
}

function runResequenceAcrossPlans(
  allPlans: PlanCard[],
  lines: ProductionLine[],
  rampProfiles: RampProfile[],
  calendarContext: CalendarContext,
  offsets: ProcessOffsetSetting[],
  prtEmbMode: PrtEmbMode,
  scope: AutoPlanScope
): PlanCard[] {
  const targetLineIds = new Set<string>(
    scope.all
      ? lines.map(l => l.id)
      : [...(scope.lineId ? [scope.lineId] : []), ...(scope.lineIds || [])]
  );

  if (targetLineIds.size === 0) return allPlans;

  const updatedMap = new Map<string, PlanCard>();

  targetLineIds.forEach(lineId => {
    const line = lines.find(l => l.id === lineId);
    if (!line) return;
    const lineCards = allPlans.filter(p => p.lineId === lineId);
    if (lineCards.length === 0) return;

    const { updatedCards } = resequenceLine({
      line,
      lineCards,
      rampProfiles,
      calendar: calendarContext,
      offsets,
      prtEmbMode
    });
    updatedCards.forEach(c => updatedMap.set(c.id, c));
  });

  return allPlans.map(p => updatedMap.get(p.id) || p);
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() => getInitialState('theme', 'system'));
  const [previewTheme, setPreviewTheme] = useState<ThemeMode | null>(null);
  const [userRole, setUserRoleState] = useState<UserRole>(() => getInitialState('role', 'Lead Planner'));
  const [accessRole, setAccessRoleState] = useState<AccessRole>(() => getInitialState('access_role', 'Admin'));
  const [userName] = useState<string>('Asif Alam (Planner)');
  const [activeTab, setActiveTab] = useState<ModuleTab>('planning');
  const [selectedOrderForAllocation, setSelectedOrderForAllocation] = useState<string | null>(null);

  const [factories, setFactories] = useState<Factory[]>(() => getInitialState('factories', INITIAL_FACTORIES));
  const [units, setUnits] = useState<Unit[]>(() => getInitialState('units', INITIAL_UNITS));
  const [lines, setLines] = useState<ProductionLine[]>(() => getInitialState('lines', INITIAL_LINES));
  const [plans, setPlans] = useState<PlanCard[]>(() => getInitialState('plans', INITIAL_PLANS));
  const [buyers, setBuyers] = useState<Buyer[]>(() => getInitialState('buyers', INITIAL_BUYERS));
  const [styles, setStyles] = useState<Style[]>(() => getInitialState('styles', INITIAL_STYLES));
  const [categories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [machines, setMachines] = useState<Machine[]>(() => getInitialState('machines', INITIAL_MACHINES));
  const [calendarData, setCalendarData] = useState<Record<string, CalendarDay>>(() =>
    getInitialState('calendar', generateCalendarDays('2026-08-01', 1095))
  );
  const [holidays, setHolidays] = useState<HolidayEntry[]>(() => getInitialState('holidays', INITIAL_HOLIDAYS));
  const [rampProfiles, setRampProfiles] = useState<RampProfile[]>(() =>
    getInitialState('ramp_profiles', DEFAULT_RAMP_PROFILES)
  );
  const [processOffsets, setProcessOffsets] = useState<ProcessOffsetSetting[]>(() =>
    getInitialState('process_offsets', DEFAULT_PROCESS_OFFSETS)
  );
  const [prtEmbMode, setPrtEmbModeState] = useState<PrtEmbMode>(() => getInitialState('prt_emb_mode', 'parallel'));
  const [importLogs, setImportLogs] = useState<ImportLog[]>(() => getInitialState('import_logs', INITIAL_IMPORT_LOGS));
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => getInitialState('audit_logs', INITIAL_AUDIT_LOGS));

  const [lastAutoResolveProposal, setLastAutoResolveProposal] = useState<AutoResolveProposal | null>(null);
  const [lastPlanToast, setLastPlanToast] = useState<PlanToastState | null>(null);

  // Sync legacy plants/floors views from factories/units
  const plants: Plant[] = useMemo(
    () =>
      factories.map(f => ({
        id: f.id,
        name: f.name,
        code: f.code,
        location: f.location,
        totalLines: lines.filter(l => (l.factoryId || l.plantId) === f.id).length,
        status: f.status,
        weeklyOffDay: f.weeklyOffDay,
        isBulkCapacityOnly: f.isBulkCapacityOnly
      })),
    [factories, lines]
  );

  const floors: Floor[] = useMemo(
    () =>
      units.map(u => {
        const fac = factories.find(f => f.id === u.factoryId);
        return {
          id: u.id,
          name: `${fac?.name || 'Factory'} — ${u.name}`,
          plantId: u.factoryId,
          floorNo: u.floorNo ?? 1,
          lineCount: lines.filter(l => (l.unitId || l.floorId) === u.id).length
        };
      }),
    [units, factories, lines]
  );

  // Persistence effects
  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'theme', JSON.stringify(theme));
  }, [theme]);

  useEffect(() => {
    const activeTheme = previewTheme ?? theme;
    const root = document.documentElement;

    const applyDomTheme = () => {
      root.setAttribute('data-theme', activeTheme);
      if (
        activeTheme === 'dark' ||
        activeTheme === 'navy' ||
        activeTheme === 'emerald' ||
        activeTheme === 'charcoal' ||
        activeTheme === 'amber'
      ) {
        root.classList.add('dark');
      } else if (activeTheme === 'light') {
        root.classList.remove('dark');
      } else {
        const isSystemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (isSystemDark) root.classList.add('dark');
        else root.classList.remove('dark');
      }
    };

    applyDomTheme();

    if (activeTheme === 'system') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      mql.addEventListener('change', applyDomTheme);
      return () => mql.removeEventListener('change', applyDomTheme);
    }
  }, [theme, previewTheme]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'role', JSON.stringify(userRole));
  }, [userRole]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'access_role', JSON.stringify(accessRole));
  }, [accessRole]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'factories', JSON.stringify(factories));
  }, [factories]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'units', JSON.stringify(units));
  }, [units]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'plans', JSON.stringify(plans));
  }, [plans]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'lines', JSON.stringify(lines));
  }, [lines]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'buyers', JSON.stringify(buyers));
  }, [buyers]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'styles', JSON.stringify(styles));
  }, [styles]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'machines', JSON.stringify(machines));
  }, [machines]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'calendar', JSON.stringify(calendarData));
  }, [calendarData]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'holidays', JSON.stringify(holidays));
  }, [holidays]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'ramp_profiles', JSON.stringify(rampProfiles));
  }, [rampProfiles]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'process_offsets', JSON.stringify(processOffsets));
  }, [processOffsets]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'prt_emb_mode', JSON.stringify(prtEmbMode));
  }, [prtEmbMode]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'import_logs', JSON.stringify(importLogs));
  }, [importLogs]);

  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY_PREFIX + 'audit_logs', JSON.stringify(auditLogs));
  }, [auditLogs]);

  const calendarContext: CalendarContext = useMemo(
    () => ({
      weeklyOffDay: 5,
      holidays,
      calendarData
    }),
    [holidays, calendarData]
  );

  // Derived daily plans for every card (8 FRP processes)
  const dailyPlansByCard = useMemo(() => {
    const map: Record<string, Record<ProcessKey, DailyPlan[]>> = {};

    // Group allocated plans by line
    const byLine = new Map<string, PlanCard[]>();
    const unallocated: PlanCard[] = [];

    plans.forEach(p => {
      if (p.lineId) {
        const arr = byLine.get(p.lineId) || [];
        arr.push(p);
        byLine.set(p.lineId, arr);
      } else {
        unallocated.push(p);
      }
    });

    byLine.forEach((lineCards, lineId) => {
      const line = lines.find(l => l.id === lineId);
      if (!line) return;
      const { dailyPlansByCard: lineDaily } = resequenceLine({
        line,
        lineCards,
        rampProfiles,
        calendar: calendarContext,
        offsets: processOffsets,
        prtEmbMode
      });
      Object.assign(map, lineDaily);
    });

    // Also compute preview FRP for unallocated orders if needed
    unallocated.forEach(card => {
      const route: ProcessRoute = card.route || 'Solid';
      const syntheticSew: DailyPlan[] = [];
      map[card.id] = generateProcessPlans({
        allocationId: card.id,
        route,
        sewingDays: syntheticSew,
        calendar: calendarContext,
        offsets: processOffsets,
        prtEmbMode
      });
    });

    return map;
  }, [plans, lines, rampProfiles, calendarContext, processOffsets, prtEmbMode]);

  const exceptions: PlanException[] = useMemo(
    () => computePlanExceptions(plans, lines, dailyPlansByCard),
    [plans, lines, dailyPlansByCard]
  );

  // Logging function
  const logAction = useCallback(
    (actionType: AuditLog['actionType'], moduleName: string, details: string) => {
      const newLog: AuditLog = {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userRole,
        userName: `${userName} [${accessRole}]`,
        moduleName,
        actionType,
        timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
        details
      };
      setAuditLogs(prev => [newLog, ...prev]);
    },
    [userRole, userName, accessRole]
  );

  const setTheme = (mode: ThemeMode) => setThemeState(mode);
  const setUserRole = (role: UserRole) => {
    setUserRoleState(role);
    logAction('Update', 'System Header', `Switched planner persona to ${role}`);
  };
  const setAccessRole = (role: AccessRole) => {
    setAccessRoleState(role);
    logAction('Update', 'User Control', `Switched active access control role to ${role}`);
  };

  // Central Auto-Plan function with Undo Toast
  const commitWithAutoPlan = useCallback(
    (
      nextPlansInput: PlanCard[],
      scope: AutoPlanScope,
      toastMessage: string,
      auditAction: AuditLog['actionType'] = 'AUTO_PLAN',
      auditModule: string = 'Planning Board',
      auditDetails?: string
    ) => {
      const prevSnapshot = plans;
      const resequenced = runResequenceAcrossPlans(
        nextPlansInput,
        lines,
        rampProfiles,
        calendarContext,
        processOffsets,
        prtEmbMode,
        scope
      );
      setPlans(resequenced);
      setLastPlanToast({
        id: `toast-${Date.now()}`,
        message: toastMessage,
        prevPlans: prevSnapshot
      });
      logAction(auditAction, auditModule, auditDetails || toastMessage);
    },
    [plans, lines, rampProfiles, calendarContext, processOffsets, prtEmbMode, logAction]
  );

  const autoPlan = useCallback(
    (scope: AutoPlanScope, summaryLabel?: string) => {
      const msg = summaryLabel || (scope.all ? 'Auto-plan recalculated across all lines' : 'Auto-plan updated line schedule');
      commitWithAutoPlan(plans, scope, msg, 'AUTO_PLAN', 'Planning Engine', msg);
    },
    [plans, commitWithAutoPlan]
  );

  const undoAutoPlan = () => {
    if (!lastPlanToast) return;
    setPlans(lastPlanToast.prevPlans);
    logAction('Update', 'Planning Engine', `Undid automatic re-plan: "${lastPlanToast.message}"`);
    setLastPlanToast(null);
  };

  const dismissPlanToast = () => setLastPlanToast(null);

  // Plan Mutations (all trigger auto-plan automatically)
  const addPlan = (planData: Omit<PlanCard, 'id'>) => {
    const line = lines.find(l => l.id === planData.lineId);
    const ops = planData.operators ?? line?.operators ?? 40;
    const hlp = planData.helpers ?? line?.helpers ?? 10;
    const hrs = planData.hoursPerDay ?? line?.workingHours ?? 11;
    const eff = planData.planEff ?? planData.efficiencyPercent ?? line?.targetEfficiency ?? 60;
    const dt = calcDayTarget(ops, hlp, hrs, eff, planData.smv || 10);

    const newPlan: PlanCard = {
      ...planData,
      id: `po-${Date.now()}`,
      operators: ops,
      helpers: hlp,
      hoursPerDay: hrs,
      planEff: eff,
      efficiencyPercent: eff,
      dayTarget: dt,
      plannedPcsPerDay: dt,
      route: planData.route || 'Solid',
      rampProfileId: planData.rampProfileId || rampProfiles[0]?.id || 'ramp-standard-500',
      originalQty: planData.originalQty ?? planData.orderQty
    };

    const next = [newPlan, ...plans];
    if (newPlan.lineId) {
      commitWithAutoPlan(
        next,
        { lineId: newPlan.lineId },
        `Auto-planned PO ${newPlan.poNumber} on Line ${line?.lineNo || newPlan.lineId}`,
        'Create',
        'Planning Board',
        `Created plan ${newPlan.poNumber} (${newPlan.buyer} — ${newPlan.orderQty.toLocaleString()} pcs, ${newPlan.route}) on Line ${line?.lineNo || newPlan.lineId}`
      );
    } else {
      setPlans(next);
      logAction('Create', 'Order Database', `Created unallocated order ${newPlan.poNumber} (${newPlan.buyer} — ${newPlan.orderQty.toLocaleString()} pcs, ${newPlan.route})`);
    }
  };

  const updatePlan = (id: string, updates: Partial<PlanCard>) => {
    const existing = plans.find(p => p.id === id);
    if (!existing) return;

    const next = plans.map(p => (p.id === id ? { ...p, ...updates } : p));
    const affectedLineIds = new Set<string>();
    if (existing.lineId) affectedLineIds.add(existing.lineId);
    if (updates.lineId) affectedLineIds.add(updates.lineId);

    if (affectedLineIds.size > 0) {
      commitWithAutoPlan(
        next,
        { lineIds: Array.from(affectedLineIds) },
        `Auto-plan updated for PO ${existing.poNumber}`,
        'Update',
        'Planning Board',
        `Updated PO ${existing.poNumber} (${Object.keys(updates).join(', ')}) and recalculated schedule`
      );
    } else {
      setPlans(next);
      logAction('Update', 'Order Database', `Updated order ${existing.poNumber}`);
    }
  };

  const deletePlan = (id: string) => {
    const target = plans.find(p => p.id === id);
    const next = plans.filter(p => p.id !== id);
    if (target?.lineId) {
      commitWithAutoPlan(
        next,
        { lineId: target.lineId },
        `Removed PO ${target.poNumber} and re-sequenced line`,
        'Delete',
        'Planning Board',
        `Deleted order card ${target.poNumber} and re-sequenced remaining line allocations`
      );
    } else {
      setPlans(next);
      logAction('Delete', 'Order Database', `Deleted order ${target?.poNumber || id}`);
    }
  };

  const splitPlan = (
    planId: string,
    line2Id: string,
    splitQtyLine1: number,
    splitQtyLine2: number,
    startDate2: string,
    endDate2: string,
    portionBOverrides?: { operators?: number; planEff?: number }
  ) => {
    const parentPlan = plans.find(p => p.id === planId);
    if (!parentPlan) return;

    const parentLine = lines.find(l => l.id === parentPlan.lineId);
    const line2 = lines.find(l => l.id === line2Id);

    const opsB = portionBOverrides?.operators ?? line2?.operators ?? parentPlan.operators ?? 40;
    const hlpB = line2?.helpers ?? parentPlan.helpers ?? 8;
    const hrsB = line2?.workingHours ?? parentPlan.hoursPerDay ?? 11;
    const effB = portionBOverrides?.planEff ?? line2?.targetEfficiency ?? parentPlan.planEff ?? 60;
    const dayTargetB = calcDayTarget(opsB, hlpB, hrsB, effB, parentPlan.smv || 10);

    const portionA: PlanCard = {
      ...parentPlan,
      id: `${parentPlan.id}-A`,
      poNumber: `${parentPlan.poNumber}-A`,
      orderQty: splitQtyLine1,
      sewnQty: Math.min(parentPlan.sewnQty, splitQtyLine1),
      splitInfo: {
        isSplit: true,
        parentPoNumber: parentPlan.splitInfo?.parentPoNumber || parentPlan.poNumber,
        splitIndex: 1,
        originalQty: parentPlan.splitInfo?.originalQty || parentPlan.originalQty || parentPlan.orderQty,
        portionQty: splitQtyLine1
      }
    };

    const portionB: PlanCard = {
      ...parentPlan,
      id: `${parentPlan.id}-B`,
      poNumber: `${parentPlan.poNumber}-B`,
      orderQty: splitQtyLine2,
      sewnQty: Math.max(0, parentPlan.sewnQty - splitQtyLine1),
      lineId: line2Id,
      startDate: startDate2,
      endDate: endDate2,
      operators: opsB,
      helpers: hlpB,
      hoursPerDay: hrsB,
      planEff: effB,
      efficiencyPercent: effB,
      dayTarget: dayTargetB,
      plannedPcsPerDay: dayTargetB,
      overrides: undefined,
      processStartOverrides: undefined,
      splitInfo: {
        isSplit: true,
        parentPoNumber: parentPlan.splitInfo?.parentPoNumber || parentPlan.poNumber,
        splitIndex: 2,
        originalQty: parentPlan.splitInfo?.originalQty || parentPlan.originalQty || parentPlan.orderQty,
        portionQty: splitQtyLine2
      }
    };

    const next = [portionA, portionB, ...plans.filter(p => p.id !== planId)];
    const affected = [parentPlan.lineId, line2Id].filter(Boolean);

    commitWithAutoPlan(
      next,
      { lineIds: affected },
      `Split PO ${parentPlan.poNumber} across Line ${parentLine?.lineNo || parentPlan.lineId} & Line ${line2?.lineNo || line2Id}`,
      'Split',
      'Planning Board',
      `Split PO ${parentPlan.poNumber} (${parentPlan.orderQty.toLocaleString()} pcs) into ${splitQtyLine1.toLocaleString()} pcs on Line ${parentLine?.lineNo} and ${splitQtyLine2.toLocaleString()} pcs on Line ${line2?.lineNo}`
    );
  };

  const revertSplitPlan = (planId: string) => {
    const targetPlan = plans.find(p => p.id === planId);
    if (!targetPlan || !targetPlan.splitInfo?.isSplit) return;

    const parentPoNumber = targetPlan.splitInfo.parentPoNumber;
    const splitGroup = plans.filter(p => p.splitInfo?.parentPoNumber === parentPoNumber);
    if (splitGroup.length === 0) return;

    const combinedQty = splitGroup.reduce((acc, curr) => acc + curr.orderQty, 0);
    const combinedSewn = splitGroup.reduce((acc, curr) => acc + curr.sewnQty, 0);
    const affectedLines = Array.from(new Set(splitGroup.map(c => c.lineId).filter(Boolean)));

    const mergedPlan: PlanCard = {
      ...splitGroup[0],
      id: `po-${Date.now()}`,
      poNumber: parentPoNumber || splitGroup[0].poNumber.replace(/-[AB]$/, ''),
      orderQty: combinedQty,
      sewnQty: combinedSewn,
      splitInfo: undefined
    };

    const next = [mergedPlan, ...plans.filter(p => p.splitInfo?.parentPoNumber !== parentPoNumber)];
    commitWithAutoPlan(
      next,
      { lineIds: affectedLines },
      `Reverted split for ${parentPoNumber} (${combinedQty.toLocaleString()} pcs)`,
      'Update',
      'Planning Board',
      `Reverted split for ${parentPoNumber}, merged back to single order of ${combinedQty.toLocaleString()} pcs.`
    );
  };

  const reassignPlanLineDate = (
    planId: string,
    newLineId: string,
    newStartDateStr: string,
    newEndDateStr?: string,
    overrideReason?: string
  ) => {
    const target = plans.find(p => p.id === planId);
    if (!target) return;

    const targetLine = lines.find(l => l.id === newLineId);
    const oldLineId = target.lineId;
    const safeStart = shiftWorkingDays(newStartDateStr, 0, calendarContext);

    const next = plans.map(p => {
      if (p.id !== planId) return p;
      const ops = targetLine?.operators ?? p.operators ?? 40;
      const hlp = targetLine?.helpers ?? p.helpers ?? 8;
      const hrs = targetLine?.workingHours ?? p.hoursPerDay ?? 11;
      const eff = targetLine?.targetEfficiency ?? p.planEff ?? 60;

      // Clear prior sewing date overrides when moving dates so plan cleanly re-flows from new start
      return {
        ...p,
        lineId: newLineId,
        startDate: safeStart,
        endDate: newEndDateStr || p.endDate,
        operators: ops,
        helpers: hlp,
        hoursPerDay: hrs,
        planEff: eff,
        efficiencyPercent: eff,
        dayTarget: calcDayTarget(ops, hlp, hrs, eff, p.smv || 10),
        overrides: undefined
      };
    });

    const affected = Array.from(new Set([oldLineId, newLineId].filter(Boolean)));
    commitWithAutoPlan(
      next,
      { lineIds: affected },
      `Moved PO ${target.poNumber} to Line ${targetLine?.lineNo || newLineId} (${safeStart})`,
      overrideReason ? 'MANUAL_OVERRIDE' : 'Update',
      'Planning Board',
      `Moved PO ${target.poNumber} to Line ${targetLine?.lineNo || newLineId} starting ${safeStart}${overrideReason ? ` — Reason: ${overrideReason}` : ''}`
    );
  };

  // Allocation drawer action (from Line Allocation or Order Database)
  const allocateOrderToLine: AppContextType['allocateOrderToLine'] = ({
    sourceOrderId,
    cardData,
    lineId,
    allocatedQty,
    priority,
    operators,
    helpers,
    hoursPerDay,
    planEff,
    rampProfileId,
    startDate,
    autoSuggested
  }) => {
    const line = lines.find(l => l.id === lineId);
    const existingLineCards = plans.filter(p => p.lineId === lineId);
    const nextPriority = priority ?? existingLineCards.length + 1;
    const safeStart = shiftWorkingDays(startDate, 0, calendarContext);

    let nextPlans = [...plans];
    let poLabel = '';

    if (sourceOrderId) {
      const source = plans.find(p => p.id === sourceOrderId);
      if (!source) return;
      poLabel = source.poNumber;
      const dayTarget = calcDayTarget(operators, helpers, hoursPerDay, planEff, source.smv || 10);

      // If source is currently unallocated and we allocate the whole quantity, assign directly
      if (!source.lineId && allocatedQty >= source.orderQty) {
        nextPlans = plans.map(p =>
          p.id === sourceOrderId
            ? {
                ...p,
                lineId,
                priority: nextPriority,
                orderQty: allocatedQty,
                operators,
                helpers,
                hoursPerDay,
                planEff,
                efficiencyPercent: planEff,
                dayTarget,
                plannedPcsPerDay: dayTarget,
                rampProfileId,
                startDate: safeStart,
                autoSuggested: Boolean(autoSuggested)
              }
            : p
        );
      } else if (!source.lineId && allocatedQty < source.orderQty) {
        // Partial allocation from unallocated order: reduce unallocated balance and add allocated card
        const allocCard: PlanCard = {
          ...source,
          id: `po-${Date.now()}`,
          poNumber: `${source.poNumber}-L${line?.lineNo || '1'}`,
          lineId,
          priority: nextPriority,
          orderQty: allocatedQty,
          originalQty: source.originalQty || source.orderQty,
          operators,
          helpers,
          hoursPerDay,
          planEff,
          efficiencyPercent: planEff,
          dayTarget,
          plannedPcsPerDay: dayTarget,
          rampProfileId,
          startDate: safeStart,
          autoSuggested: Boolean(autoSuggested),
          splitInfo: {
            isSplit: true,
            parentPoNumber: source.poNumber,
            splitIndex: 1,
            originalQty: source.originalQty || source.orderQty,
            portionQty: allocatedQty
          }
        };
        nextPlans = [
          allocCard,
          ...plans.map(p => (p.id === sourceOrderId ? { ...p, orderQty: p.orderQty - allocatedQty } : p))
        ];
      } else {
        // Additional allocation referencing an existing order
        const allocCard: PlanCard = {
          ...source,
          id: `po-${Date.now()}`,
          poNumber: `${source.poNumber}-L${line?.lineNo || '1'}`,
          lineId,
          priority: nextPriority,
          orderQty: allocatedQty,
          sewnQty: 0,
          operators,
          helpers,
          hoursPerDay,
          planEff,
          efficiencyPercent: planEff,
          dayTarget,
          plannedPcsPerDay: dayTarget,
          rampProfileId,
          startDate: safeStart,
          overrides: undefined,
          processStartOverrides: undefined,
          autoSuggested: Boolean(autoSuggested),
          splitInfo: {
            isSplit: true,
            parentPoNumber: source.splitInfo?.parentPoNumber || source.poNumber,
            splitIndex: 2,
            originalQty: source.originalQty || source.orderQty,
            portionQty: allocatedQty
          }
        };
        nextPlans = [allocCard, ...plans];
      }
    } else if (cardData) {
      poLabel = cardData.poNumber;
      const dayTarget = calcDayTarget(operators, helpers, hoursPerDay, planEff, cardData.smv || 10);
      const newCard: PlanCard = {
        ...cardData,
        id: `po-${Date.now()}`,
        lineId,
        priority: nextPriority,
        orderQty: allocatedQty,
        originalQty: cardData.originalQty || allocatedQty,
        operators,
        helpers,
        hoursPerDay,
        planEff,
        efficiencyPercent: planEff,
        dayTarget,
        plannedPcsPerDay: dayTarget,
        rampProfileId,
        startDate: safeStart,
        autoSuggested: Boolean(autoSuggested)
      };
      nextPlans = [newCard, ...plans];
    }

    commitWithAutoPlan(
      nextPlans,
      { lineId },
      `Allocated PO ${poLabel} (${allocatedQty.toLocaleString()} pcs) to Line ${line?.lineNo || lineId}`,
      'AUTO_PLAN',
      'Line Allocation',
      `Allocated PO ${poLabel} (${allocatedQty.toLocaleString()} pcs, P${nextPriority}) to Line ${line?.lineNo || lineId}${autoSuggested ? ' [Auto-suggested]' : ''}`
    );
  };

  const reorderLineAllocations = (lineId: string, orderedCardIds: string[]) => {
    const line = lines.find(l => l.id === lineId);
    const priorityMap = new Map<string, number>();
    orderedCardIds.forEach((cid, idx) => priorityMap.set(cid, idx + 1));

    const next = plans.map(p => {
      if (p.lineId !== lineId) return p;
      const nextPrio = priorityMap.get(p.id);
      return nextPrio !== undefined ? { ...p, priority: nextPrio } : p;
    });

    commitWithAutoPlan(
      next,
      { lineId },
      `Re-sequenced Line ${line?.lineNo || lineId} priority order`,
      'AUTO_PLAN',
      'Line Allocation',
      `Updated priority order on Line ${line?.lineNo || lineId} and recalculated sewing & FRP schedules`
    );
  };

  // Manual Day Override (locks the cell & re-flows remaining unlocked days)
  const setManualDayOverride = (
    cardId: string,
    process: ProcessKey,
    date: string,
    qty: number,
    reason: string,
    note?: string
  ) => {
    const target = plans.find(p => p.id === cardId);
    if (!target) return;

    const key = process === 'SEW' ? date : `${process}:${date}`;
    const entry = {
      qty: Math.max(0, Math.round(qty)),
      reason,
      note,
      locked: true,
      overriddenBy: userName,
      overriddenAt: new Date().toISOString()
    };

    const next = plans.map(p => {
      if (p.id !== cardId) return p;
      const mergedOverrides = { ...(p.overrides || {}), [key]: entry };
      if (process === 'SEW') {
        // Also clean any SEW: prefixed duplicate
        delete mergedOverrides[`SEW:${date}`];
      }
      return { ...p, overrides: mergedOverrides };
    });

    commitWithAutoPlan(
      next,
      target.lineId ? { lineId: target.lineId } : {},
      `Locked ${process} ${date} = ${entry.qty.toLocaleString()} pcs (${reason})`,
      'MANUAL_OVERRIDE',
      'Process Timeline (FRP)',
      `Manual override on PO ${target.poNumber} [${process} @ ${date}] = ${entry.qty.toLocaleString()} pcs (Reason: ${reason}${note ? ` — ${note}` : ''})`
    );
  };

  const toggleCellLock = (cardId: string, process: ProcessKey, date: string) => {
    const target = plans.find(p => p.id === cardId);
    if (!target) return;

    const key = process === 'SEW' ? date : `${process}:${date}`;
    const existing = target.overrides?.[key] || (process === 'SEW' ? target.overrides?.[`SEW:${date}`] : undefined);
    const currentDay = dailyPlansByCard[cardId]?.[process]?.find(d => d.date === date);

    const next = plans.map(p => {
      if (p.id !== cardId) return p;
      const copy = { ...(p.overrides || {}) };
      if (existing?.locked) {
        delete copy[key];
        if (process === 'SEW') delete copy[`SEW:${date}`];
      } else {
        copy[key] = {
          qty: currentDay?.planQty ?? 0,
          reason: existing?.reason || 'Locked by planner',
          locked: true,
          overriddenBy: userName,
          overriddenAt: new Date().toISOString()
        };
      }
      return { ...p, overrides: Object.keys(copy).length > 0 ? copy : undefined };
    });

    commitWithAutoPlan(
      next,
      target.lineId ? { lineId: target.lineId } : {},
      existing?.locked ? `Unlocked ${process} ${date}` : `Locked ${process} ${date}`,
      existing?.locked ? 'RESET_TO_AUTO' : 'MANUAL_OVERRIDE',
      'Process Timeline (FRP)',
      `${existing?.locked ? 'Unlocked' : 'Locked'} ${process} cell on ${date} for PO ${target.poNumber}`
    );
  };

  const resetCellToAuto = (cardId: string, process: ProcessKey, date: string) => {
    const target = plans.find(p => p.id === cardId);
    if (!target) return;

    const key = process === 'SEW' ? date : `${process}:${date}`;
    const next = plans.map(p => {
      if (p.id !== cardId) return p;
      const copy = { ...(p.overrides || {}) };
      delete copy[key];
      if (process === 'SEW') delete copy[`SEW:${date}`];
      return { ...p, overrides: Object.keys(copy).length > 0 ? copy : undefined };
    });

    commitWithAutoPlan(
      next,
      target.lineId ? { lineId: target.lineId } : {},
      `Reset ${process} ${date} to Auto`,
      'RESET_TO_AUTO',
      'Process Timeline (FRP)',
      `Reset ${process} cell on ${date} for PO ${target.poNumber} back to automatic calculation`
    );
  };

  const setProcessStartOverride = (
    cardId: string,
    process: ProcessKey,
    newStartDate: string,
    reason: string,
    shiftDownstreamSewing: boolean,
    requiredSewingStart?: string,
    note?: string
  ) => {
    const target = plans.find(p => p.id === cardId);
    if (!target) return;

    const next = plans.map(p => {
      if (p.id !== cardId) return p;
      const nextProcOverrides = {
        ...(p.processStartOverrides || {}),
        [process]: {
          date: newStartDate,
          reason,
          note,
          overriddenBy: userName,
          overriddenAt: new Date().toISOString()
        }
      };

      if (shiftDownstreamSewing && requiredSewingStart) {
        return {
          ...p,
          startDate: requiredSewingStart,
          processStartOverrides: nextProcOverrides,
          atRisk: false,
          atRiskReason: undefined
        };
      }

      return {
        ...p,
        processStartOverrides: nextProcOverrides,
        atRisk: Boolean(requiredSewingStart && requiredSewingStart > p.startDate),
        atRiskReason:
          requiredSewingStart && requiredSewingStart > p.startDate
            ? `${process} starts ${newStartDate}; sewing kept manual at ${p.startDate}`
            : p.atRiskReason
      };
    });

    commitWithAutoPlan(
      next,
      target.lineId ? { lineId: target.lineId } : {},
      shiftDownstreamSewing && requiredSewingStart
        ? `Shifted ${process} to ${newStartDate} & auto-shifted Sewing to ${requiredSewingStart}`
        : `Overrode ${process} start to ${newStartDate} (kept Sewing manual)`,
      'MANUAL_OVERRIDE',
      'Process Timeline (FRP)',
      `Process start override on PO ${target.poNumber}: ${process} -> ${newStartDate} (Reason: ${reason})${
        shiftDownstreamSewing && requiredSewingStart
          ? `; downstream sewing shifted to ${requiredSewingStart}`
          : '; kept sewing start manual (flagged At Risk)'
      }`
    );
  };

  const resetAllocationToAuto = (cardId: string) => {
    const target = plans.find(p => p.id === cardId);
    if (!target) return;

    const next = plans.map(p =>
      p.id === cardId
        ? { ...p, overrides: undefined, processStartOverrides: undefined, atRisk: false, atRiskReason: undefined }
        : p
    );

    commitWithAutoPlan(
      next,
      target.lineId ? { lineId: target.lineId } : {},
      `Reset PO ${target.poNumber} to Auto-plan`,
      'RESET_TO_AUTO',
      'Process Timeline (FRP)',
      `Cleared all manual overrides on PO ${target.poNumber} and recalculated auto schedule`
    );
  };

  const resetLineToAuto = (lineId: string) => {
    const line = lines.find(l => l.id === lineId);
    const next = plans.map(p =>
      p.lineId === lineId
        ? { ...p, overrides: undefined, processStartOverrides: undefined, atRisk: false, atRiskReason: undefined }
        : p
    );

    commitWithAutoPlan(
      next,
      { lineId },
      `Reset Line ${line?.lineNo || lineId} to Auto-plan`,
      'RESET_TO_AUTO',
      'Planning Board',
      `Cleared all manual overrides on Line ${line?.lineNo || lineId} and recalculated full line sequence`
    );
  };

  const recordProcessActual = (cardId: string, process: ProcessKey, date: string, actualQty: number) => {
    const target = plans.find(p => p.id === cardId);
    if (!target) return;

    const safeActual = Math.max(0, Math.round(actualQty));
    const actualKey = `${process}:${date}`;

    const next = plans.map(p => {
      if (p.id !== cardId) return p;
      const updatedActuals = { ...(p.actuals || {}), [actualKey]: safeActual };

      let updatedSewnQty = p.sewnQty;
      let updatedEndDate = p.endDate;
      let updatedAtRisk = p.atRisk;

      if (process === 'SEW') {
        const sewActualsByDate: Record<string, number> = {};
        let totalSewActual = 0;
        Object.entries(updatedActuals).forEach(([k, v]) => {
          if (k.startsWith('SEW:')) {
            const d = k.slice(4);
            sewActualsByDate[d] = v;
            totalSewActual += v;
          }
        });
        updatedSewnQty = totalSewActual;

        const currentSewDays = dailyPlansByCard[cardId]?.SEW || [];
        const rebal = rebalanceAfterActuals({
          allocationId: cardId,
          orderQty: p.orderQty,
          dayTarget: p.dayTarget || p.plannedPcsPerDay || 500,
          shipDate: p.shipDate || p.updatedEtd || p.etd,
          sewingDays: currentSewDays,
          actualsByDate: sewActualsByDate,
          calendar: calendarContext
        });
        updatedEndDate = rebal.newPed;
        updatedAtRisk = rebal.etdAtRisk;
      }

      return {
        ...p,
        actuals: updatedActuals,
        sewnQty: updatedSewnQty,
        endDate: updatedEndDate,
        atRisk: updatedAtRisk
      };
    });

    setPlans(next);
    logAction(
      'ACTUAL_ENTRY',
      'Process Timeline (FRP)',
      `Recorded actual output for PO ${target.poNumber} [${process} @ ${date}] = ${safeActual.toLocaleString()} pcs`
    );
  };

  // Import parsed Turag Nov-2026 CSV/Excel rows into live factories/units/lines/plans
  const importTuragCsvRows = (rows: ParsedTuragCsvRow[], fileName: string, replaceExisting: boolean = false) => {
    const facList = [...factories];
    const unitList = [...units];
    const lineList = [...lines];
    const buyerList = [...buyers];

    const getOrCreateFactory = (name: string): Factory => {
      const existing = facList.find(f => f.name.toLowerCase() === name.toLowerCase());
      if (existing) return existing;
      const created: Factory = {
        id: `fac-${name.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString().slice(-3)}`,
        name,
        code: name.slice(0, 3).toUpperCase(),
        location: 'Bangladesh',
        weeklyOffDay: 5,
        isBulkCapacityOnly: name.toLowerCase().includes('tarasima'),
        status: 'Operational'
      };
      facList.push(created);
      return created;
    };

    const getOrCreateUnit = (factoryId: string, unitName: string): Unit => {
      const existing = unitList.find(
        u => u.factoryId === factoryId && u.name.toLowerCase() === unitName.toLowerCase()
      );
      if (existing) return existing;
      const created: Unit = {
        id: `unit-${factoryId}-${unitName.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        factoryId,
        name: unitName,
        code: unitName.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()
      };
      unitList.push(created);
      return created;
    };

    const getOrCreateLine = (
      factory: Factory,
      unit: Unit,
      lineNo: string,
      ops: number,
      hlp: number,
      hrs: number,
      eff: number
    ): ProductionLine => {
      const existing = lineList.find(
        l =>
          (l.factoryId || l.plantId) === factory.id &&
          (l.unitId || l.floorId) === unit.id &&
          l.lineNo.toLowerCase() === lineNo.toLowerCase()
      );
      if (existing) return existing;
      const isMerged = /[+\/]/.test(lineNo);
      const mergedOf = isMerged ? lineNo.split(/[+\/]/).map(s => s.trim()).filter(Boolean) : [];
      const finalOps = ops || 38;
      const finalHlp = hlp || 8;
      const created: ProductionLine = {
        id: `line-imp-${factory.code.toLowerCase()}-${unit.code.toLowerCase()}-${lineNo.replace(/[^a-zA-Z0-9]/g, '_')}`,
        lineNo,
        plantId: factory.id,
        floorId: unit.id,
        factoryId: factory.id,
        unitId: unit.id,
        machinesCount: Math.max(finalOps, 30),
        operators: finalOps,
        helpers: finalHlp,
        manpower: finalOps + finalHlp,
        workingHours: hrs || 11,
        targetEfficiency: eff || 60,
        supervisor: `${factory.name} Line ${lineNo}`,
        status: 'Active',
        isMerged,
        mergedOf,
        productCapabilities: []
      };
      lineList.push(created);
      return created;
    };

    const importedCards: PlanCard[] = [];

    rows.forEach((row, idx) => {
      const fac = getOrCreateFactory(row.factory);
      const unit = getOrCreateUnit(fac.id, row.unit);
      const line = getOrCreateLine(fac, unit, row.lineNo, row.operators, row.helpers, row.workingHours, row.planEff);

      if (row.buyer && !buyerList.some(b => b.name.toLowerCase() === row.buyer.toLowerCase())) {
        buyerList.push({
          id: `b-imp-${idx}-${Date.now().toString().slice(-3)}`,
          name: row.buyer,
          code: row.buyer.slice(0, 4).toUpperCase(),
          country: 'International',
          contactEmail: 'planning@turag.com',
          paymentTerms: 'LC 60 Days'
        });
      }

      const dayKeys = Object.keys(row.dailySewingQty).sort();
      const startDate = row.sewingStartDate || dayKeys[0] || '2026-11-01';
      const endDate = row.sewingEndDate || dayKeys[dayKeys.length - 1] || startDate;

      // Preserve imported daily quantities as locked sewing schedule so exact Nov-26 totals match 100%
      const overrides: Record<string, { qty: number; reason: string; locked: boolean }> = {};
      dayKeys.forEach(d => {
        overrides[d] = { qty: row.dailySewingQty[d], reason: 'Imported from Turag Plan CSV', locked: true };
      });

      const poLabel = row.erpRaw || `${row.buyer.slice(0, 3).toUpperCase()}-${row.rowIndex}`;
      importedCards.push({
        id: `po-imp-${row.rowIndex}-${Date.now().toString().slice(-4)}`,
        poNumber: poLabel,
        erpNos: row.erpNos,
        buyer: row.buyer,
        merchandiser: row.merchandiser,
        style: row.item,
        item: row.item,
        category: row.item,
        color: row.route,
        combo: row.routeRaw || row.route,
        route: row.route,
        originalQty: row.originalOrderQty || row.monthTotalPcs,
        orderQty: row.monthTotalPcs || row.originalOrderQty,
        sewnQty: 0,
        shippedQty: 0,
        smv: row.smv || 10,
        fob: row.cmPerPc > 0 ? Number((row.cmPerPc / 35).toFixed(2)) : 3.0,
        cm: row.cmPerPc > 0 ? Number((row.cmPerPc / 120).toFixed(2)) : 0.85,
        cmPerPc: row.cmPerPc,
        startDate,
        endDate,
        lineId: line.id,
        priority: row.priority,
        operators: row.operators || line.operators,
        helpers: row.helpers || line.helpers,
        hoursPerDay: row.workingHours || line.workingHours,
        planEff: row.planEff || line.targetEfficiency,
        efficiencyPercent: row.planEff || line.targetEfficiency,
        dayTarget: row.dayTarget,
        plannedPcsPerDay: row.dayTarget,
        rampProfileId: 'ramp-standard-500',
        presentStatus: 'Sewing',
        runStatus: 'Not started',
        etd: row.shipDate || endDate,
        updatedEtd: row.shipDate || endDate,
        shipDate: row.shipDate || endDate,
        shipMonth: row.shipMonth || "Nov'26",
        overrides: Object.keys(overrides).length > 0 ? overrides : undefined
      });
    });

    setFactories(facList);
    setUnits(unitList);
    setLines(lineList);
    setBuyers(buyerList);
    setPlans(prev => (replaceExisting ? importedCards : [...importedCards, ...prev]));

    addImportLog({
      fileName,
      targetModule: 'Planning Board',
      totalRows: rows.length,
      validRows: importedCards.length,
      duplicateCount: 0,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
      userRole,
      status: 'Success'
    });

    logAction(
      'AUTO_PLAN',
      'Excel Upload',
      `Imported ${importedCards.length} Turag line plan rows from ${fileName} across ${facList.length} factories & ${lineList.length} lines.`
    );
  };

  // Factory / Unit / Line / Master Data Actions
  const addFactory = (factoryData: Omit<Factory, 'id'>) => {
    const created: Factory = { ...factoryData, id: `fac-${Date.now()}` };
    setFactories(prev => [...prev, created]);
    logAction('Create', 'Factory & Facilities', `Added factory ${created.name} (${created.code})`);
  };

  const updateFactory = (id: string, updates: Partial<Factory>) => {
    setFactories(prev => prev.map(f => (f.id === id ? { ...f, ...updates } : f)));
    logAction('Update', 'Factory & Facilities', `Updated factory ${id}`);
  };

  const addUnit = (unitData: Omit<Unit, 'id'>) => {
    const created: Unit = { ...unitData, id: `unit-${Date.now()}` };
    setUnits(prev => [...prev, created]);
    logAction('Create', 'Factory & Facilities', `Added unit ${created.name} under factory ${created.factoryId}`);
  };

  const updateUnit = (id: string, updates: Partial<Unit>) => {
    setUnits(prev => prev.map(u => (u.id === id ? { ...u, ...updates } : u)));
    logAction('Update', 'Factory & Facilities', `Updated unit ${id}`);
  };

  const addLine = (lineData: Omit<ProductionLine, 'id'>) => {
    const newId = `line-${Date.now().toString().slice(-5)}`;
    const ops = lineData.operators ?? Math.max(1, Math.round(lineData.manpower * 0.8));
    const hlp = lineData.helpers ?? Math.max(0, lineData.manpower - ops);
    const newLine: ProductionLine = {
      ...lineData,
      id: newId,
      operators: ops,
      helpers: hlp,
      manpower: ops + hlp,
      factoryId: lineData.factoryId || lineData.plantId,
      unitId: lineData.unitId || lineData.floorId
    };
    setLines(prev => [...prev, newLine]);
    logAction(
      'Create',
      'Factory & Facilities',
      `Added ${newLine.isMerged ? 'merged ' : ''}line ${newLine.lineNo} (${ops} ops + ${hlp} helpers, ${newLine.workingHours}h/d, ${newLine.targetEfficiency}% eff)`
    );
  };

  const updateLine = (id: string, updates: Partial<ProductionLine>) => {
    const nextLines = lines.map(l => {
      if (l.id !== id) return l;
      const merged = { ...l, ...updates };
      if (updates.operators !== undefined || updates.helpers !== undefined) {
        merged.manpower = (merged.operators ?? 0) + (merged.helpers ?? 0);
      }
      return merged;
    });
    setLines(nextLines);
    const targetLine = nextLines.find(l => l.id === id);
    // Automatically re-plan allocations on that line when line parameters change
    const updatedPlans = runResequenceAcrossPlans(
      plans,
      nextLines,
      rampProfiles,
      calendarContext,
      processOffsets,
      prtEmbMode,
      { lineId: id }
    );
    setPlans(updatedPlans);
    logAction('Update', 'Factory & Facilities', `Updated line ${targetLine?.lineNo || id} and auto-recalculated its schedule`);
  };

  const deleteLine = (id: string) => {
    const target = lines.find(l => l.id === id);
    const hasAllocations = plans.some(p => p.lineId === id);
    if (hasAllocations) return; // Guarded: UI offers "Set Inactive" instead
    setLines(prev => prev.filter(l => l.id !== id));
    logAction('Delete', 'Factory & Facilities', `Deleted production line ${target?.lineNo || id}`);
  };

  const addBuyer = (buyerData: Omit<Buyer, 'id'>) => {
    const newBuyer = { ...buyerData, id: `b-${Date.now()}` };
    setBuyers(prev => [...prev, newBuyer]);
    logAction('Create', 'Master Data', `Added buyer ${newBuyer.name} (${newBuyer.country})`);
  };

  const updateBuyer = (id: string, updates: Partial<Buyer>) => {
    setBuyers(prev => prev.map(b => (b.id === id ? { ...b, ...updates } : b)));
    logAction('Update', 'Master Data', `Updated buyer ${id}`);
  };

  const addStyle = (styleData: Omit<Style, 'id'>) => {
    const newStyle = { ...styleData, id: `sty-${Date.now()}` };
    setStyles(prev => [...prev, newStyle]);
    logAction('Create', 'Master Data', `Added style master ${newStyle.code} (${newStyle.category})`);
  };

  const addMachine = (machineData: Omit<Machine, 'id'>) => {
    const newMachine = { ...machineData, id: `m-${Date.now()}` };
    setMachines(prev => [...prev, newMachine]);
    logAction('Create', 'Master Data', `Added machine ${newMachine.code} (${newMachine.type})`);
  };

  const updateMachine = (id: string, updates: Partial<Machine>) => {
    setMachines(prev => prev.map(m => (m.id === id ? { ...m, ...updates } : m)));
    logAction('Update', 'Master Data', `Updated machine status for ID ${id}`);
  };

  const updateCalendarDay = (dateStr: string, updates: Partial<CalendarDay>) => {
    const nextCal = {
      ...calendarData,
      [dateStr]: {
        ...(calendarData[dateStr] || { dateStr, workingHours: 11, shifts: 1, otHours: 3, isHoliday: false }),
        ...updates
      }
    };
    setCalendarData(nextCal);
    const nextCtx: CalendarContext = { weeklyOffDay: 5, holidays, calendarData: nextCal };
    const reseq = runResequenceAcrossPlans(plans, lines, rampProfiles, nextCtx, processOffsets, prtEmbMode, { all: true });
    setPlans(reseq);
    logAction('AUTO_PLAN', 'Working Calendar', `Modified calendar ${dateStr} and recalculated all affected line & FRP dates`);
  };

  const bulkUpdateCalendar = (days: CalendarDay[]) => {
    const copy = { ...calendarData };
    days.forEach(d => {
      copy[d.dateStr] = d;
    });
    setCalendarData(copy);
    const nextCtx: CalendarContext = { weeklyOffDay: 5, holidays, calendarData: copy };
    const reseq = runResequenceAcrossPlans(plans, lines, rampProfiles, nextCtx, processOffsets, prtEmbMode, { all: true });
    setPlans(reseq);
    logAction('AUTO_PLAN', 'Working Calendar', `Bulk updated ${days.length} days and recalculated schedules`);
  };

  const addHoliday = (holiday: Omit<HolidayEntry, 'id'>) => {
    const entry: HolidayEntry = { ...holiday, id: `hol-${Date.now()}` };
    const nextHolidays = [...holidays, entry];
    setHolidays(nextHolidays);
    // Sync calendarData entry as well
    const nextCal = {
      ...calendarData,
      [entry.dateStr]: {
        dateStr: entry.dateStr,
        workingHours: entry.isWorkingOverride ? 11 : 0,
        shifts: entry.isWorkingOverride ? 1 : 0,
        otHours: entry.isWorkingOverride ? 3 : 0,
        isHoliday: !entry.isWorkingOverride,
        holidayName: entry.name,
        isFridayWorkingOverride: Boolean(entry.isWorkingOverride)
      }
    };
    setCalendarData(nextCal);
    const nextCtx: CalendarContext = { weeklyOffDay: 5, holidays: nextHolidays, calendarData: nextCal };
    const reseq = runResequenceAcrossPlans(plans, lines, rampProfiles, nextCtx, processOffsets, prtEmbMode, { all: true });
    setPlans(reseq);
    logAction(
      'AUTO_PLAN',
      'Working Calendar',
      `Added ${entry.isWorkingOverride ? 'Friday working override' : 'holiday'} on ${entry.dateStr} (${entry.name}) and recalculated schedules`
    );
  };

  const removeHoliday = (id: string) => {
    const target = holidays.find(h => h.id === id);
    const nextHolidays = holidays.filter(h => h.id !== id);
    setHolidays(nextHolidays);
    let nextCal = calendarData;
    if (target) {
      const dow = new Date(`${target.dateStr}T00:00:00Z`).getUTCDay();
      const isFri = dow === 5;
      nextCal = {
        ...calendarData,
        [target.dateStr]: {
          dateStr: target.dateStr,
          workingHours: isFri ? 0 : 11,
          shifts: isFri ? 0 : 1,
          otHours: isFri ? 0 : 3,
          isHoliday: isFri,
          holidayName: isFri ? 'Weekly Holiday (Friday)' : undefined,
          isFridayWorkingOverride: false
        }
      };
      setCalendarData(nextCal);
    }
    const nextCtx: CalendarContext = { weeklyOffDay: 5, holidays: nextHolidays, calendarData: nextCal };
    const reseq = runResequenceAcrossPlans(plans, lines, rampProfiles, nextCtx, processOffsets, prtEmbMode, { all: true });
    setPlans(reseq);
    logAction('AUTO_PLAN', 'Working Calendar', `Removed calendar entry ${target?.name || id} and recalculated schedules`);
  };

  const updateProcessOffset = (id: string, updates: Partial<ProcessOffsetSetting>) => {
    const nextOffsets = processOffsets.map(o => (o.id === id ? { ...o, ...updates } : o));
    setProcessOffsets(nextOffsets);
    logAction('AUTO_PLAN', 'Process Offsets', `Updated FRP offset configuration (${id}) — upstream/downstream timelines auto-recalculated`);
  };

  const setPrtEmbMode = (mode: PrtEmbMode) => {
    setPrtEmbModeState(mode);
    logAction('AUTO_PLAN', 'Process Offsets', `Switched Prt+Emb mode to ${mode === 'parallel' ? 'Parallel (S-2)' : 'Sequential (Fab S-5, Cut S-4, Prt S-3, Emb S-2)'}`);
  };

  const addRampProfile = (profile: Omit<RampProfile, 'id'>) => {
    const created: RampProfile = { ...profile, id: `ramp-${Date.now()}` };
    setRampProfiles(prev => [...prev, created]);
    logAction('Create', 'Ramp Profiles', `Created learning curve profile "${created.name}"`);
  };

  const updateRampProfile = (id: string, updates: Partial<RampProfile>) => {
    const nextProfiles = rampProfiles.map(r => (r.id === id ? { ...r, ...updates } : r));
    setRampProfiles(nextProfiles);
    const reseq = runResequenceAcrossPlans(plans, lines, nextProfiles, calendarContext, processOffsets, prtEmbMode, { all: true });
    setPlans(reseq);
    logAction('AUTO_PLAN', 'Ramp Profiles', `Updated ramp profile ${id} and recalculated affected line schedules`);
  };

  const deleteRampProfile = (id: string) => {
    if (rampProfiles.length <= 1) return;
    const target = rampProfiles.find(r => r.id === id);
    setRampProfiles(prev => prev.filter(r => r.id !== id));
    logAction('Delete', 'Ramp Profiles', `Deleted learning curve profile "${target?.name || id}"`);
  };

  const addImportLog = (logData: Omit<ImportLog, 'id'>) => {
    const newLog = { ...logData, id: `imp-${Date.now()}` };
    setImportLogs(prev => [newLog, ...prev]);
    logAction('Import', 'Excel Import', `Imported file ${newLog.fileName} into ${newLog.targetModule} (${newLog.validRows} valid rows)`);
  };

  const clearAuditLogs = () => {
    setAuditLogs([]);
    logAction('Delete', 'Audit Log', 'Cleared audit trail history.');
  };

  // Capacity Auto Resolver
  const conflicts = useMemo(() => detectCapacityConflicts(plans, lines), [plans, lines]);

  const autoResolveCapacity = (): AutoResolveProposal => {
    const proposal = autoResolveCapacityConflicts(plans, lines);
    setLastAutoResolveProposal(proposal);
    setPlans(proposal.newPlans);
    logAction(
      'Auto-Resolve',
      'Planning Board',
      `Executed Finite Capacity Scheduler. Resolved ${proposal.conflictsResolved} line bottleneck(s) across ${proposal.reallocationsCount} reallocated cards.`
    );
    return proposal;
  };

  const undoAutoResolve = () => {
    if (lastAutoResolveProposal) {
      setPlans(lastAutoResolveProposal.originalPlans);
      logAction('Auto-Resolve', 'Planning Board', 'Undid finite capacity auto-resolve schedule reallocation.');
      setLastAutoResolveProposal(null);
    }
  };

  const resetToDemoData = () => {
    setFactories(INITIAL_FACTORIES);
    setUnits(INITIAL_UNITS);
    setLines(INITIAL_LINES);
    setPlans(INITIAL_PLANS);
    setBuyers(INITIAL_BUYERS);
    setStyles(INITIAL_STYLES);
    setMachines(INITIAL_MACHINES);
    setHolidays(INITIAL_HOLIDAYS);
    setCalendarData(generateCalendarDays('2026-08-01', 1095));
    setRampProfiles(DEFAULT_RAMP_PROFILES);
    setProcessOffsets(DEFAULT_PROCESS_OFFSETS);
    setPrtEmbModeState('parallel');
    setImportLogs(INITIAL_IMPORT_LOGS);
    setAuditLogs(INITIAL_AUDIT_LOGS);
    setLastAutoResolveProposal(null);
    setLastPlanToast(null);
    logAction('Update', 'System', 'Reset all TURAG Planning Board data to default Turag factory configuration.');
  };

  return (
    <AppContext.Provider
      value={{
        theme,
        setTheme,
        previewTheme,
        setPreviewTheme,
        userRole,
        setUserRole,
        accessRole,
        setAccessRole,
        userName,
        activeTab,
        setActiveTab,
        selectedOrderForAllocation,
        setSelectedOrderForAllocation,
        plans,
        lines,
        factories,
        units,
        plants,
        floors,
        buyers,
        styles,
        categories,
        machines,
        calendarData,
        holidays,
        rampProfiles,
        processOffsets,
        prtEmbMode,
        importLogs,
        auditLogs,
        calendarContext,
        dailyPlansByCard,
        exceptions,
        lastPlanToast,
        autoPlan,
        undoAutoPlan,
        dismissPlanToast,
        addPlan,
        updatePlan,
        deletePlan,
        splitPlan,
        revertSplitPlan,
        reassignPlanLineDate,
        allocateOrderToLine,
        reorderLineAllocations,
        setManualDayOverride,
        toggleCellLock,
        resetCellToAuto,
        setProcessStartOverride,
        resetAllocationToAuto,
        resetLineToAuto,
        recordProcessActual,
        importTuragCsvRows,
        addFactory,
        updateFactory,
        addUnit,
        updateUnit,
        addLine,
        updateLine,
        deleteLine,
        addBuyer,
        updateBuyer,
        addStyle,
        addMachine,
        updateMachine,
        updateCalendarDay,
        bulkUpdateCalendar,
        addHoliday,
        removeHoliday,
        updateProcessOffset,
        setPrtEmbMode,
        addRampProfile,
        updateRampProfile,
        deleteRampProfile,
        addImportLog,
        logAction,
        clearAuditLogs,
        conflicts,
        lastAutoResolveProposal,
        autoResolveCapacity,
        undoAutoResolve,
        resetToDemoData
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
