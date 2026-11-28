import React from 'react';
import { AutoResolveProposal, LineSuggestion, PlanCard, ProductionLine } from '../../types';
import { X, Zap, ArrowRight, CheckCircle2, Sparkles, AlertTriangle } from 'lucide-react';

interface ProposalModalProps {
  isOpen: boolean;
  onClose: () => void;
  proposal?: AutoResolveProposal | null;
  lines: ProductionLine[];
  onApply?: () => void;
  // Phase 4B: Auto-suggest Top-3 lines across all factory units
  lineSuggestions?: LineSuggestion[];
  suggestionOrder?: PlanCard | null;
  onSelectSuggestion?: (suggestion: LineSuggestion) => void;
}

export const ProposalModal: React.FC<ProposalModalProps> = ({
  isOpen,
  onClose,
  proposal,
  lines,
  onApply,
  lineSuggestions,
  suggestionOrder,
  onSelectSuggestion
}) => {
  if (!isOpen) return null;

  // Mode B: Top-3 Auto-Suggest Line proposals
  if (lineSuggestions && suggestionOrder && onSelectSuggestion) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh] text-[var(--color-text)]">
          <div className="px-6 py-4 bg-gradient-to-r from-sky-500/15 via-sky-500/5 to-transparent border-b border-[var(--color-border)] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-sky-500 text-slate-950 font-bold rounded-lg shadow-sm">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold">
                  Auto-Suggest Best Sewing Lines (Top 3)
                </h3>
                <p className="text-xs text-[var(--color-text-muted)]">
                  PO/ERP {suggestionOrder.erpNos?.join('/') || suggestionOrder.poNumber} · {suggestionOrder.buyer} ·{' '}
                  {suggestionOrder.orderQty.toLocaleString()} pcs · SMV {suggestionOrder.smv} · Ship{' '}
                  {suggestionOrder.shipDate || suggestionOrder.updatedEtd || suggestionOrder.etd}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text)] rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-3">
            {lineSuggestions.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)] text-center py-6">
                No active sewing lines available for suggestion.
              </p>
            ) : (
              lineSuggestions.map((s, idx) => (
                <div
                  key={s.lineId}
                  className={`p-4 rounded-xl border transition-all flex flex-wrap items-center justify-between gap-3 ${
                    idx === 0
                      ? 'bg-emerald-500/10 border-emerald-500/40'
                      : 'bg-[var(--color-surface-2)] border-[var(--color-border)]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-600 dark:text-sky-300">
                        #{idx + 1} Recommended
                      </span>
                      <span className="text-sm font-bold">
                        {s.factoryName} · {s.unitName} · Line {s.lineNo}
                      </span>
                      {s.capabilityMatch && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                          Capability Match
                        </span>
                      )}
                      {s.etdAtRisk && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          ETD Risk
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--color-text-muted)] flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Schedule: <strong className="text-[var(--color-text)]">{s.proposedPsd} → {s.proposedPed}</strong>
                      </span>
                      <span>
                        Day Target: <strong className="text-[var(--color-text)] font-mono">{s.dayTarget.toLocaleString()} pcs/d</strong>
                      </span>
                      <span>
                        Current Load: <strong className="text-[var(--color-text)] font-mono">{s.currentLoadPct}%</strong>
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectSuggestion(s);
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer shrink-0"
                  >
                    Allocate to Line {s.lineNo}
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="px-6 py-3 bg-[var(--color-surface-2)] border-t border-[var(--color-border)] flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[var(--color-surface-3)] border border-[var(--color-border)] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Mode A: Existing Finite Capacity Auto-Resolve Proposal
  if (!proposal || !onApply) return null;

  const lineMap = new Map<string, string>();
  lines.forEach(l => lineMap.set(l.id, l.lineNo));

  const movedCards = proposal.newPlans.filter(np => {
    const orig = proposal.originalPlans.find(op => op.id === np.id);
    if (!orig) return false;
    return orig.lineId !== np.lineId || orig.startDate !== np.startDate;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[85vh] text-[var(--color-text)]">
        <div className="px-6 py-4 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border-b border-[var(--color-border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-500 text-slate-950 font-bold rounded-lg shadow-sm">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                <span>Finite Capacity Auto-Resolve Proposal</span>
              </h3>
              <p className="text-xs text-[var(--color-text-muted)]">
                Automated line reallocation algorithm proposal summary
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text)] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
                Optimization Result
              </h4>
              <p className="text-xs font-medium mt-1 leading-relaxed">{proposal.summary}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)]">
              <span className="text-[11px] text-[var(--color-text-muted)]">Conflicts Resolved</span>
              <div className="text-lg font-bold text-emerald-500 font-mono">
                {proposal.conflictsResolved}
              </div>
            </div>
            <div className="p-3 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)]">
              <span className="text-[11px] text-[var(--color-text-muted)]">Reallocated Cards</span>
              <div className="text-lg font-bold text-sky-500 font-mono">
                {proposal.reallocationsCount}
              </div>
            </div>
            <div className="p-3 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] col-span-2 sm:col-span-1">
              <span className="text-[11px] text-[var(--color-text-muted)]">Schedule Efficiency</span>
              <div className="text-lg font-bold text-amber-500 font-mono">100% Balanced</div>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider">
              Reallocation Schedule Changes ({movedCards.length})
            </h4>

            {movedCards.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)]">No card movements were necessary.</p>
            ) : (
              <div className="border border-[var(--color-border)] rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--color-surface-3)] text-[var(--color-text-muted)] font-semibold border-b border-[var(--color-border)]">
                    <tr>
                      <th className="p-2.5">PO # / Style</th>
                      <th className="p-2.5">Order Qty</th>
                      <th className="p-2.5">Original Line &amp; Dates</th>
                      <th className="p-2.5"></th>
                      <th className="p-2.5">New Resolved Line &amp; Dates</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)] font-medium">
                    {movedCards.map(newCard => {
                      const origCard = proposal.originalPlans.find(op => op.id === newCard.id)!;
                      const origLine = lineMap.get(origCard.lineId) || origCard.lineId;
                      const newLine = lineMap.get(newCard.lineId) || newCard.lineId;

                      return (
                        <tr key={newCard.id} className="hover:bg-[var(--color-surface-2)]">
                          <td className="p-2.5 font-bold font-mono">
                            <span className="text-sky-500">{newCard.poNumber}</span>
                            <div className="text-[10px] text-[var(--color-text-muted)] font-normal">
                              {newCard.buyer} - {newCard.style}
                            </div>
                          </td>
                          <td className="p-2.5 font-mono">{newCard.orderQty.toLocaleString()} pcs</td>
                          <td className="p-2.5 text-rose-500">
                            <span className="font-semibold">Line {origLine}</span>
                            <div className="text-[10px] opacity-80">
                              {origCard.startDate} → {origCard.endDate}
                            </div>
                          </td>
                          <td className="p-2.5 text-[var(--color-text-muted)]">
                            <ArrowRight className="w-4 h-4" />
                          </td>
                          <td className="p-2.5 text-emerald-500">
                            <span className="font-semibold">Line {newLine}</span>
                            <div className="text-[10px] opacity-80">
                              {newCard.startDate} → {newCard.endDate}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-3 bg-[var(--color-surface-2)] border-t border-[var(--color-border)] flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[var(--color-surface-3)] border border-[var(--color-border)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onApply();
              onClose();
            }}
            className="flex items-center gap-1.5 px-5 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <Zap className="w-4 h-4 fill-current" />
            <span>Apply Finite Capacity Reallocation</span>
          </button>
        </div>
      </div>
    </div>
  );
};
