import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { PlanCard } from '../../types';
import {
  OrderProductionSnapshot,
  computeOrderProductionSnapshot
} from '../../utils/productionTracking';
import { ProductionTrackingPanel } from './ProductionTrackingPanel';
import { ProcessTimelineModal } from './ProcessTimelineModal';
import { SplitModal } from './SplitModal';
import { RotateCcw, Search } from 'lucide-react';

function getLiveCalendarTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const ProductionTrackingWorkspace: React.FC = () => {
  const {
    plans,
    factories,
    units,
    lines,
    buyers,
    styles,
    operationBulletins,
    productionCompletionCriteria,
    updateProductionCompletionCriteria,
    openOperationBulletinForStyle,
    recordStageProduction,
    dailyPlansByCard,
    accessRole
  } = useApp();

  const isAdmin = accessRole === 'Admin';
  const canRecordProduction = accessRole === 'Admin' || accessRole === 'Data Recorder';

  const [todayStr, setTodayStr] = useState<string>(() => getLiveCalendarTodayStr());
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = getLiveCalendarTodayStr();
      setTodayStr(prev => (prev !== current ? current : prev));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('all');
  const [selectedSectionFilter, setSelectedSectionFilter] = useState<string>('all');
  const [selectedLineFilter, setSelectedLineFilter] = useState<string>('all');
  const [buyerFilter, setBuyerFilter] = useState<string>('all');
  const [styleFilter, setStyleFilter] = useState<string>('all');
  const [obFilter, setObFilter] = useState<'all' | 'available' | 'pending'>('all');
  const [cuttingStatusFilter, setCuttingStatusFilter] = useState<string>('all');
  const [sewingStatusFilter, setSewingStatusFilter] = useState<string>('all');
  const [boardViewMode, setBoardViewMode] = useState<'active' | 'completed' | 'all'>('active');

  // Modals
  const [timelineCard, setTimelineCard] = useState<PlanCard | null>(null);
  const [splitCard, setSplitCard] = useState<PlanCard | null>(null);
  const [isSplitModalOpen, setIsSplitModalOpen] = useState<boolean>(false);

  const factoryMap = useMemo(() => new Map(factories.map(f => [f.id, f])), [factories]);
  const lineMap = useMemo(() => new Map(lines.map(l => [l.id, l])), [lines]);

  const filterableUnits = useMemo(
    () => factories.filter(f => !f.isBulkCapacityOnly),
    [factories]
  );

  const availableSections = useMemo(() => {
    if (selectedUnitFilter === 'all') {
      const validIds = new Set(filterableUnits.map(f => f.id));
      return units.filter(u => validIds.has(u.factoryId));
    }
    return units.filter(u => u.factoryId === selectedUnitFilter);
  }, [units, filterableUnits, selectedUnitFilter]);

  const availableLines = useMemo(() => {
    return lines.filter(l => {
      const lFactoryId = l.factoryId || l.plantId;
      const lUnitId = l.unitId || l.floorId;
      if (selectedUnitFilter !== 'all' && lFactoryId !== selectedUnitFilter) return false;
      if (selectedSectionFilter !== 'all' && lUnitId !== selectedSectionFilter) return false;
      return true;
    });
  }, [lines, selectedUnitFilter, selectedSectionFilter]);

  const availableStyleOptions = useMemo(() => {
    const set = new Set<string>();
    plans.forEach(p => {
      if (p.style) set.add(p.style);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [plans]);

  const allSnapshots = useMemo<OrderProductionSnapshot[]>(() => {
    return plans.map(card =>
      computeOrderProductionSnapshot({
        card,
        line: card.lineId ? lineMap.get(card.lineId) || null : null,
        processPlans: dailyPlansByCard[card.id],
        bulletins: operationBulletins,
        styles,
        criteria: productionCompletionCriteria,
        todayStr
      })
    );
  }, [
    plans,
    lineMap,
    dailyPlansByCard,
    operationBulletins,
    styles,
    productionCompletionCriteria,
    todayStr
  ]);

  const scopedSnapshots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSnapshots.filter(snap => {
      const card = snap.card;
      const line = snap.line;

      if (selectedUnitFilter !== 'all') {
        const lFactoryId = line?.factoryId || line?.plantId;
        if (lFactoryId !== selectedUnitFilter) return false;
      }
      if (selectedSectionFilter !== 'all') {
        const lUnitId = line?.unitId || line?.floorId;
        if (lUnitId !== selectedSectionFilter) return false;
      }
      if (selectedLineFilter !== 'all' && card.lineId !== selectedLineFilter) return false;
      if (buyerFilter !== 'all' && card.buyer !== buyerFilter) return false;
      if (styleFilter !== 'all' && card.style !== styleFilter) return false;
      if (obFilter === 'available' && !snap.ob.available) return false;
      if (obFilter === 'pending' && snap.ob.available) return false;
      if (cuttingStatusFilter !== 'all' && snap.cutting.status !== cuttingStatusFilter) return false;
      if (sewingStatusFilter !== 'all' && snap.sewing.status !== sewingStatusFilter) return false;

      if (q) {
        const erpStr = (card.erpNos || []).join(' ').toLowerCase();
        const hay = `${card.poNumber} ${erpStr} ${card.style} ${card.buyer} ${card.item || ''} ${card.color} ${snap.sewing.lineNo}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    allSnapshots,
    searchQuery,
    selectedUnitFilter,
    selectedSectionFilter,
    selectedLineFilter,
    buyerFilter,
    styleFilter,
    obFilter,
    cuttingStatusFilter,
    sewingStatusFilter
  ]);

  const activeOrderSnapshots = useMemo(
    () => scopedSnapshots.filter(s => !s.isProductionCompleted),
    [scopedSnapshots]
  );

  const completedOrderSnapshots = useMemo(
    () => scopedSnapshots.filter(s => s.isProductionCompleted),
    [scopedSnapshots]
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedUnitFilter !== 'all' ||
    selectedSectionFilter !== 'all' ||
    selectedLineFilter !== 'all' ||
    buyerFilter !== 'all' ||
    styleFilter !== 'all' ||
    obFilter !== 'all' ||
    cuttingStatusFilter !== 'all' ||
    sewingStatusFilter !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedUnitFilter('all');
    setSelectedSectionFilter('all');
    setSelectedLineFilter('all');
    setBuyerFilter('all');
    setStyleFilter('all');
    setObFilter('all');
    setCuttingStatusFilter('all');
    setSewingStatusFilter('all');
  };

  return (
    <div className="w-full flex flex-col gap-3 px-4 py-3 bg-[var(--color-bg)] min-h-[calc(100vh-92px)] transition-colors">
      {/* Unified Filter Bar */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] px-3 py-2.5 text-xs shadow-sm transition-colors">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search ERP, PO, style, buyer, line..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] text-[11px] focus:outline-none focus:border-sky-500"
            />
          </div>

          <select
            value={selectedUnitFilter}
            onChange={e => {
              setSelectedUnitFilter(e.target.value);
              setSelectedSectionFilter('all');
              setSelectedLineFilter('all');
            }}
            className="px-2 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
          >
            <option value="all">Unit: All Units</option>
            {filterableUnits.map(f => (
              <option key={f.id} value={f.id}>
                Unit: {f.name}
              </option>
            ))}
          </select>

          <select
            value={selectedSectionFilter}
            onChange={e => {
              setSelectedSectionFilter(e.target.value);
              setSelectedLineFilter('all');
            }}
            className="px-2 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
          >
            <option value="all">Section: All Sections</option>
            {availableSections.map(u => {
              const facName = factoryMap.get(u.factoryId)?.name;
              return (
                <option key={u.id} value={u.id}>
                  Section: {selectedUnitFilter === 'all' && facName ? `${facName} · ${u.name}` : u.name}
                </option>
              );
            })}
          </select>

          <select
            value={selectedLineFilter}
            onChange={e => setSelectedLineFilter(e.target.value)}
            className="px-2 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
          >
            <option value="all">Line: All Lines</option>
            {availableLines.map(l => (
              <option key={l.id} value={l.id}>
                Line {l.lineNo}
              </option>
            ))}
          </select>

          <select
            value={buyerFilter}
            onChange={e => setBuyerFilter(e.target.value)}
            className="px-2 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
          >
            <option value="all">Buyer: All</option>
            {buyers.map(b => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={styleFilter}
            onChange={e => setStyleFilter(e.target.value)}
            className="px-2 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
          >
            <option value="all">Style: All</option>
            {availableStyleOptions.map(s => (
              <option key={s} value={s}>
                Style: {s}
              </option>
            ))}
          </select>

          <select
            value={obFilter}
            onChange={e => setObFilter(e.target.value as 'all' | 'available' | 'pending')}
            className="px-2 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
          >
            <option value="all">OB: All</option>
            <option value="available">OB Available</option>
            <option value="pending">OB Pending</option>
          </select>

          <select
            value={cuttingStatusFilter}
            onChange={e => setCuttingStatusFilter(e.target.value)}
            className="px-2 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
          >
            <option value="all">Cutting: All</option>
            <option value="Not Started">Cutting: Not Started</option>
            <option value="In Progress">Cutting: In Progress</option>
            <option value="Partially Completed">Cutting: Partially Completed</option>
            <option value="Completed">Cutting: Completed</option>
          </select>

          <select
            value={sewingStatusFilter}
            onChange={e => setSewingStatusFilter(e.target.value)}
            className="px-2 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
          >
            <option value="all">Sewing: All</option>
            <option value="Not Started">Sewing: Not Started</option>
            <option value="In Progress">Sewing: In Progress</option>
            <option value="Partially Completed">Sewing: Partially Completed</option>
            <option value="Completed">Sewing: Completed</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Production Status & Operation Bulletin Monitor */}
      <ProductionTrackingPanel
        activeSnapshots={activeOrderSnapshots}
        completedSnapshots={completedOrderSnapshots}
        allScopeSnapshots={scopedSnapshots}
        boardViewMode={boardViewMode}
        onChangeBoardViewMode={setBoardViewMode}
        completionCriteria={productionCompletionCriteria}
        onUpdateCompletionCriteria={updateProductionCompletionCriteria}
        canRecordProduction={canRecordProduction}
        canConfigureCriteria={isAdmin}
        todayStr={todayStr}
        onOpenBulletin={snap =>
          openOperationBulletinForStyle(snap.card.style, {
            bulletinId: snap.ob.bulletinId,
            styleId: snap.styleId,
            buyer: snap.card.buyer,
            orderQty: snap.card.orderQty,
            productType: snap.card.item || snap.card.category
          })
        }
        onOpenFrpTimeline={card => setTimelineCard(card)}
        onRecordStageProduction={recordStageProduction}
      />

      {/* FRP Timeline & Split Modals */}
      <ProcessTimelineModal
        isOpen={Boolean(timelineCard)}
        onClose={() => setTimelineCard(null)}
        card={timelineCard}
        onOpenSplit={c => {
          setTimelineCard(null);
          setSplitCard(c);
          setIsSplitModalOpen(true);
        }}
      />

      <SplitModal
        isOpen={isSplitModalOpen}
        onClose={() => setIsSplitModalOpen(false)}
        card={splitCard}
        lines={lines}
      />
    </div>
  );
};
