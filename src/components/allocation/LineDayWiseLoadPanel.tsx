import React, { useMemo, useState, useEffect } from 'react';
import {
  Factory,
  FactoryCalendar,
  PlanCard,
  ProductionLine,
  Unit
} from '../../types';
import {
  addRawCalendarDays,
  computeLineLoading,
  getCalendarDayInfo,
  getDhakaTodayIso
} from '../../utils/productionPlanningEngine';
import { calcDayTarget, formatDisplayShort } from '../../utils/planningEngine';
import {
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  GitMerge,
  Search,
  X
} from 'lucide-react';

interface LineDayWiseLoadPanelProps {
  lines: ProductionLine[];
  plans: PlanCard[];
  factories: Factory[];
  units: Unit[];
  factoryCalendar: FactoryCalendar[];
  selectedLineId: string;
  onSelectLine: (lineId: string, suggestedStartDate?: string) => void;
  /** Order ID currently being edited (excluded from existing occupancy so it doesn't conflict with itself) */
  excludeOrderId?: string;
  /** Target sewing window start (YYYY-MM-DD) for visual highlight & free/busy check */
  proposedStartDate?: string | null;
  /** Target sewing window end (YYYY-MM-DD) for visual highlight & free/busy check */
  proposedEndDate?: string | null;
  /** Optional order SMV to compute estimated Day Target per line */
  orderSmv?: number;
  /** Optional order Qty to display estimated working days per line */
  orderQty?: number;
  /** Optional window length in days (default 14) */
  windowDays?: number;
  /** Header title override */
  title?: string;
  /** Optional externally-controlled factory filter ('ALL' or factoryId) */
  externalFactoryFilter?: string;
  /** Optional externally-controlled unit filter ('ALL' or unitId) */
  externalUnitFilter?: string;
  /** Optional close button handler */
  onClose?: () => void;
}

export const LineDayWiseLoadPanel: React.FC<LineDayWiseLoadPanelProps> = ({
  lines,
  plans,
  factories,
  units,
  factoryCalendar,
  selectedLineId,
  onSelectLine,
  excludeOrderId,
  proposedStartDate,
  proposedEndDate,
  orderSmv,
  orderQty,
  windowDays = 14,
  title = 'Line Day-Wise Load — Select Exact Sewing Line',
  externalFactoryFilter,
  externalUnitFilter,
  onClose
}) => {
  const defaultStart = useMemo(() => {
    if (proposedStartDate && /^\d{4}-\d{2}-\d{2}$/.test(proposedStartDate)) {
      return addRawCalendarDays(proposedStartDate, -1);
    }
    return getDhakaTodayIso();
  }, [proposedStartDate]);

  const [windowStart, setWindowStart] = useState<string>(defaultStart);
  const [factoryFilter, setFactoryFilter] = useState<string>(externalFactoryFilter || 'ALL');
  const [unitFilter, setUnitFilter] = useState<string>(externalUnitFilter || 'ALL');
  const [searchLine, setSearchLine] = useState<string>('');
  const [onlyFreeInWindow, setOnlyFreeInWindow] = useState<boolean>(false);

  useEffect(() => {
    if (externalFactoryFilter !== undefined) {
      setFactoryFilter(externalFactoryFilter);
    }
  }, [externalFactoryFilter]);

  useEffect(() => {
    if (externalUnitFilter !== undefined) {
      setUnitFilter(externalUnitFilter);
    }
  }, [externalUnitFilter]);

  // Re-center window when proposedStartDate shifts outside visible range
  useEffect(() => {
    if (!proposedStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(proposedStartDate)) return;
    const windowEnd = addRawCalendarDays(windowStart, windowDays - 1);
    if (proposedStartDate < windowStart || proposedStartDate > windowEnd) {
      setWindowStart(addRawCalendarDays(proposedStartDate, -1));
    }
  }, [proposedStartDate, windowDays]);

  const activeLines = useMemo(
    () => lines.filter(l => l.status === 'Active'),
    [lines]
  );

  const factoryMap = useMemo(
    () => new Map(factories.map(f => [f.id, f])),
    [factories]
  );
  const unitMap = useMemo(
    () => new Map(units.map(u => [u.id, u])),
    [units]
  );

  const otherPlans = useMemo(
    () => (excludeOrderId ? plans.filter(p => p.id !== excludeOrderId) : plans),
    [plans, excludeOrderId]
  );

  // Visible date columns
  const visibleDates = useMemo(() => {
    const arr: string[] = [];
    for (let i = 0; i < windowDays; i++) {
      arr.push(addRawCalendarDays(windowStart, i));
    }
    return arr;
  }, [windowStart, windowDays]);

  // Compute day-wise loading covering visible dates AND proposed order window (if wider)
  const computeRange = useMemo(() => {
    let start = visibleDates[0] || windowStart;
    let end = visibleDates[visibleDates.length - 1] || addRawCalendarDays(windowStart, windowDays - 1);
    if (proposedStartDate && proposedStartDate < start) start = proposedStartDate;
    if (proposedEndDate && proposedEndDate > end) end = proposedEndDate;
    return { start, end };
  }, [visibleDates, windowStart, windowDays, proposedStartDate, proposedEndDate]);

  const loadingList = useMemo(
    () =>
      computeLineLoading({
        plans: otherPlans,
        lines: activeLines,
        calendar: factoryCalendar,
        startDate: computeRange.start,
        endDate: computeRange.end
      }),
    [otherPlans, activeLines, factoryCalendar, computeRange]
  );

  const loadingByLineDate = useMemo(() => {
    const map = new Map<string, (typeof loadingList)[number]>();
    loadingList.forEach(item => map.set(`${item.lineId}::${item.date}`, item));
    return map;
  }, [loadingList]);

  // Per-line window availability summary (checks overlap with proposedStartDate..proposedEndDate + freeFrom date)
  const lineSummaryMap = useMemo(() => {
    const map = new Map<
      string,
      {
        conflictDays: number;
        avgWindowLoadPct: number;
        freeFrom: string;
        estDayTarget: number | null;
        estDays: number | null;
      }
    >();

    activeLines.forEach(line => {
      const linePlans = otherPlans.filter(
        p => p.lineId === line.id && p.runStatus !== 'Finished' && p.startDate && p.endDate
      );
      const latestEnd = linePlans.reduce((max, p) => (p.endDate > max ? p.endDate : max), '');
      const freeFrom = latestEnd ? addRawCalendarDays(latestEnd, 1) : (proposedStartDate || windowStart);

      let conflictDays = 0;
      let loadSum = 0;
      let workingCount = 0;

      if (proposedStartDate && proposedEndDate && proposedStartDate <= proposedEndDate) {
        let cur = proposedStartDate;
        let guard = 0;
        while (cur <= proposedEndDate && guard < 120) {
          const cal = getCalendarDayInfo(cur, factoryCalendar, line.workingHours || 8, 5);
          if (cal.isWorkingDay) {
            workingCount++;
            const cell = loadingByLineDate.get(`${line.id}::${cur}`);
            const pct = cell?.loadingPercentage || 0;
            loadSum += pct;
            if (pct > 0 || (cell?.allocatedOrder.length || 0) > 0) {
              conflictDays++;
            }
          }
          cur = addRawCalendarDays(cur, 1);
          guard++;
        }
      } else {
        visibleDates.forEach(d => {
          const cal = getCalendarDayInfo(d, factoryCalendar, line.workingHours || 8, 5);
          if (cal.isWorkingDay) {
            workingCount++;
            const cell = loadingByLineDate.get(`${line.id}::${d}`);
            const pct = cell?.loadingPercentage || 0;
            loadSum += pct;
            if (pct > 0) conflictDays++;
          }
        });
      }

      const avgWindowLoadPct = workingCount > 0 ? Math.round(loadSum / workingCount) : 0;

      let estDayTarget: number | null = null;
      let estDays: number | null = null;
      if (orderSmv && orderSmv > 0) {
        const ops = line.operators ?? Math.max(1, Math.round(line.manpower * 0.8));
        const hlp = line.helpers ?? Math.max(0, line.manpower - ops);
        const dt = calcDayTarget(ops, hlp, line.workingHours || 8, line.targetEfficiency || 60, orderSmv);
        estDayTarget = dt > 0 ? dt : null;
        if (estDayTarget && orderQty && orderQty > 0) {
          estDays = Math.ceil(orderQty / estDayTarget);
        }
      }

      map.set(line.id, {
        conflictDays,
        avgWindowLoadPct,
        freeFrom,
        estDayTarget,
        estDays
      });
    });

    return map;
  }, [
    activeLines,
    otherPlans,
    proposedStartDate,
    proposedEndDate,
    windowStart,
    visibleDates,
    factoryCalendar,
    loadingByLineDate,
    orderSmv,
    orderQty
  ]);

  // Filter & sort lines: free lines first (lowest conflictDays, then lowest avg load)
  const filteredLines = useMemo(() => {
    const q = searchLine.trim().toLowerCase();
    return activeLines
      .filter(line => {
        if (factoryFilter !== 'ALL' && (line.factoryId || line.plantId) !== factoryFilter) {
          return false;
        }
        if (unitFilter !== 'ALL' && (line.unitId || line.floorId) !== unitFilter) {
          return false;
        }
        if (q) {
          const fac = factoryMap.get(line.factoryId || line.plantId)?.name || '';
          const unit = unitMap.get(line.unitId || line.floorId)?.name || '';
          const hay = `line ${line.lineNo} ${line.supervisor || ''} ${fac} ${unit}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (onlyFreeInWindow) {
          const sum = lineSummaryMap.get(line.id);
          if (sum && sum.conflictDays > 0) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Keep currently selected line visible near top or sort by availability
        const sa = lineSummaryMap.get(a.id);
        const sb = lineSummaryMap.get(b.id);
        const confDiff = (sa?.conflictDays ?? 0) - (sb?.conflictDays ?? 0);
        if (confDiff !== 0) return confDiff;
        const loadDiff = (sa?.avgWindowLoadPct ?? 0) - (sb?.avgWindowLoadPct ?? 0);
        if (loadDiff !== 0) return loadDiff;
        return a.lineNo.localeCompare(b.lineNo, undefined, { numeric: true });
      });
  }, [activeLines, factoryFilter, unitFilter, searchLine, onlyFreeInWindow, factoryMap, unitMap, lineSummaryMap]);

  const freeCount = useMemo(
    () => activeLines.filter(l => (lineSummaryMap.get(l.id)?.conflictDays ?? 0) === 0).length,
    [activeLines, lineSummaryMap]
  );

  const nonBulkFactories = useMemo(
    () => factories.filter(f => !f.isBulkCapacityOnly),
    [factories]
  );

  return (
    <div className="rounded-xl border border-sky-500/40 bg-[var(--color-surface)] overflow-hidden shadow-xs">
      {/* Panel Header */}
      <div className="px-3.5 py-2.5 bg-[var(--color-surface-2)] border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Flame className="w-4 h-4 text-sky-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold flex items-center gap-2 flex-wrap">
              <span>{title}</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-mono font-bold">
                {freeCount}/{activeLines.length} Free in Window
              </span>
            </div>
            <p className="text-[10px] text-[var(--color-text-muted)]">
              Click any line row to set it immediately, or click a <strong className="text-emerald-600 dark:text-emerald-400">Free</strong> date cell to set both the exact line and start date.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {/* Factory Filter */}
          <select
            value={factoryFilter}
            onChange={e => {
              setFactoryFilter(e.target.value);
              setUnitFilter('ALL');
            }}
            className="px-2 py-1 rounded-md bg-[var(--color-bg)] border border-[var(--color-border)] text-[11px] font-medium"
          >
            <option value="ALL">All Factories</option>
            {nonBulkFactories.map(f => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>

          {/* Dependent Unit Filter */}
          <select
            value={unitFilter}
            onChange={e => setUnitFilter(e.target.value)}
            className="px-2 py-1 rounded-md bg-[var(--color-bg)] border border-[var(--color-border)] text-[11px] font-medium"
          >
            <option value="ALL">All Units</option>
            {units
              .filter(u => factoryFilter === 'ALL' || u.factoryId === factoryFilter)
              .map(u => (
                <option key={u.id} value={u.id}>
                  {factoryFilter === 'ALL' ? `${factoryMap.get(u.factoryId)?.name || ''} · ${u.name}` : u.name}
                </option>
              ))}
          </select>

          {/* Line Search */}
          <div className="relative">
            <Search className="w-3 h-3 text-[var(--color-text-muted)] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchLine}
              onChange={e => setSearchLine(e.target.value)}
              placeholder="Find line..."
              className="w-24 sm:w-28 pl-6 pr-2 py-1 rounded-md bg-[var(--color-bg)] border border-[var(--color-border)] text-[11px]"
            />
          </div>

          {/* Only Free Toggle */}
          <button
            type="button"
            onClick={() => setOnlyFreeInWindow(prev => !prev)}
            className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
              onlyFreeInWindow
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                : 'bg-[var(--color-bg)] border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            Free Only
          </button>

          {/* Date Window Navigation */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setWindowStart(prev => addRawCalendarDays(prev, -7))}
              title="Previous 7 days"
              className="p-1 rounded-md bg-[var(--color-bg)] border border-[var(--color-border)] hover:bg-[var(--color-surface-3)] cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <input
              type="date"
              value={windowStart}
              onChange={e => e.target.value && setWindowStart(e.target.value)}
              className="px-1.5 py-0.5 rounded-md bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={() => setWindowStart(prev => addRawCalendarDays(prev, 7))}
              title="Next 7 days"
              className="p-1 rounded-md bg-[var(--color-bg)] border border-[var(--color-border)] hover:bg-[var(--color-surface-3)] cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {proposedStartDate && (
            <button
              type="button"
              onClick={() => setWindowStart(addRawCalendarDays(proposedStartDate, -1))}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500/15 border border-sky-500/35 text-sky-600 dark:text-sky-300 text-[10px] font-bold cursor-pointer hover:bg-sky-500/25"
              title={`Jump to target order window (${proposedStartDate})`}
            >
              <CalendarRange className="w-3 h-3" />
              <span>Order Window</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md hover:bg-[var(--color-surface-3)] text-[var(--color-text-muted)] cursor-pointer"
              title="Hide Day-Wise Load"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Day-Wise Line Load Matrix */}
      <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
        <table className="w-full border-collapse text-[11px]">
          <thead className="sticky top-0 z-20 bg-[var(--color-surface-2)]">
            <tr className="border-b border-[var(--color-border)]">
              <th className="py-1.5 px-2.5 text-left sticky left-0 z-30 bg-[var(--color-surface-2)] border-r border-[var(--color-border)] min-w-[140px]">
                Line · Unit (MP)
              </th>
              <th className="py-1.5 px-2 text-left border-r border-[var(--color-border)] min-w-[110px]">
                Window Fit
              </th>
              {visibleDates.map(d => {
                const cal = getCalendarDayInfo(d, factoryCalendar, 8, 5);
                const inOrderWindow = Boolean(
                  proposedStartDate &&
                    proposedEndDate &&
                    d >= proposedStartDate &&
                    d <= proposedEndDate
                );
                return (
                  <th
                    key={d}
                    className={`py-1.5 px-1 text-center font-mono min-w-[46px] border-l border-[var(--color-border)]/40 ${
                      !cal.isWorkingDay
                        ? 'text-rose-500 bg-rose-500/[0.08]'
                        : inOrderWindow
                          ? 'text-sky-600 dark:text-sky-300 bg-sky-500/15 border-t-2 border-t-sky-500'
                          : 'text-[var(--color-text-muted)]'
                    }`}
                    title={
                      inOrderWindow
                        ? `${d} — Inside order target sewing window (${proposedStartDate} → ${proposedEndDate})`
                        : d
                    }
                  >
                    <div className="text-[10px] leading-tight">{formatDisplayShort(d)}</div>
                  </th>
                );
              })}
              <th className="py-1.5 px-2 text-center sticky right-0 z-30 bg-[var(--color-surface-2)] border-l border-[var(--color-border)] min-w-[74px]">
                Select
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--color-border)]">
            {filteredLines.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleDates.length + 3}
                  className="py-6 text-center text-xs text-[var(--color-text-muted)]"
                >
                  No sewing lines match the current filter. Try clearing &ldquo;Free Only&rdquo; or shifting the date window.
                </td>
              </tr>
            ) : (
              filteredLines.map(line => {
                const isSelected = line.id === selectedLineId;
                const summary = lineSummaryMap.get(line.id);
                const fac = factoryMap.get(line.factoryId || line.plantId);
                const unit = unitMap.get(line.unitId || line.floorId);
                const isFreeInWindow = (summary?.conflictDays ?? 0) === 0;

                return (
                  <tr
                    key={line.id}
                    onClick={() => onSelectLine(line.id)}
                    className={`transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-sky-500/[0.12]'
                        : 'hover:bg-[var(--color-surface-3)]/45'
                    }`}
                  >
                    {/* Sticky Line Identifier */}
                    <td
                      className={`py-1.5 px-2.5 sticky left-0 z-10 border-r border-[var(--color-border)] whitespace-nowrap ${
                        isSelected ? 'bg-sky-500/15' : 'bg-[var(--color-surface)]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-mono font-bold text-xs">
                        <span className={isSelected ? 'text-sky-600 dark:text-sky-300' : ''}>
                          Line {line.lineNo}
                        </span>
                        {line.isMerged && <GitMerge className="w-3 h-3 text-indigo-400" />}
                        <span className="text-[10px] font-normal text-[var(--color-text-muted)]">
                          ({line.manpower} MP)
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--color-text-muted)] truncate max-w-[140px]">
                        {fac?.name || 'Turag'} · {unit?.name || 'Unit'}
                      </div>
                    </td>

                    {/* Window Availability Summary */}
                    <td className="py-1.5 px-2 border-r border-[var(--color-border)] whitespace-nowrap">
                      {isFreeInWindow ? (
                        <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Free</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                          <span>Busy ({summary?.conflictDays}d)</span>
                        </div>
                      )}
                      <div className="text-[9px] text-[var(--color-text-muted)] font-mono mt-0.5">
                        {summary?.estDayTarget
                          ? `${summary.estDayTarget.toLocaleString()}/d${summary.estDays ? ` · ~${summary.estDays}d` : ''}`
                          : `Free: ${formatDisplayShort(summary?.freeFrom || windowStart)}`}
                      </div>
                    </td>

                    {/* Day-Wise Load Cells */}
                    {visibleDates.map(d => {
                      const cal = getCalendarDayInfo(d, factoryCalendar, line.workingHours || 8, 5);
                      const cell = loadingByLineDate.get(`${line.id}::${d}`);
                      const inOrderWindow = Boolean(
                        proposedStartDate &&
                          proposedEndDate &&
                          d >= proposedStartDate &&
                          d <= proposedEndDate
                      );

                      if (!cal.isWorkingDay) {
                        return (
                          <td
                            key={d}
                            className="py-1 px-1 text-center bg-rose-500/[0.08] text-rose-500/70 font-mono text-[9px] border-l border-[var(--color-border)]/40"
                            title={`${d}: ${cal.holidayName || 'Weekly Off'}`}
                          >
                            OFF
                          </td>
                        );
                      }

                      const pct = cell?.loadingPercentage || 0;
                      const isOver = Boolean(cell?.isOverloaded || cell?.hasOverlap);
                      const isFreeDay = pct === 0 && (cell?.allocatedOrder.length || 0) === 0;

                      const cellBg = isOver
                        ? 'bg-rose-500/25 text-rose-700 dark:text-rose-200 font-extrabold'
                        : pct >= 85
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold'
                          : pct > 0
                            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                            : inOrderWindow
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-500/30'
                              : 'text-[var(--color-text-muted)] hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-300';

                      return (
                        <td
                          key={d}
                          onClick={e => {
                            e.stopPropagation();
                            onSelectLine(line.id, isFreeDay ? d : undefined);
                          }}
                          className={`py-1 px-1 text-center font-mono text-[10px] border-l border-[var(--color-border)]/40 transition-colors ${cellBg} ${
                            inOrderWindow ? 'ring-1 ring-inset ring-sky-500/35' : ''
                          }`}
                          title={
                            isFreeDay
                              ? `Line ${line.lineNo} on ${d}: FREE (0% load) — Click to select Line ${line.lineNo} starting ${d}`
                              : `Line ${line.lineNo} on ${d}\nLoad: ${pct}%\nOrders: ${cell?.allocatedOrder.join(', ') || '—'}\nPlanned: ${cell?.plannedOutput.toLocaleString() || 0} / Cap: ${cell?.plannedCapacity.toLocaleString() || 0} pcs`
                          }
                        >
                          {pct > 0 ? `${pct}%` : inOrderWindow ? 'Free' : '·'}
                        </td>
                      );
                    })}

                    {/* Sticky Action Button */}
                    <td
                      className={`py-1.5 px-2 text-center sticky right-0 z-10 border-l border-[var(--color-border)] ${
                        isSelected ? 'bg-sky-500/15' : 'bg-[var(--color-surface)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onSelectLine(line.id);
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-[var(--color-surface-2)] hover:bg-sky-500 hover:text-slate-950 border border-[var(--color-border)]'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Set Line'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Compact Legend Footer */}
      <div className="px-3.5 py-1.5 bg-[var(--color-surface-2)] border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-text-muted)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/25 border border-emerald-500/50" /> Free Slot
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-500/20 border border-sky-500/50" /> 1–84% Loaded
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/25 border border-amber-500/50" /> 85–100% Full
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/25 border border-rose-500/50" /> &gt;100% / Overlap
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/10 border border-rose-500/30" /> OFF Holiday
          </span>
        </div>
        {proposedStartDate && proposedEndDate && (
          <span className="font-mono text-sky-600 dark:text-sky-400 font-semibold">
            Target Window: {formatDisplayShort(proposedStartDate)} → {formatDisplayShort(proposedEndDate)}
          </span>
        )}
      </div>
    </div>
  );
};
