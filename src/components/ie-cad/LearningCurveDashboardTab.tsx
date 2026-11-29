import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  DailyProductionEntry,
  OperationBulletin,
  OperationDayActual,
  TrainingRecord
} from '../../types/ieCad';
import { OBCalculationResult } from '../../calc/ob';
import {
  LineLearningCurveResult,
  OperationLearningSeries,
  StyleSkillGapSummary,
  calculateLineActualEfficiencyPct,
  normalizeOperationKey
} from '../../calc/learningCurve';
import { getSkillBadgeClasses } from './OperatorSkillMatrixTab';
import {
  CalendarCheck2,
  Download,
  GraduationCap,
  Plus,
  Sliders,
  Trash2,
  TrendingUp,
  UserCheck
} from 'lucide-react';

interface LearningCurveDashboardTabProps {
  bulletin: OperationBulletin;
  obResult: OBCalculationResult;
  skillGapSummary: StyleSkillGapSummary;
  lineForecast: LineLearningCurveResult;
  opLearningSeries: OperationLearningSeries[];
  dailyLogs: DailyProductionEntry[];
  trainingHistory: TrainingRecord[];
  readOnly: boolean;
  onLogDailyProduction: (entry: {
    dayNumber: number;
    date: string;
    manpower: number;
    workingMinutes: number;
    actualOutputPcs: number;
    operationActuals?: Record<string, OperationDayActual>;
    remarks?: string;
  }) => void;
  onDeleteDailyLog: (logId: string) => void;
  onNavigateTab: (tab: 'skill_matrix' | 'skill_gap' | 'allocation' | 'lc_config') => void;
}

const OP_STROKE_COLORS = [
  '#2563eb', // blue-600
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#e11d48', // rose-600
  '#8b5cf6', // violet-500
  '#0891b2' // cyan-600
];

export const LearningCurveDashboardTab: React.FC<LearningCurveDashboardTabProps> = ({
  bulletin,
  obResult,
  skillGapSummary,
  lineForecast,
  opLearningSeries,
  dailyLogs,
  trainingHistory,
  readOnly,
  onLogDailyProduction,
  onDeleteDailyLog,
  onNavigateTab
}) => {
  const bulletinLogs = useMemo(
    () =>
      dailyLogs
        .filter(l => l.bulletinId === bulletin.id)
        .sort((a, b) => a.dayNumber - b.dayNumber),
    [dailyLogs, bulletin.id]
  );

  // Interactive hover index on Line-wise Learning Curve chart
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  // Selected operations for Operation-wise Learning Curve chart (separate from line curve)
  const [selectedOpRowIds, setSelectedOpRowIds] = useState<string[]>(() =>
    opLearningSeries.slice(0, 4).map(s => s.rowId)
  );

  const effectiveSelectedOpIds = useMemo(() => {
    const valid = selectedOpRowIds.filter(id => opLearningSeries.some(s => s.rowId === id));
    if (valid.length > 0) return valid;
    return opLearningSeries.slice(0, 4).map(s => s.rowId);
  }, [selectedOpRowIds, opLearningSeries]);

  // Inline Daily Production Log Form
  const nextSuggestedDay = lineForecast.latestActualDay + 1;
  const nextSuggestedDate =
    lineForecast.days.find(d => d.day === nextSuggestedDay)?.date ||
    new Date().toISOString().slice(0, 10);

  const [showLogForm, setShowLogForm] = useState(false);
  const [logDayNumber, setLogDayNumber] = useState(nextSuggestedDay);
  const [logDate, setLogDate] = useState(nextSuggestedDate);
  const [logManpower, setLogManpower] = useState(Math.round(lineForecast.plannedManpower));
  const [logMinutes, setLogMinutes] = useState(lineForecast.workingMinutesPerDay);
  const [logActualOutput, setLogActualOutput] = useState(() => {
    const pt = lineForecast.days.find(d => d.day === nextSuggestedDay);
    return pt ? Math.round(pt.calibratedOutputPcs) : 800;
  });
  const [logRemarks, setLogRemarks] = useState('');
  const [showOpActualInputs, setShowOpActualInputs] = useState(false);
  const [opActualInputs, setOpActualInputs] = useState<Record<string, string>>({});

  const openLogForm = () => {
    const nextDay = lineForecast.latestActualDay + 1;
    const pt = lineForecast.days.find(d => d.day === nextDay);
    setLogDayNumber(nextDay);
    setLogDate(pt?.date || new Date().toISOString().slice(0, 10));
    setLogManpower(Math.round(lineForecast.plannedManpower));
    setLogMinutes(lineForecast.workingMinutesPerDay);
    setLogActualOutput(pt ? Math.round(pt.calibratedOutputPcs) : 800);
    setLogRemarks('');
    setOpActualInputs({});
    setShowLogForm(true);
  };

  const previewActualLineEff = useMemo(
    () =>
      calculateLineActualEfficiencyPct({
        actualOutputPcs: logActualOutput,
        styleSmv: lineForecast.styleSmv,
        manpower: logManpower,
        workingMinutes: logMinutes
      }),
    [logActualOutput, lineForecast.styleSmv, logManpower, logMinutes]
  );

  const handleSubmitDailyLog = (e: React.FormEvent) => {
    e.preventDefault();
    const operationActuals: Record<string, OperationDayActual> = {};
    Object.entries(opActualInputs).forEach(([rowId, val]) => {
      const num = Number(val);
      if (val.trim() !== '' && Number.isFinite(num) && num > 0) {
        const opRow = skillGapSummary.rows.find(r => r.rowId === rowId);
        operationActuals[rowId] = {
          actualEfficiencyPct: num,
          actualOutputPcs: logActualOutput,
          operatorId: opRow?.assignedOperator?.id
        };
      }
    });

    onLogDailyProduction({
      dayNumber: Math.max(1, Math.round(logDayNumber)),
      date: logDate,
      manpower: Math.max(1, logManpower),
      workingMinutes: Math.max(60, logMinutes),
      actualOutputPcs: Math.max(0, Math.round(logActualOutput)),
      operationActuals: Object.keys(operationActuals).length > 0 ? operationActuals : undefined,
      remarks: logRemarks.trim() || undefined
    });
    setShowLogForm(false);
  };

  const toggleOpSeries = (rowId: string) => {
    setSelectedOpRowIds(prev => {
      const base = prev.length > 0 ? prev : effectiveSelectedOpIds;
      if (base.includes(rowId)) {
        return base.length > 1 ? base.filter(id => id !== rowId) : base;
      }
      if (base.length >= 6) {
        return [...base.slice(1), rowId];
      }
      return [...base, rowId];
    });
  };

  const handleExportForecastExcel = () => {
    const rows = lineForecast.days.map(d => ({
      Day: `Day ${d.day}`,
      Date: d.date,
      Manpower: d.manpower,
      'Working Minutes': d.workingMinutes,
      'Style SMV': Number(lineForecast.styleSmv.toFixed(3)),
      'Planned Eff (%)': Number(d.plannedEfficiencyPct.toFixed(1)),
      'Adaptive Forecast Eff (%)': Number(d.forecastEfficiencyPct.toFixed(1)),
      'Expected Output (Pcs)': Math.round(d.expectedOutputPcs),
      'Calibrated Output (Pcs)': Math.round(d.calibratedOutputPcs),
      'Actual Eff (%)': d.actualEfficiencyPct !== null ? Number(d.actualEfficiencyPct.toFixed(1)) : '',
      'Actual Output (Pcs)': d.actualOutputPcs !== null ? Math.round(d.actualOutputPcs) : '',
      'Eff Variance (%)':
        d.efficiencyVariancePct !== null ? Number(d.efficiencyVariancePct.toFixed(1)) : '',
      'Output Variance (Pcs)':
        d.outputVariancePcs !== null ? Math.round(d.outputVariancePcs) : '',
      Type: d.isHistorical ? 'Historical Actual' : 'Forecast'
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Line Learning Forecast');
    XLSX.writeFile(wb, `Learning_Curve_Forecast_${bulletin.styleNo.replace(/\s+/g, '_')}.xlsx`);
  };

  // --- SVG Geometry for Line-wise Learning Curve Chart (C & D) ---
  const chartW = 760;
  const chartH = 250;
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const yMaxLine = Math.max(
    100,
    Math.ceil(
      Math.max(
        lineForecast.lineTargetEfficiencyPct,
        ...lineForecast.days.map(d =>
          Math.max(d.plannedEfficiencyPct, d.forecastEfficiencyPct, d.actualEfficiencyPct ?? 0)
        )
      ) / 10
    ) * 10
  );

  const xPosLine = (idx: number) =>
    lineForecast.days.length <= 1
      ? padL + innerW / 2
      : padL + (idx / (lineForecast.days.length - 1)) * innerW;
  const yPosLine = (val: number) => padT + innerH - (Math.max(0, val) / yMaxLine) * innerH;

  const plannedPath = lineForecast.days
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xPosLine(i).toFixed(1)} ${yPosLine(d.plannedEfficiencyPct).toFixed(1)}`)
    .join(' ');

  const forecastPath = lineForecast.days
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xPosLine(i).toFixed(1)} ${yPosLine(d.forecastEfficiencyPct).toFixed(1)}`)
    .join(' ');

  const actualPoints = lineForecast.days
    .map((d, i) => (d.actualEfficiencyPct !== null ? { idx: i, d, eff: d.actualEfficiencyPct } : null))
    .filter((p): p is NonNullable<typeof p> => p !== null);

  const actualPath = actualPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPosLine(p.idx).toFixed(1)} ${yPosLine(p.eff).toFixed(1)}`)
    .join(' ');

  const hoveredDay = hoveredDayIdx !== null ? lineForecast.days[hoveredDayIdx] : null;

  // --- SVG Geometry for Operation-wise Learning Curve Chart (A) ---
  const visibleOpSeries = useMemo(
    () => opLearningSeries.filter(s => effectiveSelectedOpIds.includes(s.rowId)),
    [opLearningSeries, effectiveSelectedOpIds]
  );

  const opHorizonLen = visibleOpSeries[0]?.points.length || 1;
  const xPosOp = (idx: number) =>
    opHorizonLen <= 1 ? padL + innerW / 2 : padL + (idx / (opHorizonLen - 1)) * innerW;

  // Style-related active trainings
  const styleTrainingRecords = useMemo(() => {
    const styleOpKeys = new Set(
      bulletin.operations.map(o => normalizeOperationKey(o.customId, o.operationDescription))
    );
    return trainingHistory.filter(t => styleOpKeys.has(t.operationKey.trim().toUpperCase()));
  }, [bulletin.operations, trainingHistory]);

  // Latest per-operation logged actual efficiency map
  const latestOpActualMap = useMemo(() => {
    const map = new Map<string, { day: number; eff: number }>();
    bulletinLogs.forEach(log => {
      if (!log.operationActuals) return;
      Object.entries(log.operationActuals).forEach(([rowId, act]) => {
        map.set(rowId, { day: log.dayNumber, eff: act.actualEfficiencyPct });
      });
    });
    return map;
  }, [bulletinLogs]);

  return (
    <div className="space-y-4">
      {/* Top KPI Strip (Includes Section 12-G: Expected Target Achievement / Stabilization Date) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Line Ramp Profile ({lineForecast.lineNumber})
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {lineForecast.lineInitialEfficiencyPct}% → {lineForecast.lineTargetEfficiencyPct}%
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)]">
            Effective Ramp: <strong className="font-mono">{lineForecast.effectiveLearningDurationDays}d</strong>{' '}
            · SMV {lineForecast.styleSmv.toFixed(2)}
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Latest Actual Line Eff
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {lineForecast.latestActualEfficiencyPct !== null
              ? `${lineForecast.latestActualEfficiencyPct.toFixed(1)}%`
              : 'Not Logged'}
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)]">
            {lineForecast.latestActualDay > 0
              ? `Day ${lineForecast.latestActualDay} · Drift ${
                  lineForecast.calibrationDriftPct >= 0 ? '+' : ''
                }${lineForecast.calibrationDriftPct.toFixed(1)}%`
              : 'Log Day 1 output to calibrate'}
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Learning Progress
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
            {Math.round(lineForecast.learningProgressPct)}%
          </div>
          <div className="w-full h-1.5 rounded bg-[var(--color-surface-2)] overflow-hidden mt-1.5">
            <div
              className="h-full bg-blue-600 transition-all"
              style={{ width: `${Math.min(100, Math.max(0, lineForecast.learningProgressPct))}%` }}
            />
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)] flex items-center gap-1">
            <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Expected Stabilization Date</span>
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {lineForecast.expectedStabilizationDate}
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)]">
            Target achieved on <strong className="font-mono">Day {lineForecast.expectedStabilizationDay}</strong> (excl. Fri)
          </div>
        </div>

        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
            Manpower &amp; Shift Capacity
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {lineForecast.plannedManpower.toFixed(1)} MP
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)]">
            {lineForecast.workingMinutesPerDay} min/day ·{' '}
            {Math.round(obResult.summary.pcsPerHour * (lineForecast.workingMinutesPerDay / 60))} pcs @ 100%
          </div>
        </div>
      </div>

      {/* Section C & D: Line-wise Learning Curve & Planned vs Actual Efficiency Chart */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)] flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Line-wise Learning Curve — Planned vs Adaptive Forecast vs Actual Efficiency</span>
            </h3>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              True line-level efficiency calculated from line output, manpower, working minutes, and total garment SMV ({lineForecast.styleSmv.toFixed(2)} min) — never averaged across operations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-[var(--color-text-muted)]">
              <span className="w-4 border-t-2 border-dashed border-slate-400 inline-block" />
              Baseline Plan
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--color-text)] font-medium">
              <span className="w-4 border-t-2 border-blue-600 inline-block" />
              Adaptive Forecast
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
              Actual Logged
            </span>
          </div>
        </div>

        {/* SVG Chart */}
        <div className="relative w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full min-w-[540px] h-auto select-none"
            onMouseLeave={() => setHoveredDayIdx(null)}
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map(frac => {
              const val = Math.round(yMaxLine * frac);
              const y = yPosLine(val);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={chartW - padR}
                    y2={y}
                    stroke="var(--color-border)"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="var(--color-text-muted)"
                    className="font-mono"
                  >
                    {val}%
                  </text>
                </g>
              );
            })}

            {/* Target Efficiency Reference Line */}
            <line
              x1={padL}
              y1={yPosLine(lineForecast.lineTargetEfficiencyPct)}
              x2={chartW - padR}
              y2={yPosLine(lineForecast.lineTargetEfficiencyPct)}
              stroke="#10b981"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.7"
            />
            <text
              x={chartW - padR - 4}
              y={yPosLine(lineForecast.lineTargetEfficiencyPct) - 4}
              textAnchor="end"
              fontSize="10"
              fill="#10b981"
              className="font-mono font-semibold"
            >
              Target {lineForecast.lineTargetEfficiencyPct}%
            </text>

            {/* Baseline Planned Line */}
            <path
              d={plannedPath}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="2"
              strokeDasharray="5 4"
            />

            {/* Adaptive Forecast Line */}
            <path d={forecastPath} fill="none" stroke="#2563eb" strokeWidth="2.5" />

            {/* Actual Logged Line */}
            {actualPoints.length > 1 && (
              <path d={actualPath} fill="none" stroke="#10b981" strokeWidth="2.5" />
            )}

            {/* Day points & interactive hover columns */}
            {lineForecast.days.map((d, i) => {
              const cx = xPosLine(i);
              const isHovered = hoveredDayIdx === i;
              return (
                <g key={d.day}>
                  {isHovered && (
                    <line
                      x1={cx}
                      y1={padT}
                      x2={cx}
                      y2={chartH - padB}
                      stroke="var(--color-border)"
                      strokeWidth="1.5"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={yPosLine(d.forecastEfficiencyPct)}
                    r={isHovered ? 4.5 : 3}
                    fill="#2563eb"
                  />
                  {d.actualEfficiencyPct !== null && (
                    <circle
                      cx={cx}
                      cy={yPosLine(d.actualEfficiencyPct)}
                      r={isHovered ? 6 : 4.5}
                      fill="#10b981"
                      stroke="var(--color-surface)"
                      strokeWidth="1.5"
                    />
                  )}
                  <text
                    x={cx}
                    y={chartH - 12}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--color-text-muted)"
                    className="font-mono"
                  >
                    D{d.day}
                  </text>
                  <rect
                    x={cx - Math.max(12, innerW / Math.max(1, lineForecast.days.length) / 2)}
                    y={padT}
                    width={Math.max(24, innerW / Math.max(1, lineForecast.days.length))}
                    height={innerH}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredDayIdx(i)}
                  />
                </g>
              );
            })}
          </svg>

          {/* Compact Readout Bar */}
          <div className="mt-1 px-3 py-2 rounded bg-[var(--color-surface-2)]/70 border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
            {hoveredDay ? (
              <>
                <span className="font-mono font-bold text-[var(--color-text)]">
                  Day {hoveredDay.day} ({hoveredDay.date})
                </span>
                <span className="font-mono tabular-nums text-[var(--color-text-muted)]">
                  Plan: <strong>{hoveredDay.plannedEfficiencyPct.toFixed(1)}%</strong> ({Math.round(hoveredDay.expectedOutputPcs)} pcs)
                </span>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  Forecast: <strong>{hoveredDay.forecastEfficiencyPct.toFixed(1)}%</strong> ({Math.round(hoveredDay.calibratedOutputPcs)} pcs)
                </span>
                <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  Actual:{' '}
                  <strong>
                    {hoveredDay.actualEfficiencyPct !== null
                      ? `${hoveredDay.actualEfficiencyPct.toFixed(1)}% (${hoveredDay.actualOutputPcs} pcs)`
                      : 'Pending'}
                  </strong>
                </span>
              </>
            ) : (
              <span className="text-[var(--color-text-muted)]">
                Hover over any day on the chart to inspect exact planned efficiency, calibrated forecast, and actual output variance.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Section E: Daily Output Forecast Table + Actual Production Logger */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)]">
              Daily Production Output Forecast &amp; Actual Progress
            </h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              Logging daily actual line output recalculates future forecast days automatically without altering historical records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportForecastExcel}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Forecast</span>
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={openLogForm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Daily Actual Output</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Daily Actual Production Logging Form */}
        {showLogForm && !readOnly && (
          <form
            onSubmit={handleSubmitDailyLog}
            className="p-4 border-b border-[var(--color-border)] bg-blue-500/5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-[var(--color-text)]">
                Record Daily Actual Production ({bulletin.styleNo} · {lineForecast.lineNumber})
              </h4>
              <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                Computed Line Eff: {previewActualLineEff.toFixed(1)}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Production Day #
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={logDayNumber}
                  onChange={e => setLogDayNumber(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={logDate}
                  onChange={e => setLogDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Actual Manpower
                </label>
                <input
                  type="number"
                  min={1}
                  step={0.5}
                  value={logManpower}
                  onChange={e => setLogManpower(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Working Minutes
                </label>
                <input
                  type="number"
                  min={60}
                  max={900}
                  step={15}
                  value={logMinutes}
                  onChange={e => setLogMinutes(Math.max(60, Number(e.target.value) || 480))}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Actual Output (Pcs)
                </label>
                <input
                  type="number"
                  min={0}
                  value={logActualOutput}
                  onChange={e => setLogActualOutput(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-blue-500 font-mono tabular-nums font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Remarks
                </label>
                <input
                  type="text"
                  placeholder="Optional line notes..."
                  value={logRemarks}
                  onChange={e => setLogRemarks(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)]"
                />
              </div>
            </div>

            {/* Optional Per-Operation Actual Eff inputs */}
            <div>
              <button
                type="button"
                onClick={() => setShowOpActualInputs(p => !p)}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {showOpActualInputs
                  ? 'Hide Optional Per-Operation Actual Efficiency (%)'
                  : '+ Optionally enter Per-Operation Actual Efficiency (%)'}
              </button>

              {showOpActualInputs && (
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {skillGapSummary.rows.slice(0, 8).map(r => (
                    <div
                      key={r.rowId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface)]"
                    >
                      <span className="truncate text-[11px]" title={r.operationTitle}>
                        {r.sequence}. {r.operationTitle}
                      </span>
                      <input
                        type="number"
                        min={5}
                        max={130}
                        placeholder="%"
                        value={opActualInputs[r.rowId] || ''}
                        onChange={e =>
                          setOpActualInputs(prev => ({ ...prev, [r.rowId]: e.target.value }))
                        }
                        className="w-16 px-1.5 py-0.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLogForm(false)}
                className="px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                Save Day {logDayNumber} Actuals
              </button>
            </div>
          </form>
        )}

        {/* Forecast & Variance Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2.5 px-3">Day</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3 text-right">MP</th>
                <th className="py-2.5 px-3 text-right">Min</th>
                <th className="py-2.5 px-3 text-right">Planned Eff</th>
                <th className="py-2.5 px-3 text-right">Adaptive Forecast</th>
                <th className="py-2.5 px-3 text-right">Expected Pcs</th>
                <th className="py-2.5 px-3 text-right">Actual Eff</th>
                <th className="py-2.5 px-3 text-right">Actual Pcs</th>
                <th className="py-2.5 px-3 text-right">Eff Var.</th>
                <th className="py-2.5 px-3 text-right">Output Var.</th>
                <th className="py-2.5 px-3">Record</th>
                {!readOnly && <th className="py-2.5 px-3 w-10" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)] font-mono tabular-nums">
              {lineForecast.days.map(d => {
                const matchingLog = bulletinLogs.find(l => l.dayNumber === d.day);
                const isStabDay = d.day === lineForecast.expectedStabilizationDay;
                return (
                  <tr
                    key={d.day}
                    className={
                      d.isHistorical
                        ? 'bg-emerald-500/5'
                        : isStabDay
                        ? 'bg-blue-500/8'
                        : 'hover:bg-[var(--color-surface-2)]/50'
                    }
                  >
                    <td className="py-2 px-3 font-bold text-[var(--color-text)]">
                      Day {d.day}
                      {isStabDay && (
                        <span className="ml-1.5 font-sans text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                          (Target)
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-[var(--color-text-muted)]">{d.date}</td>
                    <td className="py-2 px-3 text-right">{d.manpower.toFixed(1)}</td>
                    <td className="py-2 px-3 text-right text-[var(--color-text-muted)]">
                      {d.workingMinutes}
                    </td>
                    <td className="py-2 px-3 text-right text-[var(--color-text-muted)]">
                      {d.plannedEfficiencyPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-blue-600 dark:text-blue-400">
                      {d.forecastEfficiencyPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right">
                      {Math.round(d.isHistorical ? d.expectedOutputPcs : d.calibratedOutputPcs)}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                      {d.actualEfficiencyPct !== null ? `${d.actualEfficiencyPct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[var(--color-text)]">
                      {d.actualOutputPcs !== null ? Math.round(d.actualOutputPcs) : '—'}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold ${
                        d.efficiencyVariancePct === null
                          ? 'text-[var(--color-text-muted)]'
                          : d.efficiencyVariancePct >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {d.efficiencyVariancePct !== null
                        ? `${d.efficiencyVariancePct >= 0 ? '+' : ''}${d.efficiencyVariancePct.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold ${
                        d.outputVariancePcs === null
                          ? 'text-[var(--color-text-muted)]'
                          : d.outputVariancePcs >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {d.outputVariancePcs !== null
                        ? `${d.outputVariancePcs >= 0 ? '+' : ''}${Math.round(d.outputVariancePcs)}`
                        : '—'}
                    </td>
                    <td className="py-2 px-3 font-sans text-[11px]">
                      {d.isHistorical ? (
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          Actual
                        </span>
                      ) : (
                        <span className="text-[var(--color-text-muted)]">Forecast</span>
                      )}
                    </td>
                    {!readOnly && (
                      <td className="py-2 px-3 text-right">
                        {matchingLog && (
                          <button
                            type="button"
                            title="Delete historical day log"
                            onClick={() => onDeleteDailyLog(matchingLog.id)}
                            className="p-1 rounded text-[var(--color-text-muted)] hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section A: Operation-wise Learning Curve (Strictly Separate from Line Curve) */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)]">
              Operation-wise Learning Curves (Skill-Calibrated)
            </h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              Individual operation ramp-up trajectories based on complexity profile, assigned operator skill gap, and historical efficiency. Select up to 6 operations to compare.
            </p>
          </div>
        </div>

        {/* Operation Toggles */}
        <div className="flex flex-wrap gap-1.5">
          {opLearningSeries.map(series => {
            const activeIdx = effectiveSelectedOpIds.indexOf(series.rowId);
            const isSelected = activeIdx !== -1;
            const color = isSelected
              ? OP_STROKE_COLORS[activeIdx % OP_STROKE_COLORS.length]
              : undefined;
            return (
              <button
                key={series.rowId}
                type="button"
                onClick={() => toggleOpSeries(series.rowId)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] cursor-pointer transition-colors ${
                  isSelected
                    ? 'border-[var(--color-text)] bg-[var(--color-surface-2)] font-semibold text-[var(--color-text)]'
                    : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: color || 'var(--color-border)' }}
                />
                <span>
                  #{series.sequence} {series.operationTitle} ({series.adjustedLearningDays}d)
                </span>
              </button>
            );
          })}
        </div>

        {/* Multi-Line Operation SVG Chart */}
        {visibleOpSeries.length > 0 && (
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full min-w-[540px] h-auto">
              {[0, 0.25, 0.5, 0.75, 1].map(frac => {
                const val = Math.round(100 * frac);
                const y = padT + innerH - (val / 100) * innerH;
                return (
                  <g key={frac}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke="var(--color-border)"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="var(--color-text-muted)"
                      className="font-mono"
                    >
                      {val}%
                    </text>
                  </g>
                );
              })}

              {visibleOpSeries[0].points.map((pt, i) => (
                <text
                  key={pt.day}
                  x={xPosOp(i)}
                  y={chartH - 12}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--color-text-muted)"
                  className="font-mono"
                >
                  D{pt.day}
                </text>
              ))}

              {visibleOpSeries.map((series, sIdx) => {
                const color = OP_STROKE_COLORS[sIdx % OP_STROKE_COLORS.length];
                const dPath = series.points
                  .map(
                    (pt, i) =>
                      `${i === 0 ? 'M' : 'L'} ${xPosOp(i).toFixed(1)} ${(
                        padT +
                        innerH -
                        (Math.min(100, Math.max(0, pt.plannedEfficiencyPct)) / 100) * innerH
                      ).toFixed(1)}`
                  )
                  .join(' ');
                return (
                  <g key={series.rowId}>
                    <path d={dPath} fill="none" stroke={color} strokeWidth="2" />
                    {series.points.map((pt, i) =>
                      pt.actualEfficiencyPct !== null ? (
                        <circle
                          key={pt.day}
                          cx={xPosOp(i)}
                          cy={
                            padT +
                            innerH -
                            (Math.min(100, Math.max(0, pt.actualEfficiencyPct)) / 100) * innerH
                          }
                          r={4}
                          fill={color}
                          stroke="var(--color-surface)"
                          strokeWidth="1.5"
                        />
                      ) : null
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Bottom Split: Section B (Operator-wise Skill Performance) & Section F (Skill Gap / Training Readiness) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Section B: Operator-wise Skill Performance */}
        <div className="xl:col-span-8 border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)]">
            <h3 className="text-sm font-bold text-[var(--color-text)]">
              Operator-wise Skill Certification vs Production Performance
            </h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              Certified Skill Level (L1–L5) is tracked separately from actual historical and daily logged production efficiency.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">Operation</th>
                  <th className="py-2 px-3">Assigned Operator</th>
                  <th className="py-2 px-3 text-center">Cert. / Req.</th>
                  <th className="py-2 px-3 text-right">Hist. Eff</th>
                  <th className="py-2 px-3 text-right">Calibrated E0→Et</th>
                  <th className="py-2 px-3 text-right">Ramp</th>
                  <th className="py-2 px-3 text-right">Latest Actual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {skillGapSummary.rows.map(r => {
                  const latestAct = latestOpActualMap.get(r.rowId);
                  return (
                    <tr key={r.rowId} className="hover:bg-[var(--color-surface-2)]/50">
                      <td className="py-2 px-3 font-mono tabular-nums text-[var(--color-text-muted)]">
                        {r.sequence}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-[var(--color-text)]">
                          {r.operationTitle}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--color-text-muted)]">
                          {r.machineCode} · {r.complexity}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        {r.assignedOperator ? (
                          <div>
                            <div className="font-semibold text-[var(--color-text)]">
                              {r.assignedOperator.name}
                            </div>
                            <div className="text-[11px] font-mono text-[var(--color-text-muted)]">
                              {r.assignedOperator.operatorId}
                            </div>
                          </div>
                        ) : (
                          <span className="italic text-[var(--color-text-muted)]">Unassigned</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${getSkillBadgeClasses(
                            r.assignedOperatorLevel
                          )}`}
                        >
                          {r.assignedOperatorLevel || 'N/A'}
                        </span>
                        <span className="mx-1 text-[var(--color-text-muted)]">/</span>
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${getSkillBadgeClasses(
                            r.requiredSkillLevel
                          )}`}
                        >
                          {r.requiredSkillLevel}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {r.assignedOperator ? `${r.assignedOperator.historicalEfficiencyPct}%` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {Math.round(r.calibratedInitialEffPct)}% →{' '}
                        {Math.round(r.calibratedTargetEffPct)}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {r.adjustedLearningDays}d
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                        {latestAct ? `${latestAct.eff.toFixed(1)}% (D${latestAct.day})` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section F: Skill Gap & Training Readiness Summary */}
        <div className="xl:col-span-4 border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-[var(--color-text)]">
            Skill Gap &amp; Readiness Summary
          </h3>

          <div className="space-y-2">
            <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
              <span className="text-[var(--color-text-muted)]">Qualified Operations</span>
              <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                {skillGapSummary.qualifiedMatches} / {skillGapSummary.totalOperations}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
              <span className="text-[var(--color-text-muted)]">Training Flagged Operations</span>
              <span className="font-mono tabular-nums font-bold text-orange-600 dark:text-orange-400">
                {skillGapSummary.trainingRequiredCount}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
              <span className="text-[var(--color-text-muted)]">Reassignment Alerts</span>
              <span className="font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">
                {skillGapSummary.reassignmentRecommendedCount}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[var(--color-border)]">
              <span className="text-[var(--color-text-muted)]">Active Style Trainings</span>
              <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                {styleTrainingRecords.length}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <span className="text-[var(--color-text-muted)]">Day-1 Output Impact</span>
              <span className="font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">
                -{Math.round(skillGapSummary.estimatedDay1OutputLossPcs)} pcs
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--color-border)] space-y-2">
            <div className="text-[11px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wide">
              Quick IE Actions
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => onNavigateTab('skill_gap')}
                className="w-full inline-flex items-center justify-between px-3 py-2 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] font-medium cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <GraduationCap className="w-3.5 h-3.5 text-orange-500" />
                  Open Skill Gap &amp; Training Planner
                </span>
                <span>→</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('allocation')}
                className="w-full inline-flex items-center justify-between px-3 py-2 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] font-medium cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <UserCheck className="w-3.5 h-3.5 text-blue-500" />
                  Review Operator Allocation
                </span>
                <span>→</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('lc_config')}
                className="w-full inline-flex items-center justify-between px-3 py-2 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] font-medium cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Sliders className="w-3.5 h-3.5 text-emerald-500" />
                  Adjust Learning Curve Parameters
                </span>
                <span>→</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
