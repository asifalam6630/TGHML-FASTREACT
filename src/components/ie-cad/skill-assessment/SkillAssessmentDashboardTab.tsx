import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Search,
  X
} from 'lucide-react';
import {
  DailyOperatorProductionDhuEntry,
  EmployeeMasterRecord,
  FinalDecisionStatus,
  OperationLibraryItem,
  OperatorAssessmentDecision,
  OperatorGradeCode,
  OperatorYearlyAssessment,
  QuarterId,
  QuarterlyAttendanceBehavioralRecord,
  SkillMatrixSettings
} from '../../../types/skillAssessment';
import {
  QUARTERS,
  computeOperatorQuarterlyAssessment,
  computeOperatorYearlyAssessment,
  getQuarterAssessmentDateIso,
  round2
} from '../../../calc/skillAssessmentEngine';

interface SkillAssessmentDashboardTabProps {
  employees: EmployeeMasterRecord[];
  operations: OperationLibraryItem[];
  dailyEntries: DailyOperatorProductionDhuEntry[];
  quarterlyRecords: QuarterlyAttendanceBehavioralRecord[];
  decisions: OperatorAssessmentDecision[];
  settings: SkillMatrixSettings;
  currentUserName: string;
  onSaveDecision: (
    decision: OperatorAssessmentDecision,
    applyApprovedGradeToMaster?: boolean
  ) => void;
}

const GRADE_RANK: Record<OperatorGradeCode, number> = {
  D: 1,
  C: 2,
  B: 3,
  A: 4,
  'A+': 5
};

const DECISION_STATUSES: FinalDecisionStatus[] = [
  'Pending',
  'Approved - Promote',
  'Approved - Upgrade',
  'Approved - Retain',
  'Training Required',
  'Hold'
];

const GRADES: OperatorGradeCode[] = ['A+', 'A', 'B', 'C', 'D'];
const PAGE_SIZE = 40;

function gradeTextClass(grade: OperatorGradeCode): string {
  switch (grade) {
    case 'A+':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'A':
      return 'text-blue-600 dark:text-blue-400';
    case 'B':
      return 'text-cyan-600 dark:text-cyan-400';
    case 'C':
      return 'text-amber-600 dark:text-amber-400';
    default:
      return 'text-rose-600 dark:text-rose-400';
  }
}

function decisionTextClass(status?: FinalDecisionStatus): string {
  if (!status || status === 'Pending') return 'text-[var(--color-text-muted)]';
  if (status === 'Approved - Promote' || status === 'Approved - Upgrade') {
    return 'text-emerald-600 dark:text-emerald-400';
  }
  if (status === 'Training Required' || status === 'Hold') {
    return 'text-amber-600 dark:text-amber-400';
  }
  return 'text-blue-600 dark:text-blue-400';
}

export const SkillAssessmentDashboardTab: React.FC<SkillAssessmentDashboardTabProps> = ({
  employees,
  operations,
  dailyEntries,
  quarterlyRecords,
  decisions,
  settings,
  currentUserName,
  onSaveDecision
}) => {
  const currentYear = new Date().getFullYear();
  const [viewMode, setViewMode] = useState<'yearly' | 'quarterly'>('yearly');
  const [year, setYear] = useState<number>(currentYear);
  const [selectedQuarter, setSelectedQuarter] = useState<QuarterId>('Q4');
  const [customQuarterDate, setCustomQuarterDate] = useState<string>('');
  const [lineFilter, setLineFilter] = useState<string>('ALL');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | OperatorGradeCode>('ALL');
  const [onlyAssessed, setOnlyAssessed] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modal decision draft state
  const [decisionStatus, setDecisionStatus] = useState<FinalDecisionStatus>('Pending');
  const [approvedGrade, setApprovedGrade] = useState<OperatorGradeCode>('B');
  const [decisionRemarks, setDecisionRemarks] = useState<string>('');
  const [applyGradeToMaster, setApplyGradeToMaster] = useState<boolean>(true);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const opMap = useMemo(() => new Map(operations.map(o => [o.id, o])), [operations]);
  const qabMap = useMemo(() => {
    const map = new Map<string, QuarterlyAttendanceBehavioralRecord>();
    quarterlyRecords.forEach(r => map.set(r.id, r));
    return map;
  }, [quarterlyRecords]);

  const decisionMap = useMemo(() => {
    const map = new Map<string, OperatorAssessmentDecision>();
    decisions.forEach(d => map.set(d.id, d));
    return map;
  }, [decisions]);

  const sewingEmployees = useMemo(
    () => employees.filter(e => e.department === 'Sewing'),
    [employees]
  );

  const sewingLines = useMemo(() => {
    const set = new Set<string>();
    sewingEmployees.forEach(e => {
      if (e.subSection && e.subSection !== 'Unassigned') set.add(e.subSection);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [sewingEmployees]);

  // Index operators that have any assessment data in selected year for super-fast filtering
  const assessedEmpIds = useMemo(() => {
    const set = new Set<string>();
    dailyEntries.forEach(e => {
      if (e.year === year) set.add(e.empId);
    });
    quarterlyRecords.forEach(r => {
      if (r.year === year) set.add(r.empId);
    });
    return set;
  }, [dailyEntries, quarterlyRecords, year]);

  // Narrow candidate employees BEFORE running heavy computation across 1,432 rows
  const candidateEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sewingEmployees.filter(emp => {
      if (onlyAssessed && !assessedEmpIds.has(emp.empId)) return false;
      if (lineFilter !== 'ALL' && emp.subSection !== lineFilter) return false;
      if (q) {
        return (
          emp.empId.toLowerCase().includes(q) ||
          emp.empName.toLowerCase().includes(q) ||
          emp.designation.toLowerCase().includes(q) ||
          emp.subSection.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sewingEmployees, onlyAssessed, assessedEmpIds, lineFilter, search]);

  const effectiveQuarterDateIso =
    customQuarterDate || getQuarterAssessmentDateIso(year, selectedQuarter, settings);

  // Compute assessments for filtered candidate pool
  const yearlyRows = useMemo(() => {
    const computed: OperatorYearlyAssessment[] = candidateEmployees.map(emp =>
      computeOperatorYearlyAssessment(
        emp,
        year,
        dailyEntries,
        qabMap,
        opMap,
        decisionMap,
        settings
      )
    );

    const filteredByGrade =
      gradeFilter === 'ALL'
        ? computed
        : computed.filter(row => {
            const g =
              viewMode === 'yearly'
                ? row.eligibleGrade
                : row.quarters[selectedQuarter].eligibleGrade;
            return g === gradeFilter;
          });

    return filteredByGrade.sort((a, b) => {
      const scoreA =
        viewMode === 'yearly'
          ? a.finalYearlyScore
          : a.quarters[selectedQuarter].totalQuarterScore;
      const scoreB =
        viewMode === 'yearly'
          ? b.finalYearlyScore
          : b.quarters[selectedQuarter].totalQuarterScore;
      return scoreB - scoreA || a.employee.empId.localeCompare(b.employee.empId);
    });
  }, [
    candidateEmployees,
    year,
    dailyEntries,
    qabMap,
    opMap,
    decisionMap,
    settings,
    gradeFilter,
    viewMode,
    selectedQuarter
  ]);

  // KPI strip calculations
  const kpis = useMemo(() => {
    if (yearlyRows.length === 0) {
      return {
        count: 0,
        avgScore: 0,
        avgEff: 0,
        avgDhu: 0,
        upgradeEligible: 0,
        decisionsFinalized: 0
      };
    }
    let scoreSum = 0;
    let effSum = 0;
    let effCount = 0;
    let dhuSum = 0;
    let upgradeEligible = 0;
    let decisionsFinalized = 0;

    yearlyRows.forEach(r => {
      const qRec = r.quarters[selectedQuarter];
      const sc = viewMode === 'yearly' ? r.finalYearlyScore : qRec.totalQuarterScore;
      const ef = viewMode === 'yearly' ? r.avgEfficiencyPct : qRec.efficiencyPct;
      const dh = viewMode === 'yearly' ? r.avgDhuPct : qRec.dhuPct;
      const elig = viewMode === 'yearly' ? r.eligibleGrade : qRec.eligibleGrade;

      scoreSum += sc;
      if (ef > 0) {
        effSum += ef;
        dhuSum += dh;
        effCount += 1;
      }
      if (GRADE_RANK[elig] > GRADE_RANK[r.employee.currentGrade]) {
        upgradeEligible += 1;
      }
      const decKey =
        viewMode === 'yearly'
          ? `${year}_YEAR_${r.employee.empId}`
          : `${year}_${selectedQuarter}_${r.employee.empId}`;
      const dec = decisionMap.get(decKey);
      if (dec && dec.status !== 'Pending') {
        decisionsFinalized += 1;
      }
    });

    return {
      count: yearlyRows.length,
      avgScore: round2(scoreSum / yearlyRows.length),
      avgEff: effCount > 0 ? round2(effSum / effCount) : 0,
      avgDhu: effCount > 0 ? round2(dhuSum / effCount) : 0,
      upgradeEligible,
      decisionsFinalized
    };
  }, [yearlyRows, viewMode, selectedQuarter, decisionMap, year]);

  const totalPages = Math.max(1, Math.ceil(yearlyRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = yearlyRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  // Selected operator for detailed scorecard & final decision modal
  const activeDetailRow = useMemo(
    () => (selectedEmpId ? yearlyRows.find(r => r.employee.empId === selectedEmpId) || null : null),
    [selectedEmpId, yearlyRows]
  );

  const activeCustomQuarterDetail = useMemo(() => {
    if (!activeDetailRow || viewMode !== 'quarterly') return null;
    const qab = qabMap.get(`${year}_${selectedQuarter}_${activeDetailRow.employee.empId}`);
    return computeOperatorQuarterlyAssessment(
      activeDetailRow.employee,
      year,
      selectedQuarter,
      dailyEntries,
      qab,
      opMap,
      settings,
      effectiveQuarterDateIso
    );
  }, [
    activeDetailRow,
    viewMode,
    qabMap,
    year,
    selectedQuarter,
    dailyEntries,
    opMap,
    settings,
    effectiveQuarterDateIso
  ]);

  const openDecisionModal = (row: OperatorYearlyAssessment) => {
    setSelectedEmpId(row.employee.empId);
    const scope = viewMode === 'yearly' ? 'YEAR' : selectedQuarter;
    const existing = decisionMap.get(`${year}_${scope}_${row.employee.empId}`);
    const elig =
      viewMode === 'yearly'
        ? row.eligibleGrade
        : row.quarters[selectedQuarter].eligibleGrade;

    setDecisionStatus(existing?.status || 'Pending');
    setApprovedGrade(existing?.approvedGrade || elig);
    setDecisionRemarks(existing?.remarks || '');
    setApplyGradeToMaster(true);
  };

  const handleSubmitDecision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailRow) return;
    const scope: 'YEAR' | QuarterId = viewMode === 'yearly' ? 'YEAR' : selectedQuarter;
    const record: OperatorAssessmentDecision = {
      id: `${year}_${scope}_${activeDetailRow.employee.empId}`,
      year,
      scope,
      empId: activeDetailRow.employee.empId,
      status: decisionStatus,
      approvedGrade,
      decisionBy: currentUserName,
      decisionDate: new Date().toISOString().slice(0, 10),
      remarks: decisionRemarks.trim() || undefined
    };
    const shouldUpdateMaster =
      applyGradeToMaster &&
      (decisionStatus === 'Approved - Promote' || decisionStatus === 'Approved - Upgrade');
    onSaveDecision(record, shouldUpdateMaster);
    setSelectedEmpId(null);
    showToast(
      `Saved ${decisionStatus} (Grade ${approvedGrade}) for ${activeDetailRow.employee.empName}.`
    );
  };

  const handleExportReport = () => {
    const exportRows = yearlyRows.map(r => {
      const q = r.quarters[selectedQuarter];
      const scope = viewMode === 'yearly' ? 'YEAR' : selectedQuarter;
      const dec = decisionMap.get(`${year}_${scope}_${r.employee.empId}`);
      if (viewMode === 'yearly') {
        return {
          'Emp ID': r.employee.empId,
          'Emp Name': r.employee.empName,
          Line: r.employee.subSection,
          Designation: r.employee.designation,
          'Join Date': r.employee.joinDateIso,
          'Service Length': r.serviceYearsLabel,
          'Process Skill %': r.processSkillPct,
          'Avg Efficiency %': r.avgEfficiencyPct,
          'Avg DHU %': r.avgDhuPct,
          'Avg Attendance %': r.avgAttendancePct,
          'Avg Behavioral %': r.avgBehavioralPct,
          'Q1 Score': r.q1Score,
          'Q2 Score': r.q2Score,
          'Q3 Score': r.q3Score,
          'Q4 Score': r.q4Score,
          '4Q Sum': r.fourQuarterSum,
          'Final Yearly Score': r.finalYearlyScore,
          'Current Grade': r.employee.currentGrade,
          'Eligible Grade': r.eligibleGrade,
          Recommendation: r.recommendation,
          'Final Decision': dec?.status || 'Pending',
          'Approved Grade': dec?.approvedGrade || '',
          'Decision Remarks': dec?.remarks || ''
        };
      }
      return {
        'Emp ID': r.employee.empId,
        'Emp Name': r.employee.empName,
        Line: r.employee.subSection,
        Designation: r.employee.designation,
        Quarter: `${selectedQuarter} ${year}`,
        'Join Date': r.employee.joinDateIso,
        'Service Length': q.serviceYearsLabel,
        'Target Qty': q.totalTargetQty,
        'Actual Qty': q.totalActualQty,
        'Efficiency %': q.efficiencyPct,
        [`Eff Pts (${settings.weights.targetEfficiencyPct}%)`]: q.weightedEfficiencyPts,
        'DHU %': q.dhuPct,
        'Quality Accuracy %': q.qualityAccuracyPct,
        [`Quality Pts (${settings.weights.qualityAccuracyPct}%)`]: q.weightedQualityPts,
        [`Service Pts (${settings.weights.serviceLengthPct}%)`]: q.weightedServicePts,
        'Attendance %': q.attendancePct,
        [`Attendance Pts (${settings.weights.attendancePct}%)`]: q.weightedAttendancePts,
        'Behavioral %': q.behavioralScorePct,
        [`Behavioral Pts (${settings.weights.behavioralPct}%)`]: q.weightedBehavioralPts,
        'Process Skill %': q.processSkillPct,
        'Quarter Total Score': q.totalQuarterScore,
        'Current Grade': r.employee.currentGrade,
        'Eligible Grade': q.eligibleGrade,
        Recommendation: q.recommendation,
        'Final Decision': dec?.status || 'Pending'
      };
    });

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      viewMode === 'yearly' ? `Yearly_${year}` : `${selectedQuarter}_${year}`
    );
    XLSX.writeFile(
      wb,
      `Turag_Operator_Skill_Assessment_${year}_${viewMode === 'yearly' ? '4Q_Yearly' : selectedQuarter}.xlsx`
    );
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">Operators Evaluated</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {kpis.count.toLocaleString()}
          </div>
        </div>
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">
            {viewMode === 'yearly' ? 'Avg Yearly Score' : `Avg ${selectedQuarter} Score`}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
            {kpis.avgScore.toFixed(1)}
          </div>
        </div>
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">
            Avg Efficiency ({settings.weights.targetEfficiencyPct}%)
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {kpis.avgEff.toFixed(1)}%
          </div>
        </div>
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">
            Avg DHU ({settings.weights.qualityAccuracyPct}%)
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {kpis.avgDhu.toFixed(2)}%
          </div>
        </div>
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">Upgrade / Promote Eligible</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {kpis.upgradeEligible}
          </div>
        </div>
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">Final Decisions Recorded</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {kpis.decisionsFinalized}
          </div>
        </div>
      </div>

      {/* Main Assessment Panel */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setViewMode('yearly');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md font-medium transition-colors ${
                  viewMode === 'yearly'
                    ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-xs'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                Yearly 4-Quarter Rating
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('quarterly');
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md font-medium transition-colors ${
                  viewMode === 'quarterly'
                    ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-xs'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                Quarterly Review Breakdown
              </button>
            </div>

            <select
              value={year}
              onChange={e => {
                setYear(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            >
              {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>

            {viewMode === 'quarterly' && (
              <>
                <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-0.5 text-xs">
                  {QUARTERS.map(q => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setSelectedQuarter(q);
                        setCustomQuarterDate('');
                        setPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-md font-mono font-medium transition-colors ${
                        selectedQuarter === q
                          ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-xs'
                          : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[var(--color-text-muted)]">Assessment Date:</span>
                  <input
                    type="date"
                    value={effectiveQuarterDateIso}
                    onChange={e => setCustomQuarterDate(e.target.value)}
                    className="px-2 py-1 text-xs font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportReport}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export Assessment Excel
          </button>
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={lineFilter}
            onChange={e => {
              setLineFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
          >
            <option value="ALL">All Sewing Lines</option>
            {sewingLines.map(ln => (
              <option key={ln} value={ln}>{ln}</option>
            ))}
          </select>

          <select
            value={gradeFilter}
            onChange={e => {
              setGradeFilter(e.target.value as 'ALL' | OperatorGradeCode);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
          >
            <option value="ALL">All Eligible Grades</option>
            {GRADES.map(g => (
              <option key={g} value={g}>Eligible Grade {g}</option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Emp ID, operator, line..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text)] cursor-pointer select-none ml-auto">
            <input
              type="checkbox"
              checked={onlyAssessed}
              onChange={e => {
                setOnlyAssessed(e.target.checked);
                setPage(1);
              }}
              className="rounded border-[var(--color-border)]"
            />
            Assessed Operators Only ({assessedEmpIds.size})
          </label>
        </div>

        {/* Assessment Table */}
        <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
              {viewMode === 'yearly' ? (
                <tr>
                  <th className="text-left px-2.5 py-2 font-medium">Operator</th>
                  <th className="text-left px-2 py-2 font-medium">Line</th>
                  <th className="text-right px-2 py-2 font-medium">Service</th>
                  <th className="text-right px-2 py-2 font-medium">Proc Skill</th>
                  <th className="text-right px-2 py-2 font-medium">Avg Eff</th>
                  <th className="text-right px-2 py-2 font-medium">Avg DHU</th>
                  <th className="text-right px-2 py-2 font-medium border-l border-[var(--color-border)]">Q1</th>
                  <th className="text-right px-2 py-2 font-medium">Q2</th>
                  <th className="text-right px-2 py-2 font-medium">Q3</th>
                  <th className="text-right px-2 py-2 font-medium">Q4</th>
                  <th className="text-right px-2.5 py-2 font-medium border-l border-[var(--color-border)]">Yearly Rating</th>
                  <th className="text-center px-2 py-2 font-medium">Cur → Elig</th>
                  <th className="text-left px-2.5 py-2 font-medium">Recommendation</th>
                  <th className="text-left px-2.5 py-2 font-medium">Final Decision</th>
                  <th className="text-center px-2 py-2 font-medium">Action</th>
                </tr>
              ) : (
                <tr>
                  <th className="text-left px-2.5 py-2 font-medium">Operator</th>
                  <th className="text-left px-2 py-2 font-medium">Line</th>
                  <th className="text-right px-2 py-2 font-medium">
                    Eff ({settings.weights.targetEfficiencyPct}%)
                  </th>
                  <th className="text-right px-2 py-2 font-medium">
                    DHU / Qual ({settings.weights.qualityAccuracyPct}%)
                  </th>
                  <th className="text-right px-2 py-2 font-medium">
                    Service ({settings.weights.serviceLengthPct}%)
                  </th>
                  <th className="text-right px-2 py-2 font-medium">
                    Attend ({settings.weights.attendancePct}%)
                  </th>
                  <th className="text-right px-2 py-2 font-medium">
                    Behav ({settings.weights.behavioralPct}%)
                  </th>
                  <th className="text-right px-2 py-2 font-medium">Proc Skill</th>
                  <th className="text-right px-2.5 py-2 font-medium border-l border-[var(--color-border)]">
                    {selectedQuarter} Score
                  </th>
                  <th className="text-center px-2 py-2 font-medium">Cur → Elig</th>
                  <th className="text-left px-2.5 py-2 font-medium">Decision</th>
                  <th className="text-center px-2 py-2 font-medium">Action</th>
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {pagedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={viewMode === 'yearly' ? 15 : 12}
                    className="px-4 py-8 text-center text-[var(--color-text-muted)]"
                  >
                    No operators match the current filter. Uncheck &ldquo;Assessed Operators Only&rdquo; or record daily production entries.
                  </td>
                </tr>
              ) : (
                pagedRows.map(row => {
                  const q = row.quarters[selectedQuarter];
                  const scope = viewMode === 'yearly' ? 'YEAR' : selectedQuarter;
                  const dec = decisionMap.get(`${year}_${scope}_${row.employee.empId}`);

                  if (viewMode === 'yearly') {
                    return (
                      <tr key={row.employee.empId} className="hover:bg-[var(--color-surface-2)]/40">
                        <td
                          onClick={() => openDecisionModal(row)}
                          className="px-2.5 py-2 whitespace-nowrap cursor-pointer group"
                          title="Click to view employee details & assessment"
                        >
                          <div className="font-medium text-blue-600 dark:text-blue-400 group-hover:underline">
                            {row.employee.empName}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                            {row.employee.empId} · {row.employee.designation}
                          </div>
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap text-[var(--color-text-muted)]">
                          {row.employee.subSection}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap text-[var(--color-text-muted)]">
                          {row.serviceYearsLabel}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text)]">
                          {row.processSkillPct > 0 ? `${row.processSkillPct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text)]">
                          {row.avgEfficiencyPct > 0 ? `${row.avgEfficiencyPct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text)]">
                          {row.avgEfficiencyPct > 0 ? `${row.avgDhuPct.toFixed(2)}%` : '—'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums border-l border-[var(--color-border)] text-[var(--color-text-muted)]">
                          {row.q1Score.toFixed(1)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {row.q2Score.toFixed(1)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {row.q3Score.toFixed(1)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {row.q4Score.toFixed(1)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 border-l border-[var(--color-border)]">
                          {row.finalYearlyScore.toFixed(1)}
                        </td>
                        <td className="px-2 py-2 text-center font-mono whitespace-nowrap">
                          <span className="text-[var(--color-text-muted)]">
                            {row.employee.currentGrade}
                          </span>
                          <span className="mx-1 text-[var(--color-text-muted)]">→</span>
                          <span className={`font-bold ${gradeTextClass(row.eligibleGrade)}`}>
                            {row.eligibleGrade}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 text-[var(--color-text)] max-w-[200px] truncate" title={row.recommendation}>
                          {row.recommendation}
                        </td>
                        <td className={`px-2.5 py-2 font-medium whitespace-nowrap ${decisionTextClass(dec?.status)}`}>
                          {dec?.status || 'Pending'}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => openDecisionModal(row)}
                            className="px-2.5 py-1 text-[11px] font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:border-blue-500/60"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={row.employee.empId} className="hover:bg-[var(--color-surface-2)]/40">
                      <td
                        onClick={() => openDecisionModal(row)}
                        className="px-2.5 py-2 whitespace-nowrap cursor-pointer group"
                        title="Click to view employee details & assessment"
                      >
                        <div className="font-medium text-blue-600 dark:text-blue-400 group-hover:underline">
                          {row.employee.empName}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                          {row.employee.empId} · {row.employee.joinDateIso}
                        </div>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-[var(--color-text-muted)]">
                        {row.employee.subSection}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        <div className="font-medium text-[var(--color-text)]">
                          {q.efficiencyPct.toFixed(1)}%
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          {q.weightedEfficiencyPts.toFixed(1)} pts
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        <div className="font-medium text-[var(--color-text)]">
                          {q.dhuPct.toFixed(2)}% / {q.qualityAccuracyPct.toFixed(0)}%
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          {q.weightedQualityPts.toFixed(1)} pts
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        <div className="text-[var(--color-text)]">{q.serviceYearsLabel}</div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          {q.weightedServicePts.toFixed(1)} pts
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        <div className="text-[var(--color-text)]">
                          {q.hasPayrollRecord ? `${q.attendancePct.toFixed(1)}%` : '—'}
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          {q.weightedAttendancePts.toFixed(1)} pts
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        <div className="text-[var(--color-text)]">
                          {q.hasBehavioralRecord ? `${q.behavioralScorePct.toFixed(1)}%` : '—'}
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          {q.weightedBehavioralPts.toFixed(1)} pts
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--color-text)]">
                        {q.processSkillPct > 0 ? `${q.processSkillPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 border-l border-[var(--color-border)]">
                        {q.totalQuarterScore.toFixed(1)}
                      </td>
                      <td className="px-2 py-2 text-center font-mono whitespace-nowrap">
                        <span className="text-[var(--color-text-muted)]">
                          {row.employee.currentGrade}
                        </span>
                        <span className="mx-1 text-[var(--color-text-muted)]">→</span>
                        <span className={`font-bold ${gradeTextClass(q.eligibleGrade)}`}>
                          {q.eligibleGrade}
                        </span>
                      </td>
                      <td className={`px-2.5 py-2 font-medium whitespace-nowrap ${decisionTextClass(dec?.status)}`}>
                        {dec?.status || 'Pending'}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => openDecisionModal(row)}
                          className="px-2.5 py-1 text-[11px] font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:border-blue-500/60"
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
            <span>
              Page {safePage} of {totalPages} ({yearlyRows.length} operators)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-[var(--color-border)] disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-[var(--color-border)] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Operator Scorecard & Final Decision Modal */}
      {activeDetailRow && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--color-border)] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="text-sm font-semibold text-[var(--color-text)]">
                    {activeDetailRow.employee.empName} ({activeDetailRow.employee.empId})
                  </h3>
                </div>
                <div className="text-xs text-[var(--color-text-muted)] mt-0.5 font-mono">
                  {activeDetailRow.employee.subSection} · {activeDetailRow.employee.designation} · Joined{' '}
                  {activeDetailRow.employee.joinDateIso || activeDetailRow.employee.joinDateRaw} ({activeDetailRow.serviceYearsLabel})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmpId(null)}
                className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 4-Quarter Progression Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {QUARTERS.map(q => {
                const qr = activeDetailRow.quarters[q];
                return (
                  <div
                    key={q}
                    className={`rounded-lg border p-2.5 ${
                      viewMode === 'quarterly' && selectedQuarter === q
                        ? 'border-blue-500 bg-blue-500/5'
                        : 'border-[var(--color-border)] bg-[var(--color-surface-2)]/50'
                    }`}
                  >
                    <div className="text-[11px] font-mono text-[var(--color-text-muted)]">
                      {q} {year}
                    </div>
                    <div className="text-lg font-bold font-mono tabular-nums text-[var(--color-text)]">
                      {qr.totalQuarterScore.toFixed(1)}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                      Eff {qr.efficiencyPct.toFixed(0)}% · DHU {qr.dhuPct.toFixed(1)}%
                    </div>
                  </div>
                );
              })}
              <div className="rounded-lg border border-blue-500/40 bg-blue-500/10 p-2.5">
                <div className="text-[11px] font-mono text-blue-700 dark:text-blue-300">
                  Yearly Final
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300">
                  {activeDetailRow.finalYearlyScore.toFixed(1)}
                </div>
                <div className="text-[10px] font-mono text-blue-700/80 dark:text-blue-300/80">
                  4Q Sum: {activeDetailRow.fourQuarterSum.toFixed(1)}
                </div>
              </div>
            </div>

            {/* Weighted Criteria Breakdown */}
            {(() => {
              const qDetail =
                activeCustomQuarterDetail || activeDetailRow.quarters[selectedQuarter];
              return (
                <div className="border border-[var(--color-border)] rounded-lg overflow-hidden">
                  <div className="bg-[var(--color-surface-2)] px-3 py-2 text-xs font-semibold text-[var(--color-text)] border-b border-[var(--color-border)]">
                    Weighted Assessment Criteria ({viewMode === 'yearly' ? `${year} Yearly Avg` : `${selectedQuarter} ${year} · Cutoff ${qDetail.assessmentDateIso}`})
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-[var(--color-surface-2)]/50 text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                      <tr>
                        <th className="text-left px-3 py-1.5 font-medium">Criteria</th>
                        <th className="text-right px-3 py-1.5 font-medium">Weight</th>
                        <th className="text-right px-3 py-1.5 font-medium">Actual Value</th>
                        <th className="text-right px-3 py-1.5 font-medium">Weighted Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)] font-mono tabular-nums">
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-[var(--color-text)]">
                          Target Efficiency (Daily SMV Rollup)
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text-muted)]">
                          {settings.weights.targetEfficiencyPct}%
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text)]">
                          {(viewMode === 'yearly' ? activeDetailRow.avgEfficiencyPct : qDetail.efficiencyPct).toFixed(1)}%
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-[var(--color-text)]">
                          {(
                            (Math.min(100, viewMode === 'yearly' ? activeDetailRow.avgEfficiencyPct : qDetail.efficiencyPct) *
                              settings.weights.targetEfficiencyPct) /
                            100
                          ).toFixed(2)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-[var(--color-text)]">
                          Quality Accuracy (Daily DHU / DGU)
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text-muted)]">
                          {settings.weights.qualityAccuracyPct}%
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text)]">
                          DHU {(viewMode === 'yearly' ? activeDetailRow.avgDhuPct : qDetail.dhuPct).toFixed(2)}% →{' '}
                          {(viewMode === 'yearly' ? activeDetailRow.avgQualityAccuracyPct : qDetail.qualityAccuracyPct).toFixed(1)}%
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-[var(--color-text)]">
                          {(
                            ((viewMode === 'yearly' ? activeDetailRow.avgQualityAccuracyPct : qDetail.qualityAccuracyPct) *
                              settings.weights.qualityAccuracyPct) /
                            100
                          ).toFixed(2)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-[var(--color-text)]">
                          Service Length (Auto from Join Date)
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text-muted)]">
                          {settings.weights.serviceLengthPct}%
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text)]">
                          {viewMode === 'yearly' ? activeDetailRow.serviceYearsLabel : qDetail.serviceYearsLabel} (
                          {viewMode === 'yearly' ? activeDetailRow.serviceScorePct : qDetail.serviceScorePct}%)
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-[var(--color-text)]">
                          {(
                            ((viewMode === 'yearly' ? activeDetailRow.serviceScorePct : qDetail.serviceScorePct) *
                              settings.weights.serviceLengthPct) /
                            100
                          ).toFixed(2)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-[var(--color-text)]">
                          Attendance (Quarterly Payroll Summary)
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text-muted)]">
                          {settings.weights.attendancePct}%
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text)]">
                          {(viewMode === 'yearly' ? activeDetailRow.avgAttendancePct : qDetail.attendancePct).toFixed(1)}%
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-[var(--color-text)]">
                          {qDetail.weightedAttendancePts.toFixed(2)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1.5 font-sans text-[var(--color-text)]">
                          Behavioral (Quarterly Review)
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text-muted)]">
                          {settings.weights.behavioralPct}%
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--color-text)]">
                          {(viewMode === 'yearly' ? activeDetailRow.avgBehavioralPct : qDetail.behavioralScorePct).toFixed(1)}%
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-[var(--color-text)]">
                          {qDetail.weightedBehavioralPts.toFixed(2)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {/* Process-wise Skill % Breakdown */}
            {(() => {
              const allProcs =
                viewMode === 'quarterly'
                  ? (activeCustomQuarterDetail || activeDetailRow.quarters[selectedQuarter])
                      .processBreakdown
                  : QUARTERS.flatMap(q => activeDetailRow.quarters[q].processBreakdown);
              const dedup = new Map(allProcs.map(p => [p.turagCode, p]));
              const list = Array.from(dedup.values());
              if (list.length === 0) return null;
              return (
                <div className="border border-[var(--color-border)] rounded-lg overflow-hidden">
                  <div className="bg-[var(--color-surface-2)] px-3 py-2 text-xs font-semibold text-[var(--color-text)] border-b border-[var(--color-border)]">
                    Process-Wise Skill % & Level Breakdown ({list.length} operations)
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-[var(--color-surface-2)]/50 text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                      <tr>
                        <th className="text-left px-3 py-1.5 font-medium">Turag / GSD Code</th>
                        <th className="text-left px-3 py-1.5 font-medium">Operation</th>
                        <th className="text-left px-3 py-1.5 font-medium">Level (Wt)</th>
                        <th className="text-right px-3 py-1.5 font-medium">Eff %</th>
                        <th className="text-right px-3 py-1.5 font-medium">DHU %</th>
                        <th className="text-right px-3 py-1.5 font-medium">Skill %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {list.map(p => (
                        <tr key={p.turagCode}>
                          <td className="px-3 py-1.5 font-mono text-[var(--color-text-muted)] whitespace-nowrap">
                            {p.turagCode} · {p.gsdCode}
                          </td>
                          <td className="px-3 py-1.5 text-[var(--color-text)]">{p.operationName}</td>
                          <td className="px-3 py-1.5 whitespace-nowrap text-[var(--color-text-muted)]">
                            {p.processLevel} ({p.weightFactor}x)
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[var(--color-text)]">
                            {p.avgEfficiencyPct.toFixed(1)}%
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[var(--color-text)]">
                            {p.avgDhuPct.toFixed(2)}%
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                            {p.processSkillPct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {/* Final Assessment & Management Decision Form */}
            <form
              onSubmit={handleSubmitDecision}
              className="border border-[var(--color-border)] rounded-lg p-3.5 space-y-3 bg-[var(--color-surface-2)]/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text)]">
                  <ClipboardCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Final Assessment & Management Decision ({viewMode === 'yearly' ? `Full Year ${year}` : `${selectedQuarter} ${year}`})
                </div>
                <div className="text-xs font-mono">
                  Current: <strong>{activeDetailRow.employee.currentGrade}</strong> · Eligible:{' '}
                  <strong className={gradeTextClass(activeDetailRow.eligibleGrade)}>
                    {activeDetailRow.eligibleGrade}
                  </strong>{' '}
                  ({activeDetailRow.eligibleDesignation})
                </div>
              </div>

              <div className="text-xs text-[var(--color-text)] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg px-3 py-2">
                <span className="text-[var(--color-text-muted)]">System Recommendation: </span>
                <span className="font-medium">{activeDetailRow.recommendation}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Final Decision
                  </label>
                  <select
                    value={decisionStatus}
                    onChange={e => setDecisionStatus(e.target.value as FinalDecisionStatus)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  >
                    {DECISION_STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Approved Final Grade
                  </label>
                  <select
                    value={approvedGrade}
                    onChange={e => setApprovedGrade(e.target.value as OperatorGradeCode)}
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  >
                    {GRADES.map(g => (
                      <option key={g} value={g}>Grade {g}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyGradeToMaster}
                      onChange={e => setApplyGradeToMaster(e.target.checked)}
                      className="rounded border-[var(--color-border)]"
                    />
                    Update Employee Current Grade
                  </label>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                    Management / IE Remarks
                  </label>
                  <input
                    type="text"
                    value={decisionRemarks}
                    onChange={e => setDecisionRemarks(e.target.value)}
                    placeholder="Record promotion justification, increment approval, or training plan..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedEmpId(null)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  Save Final Decision
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
