import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { ProductionLine } from '../../types';
import { Building2, Layers, X, Pencil, AlertCircle, Plus, GitMerge } from 'lucide-react';

const CAPABILITY_OPTIONS = [
  'Basic T-Shirt',
  'Polo Shirt',
  'Fleece Hoodie',
  'Chino Trousers',
  'Denim Jeans',
  'Padded Winter Jacket',
  'Bra',
  'Leggings',
  'Tanktop',
  'Kids Set',
  'Sweatshirt'
];

interface FactoryFacilitiesWorkspaceProps {
  embedded?: boolean;
}

export const FactoryFacilitiesWorkspace: React.FC<FactoryFacilitiesWorkspaceProps> = ({ embedded = false }) => {
  const {
    factories,
    units,
    lines,
    plans,
    accessRole,
    addFactory,
    addUnit,
    addLine,
    updateLine,
    deleteLine
  } = useApp();

  const isAdmin = accessRole === 'Admin';
  const [activeSubTab, setActiveSubTab] = useState<'lines' | 'floors' | 'plants'>('lines');
  const [factoryFilter, setFactoryFilter] = useState<string>('all');

  // Add / Edit Line Modal State
  const [isLineModalOpen, setIsLineModalOpen] = useState<boolean>(false);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [lineFactoryId, setLineFactoryId] = useState<string>(factories[0]?.id || 'fac-turag');
  const [lineUnitId, setLineUnitId] = useState<string>(units[0]?.id || 'unit-trg-01');
  const [lineNo, setLineNo] = useState<string>('');
  const [isMerged, setIsMerged] = useState<boolean>(false);
  const [mergedOf, setMergedOf] = useState<string[]>([]);
  const [machinesCount, setMachinesCount] = useState<number>(40);
  const [operators, setOperators] = useState<number>(38);
  const [helpers, setHelpers] = useState<number>(8);
  const [workingHours, setWorkingHours] = useState<number>(11);
  const [targetEfficiency, setTargetEfficiency] = useState<number>(60);
  const [supervisor, setSupervisor] = useState<string>('');
  const [productCapabilities, setProductCapabilities] = useState<string[]>(['Basic T-Shirt']);
  const [status, setStatus] = useState<ProductionLine['status']>('Active');
  const [effectiveFrom, setEffectiveFrom] = useState<string>('2026-11-01');
  const [formError, setFormError] = useState<string>('');

  // Blocked delete banner (when a line still has allocations)
  const [blockedDeleteLineId, setBlockedDeleteLineId] = useState<string | null>(null);

  // Add Factory / Unit modals
  const [isAddFactoryOpen, setIsAddFactoryOpen] = useState<boolean>(false);
  const [newFacName, setNewFacName] = useState<string>('');
  const [newFacCode, setNewFacCode] = useState<string>('');
  const [newFacLoc, setNewFacLoc] = useState<string>('Gazipur, Dhaka');
  const [newFacBulk, setNewFacBulk] = useState<boolean>(false);

  const [isAddUnitOpen, setIsAddUnitOpen] = useState<boolean>(false);
  const [newUnitFacId, setNewUnitFacId] = useState<string>(factories[0]?.id || 'fac-turag');
  const [newUnitName, setNewUnitName] = useState<string>('');
  const [newUnitCode, setNewUnitCode] = useState<string>('');

  const filteredUnitsForForm = useMemo(
    () => units.filter(u => u.factoryId === lineFactoryId),
    [units, lineFactoryId]
  );

  const physicalLinesInUnit = useMemo(
    () =>
      lines.filter(
        l =>
          (l.factoryId || l.plantId) === lineFactoryId &&
          (l.unitId || l.floorId) === lineUnitId &&
          !l.isMerged &&
          l.id !== editingLineId
      ),
    [lines, lineFactoryId, lineUnitId, editingLineId]
  );

  const visibleLines = useMemo(() => {
    if (factoryFilter === 'all') return lines;
    return lines.filter(l => (l.factoryId || l.plantId) === factoryFilter);
  }, [lines, factoryFilter]);

  const allocationCountByLine = useMemo(() => {
    const map = new Map<string, number>();
    plans.forEach(p => {
      if (p.lineId) map.set(p.lineId, (map.get(p.lineId) || 0) + 1);
    });
    return map;
  }, [plans]);

  const openAddModal = () => {
    const defaultFac = factories[0]?.id || 'fac-turag';
    const defaultUnit = units.find(u => u.factoryId === defaultFac)?.id || units[0]?.id || 'unit-trg-01';
    setEditingLineId(null);
    setLineFactoryId(defaultFac);
    setLineUnitId(defaultUnit);
    setLineNo(`${lines.length + 1}`);
    setIsMerged(false);
    setMergedOf([]);
    setMachinesCount(40);
    setOperators(38);
    setHelpers(8);
    setWorkingHours(11);
    setTargetEfficiency(60);
    setSupervisor(`Supervisor Line ${lines.length + 1}`);
    setProductCapabilities(['Basic T-Shirt']);
    setStatus('Active');
    setEffectiveFrom('2026-11-01');
    setFormError('');
    setIsLineModalOpen(true);
  };

  const openEditModal = (line: ProductionLine) => {
    setEditingLineId(line.id);
    setLineFactoryId(line.factoryId || line.plantId);
    setLineUnitId(line.unitId || line.floorId);
    setLineNo(line.lineNo);
    setIsMerged(Boolean(line.isMerged));
    setMergedOf(line.mergedOf || []);
    setMachinesCount(line.machinesCount);
    setOperators(line.operators ?? Math.round(line.manpower * 0.8));
    setHelpers(line.helpers ?? Math.max(0, line.manpower - Math.round(line.manpower * 0.8)));
    setWorkingHours(line.workingHours);
    setTargetEfficiency(line.targetEfficiency);
    setSupervisor(line.supervisor);
    setProductCapabilities(line.productCapabilities || []);
    setStatus(line.status);
    setEffectiveFrom(line.effectiveFrom || '2026-11-01');
    setFormError('');
    setIsLineModalOpen(true);
  };

  const handleFactorySelectChange = (facId: string) => {
    setLineFactoryId(facId);
    const firstUnit = units.find(u => u.factoryId === facId);
    setLineUnitId(firstUnit?.id || '');
    setMergedOf([]);
  };

  const toggleMergedSource = (srcLineNo: string) => {
    setMergedOf(prev => {
      const next = prev.includes(srcLineNo) ? prev.filter(x => x !== srcLineNo) : [...prev, srcLineNo];
      if (next.length >= 2) {
        setLineNo(next.join('+'));
      }
      return next;
    });
  };

  const toggleCapability = (cap: string) => {
    setProductCapabilities(prev => (prev.includes(cap) ? prev.filter(c => c !== cap) : [...prev, cap]));
  };

  const handleSaveLine = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNo = lineNo.trim();
    if (!trimmedNo) {
      setFormError('Line No. is required.');
      return;
    }
    if (!lineUnitId) {
      setFormError('Please select a Unit under the chosen Factory.');
      return;
    }
    if (workingHours < 1 || workingHours > 16) {
      setFormError('Hours/Day must be between 1 and 16.');
      return;
    }
    const totalManpower = Number(operators) + Number(helpers);
    if (totalManpower <= 0) {
      setFormError('Total manpower (Operators + Helpers) must be greater than 0.');
      return;
    }
    if (isMerged && mergedOf.length < 2 && !/[+\/]/.test(trimmedNo)) {
      setFormError('Merged lines must combine at least 2 physical lines (e.g. "28+29" or "20/21").');
      return;
    }

    // Unique Line No. within the same Unit
    const duplicate = lines.find(
      l =>
        l.id !== editingLineId &&
        (l.unitId || l.floorId) === lineUnitId &&
        l.lineNo.toLowerCase() === trimmedNo.toLowerCase()
    );
    if (duplicate) {
      setFormError(`Line "${trimmedNo}" already exists in this unit. Line No. must be unique within a unit.`);
      return;
    }

    const payload: Omit<ProductionLine, 'id'> = {
      lineNo: trimmedNo,
      plantId: lineFactoryId,
      floorId: lineUnitId,
      factoryId: lineFactoryId,
      unitId: lineUnitId,
      machinesCount: Number(machinesCount),
      operators: Number(operators),
      helpers: Number(helpers),
      manpower: totalManpower,
      workingHours: Number(workingHours),
      targetEfficiency: Number(targetEfficiency),
      supervisor: supervisor.trim() || `Supervisor ${trimmedNo}`,
      status,
      isMerged,
      mergedOf: isMerged ? (mergedOf.length > 0 ? mergedOf : trimmedNo.split(/[+\/]/).map(s => s.trim())) : [],
      productCapabilities,
      effectiveFrom
    };

    if (editingLineId) {
      updateLine(editingLineId, payload);
    } else {
      addLine(payload);
    }
    setIsLineModalOpen(false);
  };

  const handleRequestDeleteLine = (line: ProductionLine) => {
    const count = allocationCountByLine.get(line.id) || 0;
    if (count > 0) {
      setBlockedDeleteLineId(line.id);
      return;
    }
    deleteLine(line.id);
  };

  const handleCreateFactory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFacName.trim()) return;
    addFactory({
      name: newFacName.trim(),
      code: (newFacCode.trim() || newFacName.trim().slice(0, 3)).toUpperCase(),
      location: newFacLoc.trim() || 'Bangladesh',
      weeklyOffDay: 5,
      isBulkCapacityOnly: newFacBulk,
      status: 'Operational'
    });
    setNewFacName('');
    setNewFacCode('');
    setIsAddFactoryOpen(false);
  };

  const handleCreateUnit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnitName.trim() || !newUnitFacId) return;
    addUnit({
      factoryId: newUnitFacId,
      name: newUnitName.trim(),
      code: (newUnitCode.trim() || newUnitName.replace(/[^A-Za-z0-9]/g, '').slice(0, 6)).toUpperCase()
    });
    setNewUnitName('');
    setNewUnitCode('');
    setIsAddUnitOpen(false);
  };

  return (
    <div
      className={
        embedded
          ? 'w-full bg-[var(--color-bg)] text-[var(--color-text)] flex flex-col gap-4'
          : 'w-full min-h-[calc(100vh-92px)] bg-[var(--color-bg)] text-[var(--color-text)] px-4 sm:px-5 py-4 flex flex-col gap-4'
      }
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[var(--color-border)]">
        <div>
          <h2 className="text-[17px] font-bold text-[var(--color-text)] tracking-tight leading-snug">
            Factory &amp; Facility Management
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-bold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 transition-colors cursor-pointer shadow-xs"
            >
              <span>+ Add Production Line</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs + Factory Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--color-border)]">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            onClick={() => setActiveSubTab('lines')}
            className={`px-3.5 py-1.5 rounded-lg text-[12px] transition-colors whitespace-nowrap cursor-pointer ${
              activeSubTab === 'lines'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-semibold shadow-xs'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
            }`}
          >
            Sewing Lines ({lines.length})
          </button>
          <button
            onClick={() => setActiveSubTab('floors')}
            className={`px-3.5 py-1.5 rounded-lg text-[12px] transition-colors whitespace-nowrap cursor-pointer ${
              activeSubTab === 'floors'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-semibold shadow-xs'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
            }`}
          >
            Facilities &amp; Units ({units.length})
          </button>
          <button
            onClick={() => setActiveSubTab('plants')}
            className={`px-3.5 py-1.5 rounded-lg text-[12px] transition-colors whitespace-nowrap cursor-pointer ${
              activeSubTab === 'plants'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-semibold shadow-xs'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
            }`}
          >
            Factory Units ({factories.length})
          </button>
        </div>

        {activeSubTab === 'lines' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[var(--color-text-muted)] font-medium">Factory:</span>
            <select
              value={factoryFilter}
              onChange={e => setFactoryFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-xs font-semibold cursor-pointer"
            >
              <option value="all">All Factories ({lines.length})</option>
              {factories.map(f => (
                <option key={f.id} value={f.id}>
                  {f.name} ({lines.filter(l => (l.factoryId || l.plantId) === f.id).length})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Blocked Delete Inline Notice */}
      {blockedDeleteLineId && (
        <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Cannot delete Line{' '}
              <strong>{lines.find(l => l.id === blockedDeleteLineId)?.lineNo}</strong> because it currently has{' '}
              <strong>{allocationCountByLine.get(blockedDeleteLineId) || 0}</strong> active order allocation(s).
              Set it to <strong>Inactive</strong> instead?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                updateLine(blockedDeleteLineId, { status: 'Inactive' });
                setBlockedDeleteLineId(null);
              }}
              className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer"
            >
              Set Inactive
            </button>
            <button
              type="button"
              onClick={() => setBlockedDeleteLineId(null)}
              className="px-3 py-1 rounded-lg bg-[var(--color-surface-3)] text-[var(--color-text)] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Subtab 1: Sewing Lines Table */}
      {activeSubTab === 'lines' && (
        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-3)]/80 border-b border-[var(--color-border)] text-[11px] font-semibold text-[var(--color-text-muted)]">
                  <th className="py-3 px-4 whitespace-nowrap">Line #</th>
                  <th className="py-3 px-4 whitespace-nowrap">Factory &amp; Unit</th>
                  <th className="py-3 px-4 whitespace-nowrap">Type</th>
                  <th className="py-3 px-4 whitespace-nowrap">Machines</th>
                  <th className="py-3 px-4 whitespace-nowrap">Operators / Helpers</th>
                  <th className="py-3 px-4 whitespace-nowrap">Hours/Day</th>
                  <th className="py-3 px-4 whitespace-nowrap">Target Eff.</th>
                  <th className="py-3 px-4 whitespace-nowrap">Supervisor</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] text-[12px]">
                {visibleLines.map(line => {
                  const fac = factories.find(f => f.id === (line.factoryId || line.plantId));
                  const unit = units.find(u => u.id === (line.unitId || line.floorId));
                  const ops = line.operators ?? Math.round(line.manpower * 0.8);
                  const hlp = line.helpers ?? Math.max(0, line.manpower - ops);
                  const allocCount = allocationCountByLine.get(line.id) || 0;

                  return (
                    <tr
                      key={line.id}
                      className="hover:bg-[var(--color-surface-3)]/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-bold text-sky-600 dark:text-[#38a3f1] font-mono">
                          Line {line.lineNo}
                        </div>
                        {allocCount > 0 && (
                          <div className="text-[10px] text-[var(--color-text-muted)]">
                            {allocCount} order{allocCount > 1 ? 's' : ''} loaded
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-[var(--color-text)] leading-tight">
                          {fac?.name || 'Turag'}
                        </div>
                        <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5 leading-tight">
                          {unit?.name || 'Unit # 01'}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {line.isMerged ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
                            <GitMerge className="w-3 h-3" />
                            Merged ({line.mergedOf?.join('+') || line.lineNo})
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--color-text-muted)] font-medium">Single</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold text-[var(--color-text)] tabular-nums">
                        {line.machinesCount} pcs
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-[var(--color-text)] tabular-nums">
                          {ops} ops + {hlp} hlp
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)] tabular-nums">
                          Total {ops + hlp} MP
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold text-[var(--color-text)] tabular-nums">
                        {line.workingHours} hrs
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-bold text-emerald-600 dark:text-[#22c58b] tabular-nums">
                        {line.targetEfficiency}%
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-[var(--color-text)]">
                        <div>{line.supervisor}</div>
                        {line.productCapabilities && line.productCapabilities.length > 0 && (
                          <div className="text-[10px] text-[var(--color-text-muted)] truncate max-w-[160px]">
                            {line.productCapabilities.slice(0, 2).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${
                            line.status === 'Active'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#34d399] border border-emerald-500/20'
                              : line.status === 'Inactive'
                              ? 'bg-slate-500/15 text-slate-500 dark:text-slate-400 border border-slate-500/20'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/20'
                          }`}
                        >
                          {line.status === 'Active' ? 'Operational' : line.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        {isAdmin ? (
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => openEditModal(line)}
                              className="inline-flex items-center gap-1 text-[12px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDeleteLine(line)}
                              className="text-[12px] font-semibold text-rose-600 dark:text-[#f87171] hover:text-rose-500 dark:hover:text-rose-300 transition-colors cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[var(--color-text-muted)]">View only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {visibleLines.length === 0 && (
                  <tr>
                    <td
                      colSpan={10}
                      className="py-10 px-4 text-center text-[12px] text-[var(--color-text-muted)]"
                    >
                      No production lines configured for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Subtab 2: Facilities & Units */}
      {activeSubTab === 'floors' && (
        <div className="space-y-3">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIsAddUnitOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Unit</span>
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {units.map(unit => {
              const parentFac = factories.find(f => f.id === unit.factoryId);
              const unitLines = lines.filter(l => (l.unitId || l.floorId) === unit.id);
              const mergedCount = unitLines.filter(l => l.isMerged).length;

              return (
                <div
                  key={unit.id}
                  className="bg-[var(--color-surface-2)] rounded-xl border border-[var(--color-border)] p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-bold text-[var(--color-text)] flex items-center gap-2">
                      <Layers className="w-4 h-4 text-sky-500" />
                      <span>{unit.name}</span>
                    </h3>
                    <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/20">
                      {unit.code}
                    </span>
                  </div>
                  <div className="text-[12px] text-[var(--color-text-muted)]">
                    Factory: <strong className="text-[var(--color-text)]">{parentFac?.name || 'Unassigned'}</strong>
                  </div>
                  <div className="flex items-center justify-between text-[12px] pt-3 border-t border-[var(--color-border)] text-[var(--color-text-muted)]">
                    <span>
                      Configured Lines:{' '}
                      <strong className="font-mono text-sky-600 dark:text-[#38a3f1]">{unitLines.length}</strong>
                    </span>
                    <span>
                      Merged:{' '}
                      <strong className="font-mono text-[var(--color-text)]">{mergedCount}</strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Subtab 3: Factory Units (Hierarchy) */}
      {activeSubTab === 'plants' && (
        <div className="space-y-3">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIsAddFactoryOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Factory</span>
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {factories.map(fac => {
              const facUnits = units.filter(u => u.factoryId === fac.id);
              const facLines = lines.filter(l => (l.factoryId || l.plantId) === fac.id);

              return (
                <div
                  key={fac.id}
                  className="bg-[var(--color-surface-2)] rounded-xl border border-[var(--color-border)] p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[15px] font-bold text-[var(--color-text)] flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-sky-500" />
                      <span>{fac.name}</span>
                    </h3>
                    <span className="text-[11px] font-mono font-bold bg-sky-500/15 text-sky-600 dark:text-[#38a3f1] border border-sky-500/20 px-2 py-0.5 rounded-md">
                      {fac.code}
                    </span>
                  </div>

                  <div className="text-[12px] text-[var(--color-text-muted)]">
                    Location: <strong className="text-[var(--color-text)]">{fac.location}</strong> · Off Day:{' '}
                    <strong className="text-[var(--color-text)]">Friday</strong>
                  </div>

                  {fac.isBulkCapacityOnly ? (
                    <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-300 font-semibold">
                      Bulk Capacity Partner (no line-level breakdown required)
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {facUnits.map(u => (
                        <span
                          key={u.id}
                          className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-surface-3)] border border-[var(--color-border)] font-semibold"
                        >
                          {u.name}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[12px] pt-3 border-t border-[var(--color-border)]">
                    <span className="text-[var(--color-text-muted)]">
                      Lines:{' '}
                      <strong className="font-mono text-sky-600 dark:text-[#38a3f1] font-bold">
                        {facLines.length}
                      </strong>
                    </span>
                    <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-emerald-500/15 text-emerald-700 dark:text-[#34d399] border border-emerald-500/20">
                      {fac.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add / Edit Production Line Drawer/Modal */}
      {isLineModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 w-full max-w-2xl shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[15px] font-bold text-[var(--color-text)]">
                  {editingLineId ? 'Edit Production Line' : 'Add Production Line'}
                </h3>
                <p className="text-[12px] text-[var(--color-text-muted)] mt-0.5">
                  Configure Factory → Unit hierarchy, single or merged line identity, manpower (operators + helpers), and capabilities
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsLineModalOpen(false)}
                className="p-1 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-300 text-xs font-semibold">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveLine} className="space-y-4 text-[12px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Factory</label>
                  <select
                    value={lineFactoryId}
                    onChange={e => handleFactorySelectChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                  >
                    {factories.map(f => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Unit</label>
                  <select
                    value={lineUnitId}
                    onChange={e => setLineUnitId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                  >
                    {filteredUnitsForForm.map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Single vs Merged Toggle */}
              <div className="p-3 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--color-text)]">Line Structure</span>
                  <div className="flex rounded-lg overflow-hidden border border-[var(--color-border)]">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMerged(false);
                        setMergedOf([]);
                      }}
                      className={`px-3 py-1 text-xs font-semibold cursor-pointer ${
                        !isMerged ? 'bg-sky-500 text-slate-950' : 'bg-[var(--color-surface)] text-[var(--color-text-muted)]'
                      }`}
                    >
                      Single Line
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMerged(true)}
                      className={`px-3 py-1 text-xs font-semibold cursor-pointer ${
                        isMerged ? 'bg-indigo-500 text-white' : 'bg-[var(--color-surface)] text-[var(--color-text-muted)]'
                      }`}
                    >
                      Merged Line (e.g. 28+29)
                    </button>
                  </div>
                </div>

                {isMerged && physicalLinesInUnit.length > 0 && (
                  <div>
                    <div className="text-[11px] text-[var(--color-text-muted)] mb-1.5">
                      Select physical lines to merge (or enter merged Line No. directly below):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {physicalLinesInUnit.map(pl => {
                        const selected = mergedOf.includes(pl.lineNo);
                        return (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => toggleMergedSource(pl.lineNo)}
                            className={`px-2.5 py-1 rounded text-xs font-mono font-bold border cursor-pointer ${
                              selected
                                ? 'bg-indigo-500 text-white border-indigo-400'
                                : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text)]'
                            }`}
                          >
                            {pl.lineNo}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">
                    Line No. (Text, e.g. 5A, 28+29)
                  </label>
                  <input
                    type="text"
                    required
                    value={lineNo}
                    onChange={e => setLineNo(e.target.value)}
                    placeholder="e.g. 5A or 28+29"
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Supervisor</label>
                  <input
                    type="text"
                    required
                    value={supervisor}
                    onChange={e => setSupervisor(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Status</label>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value as ProductionLine['status'])}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                  >
                    <option value="Active">Active (Operational)</option>
                    <option value="Under Setup">Under Setup</option>
                    <option value="Inactive">Inactive</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Machines</label>
                  <input
                    type="number"
                    min={1}
                    value={machinesCount}
                    onChange={e => setMachinesCount(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Operators</label>
                  <input
                    type="number"
                    min={1}
                    value={operators}
                    onChange={e => setOperators(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Helpers</label>
                  <input
                    type="number"
                    min={0}
                    value={helpers}
                    onChange={e => setHelpers(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Hours (1–16)</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={workingHours}
                    onChange={e => setWorkingHours(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Target Eff %</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={targetEfficiency}
                    onChange={e => setTargetEfficiency(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1.5">
                    Product Capability Tags
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CAPABILITY_OPTIONS.map(cap => {
                      const active = productCapabilities.includes(cap);
                      return (
                        <button
                          key={cap}
                          type="button"
                          onClick={() => toggleCapability(cap)}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                            active
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                              : 'bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-[var(--color-border)]'
                          }`}
                        >
                          {cap}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-[var(--color-text-muted)] mb-1">Effective From</label>
                  <input
                    type="date"
                    value={effectiveFrom}
                    onChange={e => setEffectiveFrom(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                  <div className="mt-2 text-[11px] text-[var(--color-text-muted)]">
                    Total Manpower: <strong className="text-[var(--color-text)] font-mono">{Number(operators) + Number(helpers)}</strong> (Operators + Helpers)
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border)]">
                <button
                  type="button"
                  onClick={() => setIsLineModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-[var(--color-text)] border border-[var(--color-border)] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 font-bold cursor-pointer"
                >
                  {editingLineId ? 'Save Changes' : 'Create Production Line'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Factory Modal */}
      {isAddFactoryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-5 w-full max-w-md shadow-2xl text-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Add Factory</h3>
              <button onClick={() => setIsAddFactoryOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateFactory} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Factory Name</label>
                <input
                  type="text"
                  required
                  value={newFacName}
                  onChange={e => setNewFacName(e.target.value)}
                  placeholder="e.g. Turag Unit 3"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Code</label>
                  <input
                    type="text"
                    value={newFacCode}
                    onChange={e => setNewFacCode(e.target.value)}
                    placeholder="TRG3"
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Location</label>
                  <input
                    type="text"
                    value={newFacLoc}
                    onChange={e => setNewFacLoc(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={newFacBulk} onChange={e => setNewFacBulk(e.target.checked)} />
                <span>Bulk capacity only (like Tarasima)</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setIsAddFactoryOpen(false)} className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold cursor-pointer">Save Factory</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Unit Modal */}
      {isAddUnitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-5 w-full max-w-md shadow-2xl text-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Add Facility Unit</h3>
              <button onClick={() => setIsAddUnitOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateUnit} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Factory</label>
                <select
                  value={newUnitFacId}
                  onChange={e => setNewUnitFacId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]"
                >
                  {factories.map(f => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Unit Name</label>
                  <input
                    type="text"
                    required
                    value={newUnitName}
                    onChange={e => setNewUnitName(e.target.value)}
                    placeholder="Unit # 03"
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Code</label>
                  <input
                    type="text"
                    value={newUnitCode}
                    onChange={e => setNewUnitCode(e.target.value)}
                    placeholder="TRG-03"
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setIsAddUnitOpen(false)} className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold cursor-pointer">Save Unit</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
