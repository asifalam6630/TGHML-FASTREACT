import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where
} from 'firebase/firestore';
import { useApp } from '../../context/AppContext';
import {
  useAuth,
  AuthUserProfile,
  LoginCategory,
  AccountStatus
} from '../../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { AccessRole, ModuleTab } from '../../types';
import { apiUrl, isStaticHostWithoutApi } from '../../utils/apiUrl';
import { GuestAccessManager } from './GuestAccessManager';
import { UserMenuAccessManager } from './UserMenuAccessManager';
import {
  ALL_MENU_IDS,
  getDefaultMenusForCategory,
  MENU_ACCESS_PRESETS,
  MENU_CATALOG,
  OPERATIONAL_MENU_IDS,
  resolveEffectiveMenus
} from '../../config/menuConfig';
import {
  Activity,
  AlertCircle,
  BadgeCheck,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  ListChecks,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Monitor,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Ticket,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  X
} from 'lucide-react';

type UcpTab = 'directory' | 'menu_access' | 'guest' | 'permissions' | 'sessions';
type SessionCategory = 'admin' | 'management' | 'user' | 'guest';
type CategoryFilter = 'all' | SessionCategory;
type PanelFilter = 'all' | LoginCategory;
type StatusFilter = 'all' | 'online' | 'logged_out';
type AccountStatusFilter = 'all' | AccountStatus;

interface FirestoreSessionDoc {
  sessionId: string;
  userId: string;
  userName: string;
  email: string;
  category: LoginCategory;
  department?: string;
  status: 'online' | 'logged_out';
  device?: string;
  loginAt?: Timestamp | null;
  logoutAt?: Timestamp | null;
  durationSec?: number;
}

interface PortalSessionApiRecord {
  sessionId: string;
  userId: string;
  username: string;
  userName: string;
  email: string;
  category: LoginCategory;
  department: string;
  unitScope?: string;
  status: 'online' | 'logged_out';
  device: string;
  loginAt: string;
  logoutAt: string | null;
  durationSec: number;
}

interface UserSessionRecord {
  id: string;
  source: 'firestore' | 'portal';
  category: SessionCategory;
  userName: string;
  handle: string;
  department: string;
  factoryScope: string;
  loginTime: string;
  loginDate: string;
  loginTimestampMs: number;
  logoutTime: string | null;
  logoutDate: string | null;
  durationSec: number;
  status: 'online' | 'logged_out';
  device: string;
  authMethod: string;
}

interface UserFormState {
  mode: 'create' | 'edit';
  targetUid?: string;
  targetSource?: 'portal' | 'google';
  username: string;
  displayName: string;
  employeeId: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  unitScope: string;
  category: LoginCategory;
  status: AccountStatus;
  password: string;
  confirmPassword: string;
  useCustomMenus: boolean;
  allowedMenus: ModuleTab[];
}

const DEPARTMENT_OPTIONS = [
  'IE & Planning',
  'Factory Management',
  'Production Floor',
  'CAD & Sample',
  'Merchandising',
  'Quality Assurance',
  'Cutting & Store',
  'HR & Admin'
];

const UNIT_SCOPE_OPTIONS = [
  'All Units',
  'Executive Overview',
  'Unit 1',
  'Unit 2',
  'Unit 3',
  'Unit 4',
  'Unit 5'
];

const PANEL_META: Record<
  LoginCategory,
  {
    title: string;
    shortTitle: string;
    subtitle: string;
    badgeClass: string;
    activeBtnClass: string;
    accentText: string;
  }
> = {
  Admin: {
    title: 'Admin Panel',
    shortTitle: 'Admin',
    subtitle: 'Full ERP configuration, planning edits, master data, and UCP user & password control',
    badgeClass:
      'bg-[#009080]/12 text-[#007a6c] dark:text-teal-300 border border-[#009080]/30',
    activeBtnClass: 'bg-[#009080] text-white',
    accentText: 'text-[#009080]'
  },
  Management: {
    title: 'Management Panel',
    shortTitle: 'Management',
    subtitle: 'Executive oversight across Planning Board, Planning Grid, analytics, and reports',
    badgeClass:
      'bg-blue-500/12 text-blue-700 dark:text-sky-300 border border-blue-500/30',
    activeBtnClass: 'bg-blue-600 text-white',
    accentText: 'text-blue-600 dark:text-sky-400'
  },
  User: {
    title: 'User Panel',
    shortTitle: 'User',
    subtitle: 'Standard operational access for floor teams, order viewing, and daily tracking',
    badgeClass:
      'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
    activeBtnClass: 'bg-emerald-600 text-white',
    accentText: 'text-emerald-600 dark:text-emerald-400'
  },
  Guest: {
    title: 'Guest Panel',
    shortTitle: 'Guest',
    subtitle: 'Direct passwordless guest access with full planning module controls (UCP stays Admin-only)',
    badgeClass:
      'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/30',
    activeBtnClass: 'bg-amber-600 text-white',
    accentText: 'text-amber-600 dark:text-amber-400'
  }
};

const PERMISSION_MATRIX: {
  module: string;
  description: string;
  admin: 'Full Control' | 'View & Export' | 'View Only' | 'No Access';
  management: 'Full Control' | 'View & Export' | 'View Only' | 'No Access';
  user: 'Full Control' | 'View & Export' | 'View Only' | 'No Access';
  guest: 'Full Control' | 'View & Export' | 'View Only' | 'No Access';
}[] = [
  {
    module: 'Planning Board & Gantt',
    description: 'Schedule allocation, style drag-drop, split PO, and line balancing',
    admin: 'Full Control',
    management: 'View & Export',
    user: 'View Only',
    guest: 'Full Control'
  },
  {
    module: 'Planning Grid & Reports',
    description: 'KPI dashboard, target vs actual efficiency, and Excel exports',
    admin: 'Full Control',
    management: 'View & Export',
    user: 'View & Export',
    guest: 'Full Control'
  },
  {
    module: 'Line Allocation Engine',
    description: 'Automated capacity simulation and line assignments',
    admin: 'Full Control',
    management: 'View Only',
    user: 'View Only',
    guest: 'Full Control'
  },
  {
    module: 'IE & CAD / Operation Bulletin',
    description: 'SMV bulletins, operator skill matrix, and learning curve forecasts',
    admin: 'Full Control',
    management: 'View & Export',
    user: 'View Only',
    guest: 'Full Control'
  },
  {
    module: 'Order Database & Excel Upload',
    description: 'Create, import, edit, and synchronize buyer PO schedules',
    admin: 'Full Control',
    management: 'View & Export',
    user: 'View Only',
    guest: 'Full Control'
  },
  {
    module: 'Master Data & Style Library',
    description: 'Factory lines, machines, buyers, styles, and calendar holidays',
    admin: 'Full Control',
    management: 'View Only',
    user: 'View Only',
    guest: 'Full Control'
  },
  {
    module: 'Audit Trail',
    description: 'System-wide change history and operator timestamps',
    admin: 'Full Control',
    management: 'View & Export',
    user: 'View Only',
    guest: 'Full Control'
  },
  {
    module: 'UCP — User Control & Guest Access',
    description: 'Create/edit users, assign panels, issue/revoke Guest Passes, reset passwords',
    admin: 'Full Control',
    management: 'No Access',
    user: 'No Access',
    guest: 'No Access'
  }
];

function mapCategoryToSessionKey(category: LoginCategory): SessionCategory {
  if (category === 'Admin') return 'admin';
  if (category === 'User') return 'user';
  if (category === 'Guest') return 'guest';
  return 'management';
}

function categorySortOrder(cat: LoginCategory): number {
  if (cat === 'Admin') return 0;
  if (cat === 'Management') return 1;
  if (cat === 'User') return 2;
  return 3;
}

function formatDateParts(ts?: Timestamp | string | null): { time: string; date: string; ms: number } {
  let dateObj: Date;
  if (typeof ts === 'string') {
    const parsed = new Date(ts);
    dateObj = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  } else if (ts && typeof ts.toDate === 'function') {
    dateObj = ts.toDate();
  } else {
    dateObj = new Date();
  }
  const time = dateObj.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
  const date = dateObj.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  return { time, date, ms: dateObj.getTime() };
}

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

function getPasswordStrength(password: string): { label: string; score: number; color: string } {
  if (!password) return { label: '', score: 0, color: 'bg-slate-300' };
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  if (score <= 1) return { label: 'Weak', score: 1, color: 'bg-rose-500' };
  if (score === 2) return { label: 'Fair', score: 2, color: 'bg-amber-500' };
  if (score === 3) return { label: 'Good', score: 3, color: 'bg-blue-500' };
  return { label: 'Strong', score: 4, color: 'bg-emerald-500' };
}

export const UserControlWorkspace: React.FC = () => {
  const { logAction, accessRole, setAccessRole } = useApp();
  const {
    authMethod,
    firebaseUser,
    profile,
    activeCategory,
    guestAccessStatus,
    isAuthorizedAdmin,
    isBootstrappedAdmin,
    getAdminAuthHeader,
    refreshPortalStatus,
    updateUserCategory,
    updateFirestoreUserProfile,
    updateUserMenuAccess
  } = useAuth();

  const [activeSubTab, setActiveSubTab] = useState<UcpTab>('directory');
  const [selectedMenuUserUid, setSelectedMenuUserUid] = useState<string | null>(null);

  // Merged user accounts state (Portal password accounts + Google Firestore accounts)
  const [portalUsers, setPortalUsers] = useState<AuthUserProfile[]>([]);
  const [firestoreUsers, setFirestoreUsers] = useState<AuthUserProfile[]>([]);
  const [portalLoading, setPortalLoading] = useState<boolean>(true);
  const [firestoreLoading, setFirestoreLoading] = useState<boolean>(false);

  // Merged sessions state
  const [portalSessions, setPortalSessions] = useState<UserSessionRecord[]>([]);
  const [firestoreSessions, setFirestoreSessions] = useState<UserSessionRecord[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Directory filters
  const [panelFilter, setPanelFilter] = useState<PanelFilter>('all');
  const [accountStatusFilter, setAccountStatusFilter] = useState<AccountStatusFilter>('all');
  const [userSearch, setUserSearch] = useState<string>('');

  // Row & modal action state
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit User Modal state
  const [userModal, setUserModal] = useState<UserFormState | null>(null);
  const [showModalPassword, setShowModalPassword] = useState<boolean>(false);
  const [savingModal, setSavingModal] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Dedicated Reset Password Modal state
  const [resetPwdTarget, setResetPwdTarget] = useState<AuthUserProfile | null>(null);
  const [resetNewPwd, setResetNewPwd] = useState<string>('');
  const [resetConfirmPwd, setResetConfirmPwd] = useState<string>('');
  const [showResetPwd, setShowResetPwd] = useState<boolean>(false);
  const [resetPwdError, setResetPwdError] = useState<string | null>(null);
  const [savingResetPwd, setSavingResetPwd] = useState<boolean>(false);

  // Session Monitor filters
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Load Portal UCP Users & Sessions (works for BOTH Portal Admin AND Google Admin)
  const loadPortalData = useCallback(async () => {
    if (!isAuthorizedAdmin || isStaticHostWithoutApi()) return;
    setPortalLoading(true);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) {
        setPortalLoading(false);
        return;
      }

      const [usersResp, sessResp] = await Promise.all([
        fetch(apiUrl('/api/auth/users'), { credentials: 'include', headers: authHeader }),
        fetch(apiUrl('/api/auth/sessions'), { credentials: 'include', headers: authHeader })
      ]);

      const usersCt = usersResp.headers.get('content-type') || '';
      if (usersResp.ok && usersCt.includes('application/json')) {
        const data = (await usersResp.json()) as { users?: AuthUserProfile[] };
        setPortalUsers(data.users || []);
      }

      const sessCt = sessResp.headers.get('content-type') || '';
      if (sessResp.ok && sessCt.includes('application/json')) {
        const sData = (await sessResp.json()) as { sessions?: PortalSessionApiRecord[] };
        const mapped: UserSessionRecord[] = (sData.sessions || []).map(item => {
          const loginParts = formatDateParts(item.loginAt);
          const logoutParts = item.logoutAt ? formatDateParts(item.logoutAt) : null;
          return {
            id: item.sessionId,
            source: 'portal',
            category: mapCategoryToSessionKey(item.category),
            userName: item.userName || item.username,
            handle: `@${item.username}`,
            department:
              item.department ||
              (item.category === 'Admin'
                ? 'IE & Planning'
                : item.category === 'Management'
                  ? 'Factory Management'
                  : 'Production Floor'),
            factoryScope:
              item.unitScope ||
              (item.category === 'Admin'
                ? 'All Units'
                : item.category === 'Management'
                  ? 'Executive Overview'
                  : 'Unit 1'),
            loginTime: loginParts.time,
            loginDate: loginParts.date,
            loginTimestampMs: loginParts.ms,
            logoutTime: logoutParts ? logoutParts.time : null,
            logoutDate: logoutParts ? logoutParts.date : null,
            durationSec: item.durationSec || 0,
            status: item.status === 'online' ? 'online' : 'logged_out',
            device: item.device || 'Desktop · Browser',
            authMethod: item.category === 'Guest' ? 'Admin Guest Pass' : 'UCP Portal Password'
          };
        });
        setPortalSessions(mapped);
      }
    } catch {
      // ignore transient errors
    } finally {
      setPortalLoading(false);
    }
  }, [getAdminAuthHeader, isAuthorizedAdmin]);

  useEffect(() => {
    if (isAuthorizedAdmin) {
      void loadPortalData();
    }
  }, [isAuthorizedAdmin, loadPortalData]);

  // Live Firestore listener for /users when authenticated via Google
  useEffect(() => {
    if (authMethod !== 'google' || !firebaseUser || !isAuthorizedAdmin) {
      setFirestoreUsers([]);
      setFirestoreLoading(false);
      return;
    }

    setFirestoreLoading(true);
    const usersQuery = isBootstrappedAdmin
      ? query(collection(db, 'users'), limit(100))
      : query(collection(db, 'users'), where('uid', '==', firebaseUser.uid), limit(1));

    const unsubscribe = onSnapshot(
      usersQuery,
      snapshot => {
        const list: AuthUserProfile[] = snapshot.docs.map(d => ({
          ...(d.data() as AuthUserProfile),
          source: 'google'
        }));
        setFirestoreUsers(list);
        setFirestoreLoading(false);
      },
      err => {
        setFirestoreLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    );

    return () => unsubscribe();
  }, [authMethod, firebaseUser, isAuthorizedAdmin, isBootstrappedAdmin]);

  // Live Firestore listener for /loginSessions when authenticated via Google
  useEffect(() => {
    if (authMethod !== 'google' || !firebaseUser || !isAuthorizedAdmin) {
      setFirestoreSessions([]);
      return;
    }

    const sessionsQuery = isBootstrappedAdmin
      ? query(collection(db, 'loginSessions'), limit(120))
      : query(collection(db, 'loginSessions'), where('userId', '==', firebaseUser.uid), limit(60));

    const unsubscribe = onSnapshot(
      sessionsQuery,
      snapshot => {
        const mapped: UserSessionRecord[] = snapshot.docs.map(d => {
          const data = d.data() as FirestoreSessionDoc;
          const loginParts = formatDateParts(data.loginAt);
          const logoutParts = data.logoutAt ? formatDateParts(data.logoutAt) : null;
          return {
            id: d.id,
            source: 'firestore',
            category: mapCategoryToSessionKey(data.category),
            userName: data.userName || 'Turag User',
            handle: data.email || data.userId,
            department:
              data.department ||
              (data.category === 'Admin'
                ? 'IE & Planning'
                : data.category === 'Management'
                  ? 'Factory Management'
                  : 'Production Floor'),
            factoryScope:
              data.category === 'Admin'
                ? 'All Units'
                : data.category === 'Management'
                  ? 'Executive Overview'
                  : 'Unit 1',
            loginTime: loginParts.time,
            loginDate: loginParts.date,
            loginTimestampMs: loginParts.ms,
            logoutTime: logoutParts ? logoutParts.time : null,
            logoutDate: logoutParts ? logoutParts.date : null,
            durationSec: typeof data.durationSec === 'number' ? data.durationSec : 0,
            status: data.status === 'online' ? 'online' : 'logged_out',
            device: data.device || 'Desktop · Browser',
            authMethod: 'Google Sign-In'
          };
        });
        setFirestoreSessions(mapped);
      },
      err => {
        handleFirestoreError(err, OperationType.LIST, 'loginSessions');
      }
    );

    return () => unsubscribe();
  }, [authMethod, firebaseUser, isAuthorizedAdmin, isBootstrappedAdmin]);

  // Live 5-second clock tick for online session durations
  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(interval);
  }, []);

  // Merge portal users + firestore users
  const allUsers = useMemo(() => {
    const merged = [...portalUsers, ...firestoreUsers];
    merged.sort((a, b) => {
      const catDiff = categorySortOrder(a.category) - categorySortOrder(b.category);
      if (catDiff !== 0) return catDiff;
      return (a.displayName || '').localeCompare(b.displayName || '');
    });
    return merged;
  }, [portalUsers, firestoreUsers]);

  const usersLoading = portalLoading && firestoreLoading;

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter(u => {
      if (panelFilter !== 'all' && u.category !== panelFilter) return false;
      const effStatus: AccountStatus = u.status || 'Active';
      if (accountStatusFilter !== 'all' && effStatus !== accountStatusFilter) return false;
      if (q) {
        const hay = `${u.displayName} ${u.username || ''} ${u.employeeId || ''} ${u.email} ${u.phone || ''} ${u.designation || ''} ${u.department} ${u.unitScope || ''} ${u.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allUsers, panelFilter, accountStatusFilter, userSearch]);

  // Merge portal + firestore sessions
  const computedSessions = useMemo(() => {
    const merged = [...portalSessions, ...firestoreSessions].map(s => {
      if (s.status !== 'online') return s;
      const liveElapsed = Math.max(s.durationSec, Math.floor((nowMs - s.loginTimestampMs) / 1000));
      return { ...s, durationSec: liveElapsed };
    });
    merged.sort((a, b) => b.loginTimestampMs - a.loginTimestampMs);
    return merged;
  }, [portalSessions, firestoreSessions, nowMs]);

  const panelStats = useMemo(() => {
    const build = (cat: LoginCategory) => {
      const matchingUsers = allUsers.filter(u => u.category === cat);
      const activeAccounts = matchingUsers.filter(u => (u.status || 'Active') === 'Active').length;
      const sessKey = mapCategoryToSessionKey(cat);
      const onlineSessions = computedSessions.filter(
        s => s.category === sessKey && s.status === 'online'
      ).length;
      return {
        total: matchingUsers.length,
        active: activeAccounts,
        online: onlineSessions
      };
    };
    return {
      Admin: build('Admin'),
      Management: build('Management'),
      User: build('User')
    };
  }, [allUsers, computedSessions]);

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    computedSessions.forEach(s => set.add(s.loginDate));
    return Array.from(set);
  }, [computedSessions]);

  const categoryStats = useMemo(() => {
    const calc = (cat: SessionCategory) => {
      const list = computedSessions.filter(s => s.category === cat);
      const online = list.filter(s => s.status === 'online').length;
      const totalSessions = list.length;
      const totalDurationSec = list.reduce((sum, s) => sum + s.durationSec, 0);
      const uniqueUsers = new Set(list.map(s => s.handle)).size;
      return { totalSessions, online, totalDurationSec, uniqueUsers };
    };
    return {
      admin: calc('admin'),
      management: calc('management'),
      user: calc('user'),
      guest: calc('guest')
    };
  }, [computedSessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedSessions.filter(s => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (dateFilter !== 'all' && s.loginDate !== dateFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (q) {
        const hay = `${s.userName} ${s.handle} ${s.department} ${s.factoryScope} ${s.device} ${s.loginDate}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [computedSessions, categoryFilter, dateFilter, statusFilter, searchQuery]);

  if (activeCategory !== 'Admin' || !isAuthorizedAdmin) {
    return (
      <div className="w-full min-h-[calc(100vh-92px)] bg-[var(--color-bg)] text-[var(--color-text)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-[#009080] mx-auto" />
          <h2 className="text-base font-bold">Admin Access Required</h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            UAC (User Access Control), user-wise menu permissions, password management, and login session logs are restricted to authorized Admin accounts.
          </p>
        </div>
      </div>
    );
  }

  const currentUid = profile?.uid || firebaseUser?.uid;

  const openCreateUserModal = (defaultCat: LoginCategory = 'User') => {
    setModalError(null);
    setShowModalPassword(false);
    setUserModal({
      mode: 'create',
      targetSource: 'portal',
      username: '',
      displayName: '',
      employeeId: '',
      email: '',
      phone: '',
      designation:
        defaultCat === 'Admin'
          ? 'System Administrator'
          : defaultCat === 'Management'
            ? 'Management Executive'
            : 'Planning Operator',
      department:
        defaultCat === 'Admin'
          ? 'IE & Planning'
          : defaultCat === 'Management'
            ? 'Factory Management'
            : 'Production Floor',
      unitScope:
        defaultCat === 'Admin'
          ? 'All Units'
          : defaultCat === 'Management'
            ? 'Executive Overview'
            : 'Unit 1',
      category: defaultCat,
      status: 'Active',
      password: '',
      confirmPassword: '',
      useCustomMenus: false,
      allowedMenus: getDefaultMenusForCategory(defaultCat)
    });
  };

  const openEditUserModal = (u: AuthUserProfile) => {
    const isPortal = u.uid.startsWith('portal_');
    setModalError(null);
    setShowModalPassword(false);
    setUserModal({
      mode: 'edit',
      targetUid: u.uid,
      targetSource: isPortal ? 'portal' : 'google',
      username: u.username || '',
      displayName: u.displayName || '',
      employeeId: u.employeeId || '',
      email: u.email || '',
      phone: u.phone || '',
      designation: u.designation || '',
      department: u.department || 'IE & Planning',
      unitScope: u.unitScope || 'All Units',
      category: u.category,
      status: u.status || 'Active',
      password: '',
      confirmPassword: '',
      useCustomMenus: Array.isArray(u.allowedMenus),
      allowedMenus: resolveEffectiveMenus(u.category, u.allowedMenus)
    });
  };

  const handleSaveUserModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userModal) return;
    setModalError(null);
    setFeedback(null);

    if (userModal.mode === 'create') {
      if (userModal.username.trim().length < 3) {
        setModalError('Username must be at least 3 characters.');
        return;
      }
      if (userModal.password.length < 6) {
        setModalError('Password must be at least 6 characters long.');
        return;
      }
      if (userModal.password !== userModal.confirmPassword) {
        setModalError('Passwords do not match.');
        return;
      }
    } else if (userModal.targetSource === 'portal' && userModal.password.length > 0) {
      if (userModal.password.length < 6) {
        setModalError('New password must be at least 6 characters long.');
        return;
      }
      if (userModal.password !== userModal.confirmPassword) {
        setModalError('New passwords do not match.');
        return;
      }
    }

    setSavingModal(true);
    try {
      const modalAllowedMenus: ModuleTab[] | null = userModal.useCustomMenus
        ? userModal.category === 'Admin' && !userModal.allowedMenus.includes('user_control')
          ? [...userModal.allowedMenus, 'user_control']
          : userModal.allowedMenus.filter(
              id => id !== 'user_control' || userModal.category === 'Admin'
            )
        : null;

      if (userModal.mode === 'create') {
        const authHeader = await getAdminAuthHeader();
        if (!authHeader) {
          setModalError('Admin authentication session is unavailable. Please sign in again.');
          return;
        }
        const resp = await fetch(apiUrl('/api/auth/users'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...authHeader
          },
          body: JSON.stringify({
            username: userModal.username.trim(),
            displayName: userModal.displayName.trim() || userModal.username.trim(),
            employeeId: userModal.employeeId.trim(),
            email: userModal.email.trim(),
            phone: userModal.phone.trim(),
            designation: userModal.designation.trim(),
            department: userModal.department.trim(),
            unitScope: userModal.unitScope.trim(),
            category: userModal.category,
            status: userModal.status,
            password: userModal.password,
            ...(modalAllowedMenus ? { allowedMenus: modalAllowedMenus } : {})
          })
        });
        const data = (await resp.json()) as { error?: string };
        if (!resp.ok) {
          setModalError(data.error || 'Unable to create user account.');
          return;
        }
        setFeedback({
          type: 'success',
          text: `Created ${userModal.category} account for ${userModal.displayName.trim() || userModal.username.trim()} (@${userModal.username.trim().toLowerCase()}).`
        });
        logAction(
          'Create',
          'UAC',
          `Created ${userModal.category} account @${userModal.username.trim().toLowerCase()} (${userModal.displayName.trim()}).`
        );
        setUserModal(null);
        await loadPortalData();
      } else if (userModal.targetSource === 'portal' && userModal.username) {
        const authHeader = await getAdminAuthHeader();
        if (!authHeader) {
          setModalError('Admin authentication session is unavailable.');
          return;
        }
        const payload: Record<string, unknown> = {
          displayName: userModal.displayName.trim(),
          employeeId: userModal.employeeId.trim(),
          email: userModal.email.trim(),
          phone: userModal.phone.trim(),
          designation: userModal.designation.trim(),
          department: userModal.department.trim(),
          unitScope: userModal.unitScope.trim(),
          category: userModal.category,
          status: userModal.status,
          allowedMenus: modalAllowedMenus
        };
        if (userModal.password.length > 0) {
          payload.newPassword = userModal.password;
        }
        const resp = await fetch(apiUrl(`/api/auth/users/${encodeURIComponent(userModal.username)}`), {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...authHeader
          },
          body: JSON.stringify(payload)
        });
        const data = (await resp.json()) as { error?: string };
        if (!resp.ok) {
          setModalError(data.error || 'Unable to update account details.');
          return;
        }
        setFeedback({
          type: 'success',
          text: `Updated user information${userModal.password ? ' and password' : ''} for ${userModal.displayName.trim()} (@${userModal.username}).`
        });
        logAction(
          'Update',
          'UAC',
          `Updated ${userModal.category} account @${userModal.username}${userModal.password ? ' (password reset)' : ''}.`
        );
        setUserModal(null);
        await loadPortalData();
      } else if (userModal.targetUid) {
        await updateFirestoreUserProfile(userModal.targetUid, userModal.email, {
          displayName: userModal.displayName.trim(),
          employeeId: userModal.employeeId.trim(),
          phone: userModal.phone.trim(),
          designation: userModal.designation.trim(),
          department: userModal.department.trim(),
          unitScope: userModal.unitScope.trim(),
          category: userModal.category,
          status: userModal.status,
          allowedMenus: modalAllowedMenus
        });
        setFeedback({
          type: 'success',
          text: `Updated Google account profile for ${userModal.displayName.trim()} (${userModal.email}).`
        });
        logAction(
          'Update',
          'UAC',
          `Updated ${userModal.category} profile for ${userModal.displayName.trim()} (${userModal.email}).`
        );
        setUserModal(null);
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unable to save user details.');
    } finally {
      setSavingModal(false);
    }
  };

  const handleCategoryChange = async (userRow: AuthUserProfile, nextCategory: LoginCategory) => {
    if (userRow.category === nextCategory) return;
    setFeedback(null);
    setUpdatingUid(userRow.uid);
    try {
      await updateUserCategory(userRow.uid, userRow.email, nextCategory);
      if (userRow.uid.startsWith('portal_')) {
        await loadPortalData();
      }
      setFeedback({
        type: 'success',
        text: `Assigned ${userRow.displayName} (${userRow.username ? `@${userRow.username}` : userRow.email}) to ${nextCategory} Panel.`
      });
      logAction('Update', 'UCP', `Assigned ${nextCategory} panel to ${userRow.displayName}.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to update user panel.';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleToggleAccountStatus = async (userRow: AuthUserProfile) => {
    const currentStatus: AccountStatus = userRow.status || 'Active';
    const nextStatus: AccountStatus = currentStatus === 'Active' ? 'Disabled' : 'Active';
    setFeedback(null);
    setUpdatingUid(userRow.uid);
    try {
      if (userRow.uid.startsWith('portal_') && userRow.username) {
        const authHeader = await getAdminAuthHeader();
        if (!authHeader) throw new Error('Admin authentication header unavailable.');
        const resp = await fetch(apiUrl(`/api/auth/users/${encodeURIComponent(userRow.username)}`), {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...authHeader
          },
          body: JSON.stringify({ status: nextStatus })
        });
        const data = (await resp.json()) as { error?: string };
        if (!resp.ok) throw new Error(data.error || 'Unable to change account status.');
        await loadPortalData();
      } else {
        await updateFirestoreUserProfile(userRow.uid, userRow.email, { status: nextStatus });
      }
      setFeedback({
        type: 'success',
        text: `${nextStatus === 'Active' ? 'Enabled' : 'Disabled'} account for ${userRow.displayName}.`
      });
      logAction('Update', 'UCP', `Set account status to ${nextStatus} for ${userRow.displayName}.`);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update account status.'
      });
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwdTarget?.username) return;
    setResetPwdError(null);

    if (resetNewPwd.length < 6) {
      setResetPwdError('Password must be at least 6 characters long.');
      return;
    }
    if (resetNewPwd !== resetConfirmPwd) {
      setResetPwdError('Passwords do not match.');
      return;
    }

    setSavingResetPwd(true);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) {
        setResetPwdError('Admin authentication session unavailable.');
        return;
      }
      const resp = await fetch(apiUrl(`/api/auth/users/${encodeURIComponent(resetPwdTarget.username)}`), {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...authHeader
        },
        body: JSON.stringify({ newPassword: resetNewPwd })
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) {
        setResetPwdError(data.error || 'Unable to reset password.');
        return;
      }
      setFeedback({
        type: 'success',
        text: `Password updated for ${resetPwdTarget.displayName} (@${resetPwdTarget.username}).`
      });
      logAction('Update', 'UCP', `Reset portal password for @${resetPwdTarget.username}.`);
      setResetPwdTarget(null);
      setResetNewPwd('');
      setResetConfirmPwd('');
      await loadPortalData();
    } catch {
      setResetPwdError('Failed to reach authentication server.');
    } finally {
      setSavingResetPwd(false);
    }
  };

  const handleDeletePortalUser = async (userRow: AuthUserProfile) => {
    if (!userRow.username) return;
    setFeedback(null);
    setUpdatingUid(userRow.uid);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) throw new Error('Admin authentication session unavailable.');
      const resp = await fetch(apiUrl(`/api/auth/users/${encodeURIComponent(userRow.username)}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...authHeader
        }
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || 'Unable to delete account.');
      setConfirmDeleteUid(null);
      setFeedback({
        type: 'success',
        text: `Deleted user account ${userRow.displayName} (@${userRow.username}).`
      });
      logAction('Delete', 'UCP', `Deleted portal user @${userRow.username}.`);
      await loadPortalData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete account.'
      });
    } finally {
      setUpdatingUid(null);
    }
  };

  const handlePreviewRoleSwitch = (nextRole: AccessRole) => {
    if (nextRole === accessRole) return;
    setAccessRole(nextRole);
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setNowMs(Date.now());
    void loadPortalData();
    window.setTimeout(() => setIsRefreshing(false), 350);
  };

  const handleExportUsersExcel = () => {
    const rows = filteredUsers.map((u, idx) => ({
      '#': idx + 1,
      'User Panel': u.category,
      'Employee ID': u.employeeId || '—',
      'Full Name': u.displayName,
      Username: u.username ? `@${u.username}` : 'Google OAuth',
      Email: u.email,
      Phone: u.phone || '—',
      Designation: u.designation || '—',
      Department: u.department,
      'Factory / Unit': u.unitScope || 'All Units',
      Status: u.status || 'Active',
      'Auth Type': u.uid.startsWith('portal_') ? 'Portal Password' : 'Google Sign-In',
      'Last Sign-In': u.lastLoginAt
        ? `${formatDateParts(u.lastLoginAt).date} ${formatDateParts(u.lastLoginAt).time}`
        : 'Never'
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'UCP Users');
    XLSX.writeFile(wb, `TURAG_UCP_Users_${new Date().toISOString().slice(0, 10)}.xlsx`);
    logAction('Export', 'UCP', `Exported ${rows.length} UCP user accounts to Excel.`);
  };

  const handleExportSessionsExcel = () => {
    const rows = filteredSessions.map((s, idx) => ({
      '#': idx + 1,
      Panel:
        s.category === 'admin'
          ? 'Admin'
          : s.category === 'user'
            ? 'User'
            : s.category === 'guest'
              ? 'Guest'
              : 'Management',
      'User Name': s.userName,
      'Username / Email': s.handle,
      Department: s.department,
      'Factory Scope': s.factoryScope,
      'Login Time': `${s.loginTime} (${s.loginDate})`,
      'Logout / Last Seen':
        s.status === 'online' ? 'Active Session' : `${s.logoutTime || '-'} (${s.logoutDate || '-'})`,
      Duration: formatDurationShort(s.durationSec),
      Status: s.status === 'online' ? 'Online Now' : 'Logged Out',
      Device: s.device,
      'Access Method': s.authMethod
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'User Sessions');
    XLSX.writeFile(wb, `TURAG_User_Session_Activity_${new Date().toISOString().slice(0, 10)}.xlsx`);
    logAction('Export', 'UCP', `Exported ${rows.length} user session records to Excel.`);
  };

  const handleDeleteSessionRecord = async (rec: UserSessionRecord) => {
    if (rec.source === 'portal') {
      try {
        const authHeader = await getAdminAuthHeader();
        if (!authHeader) return;
        await fetch(apiUrl(`/api/auth/sessions/${encodeURIComponent(rec.id)}`), {
          method: 'DELETE',
          credentials: 'include',
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            ...authHeader
          }
        });
        setPortalSessions(prev => prev.filter(s => s.id !== rec.id));
        logAction('Delete', 'UCP', `Removed portal session record for ${rec.userName} (${rec.handle}).`);
      } catch {
        // ignore
      }
      return;
    }

    try {
      await deleteDoc(doc(db, 'loginSessions', rec.id));
      logAction('Delete', 'UCP', `Removed session record for ${rec.userName} (${rec.handle}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `loginSessions/${rec.id}`);
    }
  };

  const allSessionSections: {
    key: SessionCategory;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'admin',
      title: '1. Admin Panel Login Records',
      subtitle: 'Admin authentication, configuration sessions, and stay duration',
      icon: <ShieldCheck className="w-4 h-4 text-[#009080]" />
    },
    {
      key: 'management',
      title: '2. Management Panel Login Records',
      subtitle: 'Executive oversight, planning reviews, and factory management sessions',
      icon: <Briefcase className="w-4 h-4 text-blue-600 dark:text-sky-400" />
    },
    {
      key: 'user',
      title: '3. User Panel Login Records',
      subtitle: 'Standard floor operator, IE support, and production tracking sessions',
      icon: <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
    },
    {
      key: 'guest',
      title: '4. Guest Access Login Records',
      subtitle: 'Time-limited read-only visitor sessions authorized via Admin Guest Login',
      icon: <Ticket className="w-4 h-4 text-amber-600 dark:text-amber-400" />
    }
  ];

  const sectionsToRender = allSessionSections.filter(
    sec => categoryFilter === 'all' || categoryFilter === sec.key
  );

  const modalPwdStrength = userModal ? getPasswordStrength(userModal.password) : null;
  const resetPwdStrength = getPasswordStrength(resetNewPwd);

  return (
    <div className="w-full min-h-[calc(100vh-92px)] bg-[var(--color-bg)] text-[var(--color-text)] px-4 sm:px-5 py-4 flex flex-col gap-4">
      {/* Top UCP Command Header & Role Panel Preview Switcher */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#009080]/12 border border-[#009080]/30 flex items-center justify-center text-[#009080] shrink-0">
              <UserCog className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[16px] font-bold text-[var(--color-text)] tracking-tight leading-tight">
                  UAC — User Access Control
                </h1>
                <span className="text-[11px] font-semibold text-[#007a6c] dark:text-teal-300">
                  Admin · Management · User
                </span>
              </div>
              <p className="text-[11.5px] text-[var(--color-text-muted)] mt-0.5">
                Signed in as{' '}
                <strong className="text-[var(--color-text)]">
                  {profile?.displayName || firebaseUser?.displayName}
                </strong>{' '}
                (
                <span className="font-mono">
                  {profile?.username ? `@${profile.username}` : profile?.email || firebaseUser?.email}
                </span>
                ) ·{' '}
                {accessRole === 'Admin'
                  ? 'Full Admin Control active'
                  : accessRole === 'Management'
                    ? 'Previewing Management Panel (read-only executive view)'
                    : accessRole === 'Guest'
                      ? 'Previewing Guest View (read-only external visitor mode)'
                      : 'Previewing User Panel (standard operational view)'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Workspace Preview Switcher for all 4 Panels */}
            <div className="inline-flex items-center p-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-0.5">
              {(['Admin', 'Management', 'User', 'Guest'] as AccessRole[]).map(role => {
                const active = accessRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => handlePreviewRoleSwitch(role)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                    }`}
                  >
                    {role} View
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--color-surface-2)] text-[var(--color-text)] border border-[var(--color-border)] hover:bg-[var(--color-surface-3)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>

            <button
              type="button"
              onClick={() =>
                openCreateUserModal(
                  panelFilter === 'all' || panelFilter === 'Guest' ? 'User' : panelFilter
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#009080] hover:bg-[#007a6c] text-white transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add User</span>
            </button>
          </div>
        </div>

        {/* Merged UCP Sub-Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--color-border)]">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)]">
            {[
              {
                id: 'directory' as UcpTab,
                label: 'User Directory & Passwords',
                icon: <Users className="w-3.5 h-3.5" />,
                badge: String(allUsers.length)
              },
              {
                id: 'menu_access' as UcpTab,
                label: 'User Menu Access (UAC)',
                icon: <ListChecks className="w-3.5 h-3.5" />,
                badge:
                  allUsers.filter(u => Array.isArray(u.allowedMenus)).length > 0
                    ? `${allUsers.filter(u => Array.isArray(u.allowedMenus)).length} Custom`
                    : `${MENU_CATALOG.length} Menus`
              },
              {
                id: 'guest' as UcpTab,
                label: 'Guest Login Access',
                icon: <Ticket className="w-3.5 h-3.5" />,
                badge: guestAccessStatus.enabled ? 'ON' : 'OFF',
                badgeActiveClass: guestAccessStatus.enabled
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : undefined
              },
              {
                id: 'permissions' as UcpTab,
                label: 'Panel Permissions',
                icon: <SlidersHorizontal className="w-3.5 h-3.5" />
              },
              {
                id: 'sessions' as UcpTab,
                label: 'Login & Session Monitor',
                icon: <Activity className="w-3.5 h-3.5" />,
                badge: String(computedSessions.filter(s => s.status === 'online').length)
              }
            ].map(tab => {
              const active = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                        active
                          ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                          : tab.badgeActiveClass || 'bg-[var(--color-surface-3)] text-[var(--color-text)]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="text-[11px] font-mono text-[var(--color-text-muted)] flex items-center gap-2">
            <span>
              Total Accounts: <strong className="text-[var(--color-text)]">{allUsers.length}</strong>
            </span>
            <span>·</span>
            <span>
              Online Now:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {computedSessions.filter(s => s.status === 'online').length}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-teal-500/10 border-teal-500/30 text-teal-700 dark:text-teal-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================== TAB 1: USER DIRECTORY & PASSWORD MANAGEMENT ==================== */}
      {activeSubTab === 'directory' && (
        <>
          {/* 3-Panel Role Cards (Admin / Management / User) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {(['Admin', 'Management', 'User'] as const).map(cat => {
              const meta = PANEL_META[cat];
              const stat = panelStats[cat];
              const selected = panelFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPanelFilter(prev => (prev === cat ? 'all' : cat))}
                  className={`text-left bg-[var(--color-surface)] border rounded-xl p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    selected
                      ? 'border-[#009080] ring-2 ring-[#009080]/20'
                      : 'border-[var(--color-border)] hover:border-[var(--color-text-muted)]/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center border border-[var(--color-border)] bg-[var(--color-surface-2)] ${meta.accentText}`}
                      >
                        {cat === 'Admin' ? (
                          <ShieldCheck className="w-4 h-4" />
                        ) : cat === 'Management' ? (
                          <Briefcase className="w-4 h-4" />
                        ) : (
                          <UserCheck className="w-4 h-4" />
                        )}
                      </span>
                      <div>
                        <div className="text-[13px] font-bold text-[var(--color-text)] leading-tight">
                          {meta.title}
                        </div>
                        <div className="text-[10.5px] text-[var(--color-text-muted)]">
                          {selected ? 'Filtered · Click to show all' : 'Click to filter panel'}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {stat.online} Online
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between pt-2 border-t border-[var(--color-border)]">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[22px] font-extrabold text-[var(--color-text)] leading-none tabular-nums">
                        {stat.total}
                      </span>
                      <span className="text-[11px] text-[var(--color-text-muted)]">
                        user{stat.total === 1 ? '' : 's'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
                      {stat.active} Active
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Unified User Directory Table Card */}
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl overflow-hidden">
            {/* Directory Toolbar */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-0.5">
                  {(['all', 'Admin', 'Management', 'User'] as PanelFilter[]).map(pf => {
                    const active = panelFilter === pf;
                    return (
                      <button
                        key={pf}
                        type="button"
                        onClick={() => setPanelFilter(pf)}
                        className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                            : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
                        }`}
                      >
                        {pf === 'all' ? `All (${allUsers.length})` : pf}
                      </button>
                    );
                  })}
                </div>

                <select
                  value={accountStatusFilter}
                  onChange={e => setAccountStatusFilter(e.target.value as AccountStatusFilter)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-medium text-[var(--color-text)] focus:outline-none focus:border-[#009080] cursor-pointer"
                >
                  <option value="all">All Status</option>
                  <option value="Active">Active Only</option>
                  <option value="Disabled">Disabled Only</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={e => setUserSearch(e.target.value)}
                    placeholder="Search name, ID, username, phone..."
                    className="pl-8 pr-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] w-56 sm:w-64 focus:outline-none focus:border-[#009080]"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleExportUsersExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
              </div>
            </div>

            {/* Directory Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)]/80 border-b border-[var(--color-border)] text-[10px] font-bold tracking-wider uppercase text-[var(--color-text-muted)]">
                    <th className="py-2.5 px-4">User &amp; Employee ID</th>
                    <th className="py-2.5 px-4">Login &amp; Contact</th>
                    <th className="py-2.5 px-4">Department &amp; Unit</th>
                    <th className="py-2.5 px-4">User Panel</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Password</th>
                    <th className="py-2.5 px-4">Last Sign-In</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)] text-xs">
                  {usersLoading ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-[var(--color-text-muted)]">
                        <span className="inline-flex items-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin text-[#009080]" />
                          Loading UCP user directory...
                        </span>
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-[var(--color-text-muted)]">
                        <div className="space-y-2">
                          <p>No user accounts match the current filter.</p>
                          <button
                            type="button"
                            onClick={() =>
                              openCreateUserModal(
                                panelFilter === 'all' || panelFilter === 'Guest' ? 'User' : panelFilter
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#009080] hover:bg-[#007a6c] text-white text-xs font-semibold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Create First User</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map(u => {
                      const isSelf = u.uid === currentUid;
                      const isPortal = u.uid.startsWith('portal_');
                      const isEnvAccount = u.source === 'env';
                      const isSaving = updatingUid === u.uid;
                      const effStatus: AccountStatus = u.status || 'Active';
                      const lastLogin = u.lastLoginAt ? formatDateParts(u.lastLoginAt) : null;
                      const pwdUpdated = u.passwordUpdatedAt ? formatDateParts(u.passwordUpdatedAt) : null;

                      return (
                        <tr
                          key={u.uid}
                          className={`hover:bg-[var(--color-surface-2)]/50 transition-colors ${
                            effStatus === 'Disabled' ? 'opacity-70' : ''
                          }`}
                        >
                          {/* 1. User & Employee ID */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              {u.photoURL ? (
                                <img
                                  src={u.photoURL}
                                  alt={u.displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-8 rounded-full object-cover border border-[var(--color-border)] shrink-0"
                                />
                              ) : (
                                <span
                                  className={`w-8 h-8 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 border ${
                                    u.category === 'Admin'
                                      ? 'bg-[#009080]/15 text-[#007a6c] dark:text-teal-300 border-[#009080]/30'
                                      : u.category === 'Management'
                                        ? 'bg-blue-500/15 text-blue-700 dark:text-sky-300 border-blue-500/30'
                                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                  }`}
                                >
                                  {(u.displayName || 'U').charAt(0).toUpperCase()}
                                </span>
                              )}
                              <div>
                                <div className="flex items-center gap-1.5 font-semibold text-[var(--color-text)]">
                                  <span>{u.displayName}</span>
                                  {isSelf && (
                                    <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-[#009080]/15 text-[#007a6c] dark:text-teal-300">
                                      YOU
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 text-[10.5px] text-[var(--color-text-muted)] font-mono">
                                  {u.employeeId && <span>ID: {u.employeeId}</span>}
                                  {u.employeeId && <span>·</span>}
                                  <span
                                    className={`px-1.5 py-0.2 rounded text-[9.5px] font-sans font-semibold ${
                                      isPortal
                                        ? 'bg-[var(--color-surface-3)] text-[var(--color-text)]'
                                        : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                                    }`}
                                  >
                                    {isEnvAccount ? 'Env Admin' : isPortal ? 'Portal Login' : 'Google Auth'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 2. Login & Contact */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="space-y-0.5">
                              {u.username && (
                                <div className="font-mono text-[11.5px] font-semibold text-[var(--color-text)]">
                                  @{u.username}
                                </div>
                              )}
                              <div className="flex items-center gap-1 text-[11px] text-[var(--color-text-muted)]">
                                <Mail className="w-3 h-3 shrink-0 opacity-70" />
                                <span>{u.email}</span>
                              </div>
                              {u.phone && (
                                <div className="flex items-center gap-1 text-[10.5px] font-mono text-[var(--color-text-muted)]">
                                  <Phone className="w-3 h-3 shrink-0 opacity-70" />
                                  <span>{u.phone}</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 3. Department & Unit */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium text-[var(--color-text)]">
                              {u.designation ||
                                (u.category === 'Admin'
                                  ? 'System Administrator'
                                  : u.category === 'Management'
                                    ? 'Management Executive'
                                    : 'Planning Operator')}
                            </div>
                            <div className="text-[11px] text-[var(--color-text-muted)] flex items-center gap-1.5 mt-0.5">
                              <span>{u.department}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Building2 className="w-3 h-3 opacity-70" />
                                {u.unitScope || 'All Units'}
                              </span>
                            </div>
                          </td>

                          {/* 4. User Panel (Admin / Management / User) */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isSelf || isEnvAccount ? (
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold ${PANEL_META[u.category].badgeClass}`}
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>{u.category}</span>
                              </span>
                            ) : (
                              <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-0.5">
                                {(['Admin', 'Management', 'User'] as LoginCategory[]).map(cat => {
                                  const selected = u.category === cat;
                                  return (
                                    <button
                                      key={cat}
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => void handleCategoryChange(u, cat)}
                                      className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                                        selected
                                          ? PANEL_META[cat].activeBtnClass
                                          : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                                      }`}
                                    >
                                      {cat}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </td>

                          {/* 5. Account Status */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={isSelf || isEnvAccount || isSaving}
                              onClick={() => void handleToggleAccountStatus(u)}
                              title={
                                isSelf || isEnvAccount
                                  ? 'Active primary Admin account'
                                  : `Click to ${effStatus === 'Active' ? 'disable' : 'enable'} account`
                              }
                              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                                effStatus === 'Active'
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                  : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
                              } ${isSelf || isEnvAccount ? 'cursor-default' : 'cursor-pointer hover:brightness-95'}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  effStatus === 'Active' ? 'bg-emerald-500' : 'bg-rose-500'
                                }`}
                              />
                              <span>{effStatus}</span>
                            </button>
                          </td>

                          {/* 6. Password Control */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isPortal ? (
                              <div className="flex items-center gap-2">
                                <div>
                                  <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-text)]">
                                    <Lock className="w-3 h-3 text-[#009080]" />
                                    <span>Encrypted</span>
                                  </div>
                                  <div className="text-[10px] font-mono text-[var(--color-text-muted)]">
                                    {pwdUpdated ? `Set ${pwdUpdated.date}` : 'Protected'}
                                  </div>
                                </div>
                                {!isEnvAccount && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetPwdTarget(u);
                                      setResetNewPwd('');
                                      setResetConfirmPwd('');
                                      setResetPwdError(null);
                                      setShowResetPwd(false);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold bg-[var(--color-surface-2)] hover:bg-[#009080]/15 hover:text-[#007a6c] dark:hover:text-teal-300 border border-[var(--color-border)] text-[var(--color-text)] transition-colors cursor-pointer"
                                  >
                                    <KeyRound className="w-3 h-3" />
                                    <span>Reset</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-text-muted)]">
                                <BadgeCheck className="w-3.5 h-3.5 text-indigo-500" />
                                <span>Google SSO</span>
                              </span>
                            )}
                          </td>

                          {/* 7. Last Sign-In */}
                          <td className="py-3 px-4 font-mono text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                            {lastLogin ? (
                              <div>
                                <div>{lastLogin.date}</div>
                                <div className="text-[10px] opacity-80">{lastLogin.time}</div>
                              </div>
                            ) : (
                              'Never'
                            )}
                          </td>

                          {/* 8. Row Actions */}
                          <td className="py-3 px-4 whitespace-nowrap text-right">
                            {confirmDeleteUid === u.uid ? (
                              <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30">
                                <span className="text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">
                                  Delete?
                                </span>
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => void handleDeletePortalUser(u)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-semibold cursor-pointer"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUid(null)}
                                  className="px-2 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[10.5px] text-[var(--color-text)] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedMenuUserUid(u.uid);
                                    setActiveSubTab('menu_access');
                                  }}
                                  title="Configure user-wise sidebar menu access in UAC"
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                                    Array.isArray(u.allowedMenus)
                                      ? 'bg-[#009080]/12 border-[#009080]/35 text-[#007a6c] dark:text-teal-300 hover:bg-[#009080]/20'
                                      : 'bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                                  }`}
                                >
                                  <ListChecks className="w-3 h-3" />
                                  <span className="font-mono tabular-nums">
                                    {resolveEffectiveMenus(u.category, u.allowedMenus).length}/
                                    {u.category === 'Admin'
                                      ? ALL_MENU_IDS.length
                                      : OPERATIONAL_MENU_IDS.length}
                                  </span>
                                </button>
                                {!isEnvAccount && (
                                  <button
                                    type="button"
                                    onClick={() => openEditUserModal(u)}
                                    title="Edit user information"
                                    className="p-1.5 rounded-md bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {isPortal && !isSelf && !isEnvAccount && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUid(u.uid)}
                                    title="Delete user account"
                                    className="p-1.5 rounded-md bg-[var(--color-surface-2)] hover:bg-rose-500/15 border border-[var(--color-border)] hover:border-rose-500/30 text-[var(--color-text-muted)] hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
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
        </>
      )}

      {/* ==================== TAB 1A: USER-WISE MENU ACCESS (UAC) ==================== */}
      {activeSubTab === 'menu_access' && (
        <UserMenuAccessManager
          users={allUsers}
          currentUid={currentUid}
          initialSelectedUid={selectedMenuUserUid}
          onUpdateUserMenus={updateUserMenuAccess}
          onRefreshPortalUsers={loadPortalData}
          onFeedback={setFeedback}
          logAction={logAction}
        />
      )}

      {/* ==================== TAB 1B: ADMIN GUEST LOGIN ACCESS ==================== */}
      {activeSubTab === 'guest' && (
        <GuestAccessManager
          getAdminAuthHeader={getAdminAuthHeader}
          onSessionsChanged={() => {
            void loadPortalData();
            void refreshPortalStatus();
          }}
          onFeedback={setFeedback}
          logAction={logAction}
        />
      )}

      {/* ==================== TAB 2: ROLE PANEL PERMISSIONS MATRIX ==================== */}
      {activeSubTab === 'permissions' && (
        <div className="space-y-4">
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--color-border)] flex items-center justify-between">
              <h2 className="text-[14px] font-bold text-[var(--color-text)]">
                Module Access Matrix by User Panel
              </h2>
              <Shield className="w-4 h-4 text-[#009080]" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--color-surface-2)]/80 border-b border-[var(--color-border)] text-[10px] font-bold tracking-wider uppercase text-[var(--color-text-muted)]">
                    <th className="py-2.5 px-4">ERP Module</th>
                    <th className="py-2.5 px-4 text-center">Admin Panel</th>
                    <th className="py-2.5 px-4 text-center">Management Panel</th>
                    <th className="py-2.5 px-4 text-center">User Panel</th>
                    <th className="py-2.5 px-4 text-center">Guest Panel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)] text-xs">
                  {PERMISSION_MATRIX.map(row => {
                    const renderLevel = (level: string) => {
                      if (level === 'Full Control') {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-[#009080]/12 text-[#007a6c] dark:text-teal-300 border border-[#009080]/30">
                            <Check className="w-3 h-3" />
                            Full Control
                          </span>
                        );
                      }
                      if (level === 'View & Export') {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-blue-500/12 text-blue-700 dark:text-sky-300 border border-blue-500/30">
                            View &amp; Export
                          </span>
                        );
                      }
                      if (level === 'View Only') {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border border-[var(--color-border)]">
                            View Only
                          </span>
                        );
                      }
                      return (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                          Restricted
                        </span>
                      );
                    };
                    return (
                      <tr key={row.module} className="hover:bg-[var(--color-surface-2)]/40">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[var(--color-text)]">{row.module}</div>
                          <div className="text-[11px] text-[var(--color-text-muted)]">
                            {row.description}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {renderLevel(row.admin)}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {renderLevel(row.management)}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {renderLevel(row.user)}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {renderLevel(row.guest)}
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

      {/* ==================== TAB 3: LOGIN & SESSION ACTIVITY MONITOR ==================== */}
      {activeSubTab === 'sessions' && (
        <>
          <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] flex items-center justify-center text-[#009080] shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
                <h2 className="text-[15px] font-bold text-[var(--color-text)] tracking-tight leading-snug">
                  User Login &amp; Session Activity Monitor
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportSessionsExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#009080] hover:bg-[#007a6c] text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Sessions</span>
                </button>
              </div>
            </div>

            {/* 4 Panel Session Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-[var(--color-surface-2)]/70 border border-[var(--color-border)] rounded-lg p-4 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-[#009080]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Admin Sessions</span>
                  </div>
                  <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400">
                    {categoryStats.admin.online} Active
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[24px] font-extrabold text-[var(--color-text)] leading-none tabular-nums">
                    {categoryStats.admin.totalSessions}
                  </span>
                  <span className="text-[12px] font-mono text-[var(--color-text-muted)]">
                    Stay: {formatDurationFull(categoryStats.admin.totalDurationSec)}
                  </span>
                </div>
              </div>

              <div className="bg-[var(--color-surface-2)]/70 border border-[var(--color-border)] rounded-lg p-4 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-blue-600 dark:text-sky-400">
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Management Sessions</span>
                  </div>
                  <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400">
                    {categoryStats.management.online} Active
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[24px] font-extrabold text-[var(--color-text)] leading-none tabular-nums">
                    {categoryStats.management.totalSessions}
                  </span>
                  <span className="text-[12px] font-mono text-[var(--color-text-muted)]">
                    Stay: {formatDurationFull(categoryStats.management.totalDurationSec)}
                  </span>
                </div>
              </div>

              <div className="bg-[var(--color-surface-2)]/70 border border-[var(--color-border)] rounded-lg p-4 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-emerald-600 dark:text-emerald-400">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>User Sessions</span>
                  </div>
                  <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400">
                    {categoryStats.user.online} Active
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[24px] font-extrabold text-[var(--color-text)] leading-none tabular-nums">
                    {categoryStats.user.totalSessions}
                  </span>
                  <span className="text-[12px] font-mono text-[var(--color-text-muted)]">
                    Stay: {formatDurationFull(categoryStats.user.totalDurationSec)}
                  </span>
                </div>
              </div>

              <div className="bg-[var(--color-surface-2)]/70 border border-[var(--color-border)] rounded-lg p-4 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase text-amber-600 dark:text-amber-400">
                    <Ticket className="w-3.5 h-3.5" />
                    <span>Guest Sessions</span>
                  </div>
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    {categoryStats.guest.online} Active
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[24px] font-extrabold text-[var(--color-text)] leading-none tabular-nums">
                    {categoryStats.guest.totalSessions}
                  </span>
                  <span className="text-[12px] font-mono text-[var(--color-text-muted)]">
                    Stay: {formatDurationFull(categoryStats.guest.totalDurationSec)}
                  </span>
                </div>
              </div>
            </div>

            {/* Session Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-1">
                {[
                  { id: 'all' as CategoryFilter, label: 'All Panels' },
                  { id: 'admin' as CategoryFilter, label: 'Admin' },
                  { id: 'management' as CategoryFilter, label: 'Management' },
                  { id: 'user' as CategoryFilter, label: 'User' },
                  { id: 'guest' as CategoryFilter, label: 'Guest' }
                ].map(item => {
                  const active = categoryFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCategoryFilter(item.id)}
                      className={`px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                          : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex items-center">
                  <Calendar className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 pointer-events-none" />
                  <select
                    value={dateFilter}
                    onChange={e => setDateFilter(e.target.value)}
                    className="pl-8 pr-7 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-medium text-[var(--color-text)] focus:outline-none focus:border-[#009080] cursor-pointer"
                  >
                    <option value="all">All Dates</option>
                    {availableDates.map(d => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value as StatusFilter)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-medium text-[var(--color-text)] focus:outline-none focus:border-[#009080] cursor-pointer"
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
                    placeholder="Search user, email, device..."
                    className="pl-8 pr-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] w-48 sm:w-56 focus:outline-none focus:border-[#009080]"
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
                className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl overflow-hidden"
              >
                <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] flex items-center justify-center shrink-0">
                      {sec.icon}
                    </div>
                    <h3 className="text-[14px] font-bold text-[var(--color-text)] leading-snug">
                      {sec.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--color-text-muted)] font-mono">
                    <span>
                      Sessions: <strong className="text-[var(--color-text)]">{stats.totalSessions}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Users: <strong className="text-[var(--color-text)]">{stats.uniqueUsers}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Stay:{' '}
                      <strong className="text-[var(--color-text)]">
                        {formatDurationFull(stats.totalDurationSec)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[var(--color-surface-2)]/80 border-b border-[var(--color-border)] text-[10px] font-bold tracking-wider uppercase text-[var(--color-text-muted)]">
                        <th className="py-2.5 px-4 w-10">#</th>
                        <th className="py-2.5 px-4">User Details</th>
                        <th className="py-2.5 px-4">Department</th>
                        <th className="py-2.5 px-4">Login Time</th>
                        <th className="py-2.5 px-4">Logout / Status</th>
                        <th className="py-2.5 px-4 text-right">Duration</th>
                        <th className="py-2.5 px-4">Device / Access</th>
                        <th className="py-2.5 px-4 text-right w-14">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)] text-xs">
                      {rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-7 px-4 text-center text-[var(--color-text-muted)]"
                          >
                            No session records found for this panel.
                          </td>
                        </tr>
                      ) : (
                        rows.map((rec, idx) => {
                          const isOnline = rec.status === 'online';
                          const isMobile = /Mobile|iPhone|Android|iPad/i.test(rec.device);

                          return (
                            <tr
                              key={rec.id}
                              className="hover:bg-[var(--color-surface-2)]/50 transition-colors"
                            >
                              <td className="py-3 px-4 font-mono text-[11px] text-[var(--color-text-muted)]">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="font-semibold text-[var(--color-text)]">
                                  {rec.userName}
                                </div>
                                <div className="font-mono text-[10.5px] text-[var(--color-text-muted)]">
                                  {rec.handle}
                                </div>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="text-[var(--color-text)]">{rec.department}</div>
                                <div className="text-[10.5px] text-[var(--color-text-muted)]">
                                  {rec.factoryScope}
                                </div>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px]">
                                <div className="flex items-center gap-1.5 text-[var(--color-text)]">
                                  <LogIn className="w-3 h-3 text-[#009080] shrink-0" />
                                  <span>{rec.loginTime}</span>
                                </div>
                                <div className="text-[10px] text-[var(--color-text-muted)] pl-4">
                                  {rec.loginDate}
                                </div>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {isOnline ? (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Online Now
                                  </span>
                                ) : (
                                  <div className="font-mono text-[11px]">
                                    <div className="flex items-center gap-1.5 text-[var(--color-text-muted)]">
                                      <LogOut className="w-3 h-3 shrink-0" />
                                      <span>{rec.logoutTime || '—'}</span>
                                    </div>
                                    <div className="text-[10px] text-[var(--color-text-muted)] pl-4">
                                      {rec.logoutDate || '—'}
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-[11px] whitespace-nowrap">
                                <span className="inline-flex items-center gap-1 text-[var(--color-text)]">
                                  <Clock className="w-3 h-3 text-[var(--color-text-muted)]" />
                                  {formatDurationShort(rec.durationSec)}
                                </span>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="flex items-center gap-1.5 text-[11px] text-[var(--color-text)]">
                                  {isMobile ? (
                                    <Smartphone className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                                  ) : (
                                    <Monitor className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                                  )}
                                  <span>{rec.device}</span>
                                </div>
                                <div className="text-[10px] text-[var(--color-text-muted)] pl-5">
                                  {rec.authMethod}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSessionRecord(rec)}
                                  title="Delete session log"
                                  className="p-1.5 rounded-md text-[var(--color-text-muted)] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </>
      )}

      {/* ==================== MODAL 1: ADD / EDIT USER INFORMATION & PASSWORD ==================== */}
      {userModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={userModal.mode === 'create' ? 'Create New UCP User' : 'Edit User Information'}
        >
          <div className="w-full max-w-2xl bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#009080]/12 text-[#009080] flex items-center justify-center">
                  <UserCog className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold text-[var(--color-text)]">
                  {userModal.mode === 'create'
                    ? 'Create New User Account'
                    : `Edit User · ${userModal.displayName || userModal.username}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUserModal(null)}
                className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSaveUserModal} className="overflow-y-auto p-5 space-y-5">
              {/* Panel Selection */}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  1. Assign User Panel
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(['Admin', 'Management', 'User'] as LoginCategory[]).map(cat => {
                    const selected = userModal.category === cat;
                    const isSelfEdit =
                      userModal.mode === 'edit' && userModal.targetUid === currentUid;
                    return (
                      <button
                        key={cat}
                        type="button"
                        disabled={isSelfEdit && cat !== 'Admin'}
                        onClick={() =>
                          setUserModal(prev => (prev ? { ...prev, category: cat } : prev))
                        }
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          selected
                            ? 'border-[#009080] bg-[#009080]/10 ring-1 ring-[#009080]/40'
                            : 'border-[var(--color-border)] bg-[var(--color-surface-2)]/60 hover:bg-[var(--color-surface-2)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[var(--color-text)]">
                            {cat} Panel
                          </span>
                          {selected && <CheckCircle2 className="w-3.5 h-3.5 text-[#009080]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* User Information Fields */}
              <div className="space-y-3">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  2. User Information
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={userModal.displayName}
                      onChange={e =>
                        setUserModal(prev => (prev ? { ...prev, displayName: e.target.value } : prev))
                      }
                      placeholder="e.g. Md. Rafiqul Islam"
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Employee ID
                    </label>
                    <input
                      type="text"
                      value={userModal.employeeId}
                      onChange={e =>
                        setUserModal(prev => (prev ? { ...prev, employeeId: e.target.value } : prev))
                      }
                      placeholder="e.g. TG-1042"
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-mono text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      disabled={userModal.mode === 'edit' && userModal.targetSource === 'google'}
                      value={userModal.email}
                      onChange={e =>
                        setUserModal(prev => (prev ? { ...prev, email: e.target.value } : prev))
                      }
                      placeholder="name@turag.com"
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080] disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={userModal.phone}
                      onChange={e =>
                        setUserModal(prev => (prev ? { ...prev, phone: e.target.value } : prev))
                      }
                      placeholder="+880 17XX-XXXXXX"
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-mono text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Designation
                    </label>
                    <input
                      type="text"
                      value={userModal.designation}
                      onChange={e =>
                        setUserModal(prev => (prev ? { ...prev, designation: e.target.value } : prev))
                      }
                      placeholder="e.g. Sr. IE Executive"
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Department
                    </label>
                    <select
                      value={
                        DEPARTMENT_OPTIONS.includes(userModal.department)
                          ? userModal.department
                          : 'IE & Planning'
                      }
                      onChange={e =>
                        setUserModal(prev => (prev ? { ...prev, department: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080] cursor-pointer"
                    >
                      {DEPARTMENT_OPTIONS.map(dep => (
                        <option key={dep} value={dep}>
                          {dep}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Factory / Unit Scope
                    </label>
                    <select
                      value={
                        UNIT_SCOPE_OPTIONS.includes(userModal.unitScope)
                          ? userModal.unitScope
                          : 'All Units'
                      }
                      onChange={e =>
                        setUserModal(prev => (prev ? { ...prev, unitScope: e.target.value } : prev))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080] cursor-pointer"
                    >
                      {UNIT_SCOPE_OPTIONS.map(unit => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                      Account Status
                    </label>
                    <select
                      disabled={userModal.mode === 'edit' && userModal.targetUid === currentUid}
                      value={userModal.status}
                      onChange={e =>
                        setUserModal(prev =>
                          prev ? { ...prev, status: e.target.value as AccountStatus } : prev
                        )
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080] cursor-pointer disabled:opacity-60"
                    >
                      <option value="Active">Active (Can Sign In)</option>
                      <option value="Disabled">Disabled (Blocked)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Login Credentials & Password Section (for Portal accounts) */}
              {userModal.targetSource === 'portal' && (
                <div className="space-y-3 pt-2 border-t border-[var(--color-border)]">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                      3. Login Username &amp; Password
                    </label>
                    <span className="text-[10.5px] text-[var(--color-text-muted)] flex items-center gap-1">
                      <Lock className="w-3 h-3 text-[#009080]" />
                      Stored with salted scrypt hash
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                        Username <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        disabled={userModal.mode === 'edit'}
                        value={userModal.username}
                        onChange={e =>
                          setUserModal(prev => (prev ? { ...prev, username: e.target.value } : prev))
                        }
                        placeholder="e.g. ie_rafiq"
                        className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-mono text-[var(--color-text)] focus:outline-none focus:border-[#009080] disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                        {userModal.mode === 'create'
                          ? 'Password (min 6) *'
                          : 'New Password (optional)'}
                      </label>
                      <div className="relative">
                        <input
                          type={showModalPassword ? 'text' : 'password'}
                          required={userModal.mode === 'create'}
                          minLength={userModal.mode === 'create' ? 6 : undefined}
                          autoComplete="new-password"
                          value={userModal.password}
                          onChange={e =>
                            setUserModal(prev => (prev ? { ...prev, password: e.target.value } : prev))
                          }
                          placeholder={
                            userModal.mode === 'create' ? 'Min 6 characters' : 'Leave blank to keep'
                          }
                          className="w-full pl-3 pr-8 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowModalPassword(prev => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
                          aria-label={showModalPassword ? 'Hide password' : 'Show password'}
                        >
                          {showModalPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                        Confirm Password {userModal.mode === 'create' ? '*' : ''}
                      </label>
                      <input
                        type={showModalPassword ? 'text' : 'password'}
                        required={userModal.mode === 'create' || userModal.password.length > 0}
                        autoComplete="new-password"
                        value={userModal.confirmPassword}
                        onChange={e =>
                          setUserModal(prev =>
                            prev ? { ...prev, confirmPassword: e.target.value } : prev
                          )
                        }
                        placeholder="Re-enter password"
                        className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                      />
                    </div>
                  </div>

                  {userModal.password && modalPwdStrength && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <div className="flex-1 h-1.5 rounded-full bg-[var(--color-surface-3)] overflow-hidden">
                        <div
                          className={`h-full transition-all ${modalPwdStrength.color}`}
                          style={{ width: `${(modalPwdStrength.score / 4) * 100}%` }}
                        />
                      </div>
                      <span className="font-semibold text-[var(--color-text-muted)]">
                        Strength: {modalPwdStrength.label}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Sidebar Menu Access (UAC) Section */}
              <div className="space-y-3 pt-2 border-t border-[var(--color-border)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                    {userModal.targetSource === 'portal' ? '4.' : '3.'} Sidebar Menu Access (UAC)
                  </label>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setUserModal(prev =>
                          prev
                            ? {
                                ...prev,
                                useCustomMenus: false,
                                allowedMenus: getDefaultMenusForCategory(prev.category)
                              }
                            : prev
                        )
                      }
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        !userModal.useCustomMenus
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                      }`}
                    >
                      Role Default
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setUserModal(prev =>
                          prev
                            ? {
                                ...prev,
                                useCustomMenus: true,
                                allowedMenus: resolveEffectiveMenus(prev.category, prev.allowedMenus)
                              }
                            : prev
                        )
                      }
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        userModal.useCustomMenus
                          ? 'bg-[#009080] text-white'
                          : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                      }`}
                    >
                      Custom Menu List
                    </button>
                  </div>
                </div>

                {userModal.useCustomMenus && (
                  <div className="space-y-2.5 bg-[var(--color-surface-2)]/40 border border-[var(--color-border)] rounded-lg p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mr-1">
                        Presets:
                      </span>
                      {MENU_ACCESS_PRESETS.map(preset => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setUserModal(prev => {
                              if (!prev) return prev;
                              const next = [...preset.menus];
                              if (prev.category === 'Admin' && !next.includes('user_control')) {
                                next.push('user_control');
                              }
                              return { ...prev, useCustomMenus: true, allowedMenus: next };
                            })
                          }
                          className="px-2 py-0.5 rounded text-[10.5px] font-medium bg-[var(--color-surface)] hover:bg-[#009080]/10 hover:text-[#007a6c] dark:hover:text-teal-300 border border-[var(--color-border)] text-[var(--color-text)] cursor-pointer whitespace-nowrap"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {MENU_CATALOG.map(menu => {
                        const isUacMenu = menu.id === 'user_control';
                        const locked = isUacMenu;
                        const checked = isUacMenu
                          ? userModal.category === 'Admin'
                          : userModal.allowedMenus.includes(menu.id);

                        return (
                          <label
                            key={menu.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs transition-colors ${
                              locked
                                ? 'bg-[var(--color-surface-2)]/60 border-[var(--color-border)] opacity-70 cursor-not-allowed'
                                : checked
                                  ? 'bg-[#009080]/10 border-[#009080]/35 text-[var(--color-text)] cursor-pointer'
                                  : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-muted)] cursor-pointer hover:text-[var(--color-text)]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={locked}
                                onChange={() => {
                                  if (locked) return;
                                  setUserModal(prev => {
                                    if (!prev) return prev;
                                    const has = prev.allowedMenus.includes(menu.id);
                                    const next = has
                                      ? prev.allowedMenus.filter(id => id !== menu.id)
                                      : [...prev.allowedMenus, menu.id];
                                    return { ...prev, allowedMenus: next };
                                  });
                                }}
                                className="accent-[#009080] rounded cursor-pointer disabled:cursor-not-allowed"
                              />
                              <span className="truncate font-medium">{menu.label}</span>
                            </span>
                            {locked && (
                              <span className="text-[9.5px] font-mono text-[var(--color-text-muted)] shrink-0">
                                {userModal.category === 'Admin' ? 'Required' : 'Admin Only'}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {modalError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--color-border)]">
                <button
                  type="button"
                  onClick={() => setUserModal(null)}
                  className="px-4 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text)] hover:bg-[var(--color-surface-3)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#009080] hover:bg-[#007a6c] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingModal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {userModal.mode === 'create' ? 'Create User Account' : 'Save Changes'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: RESET USER PASSWORD ==================== */}
      {resetPwdTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reset User Password"
        >
          <div className="w-full max-w-md bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#009080]/12 text-[#009080] flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[var(--color-text)]">Reset Password</h2>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    {resetPwdTarget.displayName} (
                    <span className="font-mono">@{resetPwdTarget.username}</span>)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetPwdTarget(null)}
                className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetPasswordSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                  New Password (min 6 characters)
                </label>
                <div className="relative">
                  <input
                    type={showResetPwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={resetNewPwd}
                    onChange={e => setResetNewPwd(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full pl-3 pr-9 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPwd(prev => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
                    aria-label={showResetPwd ? 'Hide password' : 'Show password'}
                  >
                    {showResetPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--color-text-muted)] mb-1">
                  Confirm New Password
                </label>
                <input
                  type={showResetPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={resetConfirmPwd}
                  onChange={e => setResetConfirmPwd(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                />
              </div>

              {resetNewPwd && (
                <div className="flex items-center gap-2 text-[11px]">
                  <div className="flex-1 h-1.5 rounded-full bg-[var(--color-surface-3)] overflow-hidden">
                    <div
                      className={`h-full transition-all ${resetPwdStrength.color}`}
                      style={{ width: `${(resetPwdStrength.score / 4) * 100}%` }}
                    />
                  </div>
                  <span className="font-semibold text-[var(--color-text-muted)]">
                    {resetPwdStrength.label}
                  </span>
                </div>
              )}

              {resetPwdError && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{resetPwdError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--color-border)]">
                <button
                  type="button"
                  onClick={() => setResetPwdTarget(null)}
                  className="px-3.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingResetPwd}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#009080] hover:bg-[#007a6c] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingResetPwd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Update Password</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
