import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { ThemeMode, UserRole, ModuleTab } from '../types';
import {
  LayoutGrid,
  Database,
  FileSpreadsheet,
  Factory,
  BookOpen,
  BarChart3,
  History,
  Workflow,
  Laptop,
  UserCheck,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Sun,
  Moon,
  Waves,
  Trees,
  Square,
  Leaf,
  Zap,
  ShieldCheck
} from 'lucide-react';

interface ThemeOption {
  id: ThemeMode;
  label: string;
  subtitle: string;
  bgSwatch: string;
  accentSwatch: string;
  icon: React.ReactNode;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'light',
    label: 'Light Mode',
    subtitle: 'Day Shift',
    bgSwatch: '#ffffff',
    accentSwatch: '#2563eb',
    icon: <Sun className="w-4 h-4 text-amber-400 fill-amber-400" />
  },
  {
    id: 'dark',
    label: 'Dark Slate',
    subtitle: 'Night Shift',
    bgSwatch: '#0b111e',
    accentSwatch: '#60a5fa',
    icon: <Moon className="w-4 h-4 text-amber-300 fill-amber-300" />
  },
  {
    id: 'navy',
    label: 'Turag Navy',
    subtitle: 'Executive Blue',
    bgSwatch: '#070e1c',
    accentSwatch: '#22d3ee',
    icon: <Waves className="w-4 h-4 text-sky-400" />
  },
  {
    id: 'emerald',
    label: 'Industrial Forest',
    subtitle: 'Eco Garments',
    bgSwatch: '#042118',
    accentSwatch: '#34d399',
    icon: <Trees className="w-4 h-4 text-emerald-400 fill-emerald-500/40" />
  },
  {
    id: 'charcoal',
    label: 'Deep Charcoal',
    subtitle: 'High Contrast',
    bgSwatch: '#0a0a0c',
    accentSwatch: '#22c55e',
    icon: <Square className="w-4 h-4 text-zinc-500 fill-zinc-700" />
  },
  {
    id: 'amber',
    label: 'Warm Amber',
    subtitle: 'Artisan Terracotta',
    bgSwatch: '#14100d',
    accentSwatch: '#f59e0b',
    icon: <Leaf className="w-4 h-4 text-orange-400 fill-orange-500/60" />
  },
  {
    id: 'system',
    label: 'System Default',
    subtitle: 'Auto OS Appearance',
    bgSwatch: '#0f172a',
    accentSwatch: '#3b82f6',
    icon: <Laptop className="w-4 h-4 text-sky-400" />
  }
];

export const Header: React.FC = () => {
  const {
    theme,
    setTheme,
    previewTheme,
    setPreviewTheme,
    userRole,
    setUserRole,
    activeTab,
    setActiveTab,
    plans,
    plants,
    auditLogs,
    resetToDemoData
  } = useApp();

  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
        setPreviewTheme(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setThemeMenuOpen(false);
        setPreviewTheme(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [setPreviewTheme]);

  const activeThemeId = previewTheme ?? theme;
  const activeThemeObj = THEME_OPTIONS.find(t => t.id === activeThemeId) || THEME_OPTIONS[6];
  const savedThemeObj = THEME_OPTIONS.find(t => t.id === theme) || THEME_OPTIONS[6];

  const roles: UserRole[] = [
    'Lead Planner',
    'Merchandiser',
    'Factory Manager',
    'IE Engineer'
  ];

  const tabs: { id: ModuleTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'planning', label: 'Planning Board', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'reports', label: 'Planning Grid', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'orders', label: 'Order Database', icon: <Database className="w-3.5 h-3.5" />, count: plans.length },
    { id: 'import', label: 'Excel Upload', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'allocation', label: 'Line Allocation', icon: <Workflow className="w-3.5 h-3.5" /> },
    { id: 'factory', label: 'Factory & Facilities', icon: <Factory className="w-3.5 h-3.5" />, count: plants.length },
    { id: 'master', label: 'Master Data', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'audit', label: 'Audit Log', icon: <History className="w-3.5 h-3.5" />, count: auditLogs.length },
    { id: 'user_control', label: 'User Control', icon: <ShieldCheck className="w-3.5 h-3.5" /> }
  ];

  return (
    <header className="w-full bg-[var(--color-surface)] text-[var(--color-text)] border-b border-[var(--color-border)] shrink-0 sticky top-0 z-40 transition-colors">
      {/* Row 1: Brand Title + Theme & Role Switchers */}
      <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-4">
        {/* Brand Zone */}
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center shrink-0">
            <img
              src="/assets/aistudio/image_bfec73ab.png"
              alt="TURAG"
              className="h-6 w-auto object-contain select-none"
            />
          </span>
          <span className="h-4 w-px bg-[var(--color-border)]" aria-hidden="true" />
          <span className="text-base font-medium tracking-tight text-[var(--color-text)] whitespace-nowrap shrink-0">
            Turag Planning Board
          </span>
        </div>

        {/* Right Controls: Theme Palette */}
        <div className="flex items-center gap-2.5 text-xs shrink-0">

          {/* Theme Palette Dropdown (Matches image_6087daee.png) */}
          <div className="relative flex items-center gap-2" ref={themeMenuRef}>
            <span className="text-[var(--color-text-muted)] hidden sm:inline">Theme:</span>
            <button
              type="button"
              onClick={() => {
                setThemeMenuOpen(prev => !prev);
                if (themeMenuOpen) setPreviewTheme(null);
              }}
              aria-expanded={themeMenuOpen}
              aria-label="Select Theme Palette"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--color-surface-3)] hover:brightness-110 border border-[var(--color-border)] text-[var(--color-text)] font-medium transition-all cursor-pointer"
            >
              <span className="shrink-0 flex items-center">{savedThemeObj.icon}</span>
              <span className="whitespace-nowrap">{savedThemeObj.label}</span>
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: savedThemeObj.accentSwatch }}
              />
              {themeMenuOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
              )}
            </button>

            {themeMenuOpen && (
              <div
                onMouseLeave={() => setPreviewTheme(null)}
                className="absolute right-0 top-full mt-2 w-72 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] shadow-2xl z-50 overflow-hidden"
              >
                {/* Popover Header */}
                <div className="px-3.5 py-2.5 border-b border-[var(--color-border)] flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--color-text)]">Theme Palette</span>
                  <span className="text-[11px] text-[var(--color-text-muted)]">6 Themes + Auto</span>
                </div>

                {/* Scrollable Theme Options */}
                <div className="max-h-[268px] overflow-y-auto p-1.5 space-y-0.5">
                  {THEME_OPTIONS.map(opt => {
                    const isSelected = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onMouseEnter={() => setPreviewTheme(opt.id)}
                        onClick={() => {
                          setTheme(opt.id);
                          setPreviewTheme(null);
                          setThemeMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--color-surface-3)] ring-1 ring-[var(--color-accent)]/60'
                            : 'hover:bg-[var(--color-surface-3)]/80'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 h-5 flex items-center justify-center shrink-0">
                            {opt.icon}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--color-text)] leading-tight truncate">
                              {opt.label}
                            </div>
                            <div className="text-[10px] text-[var(--color-text-muted)] leading-tight mt-0.5 truncate">
                              {opt.subtitle}
                            </div>
                          </div>
                        </div>

                        {/* Two Swatch Circles */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="w-4 h-4 rounded-full border border-slate-500/40 shadow-2xs"
                            style={{ backgroundColor: opt.bgSwatch }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full shadow-2xs"
                            style={{ backgroundColor: opt.accentSwatch }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Popover Footer */}
                <div className="px-3.5 py-2 border-t border-[var(--color-border)] bg-[var(--color-surface-2)] flex items-center justify-between text-[11px] text-[var(--color-text-muted)]">
                  <span>Saved to your browser</span>
                  <span className="flex items-center gap-1 font-medium">
                    <Zap className="w-3 h-3 text-amber-400 fill-amber-400" />
                    <span>Instant preview</span>
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Subtle Reset Action */}
          <button
            onClick={() => {
              if (confirm('Reset all TURAG planning data to factory demo defaults?')) {
                resetToDemoData();
              }
            }}
            title="Reset Demo Data"
            className="p-1.5 rounded-lg bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2: Module Navigation Tabs */}
      <div className="px-4 pb-2 pt-0.5 overflow-x-auto scrollbar-none">
        <nav className="flex items-center gap-1.5 min-w-max">
          {tabs.map(tab => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold shadow-xs'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-3)] font-medium'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-semibold ${
                      isActive
                        ? 'bg-slate-700 text-slate-100 dark:bg-slate-200 dark:text-slate-900'
                        : 'bg-[var(--color-surface-3)] text-[var(--color-text)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
