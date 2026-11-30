import React, { useEffect, useState } from 'react';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  LogOut,
  Sun,
  Moon,
  Loader2,
  KeyRound,
  Ticket
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { assetUrl } from '../../utils/apiUrl';

const LOGIN_BACKGROUND_IMAGE = assetUrl('assets/aistudio/image_8f59f25b.png');

export const LoginPage: React.FC = () => {
  const {
    portalApiAvailable,
    portalSetupRequired,
    portalStatusLoading,
    guestAccessStatus,
    signInWithCredentials,
    signInAsGuest,
    setupPortalCredentials,
    signInWithGoogle,
    confirmManagementFallback,
    signOutUser,
    isSigningIn,
    authError,
    pendingRoleNotice,
    clearAuthError
  } = useAuth();
  const { theme, setTheme } = useApp();

  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);

  // Admin-controlled Guest Login state
  const [guestMode, setGuestMode] = useState<boolean>(false);
  const [guestName, setGuestName] = useState<string>('');
  const [guestPassCode, setGuestPassCode] = useState<string>('');
  const [invitedViaLink, setInvitedViaLink] = useState<boolean>(false);

  // First-time portal credential setup state (single Username + Password)
  const [setupUsername, setSetupUsername] = useState<string>('admin');
  const [setupPassword, setSetupPassword] = useState<string>('');
  const [showSetupPassword, setShowSetupPassword] = useState<boolean>(false);

  const [imgFailed, setImgFailed] = useState<boolean>(false);

  // Auto-open Guest Login if opened via an Admin-generated ?guest=CODE invite link, then scrub URL immediately
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const rawGuestCode = params.get('guest');
      if (rawGuestCode !== null) {
        const cleaned = rawGuestCode.trim().toUpperCase().slice(0, 64);
        if (cleaned) {
          setGuestPassCode(cleaned);
        }
        setGuestMode(true);
        setInvitedViaLink(true);
        params.delete('guest');
        const nextSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch {
      // ignore URL parsing errors
    }
  }, []);

  const isDark = theme !== 'light';

  const handleToggleTheme = () => {
    setTheme(isDark ? 'light' : 'dark');
  };

  const handleCredentialsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSigningIn) return;
    void signInWithCredentials(username, password);
  };

  const handleGuestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSigningIn) return;
    void signInAsGuest(guestName, guestPassCode);
  };

  const handleSetupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSigningIn) return;
    void setupPortalCredentials({
      username: setupUsername.trim() || 'admin',
      password: setupPassword
    });
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex items-center justify-center p-4 sm:p-6 bg-slate-950 font-sans">
      {/* Full-Bleed Turag Campus Background Image with Fallback */}
      {!imgFailed ? (
        <img
          src={LOGIN_BACKGROUND_IMAGE}
          alt="Turag Garments & Hosiery Mills Ltd. manufacturing campus"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center select-none"
        />
      ) : (
        <div
          className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-teal-950"
          aria-hidden="true"
        />
      )}

      {/* Subtle atmospheric veil for crisp contrast behind the centered auth card */}
      <div className="absolute inset-0 bg-slate-950/35" aria-hidden="true" />

      {/* Quiet Top-Right Theme Toggle */}
      <button
        type="button"
        onClick={handleToggleTheme}
        className="fixed top-4 right-4 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer shadow-sm whitespace-nowrap"
        aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      >
        {isDark ? (
          <>
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span>Light</span>
          </>
        ) : (
          <>
            <Moon className="w-3.5 h-3.5 text-slate-600" />
            <span>Dark</span>
          </>
        )}
      </button>

      {/* Centered Turag Planning Authentication Card */}
      <div className="relative z-10 w-full max-w-[440px] rounded-[26px] bg-white/97 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/80 shadow-[0_24px_60px_rgba(15,23,42,0.28)] px-7 sm:px-9 py-8 sm:py-9 transition-colors">
        {/* Top Centered Framed TURAG Logo */}
        <div className="flex justify-center mb-5">
          <div className="inline-flex items-center justify-center px-7 py-2.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <img
              src={assetUrl('assets/aistudio/image_bfec73ab.png')}
              alt="TURAG"
              referrerPolicy="no-referrer"
              className="h-11 sm:h-12 w-auto object-contain select-none"
            />
          </div>
        </div>

        {/* Centered Title & Subtitle */}
        <div className="text-center space-y-2 mb-7">
          <h1 className="text-[23px] sm:text-[25px] font-bold tracking-tight text-slate-950 dark:text-white leading-tight text-balance">
            TURAG PULSE
          </h1>
          <p className="text-[13.5px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-[330px] mx-auto">
            Turag Group Production Unified Line &amp; Sewing Execution
          </p>
        </div>

        {/* Role Mismatch Notice */}
        {pendingRoleNotice ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
              <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Authorized for {pendingRoleNotice.actual} Access
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  <strong>{pendingRoleNotice.email}</strong> is currently assigned to {pendingRoleNotice.actual} panel access. Continue to the workspace or switch accounts.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => void confirmManagementFallback()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#009080] hover:bg-[#007a6c] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Switch</span>
              </button>
            </div>
          </div>
        ) : portalStatusLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#009080]" />
            <span>Checking portal status...</span>
          </div>
        ) : !portalApiAvailable ? (
          /* Static Host (e.g. GitHub Pages without Cloud Run API): Direct Google Sign-In */
          <div className="space-y-4">
            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => void signInWithGoogle()}
              className="w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#009080] hover:bg-[#007a6c] disabled:opacity-60 text-white text-[15px] font-semibold transition-colors cursor-pointer shadow-sm whitespace-nowrap"
            >
              {isSigningIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Signing In…</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.47-1.69 4.31-5.27 4.31-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.14 14.69 3.2 12.17 3.2 7.22 3.2 3.2 7.22 3.2 12.17s4.02 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.27z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => void signInAsGuest('Guest User')}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100/80 dark:hover:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Ticket className="w-4 h-4 shrink-0" />
              <span>Continue as Guest (Direct Access)</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <p className="text-[11.5px] text-center text-slate-500 dark:text-slate-400 leading-relaxed">
              Sign in with Google, or enter directly in Guest Mode with full planning access. Configure <code className="font-mono text-slate-700 dark:text-slate-300">VITE_API_BASE_URL</code> for staff username &amp; password sign-in.
            </p>
          </div>
        ) : portalSetupRequired ? (
          /* Clean Single-Credential First-Run Setup Form */
          <form onSubmit={handleSetupSubmit} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/30 rounded-xl px-3.5 py-2.5 leading-relaxed">
              First-time setup: choose your portal username and password to activate sign-in.
            </p>

            <div>
              <label
                htmlFor="setup-username"
                className="block text-[13.5px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                Username
              </label>
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#edf3fc] dark:bg-slate-800/90 border-2 border-slate-200/90 dark:border-slate-700 focus-within:border-[#009080] transition-colors">
                <User className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                <input
                  id="setup-username"
                  type="text"
                  required
                  minLength={3}
                  autoComplete="username"
                  value={setupUsername}
                  onChange={e => {
                    setSetupUsername(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="admin"
                  className="w-full bg-transparent text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="setup-password"
                className="block text-[13.5px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                Password
              </label>
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#edf3fc] dark:bg-slate-800/90 border-2 border-slate-200/90 dark:border-slate-700 focus-within:border-[#009080] transition-colors">
                <Lock className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                <input
                  id="setup-password"
                  type={showSetupPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={setupPassword}
                  onChange={e => {
                    setSetupPassword(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="Set password (min 6 characters)"
                  className="w-full bg-transparent text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowSetupPassword(prev => !prev)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer shrink-0"
                  aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                >
                  {showSetupPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <div className="pt-1.5">
              <button
                type="submit"
                disabled={isSigningIn}
                className="w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#009080] hover:bg-[#007a6c] disabled:opacity-60 text-white text-[15px] font-semibold transition-colors cursor-pointer shadow-sm whitespace-nowrap"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Activating…</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </>
                )}
              </button>
            </div>
          </form>
        ) : guestMode ? (
          /* Admin-Authorized Guest Access Login Form */
          <form onSubmit={handleGuestSubmit} className="space-y-4">
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs leading-relaxed">
              <Ticket className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  Guest Mode (Full Planning Access · Up to {guestAccessStatus.defaultDurationHours}h)
                </div>
                <div className="opacity-90 mt-0.5">{guestAccessStatus.welcomeNote}</div>
              </div>
            </div>

            {!guestAccessStatus.enabled ? (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Guest login is currently disabled by the Administrator. Please ask your Admin to enable Guest Access in UCP.
                </span>
              </div>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="guest-name"
                    className="block text-[13.5px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                  >
                    Your Name <span className="text-xs font-normal text-slate-400">(Optional)</span>
                  </label>
                  <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#edf3fc] dark:bg-slate-800/90 border-2 border-slate-200/90 dark:border-slate-700 focus-within:border-[#009080] transition-colors">
                    <User className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                    <input
                      id="guest-name"
                      type="text"
                      maxLength={60}
                      value={guestName}
                      onChange={e => {
                        setGuestName(e.target.value);
                        if (authError) clearAuthError();
                      }}
                      placeholder="e.g. Buyer Visitor / Guest Name"
                      className="w-full bg-transparent text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                {(guestAccessStatus.requirePassCode || invitedViaLink || guestPassCode.length > 0) && (
                  <div>
                    <label
                      htmlFor="guest-pass-code"
                      className="block text-[13.5px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                    >
                      Admin Guest Access Code
                    </label>
                    <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#edf3fc] dark:bg-slate-800/90 border-2 border-slate-200/90 dark:border-slate-700 focus-within:border-[#009080] transition-colors">
                      <KeyRound className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                      <input
                        id="guest-pass-code"
                        type="text"
                        required={guestAccessStatus.requirePassCode}
                        maxLength={64}
                        autoComplete="one-time-code"
                        value={guestPassCode}
                        onChange={e => {
                          setGuestPassCode(e.target.value.toUpperCase());
                          if (authError) clearAuthError();
                        }}
                        placeholder="TG-XXXX-XXXX"
                        className="w-full bg-transparent font-mono tracking-wider text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                )}

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={isSigningIn}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#009080] hover:bg-[#007a6c] disabled:opacity-60 text-white text-[15px] font-semibold transition-colors cursor-pointer shadow-sm whitespace-nowrap"
                  >
                    {isSigningIn ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Entering Guest View…</span>
                      </>
                    ) : (
                      <>
                        <span>Enter as Guest</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </>
                    )}
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setGuestMode(false);
                clearAuthError();
              }}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Staff Sign-In</span>
            </button>
          </form>
        ) : (
          /* Standard Username + Password Sign-In Form (Exact Turag Portal Reference Format) */
          <form onSubmit={handleCredentialsSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="portal-username"
                className="block text-[13.5px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                Username
              </label>
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#edf3fc] dark:bg-slate-800/90 border-2 border-slate-200/90 dark:border-slate-700 focus-within:border-[#009080] transition-colors">
                <User className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                <input
                  id="portal-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={e => {
                    setUsername(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="admin"
                  className="w-full bg-transparent text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="portal-password"
                className="block text-[13.5px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                Password
              </label>
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#edf3fc] dark:bg-slate-800/90 border-2 border-slate-200/90 dark:border-slate-700 focus-within:border-[#009080] transition-colors">
                <Lock className="w-[18px] h-[18px] text-slate-400 shrink-0" />
                <input
                  id="portal-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="••••••"
                  className="w-full bg-transparent text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(prev => !prev)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer shrink-0"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <div className="pt-1.5">
              <button
                type="submit"
                disabled={isSigningIn}
                className="w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#009080] hover:bg-[#007a6c] disabled:opacity-60 text-white text-[15px] font-semibold transition-colors cursor-pointer shadow-sm whitespace-nowrap"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Signing In…</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Secondary Sign-In Options: Direct Guest Mode + Google Sign-In */}
        {!pendingRoleNotice && portalApiAvailable && !guestMode && (
          <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
            {guestAccessStatus.enabled && (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => {
                  clearAuthError();
                  if (guestAccessStatus.requirePassCode) {
                    setGuestMode(true);
                  } else {
                    void signInAsGuest('Guest User');
                  }
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100/80 dark:hover:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Ticket className="w-4 h-4 shrink-0" />
                <span>
                  {guestAccessStatus.requirePassCode
                    ? 'Guest Login (Admin Pass Code)'
                    : 'Continue as Guest (Direct Access)'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}

            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => void signInWithGoogle()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.47-1.69 4.31-5.27 4.31-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.14 14.69 3.2 12.17 3.2 7.22 3.2 3.2 7.22 3.2 12.17s4.02 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.27z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
