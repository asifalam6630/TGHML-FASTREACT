import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  BehaviourRatingRule,
  GradeMarkingRule,
  ProcessLevelRule,
  QuarterId,
  SkillMatrixSettings
} from '../../../types/skillAssessment';
import { DEFAULT_SKILL_MATRIX_SETTINGS } from '../../../data/skillAssessmentSeed';
import { QUARTERS, round2 } from '../../../calc/skillAssessmentEngine';

interface SkillMatrixSettingsTabProps {
  settings: SkillMatrixSettings;
  currentUserName: string;
  onSaveSettings: (next: SkillMatrixSettings) => void;
}

export const SkillMatrixSettingsTab: React.FC<SkillMatrixSettingsTabProps> = ({
  settings,
  currentUserName,
  onSaveSettings
}) => {
  const [draft, setDraft] = useState<SkillMatrixSettings>(() =>
    JSON.parse(JSON.stringify(settings))
  );
  const [toast, setToast] = useState<string | null>(null);

  const weightTotal = round2(
    (Number(draft.weights.targetEfficiencyPct) || 0) +
      (Number(draft.weights.qualityAccuracyPct) || 0) +
      (Number(draft.weights.serviceLengthPct) || 0) +
      (Number(draft.weights.attendancePct) || 0) +
      (Number(draft.weights.behavioralPct) || 0)
  );
  const isWeightValid = Math.abs(weightTotal - 100) < 0.01;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleSave = () => {
    if (!isWeightValid) {
      showToast(`Criteria weights must total 100% (currently ${weightTotal}%).`);
      return;
    }
    onSaveSettings({
      ...draft,
      updatedBy: currentUserName,
      updatedAt: new Date().toISOString()
    });
    showToast('Saved Skill Matrix rules, weights, process grading, and grade marking criteria.');
  };

  const handleResetDefaults = () => {
    const fresh = JSON.parse(JSON.stringify(DEFAULT_SKILL_MATRIX_SETTINGS)) as SkillMatrixSettings;
    setDraft(fresh);
    onSaveSettings({
      ...fresh,
      updatedBy: currentUserName,
      updatedAt: new Date().toISOString()
    });
    showToast('Restored Turag V7 default rules (60% Efficiency, 20% Quality/DHU, 5% Service, 10% Attendance, 5% Behavioral).');
  };

  const updateProcessRule = (
    idx: number,
    field: keyof ProcessLevelRule,
    value: string | number
  ) => {
    setDraft(prev => ({
      ...prev,
      processLevelRules: prev.processLevelRules.map((r, i) =>
        i === idx ? { ...r, [field]: value } : r
      )
    }));
  };

  const updateGradeRule = (
    idx: number,
    field: keyof GradeMarkingRule,
    value: string | number
  ) => {
    setDraft(prev => ({
      ...prev,
      gradeMarkingRules: prev.gradeMarkingRules.map((r, i) =>
        i === idx ? { ...r, [field]: value } : r
      )
    }));
  };

  const updateBehaviourRule = (
    idx: number,
    field: keyof BehaviourRatingRule,
    value: string | number
  ) => {
    setDraft(prev => ({
      ...prev,
      behaviourRatingRules: (prev.behaviourRatingRules || []).map((r, i) =>
        i === idx ? { ...r, [field]: value } : r
      )
    }));
  };

  const addBehaviourRule = () => {
    setDraft(prev => ({
      ...prev,
      behaviourRatingRules: [
        ...(prev.behaviourRatingRules || []),
        {
          id: `beh-${Date.now()}`,
          rating: 'New Rating',
          marks: 1,
          guideline: ''
        }
      ]
    }));
  };

  const removeBehaviourRule = (idx: number) => {
    setDraft(prev => ({
      ...prev,
      behaviourRatingRules: (prev.behaviourRatingRules || []).filter((_, i) => i !== idx)
    }));
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Action Header */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--color-text)]">
            Skill Matrix Rules, Weighted Factors & Grade Marking Criteria
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!isWeightValid}
            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Save Settings
          </button>
        </div>
      </div>

      {/* 1. Criteria Weighted Factors */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
            Assessment Criteria Weighted Factors
          </h3>
          <div
            className={`text-xs font-mono font-semibold tabular-nums flex items-center gap-1.5 ${
              isWeightValid
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {!isWeightValid && <AlertTriangle className="w-3.5 h-3.5" />}
            Total Weight: {weightTotal}% / 100%
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Target Efficiency (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={draft.weights.targetEfficiencyPct}
              onChange={e =>
                setDraft({
                  ...draft,
                  weights: { ...draft.weights, targetEfficiencyPct: Number(e.target.value) || 0 }
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums font-semibold rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Quality Accuracy / DHU (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={draft.weights.qualityAccuracyPct}
              onChange={e =>
                setDraft({
                  ...draft,
                  weights: { ...draft.weights, qualityAccuracyPct: Number(e.target.value) || 0 }
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums font-semibold rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Service Length (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={draft.weights.serviceLengthPct}
              onChange={e =>
                setDraft({
                  ...draft,
                  weights: { ...draft.weights, serviceLengthPct: Number(e.target.value) || 0 }
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums font-semibold rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Attendance / Payroll (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={draft.weights.attendancePct}
              onChange={e =>
                setDraft({
                  ...draft,
                  weights: { ...draft.weights, attendancePct: Number(e.target.value) || 0 }
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums font-semibold rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Behavioral Review (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={draft.weights.behavioralPct}
              onChange={e =>
                setDraft({
                  ...draft,
                  weights: { ...draft.weights, behavioralPct: Number(e.target.value) || 0 }
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums font-semibold rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>
        </div>

        {/* General Evaluation Config */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--color-border)] text-xs">
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Standard Working Mins / Day
            </label>
            <input
              type="number"
              min={60}
              max={720}
              value={draft.defaultWorkingMinutesPerDay}
              onChange={e =>
                setDraft({
                  ...draft,
                  defaultWorkingMinutesPerDay: Number(e.target.value) || 480
                })
              }
              className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              DHU Quality Scoring Mode
            </label>
            <select
              value={draft.dhuScoringMode}
              onChange={e =>
                setDraft({
                  ...draft,
                  dhuScoringMode: e.target.value as 'bracket' | 'formula'
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            >
              <option value="bracket">DHU Bracket Table</option>
              <option value="formula">Linear Penalty Formula</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              4-Quarter Yearly Rating Mode
            </label>
            <select
              value={draft.yearlyAggregationMode}
              onChange={e =>
                setDraft({
                  ...draft,
                  yearlyAggregationMode: e.target.value as
                    | 'average_active_quarters'
                    | 'sum_divided_by_4'
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            >
              <option value="average_active_quarters">Average of Evaluated Quarters</option>
              <option value="sum_divided_by_4">4-Quarter Summation ÷ 4</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
              Quarter Cutoff Dates (MM-DD)
            </label>
            <div className="grid grid-cols-4 gap-1">
              {QUARTERS.map((q: QuarterId) => (
                <input
                  key={q}
                  type="text"
                  value={draft.quarterCutoffMonthDay[q]}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      quarterCutoffMonthDay: {
                        ...draft.quarterCutoffMonthDay,
                        [q]: e.target.value
                      }
                    })
                  }
                  title={`${q} cutoff MM-DD`}
                  className="px-1 py-1.5 text-[11px] text-center font-mono rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Process Level-wise Grading & Weighted Factors */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
          Process Level-Wise Grading & Process Weighted Factors
        </h3>
        <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
              <tr>
                <th className="text-left px-2.5 py-2 font-medium">Process Level</th>
                <th className="text-left px-2.5 py-2 font-medium">Code</th>
                <th className="text-right px-2.5 py-2 font-medium">Weight Factor</th>
                <th className="text-right px-2.5 py-2 font-medium">Min Skill %</th>
                <th className="text-right px-2.5 py-2 font-medium">Benchmark Eff %</th>
                <th className="text-right px-2.5 py-2 font-medium">Max DHU %</th>
                <th className="text-right px-2.5 py-2 font-medium">Grade Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {draft.processLevelRules.map((rule, idx) => (
                <tr key={rule.level}>
                  <td className="px-2.5 py-1.5 font-medium text-[var(--color-text)]">
                    {rule.level}
                  </td>
                  <td className="px-2.5 py-1.5">
                    <input
                      type="text"
                      value={rule.shortCode}
                      onChange={e => updateProcessRule(idx, 'shortCode', e.target.value)}
                      className="w-24 px-2 py-1 font-mono rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    <input
                      type="number"
                      step="0.05"
                      value={rule.weightFactor}
                      onChange={e =>
                        updateProcessRule(idx, 'weightFactor', Number(e.target.value) || 1)
                      }
                      className="w-20 px-2 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    <input
                      type="number"
                      value={rule.minSkillPct}
                      onChange={e =>
                        updateProcessRule(idx, 'minSkillPct', Number(e.target.value) || 70)
                      }
                      className="w-20 px-2 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    <input
                      type="number"
                      value={rule.targetEfficiencyPct}
                      onChange={e =>
                        updateProcessRule(idx, 'targetEfficiencyPct', Number(e.target.value) || 75)
                      }
                      className="w-20 px-2 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    <input
                      type="number"
                      step="0.5"
                      value={rule.maxAllowedDhuPct}
                      onChange={e =>
                        updateProcessRule(idx, 'maxAllowedDhuPct', Number(e.target.value) || 3)
                      }
                      className="w-20 px-2 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    <input
                      type="number"
                      value={rule.gradePoints}
                      onChange={e =>
                        updateProcessRule(idx, 'gradePoints', Number(e.target.value) || 70)
                      }
                      className="w-20 px-2 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Grade-Wise Marking Criteria */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
          Grade-Wise Marking Criteria & Promotion Eligibility
        </h3>
        <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
              <tr>
                <th className="text-left px-2.5 py-2 font-medium">Grade</th>
                <th className="text-right px-2 py-2 font-medium">Min Score</th>
                <th className="text-right px-2 py-2 font-medium">Min Eff %</th>
                <th className="text-right px-2 py-2 font-medium">Max DHU %</th>
                <th className="text-right px-2 py-2 font-medium">Min Procs</th>
                <th className="text-right px-2 py-2 font-medium">Min Crit</th>
                <th className="text-left px-2.5 py-2 font-medium">Eligible Designation</th>
                <th className="text-left px-2.5 py-2 font-medium">Auto Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {draft.gradeMarkingRules.map((rule, idx) => (
                <tr key={rule.grade}>
                  <td className="px-2.5 py-1.5 font-mono font-bold text-[var(--color-text)] whitespace-nowrap">
                    Grade {rule.grade}
                  </td>
                  <td className="px-1.5 py-1.5 text-right">
                    <input
                      type="number"
                      value={rule.minScore}
                      onChange={e => updateGradeRule(idx, 'minScore', Number(e.target.value) || 0)}
                      className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-1.5 py-1.5 text-right">
                    <input
                      type="number"
                      value={rule.minEfficiencyPct}
                      onChange={e =>
                        updateGradeRule(idx, 'minEfficiencyPct', Number(e.target.value) || 0)
                      }
                      className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-1.5 py-1.5 text-right">
                    <input
                      type="number"
                      step="0.5"
                      value={rule.maxDhuPct}
                      onChange={e =>
                        updateGradeRule(idx, 'maxDhuPct', Number(e.target.value) || 0)
                      }
                      className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-1.5 py-1.5 text-right">
                    <input
                      type="number"
                      value={rule.minProcessCount}
                      onChange={e =>
                        updateGradeRule(idx, 'minProcessCount', Number(e.target.value) || 0)
                      }
                      className="w-14 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-1.5 py-1.5 text-right">
                    <input
                      type="number"
                      value={rule.minCriticalProcessCount}
                      onChange={e =>
                        updateGradeRule(
                          idx,
                          'minCriticalProcessCount',
                          Number(e.target.value) || 0
                        )
                      }
                      className="w-14 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      value={rule.eligibleDesignation}
                      onChange={e =>
                        updateGradeRule(idx, 'eligibleDesignation', e.target.value)
                      }
                      className="w-48 px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      value={rule.recommendation}
                      onChange={e => updateGradeRule(idx, 'recommendation', e.target.value)}
                      className="w-60 px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Service Length, DHU & Attendance Scoring Brackets */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Service Length */}
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
            Service Length Brackets (Auto from Join Date)
          </h3>
          <div className="divide-y divide-[var(--color-border)] text-xs">
            {draft.serviceBrackets.map((b, idx) => (
              <div key={b.id} className="flex items-center justify-between py-1.5 gap-2">
                <span className="text-[var(--color-text)]">{b.label}</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={b.scorePct}
                    onChange={e =>
                      setDraft({
                        ...draft,
                        serviceBrackets: draft.serviceBrackets.map((item, i) =>
                          i === idx ? { ...item, scorePct: Number(e.target.value) || 0 } : item
                        )
                      })
                    }
                    className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                  <span className="text-[var(--color-text-muted)]">%</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* DHU Quality Accuracy */}
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
            DHU / DGU to Quality Accuracy %
          </h3>
          <div className="divide-y divide-[var(--color-border)] text-xs">
            {draft.dhuBrackets.map((b, idx) => (
              <div key={b.id} className="flex items-center justify-between py-1.5 gap-2">
                <span className="text-[var(--color-text)]">{b.label}</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={b.qualityAccuracyPct}
                    onChange={e =>
                      setDraft({
                        ...draft,
                        dhuBrackets: draft.dhuBrackets.map((item, i) =>
                          i === idx
                            ? { ...item, qualityAccuracyPct: Number(e.target.value) || 0 }
                            : item
                        )
                      })
                    }
                    className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                  <span className="text-[var(--color-text-muted)]">%</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Attendance Brackets */}
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
            Payroll Attendance Scoring Brackets
          </h3>
          <div className="divide-y divide-[var(--color-border)] text-xs">
            {draft.attendanceBrackets.map((b, idx) => (
              <div key={b.id} className="flex items-center justify-between py-1.5 gap-2">
                <span className="text-[var(--color-text)]">{b.label}</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={b.scorePct}
                    onChange={e =>
                      setDraft({
                        ...draft,
                        attendanceBrackets: draft.attendanceBrackets.map((item, i) =>
                          i === idx ? { ...item, scorePct: Number(e.target.value) || 0 } : item
                        )
                      })
                    }
                    className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                  <span className="text-[var(--color-text-muted)]">%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. C5 MARKS - Behaviour (max 5) Selection Rules */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text)]">
              C5 Marks – Behaviour (Max {draft.behaviourMaxMarks || 5})
            </h3>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[var(--color-text-muted)]">Max Marks:</span>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.behaviourMaxMarks ?? 5}
                onChange={e =>
                  setDraft({
                    ...draft,
                    behaviourMaxMarks: Math.max(1, Number(e.target.value) || 5)
                  })
                }
                className="w-14 px-1.5 py-0.5 text-right font-mono tabular-nums rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={addBehaviourRule}
            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Rating Tier
          </button>
        </div>

        <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
              <tr>
                <th className="text-left px-3 py-2 font-medium w-44">Rating</th>
                <th className="text-right px-3 py-2 font-medium w-28">Marks</th>
                <th className="text-right px-3 py-2 font-medium w-28">Score %</th>
                <th className="text-left px-3 py-2 font-medium">Guideline</th>
                <th className="text-center px-2 py-2 font-medium w-12">Del</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {(draft.behaviourRatingRules || []).map((rule, idx) => {
                const maxM = Math.max(1, Number(draft.behaviourMaxMarks) || 5);
                const pct = round2((rule.marks / maxM) * 100);
                return (
                  <tr key={rule.id}>
                    <td className="px-2.5 py-1.5">
                      <input
                        type="text"
                        value={rule.rating}
                        onChange={e => updateBehaviourRule(idx, 'rating', e.target.value)}
                        className="w-full px-2 py-1 font-medium rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                      />
                    </td>
                    <td className="px-2.5 py-1.5 text-right">
                      <input
                        type="number"
                        min={0}
                        max={maxM}
                        step="0.5"
                        value={rule.marks}
                        onChange={e =>
                          updateBehaviourRule(idx, 'marks', Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-20 px-2 py-1 text-right font-mono tabular-nums font-semibold rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                      {pct.toFixed(0)}%
                    </td>
                    <td className="px-2.5 py-1.5">
                      <input
                        type="text"
                        value={rule.guideline}
                        onChange={e => updateBehaviourRule(idx, 'guideline', e.target.value)}
                        className="w-full px-2 py-1 italic rounded border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        disabled={(draft.behaviourRatingRules || []).length <= 1}
                        onClick={() => removeBehaviourRule(idx)}
                        className="p-1 text-[var(--color-text-muted)] hover:text-red-500 disabled:opacity-30 rounded"
                        title="Remove tier"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
