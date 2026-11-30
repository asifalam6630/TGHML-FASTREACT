import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  Clock,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { apiUrl, isStaticHostWithoutApi } from '../../utils/apiUrl';

interface GuestAccessConfig {
  enabled: boolean;
  requirePassCode: boolean;
  defaultDurationHours: number;
  welcomeNote: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface GuestPassItem {
  id: string;
  label: string;
  codePreview: string;
  status: 'Active' | 'Revoked' | 'Expired';
  maxUses: number;
  usedCount: number;
  durationHours: number;
  expiresAt: string;
  createdAt: string;
  createdBy: string;
  lastUsedAt: string | null;
}

interface CreatedPassNotice {
  label: string;
  plainCode: string;
  inviteUrl: string;
  expiresAt: string;
  durationHours: number;
  maxUses: number;
}

interface GuestAccessManagerProps {
  getAdminAuthHeader: () => Promise<Record<string, string> | null>;
  onSessionsChanged: () => void;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
  logAction: (action: 'Create' | 'Update' | 'Delete', moduleName: string, details: string) => void;
}

function formatShortDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const date = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const time = d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
  return `${date}, ${time}`;
}

function buildGuestInviteUrl(code: string): string {
  if (typeof window === 'undefined') return `?guest=${encodeURIComponent(code)}`;
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${window.location.origin}${normalizedBase}?guest=${encodeURIComponent(code)}`;
}

export const GuestAccessManager: React.FC<GuestAccessManagerProps> = ({
  getAdminAuthHeader,
  onSessionsChanged,
  onFeedback,
  logAction
}) => {
  const staticNoApi = isStaticHostWithoutApi();

  const [loading, setLoading] = useState<boolean>(!staticNoApi);
  const [savingPolicy, setSavingPolicy] = useState<boolean>(false);
  const [creatingPass, setCreatingPass] = useState<boolean>(false);
  const [revokingAll, setRevokingAll] = useState<boolean>(false);
  const [busyPassId, setBusyPassId] = useState<string | null>(null);
  const [confirmDeletePassId, setConfirmDeletePassId] = useState<string | null>(null);

  const [config, setConfig] = useState<GuestAccessConfig>({
    enabled: true,
    requirePassCode: false,
    defaultDurationHours: 8,
    welcomeNote: 'Direct guest workspace access with full planning & operational module controls.',
    updatedAt: null,
    updatedBy: null
  });
  const [passes, setPasses] = useState<GuestPassItem[]>([]);
  const [activeGuestSessionsCount, setActiveGuestSessionsCount] = useState<number>(0);

  // Policy draft fields
  const [draftRequireCode, setDraftRequireCode] = useState<boolean>(false);
  const [draftDurationHours, setDraftDurationHours] = useState<number>(8);
  const [draftWelcomeNote, setDraftWelcomeNote] = useState<string>(
    'Direct guest workspace access with full planning & operational module controls.'
  );

  // Create pass form fields
  const [passLabel, setPassLabel] = useState<string>('');
  const [passExpiresHours, setPassExpiresHours] = useState<number>(24);
  const [passDurationHours, setPassDurationHours] = useState<number>(4);
  const [passMaxUses, setPassMaxUses] = useState<number>(5);
  const [passCustomCode, setPassCustomCode] = useState<string>('');
  const [autoEnableOnPass, setAutoEnableOnPass] = useState<boolean>(true);

  // Newly created pass banner (plaintext shown once)
  const [createdPass, setCreatedPass] = useState<CreatedPassNotice | null>(null);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  const loadGuestData = useCallback(async () => {
    if (staticNoApi) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) {
        setLoading(false);
        return;
      }
      const resp = await fetch(apiUrl('/api/auth/guest-config'), {
        credentials: 'include',
        headers: authHeader
      });
      const ct = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('application/json')) {
        const data = (await resp.json()) as {
          config?: GuestAccessConfig;
          passes?: GuestPassItem[];
          activeGuestSessionsCount?: number;
        };
        if (data.config) {
          setConfig(data.config);
          setDraftRequireCode(data.config.requirePassCode);
          setDraftDurationHours(data.config.defaultDurationHours);
          setDraftWelcomeNote(data.config.welcomeNote);
        }
        setPasses(data.passes || []);
        setActiveGuestSessionsCount(data.activeGuestSessionsCount || 0);
      }
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeader, staticNoApi]);

  useEffect(() => {
    void loadGuestData();
  }, [loadGuestData]);

  const handleToggleGuestEnabled = async () => {
    const nextEnabled = !config.enabled;
    setSavingPolicy(true);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) throw new Error('Admin authentication session unavailable.');
      const resp = await fetch(apiUrl('/api/auth/guest-config'), {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...authHeader
        },
        body: JSON.stringify({ enabled: nextEnabled })
      });
      const data = (await resp.json()) as {
        error?: string;
        config?: GuestAccessConfig;
        revokedCount?: number;
      };
      if (!resp.ok || !data.config) {
        throw new Error(data.error || 'Unable to update Guest Access status.');
      }
      setConfig(data.config);
      logAction(
        'Update',
        'UCP',
        `${nextEnabled ? 'Enabled' : 'Disabled'} Guest Login access on portal${
          data.revokedCount ? ` (disconnected ${data.revokedCount} active guest session${data.revokedCount === 1 ? '' : 's'})` : ''
        }.`
      );
      onFeedback({
        type: 'success',
        text: nextEnabled
          ? 'Guest Login is now ENABLED on the portal login screen.'
          : `Guest Login is now DISABLED.${
              data.revokedCount
                ? ` Terminated ${data.revokedCount} active guest session${data.revokedCount === 1 ? '' : 's'}.`
                : ''
            }`
      });
      onSessionsChanged();
      await loadGuestData();
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to toggle Guest Login.'
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) throw new Error('Admin authentication session unavailable.');
      const resp = await fetch(apiUrl('/api/auth/guest-config'), {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...authHeader
        },
        body: JSON.stringify({
          requirePassCode: draftRequireCode,
          defaultDurationHours: draftDurationHours,
          welcomeNote: draftWelcomeNote.trim()
        })
      });
      const data = (await resp.json()) as { error?: string; config?: GuestAccessConfig };
      if (!resp.ok || !data.config) {
        throw new Error(data.error || 'Unable to save Guest Login policy.');
      }
      setConfig(data.config);
      logAction(
        'Update',
        'UCP',
        `Updated Guest Login policy (${data.config.requirePassCode ? 'Pass Code Required' : 'Open One-Click'}, ${data.config.defaultDurationHours}h session limit).`
      );
      onFeedback({
        type: 'success',
        text: 'Saved Guest Login access policy.'
      });
      onSessionsChanged();
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save Guest Login policy.'
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreatePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingPass(true);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) throw new Error('Admin authentication session unavailable.');
      const resp = await fetch(apiUrl('/api/auth/guest-passes'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...authHeader
        },
        body: JSON.stringify({
          label: passLabel.trim() || 'Guest Visitor Pass',
          expiresInHours: passExpiresHours,
          durationHours: passDurationHours,
          maxUses: passMaxUses,
          customCode: passCustomCode.trim(),
          autoEnable: autoEnableOnPass
        })
      });
      const data = (await resp.json()) as {
        error?: string;
        pass?: GuestPassItem;
        plainCode?: string;
        config?: GuestAccessConfig;
      };
      if (!resp.ok || !data.pass || !data.plainCode) {
        throw new Error(data.error || 'Unable to generate Guest Access Pass.');
      }
      if (data.config) {
        setConfig(data.config);
      }
      setCreatedPass({
        label: data.pass.label,
        plainCode: data.plainCode,
        inviteUrl: buildGuestInviteUrl(data.plainCode),
        expiresAt: data.pass.expiresAt,
        durationHours: data.pass.durationHours,
        maxUses: data.pass.maxUses
      });
      setPassLabel('');
      setPassCustomCode('');
      logAction(
        'Create',
        'UCP',
        `Generated Guest Access Pass "${data.pass.label}" (${data.pass.codePreview}, expires ${formatShortDateTime(data.pass.expiresAt)}).`
      );
      onFeedback({
        type: 'success',
        text: `Generated Guest Access Pass "${data.pass.label}". Copy the pass code or invite link below.`
      });
      onSessionsChanged();
      await loadGuestData();
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate Guest Access Pass.'
      });
    } finally {
      setCreatingPass(false);
    }
  };

  const handleRevokePass = async (pass: GuestPassItem) => {
    setBusyPassId(pass.id);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) throw new Error('Admin authentication session unavailable.');
      const resp = await fetch(apiUrl(`/api/auth/guest-passes/${encodeURIComponent(pass.id)}/revoke`), {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...authHeader
        }
      });
      const data = (await resp.json()) as { error?: string; revokedCount?: number };
      if (!resp.ok) throw new Error(data.error || 'Unable to revoke Guest Pass.');
      logAction(
        'Update',
        'UCP',
        `Revoked Guest Access Pass "${pass.label}" (${pass.codePreview}).`
      );
      onFeedback({
        type: 'success',
        text: `Revoked Guest Pass "${pass.label}"${
          data.revokedCount ? ` and signed out ${data.revokedCount} active guest(s).` : '.'
        }`
      });
      onSessionsChanged();
      await loadGuestData();
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to revoke Guest Pass.'
      });
    } finally {
      setBusyPassId(null);
    }
  };

  const handleDeletePass = async (pass: GuestPassItem) => {
    setBusyPassId(pass.id);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) throw new Error('Admin authentication session unavailable.');
      const resp = await fetch(apiUrl(`/api/auth/guest-passes/${encodeURIComponent(pass.id)}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...authHeader
        }
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) throw new Error(data.error || 'Unable to delete Guest Pass.');
      setConfirmDeletePassId(null);
      logAction('Delete', 'UCP', `Deleted Guest Access Pass "${pass.label}" (${pass.codePreview}).`);
      onFeedback({ type: 'success', text: `Deleted Guest Pass "${pass.label}".` });
      onSessionsChanged();
      await loadGuestData();
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete Guest Pass.'
      });
    } finally {
      setBusyPassId(null);
    }
  };

  const handleRevokeAllGuestSessions = async () => {
    setRevokingAll(true);
    try {
      const authHeader = await getAdminAuthHeader();
      if (!authHeader) throw new Error('Admin authentication session unavailable.');
      const resp = await fetch(apiUrl('/api/auth/guest-sessions/revoke-all'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...authHeader
        }
      });
      const data = (await resp.json()) as { error?: string; revokedCount?: number };
      if (!resp.ok) throw new Error(data.error || 'Unable to revoke guest sessions.');
      logAction('Update', 'UCP', `Disconnected ${data.revokedCount || 0} active Guest session(s).`);
      onFeedback({
        type: 'success',
        text: `Disconnected ${data.revokedCount || 0} active Guest session${data.revokedCount === 1 ? '' : 's'}.`
      });
      onSessionsChanged();
      await loadGuestData();
    } catch (err: unknown) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to disconnect guest sessions.'
      });
    } finally {
      setRevokingAll(false);
    }
  };

  const handleCopyText = async (value: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      onFeedback({ type: 'error', text: 'Clipboard access blocked. Please select and copy manually.' });
    }
  };

  if (staticNoApi) {
    return (
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-6 text-center space-y-2">
        <AlertCircle className="w-7 h-7 text-amber-500 mx-auto" />
        <h3 className="text-sm font-bold text-[var(--color-text)]">
          Backend Auth API Required for Guest Login Control
        </h3>
        <p className="text-xs text-[var(--color-text-muted)] max-w-lg mx-auto leading-relaxed">
          Guest Access Passes are verified server-side for security. Deploy the Cloud Run backend and configure{' '}
          <code className="font-mono text-[var(--color-text)]">VITE_API_BASE_URL</code> to enable Admin-controlled Guest Login on GitHub Pages.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top 2-Column Layout: Master Policy + Generate Guest Pass */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Master Guest Access Policy Card */}
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                    config.enabled
                      ? 'bg-[#009080]/12 border-[#009080]/30 text-[#009080]'
                      : 'bg-[var(--color-surface-2)] border-[var(--color-border)] text-[var(--color-text-muted)]'
                  }`}
                >
                  <Ticket className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-[14px] font-bold text-[var(--color-text)]">
                      Guest Login Access Control
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                        config.enabled
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-[var(--color-surface-2)] text-[var(--color-text-muted)] border-[var(--color-border)]'
                      }`}
                    >
                      {config.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                    Control whether external guests or buyers can sign in with read-only access.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={savingPolicy || loading}
                onClick={() => void handleToggleGuestEnabled()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                  config.enabled
                    ? 'bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                    : 'bg-[#009080] hover:bg-[#007a6c] text-white shadow-xs'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{config.enabled ? 'Disable Guest Login' : 'Enable Guest Login'}</span>
              </button>
            </div>

            <form onSubmit={handleSavePolicy} className="space-y-3.5 pt-2 border-t border-[var(--color-border)]">
              {/* Access Mode */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Guest Sign-In Mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftRequireCode(true)}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      draftRequireCode
                        ? 'border-[#009080] bg-[#009080]/8 ring-1 ring-[#009080]/30'
                        : 'border-[var(--color-border)] bg-[var(--color-surface-2)]/60 hover:bg-[var(--color-surface-2)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text)]">
                      <KeyRound className="w-3.5 h-3.5 text-[#009080]" />
                      <span>Admin Pass Code</span>
                    </div>
                    <p className="text-[10.5px] text-[var(--color-text-muted)] mt-0.5 leading-snug">
                      Guests must enter an Admin-issued pass code or invite link.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDraftRequireCode(false)}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      !draftRequireCode
                        ? 'border-[#009080] bg-[#009080]/8 ring-1 ring-[#009080]/30'
                        : 'border-[var(--color-border)] bg-[var(--color-surface-2)]/60 hover:bg-[var(--color-surface-2)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text)]">
                      <Users className="w-3.5 h-3.5 text-amber-500" />
                      <span>Open One-Click Guest</span>
                    </div>
                    <p className="text-[10.5px] text-[var(--color-text-muted)] mt-0.5 leading-snug">
                      Visitors enter read-only Guest View directly with their name.
                    </p>
                  </button>
                </div>
              </div>

              {/* Session Duration + Welcome Note */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="guest-default-duration"
                    className="block text-[11px] font-semibold text-[var(--color-text)] mb-1"
                  >
                    Default Session Limit
                  </label>
                  <select
                    id="guest-default-duration"
                    value={draftDurationHours}
                    onChange={e => setDraftDurationHours(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                  >
                    <option value={1}>1 Hour</option>
                    <option value={2}>2 Hours</option>
                    <option value={4}>4 Hours</option>
                    <option value={8}>8 Hours</option>
                    <option value={12}>12 Hours</option>
                    <option value={24}>24 Hours</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="guest-welcome-note"
                    className="block text-[11px] font-semibold text-[var(--color-text)] mb-1"
                  >
                    Guest Login Notice Banner
                  </label>
                  <input
                    id="guest-welcome-note"
                    type="text"
                    maxLength={220}
                    value={draftWelcomeNote}
                    onChange={e => setDraftWelcomeNote(e.target.value)}
                    placeholder="Read-only guest preview authorized by Turag Admin."
                    className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="text-[11px] text-[var(--color-text-muted)] flex items-center gap-2">
                  <span>
                    Online Guests:{' '}
                    <strong className="text-amber-600 dark:text-amber-400 font-mono">
                      {activeGuestSessionsCount}
                    </strong>
                  </span>
                  {activeGuestSessionsCount > 0 && (
                    <button
                      type="button"
                      disabled={revokingAll}
                      onClick={() => void handleRevokeAllGuestSessions()}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/25 text-[10.5px] font-semibold cursor-pointer"
                    >
                      <Ban className="w-3 h-3" />
                      <span>Disconnect All</span>
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={savingPolicy || loading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
                >
                  {savingPolicy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                  <span>Save Policy</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* 2. Generate Guest Access Pass Card */}
        <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-500/12 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[14px] font-bold text-[var(--color-text)]">
                Generate Guest Access Pass
              </h2>
              <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                Issue a time-limited, revocable pass code and direct invite link for buyers, auditors, or visitors.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreatePass} className="space-y-3 pt-2 border-t border-[var(--color-border)]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="guest-pass-label"
                  className="block text-[11px] font-semibold text-[var(--color-text)] mb-1"
                >
                  Visitor / Purpose Label
                </label>
                <input
                  id="guest-pass-label"
                  type="text"
                  required
                  maxLength={80}
                  value={passLabel}
                  onChange={e => setPassLabel(e.target.value)}
                  placeholder="e.g. Buyer Visit — H&M"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                />
              </div>

              <div>
                <label
                  htmlFor="guest-custom-code"
                  className="block text-[11px] font-semibold text-[var(--color-text)] mb-1"
                >
                  Custom Pass Code <span className="font-normal text-[var(--color-text-muted)]">(Optional)</span>
                </label>
                <input
                  id="guest-custom-code"
                  type="text"
                  maxLength={32}
                  value={passCustomCode}
                  onChange={e => setPassCustomCode(e.target.value.toUpperCase())}
                  placeholder="Auto-generate TG-XXXX-XXXX"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] font-mono text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="guest-pass-expiry"
                  className="block text-[11px] font-semibold text-[var(--color-text)] mb-1"
                >
                  Pass Valid For
                </label>
                <select
                  id="guest-pass-expiry"
                  value={passExpiresHours}
                  onChange={e => setPassExpiresHours(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                >
                  <option value={4}>4 Hours</option>
                  <option value={24}>24 Hours</option>
                  <option value={72}>3 Days</option>
                  <option value={168}>7 Days</option>
                  <option value={720}>30 Days</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="guest-pass-session"
                  className="block text-[11px] font-semibold text-[var(--color-text)] mb-1"
                >
                  Session TTL
                </label>
                <select
                  id="guest-pass-session"
                  value={passDurationHours}
                  onChange={e => setPassDurationHours(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                >
                  <option value={1}>1 Hour</option>
                  <option value={2}>2 Hours</option>
                  <option value={4}>4 Hours</option>
                  <option value={8}>8 Hours</option>
                  <option value={24}>24 Hours</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="guest-pass-uses"
                  className="block text-[11px] font-semibold text-[var(--color-text)] mb-1"
                >
                  Max Logins
                </label>
                <select
                  id="guest-pass-uses"
                  value={passMaxUses}
                  onChange={e => setPassMaxUses(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--color-surface-2)] border border-[var(--color-border)] text-xs text-[var(--color-text)] focus:outline-none focus:border-[#009080]"
                >
                  <option value={1}>1 Use (Single)</option>
                  <option value={5}>5 Uses</option>
                  <option value={25}>25 Uses</option>
                  <option value={0}>Unlimited</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-[11px] text-[var(--color-text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoEnableOnPass}
                  onChange={e => setAutoEnableOnPass(e.target.checked)}
                  className="rounded border-[var(--color-border)] accent-[#009080]"
                />
                <span>Enable Guest Login automatically</span>
              </label>

              <button
                type="submit"
                disabled={creatingPass}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#009080] hover:bg-[#007a6c] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
              >
                {creatingPass ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Generate Guest Pass</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* One-Time Shareable Guest Pass Banner */}
      {createdPass && (
        <div className="bg-teal-500/8 border border-[#009080]/40 rounded-xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Ticket className="w-5 h-5 text-[#009080] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-bold text-[var(--color-text)]">
                  Guest Pass Ready to Share — {createdPass.label}
                </h3>
                <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                  Copy this pass code or direct invite link now. For security, the plaintext code is stored hashed on the server and shown only once.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCreatedPass(null)}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[var(--color-text-muted)] cursor-pointer"
              aria-label="Close pass notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Guest Access Code
                </div>
                <div className="font-mono text-sm font-bold tracking-wider text-[#007a6c] dark:text-teal-300 truncate">
                  {createdPass.plainCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyText(createdPass.plainCode, 'code')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#009080] hover:bg-[#007a6c] text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                {copiedField === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedField === 'code' ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Direct Guest Invite Link
                </div>
                <div className="font-mono text-[11px] text-[var(--color-text)] truncate">
                  {createdPass.inviteUrl}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyText(createdPass.inviteUrl, 'link')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-semibold cursor-pointer shrink-0"
              >
                {copiedField === 'link' ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{copiedField === 'link' ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Issued Guest Access Passes Table */}
      <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[13.5px] font-bold text-[var(--color-text)]">
              Issued Guest Access Passes ({passes.length})
            </h3>
            <p className="text-[11px] text-[var(--color-text-muted)]">
              Revoking a pass immediately ends all active guest sessions created with that pass.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadGuestData()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--color-surface-2)] hover:bg-[var(--color-surface-3)] border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text)] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[var(--color-surface-2)]/80 border-b border-[var(--color-border)] text-[10px] font-bold tracking-wider uppercase text-[var(--color-text-muted)]">
                <th className="py-2.5 px-4">Visitor / Label</th>
                <th className="py-2.5 px-4">Masked Code</th>
                <th className="py-2.5 px-4">Usage</th>
                <th className="py-2.5 px-4">Session TTL</th>
                <th className="py-2.5 px-4">Expires At</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-[var(--color-text-muted)]">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#009080]" />
                      Loading guest access passes...
                    </span>
                  </td>
                </tr>
              ) : passes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-[var(--color-text-muted)]">
                    No Guest Access Passes issued yet. Use the form above to generate your first guest pass.
                  </td>
                </tr>
              ) : (
                passes.map(pass => {
                  const busy = busyPassId === pass.id;
                  return (
                    <tr key={pass.id} className="hover:bg-[var(--color-surface-2)]/50 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-[var(--color-text)]">{pass.label}</div>
                        <div className="text-[10.5px] text-[var(--color-text-muted)]">
                          Issued by {pass.createdBy} · {formatShortDateTime(pass.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11.5px] font-semibold text-[var(--color-text)] whitespace-nowrap">
                        {pass.codePreview}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[var(--color-text)] whitespace-nowrap">
                        {pass.usedCount} / {pass.maxUses === 0 ? '∞' : pass.maxUses}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[var(--color-text-muted)]">
                        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <Clock className="w-3 h-3" />
                          {pass.durationHours}h
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[var(--color-text-muted)] whitespace-nowrap">
                        {formatShortDateTime(pass.expiresAt)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${
                            pass.status === 'Active'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                              : pass.status === 'Expired'
                                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {pass.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        {confirmDeletePassId === pass.id ? (
                          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30">
                            <span className="text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">
                              Delete?
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeletePass(pass)}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-semibold cursor-pointer"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePassId(null)}
                              className="px-2 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[10.5px] text-[var(--color-text)] cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {pass.status === 'Active' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRevokePass(pass)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10.5px] font-semibold cursor-pointer disabled:opacity-60"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Revoke</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeletePassId(pass.id)}
                              title="Delete pass record"
                              className="p-1.5 rounded-md bg-[var(--color-surface-2)] hover:bg-rose-500/15 border border-[var(--color-border)] hover:border-rose-500/30 text-[var(--color-text-muted)] hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
    </div>
  );
};
