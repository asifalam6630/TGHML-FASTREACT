import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { RampProfile } from '../../types';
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
  X
} from 'lucide-react';
import { WorkingCalendarEngine } from './WorkingCalendarEngine';

type MasterTab = 'calendar' | 'offsets' | 'ramps' | 'buyers' | 'styles' | 'categories' | 'machines';

export const MasterDataWorkspace: React.FC = () => {
  const {
    buyers,
    styles,
    categories,
    machines,
    processOffsets,
    prtEmbMode,
    rampProfiles,
    accessRole,
    addBuyer,
    updateProcessOffset,
    setPrtEmbMode,
    addRampProfile,
    updateRampProfile,
    deleteRampProfile
  } = useApp();

  const isAdmin = accessRole === 'Admin';
  const [activeTab, setActiveTab] = useState<MasterTab>('calendar');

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
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Configure Working Calendar, FRP Process Offsets, Ramp-Up Profiles, Buyers, Style SMVs &amp; Machines
          </p>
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
        </div>
      </div>

      {/* Tab 1: Factory Working Calendar */}
      {activeTab === 'calendar' && <WorkingCalendarEngine />}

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
                Learning curve profiles control Day 1, Day 2, Day 3+ ramp quantities. Daily quantity never exceeds calculated Day Target unless manually overridden.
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

      {/* Tab 5: Styles Master */}
      {activeTab === 'styles' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {styles.map(s => (
            <div key={s.id} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-sm text-sky-600 dark:text-sky-400 font-mono">{s.code}</span>
                <span className="text-xs bg-[var(--color-surface-2)] border border-[var(--color-border)] font-semibold px-2 py-0.5 rounded">{s.category}</span>
              </div>

              <p className="text-xs text-[var(--color-text)] font-medium">{s.description}</p>

              <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-[var(--color-border)]">
                <div>
                  <span className="text-[10px] text-[var(--color-text-muted)] block">SMV</span>
                  <strong className="font-mono text-[var(--color-text)]">{s.smv} Min</strong>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--color-text-muted)] block">Standard Operators</span>
                  <strong className="font-mono text-[var(--color-text)]">{s.standardManpower} Op</strong>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--color-text-muted)] block">Target Efficiency</span>
                  <strong className="font-mono text-emerald-500">{s.targetEfficiency}%</strong>
                </div>
              </div>

              <div className="text-[11px] text-[var(--color-text-muted)] pt-1">
                Learning Curve: {s.learningCurve}
              </div>
            </div>
          ))}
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
    </div>
  );
};
