import React, { useMemo, useState } from 'react';
import {
  IEMachineAlias,
  OperationBulletin,
  OBOperationRow,
  OperatorMaster,
  OperatorSkillAssessment
} from '../../types/ieCad';
import {
  AssignedOperatorEntry,
  getRowAssignedOperators,
  getSkillMatrixOperatorsForOperationRow,
  RowSkillMatrixOperatorOption,
  StyleSkillGapSummary
} from '../../calc/learningCurve';
import { getSkillBadgeClasses } from './OperatorSkillMatrixTab';
import { CheckCircle2, AlertTriangle, UserCheck, ShieldAlert, X } from 'lucide-react';

interface OperatorAllocationTabProps {
  bulletin: OperationBulletin;
  skillGapSummary: StyleSkillGapSummary;
  operators: OperatorMaster[];
  skillAssessments: OperatorSkillAssessment[];
  machineAliases?: IEMachineAlias[];
  readOnly: boolean;
  canConfirmAllocation: boolean;
  onConfirmOperatorAssignment: (rowId: string, entries: AssignedOperatorEntry[]) => void;
  onUpdateOperationRow: (rowId: string, patch: Partial<OBOperationRow>) => void;
}

function areOperatorListsEqual(
  a: AssignedOperatorEntry[],
  b: AssignedOperatorEntry[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const keyA = a[i].id ? `id:${a[i].id}` : `name:${a[i].name.trim().toLowerCase()}`;
    const keyB = b[i].id ? `id:${b[i].id}` : `name:${b[i].name.trim().toLowerCase()}`;
    if (keyA !== keyB) return false;
  }
  return true;
}

export const OperatorAllocationTab: React.FC<OperatorAllocationTabProps> = ({
  bulletin,
  skillGapSummary,
  operators,
  skillAssessments,
  machineAliases = [],
  readOnly,
  canConfirmAllocation,
  onConfirmOperatorAssignment,
  onUpdateOperationRow
}) => {
  // Staged multi-operator selection per row — NEVER auto-reassigns without explicit user confirmation
  const [stagedSelections, setStagedSelections] = useState<
    Record<string, AssignedOperatorEntry[]>
  >({});

  const getSavedEntriesForRow = (rowId: string): AssignedOperatorEntry[] => {
    const rawRow = bulletin.operations.find(o => o.id === rowId);
    if (!rawRow) return [];
    return getRowAssignedOperators(rawRow, operators);
  };

  // Precompute Skill Matrix operator options per operation row (filtered & ranked by operation, machine, skill level)
  const rowOperatorOptionsMap = useMemo(() => {
    const map = new Map<string, RowSkillMatrixOperatorOption[]>();
    if (operators.length === 0) return map;

    bulletin.operations.forEach(row => {
      const otherAssigned = new Set<string>();
      bulletin.operations.forEach(other => {
        if (other.id !== row.id) {
          const entries = Object.prototype.hasOwnProperty.call(stagedSelections, other.id)
            ? stagedSelections[other.id]
            : getRowAssignedOperators(other, operators);
          entries.forEach(entry => {
            if (entry.id) otherAssigned.add(entry.id);
          });
        }
      });
      map.set(
        row.id,
        getSkillMatrixOperatorsForOperationRow({
          row,
          operators,
          assessments: skillAssessments,
          machineAliases,
          otherAssignedOperatorIds: otherAssigned
        })
      );
    });
    return map;
  }, [bulletin.operations, operators, skillAssessments, machineAliases, stagedSelections]);

  const updateStagedEntries = (rowId: string, nextEntries: AssignedOperatorEntry[]) => {
    const saved = getSavedEntriesForRow(rowId);
    setStagedSelections(prev => {
      const next = { ...prev };
      if (areOperatorListsEqual(nextEntries, saved)) {
        delete next[rowId];
      } else {
        next[rowId] = nextEntries;
      }
      return next;
    });
  };

  const handleStageAddOperator = (rowId: string, operatorId: string) => {
    if (readOnly || !canConfirmAllocation || !operatorId) return;
    const picked = operators.find(o => o.id === operatorId);
    if (!picked) return;
    const current = Object.prototype.hasOwnProperty.call(stagedSelections, rowId)
      ? stagedSelections[rowId]
      : getSavedEntriesForRow(rowId);
    if (current.some(e => e.id === picked.id)) return;
    updateStagedEntries(rowId, [...current, { id: picked.id, name: picked.name }]);
  };

  const handleStageRemoveOperator = (rowId: string, removeIdx: number) => {
    if (readOnly || !canConfirmAllocation) return;
    const current = Object.prototype.hasOwnProperty.call(stagedSelections, rowId)
      ? stagedSelections[rowId]
      : getSavedEntriesForRow(rowId);
    const next = current.filter((_, i) => i !== removeIdx);
    updateStagedEntries(rowId, next);
  };

  const handleStageAutoFillOperators = (rowId: string, targetSlots: number) => {
    if (readOnly || !canConfirmAllocation) return;
    const current = Object.prototype.hasOwnProperty.call(stagedSelections, rowId)
      ? stagedSelections[rowId]
      : getSavedEntriesForRow(rowId);
    if (current.length >= targetSlots) return;

    const currentIds = new Set(current.map(e => e.id).filter(Boolean));
    const rowOpts = (rowOperatorOptionsMap.get(rowId) || []).filter(
      o => !currentIds.has(o.operator.id)
    );
    const prioritized = [
      ...rowOpts.filter(o => !o.alreadyAssignedElsewhere),
      ...rowOpts.filter(o => o.alreadyAssignedElsewhere)
    ];

    const additions = prioritized
      .slice(0, Math.max(0, targetSlots - current.length))
      .map(o => ({ id: o.operator.id, name: o.operator.name }));
    if (additions.length === 0) return;

    updateStagedEntries(rowId, [...current, ...additions]);
  };

  const confirmRow = (rowId: string) => {
    if (!canConfirmAllocation || readOnly) return;
    const entries = stagedSelections[rowId] ?? getSavedEntriesForRow(rowId);
    onConfirmOperatorAssignment(rowId, entries);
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
            Matches each operation's required skill level against certified Operator Skill Matrix ratings and historical efficiency. Add one or multiple operators per operation and confirm — Operation Breakdown reflects confirmed operators as view-only.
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
                <th className="py-2.5 px-3 min-w-[200px]">Assigned Operator(s)</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Fit &amp; Ramp Impact</th>
                <th className="py-2.5 px-3 min-w-[300px]">Recommended Qualified Operators (Select &amp; Confirm)</th>
                <th className="py-2.5 px-2.5 w-24">M/C #</th>
                <th className="py-2.5 px-2 text-center w-16">QC OK</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {skillGapSummary.rows.map(row => {
                const rawRow = bulletin.operations.find(o => o.id === row.rowId);
                const savedEntries = rawRow ? getRowAssignedOperators(rawRow, operators) : [];
                const hasStaged = Object.prototype.hasOwnProperty.call(stagedSelections, row.rowId);
                const workingEntries = hasStaged ? stagedSelections[row.rowId] : savedEntries;

                const rowOpts = rowOperatorOptionsMap.get(row.rowId) || [];
                const workingIds = new Set(
                  workingEntries.map(e => e.id).filter((id): id is string => Boolean(id))
                );
                const availableOpts = rowOpts.filter(o => !workingIds.has(o.operator.id));

                const requiredSlots = rawRow?.rfaFlag
                  ? 0
                  : Math.max(1, Math.ceil(row.actualLoading || 1));

                const qualifiedOpMc = availableOpts.filter(
                  o => o.tier === 'qualified_op_machine'
                );
                const qualifiedOther = availableOpts.filter(
                  o => o.tier === 'qualified_op_or_machine'
                );
                const relatedBelow = availableOpts.filter(
                  o => o.tier === 'related_below_skill'
                );
                const hasRelated =
                  qualifiedOpMc.length > 0 ||
                  qualifiedOther.length > 0 ||
                  relatedBelow.length > 0;
                const fallbackAll = hasRelated ? [] : availableOpts;

                const formatOptLabel = (opt: RowSkillMatrixOperatorOption) => {
                  const lvl = opt.effectiveLevel || 'N/A';
                  const assignedFlag = opt.alreadyAssignedElsewhere ? ' · Assigned' : '';
                  return `[${lvl}] ${opt.operator.name} (${opt.operator.operatorId}) · ${opt.matchTag} · ${opt.operator.historicalEfficiencyPct}%${assignedFlag}`;
                };

                const findOptMeta = (entry: AssignedOperatorEntry) =>
                  (entry.id ? rowOpts.find(o => o.operator.id === entry.id) : undefined) ||
                  rowOpts.find(
                    o => o.operator.name.trim().toLowerCase() === entry.name.trim().toLowerCase()
                  ) ||
                  null;

                const canEditRow = !readOnly && canConfirmAllocation;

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
                      {savedEntries.length > 0 ? (
                        <div className="space-y-1.5">
                          {savedEntries.map((entry, opIdx) => {
                            const matchedOp =
                              (entry.id ? operators.find(o => o.id === entry.id) : undefined) ||
                              operators.find(
                                o =>
                                  o.name.trim().toLowerCase() === entry.name.trim().toLowerCase()
                              );
                            const cand = matchedOp
                              ? row.candidates.find(c => c.operator.id === matchedOp.id)
                              : undefined;
                            const optMeta = findOptMeta(entry);
                            const badgeLevel =
                              cand?.certifiedLevel ?? optMeta?.effectiveLevel ?? null;

                            return (
                              <div key={`${entry.id || entry.name}-${opIdx}`}>
                                <div className="flex items-center gap-1.5">
                                  {savedEntries.length > 1 && (
                                    <span className="font-mono text-[10px] text-[var(--color-text-muted)] shrink-0">
                                      {opIdx + 1}.
                                    </span>
                                  )}
                                  <span
                                    className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] border shrink-0 ${getSkillBadgeClasses(
                                      badgeLevel
                                    )}`}
                                  >
                                    {badgeLevel || 'N/A'}
                                  </span>
                                  <span className="font-semibold text-[var(--color-text)] truncate">
                                    {matchedOp?.name || entry.name}
                                  </span>
                                </div>
                                {matchedOp && (
                                  <div className="text-[11px] text-[var(--color-text-muted)] font-mono mt-0.5">
                                    {matchedOp.operatorId} · {matchedOp.sewingLine} · Hist. {matchedOp.historicalEfficiencyPct}%
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-[var(--color-text-muted)] italic">
                          Unassigned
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
                        {workingEntries.length > 0 && (
                          <div className="space-y-1">
                            {workingEntries.map((entry, opIdx) => {
                              const optMeta = findOptMeta(entry);
                              return (
                                <div
                                  key={`${entry.id || entry.name}-${opIdx}`}
                                  className={`flex items-start justify-between gap-1.5 px-1.5 py-1 rounded border ${
                                    hasStaged
                                      ? 'border-blue-500/40 bg-blue-500/5'
                                      : 'border-[var(--color-border)] bg-[var(--color-bg)]'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-1 min-w-0">
                                      {workingEntries.length > 1 && (
                                        <span className="font-mono text-[10px] text-[var(--color-text-muted)] shrink-0">
                                          {opIdx + 1}.
                                        </span>
                                      )}
                                      {optMeta && (
                                        <span
                                          className={`px-1 py-0 rounded border font-mono text-[10px] font-bold shrink-0 ${getSkillBadgeClasses(
                                            optMeta.effectiveLevel
                                          )}`}
                                        >
                                          {optMeta.effectiveLevel || 'N/A'}
                                        </span>
                                      )}
                                      <span
                                        className="text-[11px] font-medium text-[var(--color-text)] truncate"
                                        title={entry.name}
                                      >
                                        {entry.name}
                                      </span>
                                    </div>
                                    {optMeta && (
                                      <div className="flex items-center gap-1 text-[10px] leading-tight text-[var(--color-text-muted)]">
                                        <span className="font-mono truncate">
                                          {optMeta.operator.operatorId} · {optMeta.matchTag}
                                        </span>
                                        {!optMeta.meetsReqSkill && (
                                          <span className="text-amber-600 dark:text-amber-400 font-semibold shrink-0">
                                            &lt;{row.requiredSkillLevel}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  {canEditRow && (
                                    <button
                                      type="button"
                                      onClick={() => handleStageRemoveOperator(row.rowId, opIdx)}
                                      title={`Remove ${entry.name}`}
                                      className="p-0.5 rounded text-[var(--color-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {canEditRow && (
                          <div className="space-y-1">
                            <select
                              value=""
                              disabled={availableOpts.length === 0}
                              onChange={e => {
                                const pickedId = e.target.value;
                                if (pickedId) {
                                  handleStageAddOperator(row.rowId, pickedId);
                                }
                              }}
                              className="w-full px-1.5 py-1 rounded bg-[var(--color-surface-2)] border border-dashed border-[var(--color-border)] hover:border-blue-500/60 text-[var(--color-text)] text-[11px] disabled:opacity-50 cursor-pointer"
                            >
                              <option value="">
                                {availableOpts.length === 0
                                  ? 'All Skill Matrix operators added'
                                  : workingEntries.length === 0
                                  ? `-- Select ${row.machineCode || 'M/C'} / ${row.requiredSkillLevel} Operator --`
                                  : `+ Add operator (${workingEntries.length}${requiredSlots > 1 ? `/${requiredSlots}` : ''} selected)...`}
                              </option>
                              {qualifiedOpMc.length > 0 && (
                                <optgroup
                                  label={`Expert & Qualified — Op + ${row.machineCode || 'M/C'} (${qualifiedOpMc.length})`}
                                >
                                  {qualifiedOpMc.map(opt => (
                                    <option key={opt.operator.id} value={opt.operator.id}>
                                      {formatOptLabel(opt)}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {qualifiedOther.length > 0 && (
                                <optgroup
                                  label={`Qualified — Op / ${row.machineCode || 'M/C'} Specialists (${qualifiedOther.length})`}
                                >
                                  {qualifiedOther.map(opt => (
                                    <option key={opt.operator.id} value={opt.operator.id}>
                                      {formatOptLabel(opt)}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {relatedBelow.length > 0 && (
                                <optgroup
                                  label={`Related Op / M/C — Below ${row.requiredSkillLevel} (${relatedBelow.length})`}
                                >
                                  {relatedBelow.map(opt => (
                                    <option key={opt.operator.id} value={opt.operator.id}>
                                      {formatOptLabel(opt)}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {fallbackAll.length > 0 && (
                                <optgroup label="Skill Matrix Library (All Active)">
                                  {fallbackAll.map(opt => (
                                    <option key={opt.operator.id} value={opt.operator.id}>
                                      {formatOptLabel(opt)}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>

                            {requiredSlots > 1 &&
                              workingEntries.length < requiredSlots &&
                              availableOpts.length > 0 && (
                                <div className="flex items-center justify-between gap-1 text-[10px]">
                                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                                    {workingEntries.length}/{requiredSlots} ops for{' '}
                                    {row.actualLoading.toFixed(1)} load
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleStageAutoFillOperators(row.rowId, requiredSlots)
                                    }
                                    className="px-1.5 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    + Auto-fill {requiredSlots - workingEntries.length}
                                  </button>
                                </div>
                              )}
                          </div>
                        )}

                        {hasStaged && (
                          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-blue-500/10 border border-blue-500/35">
                            <span className="text-[11px] text-blue-700 dark:text-blue-300 font-medium truncate">
                              {workingEntries.length > 0
                                ? `Confirm ${workingEntries.length} operator${workingEntries.length > 1 ? 's' : ''}?`
                                : 'Confirm: Clear Assignment?'}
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
