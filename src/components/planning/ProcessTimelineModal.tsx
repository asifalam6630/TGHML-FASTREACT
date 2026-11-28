import React, { useState, useMemo } from 'react';
import {
  DownstreamImpactWarning,
  PlanCard,
  ProcessKey,
  ProcessRoute
} from '../../types';
import { useApp } from '../../context/AppContext';
import {
  OVERRIDE_REASONS,
  PROCESS_LABELS,
  PROCESS_ORDER,
  addCalendarDays,
  applicableProcessesForRoute,
  checkDownstreamImpact,
  formatDisplayShort,
  getDayOfWeekUtc,
  isWorkingDay
} from '../../utils/planningEngine';
import { exportFrpTimelineToExcel } from '../../utils/exportHelper';
import {
  AlertTriangle,
  Calendar,
  Check,
  FileSpreadsheet,
  Lock,
  RotateCcw,
  Scissors,
  Unlock,
  X
} from 'lucide-react';

interface ProcessTimelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  card: PlanCard | null;
  onOpenSplit?: (card: PlanCard) => void;
}

export const ProcessTimelineModal: React.FC<ProcessTimelineModalProps> = ({
  isOpen,
  onClose,
  card: propCard,
  onOpenSplit
}) => {
  const {
    plans,
    lines,
    dailyPlansByCard,
    calendarContext,
    processOffsets,
    prtEmbMode,
    accessRole,
    setManualDayOverride,
    toggleCellLock,
    resetCellToAuto,
    setProcessStartOverride,
    resetAllocationToAuto,
    recordProcessActual
  } = useApp();

  // Always resolve the latest live card from AppContext so overrides immediately refresh the grid
  const card = useMemo(() => {
    if (!propCard) return null;
    return plans.find(p => p.id === propCard.id) || propCard;
  }, [propCard, plans]);

  // Inline cell edit popover state
  const [editingCell, setEditingCell] = useState<{
    process: ProcessKey;
    date: string;
    currentQty: number;
    currentActual?: number;
  } | null>(null);
  const [editMode, setEditMode] = useState<'plan' | 'actual'>('plan');
  const [editQty, setEditQty] = useState<number>(0);
  const [editReason, setEditReason] = useState<string>(OVERRIDE_REASONS[0]);
  const [editNote, setEditNote] = useState<string>('');

  // Context menu (right-click) state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    process: ProcessKey;
    date: string;
    locked: boolean;
  } | null>(null);

  // Process start date override modal/bar state
  const [startOverrideProc, setStartOverrideProc] = useState<ProcessKey | null>(null);
  const [startOverrideDate, setStartOverrideDate] = useState<string>('');
  const [startOverrideReason, setStartOverrideReason] = useState<string>(OVERRIDE_REASONS[0]);
  const [downstreamWarning, setDownstreamWarning] = useState<DownstreamImpactWarning | null>(null);

  // Inline reset confirmation (never window.confirm)
  const [confirmResetAll, setConfirmResetAll] = useState<boolean>(false);

  const line = useMemo(
    () => (card ? lines.find(l => l.id === card.lineId) : undefined),
    [card, lines]
  );

  const processPlans = useMemo(() => {
    if (!card) return null;
    return dailyPlansByCard[card.id] || null;
  }, [card, dailyPlansByCard]);

  // Build continuous calendar date window covering earliest upstream process - 2 days to latest finishing + 2 days
  const allDates = useMemo(() => {
    if (!processPlans) return [];
    let minDate = '';
    let maxDate = '';

    PROCESS_ORDER.forEach(proc => {
      (processPlans[proc] || []).forEach(d => {
        if (!minDate || d.date < minDate) minDate = d.date;
        if (!maxDate || d.date > maxDate) maxDate = d.date;
      });
    });

    if (!minDate || !maxDate) return [];
    const start = addCalendarDays(minDate, -2);
    const end = addCalendarDays(maxDate, 2);
    const dates: string[] = [];
    let cur = start;
    let guard = 0;
    while (cur <= end && guard < 120) {
      dates.push(cur);
      cur = addCalendarDays(cur, 1);
      guard++;
    }
    return dates;
  }, [processPlans]);

  if (!isOpen || !card || !processPlans) return null;

  const canEditPlan = accessRole === 'Admin';
  const canEditActual = accessRole === 'Admin' || accessRole === 'Data Recorder';
  const route: ProcessRoute = card.route || 'Solid';
  const applicableSet = new Set(applicableProcessesForRoute(route));
  const overrideCount =
    Object.keys(card.overrides || {}).length +
    Object.keys(card.processStartOverrides || {}).length;
  const erpDisplay = card.erpNos?.length ? card.erpNos.join('/') : card.poNumber;

  const openCellEditor = (proc: ProcessKey, date: string, currentQty: number, currentActual?: number) => {
    setContextMenu(null);
    if (!canEditPlan && !canEditActual) return;
    setEditingCell({ process: proc, date, currentQty, currentActual });
    if (canEditPlan) {
      setEditMode('plan');
      setEditQty(currentQty);
    } else {
      setEditMode('actual');
      setEditQty(currentActual ?? currentQty);
    }
    setEditReason(OVERRIDE_REASONS[0]);
    setEditNote('');
  };

  const handleSaveCellEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    if (editMode === 'actual') {
      recordProcessActual(card.id, editingCell.process, editingCell.date, editQty);
    } else {
      setManualDayOverride(
        card.id,
        editingCell.process,
        editingCell.date,
        editQty,
        editReason,
        editNote.trim() || undefined
      );
    }
    setEditingCell(null);
  };

  const openStartOverride = (proc: ProcessKey) => {
    if (!canEditPlan) return;
    const first = processPlans[proc]?.[0]?.date || card.startDate;
    setStartOverrideProc(proc);
    setStartOverrideDate(first);
    setStartOverrideReason(OVERRIDE_REASONS[0]);
    setDownstreamWarning(null);
  };

  const handleCheckStartOverride = () => {
    if (!startOverrideProc || !startOverrideDate) return;
    const currentSewStart = processPlans.SEW?.[0]?.date || card.startDate;
    const impact = checkDownstreamImpact({
      allocationId: card.id,
      erpLabel: erpDisplay,
      route,
      triggerProcess: startOverrideProc,
      newUpstreamStart: startOverrideDate,
      currentSewingStart: currentSewStart,
      calendar: calendarContext,
      offsets: processOffsets,
      prtEmbMode
    });
    if (impact) {
      setDownstreamWarning(impact);
    } else {
      setProcessStartOverride(card.id, startOverrideProc, startOverrideDate, startOverrideReason, false);
      setStartOverrideProc(null);
    }
  };

  const handleExportFrp = () => {
    exportFrpTimelineToExcel({
      card,
      lineNo: line?.lineNo || 'Unassigned',
      processPlans,
      dates: allDates
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-5"
      onClick={() => setContextMenu(null)}
    >
      <div
        className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl w-full max-w-[96vw] xl:max-w-7xl max-h-[92vh] flex flex-col overflow-hidden text-[var(--color-text)]"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-5 py-3.5 bg-[var(--color-surface-2)] border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold tracking-tight">
                FRP Process Timeline — ERP/PO {erpDisplay}
              </h3>
              <span
                className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                  route === 'Solid'
                    ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                }`}
              >
                {route}
              </span>
              <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--color-surface-3)] border border-[var(--color-border)]">
                Line {line?.lineNo || 'Unassigned'} · P{card.priority ?? 1}
              </span>
              {overrideCount > 0 ? (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Manual ({overrideCount} override{overrideCount > 1 ? 's' : ''})
                </span>
              ) : (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  Auto Plan
                </span>
              )}
              {card.atRisk && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  At Risk
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--color-text-muted)] mt-1">
              {card.buyer} · {card.item || card.category} · Qty{' '}
              <strong className="text-[var(--color-text)]">{card.orderQty.toLocaleString()} pcs</strong> · SMV{' '}
              <strong className="text-[var(--color-text)]">{card.smv}</strong> · Day Target{' '}
              <strong className="text-[var(--color-text)]">
                {(card.dayTarget || card.plannedPcsPerDay || 0).toLocaleString()} pcs/d
              </strong>{' '}
              · Sewing <strong className="text-[var(--color-text)]">{card.startDate} → {card.endDate}</strong> · Ship{' '}
              <strong className="text-[var(--color-text)]">{card.shipDate || card.updatedEtd || card.etd}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEditPlan && onOpenSplit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSplit(card);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--color-surface-3)] hover:brightness-110 border border-[var(--color-border)] cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Split</span>
              </button>
            )}
            {canEditPlan && overrideCount > 0 && !confirmResetAll && (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Auto</span>
              </button>
            )}
            {confirmResetAll && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs">
                <span className="font-semibold text-rose-600 dark:text-rose-300">Clear all locks?</span>
                <button
                  type="button"
                  onClick={() => {
                    resetAllocationToAuto(card.id);
                    setConfirmResetAll(false);
                  }}
                  className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="px-2 py-0.5 rounded bg-[var(--color-surface-3)] font-medium cursor-pointer"
                >
                  No
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleExportFrp}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export FRP (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-3)] cursor-pointer"
              aria-label="Close FRP modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Legend & Instructions Strip */}
        <div className="px-5 py-2 bg-[var(--color-bg)] border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-text-muted)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-yellow-300 border border-yellow-500 inline-block" />
              Solid 1st day
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-lime-500 border border-lime-700 inline-block" />
              Prt/Emb 1st day
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="font-bold text-rose-600 dark:text-rose-400">Red Bold</span> = Sewing Anchor
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="font-bold text-sky-600 dark:text-sky-400">Blue Header</span> = Saturday
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1 rounded bg-rose-600 text-white font-bold text-[9px]">Red</span> = Friday / Holiday
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs border border-dashed border-amber-500 inline-block" />
              Locked Override
            </span>
          </div>
          <div>
            {canEditPlan
              ? 'Click any cell to override qty or record actuals · Right-click to Lock/Unlock/Reset · Click Start Date button to shift a process'
              : canEditActual
              ? 'Data Recorder Mode: Click any active cell to enter daily actual output'
              : 'Management View-Only Mode'}
          </div>
        </div>

        {/* Upstream Process Start Override Bar (when active) */}
        {startOverrideProc && (
          <div className="px-5 py-3 bg-amber-500/10 border-b border-amber-500/30 flex flex-wrap items-center gap-3 text-xs">
            <div className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              <span>Override Start Date: {PROCESS_LABELS[startOverrideProc]}</span>
            </div>
            <input
              type="date"
              value={startOverrideDate}
              onChange={e => setStartOverrideDate(e.target.value)}
              className="px-2.5 py-1 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-text)]"
            />
            <select
              value={startOverrideReason}
              onChange={e => setStartOverrideReason(e.target.value)}
              className="px-2.5 py-1 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-text)]"
            >
              {OVERRIDE_REASONS.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCheckStartOverride}
              className="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer"
            >
              Check & Apply
            </button>
            <button
              type="button"
              onClick={() => {
                setStartOverrideProc(null);
                setDownstreamWarning(null);
              }}
              className="px-2.5 py-1 rounded bg-[var(--color-surface-3)] text-[var(--color-text)] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Downstream Impact Dialog Banner */}
        {downstreamWarning && (
          <div className="px-5 py-3.5 bg-rose-500/15 border-b border-rose-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-rose-700 dark:text-rose-300">
                  Downstream Impact Check (+{downstreamWarning.delayWorkingDays} working day{downstreamWarning.delayWorkingDays > 1 ? 's' : ''})
                </div>
                <p className="text-[var(--color-text)] mt-0.5">{downstreamWarning.message}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!startOverrideProc) return;
                  setProcessStartOverride(
                    card.id,
                    startOverrideProc,
                    downstreamWarning.newUpstreamStart,
                    startOverrideReason,
                    true,
                    downstreamWarning.requiredSewingStart
                  );
                  setDownstreamWarning(null);
                  setStartOverrideProc(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
              >
                Apply (Shift Sewing to {formatDisplayShort(downstreamWarning.requiredSewingStart)})
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!startOverrideProc) return;
                  setProcessStartOverride(
                    card.id,
                    startOverrideProc,
                    downstreamWarning.newUpstreamStart,
                    startOverrideReason,
                    false,
                    downstreamWarning.requiredSewingStart
                  );
                  setDownstreamWarning(null);
                  setStartOverrideProc(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-bold cursor-pointer"
              >
                Keep Manual (Flag At Risk)
              </button>
            </div>
          </div>
        )}

        {/* 8-Row FRP Matrix Table */}
        <div className="flex-1 overflow-auto p-4">
          <div className="border border-[var(--color-border)] rounded-lg overflow-x-auto bg-[var(--color-surface)]">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)]">
                  <th className="sticky left-0 z-20 bg-amber-400 text-slate-950 font-extrabold px-3 py-2.5 text-left min-w-[225px] border-r border-[var(--color-border)]">
                    Particular
                  </th>
                  <th className="bg-[var(--color-surface-3)] px-2 py-2 text-center font-semibold text-[10px] border-r border-[var(--color-border)] whitespace-nowrap">
                    Start
                  </th>
                  {allDates.map(dateStr => {
                    const dow = getDayOfWeekUtc(dateStr);
                    const isSat = dow === 6;
                    const working = isWorkingDay(dateStr, calendarContext);
                    const isFriOrHol = !working;
                    return (
                      <th
                        key={dateStr}
                        className={`px-1.5 py-2 text-center font-bold text-[10px] border-r border-[var(--color-border)] whitespace-nowrap min-w-[56px] ${
                          isFriOrHol
                            ? 'bg-rose-600 text-white'
                            : isSat
                            ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                            : 'bg-[var(--color-surface-2)] text-[var(--color-text)]'
                        }`}
                      >
                        <div>{formatDisplayShort(dateStr)}</div>
                        <div className="text-[9px] font-normal opacity-80">
                          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow]}
                        </div>
                      </th>
                    );
                  })}
                  <th className="bg-[var(--color-surface-3)] px-3 py-2 text-right font-bold text-[11px] whitespace-nowrap">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {PROCESS_ORDER.map(proc => {
                  const isApplicable = applicableSet.has(proc);
                  const entries = processPlans[proc] || [];
                  const dayMap = new Map(entries.map(e => [e.date, e]));
                  const firstDate = entries[0]?.date;
                  const rowTotal = entries.reduce((s, e) => s + e.planQty, 0);
                  const isSew = proc === 'SEW';
                  const isSolidRow = proc === 'FAB_SOLID' || proc === 'CUT_SOLID';
                  const isPeRow = proc === 'FAB_PE' || proc === 'CUT_PE';

                  return (
                    <tr
                      key={proc}
                      className={`${
                        !isApplicable
                          ? 'opacity-40 bg-[var(--color-bg)]'
                          : isSew
                          ? 'bg-rose-500/5'
                          : 'hover:bg-[var(--color-surface-2)]/60'
                      }`}
                    >
                      {/* Process Label Sticky Column */}
                      <td
                        className={`sticky left-0 z-10 px-3 py-2 border-r border-[var(--color-border)] whitespace-nowrap bg-[var(--color-surface)] ${
                          isSew
                            ? 'font-extrabold text-rose-600 dark:text-rose-400'
                            : isSolidRow
                            ? 'font-bold text-sky-600 dark:text-sky-400'
                            : 'font-semibold text-[var(--color-text)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{PROCESS_LABELS[proc]}</span>
                          {!isApplicable && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--color-surface-3)] text-[var(--color-text-muted)]">
                              N/A
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Process Start Date / Override Trigger */}
                      <td className="px-2 py-1.5 text-center border-r border-[var(--color-border)] whitespace-nowrap">
                        {isApplicable && firstDate ? (
                          <button
                            type="button"
                            disabled={!canEditPlan || isSew}
                            onClick={() => openStartOverride(proc)}
                            title={
                              canEditPlan && !isSew
                                ? 'Click to override process start date'
                                : 'Start date'
                            }
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                              card.processStartOverrides?.[proc]
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-dashed border-amber-500 font-bold'
                                : 'text-[var(--color-text-muted)]'
                            } ${canEditPlan && !isSew ? 'hover:bg-[var(--color-surface-3)] cursor-pointer' : ''}`}
                          >
                            {formatDisplayShort(firstDate)}
                          </button>
                        ) : (
                          <span className="text-[10px] text-[var(--color-text-muted)]">—</span>
                        )}
                      </td>

                      {/* Day Cells */}
                      {allDates.map(dateStr => {
                        const working = isWorkingDay(dateStr, calendarContext);
                        const entry = dayMap.get(dateStr);
                        const qty = entry?.planQty ?? 0;
                        const actual = entry?.actualQty;
                        const isFirstCell = isApplicable && dateStr === firstDate && qty > 0;
                        const isLocked = Boolean(entry?.locked);

                        let cellBg = !working ? 'bg-rose-500/10' : '';
                        let textClass = isSew
                          ? 'font-extrabold text-rose-600 dark:text-rose-400'
                          : isSolidRow
                          ? 'font-bold text-sky-600 dark:text-sky-400'
                          : 'font-semibold text-[var(--color-text)]';

                        if (isFirstCell && isSolidRow) {
                          cellBg = 'bg-yellow-300 dark:bg-yellow-400';
                          textClass = 'font-extrabold text-slate-950';
                        } else if (isFirstCell && isPeRow) {
                          cellBg = 'bg-lime-500 dark:bg-lime-500';
                          textClass = 'font-extrabold text-slate-950';
                        }

                        return (
                          <td
                            key={dateStr}
                            onClick={() => {
                              if (!isApplicable || !working) return;
                              openCellEditor(proc, dateStr, qty, actual);
                            }}
                            onContextMenu={e => {
                              if (!isApplicable || !working || !canEditPlan) return;
                              e.preventDefault();
                              setContextMenu({
                                x: e.clientX,
                                y: e.clientY,
                                process: proc,
                                date: dateStr,
                                locked: isLocked
                              });
                            }}
                            title={
                              entry?.overrideReason
                                ? `Manual Override: ${entry.overrideReason}`
                                : actual !== undefined
                                ? `Plan: ${qty} · Actual: ${actual}`
                                : undefined
                            }
                            className={`px-1.5 py-1.5 text-center border-r border-[var(--color-border)] tabular-nums relative select-none ${cellBg} ${
                              isLocked ? 'ring-1 ring-inset ring-amber-500 border-dashed' : ''
                            } ${
                              isApplicable && working && (canEditPlan || canEditActual)
                                ? 'cursor-pointer hover:ring-1 hover:ring-sky-500'
                                : ''
                            }`}
                          >
                            {qty > 0 ? (
                              <div className={`leading-tight ${textClass}`}>
                                <div className="flex items-center justify-center gap-0.5">
                                  <span>{qty.toLocaleString()}</span>
                                  {isLocked && <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />}
                                </div>
                                {actual !== undefined && (
                                  <div className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                                    Act: {actual.toLocaleString()}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[10px] opacity-25">·</span>
                            )}
                          </td>
                        );
                      })}

                      {/* Row Total */}
                      <td className="px-3 py-1.5 text-right font-bold tabular-nums bg-[var(--color-surface-2)]">
                        {isApplicable && rowTotal > 0 ? rowTotal.toLocaleString() : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Inline Cell Edit Popover */}
          {editingCell && (
            <form
              onSubmit={handleSaveCellEdit}
              className="mt-4 p-4 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)] flex flex-wrap items-end gap-3 text-xs shadow-lg"
            >
              <div>
                <div className="text-[10px] font-bold uppercase text-[var(--color-text-muted)]">
                  Editing Cell
                </div>
                <div className="font-bold text-[var(--color-text)] mt-0.5">
                  {PROCESS_LABELS[editingCell.process]} · {formatDisplayShort(editingCell.date)}
                </div>
              </div>

              {canEditPlan && canEditActual && (
                <div>
                  <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">
                    Entry Type
                  </label>
                  <div className="flex rounded-lg overflow-hidden border border-[var(--color-border)]">
                    <button
                      type="button"
                      onClick={() => {
                        setEditMode('plan');
                        setEditQty(editingCell.currentQty);
                      }}
                      className={`px-2.5 py-1.5 font-semibold cursor-pointer ${
                        editMode === 'plan'
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-[var(--color-surface)] text-[var(--color-text-muted)]'
                      }`}
                    >
                      Plan Override
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditMode('actual');
                        setEditQty(editingCell.currentActual ?? editingCell.currentQty);
                      }}
                      className={`px-2.5 py-1.5 font-semibold cursor-pointer ${
                        editMode === 'actual'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-[var(--color-surface)] text-[var(--color-text-muted)]'
                      }`}
                    >
                      Daily Actual
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">
                  {editMode === 'actual' ? 'Actual Output (pcs)' : 'Locked Plan Qty (pcs)'}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editQty}
                  onChange={e => setEditQty(Number(e.target.value))}
                  className="w-28 px-2.5 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold text-[var(--color-text)]"
                />
              </div>

              {editMode === 'plan' && (
                <>
                  <div>
                    <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Reason (Required)
                    </label>
                    <select
                      value={editReason}
                      onChange={e => setEditReason(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                    >
                      {OVERRIDE_REASONS.map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex-1 min-w-[160px]">
                    <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={editNote}
                      onChange={e => setEditNote(e.target.value)}
                      placeholder="Short context..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                    />
                  </div>
                </>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{editMode === 'actual' ? 'Save Actual' : 'Lock & Re-plan'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCell(null)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-3)] text-[var(--color-text)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Right-click context menu */}
        {contextMenu && (
          <div
            style={{ top: contextMenu.y, left: contextMenu.x }}
            className="fixed z-[60] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg shadow-xl py-1 w-44 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                toggleCellLock(card.id, contextMenu.process, contextMenu.date);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--color-surface-2)] flex items-center gap-2 cursor-pointer"
            >
              {contextMenu.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{contextMenu.locked ? 'Unlock cell' : 'Lock cell'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetCellToAuto(card.id, contextMenu.process, contextMenu.date);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--color-surface-2)] flex items-center gap-2 text-amber-600 dark:text-amber-400 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset cell to Auto</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
