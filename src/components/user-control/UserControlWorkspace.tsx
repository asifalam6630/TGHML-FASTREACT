import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import { AccessRole } from '../../types';
import {
  Activity,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  LogIn,
  LogOut,
  Monitor,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck
} from 'lucide-react';

type SessionCategory = 'admin' | 'management' | 'recorder';
type CategoryFilter = 'all' | SessionCategory;
type DateFilter = 'all' | '26 Nov 2026' | '25 Nov 2026' | '24 Nov 2026';
type StatusFilter = 'all' | 'online' | 'logged_out';

interface UserSessionRecord {
  id: string;
  category: SessionCategory;
  userName: string;
  handle: string;
  department: string;
  factoryScope: string;
  loginTime: string;
  loginDate: string;
  logoutTime: string | null;
  logoutDate: string | null;
  durationSec: number;
  status: 'online' | 'logged_out';
  device: string;
  authMethod: string;
}

const STORAGE_KEY = 'turag_v3_user_sessions';

// Baseline historical totals so the dashboard summary mirrors factory-wide historical logs
const HISTORICAL_BASE_COUNTS: Record<SessionCategory, { sessions: number; durationSec: number }> = {
  admin: { sessions: 110, durationSec: 213 * 3600 + 47 * 60 + 42 },
  management: { sessions: 38, durationSec: 127 * 3600 + 22 * 60 + 16 },
  recorder: { sessions: 508, durationSec: 44 * 3600 + 36 * 60 + 18 }
};

const INITIAL_SESSIONS: UserSessionRecord[] = [
  // 1. Admin Login Records
  {
    id: 'adm-1',
    category: 'admin',
    userName: 'System Super Admin',
    handle: '@admin',
    department: 'IT & ERP Systems',
    factoryScope: 'All 5 Units',
    loginTime: '10:31:39 AM',
    loginDate: '26 Nov 2026',
    logoutTime: null,
    logoutDate: null,
    durationSec: 2 * 60 + 37,
    status: 'online',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'adm-2',
    category: 'admin',
    userName: 'System Super Admin',
    handle: '@admin',
    department: 'IT & ERP Systems',
    factoryScope: 'All 5 Units',
    loginTime: '10:31:36 AM',
    loginDate: '26 Nov 2026',
    logoutTime: '10:31:36 AM',
    logoutDate: '26 Nov 2026',
    durationSec: 0,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'adm-3',
    category: 'admin',
    userName: 'System Super Admin',
    handle: '@admin',
    department: 'IT & ERP Systems',
    factoryScope: 'All 5 Units',
    loginTime: '09:08:22 AM',
    loginDate: '26 Nov 2026',
    logoutTime: '09:10:18 AM',
    logoutDate: '26 Nov 2026',
    durationSec: 1 * 60 + 56,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'adm-4',
    category: 'admin',
    userName: 'System Super Admin',
    handle: '@admin',
    department: 'IT & ERP Systems',
    factoryScope: 'All 5 Units',
    loginTime: '08:52:19 AM',
    loginDate: '26 Nov 2026',
    logoutTime: '08:54:50 AM',
    logoutDate: '26 Nov 2026',
    durationSec: 2 * 60 + 31,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'adm-5',
    category: 'admin',
    userName: 'System Super Admin',
    handle: '@admin',
    department: 'IT & ERP Systems',
    factoryScope: 'All 5 Units',
    loginTime: '08:47:06 AM',
    loginDate: '26 Nov 2026',
    logoutTime: null,
    logoutDate: null,
    durationSec: 1 * 3600 + 47 * 60 + 10,
    status: 'online',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'adm-6',
    category: 'admin',
    userName: 'System Super Admin',
    handle: '@admin',
    department: 'IT & ERP Systems',
    factoryScope: 'All 5 Units',
    loginTime: '08:46:40 AM',
    loginDate: '26 Nov 2026',
    logoutTime: '08:49:55 AM',
    logoutDate: '26 Nov 2026',
    durationSec: 3 * 60 + 15,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },

  // 2. Management Login Records
  {
    id: 'mgmt-1',
    category: 'management',
    userName: 'Kazi Selim',
    handle: '@kselim_gm',
    department: 'Factory Management',
    factoryScope: 'Unit 1 & Unit 2',
    loginTime: '09:15:10 AM',
    loginDate: '26 Nov 2026',
    logoutTime: '10:28:40 AM',
    logoutDate: '26 Nov 2026',
    durationSec: 1 * 3600 + 13 * 60 + 30,
    status: 'logged_out',
    device: 'Desktop · Edge',
    authMethod: 'SSO / Password'
  },
  {
    id: 'mgmt-2',
    category: 'management',
    userName: 'Asif Alam',
    handle: '@asif_planner',
    department: 'IE & Planning',
    factoryScope: 'All 5 Units',
    loginTime: '08:05:14 AM',
    loginDate: '26 Nov 2026',
    logoutTime: '09:50:44 AM',
    logoutDate: '26 Nov 2026',
    durationSec: 1 * 3600 + 45 * 60 + 30,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'mgmt-3',
    category: 'management',
    userName: 'Tanvir Ahmed',
    handle: '@tanvir_merch',
    department: 'Merchandising',
    factoryScope: 'Unit 1 · Floor 1-2',
    loginTime: '04:12:00 PM',
    loginDate: '25 Nov 2026',
    logoutTime: '05:45:00 PM',
    logoutDate: '25 Nov 2026',
    durationSec: 1 * 3600 + 33 * 60,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'mgmt-4',
    category: 'management',
    userName: 'Farhana Rahman',
    handle: '@farhana_ops',
    department: 'Operations Director',
    factoryScope: 'All 5 Units',
    loginTime: '01:20:05 PM',
    loginDate: '25 Nov 2026',
    logoutTime: '02:48:05 PM',
    logoutDate: '25 Nov 2026',
    durationSec: 1 * 3600 + 28 * 60,
    status: 'logged_out',
    device: 'Mobile · Safari',
    authMethod: 'Password Login'
  },
  {
    id: 'mgmt-5',
    category: 'management',
    userName: 'Mizanur Chowdhury',
    handle: '@mizan_ie',
    department: 'Industrial Engineering',
    factoryScope: 'Unit 2 · Floor 1-2',
    loginTime: '10:02:18 AM',
    loginDate: '24 Nov 2026',
    logoutTime: '10:44:18 AM',
    logoutDate: '24 Nov 2026',
    durationSec: 42 * 60,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },

  // 3. Data Recorder Login Records
  {
    id: 'rec-1',
    category: 'recorder',
    userName: 'Rafiqul Islam',
    handle: '@rec_floor1',
    department: 'Sewing Production',
    factoryScope: 'Unit 1 · Floor 1',
    loginTime: '08:02:11 AM',
    loginDate: '26 Nov 2026',
    logoutTime: null,
    logoutDate: null,
    durationSec: 2 * 3600 + 31 * 60 + 40,
    status: 'online',
    device: 'Tablet · Chrome',
    authMethod: 'PIN + Password'
  },
  {
    id: 'rec-2',
    category: 'recorder',
    userName: 'Nasreen Akter',
    handle: '@rec_line04',
    department: 'Sewing Production',
    factoryScope: 'Unit 1 · Floor 1',
    loginTime: '08:10:05 AM',
    loginDate: '26 Nov 2026',
    logoutTime: '08:52:25 AM',
    logoutDate: '26 Nov 2026',
    durationSec: 42 * 60 + 20,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'rec-3',
    category: 'recorder',
    userName: 'Kamrul Hassan',
    handle: '@rec_floor2',
    department: 'Quality & Output',
    factoryScope: 'Unit 1 · Floor 2',
    loginTime: '07:55:19 AM',
    loginDate: '26 Nov 2026',
    logoutTime: '08:30:49 AM',
    logoutDate: '26 Nov 2026',
    durationSec: 35 * 60 + 30,
    status: 'logged_out',
    device: 'Tablet · Chrome',
    authMethod: 'PIN + Password'
  },
  {
    id: 'rec-4',
    category: 'recorder',
    userName: 'Tariqul Islam',
    handle: '@rec_unit2',
    department: 'Finishing & Packing',
    factoryScope: 'Unit 2 · Floor 1',
    loginTime: '03:18:00 PM',
    loginDate: '25 Nov 2026',
    logoutTime: '04:05:10 PM',
    logoutDate: '25 Nov 2026',
    durationSec: 47 * 60 + 10,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'rec-5',
    category: 'recorder',
    userName: 'Nusrat Jahan',
    handle: '@rec_line13',
    department: 'Sewing Production',
    factoryScope: 'Unit 2 · Floor 2',
    loginTime: '11:40:12 AM',
    loginDate: '25 Nov 2026',
    logoutTime: '12:04:02 PM',
    logoutDate: '25 Nov 2026',
    durationSec: 23 * 60 + 50,
    status: 'logged_out',
    device: 'Tablet · Chrome',
    authMethod: 'Password Login'
  },
  {
    id: 'rec-6',
    category: 'recorder',
    userName: 'Sohel Rana',
    handle: '@rec_cut01',
    department: 'Cutting Floor',
    factoryScope: 'Unit 2 · Floor 2',
    loginTime: '09:10:00 AM',
    loginDate: '24 Nov 2026',
    logoutTime: '09:27:00 AM',
    logoutDate: '24 Nov 2026',
    durationSec: 17 * 60,
    status: 'logged_out',
    device: 'Desktop · Chrome',
    authMethod: 'Password Login'
  }
];

function formatDurationShort(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

function formatDurationFull(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export const UserControlWorkspace: React.FC = () => {
  const { logAction, accessRole, setAccessRole } = useApp();

  const [sessions, setSessions] = useState<UserSessionRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : INITIAL_SESSIONS;
    } catch {
      return INITIAL_SESSIONS;
    }
  });

  const [includeHistoricalTotals, setIncludeHistoricalTotals] = useState<boolean>(true);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    } catch {
      // ignore storage quota errors
    }
  }, [sessions]);

  // Live tick for active online sessions every 5 seconds
  useEffect(() => {
    const interval = window.setInterval(() => {
      setSessions(prev =>
        prev.map(s => (s.status === 'online' ? { ...s, durationSec: s.durationSec + 5 } : s))
      );
    }, 5000);
    return () => window.clearInterval(interval);
  }, []);

  const categoryStats = useMemo(() => {
    const calc = (cat: SessionCategory) => {
      const list = sessions.filter(s => s.category === cat);
      const online = list.filter(s => s.status === 'online').length;
      const base = includeHistoricalTotals ? HISTORICAL_BASE_COUNTS[cat] : { sessions: 0, durationSec: 0 };
      const totalSessions = base.sessions + list.length;
      const totalDurationSec = base.durationSec + list.reduce((sum, s) => sum + s.durationSec, 0);
      const uniqueUsers = new Set(list.map(s => s.handle)).size;
      return { totalSessions, online, totalDurationSec, uniqueUsers, visibleCount: list.length };
    };
    return {
      admin: calc('admin'),
      management: calc('management'),
      recorder: calc('recorder')
    };
  }, [sessions, includeHistoricalTotals]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter(s => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (dateFilter !== 'all' && s.loginDate !== dateFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (q) {
        const hay = `${s.userName} ${s.handle} ${s.department} ${s.factoryScope} ${s.device} ${s.loginDate}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sessions, categoryFilter, dateFilter, statusFilter, searchQuery]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setSessions(prev =>
      prev.map(s => (s.status === 'online' ? { ...s, durationSec: s.durationSec + 1 } : s))
    );
    window.setTimeout(() => setIsRefreshing(false), 450);
  };

  const handleExportExcel = () => {
    const rows = filteredSessions.map((s, idx) => ({
      '#': idx + 1,
      Category: s.category === 'admin' ? 'Admin' : s.category === 'management' ? 'Management' : 'Data Recorder',
      'User Name': s.userName,
      Handle: s.handle,
      Department: s.department,
      'Factory Scope': s.factoryScope,
      'Login Time': `${s.loginTime} (${s.loginDate})`,
      'Logout / Last Seen': s.status === 'online' ? 'Active Session' : `${s.logoutTime} (${s.logoutDate})`,
      Duration: formatDurationShort(s.durationSec),
      Status: s.status === 'online' ? 'Online Now' : 'Logged Out',
      Device: s.device,
      'Access Method': s.authMethod
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'User Sessions');
    XLSX.writeFile(wb, `TURAG_User_Session_Activity_${new Date().toISOString().slice(0, 10)}.xlsx`);
    logAction('Export', 'User Control', `Exported ${rows.length} user login & session activity records to Excel.`);
  };

  const handleDeleteRecord = (id: string) => {
    const target = sessions.find(s => s.id === id);
    setSessions(prev => prev.filter(s => s.id !== id));
    logAction('Delete', 'User Control', `Removed login session record for ${target?.userName || id} (${target?.handle || ''})`);
  };

  const handleClearHistory = () => {
    setSessions(prev => prev.filter(s => s.status === 'online'));
    setIncludeHistoricalTotals(false);
    setConfirmClearOpen(false);
    logAction('Delete', 'User Control', 'Cleared logged-out user session history records.');
  };

  const allSections: {
    key: SessionCategory;
    order: number;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    badgeTone: string;
  }[] = [
    {
      key: 'admin',
      order: 1,
      title: '1. Admin Login Records',
      subtitle: 'Super Admin authentication, configuration sessions, and stay duration',
      icon: <ShieldCheck className="w-4 h-4 text-amber-500" />,
      badgeTone: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30'
    },
    {
      key: 'management',
      order: 2,
      title: '2. Management Login Records',
      subtitle: 'Executive oversight, planning approval reviews, and factory director sessions',
      icon: <BarChart3 className="w-4 h-4 text-blue-500" />,
      badgeTone: 'bg-blue-500/10 text-blue-700 dark:text-sky-300 border border-blue-500/30'
    },
    {
      key: 'recorder',
      order: 3,
      title: '3. Data Recorder Login Records',
      subtitle: 'Floor data recorder check-ins, hourly output logging, and shift terminal activity',
      icon: <UserCheck className="w-4 h-4 text-teal-500" />,
      badgeTone: 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/30'
    }
  ];

  const sectionsToRender = allSections.filter(sec => categoryFilter === 'all' || categoryFilter === sec.key);

  const handleSwitchAccessRole = (nextRole: AccessRole) => {
    if (nextRole === accessRole) return;
    setAccessRole(nextRole);
    logAction('Update', 'User Control', `Switched active workspace access role to ${nextRole}.`);
  };

  return (
    <div className="w-full min-h-[calc(100vh-92px)] bg-[var(--color-bg)] text-[var(--color-text)] px-4 sm:px-5 py-4 flex flex-col gap-4">
      {/* Active Access Role & Permissions Control Bar */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <h3 className="text-[13px] font-bold text-[var(--color-text)]">
              Active Workspace Access Role &amp; Permission Gating
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/35">
              Active: {accessRole}
            </span>
          </div>
          <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
            {accessRole === 'Admin'
              ? 'Full permissions: add/edit lines & orders, auto-plan, drag/move cards, manual FRP overrides, master offsets & calendar.'
              : accessRole === 'Data Recorder'
              ? 'Floor entry mode: can record daily actual quantities inside the FRP Process Timeline; planning edits & overrides are locked.'
              : 'Executive read-only mode: view Planning Board, FRP timelines, Day-Wise Grid, and export reports without modifying plans.'}
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-1">
          {(['Admin', 'Data Recorder', 'Management'] as AccessRole[]).map(role => {
            const active = accessRole === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => handleSwitchAccessRole(role)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                {role}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top Overview & Filter Card */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        {/* Header Bar */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[16px] font-bold text-[var(--color-text)] tracking-tight leading-snug">
                  User Login &amp; Session Activity Monitor
                </h2>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/35">
                  ADMIN RECORD ONLY
                </span>
              </div>
              <p className="text-[12px] text-[var(--color-text-muted)] mt-0.5">
                Track when every Admin, Management, and Data Recorder logs in, how long they stay active, and when sessions end.
              </p>
            </div>
          </div>

          {/* Right Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] font-semibold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/30 hover:bg-sky-500/20 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] font-semibold bg-[#0f8a7a] hover:bg-[#0d786a] text-white shadow-xs transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>

            {!confirmClearOpen ? (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 hover:bg-rose-500/20 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-[11px]">
                <span className="font-semibold text-rose-600 dark:text-rose-300">Clear logged-out?</span>
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold hover:bg-rose-700 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(false)}
                  className="px-2 py-0.5 rounded bg-[var(--color-surface-2)] text-[var(--color-text)] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 3 Summary KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* Admin Sessions */}
          <div className="bg-[var(--color-surface-2)]/70 border border-[var(--color-border)] rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-amber-600 dark:text-amber-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>ADMIN SESSIONS</span>
              </div>
              {categoryStats.admin.online > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/30">
                  {categoryStats.admin.online} Online
                </span>
              )}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[24px] font-extrabold text-[var(--color-text)] leading-none tabular-nums">
                {categoryStats.admin.totalSessions}
              </span>
              <span className="text-[12px] font-mono text-[var(--color-text-muted)]">
                Total: {formatDurationFull(categoryStats.admin.totalDurationSec)}
              </span>
            </div>
          </div>

          {/* Management Sessions */}
          <div className="bg-[var(--color-surface-2)]/70 border border-[var(--color-border)] rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-blue-600 dark:text-sky-400">
                <BarChart3 className="w-3.5 h-3.5" />
                <span>MANAGEMENT SESSIONS</span>
              </div>
              {categoryStats.management.online > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/30">
                  {categoryStats.management.online} Online
                </span>
              )}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[24px] font-extrabold text-[var(--color-text)] leading-none tabular-nums">
                {categoryStats.management.totalSessions}
              </span>
              <span className="text-[12px] font-mono text-[var(--color-text-muted)]">
                Total: {formatDurationFull(categoryStats.management.totalDurationSec)}
              </span>
            </div>
          </div>

          {/* Data Recorder Sessions */}
          <div className="bg-[var(--color-surface-2)]/70 border border-[var(--color-border)] rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-teal-600 dark:text-teal-400">
                <UserCheck className="w-3.5 h-3.5" />
                <span>DATA RECORDER SESSIONS</span>
              </div>
              {categoryStats.recorder.online > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/30">
                  {categoryStats.recorder.online} Online
                </span>
              )}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[24px] font-extrabold text-[var(--color-text)] leading-none tabular-nums">
                {categoryStats.recorder.totalSessions}
              </span>
              <span className="text-[12px] font-mono text-[var(--color-text-muted)]">
                Total: {formatDurationFull(categoryStats.recorder.totalDurationSec)}
              </span>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs + Search & Dropdowns */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {/* Category Segmented Filter */}
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-1">
            {[
              { id: 'all' as CategoryFilter, label: 'All (3 Categories)' },
              { id: 'admin' as CategoryFilter, label: 'Admin Only' },
              { id: 'management' as CategoryFilter, label: 'Management Only' },
              { id: 'recorder' as CategoryFilter, label: 'Data Recorder Only' }
            ].map(item => {
              const active = categoryFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategoryFilter(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-[12px] transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#0f8a7a] text-white font-semibold shadow-xs'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Right Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 pointer-events-none" />
              <select
                value={dateFilter}
                onChange={e => setDateFilter(e.target.value as DateFilter)}
                className="pl-8 pr-7 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[12px] font-medium text-[var(--color-text)] focus:outline-none focus:border-teal-500 cursor-pointer"
              >
                <option value="all">All Dates</option>
                <option value="26 Nov 2026">26 Nov 2026 (Today)</option>
                <option value="25 Nov 2026">25 Nov 2026</option>
                <option value="24 Nov 2026">24 Nov 2026</option>
              </select>
            </div>

            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as StatusFilter)}
              className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[12px] font-medium text-[var(--color-text)] focus:outline-none focus:border-teal-500 cursor-pointer"
            >
              <option value="all">All Status</option>
              <option value="online">Online Now</option>
              <option value="logged_out">Logged Out</option>
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search user, dept, unit..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[12px] text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] w-48 sm:w-56 focus:outline-none focus:border-teal-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Categorized Session Tables */}
      {sectionsToRender.map(sec => {
        const rows = filteredSessions.filter(s => s.category === sec.key);
        const stats = categoryStats[sec.key];

        return (
          <div
            key={sec.key}
            className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl overflow-hidden shadow-xs"
          >
            {/* Section Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] flex items-center justify-center shrink-0">
                  {sec.icon}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[14px] font-bold text-[var(--color-text)] leading-snug">
                      {sec.title}
                    </h3>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${sec.badgeTone}`}>
                      {stats.totalSessions} Sessions
                    </span>
                    {stats.online > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#0f8a7a] text-white">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-200 animate-pulse" />
                        <span>{stats.online} Online</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                    {sec.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <div className="px-3 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text-muted)]">
                  Unique Users:{' '}
                  <strong className="text-[var(--color-text)] font-bold">{stats.uniqueUsers}</strong>
                </div>
                <div className="px-3 py-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-[var(--color-text-muted)]">
                  Total Stayed:{' '}
                  <strong className="font-mono font-bold text-teal-600 dark:text-teal-400">
                    {formatDurationFull(stats.totalDurationSec)}
                  </strong>
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)]/80 border-b border-[var(--color-border)] text-[10px] font-bold tracking-wider uppercase text-[var(--color-text-muted)]">
                    <th className="py-2.5 px-4 w-10">#</th>
                    <th className="py-2.5 px-4">USER DETAILS</th>
                    <th className="py-2.5 px-4">FACTORY SCOPE</th>
                    <th className="py-2.5 px-4">LOGIN TIME</th>
                    <th className="py-2.5 px-4">LOGOUT / LAST SEEN</th>
                    <th className="py-2.5 px-4 text-right">DURATION</th>
                    <th className="py-2.5 px-4">STATUS</th>
                    <th className="py-2.5 px-4">DEVICE / ACCESS</th>
                    <th className="py-2.5 px-4 text-right w-14">DEL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)] text-[12px]">
                  {rows.map((rec, idx) => {
                    const isOnline = rec.status === 'online';
                    const isMobileOrTablet = rec.device.includes('Mobile') || rec.device.includes('Tablet');

                    return (
                      <tr
                        key={rec.id}
                        className="hover:bg-[var(--color-surface-2)]/60 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-[11px] text-[var(--color-text-muted)]">
                          {idx + 1}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-bold text-[var(--color-text)] leading-tight">
                            {rec.userName}
                          </div>
                          <div className="text-[11px] text-[var(--color-text-muted)] leading-tight mt-0.5">
                            {rec.handle}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/25">
                            {rec.factoryScope}
                          </span>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-mono font-semibold text-[var(--color-text)] leading-tight">
                            <LogIn className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                            <span>{rec.loginTime}</span>
                          </div>
                          <div className="text-[11px] text-[var(--color-text-muted)] pl-5 mt-0.5 leading-tight">
                            {rec.loginDate}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          {isOnline ? (
                            <div className="inline-flex items-center gap-1.5 font-semibold text-teal-600 dark:text-teal-400">
                              <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
                              <span>Active Session</span>
                            </div>
                          ) : (
                            <div>
                              <div className="flex items-center gap-1.5 font-mono font-semibold text-[var(--color-text)] leading-tight">
                                <LogOut className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
                                <span>{rec.logoutTime}</span>
                              </div>
                              <div className="text-[11px] text-[var(--color-text-muted)] pl-5 mt-0.5 leading-tight">
                                {rec.logoutDate}
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-[11px] font-semibold ${
                              isOnline
                                ? 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/30'
                                : 'bg-[var(--color-surface-2)] text-[var(--color-text)] border border-[var(--color-border)]'
                            }`}
                          >
                            <Clock className="w-3 h-3 opacity-80" />
                            <span>{formatDurationShort(rec.durationSec)}</span>
                          </span>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          {isOnline ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/35">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Online Now</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border border-[var(--color-border)]">
                              Logged Out
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-medium text-[var(--color-text)] leading-tight">
                            {isMobileOrTablet ? (
                              <Smartphone className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
                            ) : (
                              <Monitor className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
                            )}
                            <span>{rec.device}</span>
                          </div>
                          <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5 leading-tight">
                            {rec.authMethod}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(rec.id)}
                            title="Delete session record"
                            className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            aria-label={`Delete session record for ${rec.userName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-8 px-4 text-center text-[12px] text-[var(--color-text-muted)]"
                      >
                        No session records match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
};
