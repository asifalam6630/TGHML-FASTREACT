import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import {
  OperationLibraryItem,
  ProcessLevel,
  SkillMatrixSettings
} from '../../../types/skillAssessment';

interface OperationLibraryTabProps {
  operations: OperationLibraryItem[];
  settings: SkillMatrixSettings;
  onSaveOperations: (next: OperationLibraryItem[]) => void;
}

const PROCESS_LEVELS: ProcessLevel[] = [
  'Basic',
  'Semi-Critical',
  'Critical',
  'Super-Critical'
];

export const OperationLibraryTab: React.FC<OperationLibraryTabProps> = ({
  operations,
  settings,
  onSaveOperations
}) => {
  const [codeBasisFilter, setCodeBasisFilter] = useState<'both' | 'turag' | 'gsd'>('both');
  const [levelFilter, setLevelFilter] = useState<'ALL' | ProcessLevel>('ALL');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<OperationLibraryItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const getWeightForLevel = (lvl: ProcessLevel) =>
    settings.processLevelRules.find(r => r.level === lvl)?.weightFactor ?? 1.0;

  const getSkillPctForLevel = (lvl: ProcessLevel) =>
    settings.processLevelRules.find(r => r.level === lvl)?.minSkillPct ?? 75;

  const filteredOps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return operations.filter(op => {
      if (levelFilter !== 'ALL' && op.processLevel !== levelFilter) return false;
      if (q) {
        return (
          op.turagCode.toLowerCase().includes(q) ||
          op.gsdCode.toLowerCase().includes(q) ||
          op.operationName.toLowerCase().includes(q) ||
          op.machineType.toLowerCase().includes(q) ||
          op.garmentCategory.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [operations, levelFilter, search]);

  const openCreateModal = () => {
    const nextNum = String(operations.length + 1).padStart(3, '0');
    setIsNew(true);
    setEditing({
      id: `opl-${Date.now()}`,
      turagCode: `TRG-SEW-${nextNum}`,
      gsdCode: `GSD-OP-${nextNum}`,
      operationName: '',
      machineType: 'SNLS (Single Needle Lockstitch)',
      smv: 0.55,
      processLevel: 'Semi-Critical',
      processWeightFactor: getWeightForLevel('Semi-Critical'),
      targetSkillPct: getSkillPctForLevel('Semi-Critical'),
      garmentCategory: 'Knit Tops / T-Shirt',
      active: true,
      updatedAt: new Date().toISOString()
    });
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editing.turagCode.trim() || !editing.operationName.trim()) {
      showToast('Turag Code and Operation Name are required.');
      return;
    }
    const updated: OperationLibraryItem = {
      ...editing,
      turagCode: editing.turagCode.trim().toUpperCase(),
      gsdCode: editing.gsdCode.trim().toUpperCase(),
      operationName: editing.operationName.trim(),
      smv: Math.max(0.05, Number(editing.smv) || 0.5),
      updatedAt: new Date().toISOString()
    };

    if (isNew) {
      onSaveOperations([updated, ...operations]);
      showToast(`Added operation ${updated.turagCode} (${updated.gsdCode}).`);
    } else {
      onSaveOperations(operations.map(o => (o.id === updated.id ? updated : o)));
      showToast(`Updated operation ${updated.turagCode}.`);
    }
    setEditing(null);
  };

  const handleDelete = (id: string) => {
    onSaveOperations(operations.filter(o => o.id !== id));
    showToast('Removed operation from library.');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

      const imported: OperationLibraryItem[] = [];
      rows.forEach((raw, idx) => {
        const norm: Record<string, string> = {};
        Object.entries(raw).forEach(([k, v]) => {
          norm[k.toLowerCase().trim()] = String(v ?? '').trim();
        });
        const name = norm['operation name'] || norm['operation'] || norm['title'] || '';
        const turagCode = (norm['turag code'] || norm['turag unique code'] || norm['code'] || '').toUpperCase();
        const gsdCode = (norm['gsd code'] || norm['gsd'] || '').toUpperCase();
        if (!name || (!turagCode && !gsdCode)) return;

        const rawLvl = (norm['process level'] || norm['level'] || 'Semi-Critical').toLowerCase();
        let processLevel: ProcessLevel = 'Semi-Critical';
        if (rawLvl.includes('super')) processLevel = 'Super-Critical';
        else if (rawLvl.includes('crit') && !rawLvl.includes('semi')) processLevel = 'Critical';
        else if (rawLvl.includes('basic')) processLevel = 'Basic';

        imported.push({
          id: `opl-imp-${Date.now()}-${idx}`,
          turagCode: turagCode || `TRG-${idx + 1}`,
          gsdCode: gsdCode || `GSD-${idx + 1}`,
          operationName: name,
          machineType: norm['machine type'] || norm['machine'] || 'SNLS',
          smv: Math.max(0.05, Number(norm['smv'] || norm['smb']) || 0.5),
          processLevel,
          processWeightFactor:
            Number(norm['weight factor'] || norm['weight']) || getWeightForLevel(processLevel),
          targetSkillPct:
            Number(norm['target skill %'] || norm['skill %']) || getSkillPctForLevel(processLevel),
          garmentCategory: norm['garment category'] || norm['category'] || 'Knit Garments',
          active: true,
          updatedAt: new Date().toISOString()
        });
      });

      if (imported.length > 0) {
        const existingMap = new Map(operations.map(o => [o.turagCode.toUpperCase(), o]));
        imported.forEach(item => existingMap.set(item.turagCode.toUpperCase(), item));
        onSaveOperations(Array.from(existingMap.values()));
        showToast(`Imported ${imported.length} operations into the Operation Library.`);
      } else {
        showToast('No valid operations found. Include columns: Turag Code, GSD Code, Operation Name, SMV, Process Level.');
      }
    } catch {
      showToast('Failed to read file. Upload a valid CSV or Excel file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExport = () => {
    const rows = filteredOps.map(o => ({
      'Turag Code': o.turagCode,
      'GSD Code': o.gsdCode,
      'Operation Name': o.operationName,
      'Machine Type': o.machineType,
      'SMV (SMB)': o.smv,
      'Per Hr Target': Math.round(60 / Math.max(0.05, o.smv)),
      'Process Level': o.processLevel,
      'Weight Factor': o.processWeightFactor,
      'Target Skill %': o.targetSkillPct,
      'Garment Category': o.garmentCategory
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Operation_Library');
    XLSX.writeFile(wb, 'Turag_GSD_Operation_Library.xlsx');
  };

  const levelCounts = useMemo(() => {
    const counts: Record<ProcessLevel, number> = {
      Basic: 0,
      'Semi-Critical': 0,
      Critical: 0,
      'Super-Critical': 0
    };
    operations.forEach(o => {
      counts[o.processLevel] = (counts[o.processLevel] || 0) + 1;
    });
    return counts;
  }, [operations]);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3">
          <div className="text-[11px] text-[var(--color-text-muted)]">Total Operations</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
            {operations.length}
          </div>
        </div>
        {PROCESS_LEVELS.map(lvl => (
          <div
            key={lvl}
            className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-3"
          >
            <div className="text-[11px] text-[var(--color-text-muted)]">{lvl}</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[var(--color-text)] mt-0.5">
              {levelCounts[lvl]}
            </div>
          </div>
        ))}
      </div>

      {/* Main Library Card */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--color-text)]">
              Operation Library (Turag Unique Code & GSD Basis)
            </h2>
            <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-0.5 text-xs">
              {(['both', 'turag', 'gsd'] as const).map(mode => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCodeBasisFilter(mode)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    codeBasisFilter === mode
                      ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-xs'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                  }`}
                >
                  {mode === 'both' ? 'Dual Code' : mode === 'turag' ? 'Turag Basis' : 'GSD Basis'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Import
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)] hover:bg-[var(--color-border)]/40 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Operation
            </button>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={levelFilter}
            onChange={e => setLevelFilter(e.target.value as 'ALL' | ProcessLevel)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
          >
            <option value="ALL">All Process Levels</option>
            {PROCESS_LEVELS.map(l => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search Turag code, GSD code, operation, machine..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
              <tr>
                {(codeBasisFilter === 'both' || codeBasisFilter === 'turag') && (
                  <th className="text-left px-2.5 py-2 font-medium">Turag Unique Code</th>
                )}
                {(codeBasisFilter === 'both' || codeBasisFilter === 'gsd') && (
                  <th className="text-left px-2.5 py-2 font-medium">GSD Code</th>
                )}
                <th className="text-left px-2.5 py-2 font-medium">Operation Name</th>
                <th className="text-left px-2.5 py-2 font-medium">Machine Type</th>
                <th className="text-left px-2.5 py-2 font-medium">Category</th>
                <th className="text-right px-2.5 py-2 font-medium">SMV (SMB)</th>
                <th className="text-right px-2.5 py-2 font-medium" title="Per Hour Target = 60 / SMV">Per Hr Target</th>
                <th className="text-left px-2.5 py-2 font-medium">Process Level</th>
                <th className="text-right px-2.5 py-2 font-medium">Weight</th>
                <th className="text-right px-2.5 py-2 font-medium">Skill %</th>
                <th className="text-center px-2.5 py-2 font-medium w-20">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {filteredOps.map(op => (
                <tr key={op.id} className="hover:bg-[var(--color-surface-2)]/40">
                  {(codeBasisFilter === 'both' || codeBasisFilter === 'turag') && (
                    <td className="px-2.5 py-2 font-mono font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                      {op.turagCode}
                    </td>
                  )}
                  {(codeBasisFilter === 'both' || codeBasisFilter === 'gsd') && (
                    <td className="px-2.5 py-2 font-mono text-[var(--color-text-muted)] whitespace-nowrap">
                      {op.gsdCode}
                    </td>
                  )}
                  <td className="px-2.5 py-2 font-medium text-[var(--color-text)]">
                    {op.operationName}
                  </td>
                  <td className="px-2.5 py-2 text-[var(--color-text-muted)] whitespace-nowrap">
                    {op.machineType}
                  </td>
                  <td className="px-2.5 py-2 text-[var(--color-text-muted)] whitespace-nowrap">
                    {op.garmentCategory}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums font-medium text-[var(--color-text)]">
                    {op.smv.toFixed(2)}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-[var(--color-text-muted)]">
                    {Math.round(60 / Math.max(0.05, op.smv)).toLocaleString()}
                  </td>
                  <td className="px-2.5 py-2 whitespace-nowrap font-medium text-[var(--color-text)]">
                    {op.processLevel}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-[var(--color-text)]">
                    {op.processWeightFactor.toFixed(2)}x
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {op.targetSkillPct}%
                  </td>
                  <td className="px-2.5 py-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsNew(false);
                          setEditing(op);
                        }}
                        className="p-1 text-[var(--color-text-muted)] hover:text-blue-600 rounded"
                        title="Edit"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(op.id)}
                        className="p-1 text-[var(--color-text-muted)] hover:text-red-500 rounded"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveModal}
            className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl w-full max-w-lg p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--color-text)]">
                {isNew ? 'Add Operation (Turag & GSD)' : `Edit ${editing.turagCode}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Turag Unique Code *
                </label>
                <input
                  type="text"
                  required
                  value={editing.turagCode}
                  onChange={e => setEditing({ ...editing, turagCode: e.target.value })}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  GSD Basis Code *
                </label>
                <input
                  type="text"
                  required
                  value={editing.gsdCode}
                  onChange={e => setEditing({ ...editing, gsdCode: e.target.value })}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Operation Name *
                </label>
                <input
                  type="text"
                  required
                  value={editing.operationName}
                  onChange={e => setEditing({ ...editing, operationName: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Machine Type
                </label>
                <input
                  type="text"
                  value={editing.machineType}
                  onChange={e => setEditing({ ...editing, machineType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Garment Category
                </label>
                <input
                  type="text"
                  value={editing.garmentCategory}
                  onChange={e => setEditing({ ...editing, garmentCategory: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  SMV (SMB) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  required
                  value={editing.smv}
                  onChange={e => setEditing({ ...editing, smv: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Process Level
                </label>
                <select
                  value={editing.processLevel}
                  onChange={e => {
                    const lvl = e.target.value as ProcessLevel;
                    setEditing({
                      ...editing,
                      processLevel: lvl,
                      processWeightFactor: getWeightForLevel(lvl),
                      targetSkillPct: getSkillPctForLevel(lvl)
                    });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                >
                  {PROCESS_LEVELS.map(l => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Process Weight Factor
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0.5"
                  max="5"
                  value={editing.processWeightFactor}
                  onChange={e =>
                    setEditing({ ...editing, processWeightFactor: Number(e.target.value) || 1 })
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--color-text-muted)] mb-1">
                  Target Process Skill %
                </label>
                <input
                  type="number"
                  min="30"
                  max="100"
                  value={editing.targetSkillPct}
                  onChange={e =>
                    setEditing({ ...editing, targetSkillPct: Number(e.target.value) || 75 })
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--color-border)]">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--color-border)] text-[var(--color-text)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Save Operation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
