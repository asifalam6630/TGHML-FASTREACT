import React from 'react';
import {
  OperationBulletin,
  ThreadRowOverride
} from '../../types/ieCad';
import { OBCalculationResult } from '../../calc/ob';
import { ThreadCalculationResult } from '../../calc/thread';
import {
  AlertTriangle,
  RefreshCw,
  RotateCcw,
  Lock
} from 'lucide-react';

interface ThreadConsumptionTabProps {
  bulletin: OperationBulletin;
  obResult: OBCalculationResult;
  threadResult: ThreadCalculationResult;
  readOnly: boolean;
  onUpdateBulletin: (patch: Partial<OperationBulletin>) => void;
  onUpdateThreadOverride: (obRowId: string, patch: Partial<ThreadRowOverride>) => void;
  onResetToMasterRates: () => void;
  onOpenAliasSettings: () => void;
}

export const ThreadConsumptionTab: React.FC<ThreadConsumptionTabProps> = ({
  bulletin,
  obResult,
  threadResult,
  readOnly,
  onUpdateBulletin,
  onUpdateThreadOverride,
  onResetToMasterRates,
  onOpenAliasSettings
}) => {
  const handleRecalculateAutoLengths = () => {
    if (readOnly) return;
    const nextOverrides: Record<string, ThreadRowOverride> = {};
    Object.entries(bulletin.threadOverrides).forEach(([id, ov]) => {
      nextOverrides[id] = {
        ...ov,
        sewingLengthCm: null,
        lengthIsManual: false
      };
    });
    onUpdateBulletin({
      autoParseLength: true,
      threadOverrides: nextOverrides
    });
  };

  return (
    <div className="space-y-6">
      {readOnly && (
        <div className="px-4 py-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Bulletin is Locked (Rev {bulletin.revision}). Thread consumption values are read-only.</span>
        </div>
      )}

      {/* Unmapped Machine Codes Warning Banner */}
      {threadResult.unmappedMachineCodes.length > 0 && (
        <div className="px-4 py-3 rounded-lg border border-amber-500/45 bg-amber-500/10 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Unmapped machine code(s) with no thread rate in Master Data:{' '}
              <strong className="font-mono">{threadResult.unmappedMachineCodes.join(', ')}</strong>. Map them in Machine Aliases or enter inline rates below.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenAliasSettings}
            className="px-3 py-1 rounded border border-amber-500/50 bg-[var(--color-surface)] text-amber-700 dark:text-amber-300 font-semibold hover:bg-amber-500/15 cursor-pointer whitespace-nowrap"
          >
            Open Machine Aliases
          </button>
        </div>
      )}

      {/* Header Metadata + Controls + Summary Metrics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="block text-[var(--color-text-muted)] mb-1">Buyer</span>
              <div className="font-semibold text-[var(--color-text)]">{bulletin.customer}</div>
            </div>
            <div>
              <span className="block text-[var(--color-text-muted)] mb-1">Style</span>
              <div className="font-mono font-semibold text-[var(--color-text)]">{bulletin.styleNo}</div>
            </div>
            <div>
              <span className="block text-[var(--color-text-muted)] mb-1">Item</span>
              <div className="font-semibold text-[var(--color-text)]">{bulletin.productType}</div>
            </div>
            <div>
              <span className="block text-[var(--color-text-muted)] mb-1">Order Qty</span>
              <div className="font-mono tabular-nums font-bold text-[var(--color-text)]">
                {bulletin.estimatedQty.toLocaleString()} pcs
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-3 border-t border-[var(--color-border)]">
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Size</span>
              <input
                type="text"
                disabled={readOnly}
                value={bulletin.size}
                onChange={e => onUpdateBulletin({ size: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Body Colour</span>
              <input
                type="text"
                disabled={readOnly}
                value={bulletin.bodyColour}
                onChange={e => onUpdateBulletin({ bodyColour: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Prepared By</span>
              <input
                type="text"
                disabled={readOnly}
                value={bulletin.preparedBy}
                onChange={e => onUpdateBulletin({ preparedBy: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              />
            </label>
          </div>

          {/* Toggleable Enhancements (each can be switched off so output matches Excel 1:1) */}
          <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-[var(--color-border)] text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={bulletin.autoParseLength}
                onChange={e => onUpdateBulletin({ autoParseLength: e.target.checked })}
                className="accent-blue-600"
              />
              <span>Auto-parse seam length</span>
            </label>

            <label className="inline-flex items-center gap-1.5">
              <span className="text-[var(--color-text-muted)]">Wastage %</span>
              <input
                type="number"
                min={0}
                max={50}
                step={0.5}
                disabled={readOnly}
                value={bulletin.wastagePct}
                onChange={e => onUpdateBulletin({ wastagePct: Math.max(0, Number(e.target.value) || 0) })}
                className="w-16 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={bulletin.showCones}
                onChange={e => onUpdateBulletin({ showCones: e.target.checked })}
                className="accent-blue-600"
              />
              <span>Cones</span>
            </label>

            {bulletin.showCones && (
              <label className="inline-flex items-center gap-1.5">
                <span className="text-[var(--color-text-muted)]">m/Cone</span>
                <input
                  type="number"
                  min={100}
                  step={100}
                  disabled={readOnly}
                  value={bulletin.metersPerCone}
                  onChange={e =>
                    onUpdateBulletin({ metersPerCone: Math.max(100, Number(e.target.value) || 5000) })
                  }
                  className="w-20 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
                />
              </label>
            )}
          </div>
        </div>

        {/* Summary Card: PP m/garment, NY m/garment, Order Total & Cones */}
        <div className="xl:col-span-5 border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--color-text)]">Thread Summary</h3>
            {!readOnly && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRecalculateAutoLengths}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Recalculate</span>
                </button>
                <button
                  type="button"
                  onClick={onResetToMasterRates}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset to Master Rates</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="space-y-1">
              <div className="text-[var(--color-text-muted)]">PP per Garment</div>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                {threadResult.ttlPpMeters.toFixed(2)} m
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)]">
                {threadResult.grandTotalPpCm.toFixed(1)} cm · Order:{' '}
                <strong className="text-[var(--color-text)]">
                  {Math.round(threadResult.orderTotalPpMeters).toLocaleString()} m
                </strong>
              </div>
              {bulletin.showCones && (
                <div className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)]">
                  Cones: <strong className="text-[var(--color-text)]">{threadResult.conesPp.toLocaleString()}</strong>
                </div>
              )}
            </div>

            <div className="space-y-1 border-l border-[var(--color-border)] pl-4">
              <div className="text-[var(--color-text-muted)]">NY (Nylon) per Garment</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {threadResult.ttlNyMeters.toFixed(2)} m
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)]">
                {threadResult.grandTotalNyCm.toFixed(1)} cm · Order:{' '}
                <strong className="text-[var(--color-text)]">
                  {Math.round(threadResult.orderTotalNyMeters).toLocaleString()} m
                </strong>
              </div>
              {bulletin.showCones && (
                <div className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)]">
                  Cones: <strong className="text-[var(--color-text)]">{threadResult.conesNy.toLocaleString()}</strong>
                </div>
              )}
            </div>
          </div>

          <div className="text-[11px] text-[var(--color-text-muted)] pt-2 border-t border-[var(--color-border)] flex items-center justify-between">
            <span>Linked rows: {threadResult.rows.length} of {bulletin.operations.length} OB operations</span>
            <span>Wastage: {threadResult.wastagePct}%</span>
          </div>
        </div>
      </div>

      {/* Side-by-Side Review Grid: OB Reference (Left) + Thread Calculation (Right) */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)]">
              Side-by-Side OB &amp; Thread Consumption Review
            </h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              All {threadResult.rows.length} OB operations linked automatically · Exact Machine Master lookup (with alias support)
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2.5 px-2.5 w-10 text-center">SL</th>
                <th className="py-2.5 px-2.5 min-w-[260px]">OB Process Name</th>
                <th className="py-2.5 px-2.5 w-16 text-right border-r border-[var(--color-border)]">OB SMV</th>
                <th className="py-2.5 px-2.5 w-32">Machine Type</th>
                <th className="py-2.5 px-2.5 w-36 text-right">Sewing Length (cm)</th>
                <th className="py-2.5 px-2.5 w-24 text-right">PP cm/cm</th>
                <th className="py-2.5 px-2.5 w-24 text-right">NY cm/cm</th>
                <th className="py-2.5 px-2.5 w-24 text-right">Total PP (cm)</th>
                <th className="py-2.5 px-2.5 w-24 text-right">Total NY (cm)</th>
                <th className="py-2.5 px-2.5 min-w-[140px]">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {threadResult.rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-[var(--color-text-muted)]">
                    Add operations in the <strong>Operation Bulletin</strong> tab and thread lines will populate automatically.
                  </td>
                </tr>
              ) : (
                threadResult.rows.map((tr, idx) => {
                  const obRow = obResult.rows[idx];
                  const ov = bulletin.threadOverrides[tr.obRowId];
                  return (
                    <tr
                      key={tr.obRowId}
                      className={
                        tr.isUnmappedMachine
                          ? 'bg-amber-500/10'
                          : 'hover:bg-[var(--color-surface-2)]/60'
                      }
                    >
                      <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[var(--color-text-muted)]">
                        {tr.sl}
                      </td>
                      <td className="py-2 px-2.5 text-[var(--color-text)] font-medium">
                        {tr.processName || <span className="text-[var(--color-text-muted)] italic">Unnamed operation</span>}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[var(--color-text-muted)] border-r border-[var(--color-border)]">
                        {obRow ? obRow.smv.toFixed(3) : '—'}
                      </td>
                      <td className="py-2 px-2.5 font-mono">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[var(--color-text)]">{tr.machineType || '—'}</span>
                          {tr.isUnmappedMachine && (
                            <span title="No thread rate found in Machine Master or Machine Aliases">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            </span>
                          )}
                          {tr.usedAlias && tr.resolvedMachineCode && (
                            <span
                              className="text-[10px] text-[var(--color-text-muted)]"
                              title={`Mapped via Machine Alias to ${tr.resolvedMachineCode}`}
                            >
                              → {tr.resolvedMachineCode}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Sewing Length (cm) with Auto/Manual indicator */}
                      <td className="py-1.5 px-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {tr.lengthSource === 'auto' && (
                            <span
                              className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                              title={`Auto-parsed from "${tr.autoParsedLength?.matchedText}"`}
                            >
                              auto
                            </span>
                          )}
                          {tr.lengthSource === 'manual' && tr.autoParsedLength && !readOnly && (
                            <button
                              type="button"
                              title={`Reset to auto (${tr.autoParsedLength.totalCm} cm)`}
                              onClick={() =>
                                onUpdateThreadOverride(tr.obRowId, {
                                  sewingLengthCm: null,
                                  lengthIsManual: false
                                })
                              }
                              className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              auto
                            </button>
                          )}
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            disabled={readOnly}
                            value={tr.sewingLengthCm}
                            onChange={e =>
                              onUpdateThreadOverride(tr.obRowId, {
                                sewingLengthCm: Math.max(0, Number(e.target.value) || 0),
                                lengthIsManual: true
                              })
                            }
                            className="w-20 px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)] disabled:opacity-65"
                          />
                        </div>
                      </td>

                      {/* PP cm/cm */}
                      <td className="py-1.5 px-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          step={0.1}
                          disabled={readOnly}
                          value={ov?.ppPerCmOverride !== null && ov?.ppPerCmOverride !== undefined ? ov.ppPerCmOverride : tr.ppPerCm}
                          onChange={e =>
                            onUpdateThreadOverride(tr.obRowId, {
                              ppPerCmOverride: Math.max(0, Number(e.target.value) || 0)
                            })
                          }
                          className={`w-16 px-1.5 py-1 rounded bg-[var(--color-bg)] border font-mono tabular-nums text-right text-[var(--color-text)] disabled:opacity-65 ${
                            ov?.ppPerCmOverride !== null && ov?.ppPerCmOverride !== undefined
                              ? 'border-amber-500'
                              : 'border-[var(--color-border)]'
                          }`}
                        />
                      </td>

                      {/* NY cm/cm */}
                      <td className="py-1.5 px-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          step={0.1}
                          disabled={readOnly}
                          value={ov?.nyPerCmOverride !== null && ov?.nyPerCmOverride !== undefined ? ov.nyPerCmOverride : tr.nyPerCm}
                          onChange={e =>
                            onUpdateThreadOverride(tr.obRowId, {
                              nyPerCmOverride: Math.max(0, Number(e.target.value) || 0)
                            })
                          }
                          className={`w-16 px-1.5 py-1 rounded bg-[var(--color-bg)] border font-mono tabular-nums text-right text-[var(--color-text)] disabled:opacity-65 ${
                            ov?.nyPerCmOverride !== null && ov?.nyPerCmOverride !== undefined
                              ? 'border-amber-500'
                              : 'border-[var(--color-border)]'
                          }`}
                        />
                      </td>

                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold">
                        {tr.totalPpCm.toFixed(1)}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold">
                        {tr.totalNyCm.toFixed(1)}
                      </td>
                      <td className="py-1.5 px-2.5">
                        <input
                          type="text"
                          disabled={readOnly}
                          value={ov?.remarks ?? tr.remarks}
                          onChange={e =>
                            onUpdateThreadOverride(tr.obRowId, { remarks: e.target.value })
                          }
                          className="w-full px-1.5 py-1 rounded bg-transparent border border-transparent hover:border-[var(--color-border)] focus:border-blue-500 focus:bg-[var(--color-bg)] focus:outline-none text-[var(--color-text)]"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--color-surface-2)] border-t-2 border-[var(--color-border)] font-bold font-mono tabular-nums">
                <td colSpan={7} className="py-2.5 px-3 text-right font-sans">
                  Grand Total (cm)
                </td>
                <td className="py-2.5 px-2.5 text-right text-blue-600 dark:text-blue-400">
                  {threadResult.grandTotalPpCm.toFixed(1)}
                </td>
                <td className="py-2.5 px-2.5 text-right text-emerald-600 dark:text-emerald-400">
                  {threadResult.grandTotalNyCm.toFixed(1)}
                </td>
                <td />
              </tr>
              <tr className="bg-[var(--color-surface-2)] border-t border-[var(--color-border)] font-bold font-mono tabular-nums">
                <td colSpan={7} className="py-2 px-3 text-right font-sans">
                  Total Per Garment (metres)
                </td>
                <td className="py-2 px-2.5 text-right text-blue-600 dark:text-blue-400">
                  {threadResult.ttlPpMeters.toFixed(2)} m
                </td>
                <td className="py-2 px-2.5 text-right text-emerald-600 dark:text-emerald-400">
                  {threadResult.ttlNyMeters.toFixed(2)} m
                </td>
                <td className="py-2 px-2.5 font-sans text-[11px] font-normal text-[var(--color-text-muted)]">
                  {bulletin.bodyColour || 'Body Colour'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
