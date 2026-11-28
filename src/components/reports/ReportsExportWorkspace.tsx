import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { PlanCard, ProcessKey } from '../../types';
import {
  exportToExcel,
  exportToCSV,
  formatProductionScheduleForExport,
  exportDayWisePlanGridToExcel,
  exportFrpTimelineToExcel
} from '../../utils/exportHelper';
import {
  PROCESS_LABELS,
  PROCESS_ORDER,
  addCalendarDays,
  calcPlanAmountTk,
  calcPlanMinutes,
  formatDisplayShort,
  formatLacCrore,
  getDayOfWeekUtc,
  isWorkingDay
} from '../../utils/planningEngine';
import {
  BarChart3,
  FileSpreadsheet,
  Download,
  Printer,
  Table2,
  AlertTriangle,
  Layers,
  ExternalLink
} from 'lucide-react';
import { ProcessTimelineModal } from '../planning/ProcessTimelineModal';

type ReportTab =
  | 'day_grid'
  | 'frp_timeline'
  | 'exceptions'
  | 'schedule'
  | 'buyer_summary'
  | 'line_workload';

const MONTH_OPTIONS = [
  { value: '2026-10', label: 'October 2026' },
  { value: '2026-11', label: 'November 2026' },
  { value: '2026-12', label: 'December 2026' },
  { value: '2027-01', label: 'January 2027' }
];

export const ReportsExportWorkspace: React.FC = () => {
  const {
    plans,
    lines,
    factories,
    units,
    dailyPlansByCard,
    calendarContext,
    exceptions,
    setActiveTab
  } = useApp();

  const [reportType, setReportType] = useState<ReportTab>('day_grid');

  // Day-wise Plan Grid filters
  const [gridMonth, setGridMonth] = useState<string>('2026-11');
  const [gridProcess, setGridProcess] = useState<ProcessKey>('SEW');
  const [gridFactoryId, setGridFactoryId] = useState<string>('all');

  // FRP Export tab selector
  const allocatedPlans = useMemo(() => plans.filter(p => Boolean(p.lineId)), [plans]);
  const [selectedFrpCardId, setSelectedFrpCardId] = useState<string>(() => allocatedPlans[0]?.id || '');

  // Exceptions tab filters
  const [excSeverityFilter, setExcSeverityFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [excTypeFilter, setExcTypeFilter] = useState<string>('all');

  // Interactive FRP Modal state
  const [modalCard, setModalCard] = useState<PlanCard | null>(null);

  // Working dates for the selected month (Friday off, Saturday working, respecting holidays)
  const monthWorkingDates = useMemo(() => {
    const [year, month] = gridMonth.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const dates: string[] = [];
    for (let d = 1; d <= lastDay; d++) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (isWorkingDay(iso, calendarContext)) {
        dates.push(iso);
      }
    }
    return dates;
  }, [gridMonth, calendarContext]);

  const monthLabel = useMemo(
    () => MONTH_OPTIONS.find(m => m.value === gridMonth)?.label || gridMonth,
    [gridMonth]
  );

  // Build hierarchical Day-Wise Plan Grid rows grouped by Factory -> Unit -> Line -> Priority
  const dayGridStructure = useMemo(() => {
    const lineById = new Map(lines.map(l => [l.id, l]));
    const unitById = new Map(units.map(u => [u.id, u]));
    const factoryById = new Map(factories.map(f => [f.id, f]));

    const activeFactories =
      gridFactoryId === 'all' ? factories : factories.filter(f => f.id === gridFactoryId);

    interface GridOrderRow {
      card: PlanCard;
      lineNo: string;
      dayQtys: Record<string, number>;
      monthPcs: number;
      monthMin: number;
      monthTk: number;
    }
    interface GridLineGroup {
      lineId: string;
      lineNo: string;
      rows: GridOrderRow[];
      totals: { dayQtys: Record<string, number>; pcs: number; min: number; tk: number };
    }
    interface GridUnitGroup {
      unitId: string;
      unitName: string;
      lines: GridLineGroup[];
      totals: { dayQtys: Record<string, number>; pcs: number; min: number; tk: number };
    }
    interface GridFactoryGroup {
      factoryId: string;
      factoryName: string;
      units: GridUnitGroup[];
      totals: { dayQtys: Record<string, number>; pcs: number; min: number; tk: number };
    }

    const factoryGroups: GridFactoryGroup[] = [];
    const grandTotals = { dayQtys: {} as Record<string, number>, pcs: 0, min: 0, tk: 0 };

    const dateSet = new Set(monthWorkingDates);

    activeFactories.forEach(fac => {
      const facLines = lines.filter(
        l => (l.factoryId || 'fac-turag') === fac.id
      );
      const facUnitIds = Array.from(new Set(facLines.map(l => l.unitId || 'unit-turag-01')));

      const unitGroups: GridUnitGroup[] = [];
      const facTotals = { dayQtys: {} as Record<string, number>, pcs: 0, min: 0, tk: 0 };

      facUnitIds.forEach(uid => {
        const unitObj = unitById.get(uid);
        const uLines = facLines.filter(l => (l.unitId || 'unit-turag-01') === uid);
        const lineGroups: GridLineGroup[] = [];
        const unitTotals = { dayQtys: {} as Record<string, number>, pcs: 0, min: 0, tk: 0 };

        uLines.forEach(line => {
          const lCards = allocatedPlans
            .filter(p => p.lineId === line.id)
            .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99) || a.startDate.localeCompare(b.startDate));

          const rows: GridOrderRow[] = [];
          const lineTotals = { dayQtys: {} as Record<string, number>, pcs: 0, min: 0, tk: 0 };

          lCards.forEach(card => {
            const entries = dailyPlansByCard[card.id]?.[gridProcess] || [];
            const dayQtys: Record<string, number> = {};
            let monthPcs = 0;

            entries.forEach(e => {
              if (dateSet.has(e.date) && e.planQty > 0) {
                dayQtys[e.date] = (dayQtys[e.date] || 0) + e.planQty;
                monthPcs += e.planQty;
              }
            });

            if (monthPcs === 0) return;

            const monthMin = calcPlanMinutes(monthPcs, card.smv);
            const cmTk = card.cmPerPc ?? Math.round(card.cm * 120);
            const monthTk = calcPlanAmountTk(monthPcs, cmTk);

            rows.push({
              card,
              lineNo: line.lineNo,
              dayQtys,
              monthPcs,
              monthMin,
              monthTk
            });

            lineTotals.pcs += monthPcs;
            lineTotals.min += monthMin;
            lineTotals.tk += monthTk;
            Object.entries(dayQtys).forEach(([dt, q]) => {
              lineTotals.dayQtys[dt] = (lineTotals.dayQtys[dt] || 0) + q;
            });
          });

          if (rows.length > 0) {
            lineGroups.push({
              lineId: line.id,
              lineNo: line.lineNo,
              rows,
              totals: lineTotals
            });

            unitTotals.pcs += lineTotals.pcs;
            unitTotals.min += lineTotals.min;
            unitTotals.tk += lineTotals.tk;
            Object.entries(lineTotals.dayQtys).forEach(([dt, q]) => {
              unitTotals.dayQtys[dt] = (unitTotals.dayQtys[dt] || 0) + q;
            });
          }
        });

        if (lineGroups.length > 0) {
          unitGroups.push({
            unitId: uid,
            unitName: unitObj?.name || uid,
            lines: lineGroups,
            totals: unitTotals
          });

          facTotals.pcs += unitTotals.pcs;
          facTotals.min += unitTotals.min;
          facTotals.tk += unitTotals.tk;
          Object.entries(unitTotals.dayQtys).forEach(([dt, q]) => {
            facTotals.dayQtys[dt] = (facTotals.dayQtys[dt] || 0) + q;
          });
        }
      });

      if (unitGroups.length > 0) {
        factoryGroups.push({
          factoryId: fac.id,
          factoryName: fac.name,
          units: unitGroups,
          totals: facTotals
        });

        grandTotals.pcs += facTotals.pcs;
        grandTotals.min += facTotals.min;
        grandTotals.tk += facTotals.tk;
        Object.entries(facTotals.dayQtys).forEach(([dt, q]) => {
          grandTotals.dayQtys[dt] = (grandTotals.dayQtys[dt] || 0) + q;
        });
      }
    });

    void lineById;
    void factoryById;
    return { factoryGroups, grandTotals };
  }, [allocatedPlans, lines, factories, units, dailyPlansByCard, monthWorkingDates, gridProcess, gridFactoryId]);

  // Buyer Summary Aggregate Calculations
  const buyerSummaryData = useMemo(() => {
    const map = new Map<
      string,
      { buyer: string; totalPos: number; totalQty: number; sewnQty: number; fobValue: number; cmTkValue: number }
    >();

    plans.forEach(p => {
      const existing = map.get(p.buyer) || {
        buyer: p.buyer,
        totalPos: 0,
        totalQty: 0,
        sewnQty: 0,
        fobValue: 0,
        cmTkValue: 0
      };

      existing.totalPos += 1;
      existing.totalQty += p.orderQty;
      existing.sewnQty += p.sewnQty;
      existing.fobValue += p.orderQty * p.fob;
      existing.cmTkValue += p.orderQty * (p.cmPerPc ?? Math.round(p.cm * 120));

      map.set(p.buyer, existing);
    });

    return Array.from(map.values());
  }, [plans]);

  // Line Workload Aggregate Calculations
  const lineWorkloadData = useMemo(() => {
    return lines.map(line => {
      const linePlans = plans.filter(p => p.lineId === line.id && p.runStatus !== 'Finished');
      const totalPlannedQty = linePlans.reduce((acc, p) => acc + p.orderQty, 0);
      const totalSewnQty = linePlans.reduce((acc, p) => acc + p.sewnQty, 0);

      return {
        lineNo: line.lineNo,
        supervisor: line.supervisor,
        manpower: (line.operators ?? 0) + (line.helpers ?? 0) || line.manpower,
        targetEfficiency: line.targetEfficiency,
        activeOrdersCount: linePlans.length,
        totalPlannedQty,
        totalSewnQty
      };
    });
  }, [plans, lines]);

  // Selected card for FRP Timeline tab
  const selectedFrpCard = useMemo(() => {
    return allocatedPlans.find(p => p.id === selectedFrpCardId) || allocatedPlans[0] || null;
  }, [allocatedPlans, selectedFrpCardId]);

  const selectedFrpDates = useMemo(() => {
    if (!selectedFrpCard) return [];
    const pm = dailyPlansByCard[selectedFrpCard.id];
    if (!pm) return [];
    let minD = '';
    let maxD = '';
    PROCESS_ORDER.forEach(proc => {
      (pm[proc] || []).forEach(e => {
        if (!minD || e.date < minD) minD = e.date;
        if (!maxD || e.date > maxD) maxD = e.date;
      });
    });
    if (!minD || !maxD) return [];
    const list: string[] = [];
    let c = minD;
    let guard = 0;
    while (c <= maxD && guard < 120) {
      list.push(c);
      c = addCalendarDays(c, 1);
      guard++;
    }
    return list;
  }, [selectedFrpCard, dailyPlansByCard]);

  // Filtered exceptions
  const exceptionCodes = useMemo(
    () => Array.from(new Set(exceptions.map(e => e.code))).sort(),
    [exceptions]
  );

  const filteredExceptions = useMemo(() => {
    return exceptions.filter(ex => {
      if (excSeverityFilter !== 'all' && ex.severity !== excSeverityFilter) return false;
      if (excTypeFilter !== 'all' && ex.code !== excTypeFilter) return false;
      return true;
    });
  }, [exceptions, excSeverityFilter, excTypeFilter]);

  const handleExportExcel = () => {
    if (reportType === 'day_grid') {
      exportDayWisePlanGridToExcel({
        plans: allocatedPlans,
        lines,
        factories: gridFactoryId === 'all' ? factories : factories.filter(f => f.id === gridFactoryId),
        units,
        dailyPlansByCard,
        workingDates: monthWorkingDates,
        process: gridProcess,
        monthLabel
      });
    } else if (reportType === 'frp_timeline' && selectedFrpCard) {
      const pm = dailyPlansByCard[selectedFrpCard.id];
      if (pm) {
        const ln = lines.find(l => l.id === selectedFrpCard.lineId)?.lineNo || selectedFrpCard.lineId;
        exportFrpTimelineToExcel({
          card: selectedFrpCard,
          lineNo: ln,
          processPlans: pm,
          dates: selectedFrpDates
        });
      }
    } else if (reportType === 'exceptions') {
      exportToExcel(
        filteredExceptions.map(e => ({
          Severity: e.severity.toUpperCase(),
          Code: e.code,
          'PO / ERP': e.poNumber || '—',
          Line: e.lineNo || '—',
          Message: e.message
        })),
        'Turag_Plan_Exceptions_Report'
      );
    } else if (reportType === 'schedule') {
      const formatted = formatProductionScheduleForExport(plans, lines);
      exportToExcel(formatted, 'Turag_Production_Schedules');
    } else if (reportType === 'buyer_summary') {
      exportToExcel(buyerSummaryData, 'Turag_Buyer_Summary');
    } else {
      exportToExcel(lineWorkloadData, 'Turag_Line_Workload_Report');
    }
  };

  const handleExportCSV = () => {
    if (reportType === 'exceptions') {
      exportToCSV(
        filteredExceptions.map(e => ({
          Severity: e.severity.toUpperCase(),
          Code: e.code,
          'PO / ERP': e.poNumber || '—',
          Line: e.lineNo || '—',
          Message: e.message
        })),
        'Turag_Plan_Exceptions_Report'
      );
    } else if (reportType === 'schedule' || reportType === 'day_grid' || reportType === 'frp_timeline') {
      const formatted = formatProductionScheduleForExport(plans, lines);
      exportToCSV(formatted, 'Turag_Production_Schedules');
    } else if (reportType === 'buyer_summary') {
      exportToCSV(buyerSummaryData, 'Turag_Buyer_Summary');
    } else {
      exportToCSV(lineWorkloadData, 'Turag_Line_Workload_Report');
    }
  };

  return (
    <div className="w-full flex flex-col gap-4 p-4 bg-[var(--color-bg)] text-[var(--color-text)] min-h-[calc(100vh-96px)]">
      {/* Header */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--color-text)] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-indigo-500" />
            <span>Reports, Turag Day-Wise Grid &amp; FRP Export Center</span>
          </h2>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Inspect day-wise Factory/Unit/Line grids, export FRP timelines to Excel, and audit plan exceptions
          </p>
        </div>

        {/* Export Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>
              {reportType === 'day_grid'
                ? 'Export Day-Wise Grid (.xlsx)'
                : reportType === 'frp_timeline'
                ? 'Export FRP (.xlsx)'
                : 'Export Excel (.xlsx)'}
            </span>
          </button>

          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-surface-3)] transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-sky-500" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg hover:bg-[var(--color-surface-3)] transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[var(--color-text-muted)]" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Report Selection Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] text-xs font-semibold">
        {[
          { id: 'day_grid' as ReportTab, label: 'Day-Wise Plan Grid', icon: <Table2 className="w-3.5 h-3.5" /> },
          { id: 'frp_timeline' as ReportTab, label: 'FRP Process Timeline', icon: <Layers className="w-3.5 h-3.5" /> },
          {
            id: 'exceptions' as ReportTab,
            label: `Exceptions (${exceptions.length})`,
            icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
          },
          { id: 'schedule' as ReportTab, label: 'Master Schedule', icon: null },
          { id: 'buyer_summary' as ReportTab, label: 'Buyer Summary', icon: null },
          { id: 'line_workload' as ReportTab, label: 'Line Workload', icon: null }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setReportType(tab.id)}
            className={`flex-1 min-w-[130px] py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              reportType === tab.id
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Report Content Container */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-2xs overflow-hidden flex-1">
        {/* TAB 1: TURAG DAY-WISE PLAN GRID */}
        {reportType === 'day_grid' && (
          <div className="p-4 space-y-4">
            {/* Filters + Lac/Crore KPI Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={gridMonth}
                  onChange={e => setGridMonth(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-semibold text-[var(--color-text)] cursor-pointer"
                >
                  {MONTH_OPTIONS.map(m => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>

                <select
                  value={gridProcess}
                  onChange={e => setGridProcess(e.target.value as ProcessKey)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-sky-500/40 font-semibold text-[var(--color-text)] cursor-pointer"
                >
                  {PROCESS_ORDER.map(pk => (
                    <option key={pk} value={pk}>Process: {PROCESS_LABELS[pk]}</option>
                  ))}
                </select>

                <select
                  value={gridFactoryId}
                  onChange={e => setGridFactoryId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-semibold text-[var(--color-text)] cursor-pointer"
                >
                  <option value="all">Factory: All Factories</option>
                  {factories.map(f => (
                    <option key={f.id} value={f.id}>Factory: {f.name}</option>
                  ))}
                </select>

                <span className="text-[11px] font-mono text-[var(--color-text-muted)] px-2">
                  {monthWorkingDates.length} working days
                </span>
              </div>

              {/* Lac / Crore KPI Summary Chips */}
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <div className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                  <span className="text-[10px] text-[var(--color-text-muted)] block">Total Pcs</span>
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {dayGridStructure.grandTotals.pcs.toLocaleString()} ({formatLacCrore(dayGridStructure.grandTotals.pcs)} pcs)
                  </strong>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                  <span className="text-[10px] text-[var(--color-text-muted)] block">Total Minutes</span>
                  <strong className="text-sky-600 dark:text-sky-400">
                    {dayGridStructure.grandTotals.min.toLocaleString()} ({formatLacCrore(dayGridStructure.grandTotals.min)} min)
                  </strong>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                  <span className="text-[10px] text-[var(--color-text-muted)] block">Total Amount (Tk)</span>
                  <strong className="text-amber-600 dark:text-amber-400">
                    {dayGridStructure.grandTotals.tk.toLocaleString()} ({formatLacCrore(dayGridStructure.grandTotals.tk)} Tk)
                  </strong>
                </div>
              </div>
            </div>

            {/* Scrollable Turag Excel-Style Matrix */}
            <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg max-h-[62vh]">
              <table className="w-full text-left text-[11px] border-collapse whitespace-nowrap">
                <thead className="sticky top-0 z-20 bg-[var(--color-surface-2)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-bold">
                  <tr>
                    <th className="p-2 sticky left-0 z-30 bg-[var(--color-surface-2)] border-r border-[var(--color-border)]">
                      Factory / Unit / Line
                    </th>
                    <th className="p-2">P#</th>
                    <th className="p-2">Buyer</th>
                    <th className="p-2">ERP / PO</th>
                    <th className="p-2">Item</th>
                    <th className="p-2">Route</th>
                    <th className="p-2 text-right">SMV</th>
                    <th className="p-2 text-right border-r border-[var(--color-border)]">Day Target</th>
                    {monthWorkingDates.map(dt => {
                      const isSat = getDayOfWeekUtc(dt) === 6;
                      return (
                        <th
                          key={dt}
                          className={`p-1.5 text-right font-mono text-[10px] border-r border-[var(--color-border)]/50 ${
                            isSat ? 'text-sky-500 bg-sky-500/10' : ''
                          }`}
                        >
                          {formatDisplayShort(dt)}
                        </th>
                      );
                    })}
                    <th className="p-2 text-right font-mono bg-[var(--color-surface-2)]">Month Pcs</th>
                    <th className="p-2 text-right font-mono bg-[var(--color-surface-2)]">Plan Min</th>
                    <th className="p-2 text-right font-mono bg-[var(--color-surface-2)]">Amount (Tk)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {dayGridStructure.factoryGroups.length === 0 ? (
                    <tr>
                      <td
                        colSpan={11 + monthWorkingDates.length}
                        className="p-8 text-center text-[var(--color-text-muted)]"
                      >
                        No scheduled {PROCESS_LABELS[gridProcess]} output in {monthLabel}. Switch month or import the Nov-2026 Turag workbook in Excel Upload.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {dayGridStructure.factoryGroups.map(fac => (
                        <React.Fragment key={fac.factoryId}>
                          {fac.units.map(unit => (
                            <React.Fragment key={`${fac.factoryId}-${unit.unitId}`}>
                              {unit.lines.map(lg => (
                                <React.Fragment key={lg.lineId}>
                                  {lg.rows.map(r => (
                                    <tr
                                      key={r.card.id}
                                      onClick={() => setModalCard(r.card)}
                                      className="hover:bg-[var(--color-surface-2)]/70 cursor-pointer transition-colors"
                                    >
                                      <td className="p-2 sticky left-0 z-10 bg-[var(--color-surface)] border-r border-[var(--color-border)] font-semibold">
                                        <span className="text-[var(--color-text-muted)]">{fac.factoryName} · {unit.unitName} · </span>
                                        <span className="font-mono font-bold text-sky-500">L-{lg.lineNo}</span>
                                      </td>
                                      <td className="p-2 font-mono">{r.card.priority ?? 1}</td>
                                      <td className="p-2 font-semibold">{r.card.buyer}</td>
                                      <td className="p-2 font-mono text-sky-600 dark:text-sky-400 font-bold">
                                        {r.card.erpNos?.join('/') || r.card.poNumber}
                                      </td>
                                      <td className="p-2 max-w-[150px] truncate">{r.card.item || r.card.category}</td>
                                      <td className="p-2">
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                            (r.card.route || 'Solid') === 'Solid'
                                              ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                          }`}
                                        >
                                          {r.card.route || 'Solid'}
                                        </span>
                                      </td>
                                      <td className="p-2 text-right font-mono">{r.card.smv}</td>
                                      <td className="p-2 text-right font-mono font-bold border-r border-[var(--color-border)]">
                                        {(r.card.dayTarget || r.card.plannedPcsPerDay || 0).toLocaleString()}
                                      </td>
                                      {monthWorkingDates.map(dt => {
                                        const val = r.dayQtys[dt];
                                        return (
                                          <td
                                            key={dt}
                                            className={`p-1.5 text-right font-mono border-r border-[var(--color-border)]/40 ${
                                              val
                                                ? gridProcess === 'SEW'
                                                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                                  : 'text-[var(--color-text)] font-semibold'
                                                : 'text-[var(--color-text-muted)]/30'
                                            }`}
                                          >
                                            {val ? val.toLocaleString() : ''}
                                          </td>
                                        );
                                      })}
                                      <td className="p-2 text-right font-mono font-bold">{r.monthPcs.toLocaleString()}</td>
                                      <td className="p-2 text-right font-mono">{r.monthMin.toLocaleString()}</td>
                                      <td className="p-2 text-right font-mono">{r.monthTk.toLocaleString()}</td>
                                    </tr>
                                  ))}

                                  {/* Line Subtotal Row */}
                                  <tr className="bg-[var(--color-surface-2)]/50 font-bold text-[10px]">
                                    <td
                                      colSpan={8}
                                      className="p-1.5 sticky left-0 z-10 bg-[var(--color-surface-2)] border-r border-[var(--color-border)] text-right uppercase text-[var(--color-text-muted)]"
                                    >
                                      Line {lg.lineNo} Total
                                    </td>
                                    {monthWorkingDates.map(dt => (
                                      <td key={dt} className="p-1.5 text-right font-mono border-r border-[var(--color-border)]/40">
                                        {lg.totals.dayQtys[dt] ? lg.totals.dayQtys[dt].toLocaleString() : ''}
                                      </td>
                                    ))}
                                    <td className="p-1.5 text-right font-mono">{lg.totals.pcs.toLocaleString()}</td>
                                    <td className="p-1.5 text-right font-mono">{lg.totals.min.toLocaleString()}</td>
                                    <td className="p-1.5 text-right font-mono">{lg.totals.tk.toLocaleString()}</td>
                                  </tr>
                                </React.Fragment>
                              ))}

                              {/* Unit Subtotal Row */}
                              <tr className="bg-sky-500/10 font-bold text-[11px]">
                                <td
                                  colSpan={8}
                                  className="p-2 sticky left-0 z-10 bg-[var(--color-surface-2)] border-r border-[var(--color-border)] text-right uppercase text-sky-600 dark:text-sky-300"
                                >
                                  {fac.factoryName} · {unit.unitName} Subtotal
                                </td>
                                {monthWorkingDates.map(dt => (
                                  <td key={dt} className="p-1.5 text-right font-mono border-r border-[var(--color-border)]/40">
                                    {unit.totals.dayQtys[dt] ? unit.totals.dayQtys[dt].toLocaleString() : ''}
                                  </td>
                                ))}
                                <td className="p-2 text-right font-mono">{unit.totals.pcs.toLocaleString()}</td>
                                <td className="p-2 text-right font-mono">{unit.totals.min.toLocaleString()}</td>
                                <td className="p-2 text-right font-mono">{unit.totals.tk.toLocaleString()}</td>
                              </tr>
                            </React.Fragment>
                          ))}

                          {/* Factory Subtotal Row */}
                          <tr className="bg-emerald-500/15 font-extrabold text-[11px]">
                            <td
                              colSpan={8}
                              className="p-2 sticky left-0 z-10 bg-[var(--color-surface)] border-r border-[var(--color-border)] text-right uppercase text-emerald-700 dark:text-emerald-300"
                            >
                              {fac.factoryName} Factory Total
                            </td>
                            {monthWorkingDates.map(dt => (
                              <td key={dt} className="p-1.5 text-right font-mono border-r border-[var(--color-border)]/40">
                                {fac.totals.dayQtys[dt] ? fac.totals.dayQtys[dt].toLocaleString() : ''}
                              </td>
                            ))}
                            <td className="p-2 text-right font-mono text-emerald-700 dark:text-emerald-300">
                              {fac.totals.pcs.toLocaleString()}
                            </td>
                            <td className="p-2 text-right font-mono">{fac.totals.min.toLocaleString()}</td>
                            <td className="p-2 text-right font-mono">{fac.totals.tk.toLocaleString()}</td>
                          </tr>
                        </React.Fragment>
                      ))}

                      {/* Grand Total Row */}
                      <tr className="bg-amber-500/15 font-extrabold text-xs border-t-2 border-amber-500/50">
                        <td
                          colSpan={8}
                          className="p-2.5 sticky left-0 z-10 bg-[var(--color-surface)] border-r border-[var(--color-border)] text-right uppercase text-amber-600 dark:text-amber-300"
                        >
                          Grand Total ({monthLabel})
                        </td>
                        {monthWorkingDates.map(dt => (
                          <td key={dt} className="p-1.5 text-right font-mono border-r border-[var(--color-border)]/40">
                            {dayGridStructure.grandTotals.dayQtys[dt]
                              ? dayGridStructure.grandTotals.dayQtys[dt].toLocaleString()
                              : ''}
                          </td>
                        ))}
                        <td className="p-2.5 text-right font-mono">{dayGridStructure.grandTotals.pcs.toLocaleString()}</td>
                        <td className="p-2.5 text-right font-mono">{dayGridStructure.grandTotals.min.toLocaleString()}</td>
                        <td className="p-2.5 text-right font-mono">{dayGridStructure.grandTotals.tk.toLocaleString()}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: FRP PROCESS TIMELINE EXPORT & SUMMARY */}
        {reportType === 'frp_timeline' && (
          <div className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="font-bold text-[var(--color-text-muted)]">Select Allocation:</label>
                <select
                  value={selectedFrpCard?.id || ''}
                  onChange={e => setSelectedFrpCardId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-semibold min-w-[300px] cursor-pointer"
                >
                  {allocatedPlans.map(p => {
                    const ln = lines.find(l => l.id === p.lineId)?.lineNo || p.lineId;
                    return (
                      <option key={p.id} value={p.id}>
                        Line {ln} · P{p.priority ?? 1} · {p.buyer} · ERP {p.erpNos?.join('/') || p.poNumber} ({p.route || 'Solid'}) — {p.orderQty.toLocaleString()} pcs
                      </option>
                    );
                  })}
                </select>
              </div>

              {selectedFrpCard && (
                <button
                  type="button"
                  onClick={() => setModalCard(selectedFrpCard)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Full Interactive FRP Grid</span>
                </button>
              )}
            </div>

            {selectedFrpCard && dailyPlansByCard[selectedFrpCard.id] ? (
              <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] font-bold border-b border-[var(--color-border)]">
                      <th className="p-2.5">FRP Process Row</th>
                      <th className="p-2.5">Start Date</th>
                      <th className="p-2.5">End Date</th>
                      <th className="p-2.5 text-right">Working Days</th>
                      <th className="p-2.5 text-right">1st Day Qty</th>
                      <th className="p-2.5 text-right">Total Plan Pcs</th>
                      <th className="p-2.5 text-right">Actual Pcs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {PROCESS_ORDER.map(proc => {
                      const entries = dailyPlansByCard[selectedFrpCard.id][proc] || [];
                      const active = entries.length > 0;
                      const totalPlan = entries.reduce((s, e) => s + e.planQty, 0);
                      const totalActual = entries.reduce((s, e) => s + (e.actualQty || 0), 0);
                      return (
                        <tr
                          key={proc}
                          className={
                            !active
                              ? 'opacity-45 bg-[var(--color-surface-2)]/30'
                              : proc === 'SEW'
                              ? 'bg-rose-500/10 font-bold'
                              : 'hover:bg-[var(--color-surface-2)]/40'
                          }
                        >
                          <td className="p-2.5 font-bold">
                            <span
                              className={
                                proc === 'SEW'
                                  ? 'text-rose-500'
                                  : proc.includes('SOLID')
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : ''
                              }
                            >
                              {PROCESS_LABELS[proc]}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono">{active ? formatDisplayShort(entries[0].date) : 'N/A'}</td>
                          <td className="p-2.5 font-mono">
                            {active ? formatDisplayShort(entries[entries.length - 1].date) : 'N/A'}
                          </td>
                          <td className="p-2.5 text-right font-mono">{active ? entries.length : '—'}</td>
                          <td className="p-2.5 text-right font-mono">
                            {active ? entries[0].planQty.toLocaleString() : '—'}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold">
                            {active ? totalPlan.toLocaleString() : '—'}
                          </td>
                          <td className="p-2.5 text-right font-mono text-emerald-500">
                            {active ? totalActual.toLocaleString() : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-[var(--color-text-muted)]">
                No allocated orders available to preview FRP timeline.
              </div>
            )}
          </div>
        )}

        {/* TAB 3: EXCEPTIONS REPORT */}
        {reportType === 'exceptions' && (
          <div className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={excSeverityFilter}
                  onChange={e => setExcSeverityFilter(e.target.value as 'all' | 'error' | 'warning')}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-semibold text-[var(--color-text)] cursor-pointer"
                >
                  <option value="all">Severity: All ({exceptions.length})</option>
                  <option value="error">Errors Only ({exceptions.filter(e => e.severity === 'error').length})</option>
                  <option value="warning">Warnings Only ({exceptions.filter(e => e.severity === 'warning').length})</option>
                </select>

                <select
                  value={excTypeFilter}
                  onChange={e => setExcTypeFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-semibold text-[var(--color-text)] cursor-pointer"
                >
                  <option value="all">Code: All Exception Codes</option>
                  {exceptionCodes.map(code => (
                    <option key={code} value={code}>{code}</option>
                  ))}
                </select>
              </div>
              <span className="text-xs text-[var(--color-text-muted)]">
                Showing <strong>{filteredExceptions.length}</strong> exception(s)
              </span>
            </div>

            <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] font-bold border-b border-[var(--color-border)]">
                    <th className="p-2.5">Severity</th>
                    <th className="p-2.5">Code</th>
                    <th className="p-2.5">PO / ERP</th>
                    <th className="p-2.5">Line</th>
                    <th className="p-2.5">Description</th>
                    <th className="p-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {filteredExceptions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-emerald-500 font-semibold">
                        Zero matching exceptions — plan schedule is clean.
                      </td>
                    </tr>
                  ) : (
                    filteredExceptions.map(ex => {
                      const matchedCard = ex.cardId ? plans.find(p => p.id === ex.cardId) : undefined;
                      return (
                        <tr key={ex.id} className="hover:bg-[var(--color-surface-2)]/50">
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                ex.severity === 'error'
                                  ? 'bg-rose-500/15 text-rose-500 border border-rose-500/35'
                                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/35'
                              }`}
                            >
                              {ex.severity}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono text-[11px]">{ex.code}</td>
                          <td className="p-2.5 font-mono font-bold text-sky-500">{ex.poNumber || '—'}</td>
                          <td className="p-2.5 font-mono">{ex.lineNo || 'Unallocated'}</td>
                          <td className="p-2.5">{ex.message}</td>
                          <td className="p-2.5 text-right">
                            {matchedCard && matchedCard.lineId ? (
                              <button
                                type="button"
                                onClick={() => setModalCard(matchedCard)}
                                className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Open FRP
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setActiveTab('allocation')}
                                className="px-2.5 py-1 rounded bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[11px] font-semibold cursor-pointer"
                              >
                                Allocate
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: MASTER PRODUCTION SCHEDULES */}
        {reportType === 'schedule' && (
          <div className="overflow-x-auto p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-[var(--color-text)]">
              Master Production Schedule Report ({plans.length} Records)
            </h3>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] font-bold border-b border-[var(--color-border)]">
                  <th className="p-2.5">ERP / PO</th>
                  <th className="p-2.5">Buyer</th>
                  <th className="p-2.5">Item / Style</th>
                  <th className="p-2.5">Route</th>
                  <th className="p-2.5">Line</th>
                  <th className="p-2.5 text-right">Order Qty</th>
                  <th className="p-2.5 text-right">Day Target</th>
                  <th className="p-2.5">PSD → PED</th>
                  <th className="p-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] font-medium">
                {plans.map(p => {
                  const ln = lines.find(l => l.id === p.lineId)?.lineNo || (p.lineId || 'Unallocated');
                  return (
                    <tr
                      key={p.id}
                      onClick={() => p.lineId && setModalCard(p)}
                      className="hover:bg-[var(--color-surface-2)]/50 cursor-pointer"
                    >
                      <td className="p-2.5 font-bold font-mono text-sky-500">
                        {p.erpNos?.join('/') || p.poNumber}
                      </td>
                      <td className="p-2.5">{p.buyer}</td>
                      <td className="p-2.5">{p.item || `${p.style} (${p.category})`}</td>
                      <td className="p-2.5">{p.route || 'Solid'}</td>
                      <td className="p-2.5 font-mono">{ln}</td>
                      <td className="p-2.5 text-right font-mono font-bold">{p.orderQty.toLocaleString()}</td>
                      <td className="p-2.5 text-right font-mono text-sky-500">
                        {(p.dayTarget || p.plannedPcsPerDay || 0).toLocaleString()}
                      </td>
                      <td className="p-2.5 text-[11px] font-mono text-[var(--color-text-muted)]">
                        {p.startDate} → {p.endDate}
                      </td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                          {p.presentStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 5: BUYER SUMMARY */}
        {reportType === 'buyer_summary' && (
          <div className="overflow-x-auto p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-[var(--color-text)]">
              Buyer Summary &amp; Revenue Matrix ({buyerSummaryData.length} Buyers)
            </h3>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] font-bold border-b border-[var(--color-border)]">
                  <th className="p-2.5">Buyer Name</th>
                  <th className="p-2.5 text-right">Total POs</th>
                  <th className="p-2.5 text-right">Total Order Qty</th>
                  <th className="p-2.5 text-right">Total Sewn Qty</th>
                  <th className="p-2.5 text-right">Total FOB ($)</th>
                  <th className="p-2.5 text-right">Total CM (Tk)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] font-medium">
                {buyerSummaryData.map(b => (
                  <tr key={b.buyer} className="hover:bg-[var(--color-surface-2)]/50">
                    <td className="p-2.5 font-bold">{b.buyer}</td>
                    <td className="p-2.5 text-right font-mono">{b.totalPos}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-sky-500">{b.totalQty.toLocaleString()}</td>
                    <td className="p-2.5 text-right font-mono text-emerald-500">{b.sewnQty.toLocaleString()}</td>
                    <td className="p-2.5 text-right font-mono font-bold">${Math.round(b.fobValue).toLocaleString()}</td>
                    <td className="p-2.5 text-right font-mono text-amber-500 font-bold">
                      {b.cmTkValue.toLocaleString()} Tk ({formatLacCrore(b.cmTkValue)} Tk)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 6: LINE WORKLOAD */}
        {reportType === 'line_workload' && (
          <div className="overflow-x-auto p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider mb-3 text-[var(--color-text)]">
              Line Workload &amp; Manpower Report ({lineWorkloadData.length} Lines)
            </h3>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)] text-[var(--color-text-muted)] font-bold border-b border-[var(--color-border)]">
                  <th className="p-2.5">Line No</th>
                  <th className="p-2.5">Supervisor</th>
                  <th className="p-2.5 text-right">Manpower</th>
                  <th className="p-2.5 text-right">Target Eff %</th>
                  <th className="p-2.5 text-right">Active Orders</th>
                  <th className="p-2.5 text-right">Planned Qty</th>
                  <th className="p-2.5 text-right">Sewn Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] font-medium">
                {lineWorkloadData.map(l => (
                  <tr key={l.lineNo} className="hover:bg-[var(--color-surface-2)]/50">
                    <td className="p-2.5 font-bold font-mono text-sky-500">Line {l.lineNo}</td>
                    <td className="p-2.5">{l.supervisor}</td>
                    <td className="p-2.5 text-right font-mono">{l.manpower} MP</td>
                    <td className="p-2.5 text-right font-mono text-emerald-500 font-bold">{l.targetEfficiency}%</td>
                    <td className="p-2.5 text-right font-mono">{l.activeOrdersCount}</td>
                    <td className="p-2.5 text-right font-mono font-bold">{l.totalPlannedQty.toLocaleString()}</td>
                    <td className="p-2.5 text-right font-mono text-emerald-500">{l.totalSewnQty.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Interactive FRP Process Timeline Modal */}
      <ProcessTimelineModal
        isOpen={Boolean(modalCard)}
        onClose={() => setModalCard(null)}
        card={modalCard}
      />
    </div>
  );
};
