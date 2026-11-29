import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { LineSuggestion, PlanCard, ProcessRoute } from '../../types';
import {
  Plus,
  FileSpreadsheet,
  X,
  ArrowUpDown,
  Layers,
  Sparkles
} from 'lucide-react';
import { exportToExcel } from '../../utils/exportHelper';
import { calcPlanAmountTk, formatLacCrore, suggestLines } from '../../utils/planningEngine';
import { ProposalModal } from '../planning/ProposalModal';

function formatEtdDate(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d).padStart(2, '0')}-${months[m - 1]}-${y}`;
}

function deriveShipMonth(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m] = dateStr.split('-').map(Number);
  if (!y || !m) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[m - 1]}'${String(y).slice(-2)}`;
}

export const OrderDatabase: React.FC = () => {
  const {
    plans,
    lines,
    factories,
    units,
    buyers,
    styles,
    categories,
    rampProfiles,
    calendarContext,
    accessRole,
    addPlan,
    allocateOrderToLine,
    setSelectedOrderForAllocation,
    setActiveTab
  } = useApp();

  const isAdmin = accessRole === 'Admin';

  const [search, setSearch] = useState<string>('');
  const [buyerFilter, setBuyerFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<keyof PlanCard | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // New Order Modal State (all fields blank on open)
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [newPoNumber, setNewPoNumber] = useState<string>('');
  const [newErpRaw, setNewErpRaw] = useState<string>('');
  const [newBuyer, setNewBuyer] = useState<string>('');
  const [newMerchandiser, setNewMerchandiser] = useState<string>('');
  const [newStyle, setNewStyle] = useState<string>('');
  const [newCategory, setNewCategory] = useState<string>('');
  const [newColor, setNewColor] = useState<string>('');
  const [newCombo, setNewCombo] = useState<string>('');
  const [newRoute, setNewRoute] = useState<ProcessRoute | ''>('');
  const [newOrderQty, setNewOrderQty] = useState<string>('');
  const [newSmv, setNewSmv] = useState<string>('');
  const [newFob, setNewFob] = useState<string>('');
  const [newCmPerPc, setNewCmPerPc] = useState<string>('');
  const [newStartDate, setNewStartDate] = useState<string>('');
  const [newEndDate, setNewEndDate] = useState<string>('');
  const [newLineId, setNewLineId] = useState<string>('');
  const [newShipDate, setNewShipDate] = useState<string>('');
  const [erpError, setErpError] = useState<string>('');

  const resetNewOrderForm = () => {
    setNewPoNumber('');
    setNewErpRaw('');
    setNewBuyer('');
    setNewMerchandiser('');
    setNewStyle('');
    setNewCategory('');
    setNewColor('');
    setNewCombo('');
    setNewRoute('');
    setNewOrderQty('');
    setNewSmv('');
    setNewFob('');
    setNewCmPerPc('');
    setNewStartDate('');
    setNewEndDate('');
    setNewLineId('');
    setNewShipDate('');
    setErpError('');
  };

  const handleOpenCreateOrderModal = () => {
    resetNewOrderForm();
    setIsAddModalOpen(true);
  };

  // Details & Auto-suggest Modal State
  const [detailCard, setDetailCard] = useState<PlanCard | null>(null);
  const [suggestOrder, setSuggestOrder] = useState<PlanCard | null>(null);
  const [suggestions, setSuggestions] = useState<LineSuggestion[]>([]);

  const lineMap = useMemo(() => {
    const map = new Map<string, string>();
    lines.forEach(l => map.set(l.id, l.lineNo));
    return map;
  }, [lines]);

  // Group split orders by parentPoNumber so multi-line badges display accurately
  const multiLineByParent = useMemo(() => {
    const map = new Map<string, { lineNos: string[]; totalAllocated: number }>();
    plans.forEach(p => {
      const parentKey = p.splitInfo?.parentPoNumber || p.poNumber;
      const entry = map.get(parentKey) || { lineNos: [], totalAllocated: 0 };
      if (p.lineId && lineMap.has(p.lineId)) {
        const lNo = `Line ${lineMap.get(p.lineId)}`;
        if (!entry.lineNos.includes(lNo)) entry.lineNos.push(lNo);
        entry.totalAllocated += p.orderQty;
      }
      map.set(parentKey, entry);
    });
    return map;
  }, [plans, lineMap]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    categories.forEach(c => set.add(c.name));
    plans.forEach(p => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [categories, plans]);

  const handleSort = (field: keyof PlanCard) => {
    if (sortField === field) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const processedPlans = useMemo(() => {
    const filtered = plans.filter(p => {
      const isAllocated = Boolean(p.lineId && lineMap.has(p.lineId));
      if (buyerFilter !== 'all' && p.buyer !== buyerFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'all') {
        if (statusFilter === 'Unallocated') {
          if (isAllocated) return false;
        } else if (statusFilter === 'Allocated') {
          if (!isAllocated) return false;
        } else if (p.presentStatus !== statusFilter) {
          return false;
        }
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const erpStr = (p.erpNos || []).join('/').toLowerCase();
        return (
          p.poNumber.toLowerCase().includes(q) ||
          erpStr.includes(q) ||
          p.buyer.toLowerCase().includes(q) ||
          (p.merchandiser || '').toLowerCase().includes(q) ||
          p.style.toLowerCase().includes(q) ||
          p.color.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.route || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (!sortField) return filtered;

    return [...filtered].sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];
      if (typeof valA === 'string') valA = valA.toLowerCase();
      if (typeof valB === 'string') valB = valB.toLowerCase();
      if (valA === undefined || valB === undefined) return 0;
      if (valA < valB) return sortDir === 'asc' ? -1 : 1;
      if (valA > valB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [plans, search, buyerFilter, categoryFilter, statusFilter, sortField, sortDir, lineMap]);

  // 5-Card KPI Metrics (CM value = qty × CM/pc in Tk)
  const totalOrders = processedPlans.length;
  const totalPieces = processedPlans.reduce((acc, p) => acc + p.orderQty, 0);
  const totalShippedQty = processedPlans.reduce((acc, p) => acc + p.shippedQty, 0);
  const totalFobValue = processedPlans.reduce((acc, p) => acc + p.orderQty * p.fob, 0);
  const totalCmTk = processedPlans.reduce(
    (acc, p) => acc + calcPlanAmountTk(p.orderQty, p.cmPerPc ?? Math.round((p.cm || 0) * 120)),
    0
  );

  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const erpTokens = newErpRaw
      .split('/')
      .map(s => s.trim())
      .filter(Boolean);
    const invalidErp = erpTokens.find(tok => !/^\d{4}$/.test(tok));
    if (erpTokens.length > 0 && invalidErp) {
      setErpError(`ERP code "${invalidErp}" must be 4 digits (e.g. 7236 or 7236/7237).`);
      return;
    }
    setErpError('');

    const parsedQty = Math.max(1, Number(newOrderQty) || 0);
    const parsedSmv = Math.max(0.5, Number(newSmv) || 0);
    const parsedFob = Math.max(0, Number(newFob) || 0);
    const parsedCmPerPc = Math.max(0, Number(newCmPerPc) || 0);
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    addPlan({
      poNumber: newPoNumber.trim() || erpTokens[0] || '',
      erpNos: erpTokens,
      buyer: newBuyer,
      merchandiser: newMerchandiser.trim(),
      style: newStyle.trim(),
      item: newCategory.trim(),
      category: newCategory.trim(),
      color: newColor.trim(),
      combo: newCombo.trim() || 'Main',
      route: (newRoute || 'Solid') as ProcessRoute,
      originalQty: parsedQty,
      orderQty: parsedQty,
      sewnQty: 0,
      shippedQty: 0,
      smv: parsedSmv,
      fob: parsedFob,
      cm: Number((parsedCmPerPc / 120).toFixed(2)),
      cmPerPc: parsedCmPerPc,
      startDate: newStartDate || (newLineId ? todayIso : ''),
      endDate: newEndDate || (newLineId ? newShipDate || todayIso : ''),
      lineId: newLineId,
      presentStatus: newLineId ? 'Cutting' : 'Fabric',
      runStatus: 'Not started',
      etd: newShipDate,
      updatedEtd: newShipDate,
      shipDate: newShipDate,
      shipMonth: deriveShipMonth(newShipDate)
    });

    resetNewOrderForm();
    setIsAddModalOpen(false);
  };

  const handleOpenAutoSuggest = (card: PlanCard) => {
    const top3 = suggestLines({
      orderQty: card.orderQty,
      smv: card.smv,
      item: card.item || card.category,
      shipDate: card.shipDate || card.updatedEtd || card.etd,
      referenceDate: card.startDate || '2026-11-11',
      lines,
      plans,
      factories,
      units,
      rampProfile: rampProfiles[0],
      calendar: calendarContext
    });
    setSuggestOrder(card);
    setSuggestions(top3);
  };

  const handleAcceptSuggestion = (s: LineSuggestion) => {
    if (!suggestOrder) return;
    const targetLine = lines.find(l => l.id === s.lineId);
    allocateOrderToLine({
      sourceOrderId: suggestOrder.id,
      lineId: s.lineId,
      allocatedQty: suggestOrder.orderQty,
      operators: targetLine?.operators ?? Math.round((targetLine?.manpower || 48) * 0.8),
      helpers: targetLine?.helpers ?? 8,
      hoursPerDay: targetLine?.workingHours ?? 11,
      planEff: targetLine?.targetEfficiency ?? 60,
      rampProfileId: suggestOrder.rampProfileId || rampProfiles[0]?.id || 'ramp-standard-500',
      startDate: s.proposedPsd,
      autoSuggested: true
    });
    setSuggestOrder(null);
  };

  const handleJumpToAllocation = (card: PlanCard) => {
    setSelectedOrderForAllocation(card.id);
    setActiveTab('allocation');
  };

  const handleExportExcel = () => {
    const formatted = processedPlans.map(p => {
      const cmTk = p.cmPerPc ?? Math.round((p.cm || 0) * 120);
      return {
        'PO #': p.poNumber,
        'ERP No.': p.erpNos?.join('/') || '—',
        'Buyer': p.buyer,
        'Merchandiser': p.merchandiser || '—',
        'Style': p.style,
        'Item / Category': p.item || p.category,
        'Route': p.route || 'Solid',
        'Order Qty': p.orderQty,
        'SMV': p.smv,
        'FOB ($)': p.fob,
        'CM (Tk/pc)': cmTk,
        'CM Total (Tk)': calcPlanAmountTk(p.orderQty, cmTk),
        'Ship Date': formatEtdDate(p.shipDate || p.updatedEtd || p.etd),
        'Ship Month': p.shipMonth || deriveShipMonth(p.shipDate || p.updatedEtd || p.etd),
        'Line Allocation': (p.lineId && `Line ${lineMap.get(p.lineId)}`) || 'Unallocated',
        'Status': p.presentStatus,
        'Shipped Qty': p.shippedQty
      };
    });
    exportToExcel(formatted, 'Turag_Order_Database', 'Order Database');
  };

  return (
    <div className="w-full flex flex-col gap-4 px-4 py-4 bg-[var(--color-bg)] min-h-[calc(100vh-92px)] transition-colors">
      {/* 1. Top Title Row & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold tracking-tight text-[var(--color-text)]">
            Centralized Order Database
          </h1>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Master buyer orders registry with ERP tracking, process routes, and automatic sewing line allocation
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[var(--color-text)] bg-[var(--color-surface-2)] hover:brightness-110 border border-[var(--color-border)] rounded-lg transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-400" />
            <span>Export Excel</span>
          </button>

          {isAdmin && (
            <button
              onClick={handleOpenCreateOrderModal}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 rounded-lg shadow-xs transition-opacity cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Create New Order</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. 5-Column KPI Summary Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl px-4 py-3.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            TOTAL ORDERS
          </div>
          <div className="text-xl font-bold text-[var(--color-text)] mt-1.5 tabular-nums">
            {totalOrders.toLocaleString()}
          </div>
        </div>

        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl px-4 py-3.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            TOTAL PIECES
          </div>
          <div className="text-xl font-bold text-[var(--color-text)] mt-1.5 tabular-nums">
            {totalPieces.toLocaleString()}
          </div>
        </div>

        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl px-4 py-3.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            SHIPPED QUANTITY
          </div>
          <div className="text-xl font-bold text-emerald-500 dark:text-emerald-400 mt-1.5 tabular-nums">
            {totalShippedQty.toLocaleString()}
          </div>
        </div>

        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl px-4 py-3.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            FOB ORDER VALUE
          </div>
          <div className="text-xl font-bold text-[var(--color-text)] mt-1.5 tabular-nums">
            ${Math.round(totalFobValue).toLocaleString()}
          </div>
        </div>

        <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl px-4 py-3.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
            CM VALUE (TK)
          </div>
          <div className="text-xl font-bold text-[var(--color-text)] mt-1.5 tabular-nums">
            ৳{formatLacCrore(totalCmTk)}
          </div>
        </div>
      </div>

      {/* 3. Search & Filter Strip */}
      <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl p-2.5 flex flex-wrap items-center gap-2.5 text-xs">
        <input
          type="text"
          placeholder="Search PO, ERP #, style, buyer, merchandiser, route, category..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="flex-1 min-w-[240px] px-3.5 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] text-xs focus:outline-none focus:border-sky-500"
        />

        <select
          value={buyerFilter}
          onChange={e => setBuyerFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] text-xs font-medium min-w-[130px] cursor-pointer"
        >
          <option value="all">Buyer: All</option>
          {buyers.map(b => (
            <option key={b.id} value={b.name}>
              Buyer: {b.name}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] text-xs font-medium min-w-[140px] cursor-pointer"
        >
          <option value="all">Category: All</option>
          {availableCategories.map(cat => (
            <option key={cat} value={cat}>
              Category: {cat}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] text-xs font-medium min-w-[130px] cursor-pointer"
        >
          <option value="all">Status: All</option>
          <option value="Allocated">Allocated</option>
          <option value="Unallocated">Unallocated</option>
          <option value="Fabric">Fabric</option>
          <option value="Cutting">Cutting</option>
          <option value="Printing">Printing</option>
          <option value="Embroidery">Embroidery</option>
          <option value="Sewing">Sewing</option>
          <option value="Finishing">Finishing</option>
          <option value="Shipped">Shipped</option>
        </select>
      </div>

      {/* 4. Order Database Table */}
      <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl overflow-hidden flex-1">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-3)]/70 text-[var(--color-text-muted)] text-[11px] font-semibold border-b border-[var(--color-border)] select-none">
                <th onClick={() => handleSort('poNumber')} className="px-3.5 py-3 cursor-pointer hover:text-[var(--color-text)] whitespace-nowrap">
                  <span className="inline-flex items-center gap-1">
                    PO #
                    {sortField === 'poNumber' && <ArrowUpDown className="w-3 h-3" />}
                  </span>
                </th>
                <th className="px-3.5 py-3 whitespace-nowrap">ERP No.</th>
                <th onClick={() => handleSort('buyer')} className="px-3.5 py-3 cursor-pointer hover:text-[var(--color-text)] whitespace-nowrap">
                  Buyer
                </th>
                <th onClick={() => handleSort('category')} className="px-3.5 py-3 cursor-pointer hover:text-[var(--color-text)] whitespace-nowrap">
                  Item / Style
                </th>
                <th className="px-3.5 py-3 whitespace-nowrap">Route</th>
                <th onClick={() => handleSort('orderQty')} className="px-3.5 py-3 cursor-pointer hover:text-[var(--color-text)] whitespace-nowrap">
                  Allocated / Balance
                </th>
                <th onClick={() => handleSort('smv')} className="px-3.5 py-3 cursor-pointer hover:text-[var(--color-text)] whitespace-nowrap">
                  SMV
                </th>
                <th onClick={() => handleSort('updatedEtd')} className="px-3.5 py-3 cursor-pointer hover:text-[var(--color-text)] whitespace-nowrap">
                  Ship Date
                </th>
                <th className="px-3.5 py-3 whitespace-nowrap">Line Allocation</th>
                <th className="px-3.5 py-3 whitespace-nowrap">Status</th>
                <th className="px-3.5 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[var(--color-border)]/70 text-xs">
              {processedPlans.length === 0 ? (
                <tr>
                  <td colSpan={11} className="text-center py-12 text-[var(--color-text-muted)]">
                    No purchase orders match the selected search/filter criteria.
                  </td>
                </tr>
              ) : (
                processedPlans.map(card => {
                  const allocatedLineNo = card.lineId ? lineMap.get(card.lineId) : undefined;
                  const route = card.route || 'Solid';
                  const parentKey = card.splitInfo?.parentPoNumber || card.poNumber;
                  const multiInfo = multiLineByParent.get(parentKey);
                  const origQty = card.originalQty || card.orderQty;
                  const allocQty = allocatedLineNo ? card.orderQty : 0;
                  const balanceQty = Math.max(0, origQty - allocQty);
                  const erpText = card.erpNos?.length ? card.erpNos.join('/') : '—';

                  return (
                    <tr
                      key={card.id}
                      className="hover:bg-[var(--color-surface-3)]/45 transition-colors"
                    >
                      <td className="px-3.5 py-3 font-bold font-mono text-sky-500 dark:text-sky-400 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailCard(card)}
                          className="hover:underline cursor-pointer text-left"
                        >
                          {card.poNumber}
                        </button>
                        {card.splitInfo?.isSplit && (
                          <span className="ml-1.5 text-[9px] bg-amber-500/20 text-amber-500 border border-amber-500/40 px-1 py-0.2 rounded">
                            Split
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 font-mono font-semibold text-[var(--color-text)] whitespace-nowrap">
                        {erpText}
                      </td>

                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="font-semibold text-[var(--color-text)]">{card.buyer}</div>
                        {card.merchandiser && (
                          <div className="text-[10px] text-[var(--color-text-muted)]">{card.merchandiser}</div>
                        )}
                      </td>

                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <div className="font-semibold text-[var(--color-text)]">{card.item || card.category}</div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">Style {card.style}</div>
                      </td>

                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            route === 'Solid'
                              ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {route}
                        </span>
                      </td>

                      <td className="px-3.5 py-3 tabular-nums whitespace-nowrap">
                        <div className="font-bold text-[var(--color-text)]">
                          {allocQty.toLocaleString()} /{' '}
                          <span className={balanceQty > 0 ? 'text-amber-500' : 'text-emerald-500'}>
                            {balanceQty.toLocaleString()}
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          Order: {origQty.toLocaleString()} pcs
                        </div>
                      </td>

                      <td className="px-3.5 py-3 text-[var(--color-text)] tabular-nums whitespace-nowrap font-mono">
                        {card.smv}
                      </td>

                      <td className="px-3.5 py-3 text-[var(--color-text)] tabular-nums whitespace-nowrap">
                        <div>{formatEtdDate(card.shipDate || card.updatedEtd || card.etd)}</div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          {card.shipMonth || deriveShipMonth(card.shipDate || card.updatedEtd || card.etd)}
                        </div>
                      </td>

                      <td className="px-3.5 py-3 whitespace-nowrap">
                        {allocatedLineNo ? (
                          <div className="inline-flex items-center gap-1.5 flex-wrap">
                            {multiInfo && multiInfo.lineNos.length > 1 ? (
                              <>
                                {multiInfo.lineNos.slice(0, 2).map(ln => (
                                  <span
                                    key={ln}
                                    className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold"
                                  >
                                    {ln}
                                  </span>
                                ))}
                                {multiInfo.lineNos.length > 2 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--color-surface-3)] text-[10px] font-bold">
                                    +{multiInfo.lineNos.length - 2}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold">
                                Line {allocatedLineNo}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-400 text-[11px] font-semibold">
                            Unallocated
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span className="px-2.5 py-0.5 rounded bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium">
                          {card.presentStatus}
                        </span>
                      </td>

                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailCard(card)}
                            className="px-2.5 py-1 rounded-md bg-[var(--color-surface-3)] hover:brightness-115 border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium transition-all cursor-pointer"
                          >
                            Details
                          </button>
                          {!allocatedLineNo && isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenAutoSuggest(card)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-indigo-600 dark:text-indigo-300 font-bold text-[11px] transition-colors cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                Auto-suggest
                              </button>
                              <button
                                type="button"
                                onClick={() => handleJumpToAllocation(card)}
                                className="px-2.5 py-1 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] transition-colors cursor-pointer"
                              >
                                Assign Line
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Details Modal */}
      {detailCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl p-6 w-full max-w-lg text-xs">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--color-text)]">
                  PO #{detailCard.poNumber} {detailCard.erpNos?.length ? `(ERP ${detailCard.erpNos.join('/')})` : ''}
                </h3>
                <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                  {detailCard.buyer} · {detailCard.item || detailCard.category} · Route: {detailCard.route || 'Solid'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailCard(null)}
                className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5">
              <div className="p-2.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                <div className="text-[10px] uppercase text-[var(--color-text-muted)]">Order Quantity</div>
                <div className="text-sm font-bold text-[var(--color-text)] mt-0.5 tabular-nums">
                  {detailCard.orderQty.toLocaleString()} pcs
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                <div className="text-[10px] uppercase text-[var(--color-text-muted)]">Day Target / SMV</div>
                <div className="text-sm font-bold text-emerald-500 mt-0.5 tabular-nums">
                  {(detailCard.dayTarget || detailCard.plannedPcsPerDay || 0).toLocaleString()} pcs/d · SMV {detailCard.smv}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                <div className="text-[10px] uppercase text-[var(--color-text-muted)]">FOB / CM (Tk)</div>
                <div className="text-sm font-bold text-[var(--color-text)] mt-0.5 tabular-nums">
                  ${Math.round(detailCard.orderQty * detailCard.fob).toLocaleString()} / ৳
                  {calcPlanAmountTk(
                    detailCard.orderQty,
                    detailCard.cmPerPc ?? Math.round((detailCard.cm || 0) * 120)
                  ).toLocaleString()}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                <div className="text-[10px] uppercase text-[var(--color-text-muted)]">Line &amp; Schedule</div>
                <div className="text-sm font-bold text-[var(--color-text)] mt-0.5">
                  {detailCard.lineId && lineMap.has(detailCard.lineId)
                    ? `Line ${lineMap.get(detailCard.lineId)} (${detailCard.startDate} → ${detailCard.endDate})`
                    : 'Unallocated'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--color-border)]">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailCard;
                    setDetailCard(null);
                    handleJumpToAllocation(target);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Open in Line Allocation</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setDetailCard(null)}
                className="px-4 py-1.5 rounded-lg bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] font-medium cursor-pointer ml-auto"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create New Order Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3 mb-4">
              <h3 className="text-base font-bold text-[var(--color-text)]">
                Create New Buyer Purchase Order
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {erpError && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-500 text-xs font-semibold">
                {erpError}
              </div>
            )}

            <form onSubmit={handleCreateOrder} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">PO Number</label>
                  <input
                    type="text"
                    required
                    value={newPoNumber}
                    onChange={e => setNewPoNumber(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">
                    ERP No(s) (4-digit, `/` separated)
                  </label>
                  <input
                    type="text"
                    required
                    value={newErpRaw}
                    onChange={e => setNewErpRaw(e.target.value)}
                    placeholder="e.g. 7236 or 7236/7237"
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Buyer</label>
                  <select
                    required
                    value={newBuyer}
                    onChange={e => setNewBuyer(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  >
                    <option value="">Select Buyer</option>
                    {buyers.map(b => (
                      <option key={b.id} value={b.name}>{b.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Merchandiser</label>
                  <input
                    type="text"
                    value={newMerchandiser}
                    onChange={e => setNewMerchandiser(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Item / Category</label>
                  <input
                    type="text"
                    required
                    value={newCategory}
                    onChange={e => setNewCategory(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Style Code</label>
                  <input
                    type="text"
                    value={newStyle}
                    onChange={e => setNewStyle(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">
                    Process Route *
                  </label>
                  <select
                    required
                    value={newRoute}
                    onChange={e => setNewRoute(e.target.value as ProcessRoute | '')}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-bold"
                  >
                    <option value="">Select Route</option>
                    <option value="Solid">Solid (XXX)</option>
                    <option value="Prt">Prt (Printing)</option>
                    <option value="Emb">Emb (Embroidery)</option>
                    <option value="Prt+Emb">Prt+Emb</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Original Order Qty</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newOrderQty}
                    onChange={e => setNewOrderQty(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">SMV</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.5}
                    required
                    value={newSmv}
                    onChange={e => setNewSmv(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">CM / pc (Tk)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={1}
                    required
                    value={newCmPerPc}
                    onChange={e => setNewCmPerPc(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">FOB ($ / pc)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={newFob}
                    onChange={e => setNewFob(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Line (Optional)</label>
                  <select
                    value={newLineId}
                    onChange={e => setNewLineId(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  >
                    <option value="">Unallocated (Pending)</option>
                    {lines.filter(l => l.status === 'Active').map(l => (
                      <option key={l.id} value={l.id}>Line {l.lineNo} ({l.supervisor})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Color</label>
                  <input
                    type="text"
                    value={newColor}
                    onChange={e => setNewColor(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Ship Date</label>
                  <input
                    type="date"
                    required
                    value={newShipDate}
                    onChange={e => setNewShipDate(e.target.value)}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)] text-[var(--color-text)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-[var(--color-text)]">Ship Month (Auto)</label>
                  <input
                    type="text"
                    readOnly
                    value={deriveShipMonth(newShipDate)}
                    className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text-muted)] font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border)]">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold rounded-lg shadow-sm cursor-pointer"
                >
                  Create Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Phase 4B: Auto-Suggest Top 3 Lines Proposal Modal */}
      <ProposalModal
        isOpen={Boolean(suggestOrder)}
        onClose={() => setSuggestOrder(null)}
        lines={lines}
        lineSuggestions={suggestions}
        suggestionOrder={suggestOrder}
        onSelectSuggestion={handleAcceptSuggestion}
      />
    </div>
  );
};
