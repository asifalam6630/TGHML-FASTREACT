import React, { useMemo, useState } from 'react';
import {
  PlanCard,
  ProductionCompletionCriteria,
  ProductionStageKey,
  StageProgressStatus,
  OverallProductionStatus
} from '../../types';
import { OrderProductionSnapshot } from '../../utils/productionTracking';
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileCheck2,
  FileWarning,
  History,
  Layers,
  Plus,
  Scissors,
  Settings2,
  X
} from 'lucide-react';

interface ProductionTrackingPanelProps {
  activeSnapshots: OrderProductionSnapshot[];
  completedSnapshots: OrderProductionSnapshot[];
  allScopeSnapshots: OrderProductionSnapshot[];
  boardViewMode: 'active' | 'completed' | 'all';
  onChangeBoardViewMode: (mode: 'active' | 'completed' | 'all') => void;
  completionCriteria: ProductionCompletionCriteria;
  onUpdateCompletionCriteria: (updates: Partial<ProductionCompletionCriteria>) => void;
  canRecordProduction: boolean;
  canConfigureCriteria: boolean;
  todayStr: string;
  onOpenBulletin: (snapshot: OrderProductionSnapshot) => void;
  onOpenFrpTimeline: (card: PlanCard) => void;
  onRecordStageProduction: (
    cardId: string,
    stage: ProductionStageKey,
    date: string,
    actualQty: number,
    note?: string
  ) => void;
}

function getStageStatusBadgeClasses(status: StageProgressStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35';
    case 'In Progress':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/35';
    case 'Partially Completed':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35';
    default:
      return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30';
  }
}

function getStageBarClasses(status: StageProgressStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-500';
    case 'In Progress':
      return 'bg-blue-500';
    case 'Partially Completed':
      return 'bg-amber-500';
    default:
      return 'bg-slate-400/50';
  }
}

function getOverallStatusBadgeClasses(status: OverallProductionStatus): string {
  switch (status) {
    case 'Production Completed':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40';
    case 'Finishing In Progress':
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40';
    case 'Sewing In Progress':
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40';
    case 'Cutting In Progress':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40';
    case 'Planning':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35';
    default:
      return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30';
  }
}

function formatDateBadge(dateStr: string | null): string {
  if (!dateStr) return '—';
  return dateStr;
}

export const ProductionTrackingPanel: React.FC<ProductionTrackingPanelProps> = ({
  activeSnapshots,
  completedSnapshots,
  allScopeSnapshots,
  boardViewMode,
  onChangeBoardViewMode,
  completionCriteria,
  onUpdateCompletionCriteria,
  canRecordProduction,
  canConfigureCriteria,
  todayStr,
  onOpenBulletin,
  onOpenFrpTimeline,
  onRecordStageProduction
}) => {
  const [showCriteriaPopover, setShowCriteriaPopover] = useState(false);

  // Quick Production Entry Modal state
  const [logTarget, setLogTarget] = useState<OrderProductionSnapshot | null>(null);
  const [logStage, setLogStage] = useState<ProductionStageKey>('CUT');
  const [logDate, setLogDate] = useState<string>(todayStr);
  const [logQty, setLogQty] = useState<number>(0);
  const [logNote, setLogNote] = useState<string>('');

  // History Modal state
  const [historyTarget, setHistoryTarget] = useState<OrderProductionSnapshot | null>(null);

  // Summary Metrics across the current filter scope (Requirement 6)
  const summary = useMemo(() => {
    const activeOnly = allScopeSnapshots.filter(s => !s.isProductionCompleted);
    const completedOnly = allScopeSnapshots.filter(s => s.isProductionCompleted);

    const withOb = activeOnly.filter(s => s.ob.available).length;
    const pendingOb = activeOnly.filter(s => !s.ob.available).length;
    const cuttingInProgress = activeOnly.filter(
      s => s.cutting.status === 'In Progress' || s.cutting.status === 'Partially Completed'
    ).length;
    const sewingInProgress = activeOnly.filter(
      s => s.sewing.status === 'In Progress' || s.sewing.status === 'Partially Completed'
    ).length;

    return {
      totalActive: activeOnly.length,
      withOb,
      pendingOb,
      cuttingInProgress,
      sewingInProgress,
      completedCount: completedOnly.length
    };
  }, [allScopeSnapshots]);

  const displayedSnapshots = useMemo(() => {
    if (boardViewMode === 'completed') return completedSnapshots;
    if (boardViewMode === 'all') return [...activeSnapshots, ...completedSnapshots];
    return activeSnapshots;
  }, [boardViewMode, activeSnapshots, completedSnapshots]);

  const openLogModal = (snap: OrderProductionSnapshot, defaultStage?: ProductionStageKey) => {
    const suggestedStage: ProductionStageKey =
      defaultStage ||
      (snap.cutting.status !== 'Completed'
        ? 'CUT'
        : snap.sewing.status !== 'Completed'
          ? 'SEW'
          : 'FIN');
    setLogTarget(snap);
    setLogStage(suggestedStage);
    setLogDate(todayStr);

    const remaining =
      suggestedStage === 'CUT'
        ? snap.cutting.balanceQty
        : suggestedStage === 'SEW'
          ? snap.sewing.balanceQty
          : snap.finishing.balanceQty;
    setLogQty(Math.min(remaining, snap.card.dayTarget || snap.card.plannedPcsPerDay || remaining || 500));
    setLogNote('');
  };

  const handleStageChangeInModal = (stage: ProductionStageKey) => {
    setLogStage(stage);
    if (!logTarget) return;
    const remaining =
      stage === 'CUT'
        ? logTarget.cutting.balanceQty
        : stage === 'SEW'
          ? logTarget.sewing.balanceQty
          : logTarget.finishing.balanceQty;
    setLogQty(Math.min(remaining, logTarget.card.dayTarget || logTarget.card.plannedPcsPerDay || remaining || 500));
  };

  const handleSubmitProductionLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logTarget || !logDate) return;
    onRecordStageProduction(logTarget.card.id, logStage, logDate, Math.max(0, Math.round(logQty)), logNote);
    setLogTarget(null);
  };

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden transition-colors">
      {/* Header + Active / Completed History Switch + Criteria Control */}
      <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3 bg-[var(--color-surface-2)]/60">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <ClipboardCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <h3 className="text-sm font-bold text-[var(--color-text)]">
              Operation Bulletin &amp; Real-Time Production Status Monitor
            </h3>
          </div>

          <div className="flex items-center bg-[var(--color-surface)] p-0.5 rounded-lg border border-[var(--color-border)] text-[11px]">
            <button
              type="button"
              onClick={() => onChangeBoardViewMode('active')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                boardViewMode === 'active'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              Active Orders ({activeSnapshots.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeBoardViewMode('completed')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                boardViewMode === 'completed'
                  ? 'bg-emerald-600 text-white'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              <Archive className="w-3 h-3" />
              <span>Completed History ({completedSnapshots.length})</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeBoardViewMode('all')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                boardViewMode === 'all'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              All ({activeSnapshots.length + completedSnapshots.length})
            </button>
          </div>
        </div>

        <div className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCriteriaPopover(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--color-surface)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[11px] font-medium text-[var(--color-text)] cursor-pointer whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5 text-sky-500" />
            <span>
              Completion Criteria:{' '}
              {[
                completionCriteria.requireCuttingComplete ? 'Cut' : null,
                completionCriteria.requireSewingComplete ? 'Sew' : null,
                completionCriteria.requireFinishingComplete ? 'Fin' : null
              ]
                .filter(Boolean)
                .join(' + ')}{' '}
              ≥ {completionCriteria.completionThresholdPct}%
            </span>
          </button>

          {showCriteriaPopover && (
            <div className="absolute right-0 top-full mt-1.5 z-40 w-80 rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-2xl p-3.5 text-xs space-y-2.5">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-2">
                <span className="font-bold text-[var(--color-text)]">
                  Production Completion Criteria
                </span>
                <button
                  type="button"
                  onClick={() => setShowCriteriaPopover(false)}
                  className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
                Orders automatically transition to <strong>Production Completed</strong> and move to
                Completed History only when all selected stages meet the target threshold.
              </p>
              <div className="space-y-1.5">
                <label className="flex items-center justify-between gap-2 text-[11px]">
                  <span>Require Cutting Complete</span>
                  <input
                    type="checkbox"
                    disabled={!canConfigureCriteria}
                    checked={completionCriteria.requireCuttingComplete}
                    onChange={e =>
                      onUpdateCompletionCriteria({ requireCuttingComplete: e.target.checked })
                    }
                    className="accent-emerald-600 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px]">
                  <span>Require Sewing Complete</span>
                  <input
                    type="checkbox"
                    disabled={!canConfigureCriteria}
                    checked={completionCriteria.requireSewingComplete}
                    onChange={e =>
                      onUpdateCompletionCriteria({ requireSewingComplete: e.target.checked })
                    }
                    className="accent-emerald-600 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px]">
                  <span>Require Finishing (Downstream) Complete</span>
                  <input
                    type="checkbox"
                    disabled={!canConfigureCriteria}
                    checked={completionCriteria.requireFinishingComplete}
                    onChange={e =>
                      onUpdateCompletionCriteria({ requireFinishingComplete: e.target.checked })
                    }
                    className="accent-emerald-600 cursor-pointer"
                  />
                </label>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--color-border)] text-[11px]">
                  <span>Completion Threshold (%)</span>
                  <input
                    type="number"
                    min={80}
                    max={100}
                    disabled={!canConfigureCriteria}
                    value={completionCriteria.completionThresholdPct}
                    onChange={e =>
                      onUpdateCompletionCriteria({
                        completionThresholdPct: Math.min(100, Math.max(80, Number(e.target.value) || 100))
                      })
                    }
                    className="w-16 px-2 py-0.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-right font-mono font-bold"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Summary Dashboard Strip (Requirement 6) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 p-3.5 border-b border-[var(--color-border)] bg-[var(--color-bg)]/40">
        <div className="px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
          <div className="text-[10px] font-medium text-[var(--color-text-muted)]">
            Total Active Orders
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {summary.totalActive}
          </div>
        </div>
        <div className="px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-emerald-500/30">
          <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
            Orders with OB
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {summary.withOb}
          </div>
        </div>
        <div className="px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-amber-500/30">
          <div className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
            Orders Pending OB
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
            {summary.pendingOb}
          </div>
        </div>
        <div className="px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-sky-500/30">
          <div className="text-[10px] font-medium text-sky-600 dark:text-sky-400">
            Cutting In Progress
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
            {summary.cuttingInProgress}
          </div>
        </div>
        <div className="px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-blue-500/30">
          <div className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
            Sewing In Progress
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
            {summary.sewingInProgress}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChangeBoardViewMode(boardViewMode === 'completed' ? 'active' : 'completed')}
          className="px-3 py-2 rounded-lg bg-[var(--color-surface-2)] hover:bg-emerald-500/10 border border-emerald-500/35 text-left transition-colors cursor-pointer"
        >
          <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center justify-between">
            <span>Production Completed</span>
            <Archive className="w-3 h-3" />
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {summary.completedCount}
          </div>
        </button>
      </div>

      {/* Production Status & Progress Table (Requirement 5) */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] text-[11px] font-semibold">
              <th className="py-2.5 px-3 min-w-[185px]">Order / Style / Line</th>
              <th className="py-2.5 px-2.5 min-w-[130px]">Operation Bulletin</th>
              <th className="py-2.5 px-2.5 min-w-[175px]">Cutting Progress</th>
              <th className="py-2.5 px-2 w-20 text-right">Cutting Achv.</th>
              <th className="py-2.5 px-2.5 min-w-[120px]">Cutting Status</th>
              <th className="py-2.5 px-2.5 min-w-[175px]">Sewing Progress</th>
              <th className="py-2.5 px-2 w-20 text-right">Sewing Achv.</th>
              <th className="py-2.5 px-2.5 min-w-[120px]">Sewing Status</th>
              <th className="py-2.5 px-2.5 min-w-[170px]">Overall Production Status</th>
              <th className="py-2.5 px-3 text-right min-w-[135px]">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {displayedSnapshots.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-[var(--color-text-muted)]">
                  {boardViewMode === 'completed'
                    ? 'No orders have met full Production Completed criteria yet.'
                    : 'No matching orders in this view. Adjust filters or switch to Completed History.'}
                </td>
              </tr>
            ) : (
              displayedSnapshots.map(snap => {
                const { card, ob, cutting, sewing, finishing, overallStatus, isProductionCompleted } = snap;
                const cutPctClamped = Math.min(100, Math.max(0, cutting.achievementPct));
                const sewPctClamped = Math.min(100, Math.max(0, sewing.achievementPct));
                const txCount = (card.productionHistory || []).length;

                return (
                  <tr
                    key={card.id}
                    className={`transition-colors hover:bg-[var(--color-surface-2)]/60 ${
                      isProductionCompleted ? 'bg-emerald-500/[0.04]' : ''
                    }`}
                  >
                    {/* Order / Style / Buyer / Line */}
                    <td className="py-2.5 px-3 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-[var(--color-text)]">
                          PO {card.poNumber}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono text-[10px] font-semibold text-[var(--color-text)]">
                          Line {sewing.lineNo}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--color-text)] font-medium mt-0.5 truncate max-w-[200px]">
                        Style <span className="font-mono font-bold">{card.style}</span> · {card.buyer}
                      </div>
                      <div className="text-[10px] text-[var(--color-text-muted)] truncate max-w-[200px]">
                        {card.item || card.category} · {card.color}
                      </div>
                    </td>

                    {/* Operation Bulletin Status (Clickable) */}
                    <td className="py-2.5 px-2.5 align-top">
                      <button
                        type="button"
                        onClick={() => onOpenBulletin(snap)}
                        title={
                          ob.available
                            ? `Open Operation Bulletin (${ob.bulletinId}, Rev ${ob.revision})`
                            : `No Operation Bulletin yet for Style ${card.style}. Click to create in IE & CAD.`
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          ob.available
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                            : 'bg-amber-500/10 border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                        }`}
                      >
                        {ob.available ? (
                          <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <FileWarning className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{ob.label}</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-75 shrink-0" />
                      </button>
                      <div className="text-[10px] text-[var(--color-text-muted)] font-mono mt-1">
                        {ob.available
                          ? `Rev ${ob.revision} · ${ob.status}`
                          : `SMV ${card.smv} (No OB)`}
                      </div>
                    </td>

                    {/* Cutting Progress */}
                    <td className="py-2.5 px-2.5 align-top">
                      <div className="flex items-center justify-between font-mono tabular-nums text-[11px]">
                        <span className="font-bold text-[var(--color-text)]">
                          {cutting.actualQty.toLocaleString()}
                        </span>
                        <span className="text-[var(--color-text-muted)]">
                          / {cutting.planQty.toLocaleString()}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--color-surface-3)] overflow-hidden mt-1">
                        <div
                          style={{ width: `${cutPctClamped}%` }}
                          className={`h-full transition-all ${getStageBarClasses(cutting.status)}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] font-mono mt-1">
                        <span>Bal: {cutting.balanceQty.toLocaleString()}</span>
                        <span>Start: {formatDateBadge(cutting.startDate)}</span>
                      </div>
                    </td>

                    {/* Cutting Achievement % */}
                    <td className="py-2.5 px-2 text-right align-top font-mono tabular-nums font-bold text-[var(--color-text)]">
                      {cutting.achievementPct.toFixed(1)}%
                    </td>

                    {/* Cutting Status */}
                    <td className="py-2.5 px-2.5 align-top">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${getStageStatusBadgeClasses(
                          cutting.status
                        )}`}
                      >
                        {cutting.status}
                      </span>
                    </td>

                    {/* Sewing Progress */}
                    <td className="py-2.5 px-2.5 align-top">
                      <div className="flex items-center justify-between font-mono tabular-nums text-[11px]">
                        <span className="font-bold text-[var(--color-text)]">
                          {sewing.actualQty.toLocaleString()}
                        </span>
                        <span className="text-[var(--color-text-muted)]">
                          / {sewing.planQty.toLocaleString()}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--color-surface-3)] overflow-hidden mt-1">
                        <div
                          style={{ width: `${sewPctClamped}%` }}
                          className={`h-full transition-all ${getStageBarClasses(sewing.status)}`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] font-mono mt-1">
                        <span>Bal: {sewing.balanceQty.toLocaleString()}</span>
                        <span>Start: {formatDateBadge(sewing.startDate)}</span>
                      </div>
                    </td>

                    {/* Sewing Achievement % */}
                    <td className="py-2.5 px-2 text-right align-top font-mono tabular-nums font-bold text-[var(--color-text)]">
                      {sewing.achievementPct.toFixed(1)}%
                    </td>

                    {/* Sewing Status */}
                    <td className="py-2.5 px-2.5 align-top">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${getStageStatusBadgeClasses(
                          sewing.status
                        )}`}
                      >
                        {sewing.status}
                      </span>
                    </td>

                    {/* Overall Production Status + Finishing */}
                    <td className="py-2.5 px-2.5 align-top">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${getOverallStatusBadgeClasses(
                          overallStatus
                        )}`}
                      >
                        {isProductionCompleted && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                        <span>{overallStatus}</span>
                      </span>
                      <div className="text-[10px] text-[var(--color-text-muted)] font-mono mt-1">
                        Fin: {finishing.actualQty.toLocaleString()}/{finishing.planQty.toLocaleString()} (
                        {finishing.achievementPct.toFixed(0)}%)
                      </div>
                      {isProductionCompleted && snap.completedAt && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                          Completed {snap.completedAt.slice(0, 10)}
                        </div>
                      )}
                      {!isProductionCompleted &&
                        (cutting.achievementPct >= 100 || sewing.achievementPct >= 100) &&
                        snap.completionBlockers.length > 0 && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                            Pending: {snap.completionBlockers.join(', ')}
                          </div>
                        )}
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-right align-top">
                      <div className="flex items-center justify-end gap-1">
                        {canRecordProduction && (
                          <button
                            type="button"
                            onClick={() => openLogModal(snap)}
                            title="Log daily Cutting, Sewing, or Finishing production"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Log Output</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setHistoryTarget(snap)}
                          title="View daily production history & timestamps"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[var(--color-text)] text-[10px] font-medium cursor-pointer whitespace-nowrap"
                        >
                          <History className="w-3 h-3" />
                          <span>{txCount > 0 ? txCount : 'Log'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenFrpTimeline(card)}
                          title="Open FRP Process Timeline"
                          className="px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] text-[10px] font-medium cursor-pointer"
                        >
                          FRP
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Quick Production Output Modal (Cutting / Sewing / Finishing) */}
      {logTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setLogTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-2xl overflow-hidden text-xs"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[var(--color-surface-2)] border-b border-[var(--color-border)] flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-[var(--color-text)]">
                  Record Daily Production Output
                </h4>
                <p className="text-[11px] text-[var(--color-text-muted)] font-mono">
                  PO {logTarget.card.poNumber} · Style {logTarget.card.style} · Line {logTarget.sewing.lineNo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogTarget(null)}
                className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitProductionLog} className="p-4 space-y-3">
              {/* Stage Selector */}
              <div>
                <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                  Production Stage
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { key: 'CUT', label: 'Cutting', icon: Scissors, bal: logTarget.cutting.balanceQty },
                      { key: 'SEW', label: 'Sewing', icon: Layers, bal: logTarget.sewing.balanceQty },
                      { key: 'FIN', label: 'Finishing', icon: CheckCircle2, bal: logTarget.finishing.balanceQty }
                    ] as const
                  ).map(item => {
                    const Icon = item.icon;
                    const active = logStage === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleStageChangeInModal(item.key)}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600/15 border-blue-500 text-blue-600 dark:text-blue-300'
                            : 'bg-[var(--color-surface-2)] border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                        }`}
                      >
                        <div className="flex items-center gap-1 font-bold text-[11px]">
                          <Icon className="w-3.5 h-3.5" />
                          <span>{item.label}</span>
                        </div>
                        <div className="text-[10px] font-mono mt-0.5">
                          Bal: {item.bal.toLocaleString()}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                    Production Date
                  </label>
                  <input
                    type="date"
                    required
                    value={logDate}
                    onChange={e => setLogDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                    Daily Actual Qty (pcs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={logQty}
                    onChange={e => setLogQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono font-bold text-right"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                  Remark / Shift Note (optional)
                </label>
                <input
                  type="text"
                  value={logNote}
                  onChange={e => setLogNote(e.target.value)}
                  placeholder="e.g. Shift A output verified by QC"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>

              <div className="p-2.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[11px] text-[var(--color-text-muted)]">
                Entries are keyed uniquely per <strong>Order + Stage + Date</strong> to prevent duplicate
                transactions. Lifecycle status &amp; audit logs update automatically.
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLogTarget(null)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  Save Production Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Daily Production History Modal */}
      {historyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setHistoryTarget(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] shadow-2xl overflow-hidden text-xs max-h-[85vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[var(--color-surface-2)] border-b border-[var(--color-border)] flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-[var(--color-text)] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-sky-500" />
                  <span>Production History — PO {historyTarget.card.poNumber}</span>
                </h4>
                <p className="text-[11px] text-[var(--color-text-muted)] font-mono">
                  Style {historyTarget.card.style} · {historyTarget.card.buyer} · Line {historyTarget.sewing.lineNo} · Stage: {historyTarget.overallStatus}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                  <div className="text-[10px] text-[var(--color-text-muted)]">Cutting Actual / Plan</div>
                  <div className="font-mono font-bold text-sm text-[var(--color-text)] mt-0.5">
                    {historyTarget.cutting.actualQty.toLocaleString()} / {historyTarget.cutting.planQty.toLocaleString()}
                  </div>
                  <div className="text-[10px] font-mono text-sky-600 dark:text-sky-400">
                    {historyTarget.cutting.achievementPct.toFixed(1)}% · {historyTarget.cutting.status}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                  <div className="text-[10px] text-[var(--color-text-muted)]">Sewing Actual / Plan</div>
                  <div className="font-mono font-bold text-sm text-[var(--color-text)] mt-0.5">
                    {historyTarget.sewing.actualQty.toLocaleString()} / {historyTarget.sewing.planQty.toLocaleString()}
                  </div>
                  <div className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                    {historyTarget.sewing.achievementPct.toFixed(1)}% · {historyTarget.sewing.status}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                  <div className="text-[10px] text-[var(--color-text-muted)]">Finishing Actual / Plan</div>
                  <div className="font-mono font-bold text-sm text-[var(--color-text)] mt-0.5">
                    {historyTarget.finishing.actualQty.toLocaleString()} / {historyTarget.finishing.planQty.toLocaleString()}
                  </div>
                  <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                    {historyTarget.finishing.achievementPct.toFixed(1)}% · {historyTarget.finishing.status}
                  </div>
                </div>
              </div>

              <div className="border border-[var(--color-border)] rounded-lg overflow-hidden">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)]">
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Stage</th>
                      <th className="py-2 px-3 text-right">Qty (pcs)</th>
                      <th className="py-2 px-3">Recorded By</th>
                      <th className="py-2 px-3">Timestamp</th>
                      <th className="py-2 px-3">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {(() => {
                      const txList = historyTarget.card.productionHistory || [];
                      if (txList.length > 0) {
                        return [...txList]
                          .sort((a, b) => b.date.localeCompare(a.date) || b.recordedAt.localeCompare(a.recordedAt))
                          .map(tx => (
                            <tr key={tx.id}>
                              <td className="py-1.5 px-3 font-mono font-semibold">{tx.date}</td>
                              <td className="py-1.5 px-3 font-semibold">
                                {tx.stage === 'CUT' ? 'Cutting' : tx.stage === 'SEW' ? 'Sewing' : 'Finishing'}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono font-bold">
                                {tx.qty.toLocaleString()}
                              </td>
                              <td className="py-1.5 px-3">{tx.recordedBy}</td>
                              <td className="py-1.5 px-3 font-mono text-[10px] text-[var(--color-text-muted)]">
                                {tx.recordedAt.replace('T', ' ').slice(0, 16)}
                              </td>
                              <td className="py-1.5 px-3 text-[var(--color-text-muted)]">
                                {tx.note || '—'}
                              </td>
                            </tr>
                          ));
                      }
                      const rawEntries = Object.entries(historyTarget.card.actuals || {}).filter(
                        ([, v]) => Number(v) > 0
                      );
                      if (rawEntries.length > 0) {
                        return rawEntries.map(([k, v]) => {
                          const [proc, dt] = k.split(':');
                          return (
                            <tr key={k}>
                              <td className="py-1.5 px-3 font-mono font-semibold">{dt || '—'}</td>
                              <td className="py-1.5 px-3 font-semibold">{proc}</td>
                              <td className="py-1.5 px-3 text-right font-mono font-bold">
                                {Number(v).toLocaleString()}
                              </td>
                              <td className="py-1.5 px-3 text-[var(--color-text-muted)]">FRP Sync</td>
                              <td className="py-1.5 px-3 font-mono text-[10px] text-[var(--color-text-muted)]">—</td>
                              <td className="py-1.5 px-3 text-[var(--color-text-muted)]">—</td>
                            </tr>
                          );
                        });
                      }
                      return (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-[var(--color-text-muted)]">
                            No daily production transactions recorded for this order yet.
                          </td>
                        </tr>
                      );
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
