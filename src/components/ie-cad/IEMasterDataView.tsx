import React, { useMemo, useState } from 'react';
import {
  IECadStoreState,
  IEChassis,
  IEMachine,
  IEMachineAlias,
  IEOperation,
  IESettings
} from '../../types/ieCad';
import {
  parseIECadWorkbook,
  ParsedWorkbookPreview
} from '../../utils/ieCadExcel';
import {
  Plus,
  Search,
  AlertTriangle,
  Upload,
  CheckCircle2,
  RotateCcw,
  Trash2,
  Edit3,
  Check
} from 'lucide-react';

export type MasterDataSubTab =
  | 'operations'
  | 'machines'
  | 'aliases'
  | 'settings'
  | 'excel_import';

interface IEMasterDataViewProps {
  state: IECadStoreState;
  actorName: string;
  initialSubTab?: MasterDataSubTab;
  onUpdateState: (updater: (prev: IECadStoreState) => IECadStoreState) => void;
  onResetToSeed: () => Promise<void>;
  onOpenStyleWorkspace?: (styleId: string) => void;
}

const makeStamp = (actor: string) => {
  const now = new Date().toISOString();
  return { createdBy: actor, updatedBy: actor, createdAt: now, updatedAt: now };
};

export const IEMasterDataView: React.FC<IEMasterDataViewProps> = ({
  state,
  actorName,
  initialSubTab = 'operations',
  onUpdateState,
  onResetToSeed
}) => {
  const [subTab, setSubTab] = useState<MasterDataSubTab>(initialSubTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  // Operation add/edit form state
  const [editingOpId, setEditingOpId] = useState<string | null>(null);
  const [opForm, setOpForm] = useState<Partial<IEOperation>>({
    title: '',
    customId: '',
    smv: 0.5,
    totalTmu: 833,
    machineName: 'SNLS',
    stitchType: '301',
    rpm: 4000,
    trimmingDevice: 'AUTO'
  });

  // Machine add/edit form state
  const [editingMcId, setEditingMcId] = useState<string | null>(null);
  const [mcError, setMcError] = useState<string | null>(null);
  const [mcForm, setMcForm] = useState<Partial<IEMachine>>({
    code: '',
    description: '',
    rpm: 4000,
    ppPerCm: 0,
    nyPerCm: 0,
    isManual: false,
    stitchType: ''
  });

  // Alias add form state
  const [aliasOpCode, setAliasOpCode] = useState('');
  const [aliasThreadCode, setAliasThreadCode] = useState('');
  const [aliasNote, setAliasNote] = useState('');

  // Excel import preview state
  const [importPreview, setImportPreview] = useState<ParsedWorkbookPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [confirmSeedReset, setConfirmSeedReset] = useState(false);

  // Detect duplicate titles across Operations Master
  const duplicateTitleSet = useMemo(() => {
    const counts = new Map<string, number>();
    state.operations.forEach(o => {
      const k = o.title.trim().toUpperCase();
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    return new Set(
      Array.from(counts.entries())
        .filter(([, c]) => c > 1)
        .map(([k]) => k)
    );
  }, [state.operations]);

  // Detect unmapped machine codes across Operation Master + Bulletins
  const unmappedMachineCodes = useMemo(() => {
    const machineCodes = new Set(
      state.machines.filter(m => m.active !== false).map(m => m.code.trim().toUpperCase())
    );
    const aliasCodes = new Set(
      state.machineAliases.map(a => a.operationMachineCode.trim().toUpperCase())
    );
    const missing = new Set<string>();
    state.operations.forEach(o => {
      const mc = o.machineName.trim().toUpperCase();
      if (mc && !machineCodes.has(mc) && !aliasCodes.has(mc)) missing.add(mc);
    });
    state.bulletins.forEach(b => {
      b.operations.forEach(r => {
        const mc = r.machineCode.trim().toUpperCase();
        if (mc && !machineCodes.has(mc) && !aliasCodes.has(mc)) missing.add(mc);
      });
    });
    return Array.from(missing).sort();
  }, [state.machines, state.machineAliases, state.operations, state.bulletins]);

  const filteredOperations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.operations.filter(o => {
      if (!showInactive && o.active === false) return false;
      if (!q) return true;
      return (
        o.title.toLowerCase().includes(q) ||
        o.customId.toLowerCase().includes(q) ||
        o.machineName.toLowerCase().includes(q) ||
        o.stitchType.toLowerCase().includes(q)
      );
    });
  }, [state.operations, searchQuery, showInactive]);

  const filteredMachines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.machines.filter(m => {
      if (!showInactive && m.active === false) return false;
      if (!q) return true;
      return (
        m.code.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.stitchType.toLowerCase().includes(q)
      );
    });
  }, [state.machines, searchQuery, showInactive]);


  // --- Handlers: Operations ---
  const handleSaveOperation = (e: React.FormEvent) => {
    e.preventDefault();
    const title = (opForm.title || '').trim();
    const customId = (opForm.customId || '').trim() || `OP-${Date.now().toString().slice(-4)}`;
    if (!title) return;

    const smv = Math.max(0, Number(opForm.smv) || 0);
    const totalTmu = Number(opForm.totalTmu) || Math.round(smv * 1666.67);
    const machineName = (opForm.machineName || 'SNLS').trim().toUpperCase();

    onUpdateState(prev => {
      if (editingOpId) {
        return {
          ...prev,
          operations: prev.operations.map(o =>
            o.id === editingOpId
              ? {
                  ...o,
                  title,
                  customId,
                  smv,
                  totalTmu,
                  machineName,
                  stitchType: opForm.stitchType || '',
                  rpm: Number(opForm.rpm) || 0,
                  trimmingDevice: opForm.trimmingDevice || '',
                  lockedBy: opForm.lockedBy || undefined,
                  videoLink: opForm.videoLink || undefined,
                  costedGsdId: opForm.costedGsdId || undefined,
                  updatedBy: actorName,
                  updatedAt: new Date().toISOString()
                }
              : o
          )
        };
      }
      const created: IEOperation = {
        id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        customId,
        smv,
        totalTmu,
        machineName,
        stitchType: opForm.stitchType || '',
        rpm: Number(opForm.rpm) || 0,
        trimmingDevice: opForm.trimmingDevice || '',
        createdDateSource: new Date().toISOString().slice(0, 10),
        createdBySource: actorName,
        lockedBy: opForm.lockedBy || undefined,
        videoLink: opForm.videoLink || undefined,
        costedGsdId: opForm.costedGsdId || undefined,
        active: true,
        ...makeStamp(actorName)
      };
      return { ...prev, operations: [created, ...prev.operations] };
    });

    setEditingOpId(null);
    setOpForm({
      title: '',
      customId: '',
      smv: 0.5,
      totalTmu: 833,
      machineName: 'SNLS',
      stitchType: '301',
      rpm: 4000,
      trimmingDevice: 'AUTO'
    });
  };

  // --- Handlers: Machines ---
  const handleSaveMachine = (e: React.FormEvent) => {
    e.preventDefault();
    setMcError(null);
    const code = (mcForm.code || '').trim().toUpperCase();
    if (!code) {
      setMcError('Machine code is required.');
      return;
    }

    const dup = state.machines.find(
      m => m.code.trim().toUpperCase() === code && m.id !== editingMcId
    );
    if (dup) {
      setMcError(`Machine code "${code}" already exists. Edit the existing machine instead.`);
      return;
    }

    onUpdateState(prev => {
      if (editingMcId) {
        return {
          ...prev,
          machines: prev.machines.map(m =>
            m.id === editingMcId
              ? {
                  ...m,
                  code,
                  description: (mcForm.description || code).trim(),
                  rpm: Math.max(0, Number(mcForm.rpm) || 0),
                  ppPerCm: Math.max(0, Number(mcForm.ppPerCm) || 0),
                  nyPerCm: Math.max(0, Number(mcForm.nyPerCm) || 0),
                  isManual: Boolean(mcForm.isManual),
                  stitchType: (mcForm.stitchType || '').trim(),
                  updatedBy: actorName,
                  updatedAt: new Date().toISOString()
                }
              : m
          )
        };
      }
      const created: IEMachine = {
        id: `mc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        code,
        description: (mcForm.description || code).trim(),
        rpm: Math.max(0, Number(mcForm.rpm) || 0),
        ppPerCm: Math.max(0, Number(mcForm.ppPerCm) || 0),
        nyPerCm: Math.max(0, Number(mcForm.nyPerCm) || 0),
        isManual: Boolean(mcForm.isManual),
        stitchType: (mcForm.stitchType || '').trim(),
        active: true,
        ...makeStamp(actorName)
      };
      return { ...prev, machines: [...prev.machines, created].sort((a, b) => a.code.localeCompare(b.code)) };
    });

    setEditingMcId(null);
    setMcForm({ code: '', description: '', rpm: 4000, ppPerCm: 0, nyPerCm: 0, isManual: false, stitchType: '' });
  };

  // --- Handlers: Machine Aliases ---
  const handleAddAlias = (e: React.FormEvent) => {
    e.preventDefault();
    const opCode = aliasOpCode.trim().toUpperCase();
    const thCode = aliasThreadCode.trim().toUpperCase();
    if (!opCode || !thCode) return;

    onUpdateState(prev => {
      const existing = prev.machineAliases.find(
        a => a.operationMachineCode.trim().toUpperCase() === opCode
      );
      if (existing) {
        return {
          ...prev,
          machineAliases: prev.machineAliases.map(a =>
            a.id === existing.id
              ? { ...a, threadMachineCode: thCode, note: aliasNote.trim() || a.note, updatedBy: actorName, updatedAt: new Date().toISOString() }
              : a
          )
        };
      }
      const created: IEMachineAlias = {
        id: `alias-${Date.now()}`,
        operationMachineCode: opCode,
        threadMachineCode: thCode,
        note: aliasNote.trim() || undefined,
        ...makeStamp(actorName)
      };
      return { ...prev, machineAliases: [...prev.machineAliases, created] };
    });

    setAliasOpCode('');
    setAliasThreadCode('');
    setAliasNote('');
  };

  // --- Handlers: Settings ---
  const handleUpdateSettings = (patch: Partial<IESettings>) => {
    onUpdateState(prev => ({
      ...prev,
      settings: { ...prev.settings, ...patch }
    }));
  };

  // --- Handlers: Excel Workbook Import ---
  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    setIsParsingExcel(true);
    try {
      const parsed = await parseIECadWorkbook(file, actorName);
      setImportPreview(parsed);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to read Excel workbook.');
      setImportPreview(null);
    } finally {
      setIsParsingExcel(false);
      e.target.value = '';
    }
  };

  const handleSelectConflictOption = (code: string, selectedIndex: number) => {
    if (!importPreview) return;
    setImportPreview({
      ...importPreview,
      duplicateMachineConflicts: importPreview.duplicateMachineConflicts.map(c =>
        c.code === code ? { ...c, selectedIndex } : c
      )
    });
  };

  const handleCommitImport = () => {
    if (!importPreview) return;

    // Apply user's duplicate machine conflict picks
    const resolvedMachines = importPreview.machines.map(m => {
      const conflict = importPreview.duplicateMachineConflicts.find(c => c.code === m.code);
      if (!conflict) return m;
      const chosen = conflict.options[conflict.selectedIndex] || conflict.options[0];
      return {
        ...m,
        rpm: chosen.rpm || m.rpm,
        ppPerCm: chosen.ppPerCm,
        nyPerCm: chosen.nyPerCm
      };
    });

    onUpdateState(prev => {
      const mergeUniqueStr = (a: string[], b: string[]) =>
        Array.from(new Set([...a, ...b].map(x => x.trim()).filter(Boolean)));

      // Upsert machines by code
      const machineMap = new Map<string, IEMachine>();
      prev.machines.forEach(m => machineMap.set(m.code.trim().toUpperCase(), m));
      resolvedMachines.forEach(m => machineMap.set(m.code.trim().toUpperCase(), m));

      // Upsert chassis by name
      const chassisMap = new Map<string, IEChassis>();
      prev.chassisList.forEach(c => chassisMap.set(c.name.trim().toUpperCase(), c));
      importPreview.chassis.forEach(c => chassisMap.set(c.name.trim().toUpperCase(), c));

      return {
        ...prev,
        chassisList: Array.from(chassisMap.values()),
        machines: Array.from(machineMap.values()).sort((a, b) => a.code.localeCompare(b.code)),
        operations:
          importPreview.operations.length > 0 ? importPreview.operations : prev.operations,
        lookups: {
          buyers: mergeUniqueStr(prev.lookups.buyers, importPreview.buyers),
          productTypes: mergeUniqueStr(prev.lookups.productTypes, importPreview.productTypes),
          layoutByUsers: mergeUniqueStr(prev.lookups.layoutByUsers, importPreview.layoutByUsers),
          units: prev.lookups.units,
          costingBases: mergeUniqueStr(prev.lookups.costingBases, importPreview.costingBases),
          qtyEfficiencyBands:
            importPreview.qtyEfficiencyBands.length > 0
              ? importPreview.qtyEfficiencyBands
              : prev.lookups.qtyEfficiencyBands
        }
      };
    });

    setImportSuccess(
      `Imported ${importPreview.operations.length} operations, ${resolvedMachines.length} machines, and ${importPreview.chassis.length} chassis from ${importPreview.fileName}.`
    );
    setImportPreview(null);
  };

  const subTabs: { id: MasterDataSubTab; label: string; count?: number }[] = [
    { id: 'operations', label: 'Operations (GSD)', count: state.operations.length },
    { id: 'machines', label: 'Machines & Rates', count: state.machines.length },
    { id: 'aliases', label: 'Machine Aliases', count: state.machineAliases.length },
    { id: 'settings', label: 'Settings' },
    { id: 'excel_import', label: 'Import from Excel' }
  ];

  return (
    <div className="space-y-4">
      {/* Sub-tab Strip */}
      <div className="border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 pb-2">
        <div className="flex flex-wrap items-center gap-1">
          {subTabs.map(t => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSubTab(t.id);
                  setSearchQuery('');
                }}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] font-medium'
                }`}
              >
                {t.label}
                {t.count !== undefined && (
                  <span className="ml-1.5 font-mono opacity-75">({t.count})</span>
                )}
              </button>
            );
          })}
        </div>

        {(subTab === 'operations' || subTab === 'machines') && (
          <div className="flex items-center gap-3 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search records..."
                className="pl-8 pr-3 py-1.5 w-56 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-blue-500"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-[var(--color-text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={e => setShowInactive(e.target.checked)}
                className="accent-blue-600"
              />
              <span>Show inactive</span>
            </label>
          </div>
        )}
      </div>

      {/* ================= OPERATIONS (GSD) MASTER ================= */}
      {subTab === 'operations' && (
        <div className="space-y-4">
          {duplicateTitleSet.size > 0 && (
            <div className="px-4 py-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {duplicateTitleSet.size} duplicate operation title(s) detected. Operations are uniquely keyed by <strong>Custom Id + Title</strong>.
              </span>
            </div>
          )}

          {/* Add / Edit Operation Form */}
          <form
            onSubmit={handleSaveOperation}
            className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[var(--color-text)]">
                {editingOpId ? 'Edit GSD Operation' : 'Add GSD Operation'}
              </h3>
              {editingOpId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingOpId(null);
                    setOpForm({ title: '', customId: '', smv: 0.5, totalTmu: 833, machineName: 'SNLS', stitchType: '301', rpm: 4000, trimmingDevice: 'AUTO' });
                  }}
                  className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
                >
                  Cancel edit
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
              <input
                type="text"
                required
                placeholder="Operation Title (e.g., HEM BOTTOM -90 CM)"
                value={opForm.title || ''}
                onChange={e => setOpForm(f => ({ ...f, title: e.target.value }))}
                className="lg:col-span-2 px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
              />
              <input
                type="text"
                placeholder="Custom Id (e.g., BND-01)"
                value={opForm.customId || ''}
                onChange={e => setOpForm(f => ({ ...f, customId: e.target.value }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[var(--color-text)]"
              />
              <input
                type="number"
                step="0.001"
                min="0"
                required
                placeholder="SMV"
                value={opForm.smv ?? ''}
                onChange={e => {
                  const v = Number(e.target.value) || 0;
                  setOpForm(f => ({ ...f, smv: v, totalTmu: Math.round(v * 1666.67) }));
                }}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)]"
              />
              <input
                type="text"
                placeholder="Machine (e.g., SNLS)"
                value={opForm.machineName || ''}
                onChange={e => setOpForm(f => ({ ...f, machineName: e.target.value.toUpperCase() }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono uppercase text-[var(--color-text)]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{editingOpId ? 'Update' : 'Add Operation'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <input
                type="text"
                placeholder="Stitch Type (301/514)"
                value={opForm.stitchType || ''}
                onChange={e => setOpForm(f => ({ ...f, stitchType: e.target.value }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
              />
              <input
                type="number"
                placeholder="RPM"
                value={opForm.rpm ?? ''}
                onChange={e => setOpForm(f => ({ ...f, rpm: Number(e.target.value) || 0 }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-[var(--color-text)]"
              />
              <input
                type="text"
                placeholder="Trimming Device"
                value={opForm.trimmingDevice || ''}
                onChange={e => setOpForm(f => ({ ...f, trimmingDevice: e.target.value }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
              />
              <input
                type="text"
                placeholder="Costed GSD ID"
                value={opForm.costedGsdId || ''}
                onChange={e => setOpForm(f => ({ ...f, costedGsdId: e.target.value }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[var(--color-text)]"
              />
              <input
                type="text"
                placeholder="Video Link (optional)"
                value={opForm.videoLink || ''}
                onChange={e => setOpForm(f => ({ ...f, videoLink: e.target.value }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
              />
            </div>
          </form>

          {/* Operations Table (all 13 columns) */}
          <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                    <th className="py-2.5 px-2.5 min-w-[260px]">Title</th>
                    <th className="py-2.5 px-2.5">Custom Id</th>
                    <th className="py-2.5 px-2.5 text-right">SMV</th>
                    <th className="py-2.5 px-2.5 text-right">Total TMU</th>
                    <th className="py-2.5 px-2.5">Machine</th>
                    <th className="py-2.5 px-2.5">Stitch</th>
                    <th className="py-2.5 px-2.5 text-right">RPM</th>
                    <th className="py-2.5 px-2.5">Trimming</th>
                    <th className="py-2.5 px-2.5">Created</th>
                    <th className="py-2.5 px-2.5">Locked / GSD ID</th>
                    <th className="py-2.5 px-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {filteredOperations.map(op => {
                    const isDup = duplicateTitleSet.has(op.title.trim().toUpperCase());
                    return (
                      <tr key={op.id} className={op.active === false ? 'opacity-50' : 'hover:bg-[var(--color-surface-2)]/60'}>
                        <td className="py-2 px-2.5 font-medium text-[var(--color-text)]">
                          <div className="flex items-center gap-1.5">
                            <span>{op.title}</span>
                            {isDup && (
                              <span title="Duplicate title — distinguished by Custom Id + Title">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[var(--color-text-muted)]">{op.customId}</td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold">{op.smv.toFixed(3)}</td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {op.totalTmu}
                        </td>
                        <td className="py-2 px-2.5 font-mono font-semibold">{op.machineName}</td>
                        <td className="py-2 px-2.5 font-mono text-[var(--color-text-muted)]">{op.stitchType || '—'}</td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                          {op.rpm || '—'}
                        </td>
                        <td className="py-2 px-2.5 text-[var(--color-text-muted)]">{op.trimmingDevice || '—'}</td>
                        <td className="py-2 px-2.5 text-[var(--color-text-muted)] whitespace-nowrap">
                          {op.createdBySource || op.createdBy} · {op.createdDateSource || op.createdAt.slice(0, 10)}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[var(--color-text-muted)]">
                          {[op.lockedBy, op.costedGsdId].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-2 px-2.5 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOpId(op.id);
                              setOpForm(op);
                            }}
                            className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateState(prev => ({
                                ...prev,
                                operations: prev.operations.map(x =>
                                  x.id === op.id ? { ...x, active: x.active === false } : x
                                )
                              }))
                            }
                            className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
                          >
                            {op.active === false ? 'Restore' : 'Deactivate'}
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
      )}

      {/* ================= MACHINES & THREAD RATES MASTER ================= */}
      {subTab === 'machines' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveMachine}
            className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[var(--color-text)]">
                {editingMcId ? 'Edit Machine Master Entry' : 'Add Machine & Thread Consumption Rate'}
              </h3>
              {editingMcId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingMcId(null);
                    setMcError(null);
                    setMcForm({ code: '', description: '', rpm: 4000, ppPerCm: 0, nyPerCm: 0, isManual: false, stitchType: '' });
                  }}
                  className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
                >
                  Cancel edit
                </button>
              )}
            </div>
            {mcError && <div className="text-xs text-rose-600 dark:text-rose-400 font-medium">{mcError}</div>}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs items-center">
              <input
                type="text"
                required
                placeholder="Code (e.g., SNLS)"
                value={mcForm.code || ''}
                onChange={e => setMcForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono uppercase text-[var(--color-text)]"
              />
              <input
                type="text"
                placeholder="Description"
                value={mcForm.description || ''}
                onChange={e => setMcForm(f => ({ ...f, description: e.target.value }))}
                className="lg:col-span-2 px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
              />
              <input
                type="number"
                min={0}
                placeholder="RPM"
                value={mcForm.rpm ?? ''}
                onChange={e => setMcForm(f => ({ ...f, rpm: Number(e.target.value) || 0 }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)]"
              />
              <input
                type="number"
                step="0.1"
                min={0}
                placeholder="PP cm/cm"
                value={mcForm.ppPerCm ?? ''}
                onChange={e => setMcForm(f => ({ ...f, ppPerCm: Number(e.target.value) || 0 }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)]"
              />
              <input
                type="number"
                step="0.1"
                min={0}
                placeholder="NY cm/cm"
                value={mcForm.nyPerCm ?? ''}
                onChange={e => setMcForm(f => ({ ...f, nyPerCm: Number(e.target.value) || 0 }))}
                className="px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums text-right text-[var(--color-text)]"
              />
              <label className="inline-flex items-center gap-1.5 cursor-pointer px-1">
                <input
                  type="checkbox"
                  checked={Boolean(mcForm.isManual)}
                  onChange={e => setMcForm(f => ({ ...f, isManual: e.target.checked }))}
                  className="accent-blue-600"
                />
                <span>Manual op</span>
              </label>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{editingMcId ? 'Update' : 'Add'}</span>
              </button>
            </div>
          </form>

          <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                    <th className="py-2.5 px-3">Code</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Stitch Type</th>
                    <th className="py-2.5 px-3 text-right">RPM</th>
                    <th className="py-2.5 px-3 text-right">PP (cm/cm)</th>
                    <th className="py-2.5 px-3 text-right">NY (cm/cm)</th>
                    <th className="py-2.5 px-3 text-center">Manual Flag</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {filteredMachines.map(m => (
                    <tr key={m.id} className={m.active === false ? 'opacity-50' : 'hover:bg-[var(--color-surface-2)]/60'}>
                      <td className="py-2 px-3 font-mono font-bold text-[var(--color-text)]">{m.code}</td>
                      <td className="py-2 px-3">{m.description}</td>
                      <td className="py-2 px-3 font-mono text-[var(--color-text-muted)]">{m.stitchType || '—'}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{m.rpm}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                        {m.ppPerCm.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                        {m.nyPerCm.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-center font-medium">
                        {m.isManual ? 'Manual' : 'Machine'}
                      </td>
                      <td className="py-2 px-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMcId(m.id);
                            setMcForm(m);
                          }}
                          className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState(prev => ({
                              ...prev,
                              machines: prev.machines.map(x =>
                                x.id === m.id ? { ...x, active: x.active === false } : x
                              )
                            }))
                          }
                          className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
                        >
                          {m.active === false ? 'Restore' : 'Deactivate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= MACHINE ALIASES ================= */}
      {subTab === 'aliases' && (
        <div className="space-y-4">
          {unmappedMachineCodes.length > 0 && (
            <div className="px-4 py-3 rounded-lg border border-amber-500/45 bg-amber-500/10 text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Unmapped operation machine codes found ({unmappedMachineCodes.length})</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {unmappedMachineCodes.map(code => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setAliasOpCode(code)}
                    className="px-2.5 py-1 rounded border border-amber-500/50 bg-[var(--color-surface)] font-mono font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-500/15 cursor-pointer"
                  >
                    Map {code} →
                  </button>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={handleAddAlias}
            className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end"
          >
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Operation Library Code</span>
              <input
                type="text"
                required
                placeholder="e.g., 3FLBI or 4OL"
                value={aliasOpCode}
                onChange={e => setAliasOpCode(e.target.value.toUpperCase())}
                className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono uppercase text-[var(--color-text)]"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Target Thread-Rate Machine</span>
              <select
                required
                value={aliasThreadCode}
                onChange={e => setAliasThreadCode(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono text-[var(--color-text)]"
              >
                <option value="">Select target machine...</option>
                {state.machines
                  .filter(m => m.active !== false)
                  .map(m => (
                    <option key={m.id} value={m.code}>
                      {m.code} (PP {m.ppPerCm} / NY {m.nyPerCm})
                    </option>
                  ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Note</span>
              <input
                type="text"
                placeholder="Optional mapping rationale"
                value={aliasNote}
                onChange={e => setAliasNote(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
              />
            </label>
            <button
              type="submit"
              className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
            >
              Save Alias Mapping
            </button>
          </form>

          <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-semibold">
                  <th className="py-2.5 px-3">Operation Machine Code</th>
                  <th className="py-2.5 px-3">→ Mapped Machine Master</th>
                  <th className="py-2.5 px-3">Resolved Rates (PP / NY)</th>
                  <th className="py-2.5 px-3">Note</th>
                  <th className="py-2.5 px-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {state.machineAliases.map(a => {
                  const target = state.machines.find(
                    m => m.code.toUpperCase() === a.threadMachineCode.toUpperCase()
                  );
                  return (
                    <tr key={a.id}>
                      <td className="py-2 px-3 font-mono font-bold">{a.operationMachineCode}</td>
                      <td className="py-2 px-3 font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {a.threadMachineCode}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-[var(--color-text-muted)]">
                        {target ? `PP ${target.ppPerCm.toFixed(1)} · NY ${target.nyPerCm.toFixed(1)}` : 'Target missing'}
                      </td>
                      <td className="py-2 px-3 text-[var(--color-text-muted)]">{a.note || '—'}</td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateState(prev => ({
                              ...prev,
                              machineAliases: prev.machineAliases.filter(x => x.id !== a.id)
                            }))
                          }
                          className="text-[var(--color-text-muted)] hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= SETTINGS ================= */}
      {subTab === 'settings' && (
        <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-5 max-w-2xl space-y-5">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-text)]">IE &amp; CAD Calculation Settings</h3>
            <p className="text-xs text-[var(--color-text-muted)]">
              Changes immediately update Operation Bulletin and Thread Consumption calculations across all drafts.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Working Hours per Day (Default: 8)</span>
              <input
                type="number"
                min={1}
                max={24}
                step={0.5}
                value={state.settings.workingHoursPerDay}
                onChange={e =>
                  handleUpdateSettings({ workingHoursPerDay: Math.max(1, Number(e.target.value) || 8) })
                }
                className="w-full px-3 py-2 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums font-bold"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">RFT / Allowance % (Default: 5%)</span>
              <input
                type="number"
                min={0}
                max={50}
                step={0.5}
                value={state.settings.rftAllowancePct}
                onChange={e =>
                  handleUpdateSettings({ rftAllowancePct: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-2 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums font-bold"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Default Target Efficiency % (Default: 100%)</span>
              <input
                type="number"
                min={10}
                max={150}
                value={state.settings.defaultTargetEfficiencyPct}
                onChange={e =>
                  handleUpdateSettings({ defaultTargetEfficiencyPct: Math.max(10, Number(e.target.value) || 100) })
                }
                className="w-full px-3 py-2 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums font-bold"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Default Thread Wastage % (0% = Excel exact)</span>
              <input
                type="number"
                min={0}
                max={50}
                step={0.5}
                value={state.settings.defaultWastagePct}
                onChange={e =>
                  handleUpdateSettings({ defaultWastagePct: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-2 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums font-bold"
              />
            </label>
            <label className="block">
              <span className="block text-[var(--color-text-muted)] mb-1">Default Metres per Thread Cone</span>
              <input
                type="number"
                min={100}
                step={100}
                value={state.settings.defaultMetersPerCone}
                onChange={e =>
                  handleUpdateSettings({ defaultMetersPerCone: Math.max(100, Number(e.target.value) || 5000) })
                }
                className="w-full px-3 py-2 rounded bg-[var(--color-bg)] border border-[var(--color-border)] font-mono tabular-nums font-bold"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-[var(--color-border)] space-y-2.5 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={state.settings.autoParseSewingLength}
                onChange={e => handleUpdateSettings({ autoParseSewingLength: e.target.checked })}
                className="accent-blue-600"
              />
              <span>Auto-parse sewing lengths from GSD operation titles (e.g., "-60 CM*2" → 120 cm) for new bulletins</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={state.settings.enableConeConversion}
                onChange={e => handleUpdateSettings({ enableConeConversion: e.target.checked })}
                className="accent-blue-600"
              />
              <span>Enable cone conversion display by default on new Thread Consumption sheets</span>
            </label>
          </div>
        </div>
      )}

      {/* ================= EXCEL IMPORT (.XLSM / .XLSX) ================= */}
      {subTab === 'excel_import' && (
        <div className="space-y-4">
          <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[var(--color-text)]">
                  Import Master Data from LAYOUT_FORMET_V4.xlsm
                </h3>
                <p className="text-xs text-[var(--color-text-muted)] mt-1">
                  Reads <code>Data</code> (Chassis, Machines &amp; RPM, Thread PP/NY rates, Lookups, Qty→Efficiency bands) and{' '}
                  <code>Operation Data</code> (all 13 columns). Automatically ignores broken defined names (<code>sasas</code>, <code>SH</code>, <code>ss</code>) and prompts to resolve duplicate machine keys (such as <code>SNCH</code>).
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shrink-0">
                <Upload className="w-4 h-4" />
                <span>{isParsingExcel ? 'Reading Workbook...' : 'Select .xlsm / .xlsx File'}</span>
                <input
                  type="file"
                  accept=".xlsm,.xlsx,.xls"
                  onChange={handleExcelFileSelect}
                  className="hidden"
                />
              </label>
            </div>

            {importError && (
              <div className="px-3 py-2 rounded border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs">
                {importError}
              </div>
            )}

            {importSuccess && (
              <div className="px-3 py-2 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{importSuccess}</span>
              </div>
            )}

            {importPreview && (
              <div className="pt-4 border-t border-[var(--color-border)] space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                    <div className="text-[var(--color-text-muted)]">Operations Parsed</div>
                    <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                      {importPreview.operations.length}
                    </div>
                  </div>
                  <div className="p-3 rounded bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                    <div className="text-[var(--color-text-muted)]">Machines Parsed</div>
                    <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                      {importPreview.machines.length}
                    </div>
                  </div>
                  <div className="p-3 rounded bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                    <div className="text-[var(--color-text-muted)]">Chassis Parsed</div>
                    <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                      {importPreview.chassis.length}
                    </div>
                  </div>
                  <div className="p-3 rounded bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                    <div className="text-[var(--color-text-muted)]">Sheets Detected</div>
                    <div className="text-xs font-mono font-semibold mt-1 truncate" title={importPreview.sheetNames.join(', ')}>
                      {importPreview.sheetNames.join(', ')}
                    </div>
                  </div>
                </div>

                {/* Duplicate Machine Key Conflict Resolver (e.g., SNCH) */}
                {importPreview.duplicateMachineConflicts.length > 0 && (
                  <div className="p-4 rounded-lg border border-amber-500/45 bg-amber-500/10 space-y-3 text-xs">
                    <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Resolve Duplicate Machine Key(s) before importing ({importPreview.duplicateMachineConflicts.length})
                      </span>
                    </div>
                    {importPreview.duplicateMachineConflicts.map(conflict => (
                      <div key={conflict.code} className="space-y-1.5">
                        <div className="font-mono font-bold text-[var(--color-text)]">
                          Machine Code: {conflict.code}
                        </div>
                        <div className="space-y-1">
                          {conflict.options.map((opt, idx) => (
                            <label
                              key={opt.sourceRow}
                              className="flex items-center gap-2 p-2 rounded border border-[var(--color-border)] bg-[var(--color-surface)] cursor-pointer"
                            >
                              <input
                                type="radio"
                                name={`conflict-${conflict.code}`}
                                checked={conflict.selectedIndex === idx}
                                onChange={() => handleSelectConflictOption(conflict.code, idx)}
                                className="accent-blue-600"
                              />
                              <span className="font-mono">{opt.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {importPreview.warnings.length > 0 && (
                  <div className="text-xs space-y-1 text-[var(--color-text-muted)]">
                    <div className="font-semibold text-[var(--color-text)]">Import Notes:</div>
                    {importPreview.warnings.map((w, i) => (
                      <div key={i}>· {w}</div>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCommitImport}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Commit Import into Master Data</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportPreview(null)}
                    className="px-3 py-2 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Seed Data Reset Control (inline confirmation, no window.confirm) */}
          <div className="border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-bold text-[var(--color-text)]">Restore Default Seed Library</div>
              <div className="text-[var(--color-text-muted)]">
                Resets IE &amp; CAD Master Data and restores the verified LAYOUT_FORMET_V4 HANES Touser sample bulletin.
              </div>
            </div>
            {!confirmSeedReset ? (
              <button
                type="button"
                onClick={() => setConfirmSeedReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset IE &amp; CAD Data</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-amber-700 dark:text-amber-300">Confirm reset?</span>
                <button
                  type="button"
                  onClick={() => {
                    void onResetToSeed();
                    setConfirmSeedReset(false);
                  }}
                  className="px-2.5 py-1 rounded bg-amber-600 text-white font-semibold cursor-pointer"
                >
                  Yes, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSeedReset(false)}
                  className="px-2.5 py-1 rounded bg-[var(--color-surface-2)] border border-[var(--color-border)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
