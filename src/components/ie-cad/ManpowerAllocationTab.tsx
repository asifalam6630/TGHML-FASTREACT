import React from 'react';
import { OBOperationRow, OperationBulletin } from '../../types/ieCad';
import { OBCalculationResult } from '../../calc/ob';
import { CheckCircle2, Lock } from 'lucide-react';

interface ManpowerAllocationTabProps {
  bulletin: OperationBulletin;
  chassisName: string;
  obResult: OBCalculationResult;
  readOnly: boolean;
  onUpdateOperations: (rows: OBOperationRow[]) => void;
}

export const OP_ALLOCATION_SIGNOFFS = [
  'IE',
  'Pro Officer',
  'Tech Officer',
  'APM',
  'Mechanical',
  'Tech Manager',
  'PM',
  'IE Manager',
  'IE Sr Manager',
  'IE DGM'
];

export const ManpowerAllocationTab: React.FC<ManpowerAllocationTabProps> = ({
  bulletin,
  chassisName,
  obResult,
  readOnly,
  onUpdateOperations
}) => {
  const { summary } = obResult;

  const handleRowPatch = (rowId: string, patch: Partial<OBOperationRow>) => {
    if (readOnly) return;
    onUpdateOperations(
      bulletin.operations.map(r => (r.id === rowId ? { ...r, ...patch } : r))
    );
  };

  const confirmedCount = bulletin.operations.filter(r => r.qualityConfirmed).length;

  return (
    <div className="space-y-6">
      {readOnly && (
        <div className="px-4 py-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Bulletin is Locked (Rev {bulletin.revision}). Manpower allocation fields are read-only.</span>
        </div>
      )}

      {/* Mirrored Header Summary (uses unified Target Efficiency — fixes Excel Issue #6) */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 text-xs">
          <div>
            <span className="block text-[var(--color-text-muted)]">Style / Buyer</span>
            <div className="font-semibold mt-0.5">{bulletin.styleNo} · {bulletin.customer}</div>
          </div>
          <div>
            <span className="block text-[var(--color-text-muted)]">Unit / Chassis</span>
            <div className="font-semibold mt-0.5">{bulletin.unit} · {chassisName}</div>
          </div>
          <div>
            <span className="block text-[var(--color-text-muted)]">Line / Feeding Date</span>
            <div className="font-semibold mt-0.5">
              {bulletin.lineNumber || '—'} · {bulletin.feedingDate || '—'}
            </div>
          </div>
          <div>
            <span className="block text-[var(--color-text-muted)]">Target Efficiency</span>
            <div className="font-mono tabular-nums font-bold mt-0.5 text-blue-600 dark:text-blue-400">
              {Math.round(summary.targetEfficiencyPct)}% (Unified)
            </div>
          </div>
          <div>
            <span className="block text-[var(--color-text-muted)]">MC / Manual / TTL</span>
            <div className="font-mono tabular-nums font-bold mt-0.5">
              {summary.machineOperators.toFixed(1)} / {summary.manualOperators.toFixed(1)} / {summary.totalManpower.toFixed(1)}
            </div>
          </div>
          <div>
            <span className="block text-[var(--color-text-muted)]">Quality Confirmed</span>
            <div className="font-mono tabular-nums font-bold mt-0.5 text-emerald-600 dark:text-emerald-400">
              {confirmedCount} / {bulletin.operations.length}
            </div>
          </div>
        </div>
      </div>

      {/* Manpower Allocation Table */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)]">Manpower Allocation (OP Allocation)</h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              Assign operator names, machine numbers, and inline quality confirmation for each OB operation
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2.5 px-2.5 w-10 text-center">No</th>
                <th className="py-2.5 px-2.5 min-w-[240px]">Operation Description</th>
                <th className="py-2.5 px-2.5 w-20">Machine</th>
                <th className="py-2.5 px-2.5 w-16 text-right">SMV</th>
                <th className="py-2.5 px-2.5 w-16 text-right">Load</th>
                <th className="py-2.5 px-2.5 w-16 text-right">TGT</th>
                <th className="py-2.5 px-2.5 min-w-[160px]">Operator Name</th>
                <th className="py-2.5 px-2.5 min-w-[120px]">Machine No</th>
                <th className="py-2.5 px-2.5 w-24 text-center">Quality OK</th>
                <th className="py-2.5 px-2.5 min-w-[130px]">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {bulletin.operations.map((raw, idx) => {
                const calc = obResult.rows[idx];
                return (
                  <tr key={raw.id} className="hover:bg-[var(--color-surface-2)]/60">
                    <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[var(--color-text-muted)]">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-2.5 font-medium text-[var(--color-text)]">
                      {raw.operationDescription}
                    </td>
                    <td className="py-2 px-2.5 font-mono font-semibold">{raw.machineCode}</td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                      {raw.smv.toFixed(3)}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold">
                      {calc ? calc.actualLoading.toFixed(1) : '0.0'}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                      {calc ? Math.round(calc.tgtForActualLoading) : 0}
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        disabled={readOnly}
                        placeholder="Operator name..."
                        value={raw.operatorName || ''}
                        onChange={e => handleRowPatch(raw.id, { operatorName: e.target.value })}
                        className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        disabled={readOnly}
                        placeholder="M/C #"
                        value={raw.machineNo || ''}
                        onChange={e => handleRowPatch(raw.id, { machineNo: e.target.value })}
                        className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[var(--color-text)] disabled:opacity-65"
                      />
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <label className="inline-flex items-center justify-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={readOnly}
                          checked={Boolean(raw.qualityConfirmed)}
                          onChange={e => handleRowPatch(raw.id, { qualityConfirmed: e.target.checked })}
                          className="accent-emerald-600 cursor-pointer"
                        />
                        {raw.qualityConfirmed && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </label>
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        disabled={readOnly}
                        placeholder="Allocation note..."
                        value={raw.allocationRemark || ''}
                        onChange={e => handleRowPatch(raw.id, { allocationRemark: e.target.value })}
                        className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sign-Off Block Preview */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4">
        <div className="text-xs font-bold text-[var(--color-text)] mb-3">Floor Sign-Off Authorization Row (Included on Print)</div>
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 text-center text-[11px]">
          {OP_ALLOCATION_SIGNOFFS.map(role => (
            <div key={role} className="pt-6 pb-1.5 border-t border-[var(--color-border)] text-[var(--color-text-muted)] font-medium">
              {role}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
