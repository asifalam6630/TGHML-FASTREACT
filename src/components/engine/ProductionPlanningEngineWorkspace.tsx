import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  PlanFeasibilityStatus,
  PlanningMode,
  ProcessRoute,
  ProductionPlan,
  TNALeadTimeConfig,
  TNAMilestone
} from '../../types';
import {
  DEFAULT_TNA_LEAD_TIMES,
  addRawCalendarDays,
  computeLineLoading,
  getCalendarDayInfo,
  planCardToProductionPlan,
  runProductionPlanEngine
} from '../../utils/productionPlanningEngine';
import { formatDisplayShort } from '../../utils/planningEngine';
import { PlanningModeSelector } from './PlanningModeSelector';
import { LineDayWiseLoadPanel } from '../allocation/LineDayWiseLoadPanel';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  GitBranch,
  History,
  Layers,
  Save,
  Scissors,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  X
} from 'lucide-react';

type EngineSubTab = 'tna' | 'cutting' | 'calendar' | 'heatmap' | 'revisions';

const REFERENCE_TODAY = '2026-11-11';

function getFeasibilityBadge(status: PlanFeasibilityStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'FEASIBLE':
      return {
        label: 'FEASIBLE — On Schedule',
        classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
      };
    case 'AT_RISK':
      return {
        label: 'AT RISK — Action Required',
        classes: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
      };
    case 'OVERLOADED':
      return {
        label: 'OVERLOADED / CONFLICT',
        classes: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40'
      };
    default:
      return {
        label: 'DRAFT',
        classes: 'bg-[var(--color-surface-3)] text-[var(--color-text-muted)] border-[var(--color-border)]'
      };
  }
}

function getMilestoneStatusClasses(status: TNAMilestone['status']): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35';
    case 'IN_PROGRESS':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35';
    case 'DELAYED':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40';
    default:
      return 'bg-[var(--color-surface-3)] text-[var(--color-text-muted)] border-[var(--color-border)]';
  }
}

export const ProductionPlanningEngineWorkspace: React.FC = () => {
  const {
    plans,
    lines,
    factories,
    units,
    factoryCalendar,
    tnaLeadTimes,
    updateTNALeadTimes,
    recalculateProductionPlan,
    updateTNAMilestoneActual,
    accessRole
  } = useApp();

  const canEdit = accessRole === 'Admin' || accessRole === 'Data Recorder';
  const activeLines = useMemo(() => lines.filter(l => l.status === 'Active'), [lines]);

  // Segregate active orders into Allocated (for update) vs Unassigned (for assigning to a new line)
  const allocatedOrders = useMemo(
    () => plans.filter(p => Boolean(p.lineId && lines.some(l => l.id === p.lineId))),
    [plans, lines]
  );
  const unassignedOrders = useMemo(
    () => plans.filter(p => !p.lineId || !lines.some(l => l.id === p.lineId)),
    [plans, lines]
  );

  const [orderScopeMode, setOrderScopeMode] = useState<'ALLOCATED' | 'UNASSIGNED'>(() =>
    allocatedOrders.length > 0 ? 'ALLOCATED' : 'UNASSIGNED'
  );
  const [showDayWiseLoad, setShowDayWiseLoad] = useState<boolean>(
    () => allocatedOrders.length === 0 && unassignedOrders.length > 0
  );

  const scopedOrders = useMemo(
    () => (orderScopeMode === 'ALLOCATED' ? allocatedOrders : unassignedOrders),
    [orderScopeMode, allocatedOrders, unassignedOrders]
  );

  // Selected order ID
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    () => allocatedOrders[0]?.id || unassignedOrders[0]?.id || plans[0]?.id || ''
  );
  const [activeSubTab, setActiveSubTab] = useState<EngineSubTab>('tna');
  const [showLeadTimeConfig, setShowLeadTimeConfig] = useState<boolean>(false);
  const [showCommitConfirm, setShowCommitConfirm] = useState<boolean>(false);
  const [commitNote, setCommitNote] = useState<string>('');
  const [commitSuccessMsg, setCommitSuccessMsg] = useState<string | null>(null);

  // Editable draft parameters for selected order
  const [planningMode, setPlanningMode] = useState<PlanningMode>('FORWARD');
  const [orderQty, setOrderQty] = useState<number>(6000);
  const [smv, setSmv] = useState<number>(12);
  const [selectedFacilityId, setSelectedFacilityId] = useState<string>('ALL');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('ALL');
  const [lineId, setLineId] = useState<string>('');
  const [manpower, setManpower] = useState<number>(40);
  const [workingHours, setWorkingHours] = useState<number>(8);
  const [plannedEfficiency, setPlannedEfficiency] = useState<number>(60);
  const [plannedSewingStartDate, setPlannedSewingStartDate] = useState<string>('2026-11-15');
  const [plannedExFactoryDate, setPlannedExFactoryDate] = useState<string>('2026-12-08');
  const [route, setRoute] = useState<ProcessRoute>('Solid');
  const [fabricReadyDate, setFabricReadyDate] = useState<string>('');
  const [fabricInspected, setFabricInspected] = useState<boolean>(true);
  const [cuttingDailyCapacity, setCuttingDailyCapacity] = useState<number>(1500);

  // Dependent cascading Facility -> Unit -> Active Sewing Lines options
  const facilityOptions = useMemo(
    () => factories.filter(f => !f.isBulkCapacityOnly),
    [factories]
  );

  const unitOptions = useMemo(
    () =>
      selectedFacilityId === 'ALL'
        ? units
        : units.filter(u => u.factoryId === selectedFacilityId),
    [units, selectedFacilityId]
  );

  const filteredActiveLines = useMemo(
    () =>
      activeLines.filter(l => {
        const facId = l.factoryId || l.plantId;
        const uId = l.unitId || l.floorId;
        if (selectedFacilityId !== 'ALL' && facId !== selectedFacilityId) return false;
        if (selectedUnitId !== 'ALL' && uId !== selectedUnitId) return false;
        return true;
      }),
    [activeLines, selectedFacilityId, selectedUnitId]
  );

  // Heatmap range start
  const [heatmapStartDate, setHeatmapStartDate] = useState<string>('2026-11-11');

  const selectedCard = useMemo(
    () => scopedOrders.find(p => p.id === selectedOrderId) || scopedOrders[0] || null,
    [scopedOrders, selectedOrderId]
  );

  // Keep selectedOrderId aligned with active segregated list
  useEffect(() => {
    if (scopedOrders.length === 0) {
      if (selectedOrderId !== '') setSelectedOrderId('');
      return;
    }
    if (!scopedOrders.some(p => p.id === selectedOrderId)) {
      setSelectedOrderId(scopedOrders[0].id);
    }
  }, [scopedOrders, selectedOrderId]);

  const handleSwitchOrderScope = (nextMode: 'ALLOCATED' | 'UNASSIGNED') => {
    setOrderScopeMode(nextMode);
    const nextList = nextMode === 'ALLOCATED' ? allocatedOrders : unassignedOrders;
    setSelectedOrderId(nextList[0]?.id || '');
    if (nextMode === 'UNASSIGNED') {
      setShowDayWiseLoad(true);
    }
  };

  // Sync draft form whenever user selects a different order
  useEffect(() => {
    if (!selectedCard) {
      setSelectedFacilityId('ALL');
      setSelectedUnitId('ALL');
      setLineId('');
      return;
    }
    const assignedLine = lines.find(l => l.id === selectedCard.lineId);
    const converted = planCardToProductionPlan(selectedCard, assignedLine);
    setPlanningMode(converted.planningMode);
    setOrderQty(converted.orderQty);
    setSmv(converted.smv);
    // Sync Facility & Unit dependent filters with assigned line (or reset to ALL for unassigned orders)
    if (assignedLine) {
      setSelectedFacilityId(assignedLine.factoryId || assignedLine.plantId || 'ALL');
      setSelectedUnitId(assignedLine.unitId || assignedLine.floorId || 'ALL');
      setLineId(assignedLine.id);
    } else {
      setSelectedFacilityId('ALL');
      setSelectedUnitId('ALL');
      setLineId('');
    }
    setManpower(converted.manpower);
    setWorkingHours(converted.workingHours);
    setPlannedEfficiency(converted.plannedEfficiency);
    setPlannedSewingStartDate(converted.plannedSewingStartDate || '2026-11-15');
    setPlannedExFactoryDate(converted.plannedExFactoryDate || '2026-12-10');
    setRoute(converted.route || 'Solid');
    setFabricReadyDate(converted.fabricReadyDate || '');
    setFabricInspected(converted.fabricInspected ?? true);
    setCuttingDailyCapacity(
      converted.cuttingDailyCapacity || Math.max(1200, Math.round(converted.dailyCapacity * 1.25))
    );
    setShowCommitConfirm(false);
    setCommitSuccessMsg(null);
  }, [selectedCard?.id]);

  // Build candidate ProductionPlan from current live inputs
  const candidatePlan: ProductionPlan | null = useMemo(() => {
    if (!selectedCard) return null;
    return {
      id: selectedCard.id,
      orderNo: selectedCard.poNumber,
      buyer: selectedCard.buyer,
      styleNo: selectedCard.style,
      productCategory: selectedCard.item || selectedCard.category,
      orderQty: Math.max(1, orderQty),
      smv: Math.max(0.5, smv),
      lineId,
      manpower: Math.max(1, manpower),
      workingHours: Math.max(1, workingHours),
      plannedEfficiency: Math.min(100, Math.max(1, plannedEfficiency)),
      planningMode,
      plannedSewingStartDate: plannedSewingStartDate || null,
      plannedSewingEndDate: selectedCard.endDate || null,
      plannedExFactoryDate: plannedExFactoryDate || null,
      dailyCapacity: 0,
      requiredWorkingDays: 0,
      status: 'DRAFT',
      createdAt: selectedCard.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      route,
      fabricReadyDate: fabricReadyDate || null,
      fabricInspected,
      cuttingDailyCapacity: Math.max(100, cuttingDailyCapacity),
      existingMilestones: selectedCard.tnaMilestones
    };
  }, [
    selectedCard,
    orderQty,
    smv,
    lineId,
    manpower,
    workingHours,
    plannedEfficiency,
    planningMode,
    plannedSewingStartDate,
    plannedExFactoryDate,
    route,
    fabricReadyDate,
    fabricInspected,
    cuttingDailyCapacity
  ]);

  // Live Engine Result (auto-recalculates on every input/calendar/lead-time change)
  const engineResult = useMemo(() => {
    if (!candidatePlan) return null;
    try {
      return runProductionPlanEngine(candidatePlan, factoryCalendar, {
        existingPlans: plans,
        lines,
        leadTimes: tnaLeadTimes,
        referenceToday: REFERENCE_TODAY
      });
    } catch {
      return null;
    }
  }, [candidatePlan, factoryCalendar, plans, lines, tnaLeadTimes]);

  // Compute 18-day Line Loading Heatmap across active lines
  const heatmapDates = useMemo(() => {
    const arr: string[] = [];
    for (let i = 0; i < 18; i++) {
      arr.push(addRawCalendarDays(heatmapStartDate, i));
    }
    return arr;
  }, [heatmapStartDate]);

  const lineLoadingData = useMemo(() => {
    if (heatmapDates.length === 0) return [];
    return computeLineLoading({
      plans,
      lines: activeLines.slice(0, 18),
      calendar: factoryCalendar,
      startDate: heatmapDates[0],
      endDate: heatmapDates[heatmapDates.length - 1]
    });
  }, [plans, activeLines, factoryCalendar, heatmapDates]);

  const loadingByLineDate = useMemo(() => {
    const map = new Map<string, (typeof lineLoadingData)[number]>();
    lineLoadingData.forEach(item => map.set(`${item.lineId}::${item.date}`, item));
    return map;
  }, [lineLoadingData]);

  // Dynamic calendar month window covering the current plan's sewing period
  const calendarStripDates = useMemo(() => {
    if (!engineResult?.sewingStartDate || !engineResult?.sewingEndDate) return [];
    const start = addRawCalendarDays(engineResult.sewingStartDate, -3);
    const end = addRawCalendarDays(engineResult.sewingEndDate, 6);
    const list: string[] = [];
    let cur = start;
    let guard = 0;
    while (cur <= end && guard < 60) {
      list.push(cur);
      cur = addRawCalendarDays(cur, 1);
      guard++;
    }
    return list;
  }, [engineResult?.sewingStartDate, engineResult?.sewingEndDate]);

  const dailyPlanByDate = useMemo(() => {
    const map = new Map<string, NonNullable<typeof engineResult>['dailyProductionPlan'][number]>();
    (engineResult?.dailyProductionPlan || []).forEach(d => map.set(d.date, d));
    return map;
  }, [engineResult?.dailyProductionPlan]);

  // T&A Gantt timeline span
  const tnaTimelineBounds = useMemo(() => {
    const activeMs = (engineResult?.tnaMilestones || []).filter(m => m.isActive !== false && m.plannedStartDate);
    if (activeMs.length === 0) return null;
    let minD = activeMs[0].plannedStartDate!;
    let maxD = activeMs[0].plannedEndDate || activeMs[0].plannedStartDate!;
    activeMs.forEach(m => {
      if (m.plannedStartDate && m.plannedStartDate < minD) minD = m.plannedStartDate;
      if (m.plannedEndDate && m.plannedEndDate > maxD) maxD = m.plannedEndDate;
      if (m.actualStartDate && m.actualStartDate < minD) minD = m.actualStartDate;
      if (m.actualEndDate && m.actualEndDate > maxD) maxD = m.actualEndDate;
    });
    const startMs = new Date(`${minD}T00:00:00Z`).getTime();
    const endMs = new Date(`${maxD}T00:00:00Z`).getTime();
    const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    return { minD, maxD, startMs, totalDays };
  }, [engineResult?.tnaMilestones]);

  const handleFacilityFilterChange = (nextFacId: string) => {
    setSelectedFacilityId(nextFacId);
    setSelectedUnitId('ALL');
    if (lineId && nextFacId !== 'ALL') {
      const currentLine = lines.find(l => l.id === lineId);
      if (currentLine && (currentLine.factoryId || currentLine.plantId) !== nextFacId) {
        setLineId('');
      }
    }
  };

  const handleUnitFilterChange = (nextUnitId: string) => {
    setSelectedUnitId(nextUnitId);
    if (nextUnitId !== 'ALL') {
      const unitObj = units.find(u => u.id === nextUnitId);
      if (unitObj && selectedFacilityId !== unitObj.factoryId) {
        setSelectedFacilityId(unitObj.factoryId);
      }
      if (lineId) {
        const currentLine = lines.find(l => l.id === lineId);
        if (currentLine && (currentLine.unitId || currentLine.floorId) !== nextUnitId) {
          setLineId('');
        }
      }
    }
  };

  const handleLineSelect = (newLineId: string, suggestedStartDate?: string) => {
    setLineId(newLineId);
    const found = lines.find(l => l.id === newLineId);
    if (found) {
      setSelectedFacilityId(found.factoryId || found.plantId || 'ALL');
      setSelectedUnitId(found.unitId || found.floorId || 'ALL');
      setManpower(found.manpower);
      setWorkingHours(found.workingHours || 8);
      setPlannedEfficiency(found.targetEfficiency || 60);
    }
    if (suggestedStartDate && planningMode === 'FORWARD') {
      setPlannedSewingStartDate(suggestedStartDate);
    }
  };

  const handleConfirmCommit = () => {
    if (!selectedCard || !candidatePlan || !candidatePlan.lineId) return;
    const wasUnassigned = !selectedCard.lineId || !lines.some(l => l.id === selectedCard.lineId);
    const assignedLineObj = lines.find(l => l.id === candidatePlan.lineId);
    const committed = recalculateProductionPlan(
      selectedCard.id,
      {
        orderQty: candidatePlan.orderQty,
        smv: candidatePlan.smv,
        lineId: candidatePlan.lineId,
        manpower: candidatePlan.manpower,
        workingHours: candidatePlan.workingHours,
        plannedEfficiency: candidatePlan.plannedEfficiency,
        planningMode: candidatePlan.planningMode,
        plannedSewingStartDate: candidatePlan.plannedSewingStartDate,
        plannedExFactoryDate: candidatePlan.plannedExFactoryDate,
        route: candidatePlan.route,
        fabricReadyDate: candidatePlan.fabricReadyDate,
        fabricInspected: candidatePlan.fabricInspected,
        cuttingDailyCapacity: candidatePlan.cuttingDailyCapacity
      },
      commitNote.trim() || undefined
    );
    if (committed) {
      setShowCommitConfirm(false);
      setCommitNote('');
      if (wasUnassigned) {
        setOrderScopeMode('ALLOCATED');
        setSelectedOrderId(selectedCard.id);
      }
      setCommitSuccessMsg(
        wasUnassigned
          ? `Assigned PO ${selectedCard.poNumber} to Line ${assignedLineObj?.lineNo || candidatePlan.lineId} (${committed.sewingStartDate} → ${committed.sewingEndDate}).`
          : `Committed ${committed.planningMode} plan (${committed.sewingStartDate} → ${committed.sewingEndDate}) — actuals & completed T&A dates preserved.`
      );
    }
  };

  const badge = getFeasibilityBadge(engineResult?.feasibilityStatus || 'DRAFT');
  const delayedMilestonesCount = (engineResult?.tnaMilestones || []).filter(m => m.status === 'DELAYED').length;
  const completedMilestonesCount = (engineResult?.tnaMilestones || []).filter(m => m.status === 'COMPLETED').length;

  return (
    <div className="w-full px-4 py-4 space-y-4 bg-[var(--color-bg)] text-[var(--color-text)] min-h-[calc(100vh-92px)]">
      {/* Top Bar: Title + Order Picker + PlanningModeSelector + Lead-Time Settings */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--color-border)]">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2 tracking-tight">
            <Compass className="w-5 h-5 text-sky-500" />
            <span>Forward &amp; Backward Production Planning Engine</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PlanningModeSelector
            options={['FORWARD PLANNING', 'BACKWARD PLANNING']}
            value={planningMode}
            onChange={mode => setPlanningMode(mode)}
          />

          <button
            type="button"
            onClick={() => setShowLeadTimeConfig(prev => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              showLeadTimeConfig
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-300'
                : 'bg-[var(--color-surface-2)] border-[var(--color-border)] hover:bg-[var(--color-surface-3)]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Lead Times</span>
          </button>

          {canEdit && selectedCard && engineResult && (
            <button
              type="button"
              disabled={!lineId}
              onClick={() => setShowCommitConfirm(true)}
              title={!lineId ? 'Select a sewing line from Line Day-Wise Load first' : undefined}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Apply Change</span>
            </button>
          )}
        </div>
      </div>

      {/* Configurable T&A Lead Times Drawer */}
      {showLeadTimeConfig && (
        <div className="bg-[var(--color-surface-2)] border border-sky-500/40 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                Configurable Process Lead Times (Working Days — Asia/Dhaka)
              </h3>
              <p className="text-[11px] text-[var(--color-text-muted)]">
                Backward planning deducts Finishing + Final Inspection + Packing + Dispatch from Ex-factory date automatically.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateTNALeadTimes(DEFAULT_TNA_LEAD_TIMES)}
                className="px-2.5 py-1 rounded-md bg-[var(--color-surface)] border border-[var(--color-border)] text-[11px] font-semibold cursor-pointer hover:bg-[var(--color-surface-3)]"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={() => setShowLeadTimeConfig(false)}
                className="p-1 rounded hover:bg-[var(--color-surface-3)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
            {(
              [
                ['finishingDays', 'Finishing (d)'],
                ['finalInspectionDays', 'Final Insp (d)'],
                ['packingDays', 'Packing (d)'],
                ['dispatchLeadDays', 'Dispatch (d)'],
                ['cuttingBufferDays', 'Cut Buffer (d)'],
                ['printingLeadDays', 'Printing (d)'],
                ['embroideryLeadDays', 'Embroidery (d)'],
                ['fabricInspectionDays', 'Fab Insp (d)'],
                ['fabricInhouseBeforeCutDays', 'Fab In-house'],
                ['yarnReadinessBeforeFabricDays', 'Yarn Ready'],
                ['fabricBookingBeforeYarnDays', 'Fab Booking'],
                ['ppMeetingBeforeCutDays', 'PP Meeting'],
                ['orderConfirmBeforeBookingDays', 'Order Confirm']
              ] as Array<[keyof TNALeadTimeConfig, string]>
            ).map(([key, label]) => (
              <div key={key} className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-2">
                <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">
                  {label}
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={tnaLeadTimes[key]}
                  onChange={e => updateTNALeadTimes({ [key]: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold text-xs"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Commit Confirmation Modal (Section 11 — Ask before committing major schedule changes) */}
      {showCommitConfirm && selectedCard && engineResult && (
        <div className="bg-[var(--color-surface-2)] border-2 border-sky-500 rounded-xl p-4 space-y-3 shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-sky-500" />
                <span>Confirm Schedule Revision — PO {selectedCard.poNumber}</span>
              </h3>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                Only this order will be updated. Existing sewn actuals ({selectedCard.sewnQty.toLocaleString()} pcs) and all completed T&amp;A actual dates will be strictly preserved.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCommitConfirm(false)}
              className="p-1 rounded hover:bg-[var(--color-surface-3)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
              <div className="text-[10px] uppercase font-bold text-[var(--color-text-muted)]">Sewing Window</div>
              <div className="font-mono font-bold mt-0.5">
                <span className="line-through opacity-60 mr-2">
                  {selectedCard.startDate} → {selectedCard.endDate}
                </span>
                <span className="text-sky-500">
                  {engineResult.sewingStartDate} → {engineResult.sewingEndDate}
                </span>
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
              <div className="text-[10px] uppercase font-bold text-[var(--color-text-muted)]">Ex-factory &amp; Feasibility</div>
              <div className="font-mono font-bold mt-0.5">
                {engineResult.exFactoryDate} · <span className="text-sky-500">{engineResult.feasibilityStatus}</span>
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
              <label className="block text-[10px] uppercase font-bold text-[var(--color-text-muted)] mb-1">
                Revision Note (Optional)
              </label>
              <input
                type="text"
                value={commitNote}
                onChange={e => setCommitNote(e.target.value)}
                placeholder="e.g. Shifted to Backward plan for buyer ETD"
                className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-xs"
              />
            </div>
          </div>

          {engineResult.alerts.length > 0 && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-700 dark:text-rose-300 font-medium">
              Warning: {engineResult.alerts.length} active conflict/risk alert(s) detected. You can still save as a revision or adjust line/capacity first.
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCommitConfirm(false)}
              className="px-3 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmCommit}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Confirm &amp; Save Rev v{(selectedCard.revisions?.length || 0) + 1}</span>
            </button>
          </div>
        </div>
      )}

      {commitSuccessMsg && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{commitSuccessMsg}</span>
          </div>
          <button type="button" onClick={() => setCommitSuccessMsg(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Planning Input + Calculated Summary Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Order & Capacity Inputs */}
        <div className="xl:col-span-7 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--color-border)]">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-sky-500" />
              <span className="text-xs font-bold uppercase tracking-wider">Order &amp; Resource Parameters</span>
            </div>
            <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${badge.classes}`}>
              {badge.label}
            </span>
          </div>

          {/* Segregated Active Order Selector + Dependent Facility -> Unit -> Sewing Line Filters */}
          <div className="space-y-3 text-xs">
            {/* Active Order Selector */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <label className="text-[11px] font-semibold text-[var(--color-text-muted)]">
                  Active Order (Reused from Order Master)
                </label>
                <div className="inline-flex rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => handleSwitchOrderScope('ALLOCATED')}
                    className={`px-2 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                      orderScopeMode === 'ALLOCATED'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                    }`}
                  >
                    Allocated Line ({allocatedOrders.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchOrderScope('UNASSIGNED')}
                    className={`px-2 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                      orderScopeMode === 'UNASSIGNED'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                    }`}
                  >
                    Unassigned ({unassignedOrders.length})
                  </button>
                </div>
              </div>
              <select
                value={selectedOrderId}
                onChange={e => setSelectedOrderId(e.target.value)}
                disabled={scopedOrders.length === 0}
                className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-semibold disabled:opacity-60"
              >
                {scopedOrders.length === 0 ? (
                  <option value="">
                    {orderScopeMode === 'UNASSIGNED'
                      ? 'No unassigned orders pending'
                      : 'No allocated orders available'}
                  </option>
                ) : (
                  scopedOrders.map(p => {
                    const lineNo = lines.find(l => l.id === p.lineId)?.lineNo;
                    return (
                      <option key={p.id} value={p.id}>
                        {orderScopeMode === 'ALLOCATED'
                          ? `[Line ${lineNo}] `
                          : '[Unassigned] '}
                        {p.poNumber} · {p.buyer} · {p.style} ({p.item || p.category}) — {p.orderQty.toLocaleString()} pcs
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            {/* Dependent Cascade: Facility -> Unit -> Assigned Sewing Line */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              {/* 1. Facility / Factory Filter */}
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1.5">
                  Facility
                </label>
                <select
                  value={selectedFacilityId}
                  onChange={e => handleFacilityFilterChange(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-semibold"
                >
                  <option value="ALL">All Facilities ({facilityOptions.length})</option>
                  {facilityOptions.map(fac => (
                    <option key={fac.id} value={fac.id}>
                      {fac.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Unit Filter (Dependent on Facility) */}
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1.5">
                  Unit
                </label>
                <select
                  value={selectedUnitId}
                  onChange={e => handleUnitFilterChange(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-semibold"
                >
                  <option value="ALL">All Units ({unitOptions.length})</option>
                  {unitOptions.map(u => {
                    const facName = factories.find(f => f.id === u.factoryId)?.name;
                    return (
                      <option key={u.id} value={u.id}>
                        {selectedFacilityId === 'ALL' && facName ? `${facName} · ${u.name}` : u.name}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* 3. Sewing Line Select (Dependent on Facility & Unit) */}
              <div className="sm:col-span-6">
                <div className="flex items-center justify-between gap-1.5 mb-1.5">
                  <label className="text-[11px] font-semibold text-[var(--color-text-muted)]">
                    {orderScopeMode === 'UNASSIGNED' ? 'Assign New Sewing Line' : 'Assigned Sewing Line (Update)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowDayWiseLoad(prev => !prev)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition-colors ${
                      showDayWiseLoad
                        ? 'bg-sky-500/20 border-sky-500/50 text-sky-600 dark:text-sky-300'
                        : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                    }`}
                  >
                    <Flame className="w-3 h-3 text-amber-500" />
                    <span>{showDayWiseLoad ? 'Hide Day-Wise Load' : 'Line Day-Wise Load'}</span>
                  </button>
                </div>
                <select
                  value={lineId}
                  onChange={e => handleLineSelect(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg bg-[var(--color-surface)] border text-xs font-semibold ${
                    orderScopeMode === 'UNASSIGNED' && !lineId
                      ? 'border-amber-500/70'
                      : 'border-[var(--color-border)]'
                  }`}
                >
                  <option value="">
                    {filteredActiveLines.length === 0
                      ? '-- No active lines in selected Facility/Unit --'
                      : `-- Select Exact Line (${filteredActiveLines.length} available) --`}
                  </option>
                  {filteredActiveLines.map(l => (
                    <option key={l.id} value={l.id}>
                      Line {l.lineNo} ({l.manpower} MP · {l.workingHours}h · {l.targetEfficiency}% eff)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Planning Mode Core Date Inputs (Section 10 table behavior) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {/* Sewing Start Date */}
            <div
              className={`p-3 rounded-lg border ${
                planningMode === 'FORWARD'
                  ? 'bg-sky-500/[0.07] border-sky-500/45'
                  : 'bg-[var(--color-surface)] border-[var(--color-border)]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold">Sewing Start Date</label>
                <span className="text-[10px] font-mono uppercase font-bold text-sky-600 dark:text-sky-400">
                  {planningMode === 'FORWARD' ? 'Input' : 'Calculated'}
                </span>
              </div>
              {planningMode === 'FORWARD' ? (
                <input
                  type="date"
                  value={plannedSewingStartDate}
                  onChange={e => setPlannedSewingStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold text-xs"
                />
              ) : (
                <div className="px-2.5 py-1.5 rounded-md bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-extrabold text-sm text-indigo-500">
                  {engineResult?.sewingStartDate || '—'}
                </div>
              )}
            </div>

            {/* Sewing End Date (Always Calculated) */}
            <div className="p-3 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold">Sewing End Date</span>
                <span className="text-[10px] font-mono uppercase font-bold text-emerald-600 dark:text-emerald-400">
                  Calculated
                </span>
              </div>
              <div className="px-2.5 py-1.5 rounded-md bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-extrabold text-sm text-emerald-600 dark:text-emerald-400">
                {engineResult?.sewingEndDate || '—'}
              </div>
            </div>

            {/* Ex-factory Date */}
            <div
              className={`p-3 rounded-lg border ${
                planningMode === 'BACKWARD'
                  ? 'bg-indigo-500/[0.08] border-indigo-500/50'
                  : 'bg-[var(--color-surface)] border-[var(--color-border)]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold">Ex-factory Date</label>
                <span className="text-[10px] font-mono uppercase font-bold text-indigo-600 dark:text-indigo-400">
                  {planningMode === 'BACKWARD' ? 'Input (Driver)' : 'Input / Validation'}
                </span>
              </div>
              <input
                type="date"
                value={plannedExFactoryDate}
                onChange={e => setPlannedExFactoryDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold text-xs"
              />
            </div>
          </div>

          {/* Numeric Capacity & Route Parameters */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">Order Qty (pcs)</label>
              <input
                type="number"
                min={1}
                value={orderQty}
                onChange={e => setOrderQty(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">SMV (min)</label>
              <input
                type="number"
                min={0.5}
                step={0.1}
                value={smv}
                onChange={e => setSmv(Math.max(0.5, Number(e.target.value) || 0.5))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">Manpower</label>
              <input
                type="number"
                min={1}
                value={manpower}
                onChange={e => setManpower(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">Hours / Day</label>
              <input
                type="number"
                min={1}
                max={16}
                step={0.5}
                value={workingHours}
                onChange={e => setWorkingHours(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">Planned Eff %</label>
              <input
                type="number"
                min={1}
                max={100}
                value={plannedEfficiency}
                onChange={e => setPlannedEfficiency(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">Process Route</label>
              <select
                value={route}
                onChange={e => setRoute(e.target.value as ProcessRoute)}
                className="w-full px-2 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-semibold"
              >
                <option value="Solid">Solid</option>
                <option value="Prt">Printing</option>
                <option value="Emb">Embroidery</option>
                <option value="Prt+Emb">Prt + Emb</option>
              </select>
            </div>
          </div>

          {/* Material Readiness & Cutting Sync Parameters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">
                Fabric Ready Date (Material Check)
              </label>
              <input
                type="date"
                value={fabricReadyDate}
                onChange={e => setFabricReadyDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">
                Daily Cutting Capacity (pcs/d)
              </label>
              <input
                type="number"
                min={100}
                step={100}
                value={cuttingDailyCapacity}
                onChange={e => setCuttingDailyCapacity(Math.max(100, Number(e.target.value) || 100))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-mono font-bold"
              />
            </div>
            <div className="flex items-end">
              <label className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={fabricInspected}
                  onChange={e => setFabricInspected(e.target.checked)}
                  className="accent-emerald-500 w-3.5 h-3.5"
                />
                <span className="font-semibold text-xs">Fabric Inspection Cleared</span>
              </label>
            </div>
          </div>
        </div>

        {/* Right: Calculated KPIs & Schedule Conflict Alerts */}
        <div className="xl:col-span-5 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--color-border)]">
              <span className="text-xs font-bold uppercase tracking-wider">Calculated Engine Output</span>
              <span className="text-[11px] font-mono text-[var(--color-text-muted)]">TZ: Asia/Dhaka</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
                <div className="text-[10px] font-semibold uppercase text-[var(--color-text-muted)]">Daily Capacity</div>
                <div className="text-lg font-extrabold font-mono text-sky-500 mt-0.5 tabular-nums">
                  {(engineResult?.dailyCapacity || 0).toLocaleString()} <span className="text-xs font-semibold">pcs/d</span>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
                <div className="text-[10px] font-semibold uppercase text-[var(--color-text-muted)]">Required Working Days</div>
                <div className="text-lg font-extrabold font-mono mt-0.5 tabular-nums">
                  {engineResult?.requiredWorkingDays || 0} <span className="text-xs font-semibold">days</span>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
                <div className="text-[10px] font-semibold uppercase text-[var(--color-text-muted)]">Projected Ex-factory</div>
                <div className="text-sm font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                  {engineResult?.projectedExFactoryDate || '—'}
                </div>
                <div className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                  Buffer: <strong className={engineResult && engineResult.bufferDays < 0 ? 'text-rose-500' : 'text-emerald-500'}>
                    {engineResult ? `${engineResult.bufferDays >= 0 ? '+' : ''}${engineResult.bufferDays}d` : '—'}
                  </strong>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
                <div className="text-[10px] font-semibold uppercase text-[var(--color-text-muted)]">T&amp;A Milestones</div>
                <div className="text-sm font-extrabold font-mono mt-1">
                  {completedMilestonesCount}/19 Done
                </div>
                <div className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                  {delayedMilestonesCount > 0 ? (
                    <span className="text-rose-500 font-bold">{delayedMilestonesCount} Delayed</span>
                  ) : (
                    <span className="text-emerald-500 font-semibold">0 Delayed</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Schedule Conflict & Feasibility Alerts */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
              Schedule Conflict &amp; Delivery Feasibility Alerts ({engineResult?.alerts.length || 0})
            </div>
            {!engineResult || engineResult.alerts.length === 0 ? (
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>All capacity, line occupancy, cutting, fabric &amp; ex-factory checks passed.</span>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {engineResult.alerts.map(alert => (
                  <div
                    key={alert.id}
                    className={`flex items-start gap-2 p-2 rounded-lg border text-xs ${
                      alert.severity === 'error'
                        ? 'bg-rose-500/12 border-rose-500/40 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-500/12 border-amber-500/40 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-mono text-[10px] font-extrabold uppercase mr-1.5">[{alert.type}]</span>
                      <span className="font-medium">{alert.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Line Day-Wise Load Panel (Auto-shown for Unassigned orders, toggleable anytime) */}
      {showDayWiseLoad && (
        <LineDayWiseLoadPanel
          lines={activeLines}
          plans={plans}
          factories={factories}
          units={units}
          factoryCalendar={factoryCalendar}
          selectedLineId={lineId}
          onSelectLine={handleLineSelect}
          excludeOrderId={selectedCard?.id}
          proposedStartDate={engineResult?.sewingStartDate || plannedSewingStartDate}
          proposedEndDate={engineResult?.sewingEndDate || null}
          orderSmv={smv}
          orderQty={orderQty}
          externalFactoryFilter={selectedFacilityId}
          externalUnitFilter={selectedUnitId}
          title={
            orderScopeMode === 'UNASSIGNED' && selectedCard
              ? `Line Day-Wise Load — Assign Exact Line for PO ${selectedCard.poNumber} (${selectedCard.orderQty.toLocaleString()} pcs)`
              : 'Line Day-Wise Load — Inspect Availability & Switch Sewing Line'
          }
          onClose={() => setShowDayWiseLoad(false)}
        />
      )}

      {/* Sub-Navigation Bar for the 5 Engine Modules */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--color-border)] pb-2">
        {(
          [
            { id: 'tna', label: 'T&A Gantt & Milestones (19)', icon: <GitBranch className="w-3.5 h-3.5" /> },
            { id: 'cutting', label: 'Cutting vs Sewing Sync', icon: <Scissors className="w-3.5 h-3.5" /> },
            { id: 'calendar', label: 'Daily Output & Calendar', icon: <BarChart3 className="w-3.5 h-3.5" /> },
            { id: 'heatmap', label: 'Line Loading Heatmap', icon: <Flame className="w-3.5 h-3.5" /> },
            {
              id: 'revisions',
              label: `Revision History (${selectedCard?.revisions?.length || 0})`,
              icon: <History className="w-3.5 h-3.5" />
            }
          ] as Array<{ id: EngineSubTab; label: string; icon: React.ReactNode }>
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === tab.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                : 'bg-[var(--color-surface-2)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] border border-[var(--color-border)]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* =================================================================== */}
      {/* SUB-TAB 1: AUTOMATIC T&A GANTT CHART & 19 MILESTONES                */}
      {/* =================================================================== */}
      {activeSubTab === 'tna' && engineResult && selectedCard && (
        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-sky-500" />
                <span>Dynamic T&amp;A Schedule &amp; Gantt — PO {selectedCard.poNumber} ({route} Route)</span>
              </h3>
            </div>
            {tnaTimelineBounds && (
              <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
                Span: {formatDisplayShort(tnaTimelineBounds.minD)} → {formatDisplayShort(tnaTimelineBounds.maxD)} ({tnaTimelineBounds.totalDays} cal days)
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--color-surface)] border-b border-[var(--color-border)] text-[11px] text-[var(--color-text-muted)] uppercase">
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">Activity</th>
                  <th className="py-2 px-3">Department</th>
                  <th className="py-2 px-3">Planned Start → End</th>
                  <th className="py-2 px-3">Actual End (Preserved)</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Var (d)</th>
                  <th className="py-2 px-3 min-w-[240px]">T&amp;A Gantt Bar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {engineResult.tnaMilestones.map((m, idx) => {
                  const isSkipped = m.isActive === false;
                  let leftPct = 0;
                  let widthPct = 4;
                  if (tnaTimelineBounds && m.plannedStartDate && !isSkipped) {
                    const sMs = new Date(`${m.plannedStartDate}T00:00:00Z`).getTime();
                    const eMs = new Date(`${m.plannedEndDate || m.plannedStartDate}T00:00:00Z`).getTime();
                    leftPct = Math.max(0, ((sMs - tnaTimelineBounds.startMs) / 86400000 / tnaTimelineBounds.totalDays) * 100);
                    const spanDays = Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);
                    widthPct = Math.max(2.5, Math.min(100 - leftPct, (spanDays / tnaTimelineBounds.totalDays) * 100));
                  }

                  return (
                    <tr
                      key={m.activity}
                      className={`${
                        isSkipped
                          ? 'opacity-45 bg-[var(--color-surface)]/30'
                          : m.status === 'DELAYED'
                            ? 'bg-rose-500/[0.06]'
                            : 'hover:bg-[var(--color-surface-3)]/40'
                      }`}
                    >
                      <td className="py-2 px-3 font-mono text-[11px] text-[var(--color-text-muted)]">{idx + 1}</td>
                      <td className="py-2 px-3 font-semibold whitespace-nowrap">
                        <span>{m.activity}</span>
                        {m.isOptional && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-[var(--color-surface-3)] text-[var(--color-text-muted)]">
                            {isSkipped ? 'N/A' : 'Opt'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                        {m.responsibleDepartment}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                        {isSkipped
                          ? 'Skipped for Solid route'
                          : m.plannedStartDate === m.plannedEndDate
                            ? m.plannedStartDate
                            : `${m.plannedStartDate} → ${m.plannedEndDate}`}
                      </td>
                      <td className="py-2 px-3">
                        {!isSkipped && canEdit ? (
                          <input
                            type="date"
                            value={m.actualEndDate || ''}
                            onChange={e =>
                              updateTNAMilestoneActual(selectedCard.id, m.activity, {
                                actualStartDate: m.actualStartDate || e.target.value || null,
                                actualEndDate: e.target.value || null,
                                status: e.target.value ? 'COMPLETED' : 'PENDING'
                              })
                            }
                            className="px-2 py-0.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[11px]"
                          />
                        ) : (
                          <span className="font-mono text-[11px] text-[var(--color-text-muted)]">
                            {m.actualEndDate || '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {isSkipped ? (
                          <span className="text-[10px] text-[var(--color-text-muted)]">—</span>
                        ) : (
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${getMilestoneStatusClasses(
                              m.status
                            )}`}
                          >
                            {m.status}
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono font-bold text-[11px] ${
                          m.varianceDays > 0
                            ? 'text-rose-500'
                            : m.varianceDays < 0
                              ? 'text-emerald-500'
                              : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {isSkipped ? '—' : m.varianceDays > 0 ? `+${m.varianceDays}d` : `${m.varianceDays}d`}
                      </td>
                      <td className="py-2 px-3">
                        {!isSkipped && (
                          <div className="relative h-5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] overflow-hidden">
                            <div
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              className={`absolute top-0.5 bottom-0.5 rounded-xs ${
                                m.status === 'COMPLETED'
                                  ? 'bg-emerald-500'
                                  : m.status === 'DELAYED'
                                    ? 'bg-rose-500'
                                    : m.activity.includes('Sewing')
                                      ? 'bg-sky-500'
                                      : m.activity.includes('Cutting')
                                        ? 'bg-amber-500'
                                        : 'bg-indigo-500'
                              }`}
                              title={`${m.activity}: ${m.plannedStartDate} → ${m.plannedEndDate}`}
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 2: CUTTING VS SEWING SYNCHRONIZATION                        */}
      {/* =================================================================== */}
      {activeSubTab === 'cutting' && engineResult?.cuttingPlan && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] uppercase font-semibold text-[var(--color-text-muted)]">Cutting Start</div>
              <div className="text-sm font-extrabold font-mono text-amber-500 mt-1">
                {engineResult.cuttingPlan.cuttingStartDate}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] uppercase font-semibold text-[var(--color-text-muted)]">Cutting End</div>
              <div className="text-sm font-extrabold font-mono text-amber-500 mt-1">
                {engineResult.cuttingPlan.cuttingEndDate}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] uppercase font-semibold text-[var(--color-text-muted)]">Daily Cutting Cap</div>
              <div className="text-sm font-extrabold font-mono mt-1">
                {engineResult.cuttingPlan.dailyCuttingCapacity.toLocaleString()} pcs/d
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] uppercase font-semibold text-[var(--color-text-muted)]">Cutting Days</div>
              <div className="text-sm font-extrabold font-mono mt-1">
                {engineResult.cuttingPlan.requiredCuttingDays} working days
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)]">
              <div className="text-[10px] uppercase font-semibold text-[var(--color-text-muted)]">Sewing Input Window</div>
              <div className="text-xs font-extrabold font-mono text-sky-500 mt-1">
                {engineResult.sewingStartDate} → {engineResult.sewingEndDate}
              </div>
            </div>
          </div>

          <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Scissors className="w-4 h-4 text-amber-500" />
                <span>Synchronized Cutting vs Sewing Schedule &amp; WIP Buffer</span>
              </h3>
              <span className="text-[11px] text-[var(--color-text-muted)]">
                WIP Balance = Cumulative Cut − Cumulative Sewing Input
              </span>
            </div>
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[var(--color-surface)] border-b border-[var(--color-border)] text-[11px] text-[var(--color-text-muted)] uppercase">
                  <tr>
                    <th className="py-2 px-3">Working Date</th>
                    <th className="py-2 px-3 text-right">Daily Cutting</th>
                    <th className="py-2 px-3 text-right">Cum. Cutting</th>
                    <th className="py-2 px-3 text-right">Daily Sewing Input</th>
                    <th className="py-2 px-3 text-right">Cum. Sewing</th>
                    <th className="py-2 px-3 text-right">WIP Buffer</th>
                    <th className="py-2 px-3 min-w-[200px]">Cut vs Sew Flow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)] font-mono">
                  {engineResult.cuttingPlan.dailySchedule.map(row => {
                    const maxTotal = Math.max(engineResult.cuttingPlan!.totalCuttingQty, 1);
                    const cutPct = Math.min(100, (row.cumulativeCuttingQty / maxTotal) * 100);
                    const sewPct = Math.min(100, (row.cumulativeSewingQty / maxTotal) * 100);
                    return (
                      <tr key={row.date} className="hover:bg-[var(--color-surface-3)]/40">
                        <td className="py-2 px-3 font-bold">{row.date}</td>
                        <td className="py-2 px-3 text-right text-amber-600 dark:text-amber-400">
                          {row.cuttingQty > 0 ? row.cuttingQty.toLocaleString() : '—'}
                        </td>
                        <td className="py-2 px-3 text-right">{row.cumulativeCuttingQty.toLocaleString()}</td>
                        <td className="py-2 px-3 text-right text-sky-600 dark:text-sky-400">
                          {row.sewingInputQty > 0 ? row.sewingInputQty.toLocaleString() : '—'}
                        </td>
                        <td className="py-2 px-3 text-right">{row.cumulativeSewingQty.toLocaleString()}</td>
                        <td
                          className={`py-2 px-3 text-right font-bold ${
                            row.wipBalance < 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {row.wipBalance.toLocaleString()}
                        </td>
                        <td className="py-2 px-3">
                          <div className="space-y-1">
                            <div className="h-2 rounded bg-[var(--color-surface)] overflow-hidden">
                              <div className="h-full bg-amber-500" style={{ width: `${cutPct}%` }} />
                            </div>
                            <div className="h-2 rounded bg-[var(--color-surface)] overflow-hidden">
                              <div className="h-full bg-sky-500" style={{ width: `${sewPct}%` }} />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 3: DAILY LINE-WISE OUTPUT CHART & DYNAMIC PRODUCTION CAL    */}
      {/* =================================================================== */}
      {activeSubTab === 'calendar' && engineResult && (
        <div className="space-y-4">
          {/* Daily Line-Wise Output Chart */}
          <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-500" />
                <span>Daily Line-Wise Output Schedule ({engineResult.dailyProductionPlan.length} Working Days)</span>
              </h3>
              <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
                Total Planned: {engineResult.dailyProductionPlan.reduce((s, d) => s + d.plannedQty, 0).toLocaleString()} pcs
              </span>
            </div>

            <div className="overflow-x-auto pb-2">
              <div className="flex items-end gap-2 min-w-max h-48 pt-4 px-2 border-b border-[var(--color-border)]">
                {engineResult.dailyProductionPlan.slice(0, 35).map(day => {
                  const maxQty = Math.max(...engineResult.dailyProductionPlan.map(d => d.dailyCapacity), 1);
                  const heightPct = Math.max(8, Math.round((day.plannedQty / maxQty) * 100));
                  return (
                    <div key={day.date} className="flex flex-col items-center gap-1 w-12">
                      <span className="text-[10px] font-mono font-bold text-sky-500">{day.plannedQty}</span>
                      <div className="w-8 h-32 flex items-end bg-[var(--color-surface)] rounded-t border border-[var(--color-border)] overflow-hidden">
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full transition-all ${
                            day.overtimeHours > 0 ? 'bg-emerald-500' : 'bg-sky-500'
                          }`}
                          title={`${day.date}: ${day.plannedQty} pcs (${day.workingHours}h + ${day.overtimeHours}h OT @ ${day.effectiveEfficiency}% eff)`}
                        />
                      </div>
                      <span className="text-[9px] font-mono text-[var(--color-text-muted)]">
                        {formatDisplayShort(day.date)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Dynamic Factory Production Calendar Grid */}
          <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-500" />
                <span>Dynamic Production Calendar (Asia/Dhaka — Holidays, OT &amp; Efficiency Overrides)</span>
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-[var(--color-text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-500/30 border border-sky-500" /> Planned Sewing
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/20 border border-rose-500" /> Holiday / Off
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {calendarStripDates.map(d => {
                const cal = getCalendarDayInfo(d, factoryCalendar, workingHours, 5);
                const prod = dailyPlanByDate.get(d);
                return (
                  <div
                    key={d}
                    className={`p-2.5 rounded-lg border text-xs flex flex-col justify-between min-h-[82px] ${
                      !cal.isWorkingDay
                        ? 'bg-rose-500/[0.08] border-rose-500/30 text-rose-700 dark:text-rose-300'
                        : prod
                          ? 'bg-sky-500/[0.10] border-sky-500/45'
                          : 'bg-[var(--color-surface)] border-[var(--color-border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="font-bold">{formatDisplayShort(d)}</span>
                      <span>
                        {cal.isWorkingDay ? `${cal.workingHours + (cal.overtimeHours || 0)}h` : 'OFF'}
                      </span>
                    </div>
                    {!cal.isWorkingDay ? (
                      <div className="text-[10px] font-semibold truncate">{cal.holidayName || 'Weekly Off'}</div>
                    ) : prod ? (
                      <div>
                        <div className="font-mono font-extrabold text-sm text-sky-600 dark:text-sky-400">
                          {prod.plannedQty.toLocaleString()} <span className="text-[10px] font-normal">pcs</span>
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          Eff {prod.effectiveEfficiency}% {prod.overtimeHours > 0 ? `· +${prod.overtimeHours}h OT` : ''}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[10px] text-[var(--color-text-muted)]">Working day</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 4: LINE LOADING HEATMAP                                     */}
      {/* =================================================================== */}
      {activeSubTab === 'heatmap' && (
        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-500" />
                <span>Sewing Line Loading Heatmap (Finite Capacity Utilization %)</span>
              </h3>
              <p className="text-[11px] text-[var(--color-text-muted)]">
                Detects overlaps, manpower shortages, and &gt;100% line overloads across active sewing lines.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <label className="text-[11px] text-[var(--color-text-muted)] font-semibold">Start Window:</label>
              <input
                type="date"
                value={heatmapStartDate}
                onChange={e => setHeatmapStartDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] font-mono text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-[var(--color-surface)] border-b border-[var(--color-border)]">
                  <th className="py-2 px-3 text-left sticky left-0 bg-[var(--color-surface)] z-10 min-w-[120px]">
                    Line (MP)
                  </th>
                  {heatmapDates.map(d => {
                    const cal = getCalendarDayInfo(d, factoryCalendar, 8, 5);
                    return (
                      <th
                        key={d}
                        className={`py-2 px-1.5 text-center font-mono min-w-[54px] ${
                          !cal.isWorkingDay ? 'text-rose-500 bg-rose-500/[0.08]' : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {formatDisplayShort(d)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {activeLines.slice(0, 18).map(line => (
                  <tr key={line.id}>
                    <td className="py-2 px-3 font-mono font-bold sticky left-0 bg-[var(--color-surface-2)] z-10 border-r border-[var(--color-border)] whitespace-nowrap">
                      Line {line.lineNo}{' '}
                      <span className="text-[10px] font-normal text-[var(--color-text-muted)]">({line.manpower})</span>
                    </td>
                    {heatmapDates.map(d => {
                      const cal = getCalendarDayInfo(d, factoryCalendar, line.workingHours || 8, 5);
                      const cell = loadingByLineDate.get(`${line.id}::${d}`);
                      if (!cal.isWorkingDay) {
                        return (
                          <td
                            key={d}
                            className="py-1.5 px-1 text-center bg-rose-500/[0.08] text-rose-500/70 font-mono text-[10px]"
                            title={`${d}: ${cal.holidayName || 'Off'}`}
                          >
                            OFF
                          </td>
                        );
                      }
                      const pct = cell?.loadingPercentage || 0;
                      const isOver = cell?.isOverloaded || cell?.hasOverlap;
                      const bgClass = isOver
                        ? 'bg-rose-500/25 text-rose-700 dark:text-rose-200 font-extrabold'
                        : pct >= 85
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold'
                          : pct > 0
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold'
                            : 'text-[var(--color-text-muted)]';

                      return (
                        <td
                          key={d}
                          className={`py-1.5 px-1 text-center font-mono border-l border-[var(--color-border)]/40 ${bgClass}`}
                          title={
                            cell
                              ? `Line ${line.lineNo} on ${d}\nLoad: ${pct}%\nOrders: ${cell.allocatedOrder.join(', ') || 'Idle'}\nOutput: ${cell.plannedOutput} / Cap: ${cell.plannedCapacity} pcs`
                              : ''
                          }
                        >
                          {pct > 0 ? `${pct}%` : '·'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 5: REVISION HISTORY                                         */}
      {/* =================================================================== */}
      {activeSubTab === 'revisions' && selectedCard && (
        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-500" />
              <span>Plan Revision History — PO {selectedCard.poNumber}</span>
            </h3>
            <span className="text-[11px] text-[var(--color-text-muted)]">
              Committed revisions preserve actual output and completed T&amp;A milestones
            </span>
          </div>

          {!selectedCard.revisions || selectedCard.revisions.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--color-text-muted)]">
              <Layers className="w-6 h-6 mx-auto mb-2 opacity-40" />
              No revisions committed yet for PO {selectedCard.poNumber}. Click &ldquo;Commit &amp; Save Revision&rdquo; above to snapshot a schedule version.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--color-surface)] border-b border-[var(--color-border)] text-[11px] text-[var(--color-text-muted)] uppercase">
                    <th className="py-2 px-3">Rev</th>
                    <th className="py-2 px-3">Timestamp</th>
                    <th className="py-2 px-3">Mode</th>
                    <th className="py-2 px-3">Sewing Window</th>
                    <th className="py-2 px-3">Ex-factory</th>
                    <th className="py-2 px-3 text-right">Qty / MP / Eff</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Summary &amp; Planner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {selectedCard.revisions.map(rev => {
                    const revBadge = getFeasibilityBadge(rev.feasibilityStatus);
                    return (
                      <tr key={rev.version} className="hover:bg-[var(--color-surface-3)]/40">
                        <td className="py-2 px-3 font-mono font-bold text-sky-500">v{rev.version}</td>
                        <td className="py-2 px-3 font-mono text-[11px] text-[var(--color-text-muted)]">
                          {rev.timestamp.replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="py-2 px-3 font-bold text-[11px]">{rev.planningMode}</td>
                        <td className="py-2 px-3 font-mono">
                          {rev.sewingStartDate} → {rev.sewingEndDate}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold">{rev.exFactoryDate || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono text-[11px]">
                          {rev.orderQty.toLocaleString()} pcs · {rev.manpower} MP · {rev.plannedEfficiency}%
                        </td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${revBadge.classes}`}>
                            {rev.feasibilityStatus}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[11px]">
                          <div className="font-medium">{rev.summary}</div>
                          <div className="text-[10px] text-[var(--color-text-muted)]">{rev.changedBy}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
