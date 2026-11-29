import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { LineSuggestion, PlanCard, PlanningMode } from '../../types';
import {
  Workflow,
  Plus,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Calendar,
  AlertTriangle,
  Sparkles,
  Layers,
  GitMerge,
  Lock,
  CheckCircle2,
  X,
  Flame
} from 'lucide-react';
import {
  calcDayTarget,
  calcPlanAmountTk,
  calcPlanMinutes,
  countWorkingDays,
  fillSewingPlan,
  formatDisplayShort,
  shiftWorkingDays,
  suggestLines,
  validateAllocation
} from '../../utils/planningEngine';
import { generateBackwardPlan } from '../../utils/productionPlanningEngine';
import { PlanningModeSelector } from '../engine/PlanningModeSelector';
import { ProcessTimelineModal } from '../planning/ProcessTimelineModal';
import { ProposalModal } from '../planning/ProposalModal';
import { LineDayWiseLoadPanel } from './LineDayWiseLoadPanel';

export const LineAllocationWorkspace: React.FC = () => {
  const {
    factories,
    units,
    lines,
    plans,
    rampProfiles,
    calendarContext,
    factoryCalendar,
    tnaLeadTimes,
    accessRole,
    selectedOrderForAllocation,
    setSelectedOrderForAllocation,
    allocateOrderToLine,
    reorderLineAllocations,
    resetLineToAuto
  } = useApp();

  const isAdmin = accessRole === 'Admin';
  const activeLines = useMemo(() => lines.filter(l => l.status === 'Active'), [lines]);

  const [selectedLineId, setSelectedLineId] = useState<string>(activeLines[0]?.id || lines[0]?.id || '');
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [showDayWiseLoad, setShowDayWiseLoad] = useState<boolean>(false);
  const [drawerOrderScope, setDrawerOrderScope] = useState<'UNASSIGNED' | 'ALLOCATED'>('UNASSIGNED');
  const [frpCard, setFrpCard] = useState<PlanCard | null>(null);
  const [confirmResetLine, setConfirmResetLine] = useState<boolean>(false);

  // Auto-suggest modal state
  const [suggestOrder, setSuggestOrder] = useState<PlanCard | null>(null);
  const [suggestions, setSuggestions] = useState<LineSuggestion[]>([]);

  // Drawer form state
  const [sourceOrderId, setSourceOrderId] = useState<string>('');
  const [allocatedQty, setAllocatedQty] = useState<number>(6000);
  const [operators, setOperators] = useState<number>(42);
  const [helpers, setHelpers] = useState<number>(10);
  const [hoursPerDay, setHoursPerDay] = useState<number>(11);
  const [planEff, setPlanEff] = useState<number>(60);
  const [rampProfileId, setRampProfileId] = useState<string>(rampProfiles[0]?.id || 'ramp-standard-500');
  const [startDate, setStartDate] = useState<string>('2026-11-18');
  const [drawerPlanningMode, setDrawerPlanningMode] = useState<PlanningMode>('FORWARD');
  const [drawerExFactoryDate, setDrawerExFactoryDate] = useState<string>('2026-12-10');

  const selectedLine = useMemo(
    () => lines.find(l => l.id === selectedLineId) || activeLines[0],
    [lines, selectedLineId, activeLines]
  );

  // Segregated order lists: Unassigned (assign to new line) vs Allocated (update existing line)
  const unallocatedOrders = useMemo(
    () => plans.filter(p => !p.lineId || !lines.some(l => l.id === p.lineId)),
    [plans, lines]
  );
  const allocatedOrders = useMemo(
    () => plans.filter(p => Boolean(p.lineId && lines.some(l => l.id === p.lineId))),
    [plans, lines]
  );
  const drawerScopedOrders = useMemo(
    () => (drawerOrderScope === 'UNASSIGNED' ? unallocatedOrders : allocatedOrders),
    [drawerOrderScope, unallocatedOrders, allocatedOrders]
  );

  // Selected line's priority-sorted allocations
  const lineQueue = useMemo(() => {
    if (!selectedLine) return [];
    return plans
      .filter(p => p.lineId === selectedLine.id)
      .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99) || a.startDate.localeCompare(b.startDate));
  }, [plans, selectedLine]);

  // Free-from date per line
  const lineMetaById = useMemo(() => {
    const map = new Map<string, { count: number; loadPct: number; freeFrom: string; overrides: number }>();
    lines.forEach(l => {
      const lPlans = plans.filter(p => p.lineId === l.id && p.runStatus !== 'Finished');
      const latestPed = lPlans.reduce((max, p) => (p.endDate > max ? p.endDate : max), '');
      const freeFrom = latestPed ? shiftWorkingDays(latestPed, 1, calendarContext) : '2026-11-11';
      const loadedDays = lPlans.reduce((s, p) => s + countWorkingDays(p.startDate, p.endDate, calendarContext), 0);
      const loadPct = Math.min(100, Math.round((loadedDays / 26) * 100));
      const overrides = lPlans.reduce(
        (s, p) => s + Object.keys(p.overrides || {}).length + Object.keys(p.processStartOverrides || {}).length,
        0
      );
      map.set(l.id, { count: lPlans.length, loadPct, freeFrom, overrides });
    });
    return map;
  }, [lines, plans, calendarContext]);

  // Pre-open drawer when jumping from Order Database's "Assign Line"
  useEffect(() => {
    if (selectedOrderForAllocation) {
      const ord = plans.find(p => p.id === selectedOrderForAllocation);
      if (ord && selectedLine) {
        const isAssigned = Boolean(ord.lineId && lines.some(l => l.id === ord.lineId));
        setDrawerOrderScope(isAssigned ? 'ALLOCATED' : 'UNASSIGNED');
        setSourceOrderId(ord.id);
        setAllocatedQty(ord.orderQty);
        setOperators(selectedLine.operators ?? Math.round(selectedLine.manpower * 0.8));
        setHelpers(selectedLine.helpers ?? 8);
        setHoursPerDay(selectedLine.workingHours);
        setPlanEff(selectedLine.targetEfficiency);
        setRampProfileId(ord.rampProfileId || rampProfiles[0]?.id || 'ramp-standard-500');
        const meta = lineMetaById.get(selectedLine.id);
        setStartDate(meta?.freeFrom || '2026-11-18');
        setIsDrawerOpen(true);
        if (!isAssigned) {
          setShowDayWiseLoad(true);
        }
      }
      setSelectedOrderForAllocation(null);
    }
  }, [selectedOrderForAllocation, plans, lines, selectedLine, rampProfiles, lineMetaById, setSelectedOrderForAllocation]);

  const openAddDrawerForLine = (orderToPreselect?: PlanCard, openDayWiseLoad = false) => {
    if (!selectedLine) return;
    const isPreselectedAllocated = Boolean(
      orderToPreselect?.lineId && lines.some(l => l.id === orderToPreselect.lineId)
    );
    const nextScope: 'UNASSIGNED' | 'ALLOCATED' = orderToPreselect
      ? isPreselectedAllocated
        ? 'ALLOCATED'
        : 'UNASSIGNED'
      : unallocatedOrders.length > 0
        ? 'UNASSIGNED'
        : 'ALLOCATED';
    setDrawerOrderScope(nextScope);
    const ord =
      orderToPreselect ||
      (nextScope === 'UNASSIGNED' ? unallocatedOrders[0] : allocatedOrders[0]) ||
      plans[0];
    setSourceOrderId(ord?.id || '');
    setAllocatedQty(ord?.orderQty || 6000);
    setOperators(selectedLine.operators ?? Math.round(selectedLine.manpower * 0.8));
    setHelpers(selectedLine.helpers ?? Math.max(0, selectedLine.manpower - Math.round(selectedLine.manpower * 0.8)));
    setHoursPerDay(selectedLine.workingHours || 11);
    setPlanEff(selectedLine.targetEfficiency || 60);
    setRampProfileId(ord?.rampProfileId || rampProfiles[0]?.id || 'ramp-standard-500');
    const meta = lineMetaById.get(selectedLine.id);
    setStartDate(meta?.freeFrom || '2026-11-18');
    setIsDrawerOpen(true);
    if (openDayWiseLoad || nextScope === 'UNASSIGNED') {
      setShowDayWiseLoad(true);
    }
  };

  const handleSelectLineFromDayWiseLoad = (newLineId: string, suggestedStartDate?: string) => {
    setSelectedLineId(newLineId);
    setConfirmResetLine(false);
    const targetLine = lines.find(l => l.id === newLineId);
    if (targetLine) {
      const ops = targetLine.operators ?? Math.round(targetLine.manpower * 0.8);
      setOperators(ops);
      setHelpers(targetLine.helpers ?? Math.max(0, targetLine.manpower - ops));
      setHoursPerDay(targetLine.workingHours || 11);
      setPlanEff(targetLine.targetEfficiency || 60);
    }
    if (suggestedStartDate) {
      setStartDate(suggestedStartDate);
    } else {
      const meta = lineMetaById.get(newLineId);
      if (meta?.freeFrom) setStartDate(meta.freeFrom);
    }
  };

  const chosenOrder = useMemo(
    () => plans.find(p => p.id === sourceOrderId) || null,
    [plans, sourceOrderId]
  );

  // Live preview calculation inside the drawer (supports Forward & Backward modes)
  const livePreview = useMemo(() => {
    if (!chosenOrder) return null;
    const smv = chosenOrder.smv || 10;
    const dayTarget = calcDayTarget(operators, helpers, hoursPerDay, planEff, smv);
    const ramp = rampProfiles.find(r => r.id === rampProfileId) || rampProfiles[0];

    let effectiveStartDate = startDate;
    let backwardAlerts: string[] = [];

    if (drawerPlanningMode === 'BACKWARD' && drawerExFactoryDate) {
      const backRes = generateBackwardPlan(
        {
          id: chosenOrder.id,
          orderNo: chosenOrder.poNumber,
          buyer: chosenOrder.buyer,
          styleNo: chosenOrder.style,
          productCategory: chosenOrder.item || chosenOrder.category,
          orderQty: Math.max(1, allocatedQty),
          smv,
          lineId: selectedLine?.id || '',
          manpower: Math.max(1, operators + helpers),
          workingHours: Math.max(1, hoursPerDay),
          plannedEfficiency: Math.max(1, planEff),
          planningMode: 'BACKWARD',
          plannedSewingStartDate: null,
          plannedSewingEndDate: null,
          plannedExFactoryDate: drawerExFactoryDate,
          dailyCapacity: dayTarget,
          requiredWorkingDays: 1,
          status: 'DRAFT',
          createdAt: '',
          updatedAt: '',
          route: chosenOrder.route || 'Solid'
        },
        factoryCalendar,
        {
          existingPlans: plans,
          lines,
          leadTimes: tnaLeadTimes,
          referenceToday: '2026-11-11'
        }
      );
      if (backRes.sewingStartDate) {
        effectiveStartDate = backRes.sewingStartDate;
      }
      backwardAlerts = backRes.alerts.map(a => a.message);
    }

    const sim = fillSewingPlan({
      allocationId: 'preview',
      orderQty: allocatedQty,
      startDate: effectiveStartDate,
      dayTarget,
      rampProfile: ramp,
      calendar: calendarContext
    });
    const planMin = calcPlanMinutes(allocatedQty, smv);
    const cmTk = chosenOrder.cmPerPc ?? Math.round((chosenOrder.cm || 0) * 120);
    const planTk = calcPlanAmountTk(allocatedQty, cmTk);
    const warnings = [
      ...backwardAlerts,
      ...validateAllocation({
        allocatedQty,
        orderBalance: chosenOrder.orderQty,
        ped: sim.ped,
        shipDate: drawerPlanningMode === 'BACKWARD' ? drawerExFactoryDate : (chosenOrder.shipDate || chosenOrder.updatedEtd || chosenOrder.etd),
        route: chosenOrder.route || 'Solid',
        psd: sim.psd,
        calendar: calendarContext
      })
    ];

    return {
      dayTarget,
      psd: sim.psd,
      ped: sim.ped,
      workingDays: sim.dailyPlans.length,
      firstSixDays: sim.dailyPlans.slice(0, 6),
      planMin,
      planTk,
      warnings
    };
  }, [
    chosenOrder,
    operators,
    helpers,
    hoursPerDay,
    planEff,
    rampProfileId,
    rampProfiles,
    allocatedQty,
    startDate,
    drawerPlanningMode,
    drawerExFactoryDate,
    selectedLine,
    factoryCalendar,
    plans,
    lines,
    tnaLeadTimes,
    calendarContext
  ]);

  const handleMovePriority = (index: number, direction: -1 | 1) => {
    if (!selectedLine) return;
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= lineQueue.length) return;
    const ids = lineQueue.map(c => c.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIdx, 0, moved);
    reorderLineAllocations(selectedLine.id, ids);
  };

  const handleSaveAllocation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLine || !chosenOrder) return;
    allocateOrderToLine({
      sourceOrderId: chosenOrder.id,
      lineId: selectedLine.id,
      allocatedQty,
      operators,
      helpers,
      hoursPerDay,
      planEff,
      rampProfileId,
      startDate: drawerPlanningMode === 'BACKWARD' && livePreview ? livePreview.psd : startDate
    });
    setIsDrawerOpen(false);
  };

  const handleOpenAutoSuggest = (ord: PlanCard) => {
    const top3 = suggestLines({
      orderQty: ord.orderQty,
      smv: ord.smv,
      item: ord.item || ord.category,
      shipDate: ord.shipDate || ord.updatedEtd || ord.etd,
      referenceDate: ord.startDate || '2026-11-11',
      lines,
      plans,
      factories,
      units,
      rampProfile: rampProfiles[0],
      calendar: calendarContext
    });
    setSuggestOrder(ord);
    setSuggestions(top3);
  };

  const handleAcceptSuggestion = (s: LineSuggestion) => {
    if (!suggestOrder) return;
    const targetLine = lines.find(l => l.id === s.lineId);
    allocateOrderToLine({
      sourceOrderId: suggestOrder.id,
      lineId: s.lineId,
      allocatedQty: suggestOrder.orderQty,
      operators: targetLine?.operators ?? 40,
      helpers: targetLine?.helpers ?? 8,
      hoursPerDay: targetLine?.workingHours ?? 11,
      planEff: targetLine?.targetEfficiency ?? 60,
      rampProfileId: suggestOrder.rampProfileId || rampProfiles[0]?.id || 'ramp-standard-500',
      startDate: s.proposedPsd,
      autoSuggested: true
    });
    setSelectedLineId(s.lineId);
    setSuggestOrder(null);
  };

  const selectedLineMeta = selectedLine ? lineMetaById.get(selectedLine.id) : undefined;
  const selectedFactory = factories.find(f => f.id === (selectedLine?.factoryId || selectedLine?.plantId));
  const selectedUnit = units.find(u => u.id === (selectedLine?.unitId || selectedLine?.floorId));

  return (
    <div className="w-full flex flex-col gap-4 px-4 py-4 bg-[var(--color-bg)] text-[var(--color-text)] min-h-[calc(100vh-92px)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--color-border)]">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2 tracking-tight">
            <Workflow className="w-5 h-5 text-sky-500" />
            <span>Line Allocation &amp; Priority Sequencing</span>
          </h2>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Load orders onto sewing lines in priority order, inspect live Day Target, and open the 8-row FRP Process Timeline
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowDayWiseLoad(prev => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
              showDayWiseLoad
                ? 'bg-sky-500/20 border-sky-500/50 text-sky-600 dark:text-sky-300'
                : 'bg-[var(--color-surface-2)] border-[var(--color-border)] hover:bg-[var(--color-surface-3)]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            <span>{showDayWiseLoad ? 'Hide Line Day-Wise Load' : 'Line Day-Wise Load'}</span>
          </button>

          {unallocatedOrders.length > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 font-bold">
              {unallocatedOrders.length} Unallocated Order{unallocatedOrders.length > 1 ? 's' : ''} Pending
            </span>
          )}
        </div>
      </div>

      {/* Interactive Line Day-Wise Load Matrix (choose exact line & free date) */}
      {showDayWiseLoad && (
        <LineDayWiseLoadPanel
          lines={activeLines}
          plans={plans}
          factories={factories}
          units={units}
          factoryCalendar={factoryCalendar}
          selectedLineId={selectedLine?.id || ''}
          onSelectLine={handleSelectLineFromDayWiseLoad}
          excludeOrderId={isDrawerOpen && drawerOrderScope === 'ALLOCATED' ? chosenOrder?.id : undefined}
          proposedStartDate={isDrawerOpen && livePreview ? livePreview.psd : startDate}
          proposedEndDate={isDrawerOpen && livePreview ? livePreview.ped : null}
          orderSmv={isDrawerOpen ? chosenOrder?.smv : undefined}
          orderQty={isDrawerOpen ? allocatedQty : undefined}
          title={
            isDrawerOpen && chosenOrder
              ? `Line Day-Wise Load — Select Exact Line for ERP ${chosenOrder.erpNos?.join('/') || chosenOrder.poNumber} (${allocatedQty.toLocaleString()} pcs)`
              : 'Line Day-Wise Load — Compare Daily Line Occupancy & Pick Exact Line'
          }
          onClose={() => setShowDayWiseLoad(false)}
        />
      )}

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
        {/* Left Column: Factory -> Unit grouped Line List */}
        <div className="lg:col-span-4 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl p-3.5 flex flex-col gap-3 max-h-[78vh] overflow-y-auto">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--color-border)]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
              Factory → Unit → Lines ({activeLines.length})
            </h3>
          </div>

          {factories
            .filter(f => !f.isBulkCapacityOnly)
            .map(fac => {
              const facUnits = units.filter(u => u.factoryId === fac.id);
              const facHasLines = activeLines.some(l => (l.factoryId || l.plantId) === fac.id);
              if (!facHasLines) return null;

              return (
                <div key={fac.id} className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400 px-1">
                    {fac.name}
                  </div>
                  {facUnits.map(unit => {
                    const unitLines = activeLines.filter(l => (l.unitId || l.floorId) === unit.id);
                    if (unitLines.length === 0) return null;

                    return (
                      <div key={unit.id} className="space-y-1.5 pl-1">
                        <div className="text-[10px] font-bold text-[var(--color-text-muted)] px-1">
                          {unit.name}
                        </div>
                        {unitLines.map(line => {
                          const meta = lineMetaById.get(line.id);
                          const isSelected = selectedLine?.id === line.id;
                          return (
                            <button
                              key={line.id}
                              type="button"
                              onClick={() => {
                                setSelectedLineId(line.id);
                                setConfirmResetLine(false);
                              }}
                              className={`w-full text-left p-2.5 rounded-lg border transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-sky-500/15 border-sky-500 ring-1 ring-sky-500'
                                  : 'bg-[var(--color-surface)] border-[var(--color-border)] hover:border-sky-500/50'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-xs flex items-center gap-1.5">
                                  <span>Line {line.lineNo}</span>
                                  {line.isMerged && (
                                    <GitMerge className="w-3 h-3 text-indigo-400" />
                                  )}
                                </span>
                                <span
                                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                                    (meta?.loadPct || 0) >= 85
                                      ? 'bg-rose-500/15 text-rose-500'
                                      : (meta?.loadPct || 0) >= 50
                                      ? 'bg-emerald-500/15 text-emerald-500'
                                      : 'bg-[var(--color-surface-3)] text-[var(--color-text-muted)]'
                                  }`}
                                >
                                  {meta?.loadPct || 0}% load
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] mt-1">
                                <span>{meta?.count || 0} order(s) · {line.manpower} MP</span>
                                <span>Free: <strong className="text-[var(--color-text)]">{formatDisplayShort(meta?.freeFrom || '2026-11-11')}</strong></span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              );
            })}

          {/* Unallocated Orders Quick Pool */}
          {unallocatedOrders.length > 0 && (
            <div className="pt-3 border-t border-[var(--color-border)] space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-500 px-1">
                Unallocated Orders ({unallocatedOrders.length})
              </div>
              {unallocatedOrders.map(ord => (
                <div
                  key={ord.id}
                  className="p-2.5 rounded-lg bg-[var(--color-surface)] border border-amber-500/30 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between font-mono font-bold">
                    <span className="text-sky-500">ERP {ord.erpNos?.join('/') || ord.poNumber}</span>
                    <span>{ord.orderQty.toLocaleString()} pcs</span>
                  </div>
                  <div className="text-[11px] text-[var(--color-text-muted)]">
                    {ord.buyer} · {ord.item || ord.category} · {ord.route || 'Solid'}
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenAutoSuggest(ord)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 text-[10px] font-bold cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        Auto-suggest
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddDrawerForLine(ord, true)}
                        className="flex-1 px-2 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-[10px] font-bold cursor-pointer"
                      >
                        Pick Line &amp; Load
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Selected Line Priority Queue & Allocation Drawer */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          {selectedLine && (
            <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl p-4 space-y-4">
              {/* Line Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--color-border)]">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold">
                      {selectedFactory?.name} · {selectedUnit?.name} · Line {selectedLine.lineNo}
                    </h3>
                    {(selectedLineMeta?.overrides || 0) > 0 ? (
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Manual ({selectedLineMeta?.overrides} override{(selectedLineMeta?.overrides || 0) > 1 ? 's' : ''})
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                        Auto
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                    {selectedLine.operators ?? Math.round(selectedLine.manpower * 0.8)} Ops +{' '}
                    {selectedLine.helpers ?? 8} Helpers ({selectedLine.manpower} MP) · {selectedLine.workingHours}h/d ·{' '}
                    {selectedLine.targetEfficiency}% Target Eff · Free from{' '}
                    <strong className="text-[var(--color-text)]">{selectedLineMeta?.freeFrom}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {isAdmin && (selectedLineMeta?.overrides || 0) > 0 && !confirmResetLine && (
                    <button
                      type="button"
                      onClick={() => setConfirmResetLine(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Line to Auto</span>
                    </button>
                  )}
                  {confirmResetLine && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs">
                      <span className="font-semibold text-rose-500">Reset all?</span>
                      <button
                        type="button"
                        onClick={() => {
                          resetLineToAuto(selectedLine.id);
                          setConfirmResetLine(false);
                        }}
                        className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetLine(false)}
                        className="px-2 py-0.5 rounded bg-[var(--color-surface-3)] cursor-pointer"
                      >
                        No
                      </button>
                    </div>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => openAddDrawerForLine()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Order to Line</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Priority Queue List */}
              {lineQueue.length === 0 ? (
                <div className="text-center py-10 text-xs text-[var(--color-text-muted)] border border-dashed border-[var(--color-border)] rounded-xl">
                  No orders allocated on Line {selectedLine.lineNo}. Click &ldquo;+ Add Order to Line&rdquo; to load an order.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {lineQueue.map((card, idx) => {
                    const cardOverrides =
                      Object.keys(card.overrides || {}).length +
                      Object.keys(card.processStartOverrides || {}).length;
                    const days = countWorkingDays(card.startDate, card.endDate, calendarContext);
                    const planMin = calcPlanMinutes(card.orderQty, card.smv);
                    const cmTk = card.cmPerPc ?? Math.round((card.cm || 0) * 120);
                    const planTk = calcPlanAmountTk(card.orderQty, cmTk);

                    return (
                      <div
                        key={card.id}
                        className="p-3.5 rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          {/* Priority Badge + Reorder */}
                          <div className="flex flex-col items-center gap-1">
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30 font-mono font-extrabold text-[11px]">
                              P{idx + 1}
                            </span>
                            {isAdmin && lineQueue.length > 1 && (
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMovePriority(idx, -1)}
                                  className="p-0.5 rounded hover:bg-[var(--color-surface-3)] disabled:opacity-30 cursor-pointer"
                                  title="Move up priority"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === lineQueue.length - 1}
                                  onClick={() => handleMovePriority(idx, 1)}
                                  className="p-0.5 rounded hover:bg-[var(--color-surface-3)] disabled:opacity-30 cursor-pointer"
                                  title="Move down priority"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-sm text-sky-500">
                                ERP {card.erpNos?.join('/') || card.poNumber}
                              </span>
                              <span className="font-bold text-xs">{card.buyer}</span>
                              <span className="text-xs text-[var(--color-text-muted)]">
                                {card.item || card.category}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                  (card.route || 'Solid') === 'Solid'
                                    ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30'
                                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {card.route || 'Solid'}
                              </span>
                              {cardOverrides > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                                  M ({cardOverrides})
                                </span>
                              )}
                              {card.atRisk && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
                                  At Risk
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] text-[var(--color-text-muted)] flex flex-wrap gap-x-4 gap-y-0.5 tabular-nums">
                              <span>
                                Qty: <strong className="text-[var(--color-text)]">{card.orderQty.toLocaleString()} pcs</strong>
                              </span>
                              <span>
                                Day Target: <strong className="text-[var(--color-text)]">{(card.dayTarget || card.plannedPcsPerDay || 0).toLocaleString()} pcs/d</strong>
                              </span>
                              <span>
                                PSD → PED: <strong className="text-[var(--color-text)]">{card.startDate} → {card.endDate}</strong> ({days}d)
                              </span>
                              <span>
                                Min: <strong className="text-[var(--color-text)]">{planMin.toLocaleString()}</strong>
                              </span>
                              <span>
                                Amount: <strong className="text-emerald-500">৳{planTk.toLocaleString()}</strong>
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setFrpCard(card)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-xs font-semibold cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5 text-sky-500" />
                          <span>FRP Process Timeline</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Add Order to Line Live Preview Drawer Panel */}
          {isDrawerOpen && selectedLine && (
            <div className="bg-[var(--color-surface-2)] border-2 border-sky-500/50 rounded-xl p-5 shadow-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-3">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Layers className="w-4 h-4 text-sky-500" />
                    <span>Add Order to Line {selectedLine.lineNo}</span>
                  </h3>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    Live calculation of Day Target, PSD → PED, Forward / Backward scheduling, and ETD risk check
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <PlanningModeSelector
                    compact
                    value={drawerPlanningMode}
                    onChange={mode => setDrawerPlanningMode(mode)}
                  />
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen(false)}
                    className="p-1 rounded-lg hover:bg-[var(--color-surface-3)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveAllocation} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                      <label className="font-semibold text-[var(--color-text-muted)]">Select Order (ERP / PO)</label>
                      <div className="inline-flex rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] p-0.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerOrderScope('UNASSIGNED');
                            setShowDayWiseLoad(true);
                            const first = unallocatedOrders[0];
                            setSourceOrderId(first?.id || '');
                            if (first) setAllocatedQty(first.orderQty);
                          }}
                          className={`px-2 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                            drawerOrderScope === 'UNASSIGNED'
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                          }`}
                        >
                          Unassigned ({unallocatedOrders.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerOrderScope('ALLOCATED');
                            const first = allocatedOrders[0];
                            setSourceOrderId(first?.id || '');
                            if (first) setAllocatedQty(first.orderQty);
                          }}
                          className={`px-2 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                            drawerOrderScope === 'ALLOCATED'
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                          }`}
                        >
                          Allocated Line ({allocatedOrders.length})
                        </button>
                      </div>
                    </div>
                    <select
                      value={sourceOrderId}
                      onChange={e => {
                        setSourceOrderId(e.target.value);
                        const found = plans.find(p => p.id === e.target.value);
                        if (found) setAllocatedQty(found.orderQty);
                      }}
                      disabled={drawerScopedOrders.length === 0}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-60"
                    >
                      {drawerScopedOrders.length === 0 ? (
                        <option value="">
                          {drawerOrderScope === 'UNASSIGNED'
                            ? 'No unassigned orders pending'
                            : 'No allocated orders available'}
                        </option>
                      ) : (
                        drawerScopedOrders.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.lineId ? `[Line ${lines.find(l => l.id === p.lineId)?.lineNo}] ` : '[Unassigned] '}
                            ERP {p.erpNos?.join('/') || p.poNumber} · {p.buyer} · {p.item || p.category} ({p.orderQty.toLocaleString()} pcs, SMV {p.smv})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-[var(--color-text-muted)]">Allocated Qty (pcs)</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={allocatedQty}
                      onChange={e => setAllocatedQty(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold text-[var(--color-text)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1 text-[var(--color-text-muted)]">Operators</label>
                    <input
                      type="number"
                      min={1}
                      value={operators}
                      onChange={e => setOperators(Number(e.target.value))}
                      className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-[var(--color-text-muted)]">Helpers</label>
                    <input
                      type="number"
                      min={0}
                      value={helpers}
                      onChange={e => setHelpers(Number(e.target.value))}
                      className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-[var(--color-text-muted)]">Hours/Day</label>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={hoursPerDay}
                      onChange={e => setHoursPerDay(Number(e.target.value))}
                      className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-[var(--color-text-muted)]">Plan Eff %</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={planEff}
                      onChange={e => setPlanEff(Number(e.target.value))}
                      className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1 text-[var(--color-text-muted)]">
                      {drawerPlanningMode === 'BACKWARD' ? 'Ex-factory Date' : 'Start Date (PSD)'}
                    </label>
                    {drawerPlanningMode === 'BACKWARD' ? (
                      <input
                        type="date"
                        value={drawerExFactoryDate}
                        onChange={e => setDrawerExFactoryDate(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-bg)] border border-indigo-500/50"
                      />
                    ) : (
                      <input
                        type="date"
                        value={startDate}
                        onChange={e => setStartDate(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)]"
                      />
                    )}
                  </div>
                </div>

                {/* Live Calculation Preview Panel */}
                {livePreview && (
                  <div className="p-3.5 rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                      <div className="p-2 rounded-lg bg-[var(--color-surface-2)]">
                        <div className="text-[10px] uppercase text-[var(--color-text-muted)]">Day Target</div>
                        <div className="text-sm font-extrabold font-mono text-sky-500">
                          {livePreview.dayTarget.toLocaleString()} pcs/d
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-[var(--color-surface-2)]">
                        <div className="text-[10px] uppercase text-[var(--color-text-muted)]">PSD → PED</div>
                        <div className="text-xs font-bold mt-0.5">
                          {formatDisplayShort(livePreview.psd)} → {formatDisplayShort(livePreview.ped)}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-[var(--color-surface-2)]">
                        <div className="text-[10px] uppercase text-[var(--color-text-muted)]">Working Days</div>
                        <div className="text-sm font-extrabold font-mono">{livePreview.workingDays}d</div>
                      </div>
                      <div className="p-2 rounded-lg bg-[var(--color-surface-2)]">
                        <div className="text-[10px] uppercase text-[var(--color-text-muted)]">Plan Minutes</div>
                        <div className="text-sm font-extrabold font-mono">{livePreview.planMin.toLocaleString()}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-[var(--color-surface-2)]">
                        <div className="text-[10px] uppercase text-[var(--color-text-muted)]">Plan Amount</div>
                        <div className="text-sm font-extrabold font-mono text-emerald-500">
                          ৳{livePreview.planTk.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {/* First 6 Days Ramp-up Preview */}
                    <div>
                      <div className="text-[10px] font-bold uppercase text-[var(--color-text-muted)] mb-1.5">
                        First 6 Working Days Preview (Friday Off Auto-Skipped)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {livePreview.firstSixDays.map((d, i) => (
                          <div
                            key={d.date}
                            className="px-2.5 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-center"
                          >
                            <div className="text-[10px] text-[var(--color-text-muted)]">
                              D{i + 1} ({formatDisplayShort(d.date)})
                            </div>
                            <div className="font-mono font-bold text-xs text-rose-500">
                              {d.planQty.toLocaleString()}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Validation Warnings */}
                    {livePreview.warnings.length > 0 && (
                      <div className="space-y-1">
                        {livePreview.warnings.map((w, i) => (
                          <div
                            key={i}
                            className="flex items-start gap-1.5 p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-medium"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen(false)}
                    className="px-3.5 py-2 rounded-lg bg-[var(--color-surface-3)] border border-[var(--color-border)] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save &amp; Auto-Plan Line</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* FRP 8-Row Process Timeline Modal */}
      <ProcessTimelineModal
        isOpen={Boolean(frpCard)}
        onClose={() => setFrpCard(null)}
        card={frpCard}
      />

      {/* Auto-Suggest Top 3 Lines Proposal Modal */}
      <ProposalModal
        isOpen={Boolean(suggestOrder)}
        onClose={() => setSuggestOrder(null)}
        lines={lines}
        lineSuggestions={suggestions}
        suggestionOrder={suggestOrder}
        onSelectSuggestion={handleAcceptSuggestion}
      />
    </div>
  );
};
