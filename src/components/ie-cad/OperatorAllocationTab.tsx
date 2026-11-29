import React, { useState } from 'react';
import { OperationBulletin, OBOperationRow, OperatorMaster } from '../../types/ieCad';
import { StyleSkillGapSummary } from '../../calc/learningCurve';
import { getSkillBadgeClasses } from './OperatorSkillMatrixTab';
import { CheckCircle2, AlertTriangle, UserCheck, ShieldAlert } from 'lucide-react';

interface OperatorAllocationTabProps {
  bulletin: OperationBulletin;
  skillGapSummary: StyleSkillGapSummary;
  readOnly: boolean;
  canConfirmAllocation: boolean;
  onConfirmOperatorAssignment: (rowId: string, operator: OperatorMaster | null) => void;
  onUpdateOperationRow: (rowId: string, patch: Partial<OBOperationRow>) => void;
}

export const OperatorAllocationTab: React.FC<OperatorAllocationTabProps> = ({
  bulletin,
  skillGapSummary,
  readOnly,
  canConfirmAllocation,
  onConfirmOperatorAssignment,
  onUpdateOperationRow
}) => {
  // Staged operator selection per row — NEVER auto-reassigns without explicit user confirmation (Section 10)
  const [stagedSelections, setStagedSelections] = useState<Record<string, OperatorMaster | null>>({});

  const stageSelection = (rowId: string, op: OperatorMaster | null) => {
    setStagedSelections(prev => ({ ...prev, [rowId]: op }));
  };

  const confirmRow = (rowId: string) => {
    if (!canConfirmAllocation || readOnly) return;
    const op = stagedSelections[rowId] ?? null;
    onConfirmOperatorAssignment(rowId, op);
    setStagedSelections(prev => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
  };

  const cancelRow = (rowId: string) => {
    setStagedSelections(prev => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Governance Notice + Allocation Summary */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--color-text)]">
            Skill-Aware Operator Allocation — {bulletin.styleNo} ({bulletin.lineNumber || 'Line TBD'})
          </h3>
          <p className="text-xs text-[var(--color-text-muted)]">
            Matches each operation's required skill level against certified Operator Skill Matrix ratings and historical efficiency. All operator assignments require explicit IE confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
          <div>
            <span className="text-[var(--color-text-muted)] font-sans">Assigned: </span>
            <strong>{skillGapSummary.assignedOperations}/{skillGapSummary.totalOperations}</strong>
          </div>
          <div>
            <span className="text-[var(--color-text-muted)] font-sans">Qualified: </span>
            <strong className="text-emerald-600 dark:text-emerald-400">
              {skillGapSummary.qualifiedMatches}
            </strong>
          </div>
          <div>
            <span className="text-[var(--color-text-muted)] font-sans">Alerts: </span>
            <strong className="text-rose-600 dark:text-rose-400">
              {skillGapSummary.trainingRequiredCount + skillGapSummary.reassignmentRecommendedCount}
            </strong>
          </div>
        </div>
      </div>

      {/* Operation-wise Allocation & Recommendation Table */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2.5 px-2.5 text-center w-9">#</th>
                <th className="py-2.5 px-3 min-w-[220px]">Operation &amp; Machine</th>
                <th className="py-2.5 px-2 text-center">Req. Skill</th>
                <th className="py-2.5 px-3 min-w-[180px]">Assigned Operator</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Fit &amp; Ramp Impact</th>
                <th className="py-2.5 px-3 min-w-[260px]">Recommended Qualified Operators (Select &amp; Confirm)</th>
                <th className="py-2.5 px-2.5 w-24">M/C #</th>
                <th className="py-2.5 px-2 text-center w-16">QC OK</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {skillGapSummary.rows.map(row => {
                const rawRow = bulletin.operations.find(o => o.id === row.rowId);
                const hasStaged = Object.prototype.hasOwnProperty.call(stagedSelections, row.rowId);
                const stagedOp = hasStaged ? stagedSelections[row.rowId] : undefined;
                const topCandidates = row.candidates.slice(0, 5);

                return (
                  <tr
                    key={row.rowId}
                    className={
                      row.status === 'Reassignment Recommended'
                        ? 'bg-rose-500/8'
                        : row.status === 'Training Required'
                        ? 'bg-amber-500/8'
                        : 'hover:bg-[var(--color-surface-2)]/50'
                    }
                  >
                    <td className="py-2.5 px-2.5 text-center font-mono text-[var(--color-text-muted)]">
                      {row.sequence}
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[var(--color-text)]">{row.operationTitle}</div>
                      <div className="text-[11px] text-[var(--color-text-muted)] font-mono mt-0.5">
                        {row.operationCode} · {row.machineCode} · SMV {row.smv.toFixed(3)} · {row.complexity} · Load {row.actualLoading.toFixed(1)}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[11px] border ${getSkillBadgeClasses(
                          row.requiredSkillLevel
                        )}`}
                      >
                        {row.requiredSkillLevel}
                      </span>
                      <div className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                        Pool: {row.qualifiedOperatorsCount}
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      {row.assignedOperator ? (
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] border ${getSkillBadgeClasses(
                                row.assignedOperatorLevel
                              )}`}
                            >
                              {row.assignedOperatorLevel || 'N/A'}
                            </span>
                            <span className="font-semibold text-[var(--color-text)]">
                              {row.assignedOperator.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--color-text-muted)] font-mono mt-0.5">
                            {row.assignedOperator.operatorId} · {row.assignedOperator.sewingLine} · Hist. {row.assignedOperator.historicalEfficiencyPct}%
                          </div>
                        </div>
                      ) : (
                        <div className="text-[var(--color-text-muted)] italic">
                          {rawRow?.operatorName || 'Unassigned'}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <div
                        className={`font-semibold flex items-center gap-1 ${
                          row.status === 'Exceeds' || row.status === 'Qualified'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : row.status === 'Reassignment Recommended'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {row.status === 'Reassignment Recommended' ? (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        ) : row.status === 'Training Required' || row.status === 'Minor Gap' ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <UserCheck className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{row.status}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)] mt-0.5">
                        Ramp: {row.adjustedLearningDays}d (base {row.baseLearningDays}d) · E0 {row.calibratedInitialEffPct.toFixed(0)}%
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="space-y-1.5">
                        <select
                          disabled={readOnly || !canConfirmAllocation}
                          value={
                            hasStaged
                              ? stagedOp?.id || ''
                              : row.assignedOperator?.id || ''
                          }
                          onChange={e => {
                            const pickedId = e.target.value;
                            if (!pickedId) {
                              stageSelection(row.rowId, null);
                            } else {
                              const found = row.candidates.find(c => c.operator.id === pickedId)?.operator || null;
                              stageSelection(row.rowId, found);
                            }
                          }}
                          className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-xs text-[var(--color-text)]"
                        >
                          <option value="">-- Select Operator from Skill Matrix --</option>
                          {topCandidates.map(c => (
                            <option key={c.operator.id} value={c.operator.id}>
                              [{c.certifiedLevel || 'Unassessed'}] {c.operator.operatorId} {c.operator.name} · {c.recommendationNote}
                              {c.alreadyAssignedElsewhere ? ' (Assigned on other op)' : ''}
                            </option>
                          ))}
                        </select>

                        {hasStaged && (
                          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-blue-500/10 border border-blue-500/35">
                            <span className="text-[11px] text-blue-700 dark:text-blue-300 font-medium truncate">
                              Confirm: {stagedOp ? `${stagedOp.operatorId} ${stagedOp.name}` : 'Clear Assignment'}?
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => confirmRow(row.rowId)}
                                className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => cancelRow(row.rowId)}
                                className="px-2 py-0.5 rounded border border-[var(--color-border)] bg-[var(--color-surface)] text-[11px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        disabled={readOnly}
                        value={rawRow?.machineNo || ''}
                        placeholder="M/C #"
                        onChange={e => onUpdateOperationRow(row.rowId, { machineNo: e.target.value })}
                        className="w-full px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-xs"
                      />
                    </td>

                    <td className="py-2.5 px-2 text-center">
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={readOnly}
                          checked={Boolean(rawRow?.qualityConfirmed)}
                          onChange={e =>
                            onUpdateOperationRow(row.rowId, { qualityConfirmed: e.target.checked })
                          }
                          className="accent-emerald-600 cursor-pointer"
                        />
                        {rawRow?.qualityConfirmed && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        )}
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
