import React, { useMemo, useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Pencil,
  RotateCcw,
  Search,
  X
} from 'lucide-react';

type WeeklyHolidayOption = 'friday' | 'saturday' | 'sunday' | 'fri_sat' | 'none';
type CalendarViewMode = 'month' | 'week' | 'schedule';

interface DayOverride {
  isHoliday: boolean;
  regularHours: number;
  regularBreak: number;
  otHours: number;
  otBreak: number;
  label?: string;
}

interface ResolvedDay {
  date: Date;
  dateStr: string;
  dayNum: number;
  dayOfWeek: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isWeeklyHoliday: boolean;
  isHoliday: boolean;
  isManualOverride: boolean;
  grossHours: number;
  netHours: number;
  netMins: number;
  regularHours: number;
  regularBreak: number;
  otHours: number;
  otBreak: number;
  label: string;
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

function formatDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatNum(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '');
}

function isWeeklyHolidayDay(dayOfWeek: number, option: WeeklyHolidayOption): boolean {
  if (option === 'friday') return dayOfWeek === 5;
  if (option === 'saturday') return dayOfWeek === 6;
  if (option === 'sunday') return dayOfWeek === 0;
  if (option === 'fri_sat') return dayOfWeek === 5 || dayOfWeek === 6;
  return false;
}

function getWeeklyHolidayLabel(dayOfWeek: number): string {
  const names = ['Sunday Off', 'Monday Off', 'Tuesday Off', 'Wednesday Off', 'Thursday Off', 'Friday Off', 'Saturday Off'];
  return names[dayOfWeek] || 'Weekly Off';
}

export const WorkingCalendarEngine: React.FC = () => {
  const {
    calendarData,
    lines,
    holidays,
    updateCalendarDay
  } = useApp();

  // Default Shift Configuration values used by roster day resolution & overrides
  const regularHours = 8;
  const regularBreak = 1;
  const plannedOt = 2;
  const otBreak = 0.5;
  const weeklyHoliday: WeeklyHolidayOption = 'friday';

  // Active calendar navigation state (default to November 2026 to match active planning board horizon)
  const [viewYear, setViewYear] = useState<number>(2026);
  const [viewMonth, setViewMonth] = useState<number>(10); // 0-indexed: 10 = November
  const [selectedWeekStart, setSelectedWeekStart] = useState<Date>(() => new Date(2026, 10, 8));
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Manual roster overrides keyed by YYYY-MM-DD
  const [manualOverrides, setManualOverrides] = useState<Record<string, DayOverride>>({});

  // Day edit modal state
  const [editingDateStr, setEditingDateStr] = useState<string | null>(null);
  const [editIsHoliday, setEditIsHoliday] = useState<boolean>(false);
  const [editRegularHours, setEditRegularHours] = useState<number>(8);
  const [editRegularBreak, setEditRegularBreak] = useState<number>(1);
  const [editOtHours, setEditOtHours] = useState<number>(2);
  const [editOtBreak, setEditOtBreak] = useState<number>(0.5);
  const [editEfficiencyOverride, setEditEfficiencyOverride] = useState<string>('');
  const [editLabel, setEditLabel] = useState<string>('');

  const activeLineCount = useMemo(
    () => lines.filter(l => l.status === 'Active').length || lines.length,
    [lines]
  );

  // Formula: Net Production Hours = Regular Hours - Regular Break + OT Hours - OT Break
  const netProductionHours = Math.max(
    0,
    Number((regularHours - regularBreak + plannedOt - otBreak).toFixed(2))
  );

  // Dynamic "Today" reference synced to the live calendar date
  const [todayRefStr, setTodayRefStr] = useState<string>(() => formatDateStr(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = formatDateStr(new Date());
      setTodayRefStr(prev => (prev !== current ? current : prev));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const resolveDay = (date: Date, inCurrentMonth: boolean): ResolvedDay => {
    const dateStr = formatDateStr(date);
    const dayOfWeek = date.getDay();
    const isWeeklyOff = isWeeklyHolidayDay(dayOfWeek, weeklyHoliday);
    const override = manualOverrides[dateStr];
    const stored = calendarData[dateStr];

    if (override) {
      const gross = override.isHoliday ? 0 : Math.max(0, override.regularHours + override.otHours);
      const net = override.isHoliday
        ? 0
        : Math.max(
            0,
            Number((override.regularHours - override.regularBreak + override.otHours - override.otBreak).toFixed(2))
          );
      return {
        date,
        dateStr,
        dayNum: date.getDate(),
        dayOfWeek,
        inCurrentMonth,
        isToday: dateStr === todayRefStr,
        isWeeklyHoliday: isWeeklyOff,
        isHoliday: override.isHoliday,
        isManualOverride: true,
        grossHours: gross,
        netHours: net,
        netMins: Math.round(net * 60),
        regularHours: override.regularHours,
        regularBreak: override.regularBreak,
        otHours: override.otHours,
        otBreak: override.otBreak,
        label:
          override.label ||
          (override.isHoliday ? (isWeeklyOff ? getWeeklyHolidayLabel(dayOfWeek) : 'Factory Holiday') : 'Active Shift')
      };
    }

    // Check Holidays & Friday Working Overrides from AppContext (authoritative for FRP engine)
    const holidayRec = holidays.find(h => h.dateStr === dateStr);
    if (holidayRec) {
      const isHoliday = !holidayRec.isWorkingOverride;
      const gross = isHoliday ? 0 : Math.max(0, regularHours + plannedOt);
      const net = isHoliday ? 0 : netProductionHours;
      return {
        date,
        dateStr,
        dayNum: date.getDate(),
        dayOfWeek,
        inCurrentMonth,
        isToday: dateStr === todayRefStr,
        isWeeklyHoliday: isWeeklyOff,
        isHoliday,
        isManualOverride: true,
        grossHours: gross,
        netHours: net,
        netMins: Math.round(net * 60),
        regularHours: isHoliday ? 0 : regularHours,
        regularBreak: isHoliday ? 0 : regularBreak,
        otHours: isHoliday ? 0 : plannedOt,
        otBreak: isHoliday ? 0 : otBreak,
        label: holidayRec.name
      };
    }

    // Check if stored calendarData explicitly marks a non-weekly holiday
    const storedCustomHoliday = stored && stored.isHoliday && !isWeeklyOff && stored.holidayName && !stored.holidayName.includes('Weekly Holiday');
    const isHoliday = isWeeklyOff || Boolean(storedCustomHoliday);
    const gross = isHoliday ? 0 : Math.max(0, regularHours + plannedOt);
    const net = isHoliday ? 0 : netProductionHours;

    return {
      date,
      dateStr,
      dayNum: date.getDate(),
      dayOfWeek,
      inCurrentMonth,
      isToday: dateStr === todayRefStr,
      isWeeklyHoliday: isWeeklyOff,
      isHoliday,
      isManualOverride: false,
      grossHours: gross,
      netHours: net,
      netMins: Math.round(net * 60),
      regularHours: isHoliday ? 0 : regularHours,
      regularBreak: isHoliday ? 0 : regularBreak,
      otHours: isHoliday ? 0 : plannedOt,
      otBreak: isHoliday ? 0 : otBreak,
      label: isHoliday
        ? isWeeklyOff
          ? getWeeklyHolidayLabel(dayOfWeek)
          : stored?.holidayName || 'Factory Holiday'
        : 'Production Shift'
    };
  };

  // Generate 35 or 42 calendar cells for Month view
  const monthGridDays = useMemo<ResolvedDay[]>(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const lastOfMonth = new Date(viewYear, viewMonth + 1, 0);
    const startPad = firstOfMonth.getDay(); // 0 = SUN
    const totalDaysInMonth = lastOfMonth.getDate();
    const totalCells = startPad + totalDaysInMonth <= 35 ? 35 : 42;

    const cells: ResolvedDay[] = [];
    for (let i = 0; i < totalCells; i++) {
      const dayOffset = i - startPad;
      const d = new Date(viewYear, viewMonth, 1 + dayOffset);
      const inCurrentMonth = d.getMonth() === viewMonth && d.getFullYear() === viewYear;
      cells.push(resolveDay(d, inCurrentMonth));
    }
    return cells;
  }, [viewYear, viewMonth, regularHours, regularBreak, plannedOt, otBreak, weeklyHoliday, manualOverrides, calendarData, holidays, todayRefStr]);

  // Days strictly inside the current month
  const currentMonthDays = useMemo(
    () => monthGridDays.filter(d => d.inCurrentMonth),
    [monthGridDays]
  );

  // Days for Week view
  const weekDays = useMemo<ResolvedDay[]>(() => {
    const start = new Date(selectedWeekStart);
    start.setDate(start.getDate() - start.getDay()); // align to Sunday
    const list: ResolvedDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      list.push(resolveDay(d, d.getMonth() === viewMonth));
    }
    return list;
  }, [selectedWeekStart, viewMonth, regularHours, regularBreak, plannedOt, otBreak, weeklyHoliday, manualOverrides, calendarData, holidays, todayRefStr]);

  // Month stats for badges
  const activeDaysCount = useMemo(
    () => currentMonthDays.filter(d => !d.isHoliday).length,
    [currentMonthDays]
  );

  const manualOverridesCount = useMemo(
    () => currentMonthDays.filter(d => d.isManualOverride).length,
    [currentMonthDays]
  );

  const matchesSearch = (day: ResolvedDay): boolean => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const monthName = MONTH_NAMES[day.date.getMonth()].toLowerCase();
    const weekdayName = WEEKDAYS[day.dayOfWeek].toLowerCase();
    return (
      day.dateStr.includes(q) ||
      String(day.dayNum).includes(q) ||
      monthName.includes(q) ||
      weekdayName.includes(q) ||
      day.label.toLowerCase().includes(q) ||
      (day.isHoliday ? 'holiday off' : 'active working shift').includes(q)
    );
  };

  // Navigation handlers
  const handlePrev = () => {
    if (viewMode === 'week') {
      const next = new Date(selectedWeekStart);
      next.setDate(next.getDate() - 7);
      setSelectedWeekStart(next);
      setViewYear(next.getFullYear());
      setViewMonth(next.getMonth());
    } else {
      if (viewMonth === 0) {
        setViewYear(y => y - 1);
        setViewMonth(11);
      } else {
        setViewMonth(m => m - 1);
      }
    }
  };

  const handleNext = () => {
    if (viewMode === 'week') {
      const next = new Date(selectedWeekStart);
      next.setDate(next.getDate() + 7);
      setSelectedWeekStart(next);
      setViewYear(next.getFullYear());
      setViewMonth(next.getMonth());
    } else {
      if (viewMonth === 11) {
        setViewYear(y => y + 1);
        setViewMonth(0);
      } else {
        setViewMonth(m => m + 1);
      }
    }
  };

  const handleToday = () => {
    const now = new Date();
    setTodayRefStr(formatDateStr(now));
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedWeekStart(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  };

  const openDayEditor = (day: ResolvedDay) => {
    setEditingDateStr(day.dateStr);
    setEditIsHoliday(day.isHoliday);
    setEditRegularHours(day.isHoliday ? regularHours : day.regularHours);
    setEditRegularBreak(day.isHoliday ? regularBreak : day.regularBreak);
    setEditOtHours(day.isHoliday ? plannedOt : day.otHours);
    setEditOtBreak(day.isHoliday ? otBreak : day.otBreak);
    const storedEff = calendarData[day.dateStr]?.efficiencyOverride;
    setEditEfficiencyOverride(storedEff !== undefined ? String(storedEff) : '');
    setEditLabel(day.label);
  };

  const handleSaveDayOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDateStr) return;

    const override: DayOverride = {
      isHoliday: editIsHoliday,
      regularHours: editIsHoliday ? 0 : editRegularHours,
      regularBreak: editIsHoliday ? 0 : editRegularBreak,
      otHours: editIsHoliday ? 0 : editOtHours,
      otBreak: editIsHoliday ? 0 : editOtBreak,
      label: editLabel.trim() || (editIsHoliday ? 'Factory Holiday' : 'Custom Shift')
    };

    setManualOverrides(prev => ({
      ...prev,
      [editingDateStr]: override
    }));

    const parsedEff = editEfficiencyOverride.trim() !== '' ? Number(editEfficiencyOverride) : undefined;
    const validEff = parsedEff !== undefined && Number.isFinite(parsedEff) && parsedEff > 0 && parsedEff <= 100
      ? parsedEff
      : undefined;

    updateCalendarDay(editingDateStr, {
      isHoliday: override.isHoliday,
      workingHours: override.isHoliday ? 0 : Math.max(0, override.regularHours + override.otHours),
      otHours: override.isHoliday ? 0 : override.otHours,
      shifts: override.isHoliday ? 0 : 1,
      holidayName: override.isHoliday ? override.label : undefined,
      isFridayWorkingOverride: !override.isHoliday && new Date(`${editingDateStr}T00:00:00Z`).getUTCDay() === 5,
      efficiencyOverride: override.isHoliday ? undefined : validEff
    });

    setEditingDateStr(null);
  };

  const handleResetDayOverride = () => {
    if (!editingDateStr) return;
    setManualOverrides(prev => {
      const next = { ...prev };
      delete next[editingDateStr];
      return next;
    });

    const parsed = new Date(`${editingDateStr}T00:00:00`);
    const isWeeklyOff = isWeeklyHolidayDay(parsed.getDay(), weeklyHoliday);
    updateCalendarDay(editingDateStr, {
      isHoliday: isWeeklyOff,
      workingHours: isWeeklyOff ? 0 : regularHours + plannedOt,
      otHours: isWeeklyOff ? 0 : plannedOt,
      shifts: isWeeklyOff ? 0 : 1,
      holidayName: isWeeklyOff ? getWeeklyHolidayLabel(parsed.getDay()) : undefined,
      isFridayWorkingOverride: false,
      efficiencyOverride: undefined
    });
    setEditingDateStr(null);
  };

  const editPreviewNetHours = editIsHoliday
    ? 0
    : Math.max(0, Number((editRegularHours - editRegularBreak + editOtHours - editOtBreak).toFixed(2)));

  return (
    <div className="space-y-4">
      {/* Active Factory Working Days & Shift Roster */}
      <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl overflow-hidden">
        {/* Calendar Toolbar */}
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
          {/* Left Toolbar Controls */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-sky-500/15 text-sky-500 border border-sky-500/25">
                <CalendarDays className="w-3.5 h-3.5" />
              </span>
              <span className="text-[14px] font-bold text-[var(--color-text)]">
                Active Factory Working Days &amp; Shift Roster
              </span>
            </div>

            <div className="hidden sm:block h-4 w-px bg-[var(--color-border)]" />

            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-[11px] font-semibold text-[var(--color-text)] hover:bg-[var(--color-surface-3)] transition-colors cursor-pointer"
            >
              Today
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrev}
                className="p-1 rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-3)] transition-colors cursor-pointer"
                aria-label="Previous period"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="p-1 rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-3)] transition-colors cursor-pointer"
                aria-label="Next period"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <span className="text-[15px] font-bold text-[var(--color-text)] min-w-[120px]">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>

            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-[#34d399] border border-emerald-500/25">
              {activeDaysCount} Active Days
            </span>

            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-[#f59e0b] border border-amber-500/30">
              <Pencil className="w-3 h-3" />
              <span>{manualOverridesCount} Manual Roster Overrides</span>
            </span>
          </div>

          {/* Right Toolbar Controls: Search + View Switcher */}
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search dates..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] text-[12px] text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] w-44 sm:w-52 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
              {(['month', 'week', 'schedule'] as CalendarViewMode[]).map(mode => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`px-3 py-1 rounded-md text-[11px] capitalize transition-colors cursor-pointer ${
                    viewMode === mode
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold shadow-xs'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* MONTH VIEW */}
        {viewMode === 'month' && (
          <div className="overflow-x-auto">
            <div className="min-w-[840px]">
              {/* Day of Week Header */}
              <div className="grid grid-cols-7 border-b border-[var(--color-border)] bg-[var(--color-surface)]/60">
                {WEEKDAYS.map((wd, idx) => {
                  const isWeeklyOffCol = isWeeklyHolidayDay(idx, weeklyHoliday);
                  return (
                    <div
                      key={wd}
                      className={`py-2.5 text-center text-[11px] font-bold tracking-wider ${
                        isWeeklyOffCol
                          ? 'text-rose-600 dark:text-[#f43f5e]'
                          : 'text-[var(--color-text-muted)]'
                      }`}
                    >
                      {wd}
                    </div>
                  );
                })}
              </div>

              {/* Calendar Matrix */}
              <div className="grid grid-cols-7">
                {monthGridDays.map((day, index) => {
                  const isMatch = matchesSearch(day);
                  const isLastCol = (index + 1) % 7 === 0;

                  return (
                    <div
                      key={day.dateStr}
                      onClick={() => openDayEditor(day)}
                      className={`min-h-[108px] p-2 border-b border-[var(--color-border)] ${
                        isLastCol ? '' : 'border-r'
                      } flex flex-col justify-between transition-colors cursor-pointer hover:bg-[var(--color-surface-3)]/40 ${
                        !day.inCurrentMonth ? 'opacity-50 bg-[var(--color-surface)]/30' : ''
                      } ${!isMatch ? 'opacity-25' : ''}`}
                    >
                      {/* Top Row: Day Number + Override Indicators */}
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`text-[12px] font-bold leading-none ${
                            day.isToday
                              ? 'inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-sky-500 text-white'
                              : day.inCurrentMonth
                                ? 'text-[var(--color-text)]'
                                : 'text-[var(--color-text-muted)]'
                          }`}
                        >
                          {day.dayNum}
                        </span>

                        {day.isManualOverride && (
                          <div className="flex items-center gap-1" title="Manual roster override">
                            <Pencil className="w-3 h-3 text-amber-500" />
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                day.isHoliday ? 'bg-rose-500' : 'bg-emerald-400'
                              }`}
                            />
                          </div>
                        )}
                      </div>

                      {/* Middle Status Pill Card */}
                      {day.isHoliday ? (
                        <div className="rounded-md px-2 py-1.5 bg-rose-500/[0.11] border border-rose-500/20 border-l-2 border-l-rose-500">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-[#f43f5e] truncate">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                            <span className="truncate">{day.label}</span>
                          </div>
                          <div className="text-[10px] text-rose-600/75 dark:text-rose-400/75 mt-0.5 truncate">
                            Roster Off (0 mins)
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-md px-2 py-1.5 bg-emerald-500/[0.12] border border-emerald-500/25 border-l-2 border-l-emerald-400">
                          <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-emerald-700 dark:text-[#34d399]">
                            <span className="truncate">{day.label}</span>
                            <span className="shrink-0">{formatNum(day.grossHours)}h</span>
                          </div>
                          <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 mt-0.5 truncate">
                            {day.netMins} Net Mins &middot; {activeLineCount} Lines
                          </div>
                        </div>
                      )}

                      {/* Bottom Right Minutes Footer */}
                      <div className="text-right text-[10px] font-mono text-[var(--color-text-muted)] mt-1.5">
                        {day.netMins}m
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* WEEK VIEW */}
        {viewMode === 'week' && (
          <div className="overflow-x-auto">
            <div className="grid grid-cols-7 min-w-[840px] divide-x divide-[var(--color-border)]">
              {weekDays.map(day => {
                const isWeeklyOffCol = isWeeklyHolidayDay(day.dayOfWeek, weeklyHoliday);
                const isMatch = matchesSearch(day);
                return (
                  <div
                    key={day.dateStr}
                    onClick={() => openDayEditor(day)}
                    className={`p-3.5 min-h-[220px] flex flex-col justify-between cursor-pointer hover:bg-[var(--color-surface-3)]/40 transition-colors ${
                      !isMatch ? 'opacity-25' : ''
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <div
                            className={`text-[10px] font-bold tracking-wider ${
                              isWeeklyOffCol
                                ? 'text-rose-600 dark:text-[#f43f5e]'
                                : 'text-[var(--color-text-muted)]'
                            }`}
                          >
                            {WEEKDAYS[day.dayOfWeek]}
                          </div>
                          <div className="text-[16px] font-bold text-[var(--color-text)]">
                            {day.dayNum} {MONTH_NAMES[day.date.getMonth()].slice(0, 3)}
                          </div>
                        </div>
                        {day.isManualOverride && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-semibold">
                            <Pencil className="w-2.5 h-2.5" />
                            Override
                          </span>
                        )}
                      </div>

                      {day.isHoliday ? (
                        <div className="rounded-lg p-2.5 bg-rose-500/[0.11] border border-rose-500/20 border-l-2 border-l-rose-500 space-y-1">
                          <div className="text-[11px] font-bold text-rose-600 dark:text-[#f43f5e]">
                            {day.label}
                          </div>
                          <div className="text-[10px] text-rose-600/75 dark:text-rose-400/75">
                            Roster Off (0 mins)
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg p-2.5 bg-emerald-500/[0.12] border border-emerald-500/25 border-l-2 border-l-emerald-400 space-y-1">
                          <div className="flex justify-between text-[11px] font-bold text-emerald-700 dark:text-[#34d399]">
                            <span>{day.label}</span>
                            <span>{formatNum(day.grossHours)}h</span>
                          </div>
                          <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">
                            Reg {formatNum(day.regularHours)}h &minus; {formatNum(day.regularBreak)}h
                          </div>
                          <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">
                            OT {formatNum(day.otHours)}h &minus; {formatNum(day.otBreak)}h
                          </div>
                          <div className="text-[10px] font-semibold text-emerald-700 dark:text-[#34d399] pt-1 border-t border-emerald-500/20">
                            {day.netMins} Net Mins &middot; {activeLineCount} Lines
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="text-[10px] text-[var(--color-text-muted)] pt-3 flex items-center justify-between">
                      <span>Click to edit</span>
                      <span className="font-mono font-semibold">{day.netMins}m</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SCHEDULE VIEW */}
        {viewMode === 'schedule' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="bg-[var(--color-surface)]/70 border-b border-[var(--color-border)] text-[11px] font-semibold text-[var(--color-text-muted)]">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Day</th>
                  <th className="py-2.5 px-4">Roster Status</th>
                  <th className="py-2.5 px-4">Gross Shift</th>
                  <th className="py-2.5 px-4">Net Capacity</th>
                  <th className="py-2.5 px-4">Active Lines</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {currentMonthDays.filter(matchesSearch).map(day => (
                  <tr
                    key={day.dateStr}
                    className="hover:bg-[var(--color-surface-3)]/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono font-bold text-sky-600 dark:text-[#38bdf8]">
                      {day.dateStr}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-[var(--color-text)]">
                      {WEEKDAYS[day.dayOfWeek]}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${
                            day.isHoliday
                              ? 'bg-rose-500/15 text-rose-600 dark:text-[#f43f5e] border border-rose-500/20'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-[#34d399] border border-emerald-500/20'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              day.isHoliday ? 'bg-rose-500' : 'bg-emerald-400'
                            }`}
                          />
                          {day.label}
                        </span>
                        {day.isManualOverride && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-500">
                            <Pencil className="w-2.5 h-2.5" />
                            Override
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[var(--color-text)]">
                      {day.isHoliday ? '0h' : `${formatNum(day.grossHours)}h`}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-emerald-600 dark:text-[#22c58b]">
                      {day.isHoliday ? '0m' : `${formatNum(day.netHours)}h (${day.netMins}m)`}
                    </td>
                    <td className="py-2.5 px-4 text-[var(--color-text-muted)]">
                      {day.isHoliday ? '0 Lines' : `${activeLineCount} Lines`}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openDayEditor(day)}
                        className="text-[11px] font-semibold text-sky-600 dark:text-[#38bdf8] hover:underline cursor-pointer"
                      >
                        Configure
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Day Roster Override Modal */}
      {editingDateStr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-5 w-full max-w-md shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h4 className="text-[14px] font-bold text-[var(--color-text)]">
                  Manual Roster Override &middot; <span className="font-mono text-sky-500">{editingDateStr}</span>
                </h4>
                <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                  Override default shift parameters or mark this date as a factory holiday
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDateStr(null)}
                className="p-1 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDayOverride} className="space-y-4 text-[12px]">
              {/* Status Switch */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setEditIsHoliday(false);
                    if (editLabel.toLowerCase().includes('holiday') || editLabel.toLowerCase().includes('off')) {
                      setEditLabel('Production Shift');
                    }
                  }}
                  className={`py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                    !editIsHoliday
                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-[#34d399] border border-emerald-500/35'
                      : 'text-[var(--color-text-muted)]'
                  }`}
                >
                  Active Working Day
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditIsHoliday(true);
                    if (!editLabel || editLabel === 'Production Shift' || editLabel === 'Active Shift') {
                      setEditLabel('Factory Holiday');
                    }
                  }}
                  className={`py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                    editIsHoliday
                      ? 'bg-rose-500/20 text-rose-600 dark:text-[#f43f5e] border border-rose-500/35'
                      : 'text-[var(--color-text-muted)]'
                  }`}
                >
                  Holiday / Roster Off
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                  Roster Label / Note
                </label>
                <input
                  type="text"
                  value={editLabel}
                  onChange={e => setEditLabel(e.target.value)}
                  placeholder={editIsHoliday ? 'e.g. Factory Holiday, Govt Holiday' : 'e.g. Production Shift, Special OT'}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] focus:outline-none focus:border-sky-500"
                />
              </div>

              {!editIsHoliday && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Regular Hours
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={24}
                      step={0.5}
                      value={editRegularHours}
                      onChange={e => setEditRegularHours(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-bold text-sky-600 dark:text-[#38bdf8]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Regular Break (hrs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      step={0.25}
                      value={editRegularBreak}
                      onChange={e => setEditRegularBreak(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-bold text-amber-600 dark:text-[#f59e0b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Planned OT (hrs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={12}
                      step={0.5}
                      value={editOtHours}
                      onChange={e => setEditOtHours(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-bold text-emerald-600 dark:text-[#22c58b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      OT Break (hrs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      step={0.25}
                      value={editOtBreak}
                      onChange={e => setEditOtBreak(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-bold text-amber-600 dark:text-[#f59e0b]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Date-Specific Efficiency Override % (Optional — leave blank for line default)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      placeholder="e.g. 55 (Training / Style Changeover Day)"
                      value={editEfficiencyOverride}
                      onChange={e => setEditEfficiencyOverride(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono font-bold text-indigo-500"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[11px]">
                <span className="text-[var(--color-text-muted)]">Calculated Net Capacity</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-[#22c58b]">
                  {formatNum(editPreviewNetHours)} hrs ({Math.round(editPreviewNetHours * 60)} mins)
                </span>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--color-border)]">
                {manualOverrides[editingDateStr] ? (
                  <button
                    type="button"
                    onClick={handleResetDayOverride}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset to Default</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingDateStr(null)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text)] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold cursor-pointer"
                  >
                    Save Override
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
