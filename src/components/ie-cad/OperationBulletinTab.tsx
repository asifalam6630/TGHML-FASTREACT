import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Style } from '../../types';
import {
  IEChassis,
  IEMachine,
  IEMachineAlias,
  IEOperation,
  LearningCurveConfig,
  OperationBulletin,
  OperationComplexity,
  OBOperationRow,
  OperatorMaster,
  OperatorSkillAssessment,
  QualityCriticality,
  SkillLevel
} from '../../types/ieCad';
import { OBCalculationResult } from '../../calc/ob';
import {
  getLearningProfileForComplexity,
  getSkillMatrixOperatorsForOperationRow,
  pickBestSkillMatrixOperatorForRow,
  RowSkillMatrixOperatorOption
} from '../../calc/learningCurve';
import { getSkillBadgeClasses } from './OperatorSkillMatrixTab';
import { OP_ALLOCATION_SIGNOFFS } from './ManpowerAllocationTab';
import {
  Plus,
  Trash2,
  GripVertical,
  AlertTriangle,
  Pencil,
  RotateCcw,
  Lock,
  Search,
  Link2,
  Image as ImageIcon,
  CheckCircle2,
  Sliders,
  Maximize2,
  X
} from 'lucide-react';

interface OperationBulletinTabProps {
  bulletin: OperationBulletin;
  obResult: OBCalculationResult;
  operationsMaster: IEOperation[];
  machinesMaster: IEMachine[];
  machineAliases?: IEMachineAlias[];
  chassisList: IEChassis[];
  units: string[];
  buyers: string[];
  productTypes: string[];
  layoutByUsers: string[];
  costingBases: string[];
  planningStyles: Style[];
  operators?: OperatorMaster[];
  skillAssessments?: OperatorSkillAssessment[];
  learningConfig?: LearningCurveConfig;
  readOnly: boolean;
  onUpdateBulletin: (patch: Partial<OperationBulletin>) => void;
  onUpdateOperations: (rows: OBOperationRow[]) => void;
  onSelectPlanningStyle: (style: Style) => void;
}

function fmtDec(n: number, decimals: number): string {
  const f = 10 ** decimals;
  return (Math.round((n + 1e-12) * f) / f).toFixed(decimals);
}

const COMPLEXITY_OPTIONS: OperationComplexity[] = [
  'Basic',
  'Semi-Critical',
  'Moderate',
  'Complex'
];
const SKILL_LEVEL_OPTIONS: SkillLevel[] = ['L1', 'L2', 'L3', 'L4', 'L5'];
const QUALITY_OPTIONS: QualityCriticality[] = ['Low', 'Medium', 'High', 'Critical'];
const LEARNING_CURVE_HOUR_OPTIONS = [8, 9, 10, 11, 12] as const;
const LEARNING_CURVE_DAYS = [
  { day: 1, dayLabel: 'Day-1', effPct: 55 },
  { day: 2, dayLabel: 'Day-2', effPct: 60 },
  { day: 3, dayLabel: 'Day-3', effPct: 65 },
  { day: 4, dayLabel: 'Day-4', effPct: 70 },
  { day: 5, dayLabel: 'Day-5', effPct: 75 },
  { day: 6, dayLabel: 'Day-6', effPct: 80 },
  { day: 7, dayLabel: 'Day-7', effPct: 85 },
  { day: 8, dayLabel: 'Day-8', effPct: 90 },
  { day: 9, dayLabel: 'Day-9', effPct: 95 },
  { day: 10, dayLabel: 'Day-10', effPct: 100 }
] as const;

interface AssignedOperatorEntry {
  id?: string;
  name: string;
}

function getRowAssignedOperators(
  row: OBOperationRow,
  operators: OperatorMaster[]
): AssignedOperatorEntry[] {
  const entries: AssignedOperatorEntry[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (id: string | undefined, name: string | undefined) => {
    const cleanId = (id || '').trim() || undefined;
    let cleanName = (name || '').trim();
    let resolvedId = cleanId;

    if (resolvedId && !cleanName) {
      const matched = operators.find(o => o.id === resolvedId);
      if (matched) cleanName = matched.name;
    } else if (!resolvedId && cleanName) {
      const matched = operators.find(
        o => o.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (matched) {
        resolvedId = matched.id;
        cleanName = matched.name;
      }
    }

    if (!resolvedId && !cleanName) return;
    const dedupeKey = resolvedId ? `id:${resolvedId}` : `name:${cleanName.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    entries.push({ id: resolvedId, name: cleanName || resolvedId || '' });
  };

  if (Array.isArray(row.assignedOperatorIds) || Array.isArray(row.operatorNames)) {
    const ids = row.assignedOperatorIds || [];
    const names = row.operatorNames || [];
    const maxLen = Math.max(ids.length, names.length);
    for (let i = 0; i < maxLen; i += 1) {
      pushUnique(ids[i], names[i]);
    }
    return entries;
  }

  if (row.assignedOperatorId) {
    const matched = operators.find(o => o.id === row.assignedOperatorId);
    pushUnique(row.assignedOperatorId, matched?.name || row.operatorName);
    return entries;
  }

  if ((row.operatorName || '').trim()) {
    row.operatorName!
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(part => pushUnique(undefined, part));
  }

  return entries;
}

function buildRowOperatorPatch(entries: AssignedOperatorEntry[]): Partial<OBOperationRow> {
  const deduped: AssignedOperatorEntry[] = [];
  const seen = new Set<string>();
  entries.forEach(entry => {
    const id = entry.id?.trim() || undefined;
    const name = entry.name.trim();
    if (!id && !name) return;
    const key = id ? `id:${id}` : `name:${name.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    deduped.push({ id, name: name || id || '' });
  });

  return {
    assignedOperatorIds: deduped
      .map(e => e.id)
      .filter((id): id is string => Boolean(id)),
    operatorNames: deduped.map(e => e.name),
    assignedOperatorId: deduped[0]?.id,
    operatorName: deduped.map(e => e.name).join(', ')
  };
}

export const OperationBulletinTab: React.FC<OperationBulletinTabProps> = ({
  bulletin,
  obResult,
  operationsMaster,
  machinesMaster,
  machineAliases = [],
  chassisList,
  units,
  buyers,
  productTypes,
  layoutByUsers,
  costingBases,
  planningStyles,
  operators = [],
  skillAssessments = [],
  learningConfig,
  readOnly,
  onUpdateBulletin,
  onUpdateOperations,
  onSelectPlanningStyle
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [opSearchRowId, setOpSearchRowId] = useState<string | null>(null);
  const [opSearchQuery, setOpSearchQuery] = useState<string>('');
  const [stylePickerOpen, setStylePickerOpen] = useState(false);
  const [stylePickerQuery, setStylePickerQuery] = useState('');
  const [showSkillLearningCols, setShowSkillLearningCols] = useState(true);
  const [previewImageOpen, setPreviewImageOpen] = useState(false);
  const [selectedLearningHours, setSelectedLearningHours] = useState<number[]>([8, 9, 10]);
  const [bucketLossHour, setBucketLossHour] = useState<number>(8);
  const [hoveredLearningDay, setHoveredLearningDay] = useState<number | null>(null);

  const toggleLearningHour = (hr: number) => {
    setSelectedLearningHours(prev => {
      if (prev.includes(hr)) {
        if (prev.length <= 1) return prev;
        return prev.filter(h => h !== hr);
      }
      return [...prev, hr].sort((a, b) => a - b);
    });
  };

  const matchedPlanningStyle = useMemo(
    () =>
      planningStyles.find(
        s => s.code.trim().toUpperCase() === bulletin.styleNo.trim().toUpperCase()
      ) || null,
    [planningStyles, bulletin.styleNo]
  );

  const resolvedStyleImageUrl = matchedPlanningStyle?.imageDataUrl || bulletin.imageDataUrl || '';

  const filteredPlanningStyles = useMemo(() => {
    const q = stylePickerQuery.trim().toLowerCase();
    if (!q) return planningStyles;
    return planningStyles.filter(
      s =>
        s.code.toLowerCase().includes(q) ||
        s.buyer.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
    );
  }, [planningStyles, stylePickerQuery]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || readOnly) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateBulletin({ imageDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const activeOperations = useMemo(
    () => operationsMaster.filter(o => o.active !== false),
    [operationsMaster]
  );

  const activeMachines = useMemo(
    () => machinesMaster.filter(m => m.active !== false),
    [machinesMaster]
  );

  const filteredMasterOps = useMemo(() => {
    const q = opSearchQuery.trim().toLowerCase();
    if (!q) return activeOperations.slice(0, 40);
    return activeOperations
      .filter(
        o =>
          o.title.toLowerCase().includes(q) ||
          o.customId.toLowerCase().includes(q) ||
          o.machineName.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [activeOperations, opSearchQuery]);

  const autoPopulatedBulletinIdsRef = useRef<Set<string>>(new Set());

  // Precompute Skill Matrix operator options per operation row (filtered & ranked by operation, machine, skill level)
  const rowOperatorOptionsMap = useMemo(() => {
    const map = new Map<string, RowSkillMatrixOperatorOption[]>();
    if (operators.length === 0) return map;

    bulletin.operations.forEach(row => {
      const otherAssigned = new Set<string>();
      bulletin.operations.forEach(other => {
        if (other.id !== row.id) {
          getRowAssignedOperators(other, operators).forEach(entry => {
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
  }, [bulletin.operations, operators, skillAssessments, machineAliases]);

  // Auto-populate unassigned operation rows once per bulletin load based on Skill Matrix expertise & required skill level
  useEffect(() => {
    if (readOnly || operators.length === 0 || bulletin.operations.length === 0) return;
    if (autoPopulatedBulletinIdsRef.current.has(bulletin.id)) return;
    autoPopulatedBulletinIdsRef.current.add(bulletin.id);

    const hasUnassigned = bulletin.operations.some(
      r => getRowAssignedOperators(r, operators).length === 0
    );
    if (!hasUnassigned) return;

    const usedOperatorIds = new Set<string>();
    bulletin.operations.forEach(r => {
      getRowAssignedOperators(r, operators).forEach(entry => {
        if (entry.id) usedOperatorIds.add(entry.id);
      });
    });

    let changed = false;
    const nextRows = bulletin.operations.map(row => {
      if (getRowAssignedOperators(row, operators).length > 0) {
        return row;
      }
      const best = pickBestSkillMatrixOperatorForRow({
        row,
        operators,
        assessments: skillAssessments,
        machineAliases,
        otherAssignedOperatorIds: usedOperatorIds
      });
      if (!best) return row;
      usedOperatorIds.add(best.operator.id);
      changed = true;
      return {
        ...row,
        ...buildRowOperatorPatch([{ id: best.operator.id, name: best.operator.name }])
      };
    });

    if (changed) {
      onUpdateOperations(nextRows);
    }
  }, [bulletin.id, bulletin.operations, operators, skillAssessments, machineAliases, readOnly, onUpdateOperations]);

  const getOtherAssignedOperatorIds = (excludeRowId?: string): Set<string> => {
    const ids = new Set<string>();
    bulletin.operations.forEach(r => {
      if (r.id !== excludeRowId) {
        getRowAssignedOperators(r, operators).forEach(entry => {
          if (entry.id) ids.add(entry.id);
        });
      }
    });
    return ids;
  };

  const handleAddRow = () => {
    if (readOnly) return;
    const baseRow: OBOperationRow = {
      id: `oprow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      operationDescription: '',
      rfaFlag: false,
      machineCode: 'SNLS',
      smv: 0.5,
      actualLoading: null,
      remark: '',
      requiredSkillLevel: 'L3'
    };
    const autoPick = pickBestSkillMatrixOperatorForRow({
      row: baseRow,
      operators,
      assessments: skillAssessments,
      machineAliases,
      otherAssignedOperatorIds: getOtherAssignedOperatorIds()
    });
    const newRow: OBOperationRow = autoPick
      ? {
          ...baseRow,
          ...buildRowOperatorPatch([{ id: autoPick.operator.id, name: autoPick.operator.name }])
        }
      : baseRow;
    onUpdateOperations([...bulletin.operations, newRow]);
  };

  const handleRemoveRow = (rowId: string) => {
    if (readOnly) return;
    onUpdateOperations(bulletin.operations.filter(r => r.id !== rowId));
  };

  const handleSelectMasterOperation = (rowId: string, op: IEOperation) => {
    if (readOnly) return;
    const otherAssigned = getOtherAssignedOperatorIds(rowId);
    onUpdateOperations(
      bulletin.operations.map(r => {
        if (r.id !== rowId) return r;
        const updated: OBOperationRow = {
          ...r,
          operationId: op.id,
          customId: op.customId,
          operationDescription: op.title,
          machineCode: op.machineName,
          smv: op.smv,
          masterSmv: op.smv,
          masterMachineCode: op.machineName,
          smvEdited: false,
          machineEdited: false
        };
        const existingOps = getRowAssignedOperators(r, operators);
        if (existingOps.length <= 1) {
          const autoPick = pickBestSkillMatrixOperatorForRow({
            row: updated,
            operators,
            assessments: skillAssessments,
            machineAliases,
            otherAssignedOperatorIds: otherAssigned
          });
          if (autoPick) {
            Object.assign(
              updated,
              buildRowOperatorPatch([{ id: autoPick.operator.id, name: autoPick.operator.name }])
            );
          }
        }
        return updated;
      })
    );
    setOpSearchRowId(null);
    setOpSearchQuery('');
  };

  const handleRowFieldChange = (rowId: string, patch: Partial<OBOperationRow>) => {
    if (readOnly) return;
    const otherAssigned = getOtherAssignedOperatorIds(rowId);
    const isExplicitOperatorPatch =
      Object.prototype.hasOwnProperty.call(patch, 'assignedOperatorId') ||
      Object.prototype.hasOwnProperty.call(patch, 'operatorName') ||
      Object.prototype.hasOwnProperty.call(patch, 'assignedOperatorIds') ||
      Object.prototype.hasOwnProperty.call(patch, 'operatorNames');

    onUpdateOperations(
      bulletin.operations.map(r => {
        if (r.id !== rowId) return r;
        const next: OBOperationRow = { ...r, ...patch };
        if (patch.smv !== undefined && r.masterSmv !== undefined) {
          next.smvEdited = Math.abs(patch.smv - r.masterSmv) > 1e-6;
        }
        if (patch.machineCode !== undefined && r.masterMachineCode !== undefined) {
          next.machineEdited =
            patch.machineCode.trim().toUpperCase() !== r.masterMachineCode.trim().toUpperCase();
        }
        if (patch.complexity !== undefined && learningConfig) {
          const profile = getLearningProfileForComplexity(patch.complexity, learningConfig);
          next.expectedLearningDays = profile.learningDurationDays;
          next.initialEfficiencyPct = profile.initialEfficiencyPct;
          next.targetEfficiencyPct = profile.targetEfficiencyPct;
        }

        const existingAssignedCount = getRowAssignedOperators(r, operators).length;

        // Auto-select matching Skill Matrix operator when skill level, machine, or operation changes (if 0 or 1 operator currently assigned)
        const shouldAutoMatch =
          !isExplicitOperatorPatch &&
          existingAssignedCount <= 1 &&
          operators.length > 0 &&
          (patch.requiredSkillLevel !== undefined ||
            patch.machineCode !== undefined ||
            patch.customId !== undefined ||
            patch.complexity !== undefined);

        if (shouldAutoMatch) {
          const autoPick = pickBestSkillMatrixOperatorForRow({
            row: next,
            operators,
            assessments: skillAssessments,
            machineAliases,
            otherAssignedOperatorIds: otherAssigned
          });
          if (autoPick) {
            Object.assign(
              next,
              buildRowOperatorPatch([{ id: autoPick.operator.id, name: autoPick.operator.name }])
            );
          }
        } else if (
          !isExplicitOperatorPatch &&
          existingAssignedCount <= 1 &&
          patch.operationDescription !== undefined &&
          operators.length > 0
        ) {
          const autoPick = pickBestSkillMatrixOperatorForRow({
            row: next,
            operators,
            assessments: skillAssessments,
            machineAliases,
            otherAssignedOperatorIds: otherAssigned
          });
          if (autoPick && (autoPick.operationMatched || existingAssignedCount === 0)) {
            Object.assign(
              next,
              buildRowOperatorPatch([{ id: autoPick.operator.id, name: autoPick.operator.name }])
            );
          }
        }

        return next;
      })
    );
  };

  const handleAddOperatorToRow = (rowId: string, operatorId: string) => {
    if (readOnly || !operatorId) return;
    const row = bulletin.operations.find(r => r.id === rowId);
    const picked = operators.find(o => o.id === operatorId);
    if (!row || !picked) return;
    const current = getRowAssignedOperators(row, operators);
    handleRowFieldChange(
      rowId,
      buildRowOperatorPatch([...current, { id: picked.id, name: picked.name }])
    );
  };

  const handleRemoveOperatorFromRow = (rowId: string, removeIdx: number) => {
    if (readOnly) return;
    const row = bulletin.operations.find(r => r.id === rowId);
    if (!row) return;
    const current = getRowAssignedOperators(row, operators);
    const next = current.filter((_, i) => i !== removeIdx);
    handleRowFieldChange(rowId, buildRowOperatorPatch(next));
  };

  const handleAutoFillOperatorsForRow = (rowId: string, targetSlots: number) => {
    if (readOnly) return;
    const row = bulletin.operations.find(r => r.id === rowId);
    if (!row) return;
    const current = getRowAssignedOperators(row, operators);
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

    handleRowFieldChange(rowId, buildRowOperatorPatch([...current, ...additions]));
  };

  const handleRoundAllActualLoadings = () => {
    if (readOnly) return;
    onUpdateOperations(
      bulletin.operations.map((r, idx) => {
        const calc = obResult.rows[idx];
        const base = calc?.actualLoading ?? 0;
        const rounded = r.rfaFlag ? 0 : Math.max(1, Math.round(base));
        return { ...r, actualLoading: rounded };
      })
    );
  };

  const handleResetActualLoadings = () => {
    if (readOnly) return;
    onUpdateOperations(bulletin.operations.map(r => ({ ...r, actualLoading: null })));
  };

  const handleDropRow = (targetIdx: number) => {
    if (readOnly || dragIndex === null || dragIndex === targetIdx) {
      setDragIndex(null);
      return;
    }
    const next = [...bulletin.operations];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(targetIdx, 0, moved);
    onUpdateOperations(next);
    setDragIndex(null);
  };

  const { summary, machineRequirements, costing } = obResult;
  const maxBarTgt = Math.max(
    summary.pcsPerHour * 1.15,
    ...obResult.rows.map(r => r.tgtForActualLoading),
    1
  );

  // Shared Learning Curve & Bucket Loss calculation (Day-1 55% through Day-10 100%)
  const activeBucketLossHour = selectedLearningHours.includes(bucketLossHour)
    ? bucketLossHour
    : selectedLearningHours[0] || 8;

  const learningCurveAnalytics = useMemo(() => {
    const base100PerHr =
      summary.lineBalanceSmv > 0 ? (60 / summary.lineBalanceSmv) * summary.manpower : 0;
    const benchmarkEffPct = Math.min(100, Math.max(55, bulletin.targetEfficiencyPct || 100));
    const targetPerHr = base100PerHr * (benchmarkEffPct / 100);
    const targetDayPcs = targetPerHr * activeBucketLossHour;

    const rows = LEARNING_CURVE_DAYS.map(item => {
      const exactPerHr = base100PerHr * (item.effPct / 100);
      const plannedDayPcs = exactPerHr * activeBucketLossHour;
      const lossEffPct = Math.max(0, benchmarkEffPct - item.effPct);
      const bucketLossPcs = Math.max(0, Math.round(targetDayPcs) - Math.round(plannedDayPcs));
      const bucketLossStdHrs =
        summary.lineBalanceSmv > 0 ? (bucketLossPcs * summary.lineBalanceSmv) / 60 : 0;
      return {
        ...item,
        exactPerHr,
        plannedDayPcs: Math.round(plannedDayPcs),
        targetDayPcs: Math.round(targetDayPcs),
        lossEffPct,
        bucketLossPcs,
        bucketLossStdHrs
      };
    });

    const totalBucketLossPcs = rows.reduce((s, r) => s + r.bucketLossPcs, 0);
    const totalTargetHorizonPcs = rows.reduce((s, r) => s + r.targetDayPcs, 0);
    const totalBucketLossStdHrs = rows.reduce((s, r) => s + r.bucketLossStdHrs, 0);
    const bucketLossPctOfTarget =
      totalTargetHorizonPcs > 0 ? (totalBucketLossPcs / totalTargetHorizonPcs) * 100 : 0;
    const stabilizationRow =
      rows.find(r => r.effPct >= benchmarkEffPct) || rows[rows.length - 1];

    return {
      base100PerHr,
      benchmarkEffPct,
      targetDayPcs: Math.round(targetDayPcs),
      rows,
      totalBucketLossPcs,
      totalBucketLossStdHrs,
      bucketLossPctOfTarget,
      stabilizationDayLabel: stabilizationRow.dayLabel
    };
  }, [
    summary.lineBalanceSmv,
    summary.manpower,
    bulletin.targetEfficiencyPct,
    activeBucketLossHour
  ]);

  return (
    <div className="space-y-6">
      {readOnly && (
        <div className="px-4 py-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            This bulletin is <strong>Locked</strong> (Rev {bulletin.revision}). Use <strong>Revise</strong> in the header to create an editable next revision.
          </span>
        </div>
      )}

      {/* 4-Column OBD Header Grid (Excel OBD rows 3–9 + Style Library Picture) */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {/* Column 1: Style / Unit / Layout / Core Metrics */}
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2 items-start">
              <label className="text-[var(--color-text-muted)] font-medium pt-1.5">
                Style No
                <span className="block text-[10px] font-normal text-blue-600 dark:text-blue-400">
                  {matchedPlanningStyle ? 'Linked to Style Library' : 'Auto-syncs to Library'}
                </span>
              </label>
              <div className="relative">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    disabled={readOnly}
                    value={bulletin.styleNo}
                    placeholder="Enter or pick style..."
                    onChange={e => onUpdateBulletin({ styleNo: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-semibold text-[var(--color-text)] disabled:opacity-65"
                  />
                  {!readOnly && (
                    <button
                      type="button"
                      title="Pick from Planning Style Library"
                      onClick={() => {
                        setStylePickerOpen(prev => !prev);
                        setStylePickerQuery('');
                      }}
                      className="p-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-blue-600 dark:text-blue-400 cursor-pointer shrink-0"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {stylePickerOpen && !readOnly && (
                  <div className="absolute right-0 top-full mt-1 z-30 w-80 max-w-[85vw] rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] shadow-xl p-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--color-text-muted)] px-1">
                      <span>Planning Style Library ({planningStyles.length})</span>
                      <button
                        type="button"
                        onClick={() => setStylePickerOpen(false)}
                        className="hover:text-[var(--color-text)] cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <input
                      type="text"
                      autoFocus
                      value={stylePickerQuery}
                      onChange={e => setStylePickerQuery(e.target.value)}
                      placeholder="Search style code, buyer, item..."
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-xs focus:outline-none focus:border-blue-500"
                    />
                    <div className="max-h-56 overflow-y-auto divide-y divide-[var(--color-border)]">
                      {filteredPlanningStyles.map(ps => (
                        <button
                          key={ps.id}
                          type="button"
                          onClick={() => {
                            onSelectPlanningStyle(ps);
                            setStylePickerOpen(false);
                          }}
                          className="w-full text-left px-2 py-1.5 hover:bg-[var(--color-surface-2)] cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-[var(--color-text)] truncate">
                              {ps.code} · <span className="font-sans font-semibold">{ps.buyer}</span>
                            </div>
                            <div className="text-[11px] text-[var(--color-text-muted)] truncate">
                              {ps.category}
                              {ps.unit ? ` · ${ps.unit}` : ''}
                              {ps.color ? ` · ${ps.color}` : ''}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                            SMV {ps.smv}
                          </span>
                        </button>
                      ))}
                      {filteredPlanningStyles.length === 0 && (
                        <div className="p-3 text-center text-[var(--color-text-muted)]">
                          No matching styles in Planning Style Library
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="text-[var(--color-text-muted)] font-medium">Unit</label>
              <select
                disabled={readOnly}
                value={bulletin.unit}
                onChange={e => onUpdateBulletin({ unit: e.target.value })}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              >
                {units.map(u => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="text-[var(--color-text-muted)] font-medium">Layout By</label>
              <select
                disabled={readOnly}
                value={bulletin.layoutBy}
                onChange={e => onUpdateBulletin({ layoutBy: e.target.value })}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              >
                {layoutByUsers.map(u => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="text-[var(--color-text-muted)] font-medium">Size / Body Colour</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  disabled={readOnly}
                  placeholder="Size"
                  value={bulletin.size}
                  onChange={e => onUpdateBulletin({ size: e.target.value })}
                  className="w-2/5 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                />
                <input
                  type="text"
                  disabled={readOnly}
                  placeholder="Body Colour"
                  value={bulletin.bodyColour}
                  onChange={e => onUpdateBulletin({ bodyColour: e.target.value })}
                  className="w-3/5 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center pt-1 border-t border-[var(--color-border)]">
              <span className="text-[var(--color-text-muted)] font-medium">Sewing SMV (C6)</span>
              <span className="font-mono tabular-nums font-bold text-right text-sm text-[var(--color-text)]">
                {fmtDec(summary.sewingSmv, 2)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Manpower (C7)</span>
              <span className="font-mono tabular-nums font-bold text-right text-sm text-[var(--color-text)]">
                {summary.manpower}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="text-[var(--color-text-muted)] font-medium">Target Efficiency % (C8)</label>
              <input
                type="number"
                min={10}
                max={150}
                step={1}
                disabled={readOnly}
                value={bulletin.targetEfficiencyPct}
                onChange={e => onUpdateBulletin({ targetEfficiencyPct: Math.max(1, Number(e.target.value) || 100) })}
                className="px-2.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums font-bold text-right text-[var(--color-text)] disabled:opacity-65"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">PCS Per Hour (C9)</span>
              <span className="font-mono tabular-nums font-bold text-right text-base text-blue-600 dark:text-blue-400">
                {Math.round(summary.pcsPerHour)}
              </span>
            </div>
          </div>

          {/* Column 2: Chassis / Customer / Product Type / Std Hours */}
          <div className="space-y-2.5 text-xs xl:border-l xl:border-[var(--color-border)] xl:pl-5">
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="text-[var(--color-text-muted)] font-medium">Chassis</label>
              <select
                disabled={readOnly}
                value={bulletin.chassisId}
                onChange={e => onUpdateBulletin({ chassisId: e.target.value })}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              >
                {chassisList
                  .filter(c => c.active !== false)
                  .map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.manpower} MP)
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="text-[var(--color-text-muted)] font-medium">Customer / Buyer</label>
              <select
                disabled={readOnly}
                value={bulletin.customer}
                onChange={e => onUpdateBulletin({ customer: e.target.value })}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              >
                {buyers.map(b => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="text-[var(--color-text-muted)] font-medium">Product Type</label>
              <select
                disabled={readOnly}
                value={bulletin.productType}
                onChange={e => onUpdateBulletin({ productType: e.target.value })}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              >
                {productTypes.map(pt => (
                  <option key={pt} value={pt}>{pt}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center pt-1 border-t border-[var(--color-border)]">
              <span className="text-[var(--color-text-muted)] font-medium">Std Hrs / Garment (I7)</span>
              <span className="font-mono tabular-nums font-semibold text-right">
                {fmtDec(summary.stdHoursPerGarment, 4)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Planned Std Hrs/Day (I8)</span>
              <span className="font-mono tabular-nums font-semibold text-right">
                {Math.round(summary.plannedStdHoursPerDay)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Available Std Hrs (I9)</span>
              <span className="font-mono tabular-nums font-semibold text-right">
                {Math.round(summary.availableStdHours)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="text-[var(--color-text-muted)] font-medium">Line No / Feeding Date</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  disabled={readOnly}
                  placeholder="Line 01"
                  value={bulletin.lineNumber}
                  onChange={e => onUpdateBulletin({ lineNumber: e.target.value })}
                  className="w-1/2 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                />
                <input
                  type="date"
                  disabled={readOnly}
                  value={bulletin.feedingDate}
                  onChange={e => onUpdateBulletin({ feedingDate: e.target.value })}
                  className="w-1/2 px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                />
              </div>
            </div>
          </div>

          {/* Column 3: Line Balancing Summary & Operator Breakdown */}
          <div className="space-y-2.5 text-xs xl:border-l xl:border-[var(--color-border)] xl:pl-5">
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Actual Balancing % (J3)</span>
              <span
                className={`font-mono tabular-nums font-bold text-right text-sm ${
                  summary.actualBalancingPct >= 85
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : summary.actualBalancingPct >= 70
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {Math.round(summary.actualBalancingPct)}%
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Pitch Time (J4)</span>
              <span className="font-mono tabular-nums font-bold text-right">
                {fmtDec(summary.pitchTime, 3)} min
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Line Balance SMV (J5)</span>
              <span className="font-mono tabular-nums font-bold text-right">
                {fmtDec(summary.lineBalanceSmv, 2)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Actual Balancing PCS (J6)</span>
              <span className="font-mono tabular-nums font-bold text-right text-sm text-[var(--color-text)]">
                {Math.round(summary.actualBalancingPcs)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center pt-1 border-t border-[var(--color-border)]">
              <span className="text-[var(--color-text-muted)] font-medium">Machine Operators (MC OP)</span>
              <span className="font-mono tabular-nums font-bold text-right">
                {fmtDec(summary.machineOperators, 1)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Manual Operators</span>
              <span className="font-mono tabular-nums font-bold text-right">
                {fmtDec(summary.manualOperators, 1)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <span className="text-[var(--color-text-muted)] font-medium">Total Manpower (K9 / J37)</span>
              <span className="font-mono tabular-nums font-bold text-right text-sm">
                {fmtDec(summary.totalManpower, 1)}
              </span>
            </div>
          </div>

          {/* Column 4: Style Picture (synced from Style Library) */}
          <div className="flex flex-col gap-2 text-xs xl:border-l xl:border-[var(--color-border)] xl:pl-5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-semibold text-[var(--color-text)] block truncate">
                  Style Picture
                </span>
                <span className="text-[10px] text-[var(--color-text-muted)] block truncate">
                  {matchedPlanningStyle?.imageDataUrl
                    ? 'From Style Library'
                    : bulletin.imageDataUrl
                    ? 'Synced with Style Library'
                    : 'Not uploaded in Style Library'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {resolvedStyleImageUrl && (
                  <button
                    type="button"
                    onClick={() => setPreviewImageOpen(true)}
                    title="View full-size style picture"
                    className="p-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {!readOnly && (
                  <label className="px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[11px] font-medium text-[var(--color-text)] cursor-pointer whitespace-nowrap">
                    <span>{resolvedStyleImageUrl ? 'Change' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-[172px] max-h-[210px] w-full rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] flex items-center justify-center overflow-hidden p-1.5">
              {resolvedStyleImageUrl ? (
                <img
                  src={resolvedStyleImageUrl}
                  alt={bulletin.styleNo || 'Style picture'}
                  onClick={() => setPreviewImageOpen(true)}
                  className="max-w-full max-h-full object-contain cursor-zoom-in rounded"
                />
              ) : (
                <div className="text-center text-[11px] text-[var(--color-text-muted)] flex flex-col items-center gap-1.5 px-3">
                  <ImageIcon className="w-7 h-7 opacity-40" />
                  <span>Upload a picture in the Style Library or here to preview</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Operation Grid + Manpower Allocation + Machine Requirement Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main Operation & Manpower Allocation Table */}
        <div className="xl:col-span-9 border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--color-text)]">
                Operation Sequence &amp; Manpower Allocation
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSkillLearningCols(prev => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border cursor-pointer whitespace-nowrap ${
                  showSkillLearningCols
                    ? 'border-blue-500/50 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                    : 'border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text-muted)]'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{showSkillLearningCols ? 'Hide Skill & Learning Cols' : 'Show Skill & Learning Cols'}</span>
              </button>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onClick={handleRoundAllActualLoadings}
                    className="px-2.5 py-1.5 text-xs font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer whitespace-nowrap"
                  >
                    Round to Whole Operators
                  </button>
                  <button
                    type="button"
                    onClick={handleResetActualLoadings}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Loading</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Operation</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                  <th className="py-2.5 px-2 w-8 text-center">#</th>
                  <th className="py-2.5 px-2 min-w-[250px]">Operation Description</th>
                  <th className="py-2.5 px-2 w-12 text-center">RFA</th>
                  <th className="py-2.5 px-2 w-24">Machine</th>
                  <th className="py-2.5 px-2 w-20 text-right">SMV</th>
                  <th className="py-2.5 px-2 w-16 text-right">TGT 100%</th>
                  <th className="py-2.5 px-2 w-16 text-right">TGT Eff</th>
                  <th className="py-2.5 px-2 w-16 text-right">Theo. Load</th>
                  <th className="py-2.5 px-2 w-20 text-right">Actual Load</th>
                  <th className="py-2.5 px-2 w-20 text-right">TGT Actual</th>
                  {showSkillLearningCols && (
                    <>
                      <th className="py-2.5 px-2 min-w-[92px] border-l border-[var(--color-border)]">Op Code</th>
                      <th className="py-2.5 px-2 min-w-[115px]">Attachment</th>
                      <th className="py-2.5 px-2 min-w-[110px]">Complexity</th>
                      <th className="py-2.5 px-2 w-20 text-center">Req. Skill</th>
                      <th className="py-2.5 px-2 min-w-[90px]">Quality</th>
                      <th className="py-2.5 px-2 w-16 text-right">Learn (d)</th>
                      <th className="py-2.5 px-2 w-16 text-right">Init E0%</th>
                      <th className="py-2.5 px-2 w-16 text-right">Tgt Et%</th>
                    </>
                  )}
                  <th className="py-2.5 px-2 min-w-[260px] border-l border-[var(--color-border)]">Operator Name(s)</th>
                  <th className="py-2.5 px-2 w-20 text-center">Quality OK</th>
                  <th className="py-2.5 px-2 min-w-[110px]">Remark</th>
                  {!readOnly && <th className="py-2.5 px-2 w-9 text-center" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {bulletin.operations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={(readOnly ? 13 : 14) + (showSkillLearningCols ? 8 : 0)}
                      className="py-8 text-center text-[var(--color-text-muted)]"
                    >
                      No operations added yet. Click <strong>Add Operation</strong> to start building this bulletin.
                    </td>
                  </tr>
                ) : (
                  bulletin.operations.map((rawRow, idx) => {
                    const calc = obResult.rows[idx];
                    const hasMultipleTgts = new Set(
                      obResult.rows.filter(r => r.tgtForActualLoading > 0).map(r => Math.round(r.tgtForActualLoading))
                    ).size > 1;
                    const showBottleneck = calc?.isBottleneck && hasMultipleTgts;
                    const showOverPitch = !showBottleneck && calc?.isOverPitch;

                    const rowHighlight = showBottleneck
                      ? 'bg-rose-500/12'
                      : showOverPitch
                      ? 'bg-amber-500/12'
                      : 'hover:bg-[var(--color-surface-2)]/60';

                    return (
                      <tr
                        key={rawRow.id}
                        draggable={!readOnly}
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={e => e.preventDefault()}
                        onDrop={() => handleDropRow(idx)}
                        className={`transition-colors ${rowHighlight}`}
                      >
                        <td className="py-2 px-2 text-center font-mono tabular-nums text-[var(--color-text-muted)]">
                          <div className="flex items-center justify-center gap-0.5">
                            {!readOnly && <GripVertical className="w-3.5 h-3.5 cursor-grab opacity-50" />}
                            <span>{idx + 1}</span>
                          </div>
                        </td>

                        {/* Searchable Operation Dropdown / Direct Edit */}
                        <td className="py-1.5 px-2 relative">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              disabled={readOnly}
                              value={rawRow.operationDescription}
                              placeholder="Type or search GSD operation..."
                              onChange={e =>
                                handleRowFieldChange(rawRow.id, { operationDescription: e.target.value })
                              }
                              className="w-full px-2 py-1 rounded bg-transparent border border-transparent hover:border-[var(--color-border)] focus:border-blue-500 focus:bg-[var(--color-bg)] focus:outline-none text-[var(--color-text)]"
                            />
                            {!readOnly && (
                              <button
                                type="button"
                                title="Search Process Master"
                                onClick={() => {
                                  if (opSearchRowId === rawRow.id) {
                                    setOpSearchRowId(null);
                                  } else {
                                    setOpSearchRowId(rawRow.id);
                                    setOpSearchQuery('');
                                  }
                                }}
                                className="p-1 rounded hover:bg-[var(--color-surface-3)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer shrink-0"
                              >
                                <Search className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {opSearchRowId === rawRow.id && (
                            <div className="absolute left-2 top-full mt-1 z-30 w-[440px] max-w-[85vw] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg shadow-xl p-2 space-y-1.5">
                              <input
                                type="text"
                                autoFocus
                                value={opSearchQuery}
                                onChange={e => setOpSearchQuery(e.target.value)}
                                placeholder="Filter by title, custom ID, or machine..."
                                className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-xs focus:outline-none focus:border-blue-500"
                              />
                              <div className="max-h-56 overflow-y-auto divide-y divide-[var(--color-border)]">
                                {filteredMasterOps.map(op => (
                                  <button
                                    key={op.id}
                                    type="button"
                                    onClick={() => handleSelectMasterOperation(rawRow.id, op)}
                                    className="w-full text-left px-2 py-1.5 hover:bg-[var(--color-surface-2)] cursor-pointer flex items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-medium text-[var(--color-text)] truncate">{op.title}</div>
                                      <div className="text-[11px] text-[var(--color-text-muted)] font-mono">
                                        {op.customId} · {op.machineName}
                                      </div>
                                    </div>
                                    <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 shrink-0">
                                      {op.smv.toFixed(3)}
                                    </span>
                                  </button>
                                ))}
                                {filteredMasterOps.length === 0 && (
                                  <div className="p-3 text-center text-[var(--color-text-muted)]">
                                    No matching operations found
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </td>

                        {/* RFA Flag */}
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="checkbox"
                            disabled={readOnly}
                            checked={rawRow.rfaFlag}
                            onChange={e => handleRowFieldChange(rawRow.id, { rfaFlag: e.target.checked })}
                            title="RFA (Ready For Action — leaves Theoretical Loading blank)"
                            className="cursor-pointer accent-blue-600"
                          />
                        </td>

                        {/* Machine Code */}
                        <td className="py-1.5 px-2">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              list={`ie-machines-list-${rawRow.id}`}
                              disabled={readOnly}
                              value={rawRow.machineCode}
                              onChange={e =>
                                handleRowFieldChange(rawRow.id, { machineCode: e.target.value.toUpperCase() })
                              }
                              className="w-full px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-xs uppercase text-[var(--color-text)] disabled:opacity-65"
                            />
                            <datalist id={`ie-machines-list-${rawRow.id}`}>
                              {activeMachines.map(m => (
                                <option key={m.id} value={m.code}>{m.description}</option>
                              ))}
                            </datalist>
                            {rawRow.machineEdited && (
                              <span title={`Edited from master (${rawRow.masterMachineCode})`}>
                                <Pencil className="w-3 h-3 text-amber-500 shrink-0" />
                              </span>
                            )}
                          </div>
                        </td>

                        {/* SMV */}
                        <td className="py-1.5 px-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {rawRow.smvEdited && (
                              <span title={`Edited from master (${rawRow.masterSmv})`}>
                                <Pencil className="w-3 h-3 text-amber-500 shrink-0" />
                              </span>
                            )}
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              disabled={readOnly}
                              value={rawRow.smv}
                              onChange={e =>
                                handleRowFieldChange(rawRow.id, { smv: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-16 px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)] disabled:opacity-65"
                            />
                          </div>
                        </td>

                        <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {calc ? Math.round(calc.targetAt100) : 0}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {calc ? Math.round(calc.targetAtEff) : 0}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {calc && calc.theoreticalLoading !== null ? fmtDec(calc.theoreticalLoading, 1) : '—'}
                        </td>

                        {/* Actual Loading (user-editable; defaults to TheoreticalLoading_i) */}
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            disabled={readOnly}
                            placeholder={
                              calc && calc.theoreticalLoading !== null
                                ? fmtDec(calc.theoreticalLoading, 1)
                                : '0.0'
                            }
                            value={rawRow.actualLoading !== null ? rawRow.actualLoading : ''}
                            onChange={e => {
                              const raw = e.target.value;
                              handleRowFieldChange(rawRow.id, {
                                actualLoading: raw === '' ? null : Math.max(0, Number(raw) || 0)
                              });
                            }}
                            className={`w-16 px-1.5 py-1 rounded bg-[var(--color-bg)] border font-mono tabular-nums text-right text-[var(--color-text)] disabled:opacity-65 ${
                              rawRow.actualLoading !== null
                                ? 'border-blue-500 font-semibold'
                                : 'border-[var(--color-border)]'
                            }`}
                          />
                        </td>

                        {/* TGT for Actual Loading */}
                        <td
                          className={`py-2 px-2 text-right font-mono tabular-nums font-bold ${
                            showBottleneck
                              ? 'text-rose-600 dark:text-rose-400'
                              : showOverPitch
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[var(--color-text)]'
                          }`}
                        >
                          <div className="inline-flex items-center justify-end gap-1">
                            {(showBottleneck || showOverPitch) && (
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                            )}
                            <span>{calc ? Math.round(calc.tgtForActualLoading) : 0}</span>
                          </div>
                        </td>

                        {/* Extended IE Skill & Learning Curve Columns (Section 4) */}
                        {showSkillLearningCols && (
                          <>
                            <td className="py-1.5 px-2 border-l border-[var(--color-border)]">
                              <input
                                type="text"
                                disabled={readOnly}
                                placeholder={`OP-${String(idx + 1).padStart(2, '0')}`}
                                value={rawRow.customId || ''}
                                onChange={e =>
                                  handleRowFieldChange(rawRow.id, {
                                    customId: e.target.value.toUpperCase()
                                  })
                                }
                                className="w-full px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[11px] uppercase text-[var(--color-text)] disabled:opacity-65"
                              />
                            </td>

                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                disabled={readOnly}
                                placeholder="Folder / Guide..."
                                value={rawRow.machineAttachment || ''}
                                onChange={e =>
                                  handleRowFieldChange(rawRow.id, {
                                    machineAttachment: e.target.value
                                  })
                                }
                                className="w-full px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                              />
                            </td>

                            <td className="py-1.5 px-2">
                              <select
                                disabled={readOnly}
                                value={rawRow.complexity || 'Moderate'}
                                onChange={e =>
                                  handleRowFieldChange(rawRow.id, {
                                    complexity: e.target.value as OperationComplexity
                                  })
                                }
                                className="w-full px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                              >
                                {COMPLEXITY_OPTIONS.map(c => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td className="py-1.5 px-2 text-center">
                              <select
                                disabled={readOnly}
                                value={rawRow.requiredSkillLevel || 'L3'}
                                onChange={e =>
                                  handleRowFieldChange(rawRow.id, {
                                    requiredSkillLevel: e.target.value as SkillLevel
                                  })
                                }
                                className={`px-1.5 py-0.5 rounded border font-mono text-[11px] font-bold disabled:opacity-65 ${getSkillBadgeClasses(
                                  rawRow.requiredSkillLevel || 'L3'
                                )}`}
                              >
                                {SKILL_LEVEL_OPTIONS.map(lv => (
                                  <option
                                    key={lv}
                                    value={lv}
                                    className="bg-[var(--color-surface)] text-[var(--color-text)]"
                                  >
                                    {lv}
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td className="py-1.5 px-2">
                              <select
                                disabled={readOnly}
                                value={rawRow.qualityCriticality || 'Medium'}
                                onChange={e =>
                                  handleRowFieldChange(rawRow.id, {
                                    qualityCriticality: e.target.value as QualityCriticality
                                  })
                                }
                                className="w-full px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
                              >
                                {QUALITY_OPTIONS.map(q => (
                                  <option key={q} value={q}>
                                    {q}
                                  </option>
                                ))}
                              </select>
                            </td>

                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                min={1}
                                max={30}
                                disabled={readOnly}
                                value={rawRow.expectedLearningDays ?? 6}
                                onChange={e =>
                                  handleRowFieldChange(rawRow.id, {
                                    expectedLearningDays: Math.max(1, Number(e.target.value) || 1)
                                  })
                                }
                                className="w-14 px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)] disabled:opacity-65"
                              />
                            </td>

                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                min={5}
                                max={120}
                                disabled={readOnly}
                                value={rawRow.initialEfficiencyPct ?? 45}
                                onChange={e =>
                                  handleRowFieldChange(rawRow.id, {
                                    initialEfficiencyPct: Math.max(5, Number(e.target.value) || 40)
                                  })
                                }
                                className="w-14 px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)] disabled:opacity-65"
                              />
                            </td>

                            <td className="py-1.5 px-2 text-right">
                              <input
                                type="number"
                                min={10}
                                max={130}
                                disabled={readOnly}
                                value={rawRow.targetEfficiencyPct ?? 75}
                                onChange={e =>
                                  handleRowFieldChange(rawRow.id, {
                                    targetEfficiencyPct: Math.max(10, Number(e.target.value) || 75)
                                  })
                                }
                                className="w-14 px-1.5 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)] disabled:opacity-65"
                              />
                            </td>
                          </>
                        )}

                        {/* Merged Manpower Allocation Columns: Operator Name(s) (Multi-Operator Skill-Matrix Dropdown) & Quality OK */}
                        <td className="py-1.5 px-2 border-l border-[var(--color-border)] align-top">
                          {(() => {
                            const rowOpts = rowOperatorOptionsMap.get(rawRow.id) || [];
                            const assignedEntries = getRowAssignedOperators(rawRow, operators);
                            const assignedIdsOnRow = new Set(
                              assignedEntries.map(e => e.id).filter((id): id is string => Boolean(id))
                            );
                            const availableOpts = rowOpts.filter(
                              o => !assignedIdsOnRow.has(o.operator.id)
                            );

                            const effectiveLoading =
                              calc?.actualLoading ?? rawRow.actualLoading ?? 1;
                            const requiredSlots = rawRow.rfaFlag
                              ? 0
                              : Math.max(1, Math.ceil(effectiveLoading));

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

                            return (
                              <div className="space-y-1.5">
                                {assignedEntries.length > 0 ? (
                                  <div className="space-y-1">
                                    {assignedEntries.map((entry, opIdx) => {
                                      const optMeta =
                                        (entry.id
                                          ? rowOpts.find(o => o.operator.id === entry.id)
                                          : undefined) ||
                                        rowOpts.find(
                                          o =>
                                            o.operator.name.trim().toLowerCase() ===
                                            entry.name.trim().toLowerCase()
                                        ) ||
                                        null;
                                      return (
                                        <div
                                          key={`${entry.id || entry.name}-${opIdx}`}
                                          className="flex items-start justify-between gap-1.5 px-1.5 py-1 rounded border border-[var(--color-border)] bg-[var(--color-bg)]"
                                        >
                                          <div className="min-w-0 flex-1 space-y-0.5">
                                            <div className="flex items-center gap-1 min-w-0">
                                              {assignedEntries.length > 1 && (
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
                                                    &lt;{rawRow.requiredSkillLevel || 'L3'}
                                                  </span>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                          {!readOnly && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleRemoveOperatorFromRow(rawRow.id, opIdx)
                                              }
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
                                ) : (
                                  readOnly && (
                                    <span className="text-[11px] text-[var(--color-text-muted)] italic">
                                      Unassigned
                                    </span>
                                  )
                                )}

                                {!readOnly && (
                                  <div className="space-y-1">
                                    <select
                                      value=""
                                      disabled={availableOpts.length === 0}
                                      onChange={e => {
                                        const opId = e.target.value;
                                        if (opId) {
                                          handleAddOperatorToRow(rawRow.id, opId);
                                        }
                                      }}
                                      className="w-full px-1.5 py-1 rounded bg-[var(--color-surface-2)] border border-dashed border-[var(--color-border)] hover:border-blue-500/60 text-[var(--color-text)] text-[11px] disabled:opacity-50 cursor-pointer"
                                    >
                                      <option value="">
                                        {availableOpts.length === 0
                                          ? 'All Skill Matrix operators added'
                                          : assignedEntries.length === 0
                                          ? `-- Select ${rawRow.machineCode || 'M/C'} / ${rawRow.requiredSkillLevel || 'L3'} Operator --`
                                          : `+ Add operator (${assignedEntries.length}${requiredSlots > 1 ? `/${requiredSlots}` : ''} assigned)...`}
                                      </option>
                                      {qualifiedOpMc.length > 0 && (
                                        <optgroup
                                          label={`Expert & Qualified — Op + ${rawRow.machineCode || 'M/C'} (${qualifiedOpMc.length})`}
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
                                          label={`Qualified — Op / ${rawRow.machineCode || 'M/C'} Specialists (${qualifiedOther.length})`}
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
                                          label={`Related Op / M/C — Below ${rawRow.requiredSkillLevel || 'L3'} (${relatedBelow.length})`}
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
                                      assignedEntries.length < requiredSlots &&
                                      availableOpts.length > 0 && (
                                        <div className="flex items-center justify-between gap-1 text-[10px]">
                                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                                            {assignedEntries.length}/{requiredSlots} ops for{' '}
                                            {fmtDec(effectiveLoading, 1)} load
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleAutoFillOperatorsForRow(
                                                rawRow.id,
                                                requiredSlots
                                              )
                                            }
                                            className="px-1.5 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-semibold cursor-pointer whitespace-nowrap"
                                          >
                                            + Auto-fill {requiredSlots - assignedEntries.length}
                                          </button>
                                        </div>
                                      )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        <td className="py-1.5 px-2 text-center">
                          <label className="inline-flex items-center justify-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={readOnly}
                              checked={Boolean(rawRow.qualityConfirmed)}
                              onChange={e =>
                                handleRowFieldChange(rawRow.id, { qualityConfirmed: e.target.checked })
                              }
                              className="accent-emerald-600 cursor-pointer"
                            />
                            {rawRow.qualityConfirmed && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            )}
                          </label>
                        </td>

                        {/* Remark */}
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            disabled={readOnly}
                            value={rawRow.remark}
                            onChange={e => handleRowFieldChange(rawRow.id, { remark: e.target.value })}
                            className="w-full px-1.5 py-1 rounded bg-transparent border border-transparent hover:border-[var(--color-border)] focus:border-blue-500 focus:bg-[var(--color-bg)] focus:outline-none text-[var(--color-text)]"
                          />
                        </td>

                        {!readOnly && (
                          <td className="py-1.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(rawRow.id)}
                              title="Remove operation row"
                              className="p-1 text-[var(--color-text-muted)] hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--color-surface-2)] border-t-2 border-[var(--color-border)] font-bold font-mono tabular-nums">
                  <td colSpan={4} className="py-2.5 px-3 text-right font-sans text-[var(--color-text-muted)]">
                    Total ({bulletin.operations.length} operations)
                  </td>
                  <td className="py-2.5 px-2 text-right">{fmtDec(summary.sewingSmv, 2)}</td>
                  <td colSpan={2} />
                  <td className="py-2.5 px-2 text-right">{fmtDec(summary.theoreticalTotal, 1)}</td>
                  <td className="py-2.5 px-2 text-right text-blue-600 dark:text-blue-400">
                    {fmtDec(summary.totalManpower, 1)}
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    Min {Math.round(summary.actualBalancingPcs)}
                  </td>
                  <td
                    colSpan={(readOnly ? 3 : 4) + (showSkillLearningCols ? 8 : 0)}
                    className="py-2.5 px-3 text-right font-sans text-xs font-medium text-[var(--color-text-muted)] border-l border-[var(--color-border)]"
                  >
                    Quality OK:{' '}
                    <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                      {bulletin.operations.filter(r => r.qualityConfirmed).length} / {bulletin.operations.length}
                    </strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Right Side: Machine Requirement Summary (N:O) + Learning Curve Forecasting */}
        <div className="xl:col-span-3 space-y-6">
          <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--color-border)]">
              <h3 className="text-sm font-bold text-[var(--color-text)]">Machine Requirement</h3>
              <p className="text-xs text-[var(--color-text-muted)]">ROUNDUP(Σ Actual Loading)</p>
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                  <th className="py-2 px-3">Machine Code</th>
                  <th className="py-2 px-3 text-right">Load</th>
                  <th className="py-2 px-3 text-right">Req. Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] font-mono tabular-nums">
                {machineRequirements.map(m => (
                  <tr key={m.machineCode}>
                    <td className="py-2 px-3 font-semibold text-[var(--color-text)]">
                      {m.machineCode}
                      {m.isManual && (
                        <span className="ml-1.5 font-sans text-[11px] font-normal text-[var(--color-text-muted)]">
                          (Manual)
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right text-[var(--color-text-muted)]">
                      {fmtDec(m.exactLoadingSum, 2)}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-[var(--color-text)]">
                      {m.requiredCount}
                    </td>
                  </tr>
                ))}
                {machineRequirements.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-4 text-center font-sans text-[var(--color-text-muted)]">
                      No machines assigned
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--color-surface-2)] border-t border-[var(--color-border)] font-bold font-mono tabular-nums">
                  <td className="py-2 px-3 font-sans">Total Machines</td>
                  <td className="py-2 px-3 text-right">{fmtDec(summary.machineOperators, 1)}</td>
                  <td className="py-2 px-3 text-right text-blue-600 dark:text-blue-400">
                    {machineRequirements.reduce((s, m) => s + (m.isManual ? 0 : m.requiredCount), 0)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Learning Curve (Dynamic Working-Hour Columns, Day-1 to Day-10 up to 100%) */}
          <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-[var(--color-border)] bg-rose-500/10 dark:bg-rose-500/15 space-y-2">
              <div>
                <h3 className="text-xs font-bold text-[var(--color-text)] text-center tracking-tight">
                  Learning Curve
                </h3>
                <p className="text-[10px] text-[var(--color-text-muted)] text-center mt-0.5 font-mono">
                  SMV {fmtDec(summary.sewingSmv, 2)} · MP {summary.manpower} · Day-1 to Day-10 (100%)
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1">
                <span className="text-[10px] font-medium text-[var(--color-text-muted)] mr-0.5">
                  Hours:
                </span>
                {LEARNING_CURVE_HOUR_OPTIONS.map(hr => {
                  const active = selectedLearningHours.includes(hr);
                  return (
                    <button
                      key={hr}
                      type="button"
                      onClick={() => toggleLearningHour(hr)}
                      title={
                        active
                          ? `Hide ${hr} Hr. Production column`
                          : `Insert ${hr} Hr. Production column`
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                          : 'bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:text-[var(--color-text)]'
                      }`}
                    >
                      {hr}h
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-center text-[11px] border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text)] font-bold">
                    <th className="py-2 px-1.5 border-r border-[var(--color-border)] w-12">Day</th>
                    <th className="py-2 px-1.5 border-r border-[var(--color-border)] leading-tight">
                      Eff.
                      <br />
                      Level
                    </th>
                    <th className="py-2 px-1.5 border-r border-[var(--color-border)] leading-tight">
                      Prod.
                      <br />
                      /Hr
                    </th>
                    {selectedLearningHours.map((hr, idx) => (
                      <th
                        key={hr}
                        className={`py-2 px-1.5 leading-tight ${
                          idx < selectedLearningHours.length - 1
                            ? 'border-r border-[var(--color-border)]'
                            : ''
                        }`}
                      >
                        {hr} Hr.
                        <br />
                        Prod.
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)] font-mono tabular-nums">
                  {learningCurveAnalytics.rows.map(item => (
                    <tr key={item.day} className="hover:bg-[var(--color-surface-2)]/50">
                      <td className="py-1.5 px-1.5 border-r border-[var(--color-border)] font-sans font-bold whitespace-nowrap bg-[var(--color-surface-2)] text-[var(--color-text)]">
                        {item.dayLabel}
                      </td>
                      <td className="py-1.5 px-1.5 border-r border-[var(--color-border)] font-bold text-[var(--color-text)]">
                        {item.effPct}%
                      </td>
                      <td className="py-1.5 px-1.5 border-r border-[var(--color-border)] font-semibold text-[var(--color-text)]">
                        {Math.round(item.exactPerHr)}
                      </td>
                      {selectedLearningHours.map((hr, idx) => (
                        <td
                          key={hr}
                          className={`py-1.5 px-1.5 font-semibold text-[var(--color-text)] ${
                            idx < selectedLearningHours.length - 1
                              ? 'border-r border-[var(--color-border)]'
                              : ''
                          }`}
                        >
                          {Math.round(item.exactPerHr * hr)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Line Balance Chart & Line Learning Curve (Bucket Loss) Side-by-Side */}
      {obResult.rows.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          {/* Left: Line Balance Chart (TGT for Actual Loading vs PcsPerHour target line) */}
          <div className="xl:col-span-6 border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-3 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--color-text)]">Line Balance Chart</h3>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Operation TGT (pcs/hr) vs. Target Line ({Math.round(summary.pcsPerHour)} pcs/hr) · Bottleneck: {Math.round(summary.actualBalancingPcs)} pcs/hr ({Math.round(summary.actualBalancingPct)}%)
                </p>
              </div>
              <div className="text-xs text-[var(--color-text-muted)] flex items-center gap-2.5">
                <span>Blue: Balanced</span>
                <span>·</span>
                <span className="text-rose-600 dark:text-rose-400">Red: Bottleneck</span>
                <span>·</span>
                <span className="text-amber-600 dark:text-amber-400">Amber: &gt;1.2× Pitch</span>
              </div>
            </div>

            <div className="relative pt-4 pb-2 overflow-x-auto">
              <div className="relative min-w-[420px] h-48 flex items-end gap-2 border-b border-[var(--color-border)] px-2">
                {/* Target PcsPerHour dashed line */}
                <div
                  style={{ bottom: `${Math.min(98, (summary.pcsPerHour / maxBarTgt) * 100)}%` }}
                  className="absolute inset-x-0 border-t-2 border-dashed border-emerald-500/80 pointer-events-none z-10 flex justify-end"
                >
                  <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-[var(--color-surface)] px-1.5 -mt-2.5">
                    Target {Math.round(summary.pcsPerHour)} pcs/hr
                  </span>
                </div>

                {obResult.rows.map(r => {
                  const pct = Math.min(100, (r.tgtForActualLoading / maxBarTgt) * 100);
                  const hasSpread =
                    new Set(obResult.rows.map(x => Math.round(x.tgtForActualLoading))).size > 1;
                  const barColor =
                    r.isBottleneck && hasSpread
                      ? 'bg-rose-500'
                      : r.isOverPitch
                      ? 'bg-amber-500'
                      : 'bg-blue-600 dark:bg-blue-500';
                  return (
                    <div
                      key={r.rowId}
                      className="flex-1 min-w-[34px] flex flex-col items-center justify-end h-full group"
                      title={`#${r.sl} ${r.operationDescription}: ${Math.round(r.tgtForActualLoading)} pcs/hr (Load ${fmtDec(r.actualLoading, 1)})`}
                    >
                      <span className="text-[10px] font-mono tabular-nums text-[var(--color-text-muted)] mb-1">
                        {Math.round(r.tgtForActualLoading)}
                      </span>
                      <div
                        style={{ height: `${Math.max(4, pct)}%` }}
                        className={`w-full max-w-[42px] rounded-t ${barColor} transition-opacity group-hover:opacity-85`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="min-w-[420px] flex gap-2 px-2 pt-1.5">
                {obResult.rows.map(r => (
                  <div
                    key={r.rowId}
                    className="flex-1 min-w-[34px] text-center text-[10px] font-mono text-[var(--color-text-muted)] truncate"
                  >
                    Op {r.sl}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Line Learning Curve & Bucket Loss Chart */}
          <div className="xl:col-span-6 border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-3 flex flex-col justify-between">
            {(() => {
              const {
                benchmarkEffPct,
                targetDayPcs,
                rows,
                totalBucketLossPcs,
                totalBucketLossStdHrs,
                bucketLossPctOfTarget,
                stabilizationDayLabel
              } = learningCurveAnalytics;

              const hoveredRow =
                hoveredLearningDay !== null
                  ? rows.find(r => r.day === hoveredLearningDay) || null
                  : null;

              const svgW = 560;
              const svgH = 196;
              const padL = 40;
              const padR = 16;
              const padT = 16;
              const padB = 26;
              const plotW = svgW - padL - padR;
              const plotH = svgH - padT - padB;
              const minEff = 40;
              const maxEff = 105;

              const getX = (idx: number) => padL + (idx / Math.max(1, rows.length - 1)) * plotW;
              const getY = (eff: number) =>
                padT + ((maxEff - Math.max(minEff, Math.min(maxEff, eff))) / (maxEff - minEff)) * plotH;

              const targetY = getY(benchmarkEffPct);
              const curveLinePoints = rows.map((r, i) => `${getX(i).toFixed(1)},${getY(r.effPct).toFixed(1)}`).join(' ');

              // Bucket loss polygon sits strictly between Target benchmark line and Learning Curve (where effPct < benchmarkEffPct)
              const topBoundary = rows
                .map((_, i) => `${getX(i).toFixed(1)},${targetY.toFixed(1)}`)
                .join(' ');
              const bottomBoundary = [...rows]
                .reverse()
                .map((r, revIdx) => {
                  const origIdx = rows.length - 1 - revIdx;
                  const capped = Math.min(r.effPct, benchmarkEffPct);
                  return `${getX(origIdx).toFixed(1)},${getY(capped).toFixed(1)}`;
                })
                .join(' ');
              const bucketPolygonPoints = `${topBoundary} ${bottomBoundary}`;

              // Under-curve subtle fill
              const underCurvePoints = `${padL},${(padT + plotH).toFixed(1)} ${curveLinePoints} ${(padL + plotW).toFixed(1)},${(padT + plotH).toFixed(1)}`;

              const yTicks = [50, 60, 70, 80, 90, 100];

              return (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--color-text)]">
                        Line Learning Curve &amp; Bucket Loss
                      </h3>
                      <p className="text-xs text-[var(--color-text-muted)]">
                        Shaded gap vs. {benchmarkEffPct}% Target ({targetDayPcs.toLocaleString()} pcs/{activeBucketLossHour}h) · Total Bucket Loss:{' '}
                        <strong className="font-mono text-rose-600 dark:text-rose-400">
                          {totalBucketLossPcs.toLocaleString()} pcs
                        </strong>{' '}
                        <span className="font-mono">
                          ({fmtDec(totalBucketLossStdHrs, 1)} std hrs · {fmtDec(bucketLossPctOfTarget, 1)}%)
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="text-[var(--color-text-muted)]">Shift:</span>
                      <select
                        value={activeBucketLossHour}
                        onChange={e => setBucketLossHour(Number(e.target.value))}
                        className="px-1.5 py-0.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold text-[var(--color-text)] text-[11px]"
                      >
                        {selectedLearningHours.map(hr => (
                          <option key={hr} value={hr}>
                            {hr} Hr
                          </option>
                        ))}
                      </select>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Peak: {stabilizationDayLabel}
                      </span>
                    </div>
                  </div>

                  {/* Interactive Hover Inspection Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded bg-[var(--color-surface-2)]/70 border border-[var(--color-border)]">
                    {hoveredRow ? (
                      <>
                        <span className="font-bold text-[var(--color-text)]">
                          {hoveredRow.dayLabel} ({hoveredRow.effPct}% Eff)
                        </span>
                        <span className="font-mono tabular-nums text-[var(--color-text)]">
                          Planned: <strong>{hoveredRow.plannedDayPcs.toLocaleString()}</strong> pcs
                        </span>
                        <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400 font-bold">
                          Bucket Loss: -{hoveredRow.bucketLossPcs.toLocaleString()} pcs (-{hoveredRow.lossEffPct}%)
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-3 text-[var(--color-text-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block w-2.5 h-2.5 rounded-xs bg-rose-500/35 border border-rose-500" />
                            <span>Bucket Loss Zone</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block w-3 h-0.5 bg-blue-600 dark:bg-blue-400" />
                            <span>Learning Curve</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block w-3 border-t-2 border-dashed border-emerald-500" />
                            <span>Target ({benchmarkEffPct}%)</span>
                          </span>
                        </div>
                        <span className="text-[10px] text-[var(--color-text-muted)]">
                          Hover any day for loss breakdown
                        </span>
                      </>
                    )}
                  </div>

                  {/* SVG Learning Curve + Shaded Bucket Loss Area */}
                  <div className="w-full overflow-x-auto">
                    <svg
                      viewBox={`0 0 ${svgW} ${svgH}`}
                      className="w-full min-w-[400px] h-48 select-none"
                      onMouseLeave={() => setHoveredLearningDay(null)}
                    >
                      <defs>
                        <pattern
                          id="obBucketLossHatch"
                          width="8"
                          height="8"
                          patternUnits="userSpaceOnUse"
                          patternTransform="rotate(45)"
                        >
                          <line
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="8"
                            stroke="rgba(244, 63, 94, 0.28)"
                            strokeWidth="2"
                          />
                        </pattern>
                      </defs>

                      {/* Horizontal Gridlines & Y-Axis Labels */}
                      {yTicks.map(tick => {
                        const y = getY(tick);
                        return (
                          <g key={tick}>
                            <line
                              x1={padL}
                              y1={y}
                              x2={svgW - padR}
                              y2={y}
                              stroke="currentColor"
                              className="text-[var(--color-border)]"
                              strokeWidth="1"
                              strokeDasharray={tick === 100 ? undefined : '2 3'}
                            />
                            <text
                              x={padL - 6}
                              y={y + 3.5}
                              textAnchor="end"
                              className="fill-[var(--color-text-muted)] font-mono text-[9.5px]"
                            >
                              {tick}%
                            </text>
                          </g>
                        );
                      })}

                      {/* Subtle Fill Under Learning Curve */}
                      <polygon
                        points={underCurvePoints}
                        fill="rgba(37, 99, 235, 0.08)"
                      />

                      {/* Bucket Loss Shaded & Hatched Region */}
                      {totalBucketLossPcs > 0 && (
                        <>
                          <polygon
                            points={bucketPolygonPoints}
                            fill="rgba(244, 63, 94, 0.14)"
                          />
                          <polygon
                            points={bucketPolygonPoints}
                            fill="url(#obBucketLossHatch)"
                          />
                          <text
                            x={padL + plotW * 0.24}
                            y={(targetY + getY(rows[0].effPct)) / 2 + 2}
                            textAnchor="middle"
                            className="fill-rose-600 dark:fill-rose-400 font-sans font-bold text-[10px]"
                          >
                            BUCKET LOSS (-{totalBucketLossPcs.toLocaleString()} pcs)
                          </text>
                        </>
                      )}

                      {/* Target Benchmark Dashed Line */}
                      <line
                        x1={padL}
                        y1={targetY}
                        x2={svgW - padR}
                        y2={targetY}
                        stroke="#10b981"
                        strokeWidth="1.75"
                        strokeDasharray="5 4"
                      />

                      {/* Learning Curve Polyline */}
                      <polyline
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        points={curveLinePoints}
                      />

                      {/* Interactive Day Points, Vertical Loss Guides & X-Axis Labels */}
                      {rows.map((r, i) => {
                        const cx = getX(i);
                        const cy = getY(r.effPct);
                        const isHovered = hoveredLearningDay === r.day;
                        return (
                          <g
                            key={r.day}
                            onMouseEnter={() => setHoveredLearningDay(r.day)}
                            className="cursor-pointer"
                          >
                            {/* Invisible wide hover target */}
                            <rect
                              x={cx - plotW / 20}
                              y={padT}
                              width={plotW / 10}
                              height={plotH + padB}
                              fill="transparent"
                            />
                            {/* Vertical loss indicator stem on hover */}
                            {isHovered && r.bucketLossPcs > 0 && (
                              <line
                                x1={cx}
                                y1={targetY}
                                x2={cx}
                                y2={cy}
                                stroke="#f43f5e"
                                strokeWidth="2"
                                strokeDasharray="3 2"
                              />
                            )}
                            <circle
                              cx={cx}
                              cy={cy}
                              r={isHovered ? 5 : 3.5}
                              className={
                                r.bucketLossPcs === 0
                                  ? 'fill-emerald-500 stroke-white dark:stroke-slate-900'
                                  : 'fill-blue-600 stroke-white dark:stroke-slate-900'
                              }
                              strokeWidth="1.5"
                            >
                              <title>
                                {`${r.dayLabel}: ${r.effPct}% Eff · Planned ${r.plannedDayPcs.toLocaleString()} pcs · Bucket Loss -${r.bucketLossPcs.toLocaleString()} pcs (-${r.lossEffPct}%)`}
                              </title>
                            </circle>
                            <text
                              x={cx}
                              y={cy - 7}
                              textAnchor="middle"
                              className="fill-[var(--color-text)] font-mono font-semibold text-[8.5px]"
                            >
                              {r.effPct}%
                            </text>
                            <text
                              x={cx}
                              y={svgH - 8}
                              textAnchor="middle"
                              className={`font-mono text-[9px] ${
                                isHovered
                                  ? 'fill-blue-600 dark:fill-blue-400 font-bold'
                                  : 'fill-[var(--color-text-muted)]'
                              }`}
                            >
                              D{r.day}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {/* Per-Day Bucket Loss Strip (Day-1 through Day-10) */}
                  <div className="grid grid-cols-5 sm:grid-cols-10 gap-1 pt-1 border-t border-[var(--color-border)] text-center font-mono tabular-nums">
                    {rows.map(r => (
                      <div
                        key={r.day}
                        onMouseEnter={() => setHoveredLearningDay(r.day)}
                        onMouseLeave={() => setHoveredLearningDay(null)}
                        className={`rounded px-1 py-1 border transition-colors cursor-default ${
                          hoveredLearningDay === r.day
                            ? 'border-blue-500 bg-blue-500/10'
                            : 'border-[var(--color-border)] bg-[var(--color-bg)]'
                        }`}
                      >
                        <div className="text-[9px] text-[var(--color-text-muted)] font-sans font-semibold">
                          {r.dayLabel}
                        </div>
                        <div
                          className={`text-[10px] font-bold ${
                            r.bucketLossPcs > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {r.bucketLossPcs > 0 ? `-${r.bucketLossPcs}` : '0'}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Costing Information Block (OBD Row 46) */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)]">Costing Information</h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              RFT Allowance {costing.rftAllowancePct}% · Qty Band: {costing.efficiencyBandLabel} ({costing.efficiencyPct}% Eff)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-[var(--color-text-muted)]">
              <span>Est. Qty</span>
              <input
                type="number"
                min={1}
                disabled={readOnly}
                value={bulletin.estimatedQty}
                onChange={e => onUpdateBulletin({ estimatedQty: Math.max(1, Number(e.target.value) || 1) })}
                className="w-28 px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums font-bold text-right text-[var(--color-text)] disabled:opacity-65"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[var(--color-text-muted)]">
              <span>Basis</span>
              <select
                disabled={readOnly}
                value={bulletin.costingBasis}
                onChange={e => onUpdateBulletin({ costingBasis: e.target.value })}
                className="px-2 py-1 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] disabled:opacity-65"
              >
                {costingBases.map(cb => (
                  <option key={cb} value={cb}>{cb}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                <th className="py-2 px-3">Buyer</th>
                <th className="py-2 px-3">Style</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Costing SMV</th>
                <th className="py-2 px-3 text-right">TTL MC</th>
                <th className="py-2 px-3 text-right">Manual</th>
                <th className="py-2 px-3 text-right">TTL Manpower</th>
                <th className="py-2 px-3 text-right">Per Hour PCS</th>
                <th className="py-2 px-3 text-right">Efficiency %</th>
                <th className="py-2 px-3">Remark</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              <tr>
                <td className="py-2.5 px-3 font-sans font-semibold">{costing.buyer}</td>
                <td className="py-2.5 px-3 font-semibold">{costing.styleNo || '—'}</td>
                <td className="py-2.5 px-3 text-right">{costing.estimatedQty.toLocaleString()}</td>
                <td className="py-2.5 px-3 text-right font-bold">{fmtDec(costing.costingSmv, 2)}</td>
                <td className="py-2.5 px-3 text-right">{fmtDec(costing.totalMachines, 1)}</td>
                <td className="py-2.5 px-3 text-right">{fmtDec(costing.manualOperators, 1)}</td>
                <td className="py-2.5 px-3 text-right font-bold">{fmtDec(costing.totalManpower, 1)}</td>
                <td className="py-2.5 px-3 text-right font-bold text-blue-600 dark:text-blue-400 text-sm">
                  {Math.round(costing.perHourPcs)}
                </td>
                <td className="py-2.5 px-3 text-right font-bold">{costing.efficiencyPct}%</td>
                <td className="py-2.5 px-3 font-sans text-[var(--color-text-muted)]">{costing.costingBasis}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Floor Sign-Off Authorization Row (Merged from Manpower Allocation — included on print) */}
      <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4">
        <div className="text-xs font-bold text-[var(--color-text)] mb-3">
          Floor Sign-Off Authorization Row (Included on Manpower Allocation Print)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 text-center text-[11px]">
          {OP_ALLOCATION_SIGNOFFS.map(role => (
            <div
              key={role}
              className="pt-6 pb-1.5 border-t border-[var(--color-border)] text-[var(--color-text-muted)] font-medium"
            >
              {role}
            </div>
          ))}
        </div>
      </div>

      {/* Full-Size Style Picture Lightbox */}
      {previewImageOpen && resolvedStyleImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setPreviewImageOpen(false)}
        >
          <div
            className="relative max-w-3xl max-h-[85vh] w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex flex-col gap-3 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="font-bold text-[var(--color-text)]">
                Style Picture — <span className="font-mono">{bulletin.styleNo}</span>{' '}
                <span className="font-normal text-[var(--color-text-muted)]">
                  ({bulletin.customer} · {bulletin.productType})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImageOpen(false)}
                className="p-1 rounded hover:bg-[var(--color-surface-2)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center bg-[var(--color-bg)] rounded border border-[var(--color-border)] p-2 overflow-hidden">
              <img
                src={resolvedStyleImageUrl}
                alt={bulletin.styleNo}
                className="max-w-full max-h-[70vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
