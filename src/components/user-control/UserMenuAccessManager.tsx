import React, { useEffect, useMemo, useState } from 'react';
import { AuthUserProfile, LoginCategory } from '../../context/AuthContext';
import { ModuleTab } from '../../types';
import {
  ALL_MENU_IDS,
  MENU_ACCESS_PRESETS,
  MENU_CATALOG,
  MENU_GROUPS,
  OPERATIONAL_MENU_IDS,
  resolveEffectiveMenus
} from '../../config/menuConfig';
import {
  Activity,
  Award,
  BarChart3,
  Briefcase,
  Check,
  Database,
  FileSpreadsheet,
  FileText,
  History,
  LayoutGrid,
  ListChecks,
  Loader2,
  Lock,
  RotateCcw,
  Save,
  Scissors,
  Search,
  ShieldCheck,
  Sliders,
  Table2,
  UserCheck,
  UserCog,
  Users
} from 'lucide-react';

interface UserMenuAccessManagerProps {
  users: AuthUserProfile[];
  currentUid?: string;
  initialSelectedUid?: string | null;
  onUpdateUserMenus: (
    targetUid: string,
    targetCategory: LoginCategory,
    allowedMenus: ModuleTab[] | null
  ) => Promise<void>;
  onRefreshPortalUsers: () => Promise<void>;
  onFeedback: (feedback: { type: 'success' | 'error'; text: string } | null) => void;
  logAction: (action: 'Create' | 'Update' | 'Delete', module: string, details: string) => void;
}

type ViewMode = 'user' | 'matrix';
type PanelFilter = 'all' | LoginCategory;

const MENU_ICON_MAP: Record<ModuleTab, React.ReactNode> = {
  planning: <LayoutGrid className="w-3.5 h-3.5 shrink-0" />,
  reports: <FileText className="w-3.5 h-3.5 shrink-0" />,
  engine: <Sliders className="w-3.5 h-3.5 shrink-0" />,
  allocation: <Sliders className="w-3.5 h-3.5 shrink-0" />,
  production_tracking: <Activity className="w-3.5 h-3.5 shrink-0" />,
  ie_cad: <Scissors className="w-3.5 h-3.5 shrink-0" />,
  operator_skill_matrix: <Award className="w-3.5 h-3.5 shrink-0" />,
  orders: <BarChart3 className="w-3.5 h-3.5 shrink-0" />,
  import: <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />,
  master: <Database className="w-3.5 h-3.5 shrink-0" />,
  factory: <Database className="w-3.5 h-3.5 shrink-0" />,
  audit: <History className="w-3.5 h-3.5 shrink-0" />,
  user_control: <UserCog className="w-3.5 h-3.5 shrink-0" />
};

function arraysEqualAsSets(a: ModuleTab[], b: ModuleTab[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every(item => setB.has(item));
}

export const UserMenuAccessManager: React.FC<UserMenuAccessManagerProps> = ({
  users,
  currentUid,
  initialSelectedUid,
  onUpdateUserMenus,
  onRefreshPortalUsers,
  onFeedback,
  logAction
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('user');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [panelFilter, setPanelFilter] = useState<PanelFilter>('all');
  const [selectedUid, setSelectedUid] = useState<string | null>(initialSelectedUid || null);

  // Draft menu state for the currently selected user in User-Wise Editor
  const [draftMenus, setDraftMenus] = useState<ModuleTab[]>([]);
  const [draftIsCustom, setDraftIsCustom] = useState<boolean>(false);
  const [savingUid, setSavingUid] = useState<string | null>(null);

  // Sync external user selection (e.g., clicking "Menus" from User Directory)
  useEffect(() => {
    if (initialSelectedUid && users.some(u => u.uid === initialSelectedUid)) {
      setSelectedUid(initialSelectedUid);
      setViewMode('user');
    }
  }, [initialSelectedUid, users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter(u => {
      if (panelFilter !== 'all' && u.category !== panelFilter) return false;
      if (q) {
        const hay = [
          u.displayName,
          u.username || '',
          u.email || '',
          u.employeeId || '',
          u.department || '',
          u.designation || '',
          u.category
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, panelFilter, searchQuery]);

  // Keep a valid selected user when list updates
  useEffect(() => {
    if (filteredUsers.length === 0) {
      setSelectedUid(null);
      return;
    }
    if (!selectedUid || !filteredUsers.some(u => u.uid === selectedUid)) {
      const preferred =
        filteredUsers.find(u => u.source !== 'env') || filteredUsers[0];
      setSelectedUid(preferred.uid);
    }
  }, [filteredUsers, selectedUid]);

  const selectedUser = useMemo(
    () => users.find(u => u.uid === selectedUid) || null,
    [users, selectedUid]
  );

  // Sync draft state whenever the selected user or their saved permissions change
  useEffect(() => {
    if (!selectedUser) {
      setDraftMenus([]);
      setDraftIsCustom(false);
      return;
    }
    const effective = resolveEffectiveMenus(selectedUser.category, selectedUser.allowedMenus);
    setDraftMenus(effective);
    setDraftIsCustom(Array.isArray(selectedUser.allowedMenus));
  }, [selectedUser]);

  const customPolicyCount = useMemo(
    () => users.filter(u => Array.isArray(u.allowedMenus)).length,
    [users]
  );

  const savedEffectiveForSelected = useMemo(() => {
    if (!selectedUser) return [];
    return resolveEffectiveMenus(selectedUser.category, selectedUser.allowedMenus);
  }, [selectedUser]);

  const hasUnsavedChanges = useMemo(() => {
    if (!selectedUser || selectedUser.source === 'env') return false;
    const savedIsCustom = Array.isArray(selectedUser.allowedMenus);
    if (draftIsCustom !== savedIsCustom) return true;
    return !arraysEqualAsSets(draftMenus, savedEffectiveForSelected);
  }, [selectedUser, draftIsCustom, draftMenus, savedEffectiveForSelected]);

  const isMenuLocked = (user: AuthUserProfile, menuId: ModuleTab): 'env' | 'admin_required' | 'admin_only' | null => {
    if (user.source === 'env') return 'env';
    if (menuId === 'user_control') {
      return user.category === 'Admin' ? 'admin_required' : 'admin_only';
    }
    return null;
  };

  const handleToggleDraftMenu = (menuId: ModuleTab) => {
    if (!selectedUser) return;
    if (isMenuLocked(selectedUser, menuId)) return;
    setDraftIsCustom(true);
    setDraftMenus(prev => {
      const exists = prev.includes(menuId);
      const next = exists ? prev.filter(id => id !== menuId) : [...prev, menuId];
      if (selectedUser.category === 'Admin' && !next.includes('user_control')) {
        return [...next, 'user_control'];
      }
      return next;
    });
  };

  const handleApplyPreset = (presetMenus: ModuleTab[]) => {
    if (!selectedUser || selectedUser.source === 'env') return;
    const next = [...presetMenus];
    if (selectedUser.category === 'Admin' && !next.includes('user_control')) {
      next.push('user_control');
    }
    setDraftIsCustom(true);
    setDraftMenus(next);
  };

  const handleGroupBulkToggle = (groupMenus: ModuleTab[], enable: boolean) => {
    if (!selectedUser || selectedUser.source === 'env') return;
    const editableIds = groupMenus.filter(id => !isMenuLocked(selectedUser, id));
    if (editableIds.length === 0) return;
    setDraftIsCustom(true);
    setDraftMenus(prev => {
      const nextSet = new Set(prev);
      for (const id of editableIds) {
        if (enable) nextSet.add(id);
        else nextSet.delete(id);
      }
      if (selectedUser.category === 'Admin') {
        nextSet.add('user_control');
      }
      return Array.from(nextSet);
    });
  };

  const handleSaveSelectedUser = async () => {
    if (!selectedUser || selectedUser.source === 'env') return;
    onFeedback(null);
    setSavingUid(selectedUser.uid);
    try {
      const payload = draftIsCustom ? draftMenus : null;
      await onUpdateUserMenus(selectedUser.uid, selectedUser.category, payload);
      if (selectedUser.uid.startsWith('portal_')) {
        await onRefreshPortalUsers();
      }
      const handle = selectedUser.username ? `@${selectedUser.username}` : selectedUser.email;
      const summary = draftIsCustom
        ? `${draftMenus.length} sidebar menu${draftMenus.length === 1 ? '' : 's'} assigned`
        : 'reset to role default menus';
      onFeedback({
        type: 'success',
        text: `Saved UAC menu access for ${selectedUser.displayName} (${handle}): ${summary}.`
      });
      logAction(
        'Update',
        'UAC',
        `Updated sidebar menu access for ${selectedUser.displayName} (${handle}): ${
          draftIsCustom ? draftMenus.join(', ') || 'none' : 'role default'
        }.`
      );
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save user menu access.'
      });
    } finally {
      setSavingUid(null);
    }
  };

  const handleResetUserToDefault = async (targetUser: AuthUserProfile) => {
    if (targetUser.source === 'env') return;
    onFeedback(null);
    setSavingUid(targetUser.uid);
    try {
      await onUpdateUserMenus(targetUser.uid, targetUser.category, null);
      if (targetUser.uid.startsWith('portal_')) {
        await onRefreshPortalUsers();
      }
      const handle = targetUser.username ? `@${targetUser.username}` : targetUser.email;
      onFeedback({
        type: 'success',
        text: `Reset ${targetUser.displayName} (${handle}) to default ${targetUser.category} sidebar menus.`
      });
      logAction(
        'Update',
        'UAC',
        `Reset sidebar menu access to ${targetUser.category} default for ${targetUser.displayName} (${handle}).`
      );
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reset user menu access.'
      });
    } finally {
      setSavingUid(null);
    }
  };

  const handleMatrixToggle = async (targetUser: AuthUserProfile, menuId: ModuleTab) => {
    if (isMenuLocked(targetUser, menuId)) return;
    onFeedback(null);
    setSavingUid(targetUser.uid);
    try {
      const currentEffective = resolveEffectiveMenus(targetUser.category, targetUser.allowedMenus);
      const exists = currentEffective.includes(menuId);
      const next = exists
        ? currentEffective.filter(id => id !== menuId)
        : [...currentEffective, menuId];
      if (targetUser.category === 'Admin' && !next.includes('user_control')) {
        next.push('user_control');
      }
      await onUpdateUserMenus(targetUser.uid, targetUser.category, next);
      if (targetUser.uid.startsWith('portal_')) {
        await onRefreshPortalUsers();
      }
      const menuLabel = MENU_CATALOG.find(m => m.id === menuId)?.label || menuId;
      const handle = targetUser.username ? `@${targetUser.username}` : targetUser.email;
      logAction(
        'Update',
        'UAC',
        `${exists ? 'Revoked' : 'Granted'} "${menuLabel}" menu for ${targetUser.displayName} (${handle}).`
      );
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update menu access.'
      });
    } finally {
      setSavingUid(null);
    }
  };

  const renderRoleIcon = (category: LoginCategory) => {
    if (category === 'Admin') return <ShieldCheck className="w-3.5 h-3.5 text-[#009080] shrink-0" />;
    if (category === 'Management')
      return <Briefcase className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />;
    return <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
  };

  const totalOperationalCount = OPERATIONAL_MENU_IDS.length;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* View Mode Segmented Switch */}
          <div className="inline-flex items-center p-1 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] gap-0.5">
            <button
              type="button"
              onClick={() => setViewMode('user')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'user'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>User-Wise Editor</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'matrix'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-semibold'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>All-Users Matrix</span>
            </button>
          </div>

          {/* Panel Filter */}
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
                      ? 'bg-[#009080] text-white font-semibold'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] font-medium'
                  }`}
                >
                  {pf === 'all' ? 'All Panels' : pf}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)] hidden sm:flex items-center gap-2">
            <span>
              <strong className="text-[var(--color-text)]">{customPolicyCount}</strong> custom
            </span>
            <span>·</span>
            <span>
              <strong className="text-[var(--color-text)]">{MENU_CATALOG.length}</strong> sidebar menus
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Find user by name, @id, dept..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] w-56 focus:outline-none focus:border-[#009080]"
            />
          </div>
        </div>
      </div>

      {/* ==================== VIEW 1: USER-WISE EDITOR ==================== */}
      {viewMode === 'user' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Select User List */}
          <div className="lg:col-span-4 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#009080]" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text)]">
                  Select User
                </h2>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)]">
                {filteredUsers.length} account{filteredUsers.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="divide-y divide-[var(--color-border)] max-h-[640px] overflow-y-auto">
              {filteredUsers.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-[var(--color-text-muted)]">
                  No users match the current search filter.
                </div>
              ) : (
                filteredUsers.map(u => {
                  const isSelected = u.uid === selectedUser?.uid;
                  const isCustom = Array.isArray(u.allowedMenus);
                  const isEnv = u.source === 'env';
                  const eff = resolveEffectiveMenus(u.category, u.allowedMenus);
                  const maxForRole = u.category === 'Admin' ? ALL_MENU_IDS.length : totalOperationalCount;

                  return (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => setSelectedUid(u.uid)}
                      className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer flex items-center justify-between gap-2.5 ${
                        isSelected
                          ? 'bg-[#009080]/10 dark:bg-[#009080]/15'
                          : 'hover:bg-[var(--color-surface-2)]/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-md text-[11px] font-bold flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? 'bg-[#009080] text-white border-[#009080]'
                              : 'bg-[var(--color-surface-2)] text-[var(--color-text)] border-[var(--color-border)]'
                          }`}
                        >
                          {(u.displayName || 'U').charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-xs truncate ${
                                isSelected
                                  ? 'font-bold text-[#007a6c] dark:text-teal-300'
                                  : 'font-semibold text-[var(--color-text)]'
                              }`}
                            >
                              {u.displayName}
                            </span>
                            {u.uid === currentUid && (
                              <span className="text-[9.5px] font-mono font-bold text-[#009080]">
                                (YOU)
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--color-text-muted)] truncate">
                            {renderRoleIcon(u.category)}
                            <span className="font-mono truncate">
                              {u.username ? `@${u.username}` : u.email}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-mono font-semibold tabular-nums text-[var(--color-text)]">
                          {eff.length}/{maxForRole}
                        </div>
                        <div
                          className={`text-[10px] font-medium ${
                            isEnv
                              ? 'text-[var(--color-text-muted)]'
                              : isCustom
                                ? 'text-[#007a6c] dark:text-teal-300'
                                : 'text-[var(--color-text-muted)]'
                          }`}
                        >
                          {isEnv ? 'Env Full' : isCustom ? 'Custom' : 'Default'}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Selected User Menu Access Editor */}
          <div className="lg:col-span-8 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl overflow-hidden">
            {!selectedUser ? (
              <div className="py-16 px-6 text-center text-xs text-[var(--color-text-muted)]">
                Select a user from the left list to manage their sidebar menu permissions.
              </div>
            ) : (
              <>
                {/* Selected User Header */}
                <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[14px] font-bold text-[var(--color-text)] truncate">
                        {selectedUser.displayName}
                      </h2>
                      <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
                        {selectedUser.username ? `@${selectedUser.username}` : selectedUser.email}
                      </span>
                      <span className="text-[11px] text-[var(--color-text-muted)]">·</span>
                      <span className="text-[11px] font-semibold text-[var(--color-text)]">
                        {selectedUser.category} Panel
                      </span>
                    </div>
                  </div>

                  {selectedUser.source !== 'env' && (
                    <div className="flex flex-wrap items-center gap-2">
                      {Array.isArray(selectedUser.allowedMenus) && (
                        <button
                          type="button"
                          disabled={savingUid === selectedUser.uid}
                          onClick={() => void handleResetUserToDefault(selectedUser)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text)] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset Default</span>
                        </button>
                      )}

                      {hasUnsavedChanges && (
                        <button
                          type="button"
                          disabled={savingUid === selectedUser.uid}
                          onClick={() => {
                            setDraftMenus(savedEffectiveForSelected);
                            setDraftIsCustom(Array.isArray(selectedUser.allowedMenus));
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-2)] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Discard
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={!hasUnsavedChanges || savingUid === selectedUser.uid}
                        onClick={() => void handleSaveSelectedUser()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#009080] hover:bg-[#007a6c] disabled:opacity-45 disabled:cursor-not-allowed text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {savingUid === selectedUser.uid ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Save Menu Access</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Quick Presets Bar */}
                {selectedUser.source !== 'env' && (
                  <div className="px-4 sm:px-5 py-2.5 bg-[var(--color-surface-2)]/60 border-b border-[var(--color-border)] flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mr-1">
                      Quick Presets:
                    </span>
                    {MENU_ACCESS_PRESETS.map(preset => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyPreset(preset.menus)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--color-surface)] hover:bg-[#009080]/10 hover:text-[#007a6c] dark:hover:text-teal-300 border border-[var(--color-border)] text-[var(--color-text)] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleApplyPreset([])}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--color-surface)] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Clear Operational
                    </button>
                  </div>
                )}

                {/* Grouped Menu Toggle List */}
                <div className="p-4 sm:p-5 space-y-5">
                  {MENU_GROUPS.map(group => {
                    const groupItems = MENU_CATALOG.filter(item => item.group === group);
                    const groupIds = groupItems.map(item => item.id);
                    const editableGroupIds = groupIds.filter(
                      id => !isMenuLocked(selectedUser, id)
                    );
                    const enabledInGroup = groupItems.filter(item =>
                      draftMenus.includes(item.id)
                    ).length;

                    return (
                      <div key={group} className="space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                              {group}
                            </h3>
                            <span className="text-[10.5px] font-mono tabular-nums text-[var(--color-text-muted)]">
                              {enabledInGroup}/{groupItems.length}
                            </span>
                          </div>
                          {selectedUser.source !== 'env' && editableGroupIds.length > 0 && (
                            <div className="flex items-center gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() => handleGroupBulkToggle(groupIds, true)}
                                className="text-[#007a6c] dark:text-teal-300 hover:underline font-medium cursor-pointer"
                              >
                                Enable all
                              </button>
                              <span className="text-[var(--color-border)]">|</span>
                              <button
                                type="button"
                                onClick={() => handleGroupBulkToggle(groupIds, false)}
                                className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:underline font-medium cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {groupItems.map(item => {
                            const lockReason = isMenuLocked(selectedUser, item.id);
                            const enabled = draftMenus.includes(item.id);

                            return (
                              <div
                                key={item.id}
                                onClick={() => {
                                  if (!lockReason) handleToggleDraftMenu(item.id);
                                }}
                                className={`flex items-start justify-between gap-3 px-3 py-2.5 rounded-lg border transition-colors ${
                                  lockReason
                                    ? 'bg-[var(--color-surface-2)]/40 border-[var(--color-border)] opacity-75 cursor-not-allowed'
                                    : enabled
                                      ? 'bg-[#009080]/[0.06] border-[#009080]/35 cursor-pointer hover:bg-[#009080]/[0.1]'
                                      : 'bg-[var(--color-surface)] border-[var(--color-border)] cursor-pointer hover:bg-[var(--color-surface-2)]/60'
                                }`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <span
                                    className={`mt-0.5 ${
                                      enabled
                                        ? 'text-[#009080]'
                                        : 'text-[var(--color-text-muted)]'
                                    }`}
                                  >
                                    {MENU_ICON_MAP[item.id]}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[var(--color-text)] leading-tight">
                                      {item.label}
                                    </div>
                                    <div className="text-[10.5px] text-[var(--color-text-muted)] leading-snug mt-0.5 line-clamp-2">
                                      {item.description}
                                    </div>
                                    {lockReason && (
                                      <div className="inline-flex items-center gap-1 mt-1 text-[10px] font-medium text-[var(--color-text-muted)]">
                                        <Lock className="w-2.5 h-2.5" />
                                        <span>
                                          {lockReason === 'env'
                                            ? 'Managed by environment'
                                            : lockReason === 'admin_required'
                                              ? 'Required for Admin accounts'
                                              : 'Restricted to Admin panel'}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={enabled}
                                  aria-label={`Toggle ${item.label} access for ${selectedUser.displayName}`}
                                  disabled={Boolean(lockReason)}
                                  onClick={e => {
                                    e.stopPropagation();
                                    if (!lockReason) handleToggleDraftMenu(item.id);
                                  }}
                                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors mt-0.5 ${
                                    enabled
                                      ? 'bg-[#009080]'
                                      : 'bg-slate-300 dark:bg-slate-700'
                                  } ${lockReason ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                                >
                                  <span
                                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                                      enabled ? 'translate-x-4.5' : 'translate-x-1'
                                    }`}
                                  />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* ==================== VIEW 2: ALL-USERS MATRIX ==================== */
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[13.5px] font-bold text-[var(--color-text)]">
              User-Wise Sidebar Menu Access Matrix
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)]">
              {filteredUsers.length} user{filteredUsers.length === 1 ? '' : 's'} × {MENU_CATALOG.length} menus
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface-2)]/80 border-b border-[var(--color-border)] text-[10px] font-bold tracking-wider uppercase text-[var(--color-text-muted)]">
                  <th className="py-2.5 px-3.5 sticky left-0 bg-[var(--color-surface-2)] z-10 min-w-[200px] border-r border-[var(--color-border)]">
                    User &amp; Panel
                  </th>
                  {MENU_CATALOG.map(menu => (
                    <th
                      key={menu.id}
                      title={menu.label}
                      className="py-2.5 px-2 text-center whitespace-nowrap"
                    >
                      {menu.shortLabel}
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Policy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] text-xs">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={MENU_CATALOG.length + 2}
                      className="py-10 px-4 text-center text-[var(--color-text-muted)]"
                    >
                      No users match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map(u => {
                    const effective = resolveEffectiveMenus(u.category, u.allowedMenus);
                    const isCustom = Array.isArray(u.allowedMenus);
                    const isRowSaving = savingUid === u.uid;

                    return (
                      <tr
                        key={u.uid}
                        className="hover:bg-[var(--color-surface-2)]/50 transition-colors"
                      >
                        <td className="py-2.5 px-3.5 sticky left-0 bg-[var(--color-surface)] border-r border-[var(--color-border)] whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-[var(--color-text)] truncate max-w-[165px]">
                                {u.displayName}
                              </div>
                              <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--color-text-muted)]">
                                {renderRoleIcon(u.category)}
                                <span>{u.category}</span>
                                <span>·</span>
                                <span className="font-mono truncate max-w-[100px]">
                                  {u.username ? `@${u.username}` : u.email}
                                </span>
                              </div>
                            </div>
                            {isRowSaving && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#009080] shrink-0" />
                            )}
                          </div>
                        </td>

                        {MENU_CATALOG.map(menu => {
                          const lockReason = isMenuLocked(u, menu.id);
                          const enabled = effective.includes(menu.id);

                          return (
                            <td key={menu.id} className="py-2 px-2 text-center">
                              <button
                                type="button"
                                disabled={Boolean(lockReason) || isRowSaving}
                                onClick={() => void handleMatrixToggle(u, menu.id)}
                                title={
                                  lockReason === 'env'
                                    ? 'Environment-managed Admin account'
                                    : lockReason === 'admin_required'
                                      ? 'UAC is always enabled for Admin accounts'
                                      : lockReason === 'admin_only'
                                        ? 'UAC is restricted to Admin accounts'
                                        : `${enabled ? 'Revoke' : 'Grant'} ${menu.label} for ${u.displayName}`
                                }
                                aria-label={`${menu.label} for ${u.displayName}: ${enabled ? 'enabled' : 'disabled'}`}
                                className={`w-6 h-6 rounded-md inline-flex items-center justify-center border transition-colors ${
                                  lockReason
                                    ? enabled
                                      ? 'bg-[#009080]/15 border-[#009080]/30 text-[#007a6c] dark:text-teal-300 cursor-not-allowed'
                                      : 'bg-[var(--color-surface-2)] border-[var(--color-border)] text-[var(--color-text-muted)]/50 cursor-not-allowed'
                                    : enabled
                                      ? 'bg-[#009080] border-[#009080] text-white hover:bg-[#007a6c] cursor-pointer'
                                      : 'bg-[var(--color-surface-2)] border-[var(--color-border)] text-transparent hover:border-[#009080]/60 cursor-pointer'
                                }`}
                              >
                                {lockReason ? (
                                  <Lock className="w-3 h-3" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </td>
                          );
                        })}

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {u.source === 'env' ? (
                            <span className="text-[10.5px] font-mono text-[var(--color-text-muted)]">
                              Env Full
                            </span>
                          ) : isCustom ? (
                            <button
                              type="button"
                              disabled={isRowSaving}
                              onClick={() => void handleResetUserToDefault(u)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-semibold text-[#007a6c] dark:text-teal-300 hover:bg-[#009080]/10 transition-colors cursor-pointer"
                              title="Reset to role default"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset</span>
                            </button>
                          ) : (
                            <span className="text-[10.5px] text-[var(--color-text-muted)]">
                              Default
                            </span>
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
    </div>
  );
};
