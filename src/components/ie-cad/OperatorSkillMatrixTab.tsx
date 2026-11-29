import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  IECadStoreState,
  OperationBulletin,
  OperatorMaster,
  OperatorSkillAssessment,
  SkillAssessmentHistoryEntry,
  SkillLevel,
  TrainingRecord
} from '../../types/ieCad';
import {
  SKILL_LEVEL_MASTERS,
  SKILL_LEVEL_RANK,
  computeOperatorOverallSkill,
  normalizeOperationKey
} from '../../calc/learningCurve';
import {
  Plus,
  Search,
  Check,
  X,
  Download,
  Upload,
  History,
  GraduationCap,
  Edit3,
  ShieldCheck
} from 'lucide-react';

interface OperatorSkillMatrixTabProps {
  store: IECadStoreState;
  activeBulletin: OperationBulletin | null;
  actorName: string;
  canApprove: boolean;
  onUpdateStore: (updater: (prev: IECadStoreState) => IECadStoreState) => void;
}

export function getSkillBadgeClasses(level: SkillLevel | null): string {
  switch (level) {
    case 'L1':
      return 'bg-red-600 text-white border-red-700';
    case 'L2':
      return 'bg-orange-500 text-white border-orange-600';
    case 'L3':
      return 'bg-amber-400 text-slate-950 border-amber-500';
    case 'L4':
      return 'bg-emerald-600 text-white border-emerald-700';
    case 'L5':
      return 'bg-blue-600 text-white border-blue-700';
    default:
      return 'bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-[var(--color-border)]';
  }
}

export const OperatorSkillMatrixTab: React.FC<OperatorSkillMatrixTabProps> = ({
  store,
  activeBulletin,
  actorName,
  canApprove,
  onUpdateStore
}) => {
  const [subView, setSubView] = useState<'matrix' | 'availability' | 'history' | 'training'>('matrix');
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [lineFilter, setLineFilter] = useState('All');
  const [opFilter, setOpFilter] = useState('All');
  const [levelFilter, setLevelFilter] = useState<'All' | SkillLevel>('All');
  const [machineFilter, setMachineFilter] = useState('All');
  const [scopeToBulletin, setScopeToBulletin] = useState<boolean>(true);

  // Add/Edit Operator modal
  const [showOperatorModal, setShowOperatorModal] = useState(false);
  const [editingOperatorId, setEditingOperatorId] = useState<string | null>(null);
  const [opModalError, setOpModalError] = useState<string | null>(null);
  const [opForm, setOpForm] = useState({
    operatorId: '',
    name: '',
    department: 'Sewing - Intimates',
    sewingLine: 'Line 01',
    designation: 'Sewing Operator',
    joiningDate: new Date().toISOString().slice(0, 10),
    machineSpecializations: 'SNLS',
    historicalEfficiencyPct: 70
  });

  // Cell Assessment Modal
  const [assessModal, setAssessModal] = useState<{
    operator: OperatorMaster;
    operationKey: string;
    operationTitle: string;
    machineCode?: string;
    existing?: OperatorSkillAssessment;
  } | null>(null);
  const [assessLevel, setAssessLevel] = useState<SkillLevel>('L3');
  const [assessNotes, setAssessNotes] = useState('');
  const [autoApproveOnSave, setAutoApproveOnSave] = useState(true);

  const [importMessage, setImportMessage] = useState<string | null>(null);

  const activeOperators = useMemo(
    () => store.operators.filter(o => o.active !== false),
    [store.operators]
  );

  // Build unique operation columns for the Skill Matrix
  const matrixOperations = useMemo(() => {
    const map = new Map<string, { key: string; title: string; machineCode: string }>();

    if (scopeToBulletin && activeBulletin && activeBulletin.operations.length > 0) {
      activeBulletin.operations.forEach(r => {
        const key = normalizeOperationKey(r.customId, r.operationDescription);
        if (!key || map.has(key)) return;
        map.set(key, {
          key,
          title: r.operationDescription || key,
          machineCode: r.machineCode
        });
      });
    } else {
      store.skillAssessments.forEach(a => {
        const key = a.operationKey.trim().toUpperCase();
        if (!key || map.has(key)) return;
        map.set(key, {
          key,
          title: a.operationTitle,
          machineCode: a.machineCode || 'SNLS'
        });
      });
      activeBulletin?.operations.forEach(r => {
        const key = normalizeOperationKey(r.customId, r.operationDescription);
        if (!key || map.has(key)) return;
        map.set(key, {
          key,
          title: r.operationDescription || key,
          machineCode: r.machineCode
        });
      });
    }
    return Array.from(map.values());
  }, [scopeToBulletin, activeBulletin, store.skillAssessments]);

  const departments = useMemo(
    () => Array.from(new Set(activeOperators.map(o => o.department).filter(Boolean))).sort(),
    [activeOperators]
  );
  const sewingLines = useMemo(
    () => Array.from(new Set(activeOperators.map(o => o.sewingLine).filter(Boolean))).sort(),
    [activeOperators]
  );
  const machineTypes = useMemo(() => {
    const set = new Set<string>();
    activeOperators.forEach(o => o.machineSpecializations.forEach(m => set.add(m.toUpperCase())));
    return Array.from(set).sort();
  }, [activeOperators]);

  // Quick lookup map: `${operator.id}::${operationKey}` -> OperatorSkillAssessment
  const assessmentLookup = useMemo(() => {
    const map = new Map<string, OperatorSkillAssessment>();
    store.skillAssessments.forEach(a => {
      if (a.status === 'Rejected') return;
      const k = `${a.operatorId}::${a.operationKey.trim().toUpperCase()}`;
      const existing = map.get(k);
      if (!existing || a.status === 'Approved') {
        map.set(k, a);
      }
    });
    return map;
  }, [store.skillAssessments]);

  const filteredOperators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeOperators.filter(op => {
      if (deptFilter !== 'All' && op.department !== deptFilter) return false;
      if (lineFilter !== 'All' && op.sewingLine !== lineFilter) return false;
      if (
        machineFilter !== 'All' &&
        !op.machineSpecializations.some(m => m.toUpperCase() === machineFilter)
      ) {
        return false;
      }
      if (q) {
        const hit =
          op.operatorId.toLowerCase().includes(q) ||
          op.name.toLowerCase().includes(q) ||
          op.designation.toLowerCase().includes(q) ||
          op.sewingLine.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (opFilter !== 'All') {
        const assess = assessmentLookup.get(`${op.id}::${opFilter}`);
        if (!assess) return false;
        if (levelFilter !== 'All' && assess.skillLevel !== levelFilter) return false;
      } else if (levelFilter !== 'All') {
        const overall = computeOperatorOverallSkill(op.id, store.skillAssessments);
        const hasAnyAtLevel = store.skillAssessments.some(
          a => a.operatorId === op.id && a.status !== 'Rejected' && a.skillLevel === levelFilter
        );
        if (overall.overallLevel !== levelFilter && !hasAnyAtLevel) return false;
      }
      return true;
    });
  }, [
    activeOperators,
    deptFilter,
    lineFilter,
    machineFilter,
    searchQuery,
    opFilter,
    levelFilter,
    assessmentLookup,
    store.skillAssessments
  ]);

  // Multi-Skill Dashboard Metrics (Section 9)
  const kpis = useMemo(() => {
    let skilledCount = 0;
    let multiSkillCount = 0;
    let traineeCount = 0;
    activeOperators.forEach(op => {
      const ov = computeOperatorOverallSkill(op.id, store.skillAssessments);
      if (SKILL_LEVEL_RANK[ov.overallLevel] >= 3) skilledCount += 1;
      else traineeCount += 1;
      if (ov.multiSkilled) multiSkillCount += 1;
    });

    const pendingApprovals = store.skillAssessments.filter(a => a.status === 'Pending').length;
    const activeTrainings = store.trainingHistory.filter(t => t.status !== 'Completed').length;

    // Count skill gaps on operations where fewer than 2 operators are qualified (L3+)
    const opsWithShortage = matrixOperations.filter(opCol => {
      const qualifiedOps = activeOperators.filter(o => {
        const a = assessmentLookup.get(`${o.id}::${opCol.key}`);
        return a && a.status === 'Approved' && SKILL_LEVEL_RANK[a.skillLevel] >= 3;
      }).length;
      return qualifiedOps < 2;
    }).length;

    return {
      totalOperators: activeOperators.length,
      skilledCount,
      multiSkillCount,
      traineeCount,
      opsWithShortage,
      activeTrainings,
      pendingApprovals
    };
  }, [activeOperators, store.skillAssessments, store.trainingHistory, matrixOperations, assessmentLookup]);

  // Operation-wise Skill Availability breakdown
  const operationAvailability = useMemo(() => {
    return matrixOperations.map(opCol => {
      const counts: Record<SkillLevel, number> = { L1: 0, L2: 0, L3: 0, L4: 0, L5: 0 };
      activeOperators.forEach(op => {
        const a = assessmentLookup.get(`${op.id}::${opCol.key}`);
        if (a && a.status === 'Approved') {
          counts[a.skillLevel] += 1;
        }
      });
      const qualified = counts.L3 + counts.L4 + counts.L5;
      return { ...opCol, counts, qualified, totalAssessed: qualified + counts.L1 + counts.L2 };
    });
  }, [matrixOperations, activeOperators, assessmentLookup]);

  // --- Handlers ---
  const openAddOperator = () => {
    setEditingOperatorId(null);
    const nextSeq = store.operators.length + 1;
    setOpForm({
      operatorId: `OP-${String(nextSeq).padStart(3, '0')}`,
      name: '',
      department: 'Sewing - Intimates',
      sewingLine: activeBulletin?.lineNumber || 'Line 01',
      designation: 'Sewing Operator',
      joiningDate: new Date().toISOString().slice(0, 10),
      machineSpecializations: 'SNLS',
      historicalEfficiencyPct: 70
    });
    setOpModalError(null);
    setShowOperatorModal(true);
  };

  const openEditOperator = (op: OperatorMaster) => {
    setEditingOperatorId(op.id);
    setOpForm({
      operatorId: op.operatorId,
      name: op.name,
      department: op.department,
      sewingLine: op.sewingLine,
      designation: op.designation,
      joiningDate: op.joiningDate,
      machineSpecializations: op.machineSpecializations.join(', '),
      historicalEfficiencyPct: op.historicalEfficiencyPct
    });
    setOpModalError(null);
    setShowOperatorModal(true);
  };

  const handleSaveOperator = (e: React.FormEvent) => {
    e.preventDefault();
    const code = opForm.operatorId.trim().toUpperCase();
    const name = opForm.name.trim();
    if (!code || !name) {
      setOpModalError('Operator ID and Name are required.');
      return;
    }
    const dup = store.operators.find(
      o => o.operatorId.trim().toUpperCase() === code && o.id !== editingOperatorId
    );
    if (dup) {
      setOpModalError(`Duplicate Operator ID "${code}" already exists.`);
      return;
    }

    const now = new Date().toISOString();
    const machines = opForm.machineSpecializations
      .split(',')
      .map(m => m.trim().toUpperCase())
      .filter(Boolean);

    onUpdateStore(prev => {
      if (editingOperatorId) {
        return {
          ...prev,
          operators: prev.operators.map(o =>
            o.id === editingOperatorId
              ? {
                  ...o,
                  operatorId: code,
                  name,
                  department: opForm.department.trim(),
                  sewingLine: opForm.sewingLine.trim(),
                  designation: opForm.designation.trim(),
                  joiningDate: opForm.joiningDate,
                  machineSpecializations: machines.length > 0 ? machines : ['SNLS'],
                  historicalEfficiencyPct: Math.max(10, Math.min(130, Number(opForm.historicalEfficiencyPct) || 70)),
                  updatedBy: actorName,
                  updatedAt: now
                }
              : o
          )
        };
      }
      const created: OperatorMaster = {
        id: `opm-${Date.now()}`,
        operatorId: code,
        name,
        department: opForm.department.trim() || 'Sewing',
        sewingLine: opForm.sewingLine.trim() || 'Line 01',
        designation: opForm.designation.trim() || 'Sewing Operator',
        joiningDate: opForm.joiningDate || now.slice(0, 10),
        machineSpecializations: machines.length > 0 ? machines : ['SNLS'],
        historicalEfficiencyPct: Math.max(10, Math.min(130, Number(opForm.historicalEfficiencyPct) || 70)),
        active: true,
        createdBy: actorName,
        updatedBy: actorName,
        createdAt: now,
        updatedAt: now
      };
      return { ...prev, operators: [created, ...prev.operators] };
    });

    setShowOperatorModal(false);
  };

  const openAssessCell = (
    operator: OperatorMaster,
    opCol: { key: string; title: string; machineCode: string }
  ) => {
    const existing = assessmentLookup.get(`${operator.id}::${opCol.key}`);
    setAssessModal({
      operator,
      operationKey: opCol.key,
      operationTitle: opCol.title,
      machineCode: opCol.machineCode,
      existing
    });
    setAssessLevel(existing?.skillLevel || 'L3');
    setAssessNotes(existing?.notes || '');
    setAutoApproveOnSave(canApprove);
  };

  const handleSaveAssessment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessModal) return;
    const now = new Date().toISOString();
    const status = canApprove && autoApproveOnSave ? 'Approved' : 'Pending';

    onUpdateStore(prev => {
      const existing = assessModal.existing;
      const assessId = existing?.id || `ska-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

      const nextAssessment: OperatorSkillAssessment = {
        id: assessId,
        operatorId: assessModal.operator.id,
        operationKey: assessModal.operationKey,
        operationTitle: assessModal.operationTitle,
        machineCode: assessModal.machineCode,
        skillLevel: assessLevel,
        status,
        assessedBy: actorName,
        assessedAt: now,
        approvedBy: status === 'Approved' ? actorName : undefined,
        approvedAt: status === 'Approved' ? now : undefined,
        notes: assessNotes.trim() || undefined,
        createdBy: existing?.createdBy || actorName,
        createdAt: existing?.createdAt || now,
        updatedBy: actorName,
        updatedAt: now
      };

      const historyEntry: SkillAssessmentHistoryEntry = {
        id: `skh-${Date.now()}`,
        assessmentId: assessId,
        operatorId: assessModal.operator.id,
        operationKey: assessModal.operationKey,
        operationTitle: assessModal.operationTitle,
        previousLevel: existing?.skillLevel,
        newLevel: assessLevel,
        status,
        actor: actorName,
        timestamp: now,
        note: assessNotes.trim() || (status === 'Approved' ? 'Assessed & approved by IE' : 'Submitted for IE approval')
      };

      const nextAssessments = existing
        ? prev.skillAssessments.map(a => (a.id === existing.id ? nextAssessment : a))
        : [...prev.skillAssessments, nextAssessment];

      return {
        ...prev,
        skillAssessments: nextAssessments,
        skillAssessmentHistory: [historyEntry, ...prev.skillAssessmentHistory]
      };
    });

    setAssessModal(null);
  };

  const handleApproveAssessment = (assess: OperatorSkillAssessment, approve: boolean) => {
    if (!canApprove) return;
    const now = new Date().toISOString();
    const nextStatus = approve ? 'Approved' : 'Rejected';
    onUpdateStore(prev => ({
      ...prev,
      skillAssessments: prev.skillAssessments.map(a =>
        a.id === assess.id
          ? {
              ...a,
              status: nextStatus,
              approvedBy: actorName,
              approvedAt: now,
              updatedBy: actorName,
              updatedAt: now
            }
          : a
      ),
      skillAssessmentHistory: [
        {
          id: `skh-${Date.now()}`,
          assessmentId: assess.id,
          operatorId: assess.operatorId,
          operationKey: assess.operationKey,
          operationTitle: assess.operationTitle,
          previousLevel: assess.skillLevel,
          newLevel: assess.skillLevel,
          status: nextStatus,
          actor: actorName,
          timestamp: now,
          note: approve ? 'Approved by authorized IE' : 'Rejected by authorized IE'
        },
        ...prev.skillAssessmentHistory
      ]
    }));
  };

  const handleUpdateTrainingStatus = (recordId: string, status: TrainingRecord['status']) => {
    const now = new Date().toISOString();
    onUpdateStore(prev => ({
      ...prev,
      trainingHistory: prev.trainingHistory.map(t =>
        t.id === recordId ? { ...t, status, updatedBy: actorName, updatedAt: now } : t
      )
    }));
  };

  // --- Excel Export & Import ---
  const handleExportMatrixExcel = () => {
    const rows = filteredOperators.map(op => {
      const ov = computeOperatorOverallSkill(op.id, store.skillAssessments);
      const base: Record<string, string | number> = {
        'Operator ID': op.operatorId,
        'Operator Name': op.name,
        Department: op.department,
        'Sewing Line': op.sewingLine,
        Designation: op.designation,
        'Joining Date': op.joiningDate,
        'Machine Specialization': op.machineSpecializations.join(', '),
        'Qualified Ops (L3+)': ov.qualifiedCount,
        'Overall Skill': `${ov.overallLevel} (${ov.overallClassification})`,
        'Historical Eff %': op.historicalEfficiencyPct
      };
      matrixOperations.forEach(opCol => {
        const a = assessmentLookup.get(`${op.id}::${opCol.key}`);
        base[opCol.key] = a ? `${a.skillLevel}${a.status === 'Pending' ? ' (Pending)' : ''}` : '—';
      });
      return base;
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Operator Skill Matrix');
    XLSX.writeFile(wb, `Turag_Operator_Skill_Matrix_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleImportOperatorsExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMessage(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
      const now = new Date().toISOString();
      let added = 0;

      onUpdateStore(prev => {
        const existingCodes = new Set(prev.operators.map(o => o.operatorId.trim().toUpperCase()));
        const createdList: OperatorMaster[] = [];
        jsonRows.forEach((r, idx) => {
          const code = String(r['Operator ID'] || r['operatorId'] || '').trim().toUpperCase();
          const name = String(r['Operator Name'] || r['name'] || '').trim();
          if (!code || !name || existingCodes.has(code)) return;
          existingCodes.add(code);
          added += 1;
          createdList.push({
            id: `opm-imp-${Date.now()}-${idx}`,
            operatorId: code,
            name,
            department: String(r['Department'] || 'Sewing').trim(),
            sewingLine: String(r['Sewing Line'] || 'Line 01').trim(),
            designation: String(r['Designation'] || 'Sewing Operator').trim(),
            joiningDate: String(r['Joining Date'] || now.slice(0, 10)).slice(0, 10),
            machineSpecializations: String(r['Machine Specialization'] || 'SNLS')
              .split(',')
              .map(m => m.trim().toUpperCase())
              .filter(Boolean),
            historicalEfficiencyPct: Math.max(
              20,
              Math.min(120, Number(r['Historical Eff %']) || 70)
            ),
            active: true,
            createdBy: actorName,
            updatedBy: actorName,
            createdAt: now,
            updatedAt: now
          });
        });
        return { ...prev, operators: [...createdList, ...prev.operators] };
      });

      setImportMessage(`Imported ${added} new unique operator(s) from ${file.name}.`);
    } catch {
      setImportMessage('Unable to parse Excel file. Ensure columns include "Operator ID" and "Operator Name".');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* Multi-Skill Operator Dashboard KPI Strip (Section 9) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Total Operators</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {kpis.totalOperators}
          </div>
        </div>
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Skilled (L3–L5)</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {kpis.skilledCount}
          </div>
        </div>
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Multi-Skill (≥3 Ops)</div>
          <div className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
            {kpis.multiSkillCount}
          </div>
        </div>
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Trainees (L1–L2)</div>
          <div className="text-xl font-bold font-mono tabular-nums text-orange-600 dark:text-orange-400 mt-0.5">
            {kpis.traineeCount}
          </div>
        </div>
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Ops w/ Skill Gap</div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
            {kpis.opsWithShortage}
          </div>
        </div>
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Training / Pending IE</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {kpis.activeTrainings}{' '}
            <span className="text-xs font-normal text-[var(--color-text-muted)]">
              / {kpis.pendingApprovals} pending
            </span>
          </div>
        </div>
      </div>

      {/* 5-Level Skill Legend + Sub-view Switch & Actions */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'matrix', label: 'Operator Skill Matrix' },
              { id: 'availability', label: 'Operation Skill Availability' },
              { id: 'training', label: `Training History (${store.trainingHistory.length})` },
              { id: 'history', label: `Assessment Audit (${store.skillAssessmentHistory.length})` }
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubView(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                subView === tab.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] font-medium'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer font-medium">
            <Upload className="w-3.5 h-3.5" />
            <span>Import Excel</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportOperatorsExcel}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={handleExportMatrixExcel}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={openAddOperator}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Operator</span>
          </button>
        </div>
      </div>

      {/* 5-Level Skill Classification Reference Strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-[11px]">
        <span className="font-semibold text-[var(--color-text)]">Skill Levels:</span>
        {SKILL_LEVEL_MASTERS.map(m => (
          <span key={m.level} className="inline-flex items-center gap-1.5 text-[var(--color-text-muted)]">
            <span
              className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] border ${getSkillBadgeClasses(
                m.level
              )}`}
            >
              {m.level}
            </span>
            <strong className="text-[var(--color-text)]">{m.classification}</strong>
            <span className="hidden xl:inline">— {m.description}</span>
          </span>
        ))}
      </div>

      {importMessage && (
        <div className="px-3 py-2 rounded-lg border border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs flex items-center justify-between">
          <span>{importMessage}</span>
          <button type="button" onClick={() => setImportMessage(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ================= VIEW 1: OPERATOR SKILL MATRIX ================= */}
      {subView === 'matrix' && (
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
          {/* Multi-Dimensional Filter Bar */}
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search ID, name, line..."
                className="pl-8 pr-2.5 py-1.5 w-48 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] focus:outline-none focus:border-blue-500"
              />
            </div>

            <select
              value={deptFilter}
              onChange={e => setDeptFilter(e.target.value)}
              className="px-2 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
            >
              <option value="All">All Departments</option>
              {departments.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            <select
              value={lineFilter}
              onChange={e => setLineFilter(e.target.value)}
              className="px-2 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
            >
              <option value="All">All Sewing Lines</option>
              {sewingLines.map(l => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>

            <select
              value={machineFilter}
              onChange={e => setMachineFilter(e.target.value)}
              className="px-2 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
            >
              <option value="All">All Machines</option>
              {machineTypes.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <select
              value={opFilter}
              onChange={e => setOpFilter(e.target.value)}
              className="px-2 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] max-w-[180px]"
            >
              <option value="All">All Operations</option>
              {matrixOperations.map(o => (
                <option key={o.key} value={o.key}>{o.key} — {o.title.slice(0, 32)}</option>
              ))}
            </select>

            <select
              value={levelFilter}
              onChange={e => setLevelFilter(e.target.value as 'All' | SkillLevel)}
              className="px-2 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
            >
              <option value="All">All Skill Levels</option>
              {SKILL_LEVEL_MASTERS.map(m => (
                <option key={m.level} value={m.level}>{m.level} — {m.classification}</option>
              ))}
            </select>

            <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-[var(--color-text-muted)] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={scopeToBulletin}
                onChange={e => setScopeToBulletin(e.target.checked)}
                className="accent-blue-600"
              />
              <span>Current Style Ops Only</span>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                  <th className="py-2.5 px-3 sticky left-0 bg-[var(--color-surface-2)] z-10 min-w-[200px]">
                    Operator (ID · Name)
                  </th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Dept · Line</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Designation · Joined</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Machines</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Qual. Ops</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Overall Skill</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap" title="Historical actual production efficiency — separate from skill certification">
                    Hist. Eff %
                  </th>
                  {matrixOperations.map(opCol => (
                    <th
                      key={opCol.key}
                      title={`${opCol.key}: ${opCol.title} (${opCol.machineCode})`}
                      className="py-2 px-2 text-center min-w-[92px] border-l border-[var(--color-border)]"
                    >
                      <div className="font-mono text-[11px] text-[var(--color-text)]">{opCol.key}</div>
                      <div className="text-[10px] font-normal truncate max-w-[92px]">
                        {opCol.title}
                      </div>
                    </th>
                  ))}
                  <th className="py-2.5 px-2 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {filteredOperators.map(op => {
                  const overall = computeOperatorOverallSkill(op.id, store.skillAssessments);
                  return (
                    <tr key={op.id} className="hover:bg-[var(--color-surface-2)]/50">
                      <td className="py-2 px-3 sticky left-0 bg-[var(--color-surface)] z-10">
                        <div className="font-mono font-bold text-blue-600 dark:text-blue-400">
                          {op.operatorId}
                        </div>
                        <div className="font-semibold text-[var(--color-text)]">{op.name}</div>
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <div className="text-[var(--color-text)]">{op.sewingLine}</div>
                        <div className="text-[11px] text-[var(--color-text-muted)]">{op.department}</div>
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <div className="text-[var(--color-text)]">{op.designation}</div>
                        <div className="text-[11px] font-mono text-[var(--color-text-muted)]">{op.joiningDate}</div>
                      </td>
                      <td className="py-2 px-2.5 font-mono text-[11px] text-[var(--color-text-muted)]">
                        {op.machineSpecializations.join(', ')}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">
                        {overall.qualifiedCount}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded font-mono font-bold text-[10px] border mr-1.5 ${getSkillBadgeClasses(
                            overall.overallLevel
                          )}`}
                        >
                          {overall.overallLevel}
                        </span>
                        <span className="text-[11px] text-[var(--color-text-muted)]">
                          {overall.overallClassification}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">
                        {op.historicalEfficiencyPct}%
                      </td>

                      {matrixOperations.map(opCol => {
                        const assess = assessmentLookup.get(`${op.id}::${opCol.key}`);
                        return (
                          <td
                            key={opCol.key}
                            className="py-1.5 px-1.5 text-center border-l border-[var(--color-border)]"
                          >
                            <div className="flex flex-col items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openAssessCell(op, opCol)}
                                title={
                                  assess
                                    ? `${assess.skillLevel} (${assess.status}) · Assessed by ${assess.assessedBy}. Click to update.`
                                    : `Click to assess ${op.name} on ${opCol.key}`
                                }
                                className={`px-2 py-1 rounded text-[11px] font-mono font-bold border transition-opacity hover:opacity-85 cursor-pointer ${getSkillBadgeClasses(
                                  assess?.skillLevel || null
                                )}`}
                              >
                                {assess ? assess.skillLevel : '+'}
                              </button>
                              {assess?.status === 'Pending' && (
                                <div className="flex items-center gap-1">
                                  <span className="text-[9px] text-amber-600 dark:text-amber-400 font-semibold">
                                    Pending
                                  </span>
                                  {canApprove && (
                                    <>
                                      <button
                                        type="button"
                                        title="Approve Skill Rating"
                                        onClick={() => handleApproveAssessment(assess, true)}
                                        className="p-0.5 rounded bg-emerald-600 text-white cursor-pointer"
                                      >
                                        <Check className="w-2.5 h-2.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Reject Skill Rating"
                                        onClick={() => handleApproveAssessment(assess, false)}
                                        className="p-0.5 rounded bg-rose-600 text-white cursor-pointer"
                                      >
                                        <X className="w-2.5 h-2.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        );
                      })}

                      <td className="py-2 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => openEditOperator(op)}
                          title="Edit operator profile"
                          className="p-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredOperators.length === 0 && (
                  <tr>
                    <td
                      colSpan={8 + matrixOperations.length}
                      className="py-8 text-center text-[var(--color-text-muted)]"
                    >
                      No operators match the active filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= VIEW 2: OPERATION-WISE SKILL AVAILABILITY ================= */}
      {subView === 'availability' && (
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)]">
            <h3 className="text-sm font-bold text-[var(--color-text)]">Operation-wise Approved Skill Availability</h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              Count of certified operators across L1–L5 for each operation (only IE-approved ratings count toward qualified capacity)
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                  <th className="py-2.5 px-3">Operation Code</th>
                  <th className="py-2.5 px-3">Operation Title</th>
                  <th className="py-2.5 px-3">Machine</th>
                  <th className="py-2.5 px-2 text-right text-red-600 dark:text-red-400">L1</th>
                  <th className="py-2.5 px-2 text-right text-orange-600 dark:text-orange-400">L2</th>
                  <th className="py-2.5 px-2 text-right text-amber-600 dark:text-amber-400">L3</th>
                  <th className="py-2.5 px-2 text-right text-emerald-600 dark:text-emerald-400">L4</th>
                  <th className="py-2.5 px-2 text-right text-blue-600 dark:text-blue-400">L5</th>
                  <th className="py-2.5 px-3 text-right">Qualified (L3–L5)</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] font-mono tabular-nums">
                {operationAvailability.map(row => (
                  <tr key={row.key}>
                    <td className="py-2 px-3 font-bold">{row.key}</td>
                    <td className="py-2 px-3 font-sans text-[var(--color-text)]">{row.title}</td>
                    <td className="py-2 px-3">{row.machineCode}</td>
                    <td className="py-2 px-2 text-right">{row.counts.L1}</td>
                    <td className="py-2 px-2 text-right">{row.counts.L2}</td>
                    <td className="py-2 px-2 text-right">{row.counts.L3}</td>
                    <td className="py-2 px-2 text-right">{row.counts.L4}</td>
                    <td className="py-2 px-2 text-right">{row.counts.L5}</td>
                    <td className="py-2 px-3 text-right font-bold">{row.qualified}</td>
                    <td className="py-2 px-3 font-sans">
                      {row.qualified >= 3 ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Healthy Pool</span>
                      ) : row.qualified >= 1 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">Low Backup</span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">Critical Shortage</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= VIEW 3: TRAINING HISTORY ================= */}
      {subView === 'training' && (
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-sm font-bold text-[var(--color-text)]">Operator Training History &amp; Skill Upgradation</h3>
              <p className="text-xs text-[var(--color-text-muted)]">
                Tracks active &amp; completed operator upskilling scheduled from Skill Gap Analysis
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                  <th className="py-2.5 px-3">Operator</th>
                  <th className="py-2.5 px-3">Operation</th>
                  <th className="py-2.5 px-3">Skill Target</th>
                  <th className="py-2.5 px-3">Trainer</th>
                  <th className="py-2.5 px-3">Schedule</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {store.trainingHistory.map(tr => {
                  const op = store.operators.find(o => o.id === tr.operatorId);
                  return (
                    <tr key={tr.id}>
                      <td className="py-2 px-3">
                        <div className="font-mono font-bold text-blue-600 dark:text-blue-400">
                          {op?.operatorId || tr.operatorId}
                        </div>
                        <div className="font-medium">{op?.name || 'Unknown'}</div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-mono text-[11px] font-semibold">{tr.operationKey}</div>
                        <div className="text-[11px] text-[var(--color-text-muted)]">{tr.operationTitle}</div>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border ${getSkillBadgeClasses(tr.currentLevel)}`}>
                          {tr.currentLevel}
                        </span>
                        <span className="mx-1.5 text-[var(--color-text-muted)]">→</span>
                        <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border ${getSkillBadgeClasses(tr.targetLevel)}`}>
                          {tr.targetLevel}
                        </span>
                      </td>
                      <td className="py-2 px-3">{tr.trainerName}</td>
                      <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                        {tr.startDate} → {tr.expectedEndDate}
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={tr.status}
                          onChange={e =>
                            handleUpdateTrainingStatus(
                              tr.id,
                              e.target.value as TrainingRecord['status']
                            )
                          }
                          className="px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-xs font-medium"
                        >
                          <option value="Planned">Planned</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                        </select>
                      </td>
                      <td className="py-2 px-3 text-[var(--color-text-muted)]">{tr.remarks || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= VIEW 4: ASSESSMENT AUDIT HISTORY ================= */}
      {subView === 'history' && (
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--color-text-muted)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--color-text)]">Skill Assessment Audit Trail</h3>
              <p className="text-xs text-[var(--color-text-muted)]">
                Immutable chronological log of skill assessments, upgrades, and IE approvals
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Operator</th>
                  <th className="py-2.5 px-3">Operation</th>
                  <th className="py-2.5 px-3">Change</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {store.skillAssessmentHistory.map(h => {
                  const op = store.operators.find(o => o.id === h.operatorId);
                  return (
                    <tr key={h.id}>
                      <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                        {h.timestamp.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td className="py-2 px-3 font-medium">
                        {op ? `${op.operatorId} · ${op.name}` : h.operatorId}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">{h.operationKey}</td>
                      <td className="py-2 px-3 font-mono">
                        {h.previousLevel || 'New'} → <strong>{h.newLevel}</strong>
                      </td>
                      <td className="py-2 px-3 font-semibold">{h.status}</td>
                      <td className="py-2 px-3">{h.actor}</td>
                      <td className="py-2 px-3 text-[var(--color-text-muted)]">{h.note || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= ADD / EDIT OPERATOR MODAL ================= */}
      {showOperatorModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--color-text)]">
                {editingOperatorId ? 'Edit Operator Master Record' : 'Add Operator to Skill Matrix'}
              </h3>
              <button
                type="button"
                onClick={() => setShowOperatorModal(false)}
                className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveOperator} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-[var(--color-text-muted)] mb-1">Operator ID *</span>
                  <input
                    type="text"
                    required
                    value={opForm.operatorId}
                    onChange={e => setOpForm(f => ({ ...f, operatorId: e.target.value.toUpperCase() }))}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold"
                  />
                </label>
                <label className="block">
                  <span className="block text-[var(--color-text-muted)] mb-1">Operator Name *</span>
                  <input
                    type="text"
                    required
                    value={opForm.name}
                    onChange={e => setOpForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)]"
                  />
                </label>
                <label className="block">
                  <span className="block text-[var(--color-text-muted)] mb-1">Department</span>
                  <input
                    type="text"
                    value={opForm.department}
                    onChange={e => setOpForm(f => ({ ...f, department: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)]"
                  />
                </label>
                <label className="block">
                  <span className="block text-[var(--color-text-muted)] mb-1">Sewing Line</span>
                  <input
                    type="text"
                    value={opForm.sewingLine}
                    onChange={e => setOpForm(f => ({ ...f, sewingLine: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)]"
                  />
                </label>
                <label className="block">
                  <span className="block text-[var(--color-text-muted)] mb-1">Designation</span>
                  <input
                    type="text"
                    value={opForm.designation}
                    onChange={e => setOpForm(f => ({ ...f, designation: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)]"
                  />
                </label>
                <label className="block">
                  <span className="block text-[var(--color-text-muted)] mb-1">Joining Date</span>
                  <input
                    type="date"
                    value={opForm.joiningDate}
                    onChange={e => setOpForm(f => ({ ...f, joiningDate: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono"
                  />
                </label>
                <label className="block">
                  <span className="block text-[var(--color-text-muted)] mb-1">Machine Specialization (comma-separated)</span>
                  <input
                    type="text"
                    value={opForm.machineSpecializations}
                    onChange={e => setOpForm(f => ({ ...f, machineSpecializations: e.target.value }))}
                    placeholder="SNLS, OL4TH, FLCB"
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono"
                  />
                </label>
                <label className="block">
                  <span className="block text-[var(--color-text-muted)] mb-1">Historical Efficiency % (Performance)</span>
                  <input
                    type="number"
                    min={10}
                    max={130}
                    value={opForm.historicalEfficiencyPct}
                    onChange={e => setOpForm(f => ({ ...f, historicalEfficiencyPct: Number(e.target.value) || 70 }))}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-right"
                  />
                </label>
              </div>
              {opModalError && (
                <div className="p-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400">
                  {opModalError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowOperatorModal(false)}
                  className="px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  Save Operator
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= SKILL ASSESSMENT MODAL ================= */}
      {assessModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-[var(--color-text)]">Skill Level Assessment</h3>
              </div>
              <button
                type="button"
                onClick={() => setAssessModal(null)}
                className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] space-y-1">
              <div>
                Operator: <strong>{assessModal.operator.operatorId} · {assessModal.operator.name}</strong>
              </div>
              <div>
                Operation: <strong className="font-mono">{assessModal.operationKey}</strong> — {assessModal.operationTitle}
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)]">
                Historical Efficiency: {assessModal.operator.historicalEfficiencyPct}% (certified skill rating stays separate from production efficiency)
              </div>
            </div>
            <form onSubmit={handleSaveAssessment} className="space-y-3">
              <div>
                <span className="block font-semibold text-[var(--color-text)] mb-1.5">Select Certified Skill Level</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {SKILL_LEVEL_MASTERS.map(m => (
                    <button
                      key={m.level}
                      type="button"
                      onClick={() => setAssessLevel(m.level)}
                      className={`py-2 rounded border font-mono font-bold text-xs transition-all cursor-pointer ${
                        assessLevel === m.level
                          ? `${getSkillBadgeClasses(m.level)} ring-2 ring-offset-1 ring-blue-500`
                          : 'bg-[var(--color-bg)] border-[var(--color-border)] text-[var(--color-text)]'
                      }`}
                    >
                      {m.level}
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 text-[11px] text-[var(--color-text-muted)]">
                  {SKILL_LEVEL_MASTERS.find(m => m.level === assessLevel)?.classification} —{' '}
                  {SKILL_LEVEL_MASTERS.find(m => m.level === assessLevel)?.description}
                </div>
              </div>
              <label className="block">
                <span className="block text-[var(--color-text-muted)] mb-1">Assessment Notes</span>
                <textarea
                  rows={2}
                  value={assessNotes}
                  onChange={e => setAssessNotes(e.target.value)}
                  placeholder="Observation on stitch consistency, cycle rhythm, quality check..."
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)]"
                />
              </label>
              {canApprove && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoApproveOnSave}
                    onChange={e => setAutoApproveOnSave(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <span>Approve certification immediately as authorized IE ({actorName})</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssessModal(null)}
                  className="px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  Save Assessment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
