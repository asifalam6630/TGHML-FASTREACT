import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { IECadStoreState, TrainingRecord } from '../../types/ieCad';
import { ieCadRepository } from '../../services/ieCadRepository';
import { calculateOperationBulletin } from '../../calc/ob';
import { analyzeBulletinAllocationAndSkillGaps } from '../../calc/learningCurve';
import { OperatorSkillMatrixTab } from './OperatorSkillMatrixTab';
import { SkillGapAnalysisTab } from './SkillGapAnalysisTab';
import { Award, Loader2 } from 'lucide-react';

type SkillMenuTab = 'skill_matrix' | 'skill_gap';

const IE_NAV_STORAGE_KEY = 'turag_v4_ie_cad_nav_state';
const SKILL_NAV_STORAGE_KEY = 'turag_v4_operator_skill_nav_state';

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
    const raw = localStorage.getItem(SKILL_NAV_STORAGE_KEY);
    if (raw === 'skill_gap') return 'skill_gap';
  } catch {
    // ignore
  }
  return 'skill_matrix';
}

export const OperatorSkillMatrixWorkspace: React.FC = () => {
  const { profile, firebaseUser, activeCategory } = useAuth();
  const { setActiveTab } = useApp();
  const actorName =
    profile?.displayName || firebaseUser?.displayName || activeCategory || 'IE Engineer';

  const [store, setStore] = useState<IECadStoreState | null>(null);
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
    void ieCadRepository.loadState().then(loaded => {
      if (!mounted) return;
      setStore(loaded);
      setActiveStyleId(prev => {
        if (prev && loaded.styles.some(s => s.id === prev && s.active !== false)) {
          return prev;
        }
        return loaded.styles.find(s => s.active !== false)?.id || loaded.styles[0]?.id || null;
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

  if (loading || !store) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-xs text-[var(--color-text-muted)]">
        <Loader2 className="w-4 h-4 animate-spin text-[#009080]" />
        <span>Loading Operator Skill Matrix...</span>
      </div>
    );
  }

  const gapCount = skillGapSummary
    ? skillGapSummary.trainingRequiredCount + skillGapSummary.reassignmentRecommendedCount
    : 0;
  const isLocked = activeBulletin?.status === 'Locked';

  return (
    <div className="w-full max-w-[1920px] min-h-[calc(100vh-53px)] mx-auto px-4 py-3.5 space-y-4 print:p-0 print:max-w-none print:min-h-0">
      {/* Top Bar: Title, Active Style Selector, and Two Moved Tabs */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#009080] shrink-0" />
            <h1 className="text-base font-bold tracking-tight text-[var(--color-text)] whitespace-nowrap">
              Operator Skill Matrix
            </h1>
          </div>

          {activeBulletin && (
            <div className="flex items-center gap-2 text-xs">
              <select
                value={activeBulletin.styleId}
                onChange={e => handleSelectStyleId(e.target.value)}
                aria-label="Select Style Bulletin"
                className="px-2.5 py-1.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] font-mono font-semibold text-[var(--color-text)] cursor-pointer"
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

        {/* Moved Buttons: 1. Operator Skill Matrix & 2. Skill Gap Analysis */}
        <nav className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'skill_matrix' as SkillMenuTab, label: '1. Operator Skill Matrix' },
              {
                id: 'skill_gap' as SkillMenuTab,
                label:
                  gapCount > 0 ? `2. Skill Gap Analysis (${gapCount})` : '2. Skill Gap Analysis'
              }
            ] as const
          ).map(tab => {
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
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
        </nav>
      </div>

      {/* Tab 1: Operator Skill Matrix */}
      {activeSubTab === 'skill_matrix' && (
        <OperatorSkillMatrixTab
          store={store}
          activeBulletin={activeBulletin}
          actorName={actorName}
          canApprove={true}
          onUpdateStore={updateStore}
        />
      )}

      {/* Tab 2: Skill Gap Analysis */}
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
    </div>
  );
};
