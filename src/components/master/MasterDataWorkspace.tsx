import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { RampProfile, Style } from '../../types';
import { IECadStoreState } from '../../types/ieCad';
import {
  ieCadRepository,
  consumePendingIEMasterSubTab,
  setPendingIEStyleId
} from '../../services/ieCadRepository';
import { IEMasterDataView, MasterDataSubTab } from '../ie-cad/IEMasterDataView';
import {
  BookOpen,
  Users,
  Shirt,
  Tag,
  Cpu,
  Calendar,
  Plus,
  Sliders,
  TrendingUp,
  Trash2,
  Pencil,
  Info,
  X,
  Factory,
  Upload,
  Image as ImageIcon,
  Search,
  Scissors,
  Loader2
} from 'lucide-react';
import { WorkingCalendarEngine } from './WorkingCalendarEngine';
import { FactoryFacilitiesWorkspace } from '../factory/FactoryFacilitiesWorkspace';

type MasterTab =
  | 'calendar'
  | 'factory'
  | 'offsets'
  | 'ramps'
  | 'buyers'
  | 'styles'
  | 'categories'
  | 'machines'
  | 'ie_cad';

interface MasterDataWorkspaceProps {
  initialTab?: MasterTab;
}

export const MasterDataWorkspace: React.FC<MasterDataWorkspaceProps> = ({ initialTab = 'calendar' }) => {
  const {
    factories,
    buyers,
    styles,
    categories,
    machines,
    processOffsets,
    prtEmbMode,
    rampProfiles,
    accessRole,
    setActiveTab: setAppModuleTab,
    addBuyer,
    addStyle,
    updateStyle,
    updateProcessOffset,
    setPrtEmbMode,
    addRampProfile,
    updateRampProfile,
    deleteRampProfile
  } = useApp();
  const { profile, firebaseUser, activeCategory } = useAuth();
  const actorName =
    profile?.displayName || firebaseUser?.displayName || activeCategory || 'IE Engineer';

  const isAdmin = accessRole === 'Admin';
  const [activeTab, setActiveTab] = useState<MasterTab>(() => {
    if (initialTab !== 'calendar') return initialTab;
    try {
      const saved = localStorage.getItem('turag_v4_master_active_tab') as MasterTab | null;
      const valid: MasterTab[] = [
        'calendar',
        'factory',
        'buyers',
        'styles',
        'ramps',
        'offsets',
        'machines',
        'ie_cad'
      ];
      if (saved && valid.includes(saved)) return saved;
    } catch {
      // ignore
    }
    return initialTab;
  });

  useEffect(() => {
    try {
      localStorage.setItem('turag_v4_master_active_tab', activeTab);
    } catch {
      // ignore
    }
  }, [activeTab]);

  // Transferred IE & CAD Master Data store & sub-tab state
  const [ieCadStore, setIeCadStore] = useState<IECadStoreState | null>(null);
  const [ieCadLoading, setIeCadLoading] = useState<boolean>(false);
  const [ieMasterInitialSubTab, setIeMasterInitialSubTab] =
    useState<MasterDataSubTab>('operations');

  useEffect(() => {
    const pendingSubTab = consumePendingIEMasterSubTab();
    if (pendingSubTab) {
      setIeMasterInitialSubTab(pendingSubTab as MasterDataSubTab);
      setActiveTab('ie_cad');
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'ie_cad' || ieCadStore) return;
    let mounted = true;
    setIeCadLoading(true);
    void ieCadRepository.loadState().then(loaded => {
      if (!mounted) return;
      setIeCadStore(loaded);
      setIeCadLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [activeTab, ieCadStore]);

  const handleUpdateIECadStore = useCallback(
    (updater: (prev: IECadStoreState) => IECadStoreState) => {
      setIeCadStore(prev => {
        if (!prev) return prev;
        const next = updater(prev);
        void ieCadRepository.saveState(next);
        return next;
      });
    },
    []
  );

  const handleResetIECadToSeed = useCallback(async () => {
    const fresh = await ieCadRepository.resetToSeed();
    setIeCadStore(fresh);
  }, []);

  // New Buyer Form
  const [newBuyerName, setNewBuyerName] = useState<string>('');
  const [newBuyerCode, setNewBuyerCode] = useState<string>('');
  const [newBuyerCountry, setNewBuyerCountry] = useState<string>('USA');
  const [newBuyerEmail, setNewBuyerEmail] = useState<string>('');
  const [newBuyerTerms, setNewBuyerTerms] = useState<string>('LC 60 Days');
  const [isAddBuyerOpen, setIsAddBuyerOpen] = useState<boolean>(false);

  // Ramp Profile Add/Edit Modal state
  const [isRampModalOpen, setIsRampModalOpen] = useState<boolean>(false);
  const [editingRampId, setEditingRampId] = useState<string | null>(null);
  const [rampName, setRampName] = useState<string>('');
  const [rampMode, setRampMode] = useState<'pcs' | 'percent'>('pcs');
  const [rampValuesText, setRampValuesText] = useState<string>('500, 800, 1000');
  const [rampDesc, setRampDesc] = useState<string>('');
  const [rampBuyersText, setRampBuyersText] = useState<string>('');
  const [rampError, setRampError] = useState<string>('');
  const [confirmDeleteRampId, setConfirmDeleteRampId] = useState<string | null>(null);

  // Unified Style Library list search, image preview & Add/Edit Modal state (Planning + IE & CAD fields)
  const [styleSearch, setStyleSearch] = useState<string>('');
  const [previewStyleImage, setPreviewStyleImage] = useState<{ code: string; url: string } | null>(null);
  const [isStyleModalOpen, setIsStyleModalOpen] = useState<boolean>(false);
  const [editingStyleId, setEditingStyleId] = useState<string | null>(null);
  const [styleForm, setStyleForm] = useState<{
    code: string;
    buyer: string;
    category: string;
    description: string;
    smv: number;
    standardManpower: number;
    targetEfficiency: number;
    color: string;
    unit: string;
    chassisId: string;
    layoutBy: string;
    size: string;
    estimatedQty: number;
    costingBasis: string;
    imageDataUrl?: string;
  }>({
    code: '',
    buyer: '',
    category: '',
    description: '',
    smv: 6.0,
    standardManpower: 26,
    targetEfficiency: 100,
    color: '',
    unit: 'ATPML',
    chassisId: 'chassis-b1',
    layoutBy: '',
    size: 'M',
    estimatedQty: 10000,
    costingBasis: 'BASED ON SKETCH',
    imageDataUrl: undefined
  });

  const processStyleImageFile = (file: File, onDone: (dataUrl: string) => void) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) return;
      const img = new window.Image();
      img.onload = () => {
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          onDone(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        onDone(canvas.toDataURL(outputType, 0.82));
      };
      img.onerror = () => onDone(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleRowStyleImageUpload = (styleId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processStyleImageFile(file, dataUrl => {
      updateStyle(styleId, { imageDataUrl: dataUrl });
    });
    e.target.value = '';
  };

  const handleModalStyleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processStyleImageFile(file, dataUrl => {
      setStyleForm(f => ({ ...f, imageDataUrl: dataUrl }));
    });
    e.target.value = '';
  };

  const filteredStyles = styles.filter(s => {
    const q = styleSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.code.toLowerCase().includes(q) ||
      (s.buyer || '').toLowerCase().includes(q) ||
      (s.category || '').toLowerCase().includes(q) ||
      (s.description || '').toLowerCase().includes(q) ||
      (s.color || '').toLowerCase().includes(q) ||
      (s.unit || '').toLowerCase().includes(q)
    );
  });

  const openAddStyleModal = () => {
    setEditingStyleId(null);
    setStyleForm({
      code: '',
      buyer: buyers[0]?.name || 'HANES',
      category: categories[0]?.name || 'Basic T-Shirt',
      description: '',
      smv: 6.0,
      standardManpower: 26,
      targetEfficiency: 100,
      color: '',
      unit: 'ATPML',
      chassisId: 'chassis-b1',
      layoutBy: '',
      size: 'M',
      estimatedQty: 10000,
      costingBasis: 'BASED ON SKETCH',
      imageDataUrl: undefined
    });
    setIsStyleModalOpen(true);
  };

  const openEditStyleModal = (st: Style) => {
    setEditingStyleId(st.id);
    setStyleForm({
      code: st.code,
      buyer: st.buyer || '',
      category: st.category || '',
      description: st.description || '',
      smv: st.smv || 0,
      standardManpower: st.standardManpower || 26,
      targetEfficiency: st.targetEfficiency || 100,
      color: st.color || '',
      unit: st.unit || 'ATPML',
      chassisId: st.chassisId || 'chassis-b1',
      layoutBy: st.layoutBy || '',
      size: st.size || '',
      estimatedQty: st.estimatedQty || 10000,
      costingBasis: st.costingBasis || 'BASED ON SKETCH',
      imageDataUrl: st.imageDataUrl
    });
    setIsStyleModalOpen(true);
  };

  const handleSaveStyleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = styleForm.code.trim();
    if (!code) return;

    const payload: Partial<Style> = {
      code,
      buyer: styleForm.buyer.trim() || 'HANES',
      category: styleForm.category.trim() || 'Garment',
      description:
        styleForm.description.trim() ||
        `${styleForm.buyer.trim() || 'Turag'} ${styleForm.category.trim() || 'Style'} (${code})`,
      smv: Math.max(0, Number(styleForm.smv) || 0),
      standardManpower: Math.max(1, Math.round(Number(styleForm.standardManpower) || 26)),
      targetEfficiency: Math.max(1, Math.round(Number(styleForm.targetEfficiency) || 100)),
      color: styleForm.color.trim() || undefined,
      unit: styleForm.unit.trim() || undefined,
      chassisId: styleForm.chassisId.trim() || undefined,
      layoutBy: styleForm.layoutBy.trim() || undefined,
      size: styleForm.size.trim() || undefined,
      estimatedQty: Math.max(1, Number(styleForm.estimatedQty) || 10000),
      costingBasis: styleForm.costingBasis.trim() || undefined,
      imageDataUrl: styleForm.imageDataUrl
    };

    if (editingStyleId) {
      updateStyle(editingStyleId, payload);
    } else {
      addStyle({
        code: payload.code!,
        buyer: payload.buyer!,
        category: payload.category!,
        description: payload.description!,
        smv: payload.smv!,
        standardManpower: payload.standardManpower!,
        targetEfficiency: payload.targetEfficiency!,
        machineBreakdown: { lockstitch: 0, overlock: 0, flatlock: 0, barTack: 0, special: 0 },
        learningCurve: 'Standard 500 (Default)',
        color: payload.color,
        unit: payload.unit,
        chassisId: payload.chassisId,
        layoutBy: payload.layoutBy,
        size: payload.size,
        estimatedQty: payload.estimatedQty,
        costingBasis: payload.costingBasis,
        imageDataUrl: payload.imageDataUrl
      });
    }
    setIsStyleModalOpen(false);
  };

  const handleAddBuyerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (newBuyerName && newBuyerCode) {
      addBuyer({
        name: newBuyerName,
        code: newBuyerCode,
        country: newBuyerCountry,
        contactEmail: newBuyerEmail || `${newBuyerCode.toLowerCase()}@buyer.com`,
        paymentTerms: newBuyerTerms
      });
      setNewBuyerName('');
      setNewBuyerCode('');
      setNewBuyerEmail('');
      setIsAddBuyerOpen(false);
    }
  };

  const openAddRampModal = () => {
    setEditingRampId(null);
    setRampName('');
    setRampMode('pcs');
    setRampValuesText('500, 800, 1000');
    setRampDesc('');
    setRampBuyersText('');
    setRampError('');
    setIsRampModalOpen(true);
  };

  const openEditRampModal = (rp: RampProfile) => {
    setEditingRampId(rp.id);
    setRampName(rp.name);
    setRampMode(rp.mode);
    setRampValuesText(rp.values.join(', '));
    setRampDesc(rp.description || '');
    setRampBuyersText((rp.defaultForBuyers || []).join(', '));
    setRampError('');
    setIsRampModalOpen(true);
  };

  const handleSaveRampSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const trimmedName = rampName.trim();
    if (!trimmedName) {
      setRampError('Profile name is required.');
      return;
    }
    const parsedVals = rampValuesText
      .split(',')
      .map(s => Number(s.trim()))
      .filter(n => !isNaN(n) && n > 0);
    if (parsedVals.length === 0) {
      setRampError('Enter at least one positive number (e.g. 500, 800, 1000).');
      return;
    }
    if (rampMode === 'percent' && parsedVals.some(v => v > 150)) {
      setRampError('Percentage ramp values must be between 1 and 150.');
      return;
    }
    const buyerList = rampBuyersText
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const payload: Omit<RampProfile, 'id'> = {
      name: trimmedName,
      mode: rampMode,
      values: parsedVals,
      description: rampDesc.trim() || undefined,
      defaultForBuyers: buyerList.length > 0 ? buyerList : undefined
    };

    if (editingRampId) {
      updateRampProfile(editingRampId, payload);
    } else {
      addRampProfile(payload);
    }
    setIsRampModalOpen(false);
  };

  return (
    <div className="w-full flex flex-col gap-4 p-4 bg-[var(--color-bg)] text-[var(--color-text)] min-h-[calc(100vh-96px)]">
      {/* Header */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-text)] flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-amber-500" />
            <span>Master Data Repository, FRP Offsets &amp; Working Calendar</span>
          </h2>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1 bg-[var(--color-surface-2)] border border-[var(--color-border)] p-1 rounded-lg text-xs font-semibold">
          <button
            onClick={() => setActiveTab('calendar')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'calendar'
                ? 'bg-[var(--color-surface)] text-amber-500 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Working Calendar</span>
          </button>

          <button
            onClick={() => setActiveTab('factory')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'factory'
                ? 'bg-[var(--color-surface)] text-cyan-500 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <Factory className="w-3.5 h-3.5" />
            <span>Factory &amp; Facilities ({factories.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('offsets')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'offsets'
                ? 'bg-[var(--color-surface)] text-sky-500 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Process Offsets (FRP)</span>
          </button>

          <button
            onClick={() => setActiveTab('ramps')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'ramps'
                ? 'bg-[var(--color-surface)] text-emerald-500 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Ramp Profiles ({rampProfiles.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('buyers')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'buyers'
                ? 'bg-[var(--color-surface)] text-blue-500 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Buyers ({buyers.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('styles')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'styles'
                ? 'bg-[var(--color-surface)] text-indigo-500 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <Shirt className="w-3.5 h-3.5" />
            <span>Styles ({styles.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('categories')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'categories'
                ? 'bg-[var(--color-surface)] text-emerald-500 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Categories ({categories.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('machines')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'machines'
                ? 'bg-[var(--color-surface)] text-rose-500 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Machines ({machines.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('ie_cad')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'ie_cad'
                ? 'bg-[var(--color-surface)] text-violet-600 dark:text-violet-400 shadow-xs border border-[var(--color-border)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>IE &amp; CAD Master Data</span>
          </button>
        </div>
      </div>

      {/* Tab 1: Factory Working Calendar */}
      {activeTab === 'calendar' && <WorkingCalendarEngine />}

      {/* Tab: Factory & Facilities */}
      {activeTab === 'factory' && <FactoryFacilitiesWorkspace embedded />}

      {/* Tab 2: Process Offsets (FRP Engine Settings) */}
      {activeTab === 'offsets' && (
        <div className="space-y-4">
          {/* Prt+Emb Mode Card */}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-500" />
                <h3 className="text-sm font-bold text-[var(--color-text)]">
                  Print + Embroidery (Prt+Emb) Scheduling Mode
                </h3>
              </div>
              <p className="text-xs text-[var(--color-text-muted)]">
                Choose whether combined <strong className="text-[var(--color-text)]">Prt+Emb</strong> orders run Printing and Embroidery in parallel at <code className="font-mono text-sky-500">S − 2</code> (default Turag FRP) or sequentially (<code className="font-mono">Fabric S − 5, Cutting S − 4, Printing S − 3, Embroidery S − 2</code>). Changes immediately regenerate all FRP timelines.
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-1">
              <button
                type="button"
                disabled={!isAdmin}
                onClick={() => setPrtEmbMode('parallel')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                  prtEmbMode === 'parallel'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                Parallel (Default · Both S − 2)
              </button>
              <button
                type="button"
                disabled={!isAdmin}
                onClick={() => setPrtEmbMode('sequential')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                  prtEmbMode === 'sequential'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                Sequential (Fab S−5 · Cut S−4 · Prt S−3 · Emb S−2)
              </button>
            </div>
          </div>

          {/* Editable Offsets Table */}
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text)]">
                  FRP Process Offsets Relative to Sewing Start (S) — Working Days Only
                </h3>
                <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                  Formula: <span className="font-mono">Qty[process][D] = Qty[sewing][shiftWorkingDays(D, -offset)]</span>. Negative = before sewing; Positive = after sewing.
                </p>
              </div>
              {!isAdmin && (
                <span className="text-[11px] px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 font-semibold">
                  View Only ({accessRole})
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] font-bold border-b border-[var(--color-border)]">
                    <th className="p-3">Process</th>
                    <th className="p-3">Code</th>
                    <th className="p-3">Applicable Routes</th>
                    <th className="p-3 text-center">Parallel Offset (Working Days)</th>
                    <th className="p-3 text-center">Sequential Prt+Emb Offset</th>
                    <th className="p-3">Active Formula</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {processOffsets.map(po => {
                    const isAnchor = po.process === 'SEW';
                    const activeOffset =
                      prtEmbMode === 'sequential' && po.sequentialOffsetWorkingDays !== undefined
                        ? po.sequentialOffsetWorkingDays
                        : po.offsetWorkingDays;
                    const fmtOffset = (n: number) => (n === 0 ? 'S (Anchor)' : n > 0 ? `S + ${n}` : `S − ${Math.abs(n)}`);

                    return (
                      <tr key={po.id} className="hover:bg-[var(--color-surface-2)]/50">
                        <td className="p-3 font-bold">
                          <span className={isAnchor ? 'text-rose-500' : po.process.includes('SOLID') ? 'text-sky-500' : 'text-[var(--color-text)]'}>
                            {po.label}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-[11px] text-[var(--color-text-muted)]">{po.process}</td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            {po.routes.map(r => (
                              <span
                                key={r}
                                className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                  r === 'Solid'
                                    ? 'bg-sky-500/10 text-sky-600 dark:text-sky-300 border-sky-500/30'
                                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          <input
                            type="number"
                            min={-15}
                            max={10}
                            disabled={isAnchor || !isAdmin}
                            value={po.offsetWorkingDays}
                            onChange={e =>
                              updateProcessOffset(po.id, { offsetWorkingDays: Number(e.target.value) || 0 })
                            }
                            className="w-20 text-center px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-bold text-[var(--color-text)] disabled:opacity-50"
                          />
                        </td>
                        <td className="p-3 text-center">
                          {po.sequentialOffsetWorkingDays !== undefined ? (
                            <input
                              type="number"
                              min={-15}
                              max={10}
                              disabled={isAnchor || !isAdmin}
                              value={po.sequentialOffsetWorkingDays}
                              onChange={e =>
                                updateProcessOffset(po.id, {
                                  sequentialOffsetWorkingDays: Number(e.target.value) || 0
                                })
                              }
                              className="w-20 text-center px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-bold text-[var(--color-text)] disabled:opacity-50"
                            />
                          ) : (
                            <span className="text-[var(--color-text-muted)] text-[11px]">Same</span>
                          )}
                        </td>
                        <td className="p-3 font-mono font-bold text-sky-600 dark:text-sky-400">
                          {fmtOffset(activeOffset)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Ramp-Up Learning Curve Profiles */}
      {activeTab === 'ramps' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
              <Info className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                All working days use 100% of the planned Day Target directly from Day 1 (no First Day Qty ramp-up reduction), unless manually overridden per cell.
              </span>
            </div>
            {isAdmin && (
              <button
                onClick={openAddRampModal}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Ramp Profile</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {rampProfiles.map(rp => (
              <div
                key={rp.id}
                className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 shadow-2xs flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-sm text-[var(--color-text)]">{rp.name}</h4>
                      {rp.description && (
                        <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">{rp.description}</p>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border shrink-0 ${
                        rp.mode === 'pcs'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-sky-500/10 text-sky-600 dark:text-sky-300 border-sky-500/30'
                      }`}
                    >
                      {rp.mode === 'pcs' ? 'Fixed Pcs' : '% of Target'}
                    </span>
                  </div>

                  {/* Step pills */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {rp.values.map((val, i) => (
                      <div
                        key={i}
                        className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[11px] font-mono"
                      >
                        <span className="text-[var(--color-text-muted)] mr-1">D{i + 1}:</span>
                        <strong className="text-[var(--color-text)]">
                          {rp.mode === 'percent' ? `${val}%` : `${val.toLocaleString()} pcs`}
                        </strong>
                      </div>
                    ))}
                    <div className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-mono text-emerald-600 dark:text-emerald-300 font-semibold">
                      D{rp.values.length + 1}+: Target
                    </div>
                  </div>

                  {rp.defaultForBuyers && rp.defaultForBuyers.length > 0 && (
                    <div className="text-[11px] text-[var(--color-text-muted)] pt-1">
                      Default buyers: <strong className="text-[var(--color-text)]">{rp.defaultForBuyers.join(', ')}</strong>
                    </div>
                  )}
                </div>

                {isAdmin && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--color-border)]">
                    <button
                      type="button"
                      onClick={() => openEditRampModal(rp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[11px] font-semibold cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>

                    {rp.id !== 'ramp-standard-500' && (
                      confirmDeleteRampId === rp.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              deleteRampProfile(rp.id);
                              setConfirmDeleteRampId(null);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRampId(null)}
                            className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRampId(rp.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/30 text-[11px] font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Buyers Master */}
      {activeTab === 'buyers' && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                onClick={() => setIsAddBuyerOpen(true)}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Buyer</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {buyers.map(b => (
              <div key={b.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 shadow-2xs space-y-2">
                <div className="flex items-center justify-between font-bold text-sm text-[var(--color-text)]">
                  <span>{b.name}</span>
                  <span className="font-mono text-xs bg-blue-500/15 text-blue-600 dark:text-sky-300 border border-blue-500/30 px-2 py-0.5 rounded">{b.code}</span>
                </div>
                <div className="text-xs text-[var(--color-text-muted)]">
                  Country: <strong className="text-[var(--color-text)]">{b.country}</strong>
                </div>
                <div className="text-xs text-[var(--color-text-muted)]">
                  Email: {b.contactEmail} · Payment: {b.paymentTerms}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 5: Unified Styles Library (Planning + IE & CAD Operation Bulletin) — List Format */}
      {activeTab === 'styles' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={styleSearch}
                  onChange={e => setStyleSearch(e.target.value)}
                  placeholder="Search style no, buyer, category, color..."
                  className="pl-8 pr-3 py-1.5 w-64 sm:w-72 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="text-xs text-[var(--color-text-muted)]">
                Showing <strong className="font-mono text-[var(--color-text)]">{filteredStyles.length}</strong> of{' '}
                <strong className="font-mono text-[var(--color-text)]">{styles.length}</strong> styles · Connected with{' '}
                <strong>Planning</strong> &amp; <strong>IE &amp; CAD</strong>
              </div>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={openAddStyleModal}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Style</span>
              </button>
            )}
          </div>

          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[11px] font-semibold text-[var(--color-text-muted)]">
                    <th className="py-2.5 px-3 w-28">Picture</th>
                    <th className="py-2.5 px-3">Style No</th>
                    <th className="py-2.5 px-3">Buyer / Category</th>
                    <th className="py-2.5 px-3 text-right">SMV</th>
                    <th className="py-2.5 px-3 text-right">Std. MP</th>
                    <th className="py-2.5 px-3 text-right">Eff %</th>
                    <th className="py-2.5 px-3">Unit · Chassis</th>
                    <th className="py-2.5 px-3">Size · Colour</th>
                    <th className="py-2.5 px-3 text-right">Est. Qty</th>
                    <th className="py-2.5 px-3">Costing / FOB</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {filteredStyles.map(s => (
                    <tr
                      key={s.id}
                      className="hover:bg-[var(--color-surface-2)]/60 transition-colors align-middle"
                    >
                      {/* Style Picture Thumbnail + Quick Upload */}
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          {s.imageDataUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewStyleImage({ code: s.code, url: s.imageDataUrl! })}
                              title="Click to enlarge style picture"
                              className="w-11 h-11 rounded-md border border-[var(--color-border)] bg-white overflow-hidden shrink-0 cursor-pointer hover:ring-2 hover:ring-indigo-500 transition-all"
                            >
                              <img
                                src={s.imageDataUrl}
                                alt={s.code}
                                className="w-full h-full object-contain"
                              />
                            </button>
                          ) : (
                            <div className="w-11 h-11 rounded-md border border-dashed border-[var(--color-border)] bg-[var(--color-surface-2)] flex items-center justify-center text-[var(--color-text-muted)] shrink-0">
                              <ImageIcon className="w-4 h-4 opacity-60" />
                            </div>
                          )}

                          <label
                            title={s.imageDataUrl ? 'Change style picture' : 'Upload style picture'}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[11px] font-medium text-[var(--color-text)] cursor-pointer whitespace-nowrap"
                          >
                            <Upload className="w-3 h-3" />
                            <span>{s.imageDataUrl ? 'Change' : 'Upload'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={e => handleRowStyleImageUpload(s.id, e)}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </td>

                      {/* Style Code & Source */}
                      <td className="py-2 px-3">
                        <div className="font-mono font-bold text-sky-600 dark:text-sky-400 text-xs">
                          {s.code}
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)] mt-0.5 space-x-1.5">
                          {s.route && <span>{s.route}</span>}
                          {s.syncedFromOrder && (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              · Order{s.sourcePo ? ` (${s.sourcePo})` : ''}
                            </span>
                          )}
                          {s.syncedFromIE && (
                            <span className="text-indigo-600 dark:text-indigo-400">
                              · IE &amp; CAD{s.bulletinStatus ? ` (${s.bulletinStatus})` : ''}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Buyer, Category & Description */}
                      <td className="py-2 px-3 max-w-[260px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-[var(--color-text)]">{s.buyer || '—'}</span>
                          <span className="text-[var(--color-text-muted)]">·</span>
                          <span className="text-[var(--color-text)]">{s.category}</span>
                        </div>
                        {s.description && (
                          <div
                            className="text-[11px] text-[var(--color-text-muted)] truncate mt-0.5"
                            title={s.description}
                          >
                            {s.description}
                          </div>
                        )}
                      </td>

                      {/* SMV */}
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--color-text)] whitespace-nowrap">
                        {s.smv} min
                      </td>

                      {/* Standard Manpower */}
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--color-text)] whitespace-nowrap">
                        {s.standardManpower} Op
                      </td>

                      {/* Target Efficiency */}
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {s.targetEfficiency}%
                      </td>

                      {/* Unit & Chassis */}
                      <td className="py-2 px-3 text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                        <div className="text-[var(--color-text)] font-medium">{s.unit || '—'}</div>
                        {(s.chassisId || s.layoutBy) && (
                          <div className="text-[10px]">
                            {[s.chassisId, s.layoutBy].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>

                      {/* Size & Body Colour */}
                      <td className="py-2 px-3 text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                        <div className="text-[var(--color-text)]">{s.size || '—'}</div>
                        <div className="text-[10px]">{s.color || '—'}</div>
                      </td>

                      {/* Estimated Qty */}
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--color-text)] whitespace-nowrap">
                        {s.estimatedQty !== undefined ? s.estimatedQty.toLocaleString() : '—'}
                      </td>

                      {/* Costing Basis / FOB / CM */}
                      <td className="py-2 px-3 text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                        <div>{s.costingBasis || '—'}</div>
                        {(s.fob !== undefined || s.cmPerPc !== undefined) && (
                          <div className="font-mono text-[10px] space-x-2">
                            {s.fob !== undefined && <span>FOB ${s.fob.toFixed(2)}</span>}
                            {s.cmPerPc !== undefined && (
                              <span className="text-emerald-600 dark:text-emerald-400">CM ৳{s.cmPerPc}</span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Row Actions */}
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {s.imageDataUrl && (
                            <button
                              type="button"
                              onClick={() => updateStyle(s.id, { imageDataUrl: undefined })}
                              title="Remove style picture"
                              className="p-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-rose-500/15 hover:text-rose-500 hover:border-rose-500/40 text-[var(--color-text-muted)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openEditStyleModal(s)}
                              title="Edit style fields"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[11px] font-semibold text-[var(--color-text)] cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredStyles.length === 0 && (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-xs text-[var(--color-text-muted)]">
                        No matching styles found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 6: Categories Master */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {categories.map(cat => (
            <div key={cat.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 shadow-2xs space-y-1">
              <div className="font-bold text-sm text-[var(--color-text)]">{cat.name}</div>
              <div className="text-xs text-[var(--color-text-muted)]">
                Code: <strong className="font-mono text-[var(--color-text)]">{cat.code}</strong> · Default SMV: <strong className="font-mono text-[var(--color-text)]">{cat.defaultSmv} Min</strong>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 7: Machine Inventory */}
      {activeTab === 'machines' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {machines.map(m => (
            <div key={m.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs font-mono text-sky-600 dark:text-sky-400">{m.code}</span>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-[var(--color-surface-2)] border border-[var(--color-border)]">{m.type}</span>
              </div>
              <div className="text-xs font-semibold text-[var(--color-text)]">{m.brand}</div>
              <div className="text-[11px] text-[var(--color-text-muted)] flex justify-between">
                <span>Line: {m.assignedLine}</span>
                <span className="text-emerald-500 font-bold">{m.status}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 8: Transferred IE & CAD Master Data Libraries */}
      {activeTab === 'ie_cad' && (
        <div className="space-y-3">
          <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--color-text)] flex items-center gap-2">
                <Scissors className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>IE &amp; CAD Master Data Libraries</span>
              </h3>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                Consolidated IE &amp; CAD libraries: Styles, Operations (GSD), Machines &amp; Thread Rates, Machine Aliases, Settings &amp; Excel Import.
              </p>
            </div>
          </div>

          {ieCadLoading || !ieCadStore ? (
            <div className="p-10 flex items-center justify-center gap-2 text-xs text-[var(--color-text-muted)] bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading IE &amp; CAD Master Data libraries...</span>
            </div>
          ) : (
            <IEMasterDataView
              state={ieCadStore}
              actorName={actorName}
              initialSubTab={ieMasterInitialSubTab}
              onUpdateState={handleUpdateIECadStore}
              onResetToSeed={handleResetIECadToSeed}
              onOpenStyleWorkspace={styleId => {
                setPendingIEStyleId(styleId);
                setAppModuleTab('ie_cad');
              }}
            />
          )}
        </div>
      )}

      {/* Add Buyer Modal */}
      {isAddBuyerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 w-full max-w-md shadow-2xl text-[var(--color-text)]">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">Add Buyer Master</h3>
              <button onClick={() => setIsAddBuyerOpen(false)} className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddBuyerSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Buyer Name</label>
                <input
                  type="text"
                  required
                  value={newBuyerName}
                  onChange={e => setNewBuyerName(e.target.value)}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Buyer Code</label>
                <input
                  type="text"
                  required
                  value={newBuyerCode}
                  onChange={e => setNewBuyerCode(e.target.value)}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Country</label>
                <input
                  type="text"
                  value={newBuyerCountry}
                  onChange={e => setNewBuyerCountry(e.target.value)}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Terms</label>
                <input
                  type="text"
                  value={newBuyerTerms}
                  onChange={e => setNewBuyerTerms(e.target.value)}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setIsAddBuyerOpen(false)} className="px-3 py-1.5 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 bg-blue-600 text-white font-bold rounded-lg cursor-pointer">
                  Save Buyer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Ramp Profile Modal */}
      {isRampModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 w-full max-w-md shadow-2xl text-[var(--color-text)]">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">
                {editingRampId ? 'Edit Ramp-Up Profile' : 'Add Ramp-Up Profile'}
              </h3>
              <button onClick={() => setIsRampModalOpen(false)} className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveRampSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Profile Name</label>
                <input
                  type="text"
                  required
                  value={rampName}
                  onChange={e => setRampName(e.target.value)}
                  placeholder="e.g. Standard 500, Fleece Complex"
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Ramp Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRampMode('pcs')}
                    className={`py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      rampMode === 'pcs'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-[var(--color-surface-2)] border-[var(--color-border)] text-[var(--color-text-muted)]'
                    }`}
                  >
                    Fixed Pieces (pcs)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRampMode('percent')}
                    className={`py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      rampMode === 'percent'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-[var(--color-surface-2)] border-[var(--color-border)] text-[var(--color-text-muted)]'
                    }`}
                  >
                    % of Day Target
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">
                  Day 1, Day 2, Day 3… Values (comma-separated)
                </label>
                <input
                  type="text"
                  required
                  value={rampValuesText}
                  onChange={e => setRampValuesText(e.target.value)}
                  placeholder={rampMode === 'pcs' ? '500, 800, 1000' : '50, 80, 100'}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono text-[var(--color-text)]"
                />
                <span className="text-[10px] text-[var(--color-text-muted)]">
                  Subsequent days automatically run at 100% Day Target (capped at Day Target).
                </span>
              </div>

              <div>
                <label className="block font-semibold mb-1">Description (optional)</label>
                <input
                  type="text"
                  value={rampDesc}
                  onChange={e => setRampDesc(e.target.value)}
                  placeholder="Short note on when planners should use this profile"
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Default Buyers (comma-separated, optional)</label>
                <input
                  type="text"
                  value={rampBuyersText}
                  onChange={e => setRampBuyersText(e.target.value)}
                  placeholder="e.g. TARGET, Tchibo"
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>

              {rampError && (
                <div className="p-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-500 text-[11px] font-semibold">
                  {rampError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRampModalOpen(false)}
                  className="px-3 py-1.5 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg cursor-pointer"
                >
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Unified Style Library Modal */}
      {isStyleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 w-full max-w-2xl shadow-2xl text-[var(--color-text)] max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">
                {editingStyleId ? 'Edit Style Library Entry' : 'Add Style to Unified Style Library'}
              </h3>
              <button onClick={() => setIsStyleModalOpen(false)} className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStyleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Style No / Code</label>
                  <input
                    type="text"
                    required
                    value={styleForm.code}
                    onChange={e => setStyleForm(f => ({ ...f, code: e.target.value }))}
                    className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-bold text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Buyer</label>
                  <input
                    type="text"
                    required
                    value={styleForm.buyer}
                    onChange={e => setStyleForm(f => ({ ...f, buyer: e.target.value }))}
                    className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Product Type / Category</label>
                  <input
                    type="text"
                    required
                    value={styleForm.category}
                    onChange={e => setStyleForm(f => ({ ...f, category: e.target.value }))}
                    className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Description</label>
                <input
                  type="text"
                  value={styleForm.description}
                  onChange={e => setStyleForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="Garment specification summary"
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">SMV (Min)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={styleForm.smv}
                    onChange={e => setStyleForm(f => ({ ...f, smv: Number(e.target.value) || 0 }))}
                    className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono text-right text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Std. Manpower</label>
                  <input
                    type="number"
                    min="1"
                    value={styleForm.standardManpower}
                    onChange={e => setStyleForm(f => ({ ...f, standardManpower: Number(e.target.value) || 26 }))}
                    className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono text-right text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Target Eff %</label>
                  <input
                    type="number"
                    min="1"
                    max="150"
                    value={styleForm.targetEfficiency}
                    onChange={e => setStyleForm(f => ({ ...f, targetEfficiency: Number(e.target.value) || 100 }))}
                    className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono text-right text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Body Colour</label>
                  <input
                    type="text"
                    value={styleForm.color}
                    onChange={e => setStyleForm(f => ({ ...f, color: e.target.value }))}
                    className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--color-border)]">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-text-muted)] mb-2">
                  IE &amp; CAD Operation Bulletin Fields
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Unit</label>
                    <input
                      type="text"
                      value={styleForm.unit}
                      onChange={e => setStyleForm(f => ({ ...f, unit: e.target.value }))}
                      placeholder="ATPML / AFWL / ASKML"
                      className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Chassis</label>
                    <input
                      type="text"
                      value={styleForm.chassisId}
                      onChange={e => setStyleForm(f => ({ ...f, chassisId: e.target.value }))}
                      placeholder="chassis-b1"
                      className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Layout By</label>
                    <input
                      type="text"
                      value={styleForm.layoutBy}
                      onChange={e => setStyleForm(f => ({ ...f, layoutBy: e.target.value }))}
                      placeholder="IE Engineer name"
                      className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Size</label>
                    <input
                      type="text"
                      value={styleForm.size}
                      onChange={e => setStyleForm(f => ({ ...f, size: e.target.value }))}
                      placeholder="M / L / XL"
                      className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Estimated Qty</label>
                    <input
                      type="number"
                      min="1"
                      value={styleForm.estimatedQty}
                      onChange={e => setStyleForm(f => ({ ...f, estimatedQty: Number(e.target.value) || 10000 }))}
                      className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono text-right text-[var(--color-text)]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Costing Basis</label>
                    <input
                      type="text"
                      value={styleForm.costingBasis}
                      onChange={e => setStyleForm(f => ({ ...f, costingBasis: e.target.value }))}
                      placeholder="BASED ON SKETCH"
                      className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                    />
                  </div>
                </div>
              </div>

              {/* Style Picture / Garment Sketch Upload */}
              <div className="pt-2 border-t border-[var(--color-border)]">
                <label className="block font-semibold mb-2">Style Picture / Garment Sketch</label>
                <div className="flex flex-wrap items-center gap-4">
                  {styleForm.imageDataUrl ? (
                    <img
                      src={styleForm.imageDataUrl}
                      alt={styleForm.code || 'Style preview'}
                      className="w-20 h-20 rounded-lg border border-[var(--color-border)] object-contain bg-white shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-surface-2)] flex flex-col items-center justify-center text-[var(--color-text-muted)] shrink-0">
                      <ImageIcon className="w-5 h-5 opacity-60" />
                      <span className="text-[10px] mt-1">No picture</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{styleForm.imageDataUrl ? 'Change Picture' : 'Upload Picture'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleModalStyleImageUpload}
                        className="hidden"
                      />
                    </label>
                    {styleForm.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() => setStyleForm(f => ({ ...f, imageDataUrl: undefined }))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-rose-500/15 hover:text-rose-500 font-medium cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsStyleModalOpen(false)}
                  className="px-3 py-1.5 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg cursor-pointer"
                >
                  Save Style
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Style Picture Enlarged Preview Modal */}
      {previewStyleImage && (
        <div
          onClick={() => setPreviewStyleImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 max-w-lg w-full shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold font-mono text-[var(--color-text)]">
                Style Picture — {previewStyleImage.code}
              </div>
              <button
                type="button"
                onClick={() => setPreviewStyleImage(null)}
                className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-white rounded-lg border border-[var(--color-border)] p-3 flex items-center justify-center">
              <img
                src={previewStyleImage.url}
                alt={previewStyleImage.code}
                className="max-h-[65vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
