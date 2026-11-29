import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  OperationBulletin,
  OperationComplexity,
  OperatorMaster,
  OperatorSkillAssessment,
  SkillLevel,
  TrainingRecord
} from '../../types/ieCad';
import {
  OperationAllocationAnalysis,
  SKILL_LEVEL_RANK,
  StyleSkillGapSummary,
  normalizeOperationKey
} from '../../calc/learningCurve';
import { getSkillBadgeClasses } from './OperatorSkillMatrixTab';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  GraduationCap,
  Search,
  UserCheck,
  Users,
  X
} from 'lucide-react';

interface SkillGapAnalysisTabProps {
  bulletin: OperationBulletin;
  skillGapSummary: StyleSkillGapSummary;
  operators: OperatorMaster[];
  assessments: OperatorSkillAssessment[];
  trainingHistory: TrainingRecord[];
  readOnly: boolean;
  onScheduleTraining: (
    record: Omit<TrainingRecord, 'id' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'>
  ) => void;
  onNavigateToAllocation: () => void;
  onNavigateToSkillMatrix: () => void;
}

const SKILL_LEVELS: SkillLevel[] = ['L1', 'L2', 'L3', 'L4', 'L5'];

function addCalendarDaysISO(startDate: string, days: number): string {
  const base = startDate ? new Date(`${startDate}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  base.setDate(base.getDate() + Math.max(1, days));
  return base.toISOString().slice(0, 10);
}

export const SkillGapAnalysisTab: React.FC<SkillGapAnalysisTabProps> = ({
  bulletin,
  skillGapSummary,
  operators,
  assessments,
  trainingHistory,
  readOnly,
  onScheduleTraining,
  onNavigateToAllocation,
  onNavigateToSkillMatrix
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'All' | 'Alerts' | 'Shortage' | 'Unassigned' | 'Qualified'
  >('All');
  const [complexityFilter, setComplexityFilter] = useState<'All' | OperationComplexity>('All');

  // Schedule Training Modal State
  const [trainingModalRow, setTrainingModalRow] = useState<OperationAllocationAnalysis | null>(null);
  const [trainOperatorId, setTrainOperatorId] = useState('');
  const [trainCurrentLevel, setTrainCurrentLevel] = useState<SkillLevel>('L2');
  const [trainTargetLevel, setTrainTargetLevel] = useState<SkillLevel>('L4');
  const [trainTrainerName, setTrainTrainerName] = useState('');
  const [trainStartDate, setTrainStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [trainEndDate, setTrainEndDate] = useState(
    addCalendarDaysISO(new Date().toISOString().slice(0, 10), 7)
  );
  const [trainRemarks, setTrainRemarks] = useState('');
  const [trainError, setTrainError] = useState<string | null>(null);

  const activeOperators = useMemo(
    () => operators.filter(o => o.active !== false),
    [operators]
  );

  // Certified L5 Trainers pool
  const expertTrainers = useMemo(() => {
    const l5OperatorIds = new Set(
      assessments
        .filter(a => a.status === 'Approved' && a.skillLevel === 'L5')
        .map(a => a.operatorId)
    );
    return activeOperators.filter(op => l5OperatorIds.has(op.id));
  }, [activeOperators, assessments]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return skillGapSummary.rows.filter(r => {
      if (complexityFilter !== 'All' && r.complexity !== complexityFilter) return false;
      if (statusFilter === 'Alerts') {
        if (
          r.status !== 'Training Required' &&
          r.status !== 'Reassignment Recommended' &&
          r.status !== 'Minor Gap'
        ) {
          return false;
        }
      } else if (statusFilter === 'Shortage') {
        if (r.shortageCount <= 0) return false;
      } else if (statusFilter === 'Unassigned') {
        if (r.status !== 'Unassigned') return false;
      } else if (statusFilter === 'Qualified') {
        if (r.status !== 'Qualified' && r.status !== 'Exceeds') return false;
      }

      if (!q) return true;
      return (
        r.operationTitle.toLowerCase().includes(q) ||
        r.operationCode.toLowerCase().includes(q) ||
        r.machineCode.toLowerCase().includes(q) ||
        (r.assignedOperator?.name || '').toLowerCase().includes(q) ||
        (r.assignedOperator?.operatorId || '').toLowerCase().includes(q)
      );
    });
  }, [skillGapSummary.rows, searchQuery, statusFilter, complexityFilter]);

  // Active training records matching this bulletin's operations
  const styleTrainingRecords = useMemo(() => {
    const styleOpKeys = new Set(
      bulletin.operations.map(o => normalizeOperationKey(o.customId, o.operationDescription))
    );
    return trainingHistory.filter(t => styleOpKeys.has(t.operationKey.trim().toUpperCase()));
  }, [bulletin.operations, trainingHistory]);

  const openScheduleTrainingModal = (row: OperationAllocationAnalysis) => {
    const defaultOp = row.assignedOperator || row.candidates[0]?.operator || activeOperators[0];
    const defaultOpLevel: SkillLevel =
      row.assignedOperatorLevel ||
      row.candidates.find(c => c.operator.id === defaultOp?.id)?.certifiedLevel ||
      'L1';

    // Find an L5 trainer certified on this specific operation first, else any L5 trainer
    const opKey = normalizeOperationKey(row.operationCode, row.operationTitle);
    const matchingL5Assessment = assessments.find(
      a =>
        a.status === 'Approved' &&
        a.skillLevel === 'L5' &&
        (a.operationKey.trim().toUpperCase() === opKey ||
          a.operationTitle.trim().toUpperCase() === row.operationTitle.trim().toUpperCase())
    );
    const matchedTrainer =
      (matchingL5Assessment
        ? activeOperators.find(o => o.id === matchingL5Assessment.operatorId)
        : null) || expertTrainers[0];

    const today = new Date().toISOString().slice(0, 10);
    setTrainingModalRow(row);
    setTrainOperatorId(defaultOp?.id || '');
    setTrainCurrentLevel(defaultOpLevel);
    setTrainTargetLevel(row.requiredSkillLevel);
    setTrainTrainerName(
      matchedTrainer ? `${matchedTrainer.name} (${matchedTrainer.operatorId})` : 'IE Training Officer'
    );
    setTrainStartDate(today);
    setTrainEndDate(addCalendarDaysISO(today, Math.max(5, row.adjustedLearningDays)));
    setTrainRemarks(
      `Skill gap closure for ${bulletin.styleNo} — ${row.operationTitle} (${row.machineCode})`
    );
    setTrainError(null);
  };

  const handleSubmitTraining = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trainingModalRow) return;
    if (!trainOperatorId) {
      setTrainError('Select an operator to schedule for training.');
      return;
    }
    if (!trainTrainerName.trim()) {
      setTrainError('Trainer name is required.');
      return;
    }
    if (SKILL_LEVEL_RANK[trainTargetLevel] <= SKILL_LEVEL_RANK[trainCurrentLevel]) {
      setTrainError('Target skill level should be higher than current skill level.');
      return;
    }

    onScheduleTraining({
      operatorId: trainOperatorId,
      operationKey: normalizeOperationKey(
        trainingModalRow.operationCode,
        trainingModalRow.operationTitle
      ),
      operationTitle: trainingModalRow.operationTitle,
      currentLevel: trainCurrentLevel,
      targetLevel: trainTargetLevel,
      trainerName: trainTrainerName.trim(),
      startDate: trainStartDate,
      expectedEndDate: trainEndDate,
      status: 'Planned',
      remarks: trainRemarks.trim() || undefined
    });
    setTrainingModalRow(null);
  };

  const handleExportExcel = () => {
    const exportRows = skillGapSummary.rows.map(r => ({
      Seq: r.sequence,
      'Operation Code': r.operationCode,
      'Operation Description': r.operationTitle,
      Machine: r.machineCode,
      SMV: Number(r.smv.toFixed(3)),
      Complexity: r.complexity,
      'Quality Criticality': r.qualityCriticality,
      'Required Skill': r.requiredSkillLevel,
      'Assigned Operator ID': r.assignedOperator?.operatorId || 'UNASSIGNED',
      'Assigned Operator Name': r.assignedOperator?.name || 'Unassigned',
      'Certified Level': r.assignedOperatorLevel || 'Unassessed',
      'Gap Delta': r.assignedOperator ? r.gapDelta : 'N/A',
      'Qualified Pool': r.qualifiedOperatorsCount,
      'Required Load': Number(r.actualLoading.toFixed(1)),
      Shortage: r.shortageCount,
      'Base Ramp Days': r.baseLearningDays,
      'Adjusted Ramp Days': r.adjustedLearningDays,
      'Extra Ramp Days': r.extraLearningDaysDueToGap,
      'Day-1 Baseline Pcs': Math.round(r.day1BaselinePcs),
      'Day-1 Expected Pcs': Math.round(r.day1ExpectedPcs),
      'Day-1 Output Loss Pcs': Math.round(r.day1OutputGapPcs),
      Status: r.status
    }));

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Skill Gap Analysis');
    XLSX.writeFile(wb, `Skill_Gap_${bulletin.styleNo.replace(/\s+/g, '_')}.xlsx`);
  };

  const qualifiedRatePct =
    skillGapSummary.totalOperations > 0
      ? Math.round((skillGapSummary.qualifiedMatches / skillGapSummary.totalOperations) * 100)
      : 0;

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Qualified Readiness
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {qualifiedRatePct}%{' '}
            <span className="text-xs font-normal text-[var(--color-text-muted)]">
              ({skillGapSummary.qualifiedMatches}/{skillGapSummary.totalOperations})
            </span>
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Minor Gaps</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
            {skillGapSummary.minorGaps}
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Training Required
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-orange-600 dark:text-orange-400 mt-0.5">
            {skillGapSummary.trainingRequiredCount}
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Reassignment Alerts
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
            {skillGapSummary.reassignmentRecommendedCount}
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Skill Shortages
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
            {skillGapSummary.totalShortageSlots}{' '}
            <span className="text-xs font-normal text-[var(--color-text-muted)]">slots</span>
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Avg Extra Ramp
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            +{skillGapSummary.avgExtraLearningDays.toFixed(1)}d
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Est. Day-1 Loss
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
            -{Math.round(skillGapSummary.estimatedDay1OutputLossPcs)}{' '}
            <span className="text-xs font-normal text-[var(--color-text-muted)]">pcs</span>
          </div>
        </div>
      </div>

      {/* Main Skill Gap Analysis Table Card */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)]">
              Skill Gap Analysis &amp; Training Needs — {bulletin.styleNo}
            </h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              Compares bulletin required skill levels against assigned operators and certified plant pool to highlight shortages, ramp extensions, and Day-1 output impact.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNavigateToSkillMatrix}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Skill Matrix</span>
            </button>
            <button
              type="button"
              onClick={onNavigateToAllocation}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer whitespace-nowrap"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Operator Allocation</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-slate-900 dark:bg-white text-white dark:text-slate-900 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="px-4 py-2.5 border-b border-[var(--color-border)] bg-[var(--color-surface-2)]/50 flex flex-wrap items-center gap-2.5 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search operation, machine, operator..."
              className="pl-8 pr-3 py-1.5 w-60 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={e =>
              setStatusFilter(
                e.target.value as 'All' | 'Alerts' | 'Shortage' | 'Unassigned' | 'Qualified'
              )
            }
            className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
          >
            <option value="All">All Operations ({skillGapSummary.totalOperations})</option>
            <option value="Alerts">
              Skill Gaps &amp; Alerts (
              {skillGapSummary.minorGaps +
                skillGapSummary.trainingRequiredCount +
                skillGapSummary.reassignmentRecommendedCount}
              )
            </option>
            <option value="Shortage">Pool Shortages Only</option>
            <option value="Unassigned">Unassigned ({skillGapSummary.unassignedOperations})</option>
            <option value="Qualified">Qualified ({skillGapSummary.qualifiedMatches})</option>
          </select>

          <select
            value={complexityFilter}
            onChange={e => setComplexityFilter(e.target.value as 'All' | OperationComplexity)}
            className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
          >
            <option value="All">All Complexities</option>
            <option value="Basic">Basic</option>
            <option value="Semi-Critical">Semi-Critical</option>
            <option value="Moderate">Moderate</option>
            <option value="Complex">Complex</option>
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2.5 px-3 w-10 text-center">#</th>
                <th className="py-2.5 px-3 min-w-[210px]">Operation &amp; Machine</th>
                <th className="py-2.5 px-3">Complexity / Quality</th>
                <th className="py-2.5 px-3 text-center">Req. Skill</th>
                <th className="py-2.5 px-3 min-w-[175px]">Assigned Operator</th>
                <th className="py-2.5 px-3 text-right">Pool / Req. Load</th>
                <th className="py-2.5 px-3 text-right">Ramp Days Impact</th>
                <th className="py-2.5 px-3 text-right">Day-1 Output Impact</th>
                <th className="py-2.5 px-3 min-w-[165px]">Gap Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {filteredRows.map(row => {
                const isAlert =
                  row.status === 'Reassignment Recommended' || row.status === 'Training Required';
                const hasScheduledTraining = styleTrainingRecords.some(
                  t =>
                    t.operationKey.trim().toUpperCase() ===
                      normalizeOperationKey(row.operationCode, row.operationTitle) &&
                    (!row.assignedOperator || t.operatorId === row.assignedOperator.id) &&
                    t.status !== 'Completed'
                );

                return (
                  <tr
                    key={row.rowId}
                    className={
                      row.status === 'Reassignment Recommended'
                        ? 'bg-rose-500/8'
                        : row.status === 'Training Required'
                        ? 'bg-orange-500/8'
                        : 'hover:bg-[var(--color-surface-2)]/50'
                    }
                  >
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[var(--color-text-muted)]">
                      {row.sequence}
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[var(--color-text)]">
                        {row.operationTitle}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--color-text-muted)]">
                        {row.operationCode} · {row.machineCode} · SMV {row.smv.toFixed(3)}
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[var(--color-text)]">{row.complexity}</div>
                      <div className="text-[11px] text-[var(--color-text-muted)]">
                        QC: {row.qualityCriticality}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-mono font-bold ${getSkillBadgeClasses(
                          row.requiredSkillLevel
                        )}`}
                      >
                        {row.requiredSkillLevel}
                      </span>
                    </td>

                    <td className="py-2.5 px-3">
                      {row.assignedOperator ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${getSkillBadgeClasses(
                                row.assignedOperatorLevel
                              )}`}
                            >
                              {row.assignedOperatorLevel || 'N/A'}
                            </span>
                            <span className="font-semibold text-[var(--color-text)]">
                              {row.assignedOperator.name}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[var(--color-text-muted)]">
                            {row.assignedOperator.operatorId} · Hist.{' '}
                            {row.assignedOperator.historicalEfficiencyPct}%
                            {row.assignedAssessmentStatus === 'Pending' && (
                              <span className="text-amber-600 dark:text-amber-400 font-sans ml-1">
                                (Pending IE Approval)
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[var(--color-text-muted)] italic">Unassigned</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div>
                        <span
                          className={
                            row.shortageCount > 0
                              ? 'text-rose-600 dark:text-rose-400 font-bold'
                              : 'text-[var(--color-text)] font-semibold'
                          }
                        >
                          {row.qualifiedOperatorsCount}
                        </span>{' '}
                        <span className="text-[var(--color-text-muted)]">
                          / {row.actualLoading.toFixed(1)}
                        </span>
                      </div>
                      {row.shortageCount > 0 && (
                        <div className="text-[10px] font-sans font-semibold text-rose-600 dark:text-rose-400">
                          Shortage: {row.shortageCount}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div>
                        {row.baseLearningDays}d →{' '}
                        <strong
                          className={
                            row.extraLearningDaysDueToGap > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {row.adjustedLearningDays}d
                        </strong>
                      </div>
                      {row.extraLearningDaysDueToGap > 0 && (
                        <div className="text-[10px] text-rose-600 dark:text-rose-400">
                          +{row.extraLearningDaysDueToGap}d delay
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div>
                        {Math.round(row.day1ExpectedPcs)}{' '}
                        <span className="text-[var(--color-text-muted)]">
                          / {Math.round(row.day1BaselinePcs)}
                        </span>
                      </div>
                      {row.day1OutputGapPcs >= 1 ? (
                        <div className="text-[10px] text-rose-600 dark:text-rose-400">
                          -{Math.round(row.day1OutputGapPcs)} pcs/d
                        </div>
                      ) : (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          On target
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5 font-semibold">
                        {row.status === 'Reassignment Recommended' ? (
                          <>
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                            <span className="text-rose-600 dark:text-rose-400">
                              Reassignment Rec.
                            </span>
                          </>
                        ) : row.status === 'Training Required' ? (
                          <>
                            <GraduationCap className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                            <span className="text-orange-600 dark:text-orange-400">
                              Training Required
                            </span>
                          </>
                        ) : row.status === 'Minor Gap' ? (
                          <span className="text-amber-600 dark:text-amber-400">
                            Minor Gap ({row.gapDelta})
                          </span>
                        ) : row.status === 'Unassigned' ? (
                          <span className="text-[var(--color-text-muted)]">Unassigned</span>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {row.status}
                            </span>
                          </>
                        )}
                      </div>
                      {hasScheduledTraining && (
                        <div className="text-[10px] text-blue-600 dark:text-blue-400 font-medium mt-0.5">
                          Training scheduled
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      {!readOnly && (isAlert || row.status === 'Minor Gap' || row.shortageCount > 0) && (
                        <button
                          type="button"
                          onClick={() => openScheduleTrainingModal(row)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold cursor-pointer"
                        >
                          <GraduationCap className="w-3 h-3" />
                          <span>Train</span>
                        </button>
                      )}
                      {row.status === 'Reassignment Recommended' && (
                        <button
                          type="button"
                          onClick={onNavigateToAllocation}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[var(--color-text)] font-medium cursor-pointer"
                        >
                          <span>Reassign</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-[var(--color-text-muted)]">
                    No operations match the active filter criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Scheduled Training Plans Linked to This Bulletin */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold text-[var(--color-text)]">
              Active Training &amp; Skill Upgrading Plans for {bulletin.styleNo}
            </h4>
            <p className="text-[11px] text-[var(--color-text-muted)]">
              Operators scheduled with L5 Expert/Trainers to close skill gaps on this bulletin's operations.
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs font-bold text-blue-600 dark:text-blue-400">
            {styleTrainingRecords.length} record{styleTrainingRecords.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2 px-3">Operator</th>
                <th className="py-2 px-3">Operation</th>
                <th className="py-2 px-3 text-center">Level Upgrade</th>
                <th className="py-2 px-3">Trainer</th>
                <th className="py-2 px-3">Schedule</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {styleTrainingRecords.map(tr => {
                const op = operators.find(o => o.id === tr.operatorId);
                return (
                  <tr key={tr.id}>
                    <td className="py-2 px-3 font-semibold text-[var(--color-text)]">
                      {op ? `${op.name} (${op.operatorId})` : tr.operatorId}
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-medium text-[var(--color-text)]">
                        {tr.operationTitle}
                      </span>
                      <span className="ml-1.5 font-mono text-[11px] text-[var(--color-text-muted)]">
                        {tr.operationKey}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${getSkillBadgeClasses(
                          tr.currentLevel
                        )}`}
                      >
                        {tr.currentLevel}
                      </span>
                      <span className="mx-1.5 text-[var(--color-text-muted)]">→</span>
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${getSkillBadgeClasses(
                          tr.targetLevel
                        )}`}
                      >
                        {tr.targetLevel}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-[var(--color-text)]">{tr.trainerName}</td>
                    <td className="py-2 px-3 font-mono tabular-nums text-[var(--color-text-muted)] whitespace-nowrap">
                      {tr.startDate} → {tr.expectedEndDate}
                    </td>
                    <td className="py-2 px-3 font-semibold text-blue-600 dark:text-blue-400">
                      {tr.status}
                    </td>
                    <td className="py-2 px-3 text-[var(--color-text-muted)]">
                      {tr.remarks || '—'}
                    </td>
                  </tr>
                );
              })}
              {styleTrainingRecords.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[var(--color-text-muted)]">
                    No training plans scheduled yet for this bulletin's operations. Use the <strong>Train</strong> button above on any skill-gap row.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Schedule Training Modal */}
      {trainingModalRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitTraining}
            className="w-full max-w-lg rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--color-text)]">
                  Schedule Skill Upgrading Training
                </h3>
                <p className="text-[var(--color-text-muted)] mt-0.5">
                  {trainingModalRow.operationCode} · {trainingModalRow.operationTitle} (Req:{' '}
                  <strong>{trainingModalRow.requiredSkillLevel}</strong>)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrainingModalRow(null)}
                className="p-1 rounded hover:bg-[var(--color-surface-2)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {trainError && (
              <div className="px-3 py-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400">
                {trainError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block font-medium text-[var(--color-text-muted)] mb-1">
                  Operator
                </label>
                <select
                  value={trainOperatorId}
                  onChange={e => {
                    const nextId = e.target.value;
                    setTrainOperatorId(nextId);
                    const cand = trainingModalRow.candidates.find(c => c.operator.id === nextId);
                    if (cand?.certifiedLevel) setTrainCurrentLevel(cand.certifiedLevel);
                  }}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  {activeOperators.map(op => (
                    <option key={op.id} value={op.id}>
                      {op.operatorId} — {op.name} ({op.sewingLine})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[var(--color-text-muted)] mb-1">
                    Current Skill Level
                  </label>
                  <select
                    value={trainCurrentLevel}
                    onChange={e => setTrainCurrentLevel(e.target.value as SkillLevel)}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[var(--color-text)]"
                  >
                    {SKILL_LEVELS.map(l => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[var(--color-text-muted)] mb-1">
                    Target Skill Level
                  </label>
                  <select
                    value={trainTargetLevel}
                    onChange={e => setTrainTargetLevel(e.target.value as SkillLevel)}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[var(--color-text)]"
                  >
                    {SKILL_LEVELS.map(l => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-[var(--color-text-muted)] mb-1">
                  Assigned Trainer (L5 Expert/Trainers suggested)
                </label>
                <input
                  type="text"
                  list="ie-l5-trainers-list"
                  value={trainTrainerName}
                  onChange={e => setTrainTrainerName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
                <datalist id="ie-l5-trainers-list">
                  {expertTrainers.map(tr => (
                    <option key={tr.id} value={`${tr.name} (${tr.operatorId})`} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[var(--color-text-muted)] mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={trainStartDate}
                    onChange={e => setTrainStartDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[var(--color-text-muted)] mb-1">
                    Expected Completion Date
                  </label>
                  <input
                    type="date"
                    value={trainEndDate}
                    onChange={e => setTrainEndDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[var(--color-text-muted)] mb-1">
                  Remarks
                </label>
                <input
                  type="text"
                  value={trainRemarks}
                  onChange={e => setTrainRemarks(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--color-border)]">
              <button
                type="button"
                onClick={() => setTrainingModalRow(null)}
                className="px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
              >
                Save Training Plan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
