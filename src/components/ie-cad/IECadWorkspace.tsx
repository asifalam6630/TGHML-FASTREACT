import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { Style } from '../../types';
import {
  BulletinStatus,
  IECadStoreState,
  IEStyle,
  LearningCurveConfig,
  OBOperationRow,
  OBRevisionSnapshot,
  OperationBulletin,
  ThreadRowOverride,
  TrainingRecord
} from '../../types/ieCad';
import {
  ieCadRepository,
  consumePendingIEStyleId,
  consumePendingIEStyleRequest,
  setPendingIEMasterSubTab
} from '../../services/ieCadRepository';
import { calculateOperationBulletin } from '../../calc/ob';
import { calculateThreadConsumption } from '../../calc/thread';
import {
  analyzeBulletinAllocationAndSkillGaps,
  AssignedOperatorEntry,
  buildRowOperatorPatch,
  getLearningProfileForComplexity
} from '../../calc/learningCurve';
import { OperationBulletinTab } from './OperationBulletinTab';
import { OperatorSkillMatrixTab } from './OperatorSkillMatrixTab';
import { LearningCurveConfigTab } from './LearningCurveConfigTab';
import { OperatorAllocationTab } from './OperatorAllocationTab';
import { SkillGapAnalysisTab } from './SkillGapAnalysisTab';
import { ThreadConsumptionTab } from './ThreadConsumptionTab';
import { PrintViewsTab } from './PrintViewsTab';
import {
  LayoutDashboard,
  FileSpreadsheet,
  Plus,
  Copy,
  Search,
  Lock,
  CheckCircle2,
  GitBranch,
  Loader2,
  ArrowRight
} from 'lucide-react';

type TopSection = 'dashboard' | 'workspace';
type WorkspaceTab =
  | 'obd'
  | 'skill_matrix'
  | 'lc_config'
  | 'allocation'
  | 'skill_gap'
  | 'thread'
  | 'print';

const IE_NAV_STORAGE_KEY = 'turag_v4_ie_cad_nav_state';

function loadSavedIENavState(): {
  topSection: TopSection;
  workspaceTab: WorkspaceTab;
  activeStyleId: string | null;
} {
  const validTabs: WorkspaceTab[] = [
    'obd',
    'skill_matrix',
    'lc_config',
    'allocation',
    'skill_gap',
    'thread',
    'print'
  ];
  try {
    const raw = localStorage.getItem(IE_NAV_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        topSection?: string;
        workspaceTab?: string;
        activeStyleId?: string | null;
      };
      return {
        topSection: parsed.topSection === 'workspace' ? 'workspace' : 'dashboard',
        workspaceTab: validTabs.includes(parsed.workspaceTab as WorkspaceTab)
          ? (parsed.workspaceTab as WorkspaceTab)
          : 'obd',
        activeStyleId: typeof parsed.activeStyleId === 'string' ? parsed.activeStyleId : null
      };
    }
  } catch {
    // ignore
  }
  return { topSection: 'dashboard', workspaceTab: 'obd', activeStyleId: null };
}

function fmtDec(n: number, decimals: number): string {
  const f = 10 ** decimals;
  return (Math.round((n + 1e-12) * f) / f).toFixed(decimals);
}

export const IECadWorkspace: React.FC = () => {
  const { profile, firebaseUser, activeCategory } = useAuth();
  const {
    styles: planningStyles,
    buyers: planningBuyers,
    upsertStyleByCode,
    setActiveTab
  } = useApp();
  const actorName =
    profile?.displayName || firebaseUser?.displayName || activeCategory || 'IE Engineer';

  const [store, setStore] = useState<IECadStoreState | null>(null);
  const [loading, setLoading] = useState(true);

  const initialNav = useMemo(() => loadSavedIENavState(), []);
  const [topSection, setTopSection] = useState<TopSection>(initialNav.topSection);
  const [activeStyleId, setActiveStyleId] = useState<string | null>(initialNav.activeStyleId);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>(initialNav.workspaceTab);

  useEffect(() => {
    try {
      localStorage.setItem(
        IE_NAV_STORAGE_KEY,
        JSON.stringify({ topSection, workspaceTab, activeStyleId })
      );
    } catch {
      // ignore
    }
  }, [topSection, workspaceTab, activeStyleId]);

  // Dashboard filters & new style modal
  const [dashSearch, setDashSearch] = useState('');
  const [dashStatusFilter, setDashStatusFilter] = useState<'All' | BulletinStatus>('All');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newStyleNo, setNewStyleNo] = useState('');
  const [newBuyer, setNewBuyer] = useState('');
  const [newProductType, setNewProductType] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [newChassisId, setNewChassisId] = useState('');
  const [newEstQty, setNewEstQty] = useState(10000);
  const [newCopyFromStyleId, setNewCopyFromStyleId] = useState('');
  const [newFromPlanningStyleId, setNewFromPlanningStyleId] = useState('');
  const [newModalError, setNewModalError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void ieCadRepository.loadState().then(loaded => {
      if (!mounted) return;
      setStore(loaded);
      const pendingStyleId = consumePendingIEStyleId();
      const pendingStyleReq = consumePendingIEStyleRequest();
      if (pendingStyleId && loaded.styles.some(s => s.id === pendingStyleId)) {
        setActiveStyleId(pendingStyleId);
        setTopSection('workspace');
        setWorkspaceTab('obd');
      } else if (pendingStyleReq && pendingStyleReq.styleCode) {
        const normCode = pendingStyleReq.styleCode.trim().toUpperCase();
        const existingStyle = loaded.styles.find(
          s => s.styleNo.trim().toUpperCase() === normCode
        );
        if (existingStyle) {
          setActiveStyleId(existingStyle.id);
          setTopSection('workspace');
          setWorkspaceTab('obd');
        } else {
          setTopSection('dashboard');
          setNewCopyFromStyleId('');
          setNewFromPlanningStyleId('');
          setNewStyleNo(pendingStyleReq.styleCode.trim());
          setNewBuyer(pendingStyleReq.buyer || loaded.lookups.buyers[0] || 'HANES');
          setNewProductType(
            pendingStyleReq.productType || loaded.lookups.productTypes[0] || 'Basic T-Shirt'
          );
          setNewUnit(loaded.lookups.units[0] || 'Turag');
          setNewChassisId(loaded.chassisList[0]?.id || 'chassis-b1');
          setNewEstQty(Math.max(1, pendingStyleReq.orderQty || 10000));
          setNewModalError(null);
          setShowNewModal(true);
        }
      } else if (
        initialNav.activeStyleId &&
        loaded.styles.some(s => s.id === initialNav.activeStyleId)
      ) {
        setActiveStyleId(initialNav.activeStyleId);
      } else if (loaded.styles.length > 0) {
        setActiveStyleId(loaded.styles[0].id);
      }
      // Ensure existing IE styles are reflected in the unified Planning Style Library
      loaded.bulletins.forEach(bul => {
        const smvSum = bul.operations.reduce((sum, op) => sum + (Number(op.smv) || 0), 0);
        const chassis = loaded.chassisList.find(c => c.id === bul.chassisId);
        upsertStyleByCode(
          bul.styleNo,
          {
            buyer: bul.customer,
            category: bul.productType,
            smv: smvSum > 0 ? Number(smvSum.toFixed(2)) : undefined,
            standardManpower: chassis?.manpower,
            targetEfficiency: bul.targetEfficiencyPct,
            color: bul.bodyColour || undefined,
            unit: bul.unit,
            chassisId: bul.chassisId,
            layoutBy: bul.layoutBy,
            size: bul.size,
            estimatedQty: bul.estimatedQty,
            costingBasis: bul.costingBasis,
            ...(bul.imageDataUrl ? { imageDataUrl: bul.imageDataUrl } : {}),
            bulletinStatus: bul.status,
            syncedFromIE: true
          },
          { silent: true }
        );
      });
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [upsertStyleByCode]);

  const updateStore = useCallback((updater: (prev: IECadStoreState) => IECadStoreState) => {
    setStore(prev => {
      if (!prev) return prev;
      const next = updater(prev);
      void ieCadRepository.saveState(next);
      return next;
    });
  }, []);

  // Active Style & Bulletin
  const activeStyle = useMemo(
    () => store?.styles.find(s => s.id === activeStyleId) || store?.styles[0] || null,
    [store, activeStyleId]
  );

  const activeBulletin = useMemo(() => {
    if (!store || !activeStyle) return null;
    return store.bulletins.find(b => b.styleId === activeStyle.id) || null;
  }, [store, activeStyle]);

  const activeChassisName = useMemo(() => {
    if (!store || !activeBulletin) return 'Chassis-B1';
    return (
      store.chassisList.find(
        c => c.id === activeBulletin.chassisId || c.name === activeBulletin.chassisId
      )?.name || activeBulletin.chassisId
    );
  }, [store, activeBulletin]);

  // Live pure calculations for active bulletin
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

  const threadResult = useMemo(() => {
    if (!store || !activeBulletin) return null;
    return calculateThreadConsumption({
      operations: activeBulletin.operations,
      threadOverrides: activeBulletin.threadOverrides,
      machines: store.machines,
      machineAliases: store.machineAliases,
      orderQty: activeBulletin.estimatedQty,
      wastagePct: activeBulletin.wastagePct,
      metersPerCone: activeBulletin.metersPerCone,
      autoParseLength: activeBulletin.autoParseLength
    });
  }, [store, activeBulletin]);

  // Live pure calculations for Skill Matrix Allocation & Skill Gap Analysis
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

  // Dashboard enriched summaries
  const dashboardRows = useMemo(() => {
    if (!store) return [];
    const q = dashSearch.trim().toLowerCase();
    return store.styles
      .filter(st => st.active !== false)
      .map(st => {
        const bul = store.bulletins.find(b => b.styleId === st.id);
        const ob = bul
          ? calculateOperationBulletin({
              operations: bul.operations,
              chassisId: bul.chassisId,
              chassisList: store.chassisList,
              machines: store.machines,
              machineAliases: store.machineAliases,
              targetEfficiencyPct: bul.targetEfficiencyPct,
              estimatedQty: bul.estimatedQty,
              buyer: bul.customer,
              styleNo: bul.styleNo,
              costingBasis: bul.costingBasis,
              qtyEfficiencyBands: store.lookups.qtyEfficiencyBands,
              settings: store.settings
            })
          : null;
        const th = bul
          ? calculateThreadConsumption({
              operations: bul.operations,
              threadOverrides: bul.threadOverrides,
              machines: store.machines,
              machineAliases: store.machineAliases,
              orderQty: bul.estimatedQty,
              wastagePct: bul.wastagePct,
              metersPerCone: bul.metersPerCone,
              autoParseLength: bul.autoParseLength
            })
          : null;
        const chassis = store.chassisList.find(c => c.id === (bul?.chassisId || st.chassisId));
        return { style: st, bulletin: bul, ob, th, chassisName: chassis?.name || '—' };
      })
      .filter(item => {
        const status = item.bulletin?.status || item.style.status;
        if (dashStatusFilter !== 'All' && status !== dashStatusFilter) return false;
        if (!q) return true;
        return (
          item.style.styleNo.toLowerCase().includes(q) ||
          item.style.buyer.toLowerCase().includes(q) ||
          item.style.productType.toLowerCase().includes(q) ||
          item.style.unit.toLowerCase().includes(q)
        );
      });
  }, [store, dashSearch, dashStatusFilter]);

  // Merged Buyer & Product Type lists (Planning Library + IE Master Lookups)
  const mergedBuyers = useMemo(() => {
    if (!store) return [];
    const set = new Set<string>([
      ...store.lookups.buyers,
      ...planningBuyers.map(b => b.name),
      ...planningStyles.map(s => s.buyer),
      ...(activeBulletin?.customer ? [activeBulletin.customer] : [])
    ]);
    return Array.from(set).filter(Boolean);
  }, [store, planningBuyers, planningStyles, activeBulletin]);

  const mergedProductTypes = useMemo(() => {
    if (!store) return [];
    const set = new Set<string>([
      ...store.lookups.productTypes,
      ...planningStyles.map(s => s.category),
      ...(activeBulletin?.productType ? [activeBulletin.productType] : [])
    ]);
    return Array.from(set).filter(Boolean);
  }, [store, planningStyles, activeBulletin]);

  // --- Handlers: Bulletin & Style Updates (with bidirectional sync to Planning Style Library) ---
  const handleUpdateBulletin = useCallback(
    (patch: Partial<OperationBulletin>) => {
      if (!activeBulletin || !store) return;
      const now = new Date().toISOString();
      const mergedBulletin: OperationBulletin = {
        ...activeBulletin,
        ...patch,
        updatedBy: actorName,
        updatedAt: now
      };

      updateStore(prev => ({
        ...prev,
        bulletins: prev.bulletins.map(b =>
          b.id === activeBulletin.id ? mergedBulletin : b
        ),
        styles: prev.styles.map(s => {
          if (s.id !== activeBulletin.styleId) return s;
          return {
            ...s,
            styleNo: mergedBulletin.styleNo,
            buyer: mergedBulletin.customer,
            productType: mergedBulletin.productType,
            unit: mergedBulletin.unit,
            chassisId: mergedBulletin.chassisId,
            layoutBy: mergedBulletin.layoutBy,
            size: mergedBulletin.size,
            bodyColour: mergedBulletin.bodyColour,
            estimatedQty: mergedBulletin.estimatedQty,
            costingBasis: mergedBulletin.costingBasis,
            imageDataUrl: mergedBulletin.imageDataUrl,
            status: mergedBulletin.status,
            updatedBy: actorName,
            updatedAt: now
          };
        })
      }));

      // Push updates into the Planning Style Library (add if new style no, update if existing)
      if (mergedBulletin.styleNo.trim()) {
        const smvSum = mergedBulletin.operations.reduce(
          (sum, op) => sum + (Number(op.smv) || 0),
          0
        );
        const chassis = store.chassisList.find(c => c.id === mergedBulletin.chassisId);
        upsertStyleByCode(
          mergedBulletin.styleNo,
          {
            buyer: mergedBulletin.customer,
            category: mergedBulletin.productType,
            smv: smvSum > 0 ? Number(smvSum.toFixed(2)) : undefined,
            standardManpower: chassis?.manpower,
            targetEfficiency: mergedBulletin.targetEfficiencyPct,
            color: mergedBulletin.bodyColour || undefined,
            unit: mergedBulletin.unit,
            chassisId: mergedBulletin.chassisId,
            layoutBy: mergedBulletin.layoutBy,
            size: mergedBulletin.size,
            estimatedQty: mergedBulletin.estimatedQty,
            costingBasis: mergedBulletin.costingBasis,
            ...('imageDataUrl' in patch ? { imageDataUrl: mergedBulletin.imageDataUrl || '' } : {}),
            bulletinStatus: mergedBulletin.status,
            syncedFromIE: true
          },
          { silent: true }
        );
      }
    },
    [activeBulletin, store, actorName, updateStore, upsertStyleByCode]
  );

  // Pull style metadata directly from Planning Style Library into active Operation Bulletin
  const handleSelectPlanningStyle = useCallback(
    (ps: Style) => {
      if (!activeBulletin || !store) return;
      const matchedChassis = ps.chassisId
        ? store.chassisList.find(c => c.id === ps.chassisId || c.name === ps.chassisId)
        : undefined;

      handleUpdateBulletin({
        styleNo: ps.code,
        customer: ps.buyer || activeBulletin.customer,
        productType: ps.category || activeBulletin.productType,
        unit: ps.unit || activeBulletin.unit,
        chassisId: matchedChassis?.id || activeBulletin.chassisId,
        layoutBy: ps.layoutBy || activeBulletin.layoutBy,
        size: ps.size || activeBulletin.size,
        bodyColour: ps.color || activeBulletin.bodyColour,
        estimatedQty: ps.estimatedQty || activeBulletin.estimatedQty,
        costingBasis: ps.costingBasis || activeBulletin.costingBasis,
        targetEfficiencyPct:
          ps.targetEfficiency > 0 ? ps.targetEfficiency : activeBulletin.targetEfficiencyPct,
        imageDataUrl: ps.imageDataUrl ?? activeBulletin.imageDataUrl
      });
    },
    [activeBulletin, store, handleUpdateBulletin]
  );

  const handleUpdateOperations = useCallback(
    (rows: OBOperationRow[]) => {
      handleUpdateBulletin({ operations: rows });
    },
    [handleUpdateBulletin]
  );

  const handleUpdateThreadOverride = useCallback(
    (obRowId: string, patch: Partial<ThreadRowOverride>) => {
      if (!activeBulletin) return;
      const existing = activeBulletin.threadOverrides[obRowId] || {
        obRowId,
        sewingLengthCm: null,
        remarks: 'AS PER SAMPLE'
      };
      handleUpdateBulletin({
        threadOverrides: {
          ...activeBulletin.threadOverrides,
          [obRowId]: { ...existing, ...patch }
        }
      });
    },
    [activeBulletin, handleUpdateBulletin]
  );

  const handleResetThreadRates = useCallback(() => {
    if (!activeBulletin) return;
    const cleaned: Record<string, ThreadRowOverride> = {};
    Object.entries(activeBulletin.threadOverrides).forEach(([id, ov]) => {
      cleaned[id] = {
        ...ov,
        ppPerCmOverride: null,
        nyPerCmOverride: null
      };
    });
    handleUpdateBulletin({ threadOverrides: cleaned });
  }, [activeBulletin, handleUpdateBulletin]);

  // --- Skill Matrix & Learning Curve Governance Handlers ---
  const handleUpdateLearningConfig = useCallback(
    (nextConfig: LearningCurveConfig) => {
      updateStore(prev => ({
        ...prev,
        learningCurveConfig: nextConfig
      }));
    },
    [updateStore]
  );

  const handleApplyProfilesToBulletin = useCallback(() => {
    if (!activeBulletin || !store) return;
    const updatedOps = activeBulletin.operations.map(row => {
      const profile = getLearningProfileForComplexity(row.complexity, store.learningCurveConfig);
      return {
        ...row,
        complexity: row.complexity || profile.complexity,
        expectedLearningDays: profile.learningDurationDays,
        initialEfficiencyPct: profile.initialEfficiencyPct,
        targetEfficiencyPct: profile.targetEfficiencyPct
      };
    });
    handleUpdateOperations(updatedOps);
  }, [activeBulletin, store, handleUpdateOperations]);

  const handleConfirmOperatorAssignment = useCallback(
    (rowId: string, entries: AssignedOperatorEntry[]) => {
      if (!activeBulletin) return;
      const patch = buildRowOperatorPatch(entries);
      const updatedOps = activeBulletin.operations.map(row =>
        row.id === rowId
          ? {
              ...row,
              ...patch
            }
          : row
      );
      handleUpdateOperations(updatedOps);
    },
    [activeBulletin, handleUpdateOperations]
  );

  const handleUpdateSingleOperationRow = useCallback(
    (rowId: string, patch: Partial<OBOperationRow>) => {
      if (!activeBulletin) return;
      handleUpdateOperations(
        activeBulletin.operations.map(row => (row.id === rowId ? { ...row, ...patch } : row))
      );
    },
    [activeBulletin, handleUpdateOperations]
  );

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

  // --- Workflow: Status transitions (Draft -> Approved -> Locked -> Revise) ---
  const handleChangeStatus = (nextStatus: BulletinStatus) => {
    if (!activeBulletin || !obResult) return;
    const now = new Date().toISOString();
    const snapshot: OBRevisionSnapshot = {
      revision: activeBulletin.revision,
      savedAt: now,
      savedBy: actorName,
      status: nextStatus,
      summaryNote: `Status changed to ${nextStatus}`,
      sewingSmv: obResult.summary.sewingSmv,
      pcsPerHour: Math.round(obResult.summary.pcsPerHour),
      totalManpower: Number(obResult.summary.totalManpower.toFixed(1)),
      operationsCount: activeBulletin.operations.length
    };
    handleUpdateBulletin({
      status: nextStatus,
      revisions: [snapshot, ...activeBulletin.revisions]
    });
  };

  const handleReviseLockedBulletin = () => {
    if (!activeBulletin || !obResult) return;
    const now = new Date().toISOString();
    const nextRev = activeBulletin.revision + 1;
    const snapshot: OBRevisionSnapshot = {
      revision: nextRev,
      savedAt: now,
      savedBy: actorName,
      status: 'Draft',
      summaryNote: `Created Revision ${nextRev} from Locked Rev ${activeBulletin.revision}`,
      sewingSmv: obResult.summary.sewingSmv,
      pcsPerHour: Math.round(obResult.summary.pcsPerHour),
      totalManpower: Number(obResult.summary.totalManpower.toFixed(1)),
      operationsCount: activeBulletin.operations.length
    };
    handleUpdateBulletin({
      revision: nextRev,
      status: 'Draft',
      revisions: [snapshot, ...activeBulletin.revisions]
    });
  };

  // --- New Style / Copy from Existing Style / Connect Planning Style Library ---
  const openNewBulletinModal = (copyFromId = '') => {
    if (!store) return;
    const sourceStyle = copyFromId ? store.styles.find(s => s.id === copyFromId) : null;
    setNewCopyFromStyleId(copyFromId);
    setNewFromPlanningStyleId('');
    setNewStyleNo(sourceStyle ? `${sourceStyle.styleNo}-COPY` : '');
    setNewBuyer(sourceStyle?.buyer || mergedBuyers[0] || 'HANES');
    setNewProductType(sourceStyle?.productType || mergedProductTypes[0] || 'Touser');
    setNewUnit(sourceStyle?.unit || store.lookups.units[0] || 'ATPML');
    setNewChassisId(sourceStyle?.chassisId || store.chassisList[0]?.id || 'chassis-b1');
    setNewEstQty(sourceStyle?.estimatedQty || 10000);
    setNewModalError(null);
    setShowNewModal(true);
  };

  const handlePickPlanningStyleInModal = (planningStyleId: string) => {
    setNewFromPlanningStyleId(planningStyleId);
    if (!planningStyleId) return;
    const ps = planningStyles.find(s => s.id === planningStyleId);
    if (!ps) return;
    setNewStyleNo(ps.code);
    if (ps.buyer) setNewBuyer(ps.buyer);
    if (ps.category) setNewProductType(ps.category);
    if (ps.unit) setNewUnit(ps.unit);
    if (ps.chassisId) setNewChassisId(ps.chassisId);
    if (ps.estimatedQty) setNewEstQty(ps.estimatedQty);
  };

  const handleCreateBulletin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!store) return;
    const styleNo = newStyleNo.trim();
    if (!styleNo) {
      setNewModalError('Style No is required.');
      return;
    }
    if (store.styles.some(s => s.styleNo.trim().toUpperCase() === styleNo.toUpperCase())) {
      setNewModalError(`Style No "${styleNo}" already has an Operation Bulletin. Open it from the Dashboard instead.`);
      return;
    }

    const now = new Date().toISOString();
    const styleId = `style-${Date.now()}`;
    const bulletinId = `bul-${Date.now()}`;

    const sourceBulletin = newCopyFromStyleId
      ? store.bulletins.find(b => b.styleId === newCopyFromStyleId)
      : null;

    const linkedPlanningStyle =
      planningStyles.find(s => s.id === newFromPlanningStyleId) ||
      planningStyles.find(s => s.code.trim().toUpperCase() === styleNo.toUpperCase()) ||
      null;

    const clonedOps: OBOperationRow[] = sourceBulletin
      ? sourceBulletin.operations.map((op, i) => ({
          ...op,
          id: `oprow-${Date.now()}-${i}`,
          operatorName: '',
          machineNo: '',
          qualityConfirmed: false
        }))
      : [];

    const newStyle: IEStyle = {
      id: styleId,
      styleNo,
      buyer: newBuyer || linkedPlanningStyle?.buyer || mergedBuyers[0] || 'HANES',
      productType: newProductType || linkedPlanningStyle?.category || mergedProductTypes[0] || 'Touser',
      unit: newUnit || linkedPlanningStyle?.unit || store.lookups.units[0] || 'ATPML',
      chassisId: newChassisId || linkedPlanningStyle?.chassisId || store.chassisList[0]?.id || 'chassis-b1',
      layoutBy: linkedPlanningStyle?.layoutBy || store.lookups.layoutByUsers[0] || actorName,
      size: linkedPlanningStyle?.size || sourceBulletin?.size || 'M',
      bodyColour: linkedPlanningStyle?.color || sourceBulletin?.bodyColour || 'NAVY',
      estimatedQty: Math.max(1, Number(newEstQty) || linkedPlanningStyle?.estimatedQty || 10000),
      costingBasis:
        linkedPlanningStyle?.costingBasis ||
        sourceBulletin?.costingBasis ||
        store.lookups.costingBases[0] ||
        'BASED ON SKETCH',
      imageDataUrl: linkedPlanningStyle?.imageDataUrl || sourceBulletin?.imageDataUrl,
      status: 'Draft',
      active: true,
      createdBy: actorName,
      updatedBy: actorName,
      createdAt: now,
      updatedAt: now
    };

    const newBulletin: OperationBulletin = {
      id: bulletinId,
      styleId,
      revision: 1,
      status: 'Draft',
      styleNo: newStyle.styleNo,
      unit: newStyle.unit,
      layoutBy: newStyle.layoutBy,
      chassisId: newStyle.chassisId,
      customer: newStyle.buyer,
      productType: newStyle.productType,
      targetEfficiencyPct:
        linkedPlanningStyle && linkedPlanningStyle.targetEfficiency > 0
          ? linkedPlanningStyle.targetEfficiency
          : store.settings.defaultTargetEfficiencyPct,
      lineNumber: '',
      feedingDate: now.slice(0, 10),
      imageDataUrl: newStyle.imageDataUrl,
      estimatedQty: newStyle.estimatedQty,
      costingBasis: newStyle.costingBasis,
      size: newStyle.size,
      bodyColour: newStyle.bodyColour,
      preparedBy: actorName,
      wastagePct: store.settings.defaultWastagePct,
      metersPerCone: store.settings.defaultMetersPerCone,
      autoParseLength: store.settings.autoParseSewingLength,
      showCones: store.settings.enableConeConversion,
      operations: clonedOps,
      threadOverrides: {},
      revisions: [
        {
          revision: 1,
          savedAt: now,
          savedBy: actorName,
          status: 'Draft',
          summaryNote: sourceBulletin
            ? `Copied from ${sourceBulletin.styleNo}`
            : linkedPlanningStyle
            ? `Connected from Planning Style Library (${linkedPlanningStyle.code})`
            : 'Created new bulletin',
          sewingSmv: clonedOps.reduce((s, r) => s + r.smv, 0),
          pcsPerHour: 0,
          totalManpower: 0,
          operationsCount: clonedOps.length
        }
      ],
      createdBy: actorName,
      updatedBy: actorName,
      createdAt: now,
      updatedAt: now
    };

    updateStore(prev => ({
      ...prev,
      styles: [newStyle, ...prev.styles],
      bulletins: [newBulletin, ...prev.bulletins]
    }));

    // Upsert into unified Planning Style Library
    const chassis = store.chassisList.find(c => c.id === newStyle.chassisId);
    upsertStyleByCode(newStyle.styleNo, {
      buyer: newStyle.buyer,
      category: newStyle.productType,
      smv: clonedOps.length > 0 ? Number(clonedOps.reduce((s, r) => s + r.smv, 0).toFixed(2)) : linkedPlanningStyle?.smv,
      standardManpower: chassis?.manpower,
      targetEfficiency: newBulletin.targetEfficiencyPct,
      color: newStyle.bodyColour,
      unit: newStyle.unit,
      chassisId: newStyle.chassisId,
      layoutBy: newStyle.layoutBy,
      size: newStyle.size,
      estimatedQty: newStyle.estimatedQty,
      costingBasis: newStyle.costingBasis,
      imageDataUrl: newStyle.imageDataUrl,
      bulletinStatus: 'Draft',
      syncedFromIE: true
    });

    setActiveStyleId(styleId);
    setShowNewModal(false);
    setTopSection('workspace');
    setWorkspaceTab('obd');
  };

  if (loading || !store) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-xs text-[var(--color-text-muted)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading IE &amp; CAD Thread Consumption System...</span>
      </div>
    );
  }

  const isLocked = activeBulletin?.status === 'Locked';
  const approvedOrLockedCount = store.bulletins.filter(
    b => b.status === 'Approved' || b.status === 'Locked'
  ).length;

  return (
    <div className="w-full max-w-[1920px] min-h-[calc(100vh-92px)] mx-auto px-4 py-3.5 space-y-4 print:p-0 print:max-w-none print:min-h-0">
      {/* Top IE & CAD Module Sub-Navigation (Hidden on print) */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
        <div>
          <h1 className="text-base font-bold tracking-tight text-[var(--color-text)]">
            Turag IE &amp; CAD Thread Consumption System
          </h1>
        </div>

        <nav className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
              { id: 'workspace', label: 'Style Workspace', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> }
            ] as const
          ).map(item => {
            const active = topSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTopSection(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] font-medium'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* ================= 1. DASHBOARD ================= */}
      {topSection === 'dashboard' && (
        <div className="space-y-4">
          {/* Quick Stats Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
              <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Active Styles / Bulletins</div>
              <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-[var(--color-text)]">
                {store.styles.filter(s => s.active !== false).length}
              </div>
            </div>
            <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
              <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Approved / Locked</div>
              <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-emerald-600 dark:text-emerald-400">
                {approvedOrLockedCount}
              </div>
            </div>
            <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
              <div className="text-[11px] font-medium text-[var(--color-text-muted)]">GSD Operations Library</div>
              <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-[var(--color-text)]">
                {store.operations.filter(o => o.active !== false).length}
              </div>
            </div>
            <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] px-4 py-3">
              <div className="text-[11px] font-medium text-[var(--color-text-muted)]">Machines &amp; Aliases</div>
              <div className="text-xl font-bold font-mono tabular-nums mt-0.5 text-[var(--color-text)]">
                {store.machines.filter(m => m.active !== false).length}{' '}
                <span className="text-xs font-normal text-[var(--color-text-muted)]">
                  · {store.machineAliases.length} aliases
                </span>
              </div>
            </div>
          </div>

          {/* Search, Status Filter & New Bulletin Toolbar */}
          <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={dashSearch}
                    onChange={e => setDashSearch(e.target.value)}
                    placeholder="Search style no, buyer, product..."
                    className="pl-8 pr-3 py-1.5 w-64 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-blue-500"
                  />
                </div>

                <select
                  value={dashStatusFilter}
                  onChange={e => setDashStatusFilter(e.target.value as 'All' | BulletinStatus)}
                  className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-xs text-[var(--color-text)]"
                >
                  <option value="All">All Statuses</option>
                  <option value="Draft">Draft</option>
                  <option value="Approved">Approved</option>
                  <option value="Locked">Locked</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openNewBulletinModal('')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Bulletin</span>
                </button>
              </div>
            </div>

            {/* Styles / Bulletins Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                    <th className="py-2.5 px-3">Style No</th>
                    <th className="py-2.5 px-3">Buyer · Product</th>
                    <th className="py-2.5 px-3">Unit · Chassis</th>
                    <th className="py-2.5 px-3">Revision &amp; Status</th>
                    <th className="py-2.5 px-3 text-right">Ops</th>
                    <th className="py-2.5 px-3 text-right">Sewing SMV</th>
                    <th className="py-2.5 px-3 text-right">PCS/Hr</th>
                    <th className="py-2.5 px-3 text-right">Thread PP / NY (m)</th>
                    <th className="py-2.5 px-3">Updated</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {dashboardRows.map(({ style, bulletin, ob, th, chassisName }) => (
                    <tr key={style.id} className="hover:bg-[var(--color-surface-2)]/60">
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--color-text)]">
                        {style.styleNo}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-[var(--color-text)]">{style.buyer}</span>
                        <span className="text-[var(--color-text-muted)]"> · {style.productType}</span>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--color-text-muted)]">
                        {style.unit} · {chassisName}
                      </td>
                      <td className="py-2.5 px-3 font-medium">
                        Rev {bulletin?.revision ?? 1} ·{' '}
                        <span
                          className={
                            (bulletin?.status || style.status) === 'Locked'
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : (bulletin?.status || style.status) === 'Approved'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-blue-600 dark:text-blue-400 font-semibold'
                          }
                        >
                          {bulletin?.status || style.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {bulletin?.operations.length ?? 0}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                        {ob ? fmtDec(ob.summary.sewingSmv, 2) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                        {ob ? Math.round(ob.summary.pcsPerHour) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {th ? `${th.ttlPpMeters.toFixed(2)} / ${th.ttlNyMeters.toFixed(2)}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--color-text-muted)] whitespace-nowrap">
                        {bulletin?.updatedBy || style.updatedBy} · {(bulletin?.updatedAt || style.updatedAt).slice(0, 10)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openNewBulletinModal(style.id)}
                          title="Copy from this style"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[var(--color-text)] cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveStyleId(style.id);
                            setTopSection('workspace');
                            setWorkspaceTab('obd');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold cursor-pointer"
                        >
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {dashboardRows.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-[var(--color-text-muted)]">
                        No matching styles found. Click <strong>New Bulletin</strong> to create one.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= 2. STYLE WORKSPACE ================= */}
      {topSection === 'workspace' && activeBulletin && obResult && threadResult && (
        <div className="space-y-4">
          {/* Style Context Bar + Revision / Approval Workflow (hidden on print) */}
          <div className="print:hidden border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <select
                value={activeStyle?.id || ''}
                onChange={e => setActiveStyleId(e.target.value)}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold text-[var(--color-text)]"
              >
                {store.styles
                  .filter(s => s.active !== false)
                  .map(s => (
                    <option key={s.id} value={s.id}>
                      {s.styleNo} — {s.buyer} ({s.productType})
                    </option>
                  ))}
              </select>

              <span className="text-[var(--color-text-muted)]">
                Rev <strong className="text-[var(--color-text)] font-mono">{activeBulletin.revision}</strong> ·{' '}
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
                </strong>{' '}
                · Updated by {activeBulletin.updatedBy}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => openNewBulletinModal(activeBulletin.styleId)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Style</span>
              </button>

              {activeBulletin.status === 'Draft' && (
                <button
                  type="button"
                  onClick={() => handleChangeStatus('Approved')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve</span>
                </button>
              )}

              {activeBulletin.status === 'Approved' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleChangeStatus('Draft')}
                    className="px-2.5 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] cursor-pointer"
                  >
                    Return to Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeStatus('Locked')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock Revision</span>
                  </button>
                </>
              )}

              {activeBulletin.status === 'Locked' && (
                <button
                  type="button"
                  onClick={handleReviseLockedBulletin}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>Revise (Create Rev {activeBulletin.revision + 1})</span>
                </button>
              )}
            </div>
          </div>

          {/* Integrated Operation Bulletin Module Navigation (Section 13 + Thread & Print) */}
          <div className="print:hidden border-b border-[var(--color-border)] flex flex-wrap items-center gap-1 pb-2">
            {(
              [
                { id: 'obd', label: '1. Operation Breakdown' },
                { id: 'skill_matrix', label: '2. Operator Skill Matrix' },
                { id: 'lc_config', label: '3. Learning Curve Config' },
                { id: 'allocation', label: '4. Operator Allocation' },
                {
                  id: 'skill_gap',
                  label:
                    skillGapSummary &&
                    skillGapSummary.trainingRequiredCount +
                      skillGapSummary.reassignmentRecommendedCount >
                      0
                      ? `5. Skill Gap Analysis (${
                          skillGapSummary.trainingRequiredCount +
                          skillGapSummary.reassignmentRecommendedCount
                        })`
                      : '5. Skill Gap Analysis'
                },
                { id: 'thread', label: '6. Thread Consumption' },
                { id: 'print', label: '7. Print & Export' }
              ] as const
            ).map(tab => {
              const active = workspaceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorkspaceTab(tab.id)}
                  className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Tab 1: Operation Breakdown (OBD + IE Skill & Learning Fields + Allocation + Sketch & Revisions) */}
          {workspaceTab === 'obd' && (
            <OperationBulletinTab
              bulletin={activeBulletin}
              obResult={obResult}
              operationsMaster={store.operations}
              machinesMaster={store.machines}
              machineAliases={store.machineAliases}
              chassisList={store.chassisList}
              units={store.lookups.units}
              buyers={mergedBuyers}
              productTypes={mergedProductTypes}
              layoutByUsers={store.lookups.layoutByUsers}
              costingBases={store.lookups.costingBases}
              planningStyles={planningStyles}
              operators={store.operators}
              skillAssessments={store.skillAssessments}
              learningConfig={store.learningCurveConfig}
              readOnly={isLocked}
              onUpdateBulletin={handleUpdateBulletin}
              onUpdateOperations={handleUpdateOperations}
              onSelectPlanningStyle={handleSelectPlanningStyle}
            />
          )}

          {/* Tab 2: Operator Skill Matrix */}
          {workspaceTab === 'skill_matrix' && (
            <OperatorSkillMatrixTab
              store={store}
              activeBulletin={activeBulletin}
              actorName={actorName}
              canApprove={true}
              onUpdateStore={updateStore}
            />
          )}

          {/* Tab 3: Learning Curve Configuration */}
          {workspaceTab === 'lc_config' && (
            <LearningCurveConfigTab
              config={store.learningCurveConfig}
              activeBulletin={activeBulletin}
              readOnly={isLocked}
              onUpdateConfig={handleUpdateLearningConfig}
              onApplyProfilesToBulletin={handleApplyProfilesToBulletin}
            />
          )}

          {/* Tab 4: Operator Allocation (Skill-Aware with Explicit Confirmation) */}
          {workspaceTab === 'allocation' && skillGapSummary && (
            <OperatorAllocationTab
              bulletin={activeBulletin}
              skillGapSummary={skillGapSummary}
              operators={store.operators}
              skillAssessments={store.skillAssessments}
              machineAliases={store.machineAliases}
              readOnly={isLocked}
              canConfirmAllocation={true}
              onConfirmOperatorAssignment={handleConfirmOperatorAssignment}
              onUpdateOperationRow={handleUpdateSingleOperationRow}
            />
          )}

          {/* Tab 5: Skill Gap Analysis */}
          {workspaceTab === 'skill_gap' && skillGapSummary && (
            <SkillGapAnalysisTab
              bulletin={activeBulletin}
              skillGapSummary={skillGapSummary}
              operators={store.operators}
              assessments={store.skillAssessments}
              trainingHistory={store.trainingHistory}
              readOnly={isLocked}
              onScheduleTraining={handleScheduleTraining}
              onNavigateToAllocation={() => setWorkspaceTab('allocation')}
              onNavigateToSkillMatrix={() => setWorkspaceTab('skill_matrix')}
            />
          )}

          {/* Tab 6: Thread Consumption */}
          {workspaceTab === 'thread' && (
            <ThreadConsumptionTab
              bulletin={activeBulletin}
              obResult={obResult}
              threadResult={threadResult}
              readOnly={isLocked}
              onUpdateBulletin={handleUpdateBulletin}
              onUpdateThreadOverride={handleUpdateThreadOverride}
              onResetToMasterRates={handleResetThreadRates}
              onOpenAliasSettings={() => {
                setPendingIEMasterSubTab('aliases');
                setActiveTab('master');
              }}
            />
          )}

          {/* Tab 7: Print & Export */}
          {workspaceTab === 'print' && (
            <PrintViewsTab
              bulletin={activeBulletin}
              chassisName={activeChassisName}
              obResult={obResult}
              threadResult={threadResult}
            />
          )}
        </div>
      )}

      {/* ================= NEW / COPY BULLETIN MODAL ================= */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateBulletin}
            className="w-full max-w-lg rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-4 shadow-2xl"
          >
            <div>
              <h3 className="text-sm font-bold text-[var(--color-text)]">
                {newCopyFromStyleId ? 'Copy from Existing Style' : 'Create New Style & Operation Bulletin'}
              </h3>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                {newCopyFromStyleId
                  ? 'Copies all operations, SMVs, and machines into a new Draft bulletin (Rev 1).'
                  : 'Connect an existing style from the Planning Style Library or enter a new Style No (auto-synced to Planning Style Library).'}
              </p>
            </div>

            {newModalError && (
              <div className="px-3 py-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-medium">
                {newModalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {!newCopyFromStyleId && planningStyles.length > 0 && (
                <label className="block sm:col-span-2">
                  <span className="block text-[var(--color-text-muted)] mb-1">
                    Import from Planning Style Library (Optional)
                  </span>
                  <select
                    value={newFromPlanningStyleId}
                    onChange={e => handlePickPlanningStyleInModal(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-blue-500/50 text-[var(--color-text)]"
                  >
                    <option value="">— Create new style or pick from Planning Style Library —</option>
                    {planningStyles.map(ps => (
                      <option key={ps.id} value={ps.id}>
                        {ps.code} · {ps.buyer} · {ps.category} (SMV {ps.smv})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block sm:col-span-2">
                <span className="block text-[var(--color-text-muted)] mb-1">Style No (Unique)</span>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g., TRG-2026-105"
                  value={newStyleNo}
                  onChange={e => setNewStyleNo(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono font-bold text-[var(--color-text)]"
                />
              </label>

              <label className="block">
                <span className="block text-[var(--color-text-muted)] mb-1">Buyer</span>
                <select
                  value={newBuyer}
                  onChange={e => setNewBuyer(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  {mergedBuyers.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-[var(--color-text-muted)] mb-1">Product Type</span>
                <select
                  value={newProductType}
                  onChange={e => setNewProductType(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  {mergedProductTypes.map(pt => (
                    <option key={pt} value={pt}>{pt}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-[var(--color-text-muted)] mb-1">Unit</span>
                <select
                  value={newUnit}
                  onChange={e => setNewUnit(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  {store.lookups.units.map(u => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-[var(--color-text-muted)] mb-1">Chassis</span>
                <select
                  value={newChassisId}
                  onChange={e => setNewChassisId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  {store.chassisList
                    .filter(c => c.active !== false)
                    .map(c => (
                      <option key={c.id} value={c.id}>{c.name} ({c.manpower} MP)</option>
                    ))}
                </select>
              </label>

              <label className="block sm:col-span-2">
                <span className="block text-[var(--color-text-muted)] mb-1">Estimated Order Qty</span>
                <input
                  type="number"
                  min={1}
                  value={newEstQty}
                  onChange={e => setNewEstQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)]"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--color-border)]">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                {newCopyFromStyleId ? 'Create Copy' : 'Create Bulletin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
