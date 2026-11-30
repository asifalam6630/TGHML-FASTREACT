import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  TimeScale,
  CardColorMode,
  PlanCard,
  ProcessKey,
  ProcessRoute
} from '../../types';
import {
  OVERRIDE_REASONS,
  addCalendarDays,
  countWorkingDays,
  formatDisplayShort,
  formatLacCrore,
  getDayOfWeekUtc,
  isWorkingDay,
  shiftWorkingDays
} from '../../utils/planningEngine';
import {
  Search,
  Zap,
  RotateCcw,
  Scissors,
  CheckCircle2,
  GripVertical,
  LayoutGrid,
  Info,
  AlertTriangle,
  Layers,
  ShieldAlert
} from 'lucide-react';
import { SplitModal } from './SplitModal';
import { ProposalModal } from './ProposalModal';
import { KpiDrillDownModal } from './KpiDrillDownModal';
import { ProcessTimelineModal } from './ProcessTimelineModal';
import {
  OrderProductionSnapshot,
  computeOrderProductionSnapshot
} from '../../utils/productionTracking';

type BoardProcessFilter = 'SEW' | 'FAB' | 'CUT' | 'PRINT' | 'EMB' | 'FIN' | 'ALL';

function getLiveCalendarTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const MONTH_NAMES_FULL = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'
];
const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PROCESS_FILTER_LABELS: Record<BoardProcessFilter, string> = {
  SEW: 'Sewing (Anchor)',
  FAB: 'Finish Fabric Delv',
  CUT: 'Cutting',
  PRINT: 'Printing',
  EMB: 'Embroidery',
  FIN: 'Finishing',
  ALL: 'All Processes (Strip)'
};

const LINE_CHART_COLORS = [
  '#60a5fa', '#2dd4bf', '#fb923c', '#a78bfa', '#f472b6',
  '#84cc16', '#38bdf8', '#facc15', '#818cf8', '#14b8a6',
  '#f87171', '#34d399', '#c084fc', '#fbbf24', '#22d3ee'
];

function formatShortDateUtc(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateStr;
  const [, m, d] = parts;
  return `${String(d).padStart(2, '0')} ${MONTH_NAMES_SHORT[m - 1] || ''}`;
}

function formatFullDateUtc(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateStr;
  const [y, m, d] = parts;
  return `${String(d).padStart(2, '0')}-${MONTH_NAMES_SHORT[m - 1] || ''}-${y}`;
}

function getIsoWeekNumberUtc(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function getMonthEndDateUtc(year: number, month1To12: number): string {
  const last = new Date(Date.UTC(year, month1To12, 0));
  const y = last.getUTCFullYear();
  const m = String(last.getUTCMonth() + 1).padStart(2, '0');
  const d = String(last.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hasCardManualOverrides(card: PlanCard): boolean {
  const cellCount = card.overrides ? Object.keys(card.overrides).length : 0;
  const startCount = card.processStartOverrides ? Object.keys(card.processStartOverrides).length : 0;
  return cellCount > 0 || startCount > 0;
}

function getRouteBadgeClass(route?: ProcessRoute): string {
  if (!route || route === 'Solid') {
    return 'bg-sky-500/20 border-sky-400/50 text-sky-200';
  }
  return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
}

function getProcessKeysForFilter(filter: BoardProcessFilter): ProcessKey[] {
  if (filter === 'FAB') return ['FAB_SOLID', 'FAB_PE'];
  if (filter === 'CUT') return ['CUT_SOLID', 'CUT_PE'];
  if (filter === 'PRINT') return ['PRINT'];
  if (filter === 'EMB') return ['EMB'];
  if (filter === 'FIN') return ['FIN'];
  return ['SEW'];
}

export const PlanningBoard: React.FC = () => {
  const {
    plans,
    factories,
    units,
    lines,
    buyers,
    styles,
    operationBulletins,
    productionCompletionCriteria,
    openOperationBulletinForStyle,
    conflicts,
    exceptions,
    dailyPlansByCard,
    calendarContext,
    accessRole,
    autoResolveCapacity,
    undoAutoResolve,
    lastAutoResolveProposal,
    lastPlanToast,
    undoAutoPlan,
    dismissPlanToast,
    reassignPlanLineDate,
    resetLineToAuto,
    setActiveTab
  } = useApp();

  const isAdmin = accessRole === 'Admin';

  // Time Scales & Zoom (default 92px to match design)
  const [timeScale, setTimeScale] = useState<TimeScale>('weekly');
  const [dayPx, setDayPx] = useState<number>(92);
  const [trackView, setTrackView] = useState<'multiple' | 'single'>('multiple');

  // Dynamic Today synced to live system calendar (auto-updates across midnight)
  const [todayStr, setTodayStr] = useState<string>(() => getLiveCalendarTodayStr());
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = getLiveCalendarTodayStr();
      setTodayStr(prev => (prev !== current ? current : prev));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Date Range Filter (defaults timeline to Nov 01 -> Dec 05 so Nov-26 plans & upstream FRP show clearly)
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Collapsible Filter Bar
  const [showFilters, setShowFilters] = useState<boolean>(true);
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('all');
  const [selectedSectionFilter, setSelectedSectionFilter] = useState<string>('all');
  const [selectedLineFilter, setSelectedLineFilter] = useState<string>('all');
  const [runStatusFilter, setRunStatusFilter] = useState<string>('all');
  const [boardViewMode, setBoardViewMode] = useState<'active' | 'completed' | 'all'>('active');
  const [processFilter, setProcessFilter] = useState<BoardProcessFilter>('SEW');
  const [colorMode, setColorMode] = useState<CardColorMode>('style_buyer_change');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals state
  const [timelineCard, setTimelineCard] = useState<PlanCard | null>(null);
  const [splitCard, setSplitCard] = useState<PlanCard | null>(null);
  const [isSplitModalOpen, setIsSplitModalOpen] = useState<boolean>(false);
  const [isProposalModalOpen, setIsProposalModalOpen] = useState<boolean>(false);
  const [activeKpiModal, setActiveKpiModal] = useState<{ title: string; metric: string; cards: PlanCard[] } | null>(null);

  // Move Modal & Drag-and-Drop Reason Confirmation state
  const [moveCard, setMoveCard] = useState<PlanCard | null>(null);
  const [targetMoveLineId, setTargetMoveLineId] = useState<string>('');
  const [targetMoveStartDate, setTargetMoveStartDate] = useState<string>('');
  const [moveReason, setMoveReason] = useState<string>(OVERRIDE_REASONS[0]);

  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dragOverCell, setDragOverCell] = useState<{ lineId: string; dateStr: string } | null>(null);
  const [pendingDrop, setPendingDrop] = useState<{
    card: PlanCard;
    lineId: string;
    dateStr: string;
    reason: string;
  } | null>(null);

  // Inline confirm state for Reset Line to Auto
  const [confirmResetLineId, setConfirmResetLineId] = useState<string | null>(null);

  // Floating Hover Card Tooltip State
  const [hoveredCardInfo, setHoveredCardInfo] = useState<{
    card: PlanCard;
    lineNo: string;
    displayStart: string;
    displayEnd: string;
    workingDays: number;
    x: number;
    y: number;
  } | null>(null);

  // Hover Tooltip State for Bar Chart & Heatmap
  const [hoveredChartDay, setHoveredChartDay] = useState<{
    dateStr: string;
    totalPcs: number;
    breakdown: { lineNo: string; pcs: number; color: string }[];
  } | null>(null);

  const [hoveredHeatmapCell, setHoveredHeatmapCell] = useState<{
    lineNo: string;
    dateStr: string;
    eff: number;
    pcs: number;
    poNumber?: string;
  } | null>(null);

  // Undo Toast state (for finite capacity auto-resolve)
  const [showUndoToast, setShowUndoToast] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [ganttViewportHeight, setGanttViewportHeight] = useState<number>(600);
  const [ganttViewportWidth, setGanttViewportWidth] = useState<number>(1280);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      if (el.clientHeight > 0) setGanttViewportHeight(el.clientHeight);
      if (el.clientWidth > 0) setGanttViewportWidth(el.clientWidth);
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateSize());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Dynamic current year & month derived from live todayStr
  const currentYear = Number(todayStr.slice(0, 4)) || new Date().getFullYear();
  const currentMonth = Number(todayStr.slice(5, 7)) || (new Date().getMonth() + 1);
  const currentMonthKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
  const currentMonthStart = `${currentMonthKey}-01`;

  const pendingScrollTargetRef = useRef<{
    type: 'current_month' | 'today' | 'month';
    monthKey?: string;
    smooth: boolean;
  } | null>({ type: 'current_month', smooth: false });

  const getScaleDayPx = (scale: TimeScale, monthWorkingDayCount = 26): number => {
    const usableTimelineWidth = Math.max(600, ganttViewportWidth - 240);
    if (scale === 'monthly') {
      return Math.max(38, Math.min(62, Math.floor(usableTimelineWidth / Math.max(20, monthWorkingDayCount))));
    }
    if (scale === 'weekly') {
      return Math.max(80, Math.min(110, Math.floor(usableTimelineWidth / 12)));
    }
    return Math.max(126, Math.min(165, Math.floor(usableTimelineWidth / 7)));
  };

  const handleResetView = () => {
    setTimeScale('weekly');
    setDayPx(getScaleDayPx('weekly'));
    setTrackView('multiple');
    setFromDate('');
    setToDate('');
    setSelectedUnitFilter('all');
    setSelectedSectionFilter('all');
    setSelectedLineFilter('all');
    setRunStatusFilter('all');
    setBoardViewMode('active');
    setProcessFilter('SEW');
    setColorMode('style_buyer_change');
    setSearchQuery('');
    pendingScrollTargetRef.current = { type: 'current_month', smooth: true };
  };

  const handleTimeScaleChange = (scale: TimeScale) => {
    setTimeScale(scale);
    const currentMonthDays = timelineDays.filter(d => d.monthKey === currentMonthKey).length || 26;
    setDayPx(getScaleDayPx(scale, currentMonthDays));
    if (!fromDate && !toDate) {
      pendingScrollTargetRef.current = { type: 'current_month', smooth: true };
    }
  };

  const handleSetToday = () => {
    const liveToday = getLiveCalendarTodayStr();
    setTodayStr(liveToday);
    const isCoveredByCustomRange =
      (!fromDate || liveToday >= fromDate) && (!toDate || liveToday <= toDate);
    if (isCoveredByCustomRange && scrollContainerRef.current) {
      const idx = timelineDays.findIndex(d => d.dateStr >= liveToday);
      const targetLeft = idx >= 0 ? Math.max(0, idx * dayPx - dayPx * 2) : 0;
      scrollContainerRef.current.scrollTo({ left: targetLeft, behavior: 'smooth' });
    } else {
      pendingScrollTargetRef.current = { type: 'today', smooth: true };
      setFromDate('');
      setToDate('');
    }
  };

  const handleZoomIn = () => setDayPx(prev => Math.min(200, prev + 12));
  const handleZoomOut = () => setDayPx(prev => Math.max(36, prev - 12));

  const handleAutoResolveClick = () => {
    if (!isAdmin) return;
    autoResolveCapacity();
    setIsProposalModalOpen(true);
    setShowUndoToast(true);
  };

  // Allocated plans only on Gantt board (unallocated orders stay in Order Database / Line Allocation pool)
  const allocatedPlans = useMemo(
    () => plans.filter(p => Boolean(p.lineId)),
    [plans]
  );

  // Lookup maps & cascading Unit -> Section -> Line options
  const factoryMap = useMemo(
    () => new Map(factories.map(f => [f.id, f])),
    [factories]
  );

  const filterableUnits = useMemo(
    () =>
      factories.filter(
        f => !f.isBulkCapacityOnly || lines.some(l => (l.factoryId || l.plantId) === f.id)
      ),
    [factories, lines]
  );

  const availableSections = useMemo(() => {
    const scoped = units.filter(
      u => selectedUnitFilter === 'all' || u.factoryId === selectedUnitFilter
    );
    return scoped.filter(u =>
      lines.some(
        l =>
          (l.unitId || l.floorId) === u.id &&
          (selectedUnitFilter === 'all' || (l.factoryId || l.plantId) === selectedUnitFilter)
      )
    );
  }, [units, lines, selectedUnitFilter]);

  const availableLinesForSelect = useMemo(() => {
    return lines.filter(l => {
      if (selectedUnitFilter !== 'all' && (l.factoryId || l.plantId) !== selectedUnitFilter) {
        return false;
      }
      if (selectedSectionFilter !== 'all' && (l.unitId || l.floorId) !== selectedSectionFilter) {
        return false;
      }
      return true;
    });
  }, [lines, selectedUnitFilter, selectedSectionFilter]);

  // Filtered Lines & Cards
  const filteredLines = useMemo(() => {
    if (selectedLineFilter === 'all') return availableLinesForSelect;
    return availableLinesForSelect.filter(l => l.id === selectedLineFilter);
  }, [availableLinesForSelect, selectedLineFilter]);

  // Adaptive compact row height scaled to the number of lines shown in one display
  const rowMetrics = useMemo(() => {
    const headerHeightPx = 50;
    const usableHeight = Math.max(300, ganttViewportHeight - headerHeightPx);
    const visibleLineCount = Math.max(1, filteredLines.length);
    const idealRowPx = Math.floor(usableHeight / visibleLineCount);
    const singleLaneRowPx = Math.max(40, Math.min(54, idealRowPx));
    const topOffsetPx = 3;
    const laneGapPx = 3;
    const cardHeightPx = singleLaneRowPx - topOffsetPx * 2;
    const laneStepPx = cardHeightPx + laneGapPx;
    return { singleLaneRowPx, topOffsetPx, laneGapPx, cardHeightPx, laneStepPx };
  }, [ganttViewportHeight, filteredLines.length]);

  const filteredLineIdSet = useMemo(
    () => new Set(filteredLines.map(l => l.id)),
    [filteredLines]
  );

  const lineMapById = useMemo(
    () => new Map(lines.map(l => [l.id, l])),
    [lines]
  );

  // Real-Time OB & Production Lifecycle Snapshots for every allocated order
  const orderSnapshotsById = useMemo(() => {
    const map = new Map<string, OrderProductionSnapshot>();
    allocatedPlans.forEach(card => {
      const snap = computeOrderProductionSnapshot({
        card,
        line: lineMapById.get(card.lineId) || null,
        processPlans: dailyPlansByCard[card.id],
        bulletins: operationBulletins,
        styles,
        criteria: productionCompletionCriteria,
        todayStr
      });
      map.set(card.id, snap);
    });
    return map;
  }, [
    allocatedPlans,
    lineMapById,
    dailyPlansByCard,
    operationBulletins,
    styles,
    productionCompletionCriteria,
    todayStr
  ]);

  // Base filtered snapshots (applies Unit/Section/Line, Buyer, Style, OB, Cutting, Sewing, Status, Search — before Active vs Completed split)
  const scopedSnapshots = useMemo(() => {
    const hasLineScopeFilter =
      selectedUnitFilter !== 'all' ||
      selectedSectionFilter !== 'all' ||
      selectedLineFilter !== 'all';

    const list: OrderProductionSnapshot[] = [];
    allocatedPlans.forEach(p => {
      if (hasLineScopeFilter && !filteredLineIdSet.has(p.lineId)) return;
      if (runStatusFilter !== 'all' && p.runStatus !== runStatusFilter) return;

      const snap = orderSnapshotsById.get(p.id);
      if (!snap) return;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchPo = p.poNumber.toLowerCase().includes(q);
        const matchErp = (p.erpNos || []).some(e => e.toLowerCase().includes(q));
        const matchStyle = p.style.toLowerCase().includes(q);
        const matchBuyer = p.buyer.toLowerCase().includes(q);
        const matchColor = p.color.toLowerCase().includes(q);
        const matchItem = (p.item || p.category || '').toLowerCase().includes(q);
        if (!matchPo && !matchErp && !matchStyle && !matchBuyer && !matchColor && !matchItem) return;
      }

      list.push(snap);
    });
    return list;
  }, [
    allocatedPlans,
    selectedUnitFilter,
    selectedSectionFilter,
    selectedLineFilter,
    filteredLineIdSet,
    runStatusFilter,
    orderSnapshotsById,
    searchQuery
  ]);

  const activeOrderSnapshots = useMemo(
    () => scopedSnapshots.filter(s => !s.isProductionCompleted),
    [scopedSnapshots]
  );

  const completedOrderSnapshots = useMemo(
    () => scopedSnapshots.filter(s => s.isProductionCompleted),
    [scopedSnapshots]
  );

  // Active Planning Board removes Production Completed orders by default (kept safely in Completed History)
  const filteredPlans = useMemo(() => {
    if (boardViewMode === 'completed') {
      return completedOrderSnapshots.map(s => s.card);
    }
    if (boardViewMode === 'all') {
      return scopedSnapshots.map(s => s.card);
    }
    return activeOrderSnapshots.map(s => s.card);
  }, [boardViewMode, activeOrderSnapshots, completedOrderSnapshots, scopedSnapshots]);

  // Auto-set full-year(s) calendar bounds covering all 12 months of currentYear (+ adjacent plan years / next year in Q4)
  const autoCalendarBounds = useMemo(() => {
    let minYear = currentYear;
    let maxYear = currentMonth >= 10 ? currentYear + 1 : currentYear;

    allocatedPlans.forEach(p => {
      const sy = Number((p.startDate || '').slice(0, 4));
      const ey = Number((p.endDate || '').slice(0, 4));
      if (sy >= currentYear - 1 && sy <= currentYear + 2) {
        if (sy < minYear) minYear = sy;
      }
      if (ey >= currentYear - 1 && ey <= currentYear + 2) {
        if (ey > maxYear) maxYear = ey;
      }
    });

    return {
      minYear,
      maxYear,
      startStr: `${minYear}-01-01`,
      endStr: `${maxYear}-12-31`
    };
  }, [currentYear, currentMonth, allocatedPlans]);

  // Generate Working Days Columns dynamically across the auto-set calendar year(s)
  const timelineDays = useMemo(() => {
    const dayList: {
      dateStr: string;
      dayNum: string;
      dayOfWeek: string;
      monthKey: string;
      monthShort: string;
      monthLabel: string;
      year: number;
      weekNo: number;
      isWeekStart: boolean;
      isMonthFirstWorkingDay: boolean;
      isCurrentMonth: boolean;
      isToday: boolean;
      isSaturday: boolean;
    }[] = [];

    const startStr = fromDate || autoCalendarBounds.startStr;
    const endStr = toDate || autoCalendarBounds.endStr;
    if (startStr > endStr) return dayList;

    let cursor = startStr;
    let guard = 0;
    let prevMonthKey = '';
    let prevWeekNo = -1;
    while (cursor <= endStr && guard < 2000) {
      guard++;
      if (isWorkingDay(cursor, calendarContext)) {
        const [y, m, d] = cursor.split('-').map(Number);
        const dow = getDayOfWeekUtc(cursor);
        const monthKey = `${y}-${String(m).padStart(2, '0')}`;
        const weekNo = getIsoWeekNumberUtc(cursor);
        const isMonthFirstWorkingDay = monthKey !== prevMonthKey;
        const isWeekStart = weekNo !== prevWeekNo || dow === 6;
        dayList.push({
          dateStr: cursor,
          dayNum: String(d).padStart(2, '0'),
          dayOfWeek: WEEKDAY_NAMES_SHORT[dow] || '',
          monthKey,
          monthShort: MONTH_NAMES_SHORT[m - 1] || '',
          monthLabel: `${MONTH_NAMES_FULL[m - 1] || ''} ${y}`,
          year: y,
          weekNo,
          isWeekStart,
          isMonthFirstWorkingDay,
          isCurrentMonth: monthKey === currentMonthKey,
          isToday: cursor === todayStr,
          isSaturday: dow === 6
        });
        prevMonthKey = monthKey;
        prevWeekNo = weekNo;
      }
      cursor = addCalendarDays(cursor, 1);
    }
    return dayList;
  }, [fromDate, toDate, autoCalendarBounds, calendarContext, todayStr, currentMonthKey]);

  // Keep front view anchored to the current month (or Today / selected month) automatically
  useEffect(() => {
    const target = pendingScrollTargetRef.current;
    if (!target || !scrollContainerRef.current || timelineDays.length === 0) return;
    pendingScrollTargetRef.current = null;

    let targetIdx = 0;
    let leadOffset = 0;
    if (target.type === 'current_month') {
      const idx = timelineDays.findIndex(d => d.monthKey >= currentMonthKey);
      targetIdx = idx >= 0 ? idx : 0;
    } else if (target.type === 'month' && target.monthKey) {
      const idx = timelineDays.findIndex(d => d.monthKey === target.monthKey);
      targetIdx = idx >= 0 ? idx : 0;
    } else if (target.type === 'today') {
      const idx = timelineDays.findIndex(d => d.dateStr >= todayStr);
      targetIdx = idx >= 0 ? idx : 0;
      leadOffset = dayPx * 2;
    }

    const targetLeft = Math.max(0, targetIdx * dayPx - leadOffset);
    scrollContainerRef.current.scrollTo({
      left: targetLeft,
      behavior: target.smooth ? 'smooth' : 'auto'
    });
  }, [timelineDays, dayPx, todayStr, currentMonthKey]);

  // When current month rolls over automatically, align front view to the new current month
  const lastAutoMonthKeyRef = useRef<string>(currentMonthKey);
  useEffect(() => {
    if (lastAutoMonthKeyRef.current !== currentMonthKey) {
      lastAutoMonthKeyRef.current = currentMonthKey;
      if (!fromDate && !toDate) {
        pendingScrollTargetRef.current = { type: 'current_month', smooth: true };
      }
    }
  }, [currentMonthKey, fromDate, toDate]);

  // Group timeline working days into contiguous Month & Year header bands
  const timelineMonths = useMemo(() => {
    const groups: {
      key: string;
      label: string;
      year: number;
      count: number;
      startIdx: number;
      isCurrentMonth: boolean;
    }[] = [];
    timelineDays.forEach((day, idx) => {
      const last = groups[groups.length - 1];
      if (last && last.key === day.monthKey) {
        last.count += 1;
      } else {
        groups.push({
          key: day.monthKey,
          label: day.monthLabel,
          year: day.year,
          count: 1,
          startIdx: idx,
          isCurrentMonth: day.monthKey === currentMonthKey
        });
      }
    });
    return groups;
  }, [timelineDays, currentMonthKey]);

  // Dynamic 3-Month Horizon starting from Current Month for Daily Output & Heatmap Matrix (UTC-safe)
  const analyticsDays = useMemo(() => {
    const days: { dateStr: string; shortLabel: string; isToday: boolean }[] = [];
    const endMonthOffset = currentMonth + 2; // current month + next 2 months
    const endYear = currentYear + Math.floor((endMonthOffset - 1) / 12);
    const endMonth = ((endMonthOffset - 1) % 12) + 1;

    let cursor = fromDate || currentMonthStart;
    const endStr = toDate || getMonthEndDateUtc(endYear, endMonth);
    let guard = 0;

    while (cursor <= endStr && guard < 200) {
      guard++;
      if (isWorkingDay(cursor, calendarContext)) {
        days.push({
          dateStr: cursor,
          shortLabel: formatShortDateUtc(cursor),
          isToday: cursor === todayStr
        });
      }
      cursor = addCalendarDays(cursor, 1);
    }
    return days;
  }, [calendarContext, todayStr, currentYear, currentMonth, currentMonthStart, fromDate, toDate]);

  // Helper: get displayed start/end dates for a card based on the active Process dropdown
  const getProcessRange = (card: PlanCard): { startDate: string; endDate: string; totalQty: number; workingDays: number } | null => {
    const procMap = dailyPlansByCard[card.id];
    if (processFilter === 'SEW' || processFilter === 'ALL') {
      const sewEntries = procMap?.SEW || [];
      const start = sewEntries.length > 0 ? sewEntries[0].date : card.startDate;
      const end = sewEntries.length > 0 ? sewEntries[sewEntries.length - 1].date : card.endDate;
      const wDays = sewEntries.length > 0 ? sewEntries.length : countWorkingDays(start, end, calendarContext);
      return { startDate: start, endDate: end, totalQty: card.orderQty, workingDays: Math.max(1, wDays) };
    }

    if (!procMap) return null;
    const keys = getProcessKeysForFilter(processFilter);
    const matchingEntries = keys.flatMap(k => procMap[k] || []).filter(e => e.planQty > 0);
    if (matchingEntries.length === 0) return null;

    const sortedDates = matchingEntries.map(e => e.date).sort();
    const start = sortedDates[0];
    const end = sortedDates[sortedDates.length - 1];
    const totalQty = matchingEntries.reduce((s, e) => s + e.planQty, 0);
    return {
      startDate: start,
      endDate: end,
      totalQty,
      workingDays: Math.max(1, new Set(sortedDates).size)
    };
  };

  // Stacked Bar Chart Data across analyticsDays following Process dropdown (from dailyPlansByCard)
  const lineColorMap = useMemo(() => {
    const map = new Map<string, string>();
    lines.forEach((l, idx) => {
      map.set(l.id, LINE_CHART_COLORS[idx % LINE_CHART_COLORS.length]);
    });
    return map;
  }, [lines]);

  const activeChartLines = useMemo(() => {
    const activeIds = new Set(filteredPlans.map(p => p.lineId));
    return lines.filter(l => activeIds.has(l.id));
  }, [lines, filteredPlans]);

  const dailyStackedData = useMemo(() => {
    const procKeys = getProcessKeysForFilter(processFilter);
    // Pre-index line -> date -> pcs for O(1) lookup
    const lineDatePcs = new Map<string, Map<string, number>>();
    filteredPlans.forEach(card => {
      const procMap = dailyPlansByCard[card.id];
      if (!procMap) return;
      let dateMap = lineDatePcs.get(card.lineId);
      if (!dateMap) {
        dateMap = new Map<string, number>();
        lineDatePcs.set(card.lineId, dateMap);
      }
      procKeys.forEach(pk => {
        (procMap[pk] || []).forEach(entry => {
          dateMap!.set(entry.date, (dateMap!.get(entry.date) || 0) + entry.planQty);
        });
      });
    });

    let maxTotal = 1000;
    const rows = analyticsDays.map(day => {
      const segments: { lineId: string; lineNo: string; pcs: number; color: string }[] = [];
      let totalPcs = 0;

      activeChartLines.forEach(line => {
        const lineDayPcs = lineDatePcs.get(line.id)?.get(day.dateStr) || 0;
        if (lineDayPcs > 0) {
          segments.push({
            lineId: line.id,
            lineNo: line.lineNo,
            pcs: lineDayPcs,
            color: lineColorMap.get(line.id) || '#60a5fa'
          });
          totalPcs += lineDayPcs;
        }
      });

      if (totalPcs > maxTotal) maxTotal = totalPcs;

      return {
        dateStr: day.dateStr,
        shortLabel: day.shortLabel,
        isToday: day.isToday,
        totalPcs,
        segments
      };
    });

    const yAxisMax = Math.max(2000, Math.ceil(maxTotal / 1000) * 1000);
    return { rows, yAxisMax };
  }, [analyticsDays, activeChartLines, filteredPlans, dailyPlansByCard, processFilter, lineColorMap]);

  // Precompute Real Utilization Heatmap Index: lineId -> date -> { plannedMins, pcs, poNumber }
  const heatmapIndex = useMemo(() => {
    const idx = new Map<string, Map<string, { plannedMins: number; pcs: number; poNumber: string }>>();
    filteredPlans.forEach(card => {
      const sewEntries = dailyPlansByCard[card.id]?.SEW || [];
      let dMap = idx.get(card.lineId);
      if (!dMap) {
        dMap = new Map();
        idx.set(card.lineId, dMap);
      }
      sewEntries.forEach(entry => {
        const prev = dMap!.get(entry.date);
        const addedMins = entry.planQty * (card.smv || 0);
        if (prev) {
          prev.plannedMins += addedMins;
          prev.pcs += entry.planQty;
        } else {
          dMap!.set(entry.date, {
            plannedMins: addedMins,
            pcs: entry.planQty,
            poNumber: card.poNumber
          });
        }
      });
    });
    return idx;
  }, [filteredPlans, dailyPlansByCard]);

  // Helper: map a date range to column index coordinates
  const getRangePlacement = (startDate: string, endDate: string) => {
    if (timelineDays.length === 0) return null;
    const firstColDate = timelineDays[0].dateStr;
    const lastColDate = timelineDays[timelineDays.length - 1].dateStr;

    if (endDate < firstColDate || startDate > lastColDate) {
      return null;
    }

    let startIdx = timelineDays.findIndex(d => d.dateStr >= startDate);
    if (startIdx === -1) startIdx = 0;

    let endIdx = -1;
    for (let i = timelineDays.length - 1; i >= 0; i--) {
      if (timelineDays[i].dateStr <= endDate) {
        endIdx = i;
        break;
      }
    }
    if (endIdx === -1) endIdx = timelineDays.length - 1;
    if (endIdx < startIdx) endIdx = startIdx;

    const left = startIdx * dayPx + 2;
    const width = Math.max(dayPx - 4, (endIdx - startIdx + 1) * dayPx - 4);

    return { left, width, startIdx, endIdx };
  };

  // Dynamic Card Tinted Style
  const getCardTheme = (p: PlanCard, seqIndex: number): { card: string; badge: string; dot: string } => {
    if (colorMode === 'process_route') {
      const route = p.route || 'Solid';
      if (route === 'Solid') {
        return { card: 'bg-sky-950/85 border-sky-400/80', badge: 'bg-sky-500 text-slate-950', dot: 'bg-sky-400' };
      }
      if (route === 'Prt+Emb') {
        return { card: 'bg-emerald-950/85 border-lime-400/85', badge: 'bg-lime-400 text-slate-950', dot: 'bg-lime-400' };
      }
      return { card: 'bg-emerald-950/80 border-emerald-400/80', badge: 'bg-emerald-400 text-slate-950', dot: 'bg-emerald-400' };
    }
    if (colorMode === 'etd_risk') {
      const ship = p.shipDate || p.updatedEtd || p.etd;
      const isLate = Boolean(ship) && p.endDate > ship;
      return isLate
        ? { card: 'bg-rose-950/80 border-rose-500/80', badge: 'bg-rose-600 text-white', dot: 'bg-rose-400' }
        : { card: 'bg-emerald-950/75 border-emerald-500/75', badge: 'bg-emerald-600 text-white', dot: 'bg-emerald-400' };
    }
    if (colorMode === 'capacity') {
      const isConflicted = conflicts.some(c => c.conflictingCards.some(cc => cc.id === p.id));
      return isConflicted
        ? { card: 'bg-rose-950/80 border-rose-500 ring-1 ring-rose-400/70', badge: 'bg-rose-600 text-white', dot: 'bg-rose-400' }
        : { card: 'bg-blue-950/75 border-blue-500/75', badge: 'bg-blue-600 text-white', dot: 'bg-emerald-400' };
    }
    if (colorMode === 'ob_covered_status') {
      const ob = orderSnapshotsById.get(p.id)?.ob;
      if (ob?.available) {
        if (ob.status === 'Approved' || ob.status === 'Locked') {
          return { card: 'bg-emerald-950/85 border-emerald-500/80', badge: 'bg-emerald-600 text-white', dot: 'bg-emerald-400' };
        }
        return { card: 'bg-teal-950/85 border-teal-400/80', badge: 'bg-teal-500 text-slate-950', dot: 'bg-teal-400' };
      }
      return { card: 'bg-amber-950/80 border-amber-500/80', badge: 'bg-amber-500 text-slate-950', dot: 'bg-amber-400' };
    }
    if (colorMode === 'present_status') {
      if (p.presentStatus === 'Sewing') return { card: 'bg-emerald-950/75 border-emerald-500/75', badge: 'bg-emerald-600 text-white', dot: 'bg-emerald-400' };
      if (p.presentStatus === 'Cutting') return { card: 'bg-blue-950/75 border-blue-500/75', badge: 'bg-blue-600 text-white', dot: 'bg-sky-400' };
      if (p.presentStatus === 'Shipped') return { card: 'bg-slate-800/85 border-slate-500/75', badge: 'bg-slate-600 text-white', dot: 'bg-slate-400' };
      return { card: 'bg-amber-950/75 border-amber-500/75', badge: 'bg-amber-600 text-white', dot: 'bg-amber-400' };
    }

    if (seqIndex % 3 === 1) {
      return { card: 'bg-[#101c33]/95 border-[#4b83f2]', badge: 'bg-[#4f86f7] text-white', dot: 'bg-rose-500' };
    }
    if (seqIndex % 3 === 2) {
      return { card: 'bg-[#0b2320]/95 border-[#22c58b]', badge: 'bg-[#22c58b] text-slate-950', dot: 'bg-rose-500' };
    }
    return { card: 'bg-[#221914]/95 border-[#d97b38]', badge: 'bg-[#f28c45] text-slate-950', dot: 'bg-rose-500' };
  };

  // Calculations for 6 existing KPIs + 3 new FRP operational KPIs
  const totalPlannedPos = filteredPlans.length;
  const totalOrderQty = filteredPlans.reduce((acc, p) => acc + p.orderQty, 0);
  const totalSewnQty = filteredPlans.reduce((acc, p) => acc + p.sewnQty, 0);
  const totalSewBal = Math.max(0, totalOrderQty - totalSewnQty);
  const totalFobValue = filteredPlans.reduce((acc, p) => acc + p.orderQty * p.fob, 0);
  const totalCmTkValue = filteredPlans.reduce(
    (acc, p) => acc + p.orderQty * (p.cmPerPc ?? Math.round(p.cm * 120)),
    0
  );
  const sewnCompletionPct = totalOrderQty > 0 ? ((totalSewnQty / totalOrderQty) * 100).toFixed(1) : '0.0';
  const lateEtdCards = useMemo(() => {
    return filteredPlans.filter(p => {
      const ship = p.shipDate || p.updatedEtd || p.etd;
      return p.runStatus !== 'Finished' && Boolean(ship) && p.endDate > ship;
    });
  }, [filteredPlans]);

  // Next 3 working days from live todayStr for Fabric Needed & Cutting Due
  const next3WorkingDates = useMemo(() => {
    const dates = new Set<string>();
    const d0 = isWorkingDay(todayStr, calendarContext)
      ? todayStr
      : shiftWorkingDays(todayStr, 1, calendarContext);
    dates.add(d0);
    dates.add(shiftWorkingDays(d0, 1, calendarContext));
    dates.add(shiftWorkingDays(d0, 2, calendarContext));
    return dates;
  }, [calendarContext, todayStr]);

  const fabricNeeded3d = useMemo(() => {
    let pcs = 0;
    const matchedCards: PlanCard[] = [];
    filteredPlans.forEach(card => {
      const procMap = dailyPlansByCard[card.id];
      if (!procMap) return;
      const entries = [...(procMap.FAB_SOLID || []), ...(procMap.FAB_PE || [])];
      const cardSum = entries
        .filter(e => next3WorkingDates.has(e.date))
        .reduce((s, e) => s + e.planQty, 0);
      if (cardSum > 0) {
        pcs += cardSum;
        matchedCards.push(card);
      }
    });
    return { pcs, cards: matchedCards };
  }, [filteredPlans, dailyPlansByCard, next3WorkingDates]);

  const cuttingDue3d = useMemo(() => {
    let pcs = 0;
    const matchedCards: PlanCard[] = [];
    filteredPlans.forEach(card => {
      const procMap = dailyPlansByCard[card.id];
      if (!procMap) return;
      const entries = [...(procMap.CUT_SOLID || []), ...(procMap.CUT_PE || [])];
      const cardSum = entries
        .filter(e => next3WorkingDates.has(e.date))
        .reduce((s, e) => s + e.planQty, 0);
      if (cardSum > 0) {
        pcs += cardSum;
        matchedCards.push(card);
      }
    });
    return { pcs, cards: matchedCards };
  }, [filteredPlans, dailyPlansByCard, next3WorkingDates]);

  const exceptionCards = useMemo(() => {
    const idSet = new Set(exceptions.map(ex => ex.cardId).filter(Boolean));
    return plans.filter(p => idSet.has(p.id));
  }, [exceptions, plans]);

  const handleMoveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (moveCard && targetMoveLineId && targetMoveStartDate) {
      reassignPlanLineDate(moveCard.id, targetMoveLineId, targetMoveStartDate, undefined, moveReason);
      setMoveCard(null);
    }
  };

  const handleDragStart = (e: React.DragEvent, cardId: string) => {
    if (!isAdmin) return;
    setDraggedCardId(cardId);
    setHoveredCardInfo(null);
    e.dataTransfer.setData('text/plain', cardId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnCell = (e: React.DragEvent, lineId: string, dateStr: string) => {
    e.preventDefault();
    if (!isAdmin) {
      setDraggedCardId(null);
      setDragOverCell(null);
      return;
    }
    const cardId = e.dataTransfer.getData('text/plain') || draggedCardId;
    const card = plans.find(p => p.id === cardId);
    if (card && (card.lineId !== lineId || card.startDate !== dateStr)) {
      setPendingDrop({
        card,
        lineId,
        dateStr,
        reason: OVERRIDE_REASONS[0]
      });
    }
    setDraggedCardId(null);
    setDragOverCell(null);
  };

  const handleConfirmPendingDrop = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingDrop || !isAdmin) return;
    reassignPlanLineDate(
      pendingDrop.card.id,
      pendingDrop.lineId,
      pendingDrop.dateStr,
      undefined,
      pendingDrop.reason
    );
    setPendingDrop(null);
  };

  const getBuyerShort = (buyerName: string) => {
    const found = buyers.find(b => b.name === buyerName);
    if (found) return found.code;
    return buyerName.split(' ')[0].toUpperCase().slice(0, 8);
  };

  return (
    <div className="w-full flex flex-col gap-3 px-3 py-2.5 bg-[var(--color-bg)] min-h-[calc(100vh-92px)] transition-colors">
      {/* 1. Unified Single-Row Filter & Control Bar */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] px-2.5 py-2 text-xs shadow-sm transition-colors overflow-x-auto">
        <div className="flex flex-nowrap items-center justify-between gap-1.5 min-w-max">
          {/* Left: Filter Toggle, Time Scale, Search, Dropdowns (incl. Process), From/To Dates */}
          <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
            <button
              onClick={() => setShowFilters(prev => !prev)}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3 h-3 text-indigo-400 shrink-0" />
              <span>Filter</span>
              <span className="text-[var(--color-text-muted)] text-[10px]">{showFilters ? '▾' : '▸'}</span>
              <span className="text-[var(--color-text-muted)]">{showFilters ? 'Hide' : 'Show'}</span>
            </button>

            {showFilters && (
              <>
                <div className="flex items-center bg-[var(--color-surface-2)] p-0.5 rounded-lg border border-[var(--color-border)] shrink-0">
                  {(['monthly', 'weekly', 'daily'] as TimeScale[]).map(scale => {
                    const active = timeScale === scale;
                    const label = scale === 'monthly' ? 'Monthly view' : scale === 'weekly' ? 'Weekly view' : 'Daily view';
                    return (
                      <button
                        key={scale}
                        onClick={() => handleTimeScaleChange(scale)}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold shadow-2xs'
                            : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="text"
                  placeholder="Search ERP, PO, style, buyer"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-36 px-2.5 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] text-[11px] shrink-0 focus:outline-none focus:border-sky-500"
                />

                <select
                  value={selectedUnitFilter}
                  onChange={e => {
                    setSelectedUnitFilter(e.target.value);
                    setSelectedSectionFilter('all');
                    setSelectedLineFilter('all');
                  }}
                  className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium shrink-0 cursor-pointer"
                >
                  <option value="all">Unit: all units</option>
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
                  className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium shrink-0 cursor-pointer"
                >
                  <option value="all">Section: all sections</option>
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
                  className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium shrink-0 cursor-pointer"
                >
                  <option value="all">Line: all lines</option>
                  {availableLinesForSelect.map(l => (
                    <option key={l.id} value={l.id}>Line: {l.lineNo}</option>
                  ))}
                </select>

                <select
                  value={processFilter}
                  onChange={e => setProcessFilter(e.target.value as BoardProcessFilter)}
                  className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-sky-500/40 text-[var(--color-text)] text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  {(Object.keys(PROCESS_FILTER_LABELS) as BoardProcessFilter[]).map(pk => (
                    <option key={pk} value={pk}>Process: {PROCESS_FILTER_LABELS[pk]}</option>
                  ))}
                </select>

                <select
                  value={runStatusFilter}
                  onChange={e => setRunStatusFilter(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium shrink-0 cursor-pointer"
                >
                  <option value="all">Status: all</option>
                  <option value="Running">Status: Running</option>
                  <option value="Not started">Status: Not started</option>
                  <option value="Finished">Status: Finished</option>
                </select>

                <select
                  value={boardViewMode}
                  onChange={e => setBoardViewMode(e.target.value as 'active' | 'completed' | 'all')}
                  className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-indigo-500/40 text-[var(--color-text)] text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  <option value="active">Orders: Active ({activeOrderSnapshots.length})</option>
                  <option value="completed">Orders: Completed ({completedOrderSnapshots.length})</option>
                  <option value="all">Orders: All ({scopedSnapshots.length})</option>
                </select>

                <select
                  value={colorMode}
                  onChange={e => setColorMode(e.target.value as CardColorMode)}
                  className="px-2 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium shrink-0 cursor-pointer"
                >
                  <option value="style_buyer_change">Colour: style & buyer change</option>
                  <option value="process_route">Colour: process route</option>
                  <option value="style">Colour: style-wise</option>
                  <option value="ob_covered_status">Colour: OB covered status</option>
                  <option value="present_status">Colour: present status</option>
                  <option value="buyer">Colour: buyer-wise</option>
                  <option value="etd_risk">Colour: ETD risk</option>
                  <option value="capacity">Colour: capacity workload</option>
                </select>

                <div className="flex items-center gap-1 text-[11px] text-[var(--color-text-muted)] shrink-0">
                  <span>From</span>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={e => setFromDate(e.target.value)}
                    className="px-1.5 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono text-[11px]"
                  />
                  <span>To</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={e => setToDate(e.target.value)}
                    className="px-1.5 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono text-[11px]"
                  />
                </div>
              </>
            )}
          </div>

          {/* Right: Multiple/Single View, Zoom, Reset, Auto-Resolve & Today */}
          <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
            <div className="flex items-center bg-[var(--color-surface-2)] p-0.5 rounded-lg border border-[var(--color-border)] shrink-0">
              <button
                onClick={() => setTrackView('multiple')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  trackView === 'multiple'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold shadow-2xs'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                Multiple view
              </button>
              <button
                onClick={() => setTrackView('single')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  trackView === 'single'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold shadow-2xs'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                Single view
              </button>
            </div>

            <div className="flex items-center gap-1 text-[11px] font-mono text-[var(--color-text)] px-1 shrink-0">
              <button onClick={handleZoomOut} className="hover:text-sky-400 font-bold px-1 cursor-pointer">-</button>
              <span>{dayPx}px</span>
              <button onClick={handleZoomIn} className="hover:text-sky-400 font-bold px-1 cursor-pointer">+</button>
            </div>

            <button
              onClick={handleResetView}
              className="px-2.5 py-1 rounded-lg bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset
            </button>

            <button
              onClick={handleAutoResolveClick}
              disabled={!isAdmin}
              title={isAdmin ? 'Auto-resolve line capacity overlaps' : 'Admin role required'}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#13223e] hover:bg-[#192d52] disabled:opacity-50 border border-blue-500/45 text-blue-300 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="w-3 h-3 text-amber-400 fill-amber-400" />
              <span>Auto-Resolve</span>
              {conflicts.length > 0 && (
                <span className="ml-0.5 bg-rose-500/90 text-white font-mono font-bold text-[10px] px-1.5 rounded-full">
                  {conflicts.length}
                </span>
              )}
            </button>

            <button
              onClick={handleSetToday}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              <span>Today</span>
            </button>
          </div>
        </div>
      </div>

      {/* Global Auto-Plan Toast (with Undo) */}
      {lastPlanToast && (
        <div className="px-3 py-2 bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg border border-emerald-500/45 flex items-center justify-between gap-3 text-xs shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="font-medium">{lastPlanToast.message}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={undoAutoPlan}
              className="flex items-center gap-1 px-2.5 py-1 bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] text-amber-500 font-semibold rounded border border-[var(--color-border)] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Undo</span>
            </button>
            <button
              onClick={dismissPlanToast}
              className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Undo Reallocation Toast (Finite Capacity Auto-Resolve) */}
      {showUndoToast && lastAutoResolveProposal && (
        <div className="px-3 py-2 bg-[#131d31] text-white rounded-lg border border-blue-500/40 flex items-center justify-between gap-3 text-xs shadow-lg">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Finite Capacity Scheduler: Resolved {lastAutoResolveProposal.conflictsResolved} overload conflict(s) across {lastAutoResolveProposal.reallocationsCount} card(s).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                undoAutoResolve();
                setShowUndoToast(false);
              }}
              className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-400 font-semibold rounded border border-slate-700 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Undo</span>
            </button>
            <button onClick={() => setShowUndoToast(false)} className="text-slate-400 hover:text-white px-1 cursor-pointer">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* 2. Primary Gantt Chart Scheduler Canvas */}
      <div className="bg-[var(--color-bg)] rounded-lg border border-[var(--color-border)] shadow-sm overflow-hidden flex flex-col h-[calc(100vh-175px)] min-h-[540px] relative transition-colors">
        <div ref={scrollContainerRef} className="flex-1 overflow-auto relative">
          <div className="inline-block min-w-full">
            {/* Timeline Sticky Header */}
            <div className="flex sticky top-0 z-30 border-b border-[var(--color-border)]">
              <div className="w-[240px] shrink-0 sticky left-0 z-40 bg-white text-slate-900 border-r border-slate-300 dark:border-slate-700 px-2.5 py-1 flex flex-col justify-center gap-1">
                <div className="flex items-center justify-between gap-1 leading-none">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-[10px] font-extrabold tracking-wide uppercase text-slate-900 truncate">
                      SEWING LINES
                    </span>
                  </div>
                  <span className="text-[9px] font-semibold text-sky-700 truncate">
                    {PROCESS_FILTER_LABELS[processFilter]}
                  </span>
                </div>

                <button
                  onClick={() => setActiveTab('allocation')}
                  className="w-full bg-[#080d17] hover:bg-slate-800 text-white rounded-md px-2 py-0.5 text-[10px] font-semibold flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded bg-blue-500 flex items-center justify-center shadow-2xs">
                      <LayoutGrid className="w-2 h-2 text-white" />
                    </span>
                    <span>Line Allocation</span>
                  </span>
                  <span className="text-[9px] bg-[#162032] border border-slate-700/80 px-1.5 py-0 rounded-full font-mono text-slate-200 leading-tight">
                    {lines.length} Lines
                  </span>
                </button>
              </div>

              <div className="flex flex-col">
                {/* Top Month Header Band (Full-Year Auto Calendar, Current Month Highlighted) */}
                <div className="flex bg-[#f1f5f9] dark:bg-[var(--color-surface-2)] border-b border-slate-300 dark:border-slate-700 h-[22px]">
                  {timelineMonths.map(month => (
                    <div
                      key={month.key}
                      onClick={() => {
                        if (scrollContainerRef.current) {
                          scrollContainerRef.current.scrollTo({
                            left: month.startIdx * dayPx,
                            behavior: 'smooth'
                          });
                        }
                      }}
                      title={`${month.label} (${month.count} working days) — Click to focus month in front view`}
                      style={{ width: `${month.count * dayPx}px` }}
                      className={`shrink-0 px-2 flex items-center justify-between border-r border-slate-300 dark:border-slate-700 text-[10px] font-extrabold tracking-wider uppercase whitespace-nowrap overflow-hidden leading-none cursor-pointer transition-colors ${
                        month.isCurrentMonth
                          ? 'bg-sky-500/20 text-sky-900 dark:bg-sky-500/25 dark:text-sky-200 border-b-2 border-b-sky-500'
                          : 'text-slate-900 dark:text-[var(--color-text)] hover:bg-slate-200/80 dark:hover:bg-[var(--color-surface-3)]'
                      }`}
                    >
                      <span className="sticky left-[248px] inline-flex items-center gap-1.5">
                        <span>{month.label}</span>
                        {month.isCurrentMonth && (
                          <span className="px-1 py-[1px] rounded bg-sky-600 text-white text-[8px] font-bold tracking-wider">
                            CURRENT
                          </span>
                        )}
                        <span className="text-[9px] font-mono font-semibold opacity-65">
                          {month.count}d
                        </span>
                      </span>
                    </div>
                  ))}
                </div>

                {/* Day Columns Header (Dynamic per View Scale & Current Month) */}
                <div className="flex bg-[var(--color-surface)] flex-1">
                  {timelineDays.map(day => (
                    <div
                      key={day.dateStr}
                      style={{ width: `${dayPx}px` }}
                      title={`${formatFullDateUtc(day.dateStr)} (${day.dayOfWeek}) · Week ${day.weekNo}`}
                      className={`shrink-0 py-0.5 px-0.5 text-center border-r border-[var(--color-border)] flex flex-col items-center justify-center relative ${
                        day.isToday
                          ? 'bg-rose-500/15 dark:bg-[#23121a] text-rose-600 dark:text-rose-400'
                          : day.isSaturday
                          ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                          : day.isCurrentMonth
                          ? 'bg-sky-500/[0.03] text-[var(--color-text)]'
                          : 'text-[var(--color-text-muted)]'
                      }`}
                    >
                      {day.isToday ? (
                        <span className="bg-rose-500 text-white text-[8px] font-extrabold uppercase px-1.5 py-[1px] rounded-full leading-none tracking-wider">
                          TODAY
                        </span>
                      ) : timeScale !== 'monthly' && day.isWeekStart ? (
                        <span className="text-[8px] font-mono font-semibold text-sky-600/80 dark:text-sky-400/80 leading-none">
                          W{day.weekNo}
                        </span>
                      ) : null}
                      <div className={`text-[11px] font-bold font-mono leading-tight ${day.isToday ? 'text-rose-500 dark:text-white' : ''}`}>
                        {day.isMonthFirstWorkingDay && timeScale !== 'monthly'
                          ? `${day.dayNum} ${day.monthShort}`
                          : day.dayNum}
                      </div>
                      <div className={`text-[9px] leading-none ${
                        day.isToday
                          ? 'text-rose-400 font-semibold'
                          : day.isSaturday
                          ? 'text-sky-600 dark:text-sky-400 font-bold'
                          : 'text-[var(--color-text-muted)]'
                      }`}>
                        {timeScale === 'daily'
                          ? `${day.dayOfWeek} · ${day.monthShort}`
                          : day.dayOfWeek}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Sewing Lines Rows */}
            <div className="divide-y divide-[var(--color-border)]">
              {filteredLines.map((line, lineIndex) => {
                const lineCards = filteredPlans
                  .filter(p => p.lineId === line.id)
                  .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99) || a.startDate.localeCompare(b.startDate));

                const cardsWithRange = lineCards
                  .map(card => ({ card, range: getProcessRange(card) }))
                  .filter((item): item is { card: PlanCard; range: NonNullable<ReturnType<typeof getProcessRange>> } => item.range !== null);

                const totalLineQty = lineCards.reduce((acc, p) => acc + p.orderQty, 0);
                const lineHasOverrides = lineCards.some(hasCardManualOverrides);

                const laneEnds: string[] = [];
                const cardLanes = new Map<string, number>();

                cardsWithRange.forEach(({ card, range }) => {
                  if (trackView === 'single') {
                    cardLanes.set(card.id, 0);
                    return;
                  }
                  let assignedLane = -1;
                  for (let l = 0; l < laneEnds.length; l++) {
                    if (laneEnds[l] < range.startDate) {
                      assignedLane = l;
                      laneEnds[l] = range.endDate;
                      break;
                    }
                  }
                  if (assignedLane === -1) {
                    assignedLane = laneEnds.length;
                    laneEnds.push(range.endDate);
                  }
                  cardLanes.set(card.id, assignedLane);
                });

                const activeLanesCount = trackView === 'single' ? (cardsWithRange.length > 0 ? 1 : 0) : laneEnds.length;
                const lanesForHeight = Math.max(1, activeLanesCount);
                const rowHeightPx =
                  lanesForHeight === 1
                    ? rowMetrics.singleLaneRowPx
                    : rowMetrics.topOffsetPx * 2 +
                      lanesForHeight * rowMetrics.cardHeightPx +
                      (lanesForHeight - 1) * rowMetrics.laneGapPx;
                const isLineConflicted = conflicts.some(c => c.lineId === line.id);

                return (
                  <div
                    key={line.id}
                    style={{ minHeight: `${rowHeightPx}px` }}
                    className="flex hover:bg-[var(--color-surface-2)]/30"
                  >
                    <div className="w-[240px] shrink-0 sticky left-0 z-20 bg-[var(--color-surface)] border-r border-[var(--color-border)] px-2.5 py-1 flex flex-col justify-center gap-0.5">
                      {/* Row 1: Line Identity + Total Planned Qty */}
                      <div className="flex items-center justify-between gap-1.5 leading-tight">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-4 h-4 rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-[9px] font-bold font-mono flex items-center justify-center shrink-0">
                            {lineIndex + 1}
                          </span>
                          <span className="font-bold text-[11px] text-[var(--color-text)] truncate">
                            Line {line.lineNo}
                          </span>
                          {line.isMerged && (
                            <span className="text-[8.5px] font-bold px-1 rounded bg-purple-500/15 text-purple-500 border border-purple-500/30 leading-tight shrink-0">
                              Merged
                            </span>
                          )}
                        </div>
                        <span
                          title={`Total planned: ${totalLineQty.toLocaleString()} pcs`}
                          className="font-mono font-bold text-[10px] tabular-nums text-[var(--color-text)] whitespace-nowrap shrink-0"
                        >
                          {totalLineQty.toLocaleString()} <span className="text-[9px] font-normal text-[var(--color-text-muted)]">pcs</span>
                        </span>
                      </div>

                      {/* Row 2: Compact Orders · Manpower · Lanes / Idle · Reset Auto */}
                      <div className="flex items-center justify-between gap-1.5 leading-tight text-[9.5px]">
                        <div className="flex items-center gap-1.5 min-w-0 text-[var(--color-text-muted)] font-mono truncate">
                          <span className="whitespace-nowrap">
                            {lineCards.length} {lineCards.length === 1 ? 'ord' : 'ords'}
                          </span>
                          <span className="opacity-45">·</span>
                          <span className="whitespace-nowrap">{line.manpower} MP</span>
                          <span className="opacity-45">·</span>
                          {activeLanesCount > 0 ? (
                            <span
                              title={`Tracks: ${activeLanesCount} ${activeLanesCount === 1 ? 'lane' : 'lanes'}`}
                              className={`inline-flex items-center gap-1 font-sans font-semibold whitespace-nowrap ${
                                isLineConflicted
                                  ? 'text-amber-500'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  isLineConflicted ? 'bg-amber-500' : 'bg-emerald-500'
                                }`}
                              />
                              {activeLanesCount} {activeLanesCount === 1 ? 'lane' : 'lanes'}
                            </span>
                          ) : (
                            <span className="font-sans text-[var(--color-text-muted)]">Idle</span>
                          )}
                        </div>

                        {lineHasOverrides && isAdmin && (
                          confirmResetLineId === line.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  resetLineToAuto(line.id);
                                  setConfirmResetLineId(null);
                                }}
                                className="px-1.5 py-[1px] rounded bg-amber-600 text-white text-[8.5px] font-bold leading-tight cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmResetLineId(null)}
                                className="px-1 py-[1px] rounded bg-[var(--color-surface-2)] text-[var(--color-text-muted)] text-[8.5px] leading-tight cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmResetLineId(line.id)}
                              title="Reset all manual overrides on this line back to Auto"
                              className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-[8.5px] font-bold leading-tight hover:bg-amber-500/25 shrink-0 cursor-pointer"
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                              <span>Auto</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    <div
                      className="flex relative"
                      style={{ width: `${timelineDays.length * dayPx}px` }}
                    >
                      {timelineDays.map(day => {
                        const isDropTarget =
                          dragOverCell?.lineId === line.id && dragOverCell?.dateStr === day.dateStr;

                        return (
                          <div
                            key={day.dateStr}
                            style={{ width: `${dayPx}px` }}
                            onDragOver={e => {
                              if (!isAdmin) return;
                              e.preventDefault();
                              setDragOverCell({ lineId: line.id, dateStr: day.dateStr });
                            }}
                            onDragLeave={() => setDragOverCell(null)}
                            onDrop={e => handleDropOnCell(e, line.id, day.dateStr)}
                            className={`shrink-0 border-r border-[var(--color-border)]/70 h-full relative transition-colors ${
                              isDropTarget
                                ? 'bg-sky-500/20 ring-1 ring-inset ring-sky-400'
                                : day.isToday
                                ? 'bg-rose-500/10 dark:bg-rose-950/20'
                                : day.isSaturday
                                ? 'bg-sky-500/[0.04]'
                                : ''
                            }`}
                          />
                        );
                      })}

                      {/* TODAY Vertical Dashed Marker Overlay */}
                      {(() => {
                        const todayIdx = timelineDays.findIndex(d => d.isToday);
                        if (todayIdx === -1) return null;
                        return (
                          <div
                            style={{ left: `${todayIdx * dayPx + dayPx / 2}px` }}
                            className="absolute inset-y-0 border-l-2 border-dashed border-rose-500/75 pointer-events-none z-20"
                          />
                        );
                      })()}

                      {cardsWithRange.map(({ card, range }, cardIdx) => {
                        const placement = getRangePlacement(range.startDate, range.endDate);
                        if (!placement) return null;

                        const laneIdx = cardLanes.get(card.id) || 0;
                        const theme = getCardTheme(card, cardIdx + 1);
                        const dayTargetVal = card.dayTarget || card.plannedPcsPerDay || 0;
                        const isManual = hasCardManualOverrides(card);
                        const routeLabel = card.route || 'Solid';
                        const erpDisplay = card.erpNos && card.erpNos.length > 0 ? card.erpNos.join('/') : card.poNumber;

                        return (
                          <div
                            key={card.id}
                            draggable={isAdmin}
                            onDragStart={e => handleDragStart(e, card.id)}
                            onMouseEnter={e => {
                              setHoveredCardInfo({
                                card,
                                lineNo: line.lineNo,
                                displayStart: range.startDate,
                                displayEnd: range.endDate,
                                workingDays: range.workingDays,
                                x: Math.min(window.innerWidth - 280, e.clientX + 12),
                                y: Math.min(window.innerHeight - 280, e.clientY + 12)
                              });
                            }}
                            onMouseMove={e => {
                              setHoveredCardInfo(prev =>
                                prev && prev.card.id === card.id
                                  ? {
                                      ...prev,
                                      x: Math.min(window.innerWidth - 280, e.clientX + 12),
                                      y: Math.min(window.innerHeight - 280, e.clientY + 12)
                                    }
                                  : prev
                              );
                            }}
                            onMouseLeave={() => setHoveredCardInfo(null)}
                            onClick={() => {
                              setHoveredCardInfo(null);
                              setTimelineCard(card);
                            }}
                            style={{
                              left: `${placement.left}px`,
                              width: `${placement.width}px`,
                              top: `${rowMetrics.topOffsetPx + laneIdx * rowMetrics.laneStepPx}px`,
                              height: `${rowMetrics.cardHeightPx}px`
                            }}
                            className={`absolute z-10 rounded-md border px-2 py-0.5 flex flex-col justify-between cursor-pointer hover:brightness-110 hover:z-30 transition-all overflow-hidden shadow-sm ${theme.card}`}
                          >
                            <div className="flex items-center justify-between gap-1 min-w-0 leading-none">
                              <div className="flex items-center gap-1 min-w-0">
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      setHoveredCardInfo(null);
                                      setMoveCard(card);
                                      setTargetMoveLineId(card.lineId);
                                      setTargetMoveStartDate(card.startDate);
                                      setMoveReason(OVERRIDE_REASONS[0]);
                                    }}
                                    title="Move order to another line or start date"
                                    className="bg-[#090f1c] hover:bg-slate-800 text-slate-200 text-[9px] font-medium px-1 py-[1px] rounded border border-slate-700/80 flex items-center gap-0.5 shrink-0 cursor-pointer"
                                  >
                                    <GripVertical className="w-2.5 h-2.5 text-slate-400" />
                                    <span>Move</span>
                                  </button>
                                )}
                                <span className={`text-[9px] font-bold px-1 py-[1px] rounded shrink-0 ${theme.badge}`}>
                                  P{card.priority ?? cardIdx + 1}
                                </span>
                                <span className="text-[9px] font-bold bg-[#090f1c] border border-slate-700/80 text-white px-1 py-[1px] rounded shrink-0">
                                  {getBuyerShort(card.buyer)}
                                </span>
                                <span className={`text-[8.5px] font-bold px-1 py-[1px] rounded border shrink-0 ${getRouteBadgeClass(card.route)}`}>
                                  {routeLabel}
                                </span>
                                {(() => {
                                  const snap = orderSnapshotsById.get(card.id);
                                  const obAvail = Boolean(snap?.ob.available);
                                  return (
                                    <button
                                      type="button"
                                      onClick={e => {
                                        e.stopPropagation();
                                        setHoveredCardInfo(null);
                                        openOperationBulletinForStyle(card.style, {
                                          bulletinId: snap?.ob.bulletinId,
                                          styleId: snap?.styleId,
                                          buyer: card.buyer,
                                          orderQty: card.orderQty,
                                          productType: card.item || card.category
                                        });
                                      }}
                                      title={
                                        obAvail
                                          ? `OB Available (Rev ${snap?.ob.revision}) — Click to view Operation Bulletin`
                                          : `OB Pending for Style ${card.style} — Click to create Operation Bulletin`
                                      }
                                      className={`text-[8.5px] font-bold px-1 py-[1px] rounded border shrink-0 cursor-pointer transition-colors ${
                                        obAvail
                                          ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200 hover:bg-emerald-500/40'
                                          : 'bg-amber-500/20 border-amber-400/60 text-amber-200 hover:bg-amber-500/35'
                                      }`}
                                    >
                                      {obAvail ? 'OB Available' : 'OB Pending'}
                                    </button>
                                  );
                                })()}
                                {isManual && (
                                  <span
                                    title="Contains manual planner override(s)"
                                    className="text-[8.5px] font-extrabold px-1 py-[1px] rounded bg-amber-400 text-slate-950 shrink-0"
                                  >
                                    M
                                  </span>
                                )}
                                <span className="text-[9px] bg-[#090f1c] border border-slate-700/80 px-1 py-[1px] rounded text-slate-200 truncate">
                                  {card.item || card.style}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0 bg-[#090f1c]/95 border border-slate-700/80 rounded px-1.5 py-[1px]">
                                <span className={`w-1.5 h-1.5 rounded-full ${theme.dot}`} />
                                <span className="text-[10px] font-bold font-mono text-white">
                                  {range.totalQty.toLocaleString()} pcs
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-1 min-w-0 text-[9px] leading-none">
                              <span className="bg-[#090f1c] border border-slate-700/80 text-slate-100 font-semibold font-mono px-1.5 py-[1px] rounded truncate max-w-[130px]">
                                ERP: {erpDisplay}
                              </span>

                              <div className="flex items-center gap-1 shrink-0">
                                <span className="bg-[#0d2824] border border-emerald-500/45 text-emerald-300 font-mono px-1 py-[1px] rounded hidden sm:inline">
                                  {formatShortDateUtc(range.startDate)}
                                </span>
                                <span className="text-slate-400 hidden sm:inline">→</span>
                                <span className="bg-[#2a151c] border border-rose-500/45 text-rose-300 font-mono px-1 py-[1px] rounded hidden sm:inline">
                                  {formatShortDateUtc(range.endDate)}
                                </span>
                                <span className="text-slate-300 font-mono hidden md:inline">
                                  ({range.workingDays}wd)
                                </span>
                                <span
                                  title="Formula Day Target = ROUND((Ops + Helpers) × Hours × 60 × Eff% ÷ SMV)"
                                  className="bg-[#090f1c] border border-slate-700/80 text-sky-300 font-mono font-semibold px-1 py-[1px] rounded hidden lg:inline"
                                >
                                  {dayTargetVal.toLocaleString()} pcs/d
                                </span>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      setHoveredCardInfo(null);
                                      setSplitCard(card);
                                      setIsSplitModalOpen(true);
                                    }}
                                    className="bg-[#090f1c] hover:bg-slate-800 border border-slate-600/80 text-white font-semibold px-1 py-[1px] rounded flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <Scissors className="w-2.5 h-2.5" />
                                    <span>Split</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Multi-Process FRP Strip when Process = ALL */}
                            {processFilter === 'ALL' && (
                              <div className="absolute bottom-0 inset-x-0 h-1 flex">
                                <span className="flex-1 bg-yellow-400" title="Finish Fabric Delivery" />
                                <span className="flex-1 bg-sky-400" title="Cutting" />
                                {routeLabel !== 'Solid' && (
                                  <span className="flex-1 bg-lime-400" title="Printing / Embroidery" />
                                )}
                                <span className="flex-[2] bg-rose-500" title="Sewing (Anchor)" />
                                <span className="flex-1 bg-indigo-400" title="Finishing" />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Floating Card Hover Tooltip */}
      {hoveredCardInfo && (
        <div
          style={{ left: `${hoveredCardInfo.x}px`, top: `${hoveredCardInfo.y}px` }}
          className="fixed z-50 w-72 bg-[#0d1422]/95 border border-slate-700/90 rounded-xl shadow-2xl p-3.5 text-xs pointer-events-none backdrop-blur-md"
        >
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
            <span className="font-bold text-sm text-sky-400">
              Line {hoveredCardInfo.lineNo} · P{hoveredCardInfo.card.priority ?? 1}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-semibold">
              {hoveredCardInfo.card.route || 'Solid'}
            </span>
          </div>

          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-400">Buyer:</span>
              <span className="font-bold text-white">{hoveredCardInfo.card.buyer}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">ERP / PO:</span>
              <span className="font-bold font-mono text-white">
                {hoveredCardInfo.card.erpNos?.join('/') || hoveredCardInfo.card.poNumber}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Item / Style:</span>
              <span className="font-bold text-white truncate max-w-[155px]">
                {hoveredCardInfo.card.item || hoveredCardInfo.card.style}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-400">{PROCESS_FILTER_LABELS[processFilter]} Start:</span>
              <span className="font-bold font-mono text-emerald-400">{formatFullDateUtc(hoveredCardInfo.displayStart)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-rose-400">{PROCESS_FILTER_LABELS[processFilter]} End:</span>
              <span className="font-bold font-mono text-rose-400">{formatFullDateUtc(hoveredCardInfo.displayEnd)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Working Days:</span>
              <span className="font-bold font-mono text-white">{hoveredCardInfo.workingDays} working days</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Plan Qty / SMV:</span>
              <span className="font-bold font-mono text-white">
                {hoveredCardInfo.card.orderQty.toLocaleString()} pcs · SMV {hoveredCardInfo.card.smv}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Day Target (Formula):</span>
              <span className="font-bold font-mono text-sky-400">
                {(hoveredCardInfo.card.dayTarget || hoveredCardInfo.card.plannedPcsPerDay || 0).toLocaleString()} pcs/day
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-amber-400">Ship Date / ETD:</span>
              <span className="font-bold font-mono text-amber-400">
                {formatFullDateUtc(hoveredCardInfo.card.shipDate || hoveredCardInfo.card.updatedEtd || hoveredCardInfo.card.etd)}
              </span>
            </div>
            {(() => {
              const snap = orderSnapshotsById.get(hoveredCardInfo.card.id);
              if (!snap) return null;
              return (
                <div className="pt-1.5 mt-1.5 border-t border-slate-800 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Operation Bulletin:</span>
                    <span className={`font-bold ${snap.ob.available ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {snap.ob.label}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Cutting Progress:</span>
                    <span className="font-mono font-bold text-sky-300">
                      {snap.cutting.actualQty.toLocaleString()}/{snap.cutting.planQty.toLocaleString()} ({snap.cutting.achievementPct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Sewing Progress:</span>
                    <span className="font-mono font-bold text-blue-300">
                      {snap.sewing.actualQty.toLocaleString()}/{snap.sewing.planQty.toLocaleString()} ({snap.sewing.achievementPct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Production Stage:</span>
                    <span className="font-bold text-white">{snap.overallStatus}</span>
                  </div>
                </div>
              );
            })()}
            <div className="pt-1.5 mt-1.5 border-t border-slate-800 text-[10px] text-sky-300 font-medium">
              Click card to open 8-row FRP Process Timeline
            </div>
          </div>
        </div>
      )}

      {/* 3. Lower Dashboard Section */}
      <div className="flex flex-col gap-3 pt-1 pb-6">
        {/* Row A1: 6 Core KPI Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {/* Card 1: Planned quantity */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">Planned quantity</span>
              <button
                onClick={() => setActiveKpiModal({ title: 'Planned quantity', metric: `${totalOrderQty.toLocaleString()} pcs`, cards: filteredPlans })}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[10px] font-medium text-[var(--color-text)] hover:border-sky-500 cursor-pointer"
              >
                <Info className="w-2.5 h-2.5" />
                <span>Details</span>
              </button>
            </div>
            <div className="text-2xl font-bold text-[var(--color-text)] font-mono tabular-nums mt-2">
              {totalOrderQty.toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] mt-1">
              pcs on the line plan
            </div>
          </div>

          {/* Card 2: POs on lines */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">POs on lines</span>
              <button
                onClick={() => setActiveKpiModal({ title: 'POs on lines', metric: `${totalPlannedPos}`, cards: filteredPlans })}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[10px] font-medium text-[var(--color-text)] hover:border-sky-500 cursor-pointer"
              >
                <Info className="w-2.5 h-2.5" />
                <span>Details</span>
              </button>
            </div>
            <div className="text-2xl font-bold text-[var(--color-text)] font-mono tabular-nums mt-2">
              {totalPlannedPos}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] mt-1">
              allocations scheduled
            </div>
          </div>

          {/* Card 3: Sewing balance */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">Sewing balance</span>
              <button
                onClick={() => setActiveKpiModal({ title: 'Sewing balance', metric: `${totalSewBal.toLocaleString()} pcs`, cards: filteredPlans })}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[10px] font-medium text-[var(--color-text)] hover:border-sky-500 cursor-pointer"
              >
                <Info className="w-2.5 h-2.5" />
                <span>Details</span>
              </button>
            </div>
            <div className="text-2xl font-bold text-[var(--color-text)] font-mono tabular-nums mt-2">
              {totalSewBal.toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] mt-1 font-mono">
              pcs still to sew · {totalSewnQty.toLocaleString()} sewn
            </div>
          </div>

          {/* Card 4: Total sewn */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">Total sewn</span>
              <button
                onClick={() => setActiveKpiModal({ title: 'Total sewn', metric: `${totalSewnQty.toLocaleString()} pcs`, cards: filteredPlans.filter(p => p.sewnQty > 0) })}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[10px] font-medium text-[var(--color-text)] hover:border-sky-500 cursor-pointer"
              >
                <Info className="w-2.5 h-2.5" />
                <span>Details</span>
              </button>
            </div>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-2">
              {totalSewnQty.toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] mt-1 font-mono">
              {sewnCompletionPct}% completion across lines
            </div>
          </div>

          {/* Card 5: FOB & CM Value */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">FOB / CM value</span>
              <button
                onClick={() => setActiveKpiModal({ title: 'FOB / CM value', metric: `$${Math.round(totalFobValue).toLocaleString()}`, cards: filteredPlans })}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[10px] font-medium text-[var(--color-text)] hover:border-sky-500 cursor-pointer"
              >
                <Info className="w-2.5 h-2.5" />
                <span>Details</span>
              </button>
            </div>
            <div className="text-2xl font-bold text-[var(--color-text)] font-mono tabular-nums mt-2">
              ${Math.round(totalFobValue).toLocaleString()}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] mt-1 font-mono">
              CM {formatLacCrore(totalCmTkValue)} Tk
            </div>
          </div>

          {/* Card 6: ETD at risk */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">ETD at risk</span>
              <button
                onClick={() => setActiveKpiModal({ title: 'ETD at risk', metric: `${lateEtdCards.length} POs`, cards: lateEtdCards })}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[10px] font-medium text-[var(--color-text)] hover:border-sky-500 cursor-pointer"
              >
                <Info className="w-2.5 h-2.5" />
                <span>Details</span>
              </button>
            </div>
            <div className="text-2xl font-bold text-rose-500 font-mono tabular-nums mt-2">
              {lateEtdCards.length}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] mt-1">
              PED later than ship date
            </div>
          </div>
        </div>

        {/* Row A2: 3 FRP Process Action & Exceptions KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {/* Card 7: Fabric needed (next 3 working days) */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-amber-500/35 flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                <Layers className="w-3.5 h-3.5" />
                <span>Fabric needed (next 3 working days)</span>
              </div>
              <div className="text-xl font-bold text-[var(--color-text)] font-mono tabular-nums mt-1">
                {fabricNeeded3d.pcs.toLocaleString()} pcs
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)]">
                {fabricNeeded3d.cards.length} order(s) requiring finish fabric delivery
              </div>
            </div>
            <button
              onClick={() =>
                setActiveKpiModal({
                  title: 'Fabric Needed (Next 3 Working Days)',
                  metric: `${fabricNeeded3d.pcs.toLocaleString()} pcs`,
                  cards: fabricNeeded3d.cards
                })
              }
              className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-[11px] font-semibold text-[var(--color-text)] hover:border-amber-500 cursor-pointer shrink-0"
            >
              View Orders
            </button>
          </div>

          {/* Card 8: Cutting due (next 3 working days) */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-sky-500/35 flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                <Scissors className="w-3.5 h-3.5" />
                <span>Cutting due (next 3 working days)</span>
              </div>
              <div className="text-xl font-bold text-[var(--color-text)] font-mono tabular-nums mt-1">
                {cuttingDue3d.pcs.toLocaleString()} pcs
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)]">
                {cuttingDue3d.cards.length} order(s) scheduled in cutting
              </div>
            </div>
            <button
              onClick={() =>
                setActiveKpiModal({
                  title: 'Cutting Due (Next 3 Working Days)',
                  metric: `${cuttingDue3d.pcs.toLocaleString()} pcs`,
                  cards: cuttingDue3d.cards
                })
              }
              className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-[11px] font-semibold text-[var(--color-text)] hover:border-sky-500 cursor-pointer shrink-0"
            >
              View Orders
            </button>
          </div>

          {/* Card 9: Exceptions */}
          <div className="p-3.5 bg-[var(--color-surface-2)] rounded-lg border border-rose-500/35 flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Plan Exceptions & Warnings</span>
              </div>
              <div className="text-xl font-bold text-rose-500 font-mono tabular-nums mt-1">
                {exceptions.length}
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)]">
                {exceptions.filter(e => e.severity === 'error').length} error(s) · {exceptions.filter(e => e.severity === 'warning').length} warning(s)
              </div>
            </div>
            <div className="flex flex-col gap-1 shrink-0">
              <button
                onClick={() =>
                  setActiveKpiModal({
                    title: 'Orders With Exceptions',
                    metric: `${exceptions.length} issue(s)`,
                    cards: exceptionCards
                  })
                }
                className="px-2.5 py-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-[11px] font-semibold text-[var(--color-text)] hover:border-rose-500 cursor-pointer"
              >
                Drill Down
              </button>
              <button
                onClick={() => setActiveTab('reports')}
                className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/35 text-[10px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 cursor-pointer"
              >
                Full Report
              </button>
            </div>
          </div>
        </div>

        {/* Row B: Daily planned output (Multi-Line Stacked Bar Chart following Process Dropdown) */}
        <div className="bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] p-4 relative">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--color-text)]">
                Daily planned output — {PROCESS_FILTER_LABELS[processFilter]}
              </h3>
              {/* Line Legend */}
              <div className="flex flex-wrap items-center gap-3 mt-1.5">
                {activeChartLines.map(line => (
                  <div key={line.id} className="flex items-center gap-1.5 text-[11px] text-[var(--color-text-muted)]">
                    <span
                      className="w-2.5 h-2.5 rounded-[2px] inline-block"
                      style={{ backgroundColor: lineColorMap.get(line.id) || '#60a5fa' }}
                    />
                    <span>Line {line.lineNo}</span>
                  </div>
                ))}
              </div>
            </div>

            {hoveredChartDay && (
              <div className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700 text-[11px] font-mono text-white flex items-center gap-2">
                <span className="text-sky-400 font-bold">{formatShortDateUtc(hoveredChartDay.dateStr)}</span>
                <span>·</span>
                <span className="font-bold">{hoveredChartDay.totalPcs.toLocaleString()} pcs</span>
                <span className="text-slate-400 hidden sm:inline">
                  ({hoveredChartDay.breakdown.slice(0, 5).map(b => `${b.lineNo}: ${b.pcs.toLocaleString()}`).join(', ')}
                  {hoveredChartDay.breakdown.length > 5 ? '…' : ''})
                </span>
              </div>
            )}
          </div>

          <div className="mt-3 flex gap-2">
            {/* Y-Axis Scale Labels */}
            <div className="flex flex-col justify-between text-right text-[10px] font-mono text-[var(--color-text-muted)] h-44 pb-5 pr-1 select-none w-9 shrink-0">
              <span>{(dailyStackedData.yAxisMax / 1000).toFixed(0)}k</span>
              <span>{((dailyStackedData.yAxisMax * 0.75) / 1000).toFixed(1).replace('.0', '')}k</span>
              <span>{((dailyStackedData.yAxisMax * 0.5) / 1000).toFixed(1).replace('.0', '')}k</span>
              <span>{((dailyStackedData.yAxisMax * 0.25) / 1000).toFixed(1).replace('.0', '')}k</span>
              <span>0</span>
            </div>

            {/* Stacked Bars Canvas */}
            <div className="flex-1 relative">
              <div className="absolute inset-x-0 top-0 bottom-5 flex flex-col justify-between pointer-events-none">
                {[0, 1, 2, 3, 4].map(i => (
                  <div key={i} className="w-full border-t border-[var(--color-border)]/70" />
                ))}
              </div>

              <div className="h-44 pb-5 flex items-end gap-[2px] relative z-10">
                {dailyStackedData.rows.map((row, idx) => {
                  const showDateTick = idx % 3 === 0;
                  return (
                    <div
                      key={row.dateStr}
                      onMouseEnter={() =>
                        setHoveredChartDay({
                          dateStr: row.dateStr,
                          totalPcs: row.totalPcs,
                          breakdown: row.segments.map(s => ({ lineNo: s.lineNo, pcs: s.pcs, color: s.color }))
                        })
                      }
                      onMouseLeave={() => setHoveredChartDay(null)}
                      className="flex-1 h-full flex flex-col justify-end items-center relative group cursor-pointer"
                    >
                      <div className="w-full flex flex-col-reverse justify-start items-stretch h-full pt-1">
                        {row.segments.map(seg => {
                          const segPct = Math.max(2, (seg.pcs / dailyStackedData.yAxisMax) * 100);
                          return (
                            <div
                              key={seg.lineId}
                              style={{ height: `${segPct}%`, backgroundColor: seg.color }}
                              className="w-full first:rounded-b-[1px] last:rounded-t-[2px] group-hover:brightness-110 transition-all"
                            />
                          );
                        })}
                      </div>

                      {showDateTick && (
                        <span className="absolute -bottom-4 text-[9px] font-mono text-[var(--color-text-muted)] whitespace-nowrap">
                          {row.shortLabel}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Row C: Planned efficiency (Real Utilization = Planned Min ÷ Available Min) Heatmap Matrix */}
        <div className="bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)] p-4 transition-colors">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-[var(--color-text)]">
              Planned utilization by line and day (Planned Min ÷ Available Min)
            </h3>

            {hoveredHeatmapCell ? (
              <div className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono text-white flex items-center gap-2">
                <span className="text-sky-400 font-bold">Line {hoveredHeatmapCell.lineNo}</span>
                <span>·</span>
                <span>{formatShortDateUtc(hoveredHeatmapCell.dateStr)}</span>
                {hoveredHeatmapCell.pcs > 0 ? (
                  <>
                    <span>·</span>
                    <span className="text-emerald-400 font-bold">{hoveredHeatmapCell.eff}% util</span>
                    <span>·</span>
                    <span>{hoveredHeatmapCell.pcs.toLocaleString()} pcs</span>
                    {hoveredHeatmapCell.poNumber && <span className="text-slate-400">(PO: {hoveredHeatmapCell.poNumber})</span>}
                  </>
                ) : (
                  <span className="text-slate-400">· Idle / Unscheduled</span>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[10px] font-mono text-[var(--color-text-muted)]">
                <span>Idle</span>
                <span className="w-3 h-3 rounded-[2px] bg-[var(--color-surface)] border border-[var(--color-border)] inline-block" />
                <span className="w-3 h-3 rounded-[2px] bg-blue-900 inline-block" />
                <span className="w-3 h-3 rounded-[2px] bg-blue-600 inline-block" />
                <span className="w-3 h-3 rounded-[2px] bg-blue-400 inline-block" />
                <span className="w-3 h-3 rounded-[2px] bg-rose-500 inline-block" />
                <span>&gt;85% Peak</span>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              {/* Sparse Date Column Labels */}
              <div className="flex items-center mb-1.5 pl-16">
                {analyticsDays.map((day, idx) => (
                  <div key={day.dateStr} className="flex-1 text-[9px] font-mono text-[var(--color-text-muted)] text-left">
                    {idx % 6 === 0 ? day.shortLabel : ''}
                  </div>
                ))}
              </div>

              {/* Matrix Rows */}
              <div className="space-y-[2px]">
                {filteredLines.map(line => {
                  const lineMap = heatmapIndex.get(line.id);
                  const manpower = (line.operators ?? 0) + (line.helpers ?? 0) || line.manpower || 40;
                  const availMins = Math.max(1, manpower * (line.workingHours || 10) * 60);

                  return (
                    <div key={line.id} className="flex items-center gap-1.5">
                      <span className="w-14 shrink-0 text-[10px] font-mono text-[var(--color-text-muted)] text-right pr-1 truncate">
                        {line.lineNo}
                      </span>

                      <div className="flex-1 flex gap-[2px]">
                        {analyticsDays.map(day => {
                          const cell = lineMap?.get(day.dateStr);
                          const eff = cell ? Math.round((cell.plannedMins / availMins) * 100) : 0;

                          let cellBg = 'bg-[var(--color-surface)]';
                          if (eff > 85) cellBg = 'bg-rose-500';
                          else if (eff >= 65) cellBg = 'bg-blue-400';
                          else if (eff >= 50) cellBg = 'bg-blue-600';
                          else if (eff > 0) cellBg = 'bg-blue-900';

                          return (
                            <div
                              key={day.dateStr}
                              onMouseEnter={() =>
                                setHoveredHeatmapCell({
                                  lineNo: line.lineNo,
                                  dateStr: day.dateStr,
                                  eff,
                                  pcs: cell?.pcs || 0,
                                  poNumber: cell?.poNumber
                                })
                              }
                              onMouseLeave={() => setHoveredHeatmapCell(null)}
                              className={`flex-1 h-3.5 rounded-[2px] transition-colors hover:ring-1 hover:ring-white/60 cursor-pointer ${cellBg}`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Drag-and-Drop Reason Confirmation Modal */}
      {pendingDrop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl p-5 w-full max-w-md text-[var(--color-text)]">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold">
                Confirm Drag & Drop Move — PO {pendingDrop.card.poNumber}
              </h3>
            </div>
            <p className="text-xs text-[var(--color-text-muted)] mb-3">
              Moving to Line <strong className="text-[var(--color-text)]">{lines.find(l => l.id === pendingDrop.lineId)?.lineNo}</strong> starting{' '}
              <strong className="font-mono text-sky-500">{formatDisplayShort(pendingDrop.dateStr)}</strong>. Please record the planner override reason:
            </p>
            <form onSubmit={handleConfirmPendingDrop} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Override Reason</label>
                <select
                  value={pendingDrop.reason}
                  onChange={e => setPendingDrop(prev => (prev ? { ...prev, reason: e.target.value } : null))}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  {OVERRIDE_REASONS.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingDrop(null)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  Confirm & Re-Plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move / Reassign Modal */}
      {moveCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-2xl p-6 w-full max-w-md text-[var(--color-text)]">
            <h3 className="text-base font-bold mb-1">
              Move Order Schedule — PO {moveCard.poNumber}
            </h3>
            <p className="text-xs text-[var(--color-text-muted)] mb-4">
              Reassign order card to another sewing line or shift start date (auto re-sequences both lines)
            </p>

            <form onSubmit={handleMoveSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Target Sewing Line</label>
                <select
                  value={targetMoveLineId}
                  onChange={e => setTargetMoveLineId(e.target.value)}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  {lines.map(l => (
                    <option key={l.id} value={l.id}>
                      Line {l.lineNo} ({l.supervisor})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">Start Date (PSD)</label>
                <input
                  type="date"
                  value={targetMoveStartDate}
                  onChange={e => setTargetMoveStartDate(e.target.value)}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Reason for Move</label>
                <select
                  value={moveReason}
                  onChange={e => setMoveReason(e.target.value)}
                  className="w-full p-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)]"
                >
                  {OVERRIDE_REASONS.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSplitCard(moveCard);
                    setMoveCard(null);
                    setIsSplitModalOpen(true);
                  }}
                  className="text-sky-500 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Split Order Instead</span>
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMoveCard(null)}
                    className="px-3 py-1.5 bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-sm cursor-pointer"
                  >
                    Confirm Move
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modals */}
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

      <ProposalModal
        isOpen={isProposalModalOpen}
        onClose={() => setIsProposalModalOpen(false)}
        proposal={lastAutoResolveProposal}
        lines={lines}
        onApply={() => {}}
      />

      {activeKpiModal && (
        <KpiDrillDownModal
          isOpen={true}
          onClose={() => setActiveKpiModal(null)}
          title={activeKpiModal.title}
          metricValue={activeKpiModal.metric}
          cards={activeKpiModal.cards}
        />
      )}
    </div>
  );
};
