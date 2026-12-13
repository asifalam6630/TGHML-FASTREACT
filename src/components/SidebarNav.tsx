import React, { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { ModuleTab } from '../types';
import {
  MENU_CATALOG,
  MENU_GROUPS,
  resolveGoverningMenuId
} from '../config/menuConfig';
import {
  LayoutGrid,
  BarChart3,
  Compass,
  ClipboardCheck,
  Scissors,
  Award,
  Database,
  FileSpreadsheet,
  BookOpen,
  History,
  ShieldCheck,
  ChevronRight,
  Pin,
  PinOff,
  X,
  Lock
} from 'lucide-react';

interface SidebarNavProps {
  isOpen: boolean;
  isPinned: boolean;
  onMouseEnterMenu: () => void;
  onMouseLeaveMenu: () => void;
  onTogglePin: () => void;
  onClose: () => void;
}

const MENU_ICONS: Record<ModuleTab, React.ReactNode> = {
  planning: <LayoutGrid className="w-4 h-4 shrink-0" />,
  reports: <BarChart3 className="w-4 h-4 shrink-0" />,
  engine: <Compass className="w-4 h-4 shrink-0" />,
  production_tracking: <ClipboardCheck className="w-4 h-4 shrink-0" />,
  ie_cad: <Scissors className="w-4 h-4 shrink-0" />,
  operator_skill_matrix: <Award className="w-4 h-4 shrink-0" />,
  orders: <Database className="w-4 h-4 shrink-0" />,
  import: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
  master: <BookOpen className="w-4 h-4 shrink-0" />,
  audit: <History className="w-4 h-4 shrink-0" />,
  user_control: <ShieldCheck className="w-4 h-4 shrink-0" />,
  allocation: <Compass className="w-4 h-4 shrink-0" />,
  factory: <BookOpen className="w-4 h-4 shrink-0" />
};

export const SidebarNav: React.FC<SidebarNavProps> = ({
  isOpen,
  isPinned,
  onMouseEnterMenu,
  onMouseLeaveMenu,
  onTogglePin,
  onClose
}) => {
  const { activeTab, setActiveTab, plans, auditLogs } = useApp();
  const { activeCategory, profile, firebaseUser, effectiveAllowedMenus } = useAuth();

  const isAdmin = activeCategory === 'Admin';
  const isGuest = activeCategory === 'Guest';
  const displayName = profile?.displayName || firebaseUser?.displayName || 'Turag User';
  const governingActive = resolveGoverningMenuId(activeTab);

  const visibleItems = MENU_CATALOG.filter(item => {
    if (item.adminOnly && !isAdmin) return false;
    return effectiveAllowedMenus.includes(item.id);
  });

  const totalApplicableCount = MENU_CATALOG.filter(item => !item.adminOnly || isAdmin).length;

  useEffect(() => {
    if (!isOpen || isPinned) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPinned, onClose]);

  const getCountForMenu = (id: ModuleTab): number | undefined => {
    if (id === 'orders') return plans.length;
    if (id === 'audit') return auditLogs.length;
    return undefined;
  };

  const handleSelectMenu = (id: ModuleTab) => {
    setActiveTab(id);
    if (!isPinned) {
      onClose();
    }
  };

  const showSidebar = isOpen || isPinned;

  return (
    <>
      {/* Left-edge hover activation sensor when auto-hidden */}
      {!showSidebar && (
        <div
          onMouseEnter={onMouseEnterMenu}
          onClick={onMouseEnterMenu}
          role="button"
          tabIndex={0}
          aria-label="Reveal navigation menu"
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onMouseEnterMenu();
            }
          }}
          className="print:hidden fixed top-[53px] bottom-0 left-0 w-3 z-40 group cursor-pointer flex items-center"
        >
          <span
            className="w-2.5 h-16 rounded-r-md bg-[var(--color-surface)] border border-l-0 border-[var(--color-border)] shadow-sm flex items-center justify-center text-[var(--color-text-muted)] group-hover:w-4 group-hover:bg-[var(--color-surface-2)] group-hover:text-[var(--color-text)] transition-all duration-150"
            title="Hover to open menu"
          >
            <ChevronRight className="w-3 h-3 shrink-0" />
          </span>
        </div>
      )}

      {/* Mobile backdrop when open (not pinned) */}
      {isOpen && !isPinned && (
        <div
          onClick={onClose}
          aria-hidden="true"
          className="print:hidden fixed inset-0 top-[53px] bg-slate-950/35 z-40 md:hidden transition-opacity duration-200"
        />
      )}

      {/* Slide-out Auto-Hide Sidebar Drawer */}
      <aside
        aria-label="Main navigation menu"
        onMouseEnter={onMouseEnterMenu}
        onMouseLeave={onMouseLeaveMenu}
        className={`print:hidden fixed top-[53px] bottom-0 left-0 z-50 w-[260px] bg-[var(--color-surface)] border-r border-[var(--color-border)] flex flex-col transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          showSidebar
            ? 'translate-x-0 shadow-xl shadow-slate-950/15 dark:shadow-black/45'
            : '-translate-x-full pointer-events-none shadow-none'
        }`}
      >
        {/* Sidebar Header */}
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="text-[12px] font-bold text-[var(--color-text)] tracking-tight leading-tight">
              Menu List
            </div>
            <div className="text-[10.5px] text-[var(--color-text-muted)] leading-tight mt-0.5 truncate">
              {isPinned ? 'Pinned open' : 'Auto-hides when pointer leaves'}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onTogglePin}
              title={isPinned ? 'Enable auto-hide' : 'Pin sidebar open'}
              aria-label={isPinned ? 'Enable auto-hide' : 'Pin sidebar open'}
              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                isPinned
                  ? 'bg-[#009080]/12 border-[#009080]/35 text-[#007a6c] dark:text-teal-300'
                  : 'border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)]'
              }`}
            >
              {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Hide menu"
              aria-label="Hide menu"
              className="p-1.5 rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] transition-colors cursor-pointer md:hidden"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Grouped Menu List (Filtered by User-Wise UAC Access) */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {visibleItems.length === 0 ? (
            <div className="px-3 py-6 text-center space-y-2">
              <Lock className="w-5 h-5 text-[var(--color-text-muted)] mx-auto" />
              <div className="text-xs font-semibold text-[var(--color-text)]">
                No Menus Assigned
              </div>
              <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
                Ask your Administrator to enable modules for your account in UAC.
              </p>
            </div>
          ) : (
            MENU_GROUPS.map(groupName => {
              const groupItems = visibleItems.filter(item => item.group === groupName);
              if (groupItems.length === 0) return null;
              return (
                <div key={groupName} className="space-y-1">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold text-[var(--color-text-muted)] tracking-tight">
                    {groupName}
                  </div>
                  <div className="space-y-0.5">
                    {groupItems.map(item => {
                      const isActive = governingActive === item.id;
                      const count = getCountForMenu(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectMenu(item.id)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[12.5px] transition-colors cursor-pointer text-left ${
                            isActive
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold shadow-2xs'
                              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] font-medium'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={
                                isActive
                                  ? 'text-white dark:text-slate-900'
                                  : 'text-[var(--color-text-muted)]'
                              }
                            >
                              {MENU_ICONS[item.id]}
                            </span>
                            <span className="truncate whitespace-nowrap">{item.label}</span>
                          </span>
                          {count !== undefined && (
                            <span
                              className={`text-[11px] font-mono tabular-nums shrink-0 ${
                                isActive
                                  ? 'text-slate-300 dark:text-slate-600'
                                  : 'text-[var(--color-text-muted)]'
                              }`}
                            >
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </nav>

        {/* Sidebar Footer: Current User & UAC Access Summary */}
        <div className="px-4 py-3 border-t border-[var(--color-border)] bg-[var(--color-surface-2)]/60 shrink-0 space-y-1">
          <div className="text-[11.5px] font-semibold text-[var(--color-text)] truncate">
            {displayName}
          </div>
          <div className="flex items-center justify-between gap-2 text-[10.5px] text-[var(--color-text-muted)]">
            <span className="truncate">
              {isGuest ? 'Guest · Full Access' : activeCategory || 'Management'}
            </span>
            <span className="font-mono tabular-nums shrink-0">
              {visibleItems.length}/{totalApplicableCount} menus
            </span>
          </div>
        </div>
      </aside>
    </>
  );
};
