import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { IECadStoreState, OperatorMaster, TrainingRecord } from '../../types/ieCad';
import { ieCadRepository } from '../../services/ieCadRepository';
import { calculateOperationBulletin } from '../../calc/ob';
import { analyzeBulletinAllocationAndSkillGaps } from '../../calc/learningCurve';
import { OperatorSkillMatrixTab } from './OperatorSkillMatrixTab';
import { SkillGapAnalysisTab } from './SkillGapAnalysisTab';
import {
  DailyOperatorProductionDhuEntry,
  EmployeeMasterRecord,
  OperationLibraryItem,
  OperatorAssessmentDecision,
  OperatorExpertiseProfile,
  OperatorGradeCode,
  QuarterlyAttendanceBehavioralRecord,
  SkillAssessmentPersistedData,
  SkillMatrixSettings
} from '../../types/skillAssessment';
import {
  loadBaseTuragCsvEmployees,
  loadSkillAssessmentData,
  mergeEmployeesWithOverrides,
  saveSkillAssessmentData
} from '../../services/skillAssessmentStore';
import { SkillAssessmentDashboardTab } from './skill-assessment/SkillAssessmentDashboardTab';
import { DailyOperatorEntryTab } from './skill-assessment/DailyOperatorEntryTab';
import { QuarterlyPayrollBehavioralTab } from './skill-assessment/QuarterlyPayrollBehavioralTab';
import { OperationLibraryTab } from './skill-assessment/OperationLibraryTab';
import { EmployeeMasterTab } from './skill-assessment/EmployeeMasterTab';
import { SkillMatrixSettingsTab } from './skill-assessment/SkillMatrixSettingsTab';
import {
  Award,
  BookOpen,
  CalendarCheck2,
  ClipboardList,
  Grid,
  Loader2,
  Settings,
  TrendingDown,
  Users
} from 'lucide-react';

type SkillMenuTab =
  | 'assessment'
  | 'daily_entry'
  | 'attendance_behavioral'
  | 'operation_library'
  | 'employee_master'
  | 'skill_matrix'
  | 'skill_gap'
  | 'settings';

const IE_NAV_STORAGE_KEY = 'turag_v4_ie_cad_nav_state';
const SKILL_NAV_STORAGE_KEY = 'turag_v7_operator_skill_nav_state';

const VALID_TABS: SkillMenuTab[] = [
  'assessment',
  'daily_entry',
  'attendance_behavioral',
  'operation_library',
  'employee_master',
  'skill_matrix',
  'skill_gap',
  'settings'
];

function loadSavedActiveStyleId(): string | null {
  try {
    const raw = localStorage.getItem(IE_NAV_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { activeStyleId?: string | null };
      if (typeof parsed.activeStyleId === 'string') return parsed.activeStyleId;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadSavedSkillTab(): SkillMenuTab {
  try {
    const raw = localStorage.getItem(SKILL_NAV_STORAGE_KEY) as SkillMenuTab | null;
    if (raw && VALID_TABS.includes(raw)) return raw;
  } catch {
    // ignore
  }
  return 'assessment';
}

export const OperatorSkillMatrixWorkspace: React.FC = () => {
  const { profile, firebaseUser, activeCategory } = useAuth();
  const { setActiveTab } = useApp();
  const actorName = useMemo(() => {
    const base =
      profile?.displayName ||
      profile?.username ||
      firebaseUser?.displayName ||
      firebaseUser?.email ||
      activeCategory ||
      'IE Engineer';
    const roleSuffix = profile?.designation || profile?.category || activeCategory;
    if (roleSuffix && !base.toLowerCase().includes(roleSuffix.toLowerCase())) {
      return `${base} (${roleSuffix})`;
    }
    return base;
  }, [profile, firebaseUser, activeCategory]);

  const [store, setStore] = useState<IECadStoreState | null>(null);
  const [skillData, setSkillData] = useState<SkillAssessmentPersistedData | null>(null);
  const [csvEmployees, setCsvEmployees] = useState<EmployeeMasterRecord[]>([]);
  const [csvLoaded, setCsvLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<SkillMenuTab>(loadSavedSkillTab);
  const [activeStyleId, setActiveStyleId] = useState<string | null>(loadSavedActiveStyleId);

  useEffect(() => {
    try {
      localStorage.setItem(SKILL_NAV_STORAGE_KEY, activeSubTab);
    } catch {
      // ignore
    }
  }, [activeSubTab]);

  useEffect(() => {
    let mounted = true;
    void Promise.all([
      ieCadRepository.loadState(),
      loadSkillAssessmentData(),
      loadBaseTuragCsvEmployees()
    ]).then(([ieState, assessmentState, baseCsv]) => {
      if (!mounted) return;
      setStore(ieState);
      setSkillData(assessmentState);
      setCsvEmployees(baseCsv);
      setCsvLoaded(true);
      setActiveStyleId(prev => {
        if (prev && ieState.styles.some(s => s.id === prev && s.active !== false)) {
          return prev;
        }
        return ieState.styles.find(s => s.active !== false)?.id || ieState.styles[0]?.id || null;
      });
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const updateStore = useCallback(
    (updater: (prev: IECadStoreState) => IECadStoreState) => {
      setStore(prev => {
        if (!prev) return prev;
        const next = updater(prev);
        void ieCadRepository.saveState(next);
        return next;
      });
    },
    []
  );

  const updateSkillData = useCallback(
    (updater: (prev: SkillAssessmentPersistedData) => SkillAssessmentPersistedData) => {
      setSkillData(prev => {
        if (!prev) return prev;
        const next = updater(prev);
        void saveSkillAssessmentData(next);
        return next;
      });
    },
    []
  );

  const mergedEmployees = useMemo(() => {
    if (!skillData) return csvEmployees;
    return mergeEmployeesWithOverrides(
      csvEmployees,
      skillData.customEmployees,
      skillData.employeeGradeOverrides
    );
  }, [csvEmployees, skillData]);

  // Handlers for Skill Matrix V7 modules
  const handleSaveSettings = useCallback(
    (nextSettings: SkillMatrixSettings) => {
      updateSkillData(prev => ({ ...prev, settings: nextSettings }));
    },
    [updateSkillData]
  );

  const handleSaveOperations = useCallback(
    (nextOps: OperationLibraryItem[]) => {
      updateSkillData(prev => ({ ...prev, operationLibrary: nextOps }));
    },
    [updateSkillData]
  );

  const handleAddDailyEntries = useCallback(
    (newEntries: DailyOperatorProductionDhuEntry[]) => {
      updateSkillData(prev => ({
        ...prev,
        dailyEntries: [...newEntries, ...prev.dailyEntries]
      }));
    },
    [updateSkillData]
  );

  const handleDeleteDailyEntry = useCallback(
    (id: string) => {
      updateSkillData(prev => ({
        ...prev,
        dailyEntries: prev.dailyEntries.filter(e => e.id !== id)
      }));
    },
    [updateSkillData]
  );

  const handleSaveOperatorExpertise = useCallback(
    (profileRecord: OperatorExpertiseProfile) => {
      updateSkillData(prev => ({
        ...prev,
        operatorExpertise: {
          ...prev.operatorExpertise,
          [profileRecord.empId]: profileRecord
        }
      }));
    },
    [updateSkillData]
  );

  const handleUpsertQuarterlyRecords = useCallback(
    (items: QuarterlyAttendanceBehavioralRecord[]) => {
      updateSkillData(prev => {
        const map = new Map(prev.quarterlyRecords.map(r => [r.id, r]));
        items.forEach(item => map.set(item.id, item));
        return { ...prev, quarterlyRecords: Array.from(map.values()) };
      });
    },
    [updateSkillData]
  );

  const handleAddOrUpdateEmployees = useCallback(
    (records: EmployeeMasterRecord[]) => {
      updateSkillData(prev => {
        const map = new Map(prev.customEmployees.map(e => [e.empId, e]));
        records.forEach(r => map.set(r.empId, r));
        return { ...prev, customEmployees: Array.from(map.values()) };
      });
    },
    [updateSkillData]
  );

  const handleUpdateGradeOverride = useCallback(
    (empId: string, grade: OperatorGradeCode) => {
      updateSkillData(prev => ({
        ...prev,
        employeeGradeOverrides: { ...prev.employeeGradeOverrides, [empId]: grade }
      }));
    },
    [updateSkillData]
  );

  const handleSaveDecision = useCallback(
    (decision: OperatorAssessmentDecision, applyApprovedGradeToMaster?: boolean) => {
      updateSkillData(prev => {
        const map = new Map(prev.decisions.map(d => [d.id, d]));
        map.set(decision.id, decision);
        const nextOverrides =
          applyApprovedGradeToMaster && decision.approvedGrade
            ? { ...prev.employeeGradeOverrides, [decision.empId]: decision.approvedGrade }
            : prev.employeeGradeOverrides;
        return {
          ...prev,
          decisions: Array.from(map.values()),
          employeeGradeOverrides: nextOverrides
        };
      });
    },
    [updateSkillData]
  );

  const handleSyncLineToL1L5Matrix = useCallback(
    (lineEmployees: EmployeeMasterRecord[]) => {
      const now = new Date().toISOString();
      updateStore(prev => {
        const existingByOpId = new Map(prev.operators.map(o => [o.operatorId.toUpperCase(), o]));
        const nextOps: OperatorMaster[] = [...prev.operators];
        lineEmployees.forEach(emp => {
          const key = emp.empId.toUpperCase();
          if (!existingByOpId.has(key)) {
            nextOps.push({
              id: `opm-csv-${emp.empId}`,
              operatorId: emp.empId,
              name: emp.empName,
              department: emp.department,
              sewingLine: emp.subSection,
              designation: emp.designation,
              joiningDate: emp.joinDateIso || now.slice(0, 10),
              machineSpecializations: emp.machineSpecializations || ['SNLS', '4OL'],
              historicalEfficiencyPct: 75,
              active: true,
              createdBy: actorName,
              updatedBy: actorName,
              createdAt: now,
              updatedAt: now
            });
          }
        });
        return { ...prev, operators: nextOps };
      });
    },
    [actorName, updateStore]
  );

  const handleSelectStyleId = useCallback((nextStyleId: string) => {
    setActiveStyleId(nextStyleId);
    try {
      const raw = localStorage.getItem(IE_NAV_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      localStorage.setItem(
        IE_NAV_STORAGE_KEY,
        JSON.stringify({ ...parsed, activeStyleId: nextStyleId })
      );
    } catch {
      // ignore
    }
  }, []);

  const activeBulletin = useMemo(() => {
    if (!store) return null;
    if (activeStyleId) {
      const byStyle = store.bulletins.find(b => b.styleId === activeStyleId);
      if (byStyle) return byStyle;
    }
    return store.bulletins[0] || null;
  }, [store, activeStyleId]);

  const obResult = useMemo(() => {
    if (!store || !activeBulletin) return null;
    return calculateOperationBulletin({
      operations: activeBulletin.operations,
      chassisId: activeBulletin.chassisId,
      chassisList: store.chassisList,
      machines: store.machines,
      machineAliases: store.machineAliases,
      targetEfficiencyPct: activeBulletin.targetEfficiencyPct,
      estimatedQty: activeBulletin.estimatedQty,
      buyer: activeBulletin.customer,
      styleNo: activeBulletin.styleNo,
      costingBasis: activeBulletin.costingBasis,
      qtyEfficiencyBands: store.lookups.qtyEfficiencyBands,
      settings: store.settings
    });
  }, [store, activeBulletin]);

  const skillGapSummary = useMemo(() => {
    if (!store || !activeBulletin || !obResult) return null;
    return analyzeBulletinAllocationAndSkillGaps({
      bulletin: activeBulletin,
      obResult,
      operators: store.operators,
      assessments: store.skillAssessments,
      config: store.learningCurveConfig
    });
  }, [store, activeBulletin, obResult]);

  const handleScheduleTraining = useCallback(
    (
      record: Omit<TrainingRecord, 'id' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'>
    ) => {
      const now = new Date().toISOString();
      const newRecord: TrainingRecord = {
        ...record,
        id: `trn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdBy: actorName,
        updatedBy: actorName,
        createdAt: now,
        updatedAt: now
      };
      updateStore(prev => ({
        ...prev,
        trainingHistory: [newRecord, ...prev.trainingHistory]
      }));
    },
    [actorName, updateStore]
  );

  const handleNavigateToAllocation = useCallback(() => {
    try {
      localStorage.setItem(
        IE_NAV_STORAGE_KEY,
        JSON.stringify({
          topSection: 'workspace',
          workspaceTab: 'allocation',
          activeStyleId: activeBulletin?.styleId || activeStyleId
        })
      );
    } catch {
      // ignore
    }
    setActiveTab('ie_cad');
  }, [activeBulletin, activeStyleId, setActiveTab]);

  if (loading || !store || !skillData) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-xs text-[var(--color-text-muted)]">
        <Loader2 className="w-4 h-4 animate-spin text-[#009080]" />
        <span>Loading Operator Skill Matrix & Assessment Engine...</span>
      </div>
    );
  }

  const gapCount = skillGapSummary
    ? skillGapSummary.trainingRequiredCount + skillGapSummary.reassignmentRecommendedCount
    : 0;
  const isLocked = activeBulletin?.status === 'Locked';
  const showStyleSelector = activeSubTab === 'skill_matrix' || activeSubTab === 'skill_gap';

  const navItems: Array<{
    id: SkillMenuTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'assessment',
      label: 'Skill Assessment',
      icon: <Award className="w-3.5 h-3.5" />
    },
    {
      id: 'daily_entry',
      label: 'Eff, Quality & Expertise',
      icon: <ClipboardList className="w-3.5 h-3.5" />
    },
    {
      id: 'attendance_behavioral',
      label: 'Attendance & Behavioral',
      icon: <CalendarCheck2 className="w-3.5 h-3.5" />
    },
    {
      id: 'operation_library',
      label: 'Operation Library',
      icon: <BookOpen className="w-3.5 h-3.5" />
    },
    {
      id: 'employee_master',
      label: `Employee Master (${mergedEmployees.length.toLocaleString()})`,
      icon: <Users className="w-3.5 h-3.5" />
    },
    {
      id: 'skill_matrix',
      label: 'Skill Matrix (L1–L5)',
      icon: <Grid className="w-3.5 h-3.5" />
    },
    {
      id: 'skill_gap',
      label: gapCount > 0 ? `Skill Gap (${gapCount})` : 'Skill Gap Analysis',
      icon: <TrendingDown className="w-3.5 h-3.5" />
    },
    {
      id: 'settings',
      label: 'Settings & Rules',
      icon: <Settings className="w-3.5 h-3.5" />
    }
  ];

  return (
    <div className="w-full max-w-[1920px] min-h-[calc(100vh-53px)] mx-auto px-4 py-3.5 space-y-4 print:p-0 print:max-w-none print:min-h-0">
      {/* Top Bar */}
      <div className="print:hidden space-y-2.5 border-b border-[var(--color-border)] pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-[#009080] shrink-0" />
              <h1 className="text-base font-bold tracking-tight text-[var(--color-text)] whitespace-nowrap">
                Operator Skill Matrix
              </h1>
            </div>

            {showStyleSelector && activeBulletin && (
              <div className="flex items-center gap-2 text-xs">
                <select
                  value={activeBulletin.styleId}
                  onChange={e => handleSelectStyleId(e.target.value)}
                  aria-label="Select Style Bulletin"
                  className="px-2.5 py-1 rounded bg-[var(--color-surface)] border border-[var(--color-border)] font-mono font-semibold text-[var(--color-text)] cursor-pointer"
                >
                  {store.styles
                    .filter(s => s.active !== false)
                    .map(s => (
                      <option key={s.id} value={s.id}>
                        {s.styleNo} — {s.buyer} ({s.productType})
                      </option>
                    ))}
                </select>
                <span className="text-[var(--color-text-muted)] hidden sm:inline">
                  Rev{' '}
                  <strong className="text-[var(--color-text)] font-mono">
                    {activeBulletin.revision}
                  </strong>{' '}
                  ·{' '}
                  <strong
                    className={
                      activeBulletin.status === 'Locked'
                        ? 'text-amber-600 dark:text-amber-400'
                        : activeBulletin.status === 'Approved'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-blue-600 dark:text-blue-400'
                    }
                  >
                    {activeBulletin.status}
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)] hidden md:flex items-center gap-3">
            <span>
              Eff <strong className="text-[var(--color-text)]">{skillData.settings.weights.targetEfficiencyPct}%</strong>
            </span>
            <span>
              Quality/DHU <strong className="text-[var(--color-text)]">{skillData.settings.weights.qualityAccuracyPct}%</strong>
            </span>
            <span>
              Service <strong className="text-[var(--color-text)]">{skillData.settings.weights.serviceLengthPct}%</strong>
            </span>
            <span>
              Attend <strong className="text-[var(--color-text)]">{skillData.settings.weights.attendancePct}%</strong>
            </span>
            <span>
              Behav <strong className="text-[var(--color-text)]">{skillData.settings.weights.behavioralPct}%</strong>
            </span>
          </div>
        </div>

        {/* Sub-module Navigation Bar */}
        <nav className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {navItems.map(tab => {
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`px-2.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] font-medium'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* 1. Skill Assessment & 4-Quarter Yearly Rating */}
      {activeSubTab === 'assessment' && (
        <SkillAssessmentDashboardTab
          employees={mergedEmployees}
          operations={skillData.operationLibrary}
          dailyEntries={skillData.dailyEntries}
          quarterlyRecords={skillData.quarterlyRecords}
          decisions={skillData.decisions}
          settings={skillData.settings}
          currentUserName={actorName}
          onSaveDecision={handleSaveDecision}
        />
      )}

      {/* 2. Target Efficiency, Quality Accuracy (DHU) & Process/Machine Expertise */}
      {activeSubTab === 'daily_entry' && (
        <DailyOperatorEntryTab
          employees={mergedEmployees}
          operations={skillData.operationLibrary}
          entries={skillData.dailyEntries}
          operatorExpertise={skillData.operatorExpertise}
          settings={skillData.settings}
          currentUserName={actorName}
          onAddEntries={handleAddDailyEntries}
          onDeleteEntry={handleDeleteDailyEntry}
          onSaveOperatorExpertise={handleSaveOperatorExpertise}
        />
      )}

      {/* 3. Quarterly Payroll Attendance & Behavioral Review */}
      {activeSubTab === 'attendance_behavioral' && (
        <QuarterlyPayrollBehavioralTab
          employees={mergedEmployees}
          records={skillData.quarterlyRecords}
          settings={skillData.settings}
          currentUserName={actorName}
          onUpsertRecords={handleUpsertQuarterlyRecords}
        />
      )}

      {/* 4. Operation Library (Turag & GSD Basis) */}
      {activeSubTab === 'operation_library' && (
        <OperationLibraryTab
          operations={skillData.operationLibrary}
          settings={skillData.settings}
          onSaveOperations={handleSaveOperations}
        />
      )}

      {/* 5. Operator / Employee Master Library */}
      {activeSubTab === 'employee_master' && (
        <EmployeeMasterTab
          employees={mergedEmployees}
          csvLoaded={csvLoaded}
          settings={skillData.settings}
          operations={skillData.operationLibrary}
          dailyEntries={skillData.dailyEntries}
          quarterlyRecords={skillData.quarterlyRecords}
          decisions={skillData.decisions}
          operatorExpertise={skillData.operatorExpertise}
          onAddOrUpdateEmployees={handleAddOrUpdateEmployees}
          onUpdateGradeOverride={handleUpdateGradeOverride}
          onSyncLineToL1L5Matrix={handleSyncLineToL1L5Matrix}
        />
      )}

      {/* 6. Existing L1-L5 Operator Skill Matrix */}
      {activeSubTab === 'skill_matrix' && (
        <OperatorSkillMatrixTab
          store={store}
          activeBulletin={activeBulletin}
          actorName={actorName}
          canApprove={true}
          onUpdateStore={updateStore}
        />
      )}

      {/* 7. Existing Skill Gap Analysis */}
      {activeSubTab === 'skill_gap' && activeBulletin && skillGapSummary && (
        <SkillGapAnalysisTab
          bulletin={activeBulletin}
          skillGapSummary={skillGapSummary}
          operators={store.operators}
          assessments={store.skillAssessments}
          trainingHistory={store.trainingHistory}
          readOnly={isLocked}
          onScheduleTraining={handleScheduleTraining}
          onNavigateToAllocation={handleNavigateToAllocation}
          onNavigateToSkillMatrix={() => setActiveSubTab('skill_matrix')}
        />
      )}

      {activeSubTab === 'skill_gap' && (!activeBulletin || !skillGapSummary) && (
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-8 text-center text-xs text-[var(--color-text-muted)]">
          No operation bulletin found. Create a style bulletin in IE Engineering to run Skill Gap Analysis.
        </div>
      )}

      {/* 8. Settings & Rules Engine */}
      {activeSubTab === 'settings' && (
        <SkillMatrixSettingsTab
          settings={skillData.settings}
          currentUserName={actorName}
          onSaveSettings={handleSaveSettings}
        />
      )}
    </div>
  );
};
