import React, { useMemo, useState } from 'react';
import {
  LearningCurveConfig,
  LearningModelType,
  LearningProfile,
  OperationBulletin,
  SkillAdjustmentRule
} from '../../types/ieCad';
import {
  calculateDailyOutputPcs,
  calculateLearningEfficiencyPct
} from '../../calc/learningCurve';
import { DEFAULT_LEARNING_CURVE_CONFIG } from '../../data/ieSkillSeedData';
import { Sliders, RotateCcw, Calculator, CheckCircle2 } from 'lucide-react';

interface LearningCurveConfigTabProps {
  config: LearningCurveConfig;
  activeBulletin: OperationBulletin | null;
  readOnly: boolean;
  onUpdateConfig: (next: LearningCurveConfig) => void;
  onApplyProfilesToBulletin: () => void;
}

export const LearningCurveConfigTab: React.FC<LearningCurveConfigTabProps> = ({
  config,
  activeBulletin,
  readOnly,
  onUpdateConfig,
  onApplyProfilesToBulletin
}) => {
  // Interactive Formula Sandbox (pre-loaded with the prompt's Section 7 verification example: 40 MP, 480 min, 12 SMV, 40% E0 -> 640 pcs)
  const [simManpower, setSimManpower] = useState(40);
  const [simMinutes, setSimMinutes] = useState(480);
  const [simSmv, setSimSmv] = useState(12);
  const [simE0, setSimE0] = useState(40);
  const [simEt, setSimEt] = useState(75);
  const [simDuration, setSimDuration] = useState(8);
  const [simModel, setSimModel] = useState<LearningModelType>(config.defaultModelType);
  const [appliedBanner, setAppliedBanner] = useState(false);

  const simPreviewDays = useMemo(() => {
    const horizon = Math.max(simDuration + 2, 1);
    const out = [];
    for (let d = 1; d <= Math.min(horizon, 15); d++) {
      const eff = calculateLearningEfficiencyPct({
        day: d,
        initialEfficiencyPct: simE0,
        targetEfficiencyPct: simEt,
        learningDurationDays: simDuration,
        modelType: simModel,
        nonLinearExponent: 0.68
      });
      const pcs = calculateDailyOutputPcs({
        manpower: simManpower,
        workingMinutes: simMinutes,
        efficiencyPct: eff,
        styleSmv: simSmv
      });
      out.push({ day: d, eff, pcs });
    }
    return out;
  }, [simManpower, simMinutes, simSmv, simE0, simEt, simDuration, simModel]);

  const updateProfile = (id: string, patch: Partial<LearningProfile>) => {
    onUpdateConfig({
      ...config,
      profiles: config.profiles.map(p => (p.id === id ? { ...p, ...patch } : p))
    });
  };

  const updateRule = (id: string, patch: Partial<SkillAdjustmentRule>) => {
    onUpdateConfig({
      ...config,
      skillAdjustmentRules: config.skillAdjustmentRules.map(r =>
        r.id === id ? { ...r, ...patch } : r
      )
    });
  };

  return (
    <div className="space-y-5">
      {/* Global Engine & Line Learning Defaults */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-sm font-bold text-[var(--color-text)]">
                Learning Curve Engine Configuration
              </h3>
              <p className="text-xs text-[var(--color-text-muted)]">
                Baseline model: E(d) = E0 + (Et − E0) × MIN((d − 1) / (D − 1), 1) with D = 1 guard and historical calibration
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {activeBulletin && !readOnly && (
              <button
                type="button"
                onClick={() => {
                  onApplyProfilesToBulletin();
                  setAppliedBanner(true);
                  setTimeout(() => setAppliedBanner(false), 3000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Apply Complexity Profiles to {activeBulletin.styleNo}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onUpdateConfig(DEFAULT_LEARNING_CURVE_CONFIG)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Defaults</span>
            </button>
          </div>
        </div>

        {appliedBanner && (
          <div className="px-3 py-2 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">
            Updated learning durations, initial efficiency, and target efficiency on all operations in {activeBulletin?.styleNo} from the configured complexity profiles.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <label className="block lg:col-span-2">
            <span className="block text-[var(--color-text-muted)] mb-1">Baseline Learning Model</span>
            <select
              value={config.defaultModelType}
              onChange={e =>
                onUpdateConfig({ ...config, defaultModelType: e.target.value as LearningModelType })
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
            >
              <option value="linear">Linear Ramp — E0 + (Et - E0) × MIN((d-1)/(D-1), 1)</option>
              <option value="exponential">Nonlinear / Power Learning Curve</option>
              <option value="historical_calibrated">Historical-Performance Calibrated</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Working Min / Day</span>
            <input
              type="number"
              min={60}
              max={1440}
              step={30}
              value={config.workingMinutesPerDay}
              onChange={e =>
                onUpdateConfig({
                  ...config,
                  workingMinutesPerDay: Math.max(60, Number(e.target.value) || 480)
                })
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
            />
          </label>

          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Line Initial Eff (E0 %)</span>
            <input
              type="number"
              min={10}
              max={100}
              value={config.lineInitialEfficiencyPct}
              onChange={e =>
                onUpdateConfig({
                  ...config,
                  lineInitialEfficiencyPct: Math.max(10, Math.min(100, Number(e.target.value) || 40))
                })
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
            />
          </label>

          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Line Target Eff (Et %)</span>
            <input
              type="number"
              min={20}
              max={120}
              value={config.lineTargetEfficiencyPct}
              onChange={e =>
                onUpdateConfig({
                  ...config,
                  lineTargetEfficiencyPct: Math.max(20, Math.min(120, Number(e.target.value) || 75))
                })
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
            />
          </label>

          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Line Learning Days (D)</span>
            <input
              type="number"
              min={1}
              max={30}
              value={config.lineLearningDurationDays}
              onChange={e =>
                onUpdateConfig({
                  ...config,
                  lineLearningDurationDays: Math.max(1, Math.min(30, Number(e.target.value) || 8))
                })
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs pt-2 border-t border-[var(--color-border)]">
          <span className="text-[var(--color-text-muted)] font-medium">
            Historical Performance Calibration Weight:
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={config.historicalCalibrationWeight}
            onChange={e =>
              onUpdateConfig({
                ...config,
                historicalCalibrationWeight: Number(e.target.value)
              })
            }
            className="w-40 accent-blue-600"
          />
          <span className="font-mono font-bold text-[var(--color-text)]">
            {Math.round(config.historicalCalibrationWeight * 100)}%
          </span>
          <span className="text-[11px] text-[var(--color-text-muted)]">
            (Blends operator's actual historical efficiency with certified skill so skill level alone never blindly guarantees output)
          </span>
        </div>
      </div>

      {/* Complexity-Wise Operation Learning Profiles */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-bold text-[var(--color-text)]">
            Operation Complexity Learning Profiles
          </h3>
          <p className="text-xs text-[var(--color-text-muted)]">
            Configure E0, Et, and Learning Duration (D) for Basic, Semi-Critical, Moderate, and Complex operations
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2.5 px-3">Complexity</th>
                <th className="py-2.5 px-3">Model</th>
                <th className="py-2.5 px-3 text-right">Initial Eff E0 (%)</th>
                <th className="py-2.5 px-3 text-right">Target Eff Et (%)</th>
                <th className="py-2.5 px-3 text-right">Duration D (Days)</th>
                <th className="py-2.5 px-3 text-right">Power Exponent</th>
                <th className="py-2.5 px-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {config.profiles.map(p => (
                <tr key={p.id}>
                  <td className="py-2 px-3 font-bold text-[var(--color-text)]">{p.complexity}</td>
                  <td className="py-2 px-3">
                    <select
                      value={p.modelType}
                      onChange={e =>
                        updateProfile(p.id, { modelType: e.target.value as LearningModelType })
                      }
                      className="px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-xs"
                    >
                      <option value="linear">Linear</option>
                      <option value="exponential">Nonlinear</option>
                      <option value="historical_calibrated">Historical-Calibrated</option>
                    </select>
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={p.initialEfficiencyPct}
                      onChange={e =>
                        updateProfile(p.id, {
                          initialEfficiencyPct: Math.max(10, Number(e.target.value) || 40)
                        })
                      }
                      className="w-20 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={20}
                      max={120}
                      value={p.targetEfficiencyPct}
                      onChange={e =>
                        updateProfile(p.id, {
                          targetEfficiencyPct: Math.max(20, Number(e.target.value) || 75)
                        })
                      }
                      className="w-20 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={p.learningDurationDays}
                      onChange={e =>
                        updateProfile(p.id, {
                          learningDurationDays: Math.max(1, Number(e.target.value) || 1)
                        })
                      }
                      className="w-20 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right font-bold"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      step={0.05}
                      min={0.2}
                      max={2.0}
                      value={p.nonLinearExponent}
                      onChange={e =>
                        updateProfile(p.id, {
                          nonLinearExponent: Math.max(0.2, Number(e.target.value) || 0.7)
                        })
                      }
                      className="w-20 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
                    />
                  </td>
                  <td className="py-2 px-3 text-[var(--color-text-muted)]">{p.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Operator Skill-Gap Adjustment Rules (Section 6) */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)]">
          <h3 className="text-sm font-bold text-[var(--color-text)]">
            Operator-Wise Skill Adjustment Rules
          </h3>
          <p className="text-xs text-[var(--color-text-muted)]">
            Defines how operator skill gap (Operator Level − Required Skill Level) adjusts expected learning duration, initial efficiency, and training/reassignment alerts
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2.5 px-3">Skill Gap Delta</th>
                <th className="py-2.5 px-3">Rule Description</th>
                <th className="py-2.5 px-3 text-right">Duration Multiplier</th>
                <th className="py-2.5 px-3 text-right">Initial Eff Δ (%)</th>
                <th className="py-2.5 px-3 text-center">Flag Training</th>
                <th className="py-2.5 px-3 text-center">Recommend Reassign</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {config.skillAdjustmentRules.map(rule => (
                <tr key={rule.id}>
                  <td className="py-2 px-3 font-mono font-bold">
                    {rule.gapDelta > 0 ? `+${rule.gapDelta}` : rule.gapDelta}
                  </td>
                  <td className="py-2 px-3">{rule.label}</td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      step={0.05}
                      min={0.3}
                      max={3.0}
                      value={rule.durationMultiplier}
                      onChange={e =>
                        updateRule(rule.id, {
                          durationMultiplier: Math.max(0.3, Number(e.target.value) || 1)
                        })
                      }
                      className="w-20 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      step={1}
                      min={-40}
                      max={40}
                      value={rule.initialEffDeltaPct}
                      onChange={e =>
                        updateRule(rule.id, { initialEffDeltaPct: Number(e.target.value) || 0 })
                      }
                      className="w-20 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
                    />
                  </td>
                  <td className="py-2 px-3 text-center">
                    <input
                      type="checkbox"
                      checked={rule.flagForTraining}
                      onChange={e => updateRule(rule.id, { flagForTraining: e.target.checked })}
                      className="accent-amber-600 cursor-pointer"
                    />
                  </td>
                  <td className="py-2 px-3 text-center">
                    <input
                      type="checkbox"
                      checked={rule.recommendReassignment}
                      onChange={e =>
                        updateRule(rule.id, { recommendReassignment: e.target.checked })
                      }
                      className="accent-rose-600 cursor-pointer"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Formula Verification Sandbox (Validates 40 MP × 480 min × 40% / 12 SMV = 640 pcs & D=1 guard) */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)]">
              Formula Verification &amp; Daily Output Simulator
            </h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              Daily Output = (Manpower × Working Minutes × Planned Efficiency) / Style SMV · Default inputs verify 40 × 480 × 40% / 12 = 640 pcs on Day 1
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Manpower</span>
            <input
              type="number"
              min={1}
              value={simManpower}
              onChange={e => setSimManpower(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-right"
            />
          </label>
          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Working Min</span>
            <input
              type="number"
              min={60}
              value={simMinutes}
              onChange={e => setSimMinutes(Math.max(60, Number(e.target.value) || 480))}
              className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-right"
            />
          </label>
          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Style SMV</span>
            <input
              type="number"
              step={0.1}
              min={0.1}
              value={simSmv}
              onChange={e => setSimSmv(Math.max(0.1, Number(e.target.value) || 1))}
              className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-right"
            />
          </label>
          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">E0 (%)</span>
            <input
              type="number"
              min={5}
              max={100}
              value={simE0}
              onChange={e => setSimE0(Math.max(5, Number(e.target.value) || 40))}
              className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-right"
            />
          </label>
          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Et (%)</span>
            <input
              type="number"
              min={10}
              max={120}
              value={simEt}
              onChange={e => setSimEt(Math.max(10, Number(e.target.value) || 75))}
              className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-right"
            />
          </label>
          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Duration D</span>
            <input
              type="number"
              min={1}
              max={25}
              value={simDuration}
              onChange={e => setSimDuration(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-right"
            />
          </label>
          <label className="block">
            <span className="block text-[var(--color-text-muted)] mb-1">Model</span>
            <select
              value={simModel}
              onChange={e => setSimModel(e.target.value as LearningModelType)}
              className="w-full px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)]"
            >
              <option value="linear">Linear</option>
              <option value="exponential">Nonlinear</option>
            </select>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse font-mono tabular-nums">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-sans font-semibold">
                <th className="py-1.5 px-2.5">Metric</th>
                {simPreviewDays.map(pt => (
                  <th key={pt.day} className="py-1.5 px-2 text-right">D{pt.day}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              <tr>
                <td className="py-1.5 px-2.5 font-sans font-medium text-[var(--color-text-muted)]">Planned Eff %</td>
                {simPreviewDays.map(pt => (
                  <td key={pt.day} className="py-1.5 px-2 text-right font-semibold">
                    {pt.eff.toFixed(1)}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-1.5 px-2.5 font-sans font-medium text-[var(--color-text-muted)]">Expected Output (pcs)</td>
                {simPreviewDays.map(pt => (
                  <td key={pt.day} className="py-1.5 px-2 text-right font-bold text-blue-600 dark:text-blue-400">
                    {Math.round(pt.pcs).toLocaleString()}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
