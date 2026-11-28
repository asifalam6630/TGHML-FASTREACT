import React, { useState, useEffect } from 'react';
import { PlanCard, ProductionLine } from '../../types';
import { useApp } from '../../context/AppContext';
import { X, Scissors, RotateCcw } from 'lucide-react';

interface SplitModalProps {
  isOpen: boolean;
  onClose: () => void;
  card: PlanCard | null;
  lines: ProductionLine[];
}

export const SplitModal: React.FC<SplitModalProps> = ({ isOpen, onClose, card, lines }) => {
  const { splitPlan, revertSplitPlan } = useApp();

  // All hooks declared unconditionally before any early return (Rules of Hooks)
  const [splitRatio, setSplitRatio] = useState<number>(50);
  const [targetLine2Id, setTargetLine2Id] = useState<string>(lines[0]?.id || '');
  const [startDate2, setStartDate2] = useState<string>('');
  const [endDate2, setEndDate2] = useState<string>('');
  const [operators2, setOperators2] = useState<number>(30);
  const [planEff2, setPlanEff2] = useState<number>(60);

  useEffect(() => {
    if (!card) return;
    setSplitRatio(50);
    const altLine = lines.find(l => l.id !== card.lineId) || lines[0];
    setTargetLine2Id(altLine?.id || card.lineId);
    setStartDate2(card.startDate);
    setEndDate2(card.endDate);
    setOperators2(altLine?.operators ?? Math.max(10, Math.round((altLine?.manpower || 40) * 0.8)));
    setPlanEff2(altLine?.targetEfficiency || 60);
  }, [card, lines]);

  if (!isOpen || !card) return null;

  const isAlreadySplit = card.splitInfo?.isSplit;
  const qtyLine1 = Math.round((card.orderQty * splitRatio) / 100);
  const qtyLine2 = card.orderQty - qtyLine1;

  const handleConfirmSplit = () => {
    splitPlan(card.id, targetLine2Id, qtyLine1, qtyLine2, startDate2, endDate2, {
      operators: operators2,
      planEff: planEff2
    });
    onClose();
  };

  const handleRevertSplit = () => {
    revertSplitPlan(card.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl w-full max-w-xl overflow-hidden text-[var(--color-text)]">
        {/* Header */}
        <div className="px-6 py-4 bg-[var(--color-surface-2)] border-b border-[var(--color-border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-blue-500/15 text-blue-500">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--color-text)]">
                Split Order Quantity — {card.poNumber}
              </h3>
              <p className="text-xs text-[var(--color-text-muted)]">
                Divide total PO volume ({card.orderQty.toLocaleString()} pcs) across multiple lines or time slots
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text)] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-sm">
          <div className="p-3 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg flex flex-wrap justify-between gap-2 text-xs">
            <div>
              <span className="text-[var(--color-text-muted)]">Buyer:</span>{' '}
              <strong>{card.buyer}</strong>
            </div>
            <div>
              <span className="text-[var(--color-text-muted)]">Style:</span>{' '}
              <strong>{card.style}</strong>
            </div>
            <div>
              <span className="text-[var(--color-text-muted)]">ERP:</span>{' '}
              <strong className="font-mono">{card.erpNos?.join('/') || card.poNumber}</strong>
            </div>
            <div>
              <span className="text-[var(--color-text-muted)]">Total Qty:</span>{' '}
              <strong className="text-sky-500 font-mono font-bold">
                {card.orderQty.toLocaleString()} pcs
              </strong>
            </div>
          </div>

          {isAlreadySplit ? (
            <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-700 dark:text-amber-300">
              <p className="font-semibold text-xs mb-1">
                Order Card is currently part of split group ({card.splitInfo?.parentPoNumber}).
              </p>
              <p className="text-xs opacity-90">
                You can revert this split to merge Portion A and Portion B back into a single main order card.
              </p>
              <button
                type="button"
                onClick={handleRevertSplit}
                className="mt-3 flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors shadow-xs cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Revert Split &amp; Merge Card</span>
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs font-medium">
                  <span>Portion A (Current Line): <strong>{qtyLine1.toLocaleString()} pcs ({splitRatio}%)</strong></span>
                  <span>Portion B (Line 2): <strong>{qtyLine2.toLocaleString()} pcs ({100 - splitRatio}%)</strong></span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="90"
                  step="5"
                  value={splitRatio}
                  onChange={e => setSplitRatio(Number(e.target.value))}
                  className="w-full accent-sky-500 cursor-pointer"
                />
              </div>

              <div className="p-4 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Target Line &amp; Parameters for Portion B ({qtyLine2.toLocaleString()} pcs)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Secondary Line
                    </label>
                    <select
                      value={targetLine2Id}
                      onChange={e => {
                        const lid = e.target.value;
                        setTargetLine2Id(lid);
                        const chosen = lines.find(l => l.id === lid);
                        if (chosen) {
                          setOperators2(chosen.operators ?? Math.max(10, Math.round(chosen.manpower * 0.8)));
                          setPlanEff2(chosen.targetEfficiency);
                        }
                      }}
                      className="w-full text-xs p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                    >
                      {lines.map(l => (
                        <option key={l.id} value={l.id}>
                          {l.lineNo} ({l.supervisor})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate2}
                      onChange={e => setStartDate2(e.target.value)}
                      className="w-full text-xs p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      End Date (Auto-recomputed)
                    </label>
                    <input
                      type="date"
                      value={endDate2}
                      onChange={e => setEndDate2(e.target.value)}
                      className="w-full text-xs p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Portion B Operators
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={operators2}
                      onChange={e => setOperators2(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full text-xs p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Portion B Plan Eff (%)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={planEff2}
                      onChange={e => setPlanEff2(Math.max(10, Math.min(100, Number(e.target.value) || 60)))}
                      className="w-full text-xs p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-[var(--color-surface-2)] border-t border-[var(--color-border)] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-[var(--color-text)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] rounded-lg transition-colors cursor-pointer"
          >
            Cancel
          </button>
          {!isAlreadySplit && (
            <button
              type="button"
              onClick={handleConfirmSplit}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Confirm Split ({qtyLine1.toLocaleString()} / {qtyLine2.toLocaleString()})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
