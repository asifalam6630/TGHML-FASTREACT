import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  Timestamp
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  BOOTSTRAPPED_ADMIN_EMAIL,
  BLUEPRINT_LIMITS,
  OperationType,
  handleFirestoreError,
  sanitizeDocId,
  sanitizeString
} from '../firebase';
import { ModuleTab } from '../types';
import {
  hasMenuPermission,
  resolveEffectiveMenus,
  sanitizeAllowedMenus
} from '../config/menuConfig';
import { apiUrl, isStaticHostWithoutApi } from '../utils/apiUrl';

export type LoginCategory = 'Admin' | 'Management' | 'User' | 'Guest';
export type AccountStatus = 'Active' | 'Disabled';
export type AuthMethod = 'portal' | 'google' | 'guest' | null;

export interface GuestAccessPublicStatus {
  enabled: boolean;
  requirePassCode: boolean;
  defaultDurationHours: number;
  welcomeNote: string;
}

const DEFAULT_GUEST_ACCESS_STATUS: GuestAccessPublicStatus = {
  enabled: true,
  requirePassCode: false,
  defaultDurationHours: 8,
  welcomeNote: 'Direct guest workspace access with full planning & operational module controls.'
};

export interface AuthUserProfile {
  uid: string;
  username?: string;
  employeeId?: string;
  displayName: string;
  email: string;
  phone?: string;
  designation?: string;
  photoURL?: string;
  category: LoginCategory;
  department: string;
  unitScope?: string;
  status?: AccountStatus;
  allowedMenus?: ModuleTab[];
  passwordSet?: boolean;
  passwordUpdatedAt?: string | null;
  source?: 'env' | 'setup' | 'admin_created' | 'google';
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
  lastLoginAt?: Timestamp | string | null;
}

export interface UpdateFirestoreUserPayload {
  displayName?: string;
  employeeId?: string;
  phone?: string;
  designation?: string;
  department?: string;
  unitScope?: string;
  category?: LoginCategory;
  status?: AccountStatus;
  allowedMenus?: ModuleTab[] | null;
}

export interface PendingRoleNotice {
  requested: 'Admin';
  actual: 'Management' | 'User';
  email: string;
  displayName: string;
}

export interface PortalSetupPayload {
  username: string;
  password: string;
}

interface AuthContextValue {
  authMethod: AuthMethod;
  isAuthenticated: boolean;
  firebaseUser: User | null;
  portalToken: string | null;
  portalApiAvailable: boolean;
  portalSetupRequired: boolean;
  portalStatusLoading: boolean;
  guestAccessStatus: GuestAccessPublicStatus;
  profile: AuthUserProfile | null;
  activeCategory: LoginCategory | null;
  effectiveAllowedMenus: ModuleTab[];
  hasMenuAccess: (tab: ModuleTab) => boolean;
  isAuthorizedAdmin: boolean;
  isBootstrappedAdmin: boolean;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  pendingRoleNotice: PendingRoleNotice | null;
  activeSessionId: string | null;
  getAdminAuthHeader: () => Promise<Record<string, string> | null>;
  refreshPortalStatus: () => Promise<void>;
  signInWithCredentials: (username: string, password: string) => Promise<void>;
  signInAsGuest: (guestName?: string, passCode?: string) => Promise<void>;
  setupPortalCredentials: (payload: PortalSetupPayload) => Promise<void>;
  signInWithGoogle: (selectedCategory?: LoginCategory) => Promise<void>;
  confirmManagementFallback: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
  updateUserCategory: (
    targetUid: string,
    targetEmail: string,
    nextCategory: LoginCategory
  ) => Promise<void>;
  updateFirestoreUserProfile: (
    targetUid: string,
    targetEmail: string,
    updates: UpdateFirestoreUserPayload
  ) => Promise<void>;
  updateUserMenuAccess: (
    targetUid: string,
    targetCategory: LoginCategory,
    allowedMenus: ModuleTab[] | null
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const VIEW_CATEGORY_KEY = 'turag_v4_selected_login_category';

function detectDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobile = /Mobile|Android|iPhone|iPad/i.test(ua);
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  return sanitizeString(
    `${isMobile ? 'Mobile' : 'Desktop'} · ${browser}`,
    BLUEPRINT_LIMITS.DEVICE_MAX,
    'Desktop · Browser'
  );
}

function defaultDeptFor(category: LoginCategory): string {
  if (category === 'Admin') return 'IE & Planning';
  if (category === 'Management') return 'Factory Management';
  if (category === 'Guest') return 'Guest Visitor';
  return 'Production Floor';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authMethod, setAuthMethod] = useState<AuthMethod>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  // Server-verified Bearer token kept strictly in JS memory (never localStorage/sessionStorage)
  const [portalToken, setPortalToken] = useState<string | null>(null);
  const [portalApiAvailable, setPortalApiAvailable] = useState<boolean>(() => !isStaticHostWithoutApi());
  const [portalSetupRequired, setPortalSetupRequired] = useState<boolean>(false);
  const [portalStatusLoading, setPortalStatusLoading] = useState<boolean>(() => !isStaticHostWithoutApi());
  const [guestAccessStatus, setGuestAccessStatus] = useState<GuestAccessPublicStatus>(DEFAULT_GUEST_ACCESS_STATUS);
  const [profile, setProfile] = useState<AuthUserProfile | null>(null);
  const [activeCategory, setActiveCategory] = useState<LoginCategory | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingRoleNotice, setPendingRoleNotice] = useState<PendingRoleNotice | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const requestedCategoryRef = useRef<LoginCategory | null>(null);
  const sessionStartMsRef = useRef<number | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const portalTokenRef = useRef<string | null>(null);
  const firebaseAuthSettledRef = useRef<boolean>(false);
  const portalSessionSettledRef = useRef<boolean>(false);

  const markAuthReadyIfBothSettled = useCallback(() => {
    if (firebaseAuthSettledRef.current && portalSessionSettledRef.current) {
      setAuthReady(true);
    }
  }, []);

  const isBootstrappedAdmin = Boolean(
    firebaseUser?.emailVerified &&
      firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  const isAuthorizedAdmin = Boolean(isBootstrappedAdmin || profile?.category === 'Admin');
  const isAuthenticated = Boolean(
    (firebaseUser || portalToken || authMethod === 'guest') && activeCategory
  );

  const effectiveAllowedMenus = useMemo(
    () => resolveEffectiveMenus(activeCategory, profile?.allowedMenus),
    [activeCategory, profile?.allowedMenus]
  );

  const hasMenuAccess = useCallback(
    (tab: ModuleTab) => hasMenuPermission(tab, effectiveAllowedMenus),
    [effectiveAllowedMenus]
  );

  const getAdminAuthHeader = useCallback(async (): Promise<Record<string, string> | null> => {
    if (portalTokenRef.current) {
      return { Authorization: `Bearer ${portalTokenRef.current}` };
    }
    if (firebaseUser) {
      try {
        const idToken = await firebaseUser.getIdToken();
        if (idToken) {
          return { Authorization: `Bearer ${idToken}` };
        }
      } catch {
        return null;
      }
    }
    return null;
  }, [firebaseUser]);

  const fetchPortalStatus = useCallback(async () => {
    if (isStaticHostWithoutApi()) {
      setPortalApiAvailable(false);
      setPortalSetupRequired(false);
      setGuestAccessStatus(DEFAULT_GUEST_ACCESS_STATUS);
      setPortalStatusLoading(false);
      return;
    }
    setPortalStatusLoading(true);
    try {
      const resp = await fetch(apiUrl('/api/auth/status'), { credentials: 'include' });
      const contentType = resp.headers.get('content-type') || '';
      if (resp.ok && contentType.includes('application/json')) {
        const data = (await resp.json()) as {
          setupRequired?: boolean;
          guestAccess?: Partial<GuestAccessPublicStatus>;
        };
        if (typeof data.setupRequired === 'boolean') {
          setPortalApiAvailable(true);
          setPortalSetupRequired(data.setupRequired);
          if (data.guestAccess) {
            setGuestAccessStatus({
              enabled: data.guestAccess.enabled === true,
              requirePassCode: data.guestAccess.requirePassCode !== false,
              defaultDurationHours:
                typeof data.guestAccess.defaultDurationHours === 'number'
                  ? data.guestAccess.defaultDurationHours
                  : 4,
              welcomeNote:
                typeof data.guestAccess.welcomeNote === 'string' && data.guestAccess.welcomeNote.trim()
                  ? data.guestAccess.welcomeNote
                  : DEFAULT_GUEST_ACCESS_STATUS.welcomeNote
            });
          } else {
            setGuestAccessStatus(DEFAULT_GUEST_ACCESS_STATUS);
          }
          return;
        }
      }
      setPortalApiAvailable(false);
      setPortalSetupRequired(false);
      setGuestAccessStatus(DEFAULT_GUEST_ACCESS_STATUS);
    } catch {
      setPortalApiAvailable(false);
      setPortalSetupRequired(false);
      setGuestAccessStatus(DEFAULT_GUEST_ACCESS_STATUS);
    } finally {
      setPortalStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPortalStatus();
  }, [fetchPortalStatus]);

  // Restore server-verified HttpOnly cookie portal session on page reload (never touches localStorage/sessionStorage for tokens)
  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      if (isStaticHostWithoutApi()) {
        if (active) {
          portalSessionSettledRef.current = true;
          markAuthReadyIfBothSettled();
        }
        return;
      }
      try {
        const resp = await fetch(apiUrl('/api/auth/me'), {
          method: 'GET',
          credentials: 'include'
        });
        if (!active) return;
        const contentType = resp.headers.get('content-type') || '';
        if (resp.ok && contentType.includes('application/json')) {
          const data = (await resp.json()) as {
            token?: string;
            sessionId?: string;
            user?: AuthUserProfile;
          };
          if (data.token && data.user) {
            portalTokenRef.current = data.token;
            setPortalToken(data.token);
            setAuthMethod('portal');
            setProfile(data.user);
            setActiveCategory(data.user.category);
            setActiveSessionId(data.sessionId || null);
          }
        }
      } catch {
        // ignore transient network errors on initial restore
      } finally {
        if (active) {
          portalSessionSettledRef.current = true;
          markAuthReadyIfBothSettled();
        }
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, [markAuthReadyIfBothSettled]);

  const createLoginSessionRecord = useCallback(
    async (user: User, userProfile: AuthUserProfile, sessionCategory: LoginCategory) => {
      if (!user.emailVerified || !user.email) return;
      if (activeSessionIdRef.current) return;

      const sessionId = sanitizeDocId(`sess_${user.uid.slice(0, 12)}_${Date.now()}`);
      const payload = {
        sessionId,
        userId: sanitizeDocId(user.uid),
        userName: sanitizeString(userProfile.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, 'Turag User'),
        email: sanitizeString(user.email, BLUEPRINT_LIMITS.EMAIL_MAX, 'user@turag.local'),
        category: sessionCategory,
        department: sanitizeString(
          userProfile.department,
          BLUEPRINT_LIMITS.DEPARTMENT_MAX,
          defaultDeptFor(sessionCategory)
        ),
        status: 'online' as const,
        device: detectDeviceLabel(),
        loginAt: serverTimestamp(),
        durationSec: 0,
        updatedAt: serverTimestamp()
      };

      try {
        await setDoc(doc(db, 'loginSessions', sessionId), payload);
        activeSessionIdRef.current = sessionId;
        sessionStartMsRef.current = Date.now();
        setActiveSessionId(sessionId);
      } catch (err) {
        console.error('Failed to record login session:', err);
      }
    },
    []
  );

  const closeActiveFirestoreSession = useCallback(async () => {
    const sid = activeSessionIdRef.current;
    if (!sid) return;
    const elapsedSec = sessionStartMsRef.current
      ? Math.min(
          BLUEPRINT_LIMITS.DURATION_MAX,
          Math.max(0, Math.round((Date.now() - sessionStartMsRef.current) / 1000))
        )
      : 0;

    activeSessionIdRef.current = null;
    sessionStartMsRef.current = null;
    setActiveSessionId(null);

    try {
      await updateDoc(doc(db, 'loginSessions', sid), {
        status: 'logged_out',
        logoutAt: serverTimestamp(),
        durationSec: elapsedSec,
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      console.error('Failed to close login session:', err);
    }
  }, []);

  const syncUserProfileFromFirestore = useCallback(
    async (user: User): Promise<AuthUserProfile> => {
      const uid = sanitizeDocId(user.uid);
      const email = sanitizeString(user.email, BLUEPRINT_LIMITS.EMAIL_MAX, '');
      const displayName = sanitizeString(
        user.displayName || email.split('@')[0],
        BLUEPRINT_LIMITS.DISPLAY_NAME_MAX,
        'Turag User'
      );
      const photoURL = user.photoURL
        ? sanitizeString(user.photoURL, BLUEPRINT_LIMITS.PHOTO_URL_MAX, '')
        : undefined;

      const userIsBootstrap = Boolean(
        user.emailVerified && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
      );

      let hasAdminDoc = false;
      const adminPath = `admins/${uid}`;
      try {
        const adminSnap = await getDoc(doc(db, 'admins', uid));
        hasAdminDoc = adminSnap.exists();
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, adminPath);
      }

      if (userIsBootstrap && !hasAdminDoc) {
        try {
          await setDoc(doc(db, 'admins', uid), {
            uid,
            email,
            grantedBy: 'system_bootstrap',
            createdAt: serverTimestamp()
          });
          hasAdminDoc = true;
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, adminPath);
        }
      }

      const userPath = `users/${uid}`;
      let existingData: AuthUserProfile | null = null;
      try {
        const userSnap = await getDoc(doc(db, 'users', uid));
        if (userSnap.exists()) {
          existingData = userSnap.data() as AuthUserProfile;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, userPath);
      }

      const authoritativeCategory: LoginCategory =
        userIsBootstrap || hasAdminDoc
          ? 'Admin'
          : existingData?.category === 'User'
            ? 'User'
            : 'Management';

      const defaultDept = defaultDeptFor(authoritativeCategory);

      if (!existingData) {
        const newProfilePayload: Record<string, unknown> = {
          uid,
          displayName,
          email,
          category: authoritativeCategory,
          department: defaultDept,
          status: 'Active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp()
        };
        if (photoURL) {
          newProfilePayload.photoURL = photoURL;
        }
        try {
          await setDoc(doc(db, 'users', uid), newProfilePayload);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, userPath);
        }
        return {
          uid,
          displayName,
          email,
          photoURL,
          category: authoritativeCategory,
          department: defaultDept,
          status: 'Active',
          source: 'google'
        };
      }

      const updatePayload: Record<string, unknown> = {
        displayName: existingData.displayName || displayName,
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp()
      };
      if (photoURL) {
        updatePayload.photoURL = photoURL;
      }
      if (authoritativeCategory === 'Admin' && existingData.category !== 'Admin') {
        updatePayload.category = 'Admin';
      }

      try {
        await updateDoc(doc(db, 'users', uid), updatePayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }

      return {
        ...existingData,
        uid,
        displayName: existingData.displayName || displayName,
        email,
        photoURL: photoURL || existingData.photoURL,
        category: authoritativeCategory,
        status: existingData.status || 'Active',
        source: 'google'
      };
    },
    []
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (!user) {
        setFirebaseUser(null);
        // Preserve active server-verified portal session if signed in via Username/Password
        if (!portalTokenRef.current) {
          setAuthMethod(null);
          setProfile(null);
          setActiveCategory(null);
          setPendingRoleNotice(null);
        }
        firebaseAuthSettledRef.current = true;
        markAuthReadyIfBothSettled();
        setIsSigningIn(false);
        return;
      }

      if (!user.emailVerified || !user.email) {
        setAuthError('Please sign in with a verified Google account.');
        await firebaseSignOut(auth);
        firebaseAuthSettledRef.current = true;
        markAuthReadyIfBothSettled();
        setIsSigningIn(false);
        return;
      }

      // Clear any prior portal session when signing in with Google
      portalTokenRef.current = null;
      setPortalToken(null);
      setFirebaseUser(user);
      setAuthMethod('google');

      try {
        const syncedProfile = await syncUserProfileFromFirestore(user);

        if (syncedProfile.status === 'Disabled' && syncedProfile.category !== 'Admin') {
          setAuthError('This account is currently disabled. Please contact your Admin.');
          await firebaseSignOut(auth);
          firebaseAuthSettledRef.current = true;
          markAuthReadyIfBothSettled();
          setIsSigningIn(false);
          return;
        }

        setProfile(syncedProfile);

        const storedChoice = (() => {
          try {
            const val =
              localStorage.getItem(VIEW_CATEGORY_KEY) ||
              sessionStorage.getItem(VIEW_CATEGORY_KEY);
            return val === 'Admin' || val === 'Management' || val === 'User' ? val : null;
          } catch {
            return null;
          }
        })();

        const desired = requestedCategoryRef.current ?? storedChoice;
        requestedCategoryRef.current = null;

        if (desired === 'Admin' && syncedProfile.category !== 'Admin') {
          setActiveCategory(null);
          setPendingRoleNotice({
            requested: 'Admin',
            actual: syncedProfile.category === 'User' ? 'User' : 'Management',
            email: syncedProfile.email,
            displayName: syncedProfile.displayName
          });
        } else {
          const resolvedCategory: LoginCategory =
            syncedProfile.category === 'Admin'
              ? desired === 'Management'
                ? 'Management'
                : desired === 'User'
                  ? 'User'
                  : 'Admin'
              : syncedProfile.category;
          setPendingRoleNotice(null);
          setActiveCategory(resolvedCategory);
          try {
            localStorage.setItem(VIEW_CATEGORY_KEY, resolvedCategory);
            sessionStorage.setItem(VIEW_CATEGORY_KEY, resolvedCategory);
          } catch {
            // ignore
          }
          await createLoginSessionRecord(user, syncedProfile, resolvedCategory);
        }
      } catch (err) {
        console.error('Auth sync error:', err);
        setAuthError('Could not verify your account permissions. Please try signing in again.');
        setActiveCategory(null);
      } finally {
        firebaseAuthSettledRef.current = true;
        markAuthReadyIfBothSettled();
        setIsSigningIn(false);
      }
    });

    return () => unsubscribe();
  }, [createLoginSessionRecord, markAuthReadyIfBothSettled, syncUserProfileFromFirestore]);

  // Real-time Firestore listener on current Google user's profile so UAC menu changes apply immediately
  useEffect(() => {
    if (authMethod !== 'google' || !firebaseUser?.uid) return;
    const safeUid = sanitizeDocId(firebaseUser.uid);
    const userDocRef = doc(db, 'users', safeUid);
    const unsub = onSnapshot(
      userDocRef,
      snap => {
        if (!snap.exists()) return;
        const data = snap.data() as AuthUserProfile;
        setProfile(prev => {
          if (!prev || prev.uid !== safeUid) return prev;
          const sanitizedMenus = sanitizeAllowedMenus(data.allowedMenus, prev.category);
          return {
            ...prev,
            displayName: data.displayName || prev.displayName,
            department: data.department || prev.department,
            status: data.status || prev.status,
            allowedMenus: sanitizedMenus
          };
        });
      },
      err => {
        console.error('Live profile sync error:', err);
      }
    );
    return () => unsub();
  }, [authMethod, firebaseUser?.uid]);

  const setupPortalCredentials = useCallback(async (payload: PortalSetupPayload) => {
    setAuthError(null);
    setPendingRoleNotice(null);
    if (isStaticHostWithoutApi()) {
      setPortalApiAvailable(false);
      setAuthError(
        'Username/password login requires the authentication backend (VITE_API_BASE_URL) to be configured.'
      );
      return;
    }
    setIsSigningIn(true);
    try {
      const resp = await fetch(apiUrl('/api/auth/setup'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: JSON.stringify(payload)
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setPortalApiAvailable(false);
        setAuthError(
          'Authentication backend is not reachable at this URL. Verify VITE_API_BASE_URL points to your backend service.'
        );
        return;
      }
      const data = (await resp.json()) as {
        error?: string;
        token?: string;
        sessionId?: string;
        user?: AuthUserProfile;
      };
      if (!resp.ok || !data.token || !data.user) {
        setAuthError(data.error || 'Unable to save portal credentials.');
        if (resp.status === 409) {
          setPortalSetupRequired(false);
        }
        return;
      }

      portalTokenRef.current = data.token;
      setPortalToken(data.token);
      setPortalApiAvailable(true);
      setPortalSetupRequired(false);
      setAuthMethod('portal');
      setProfile(data.user);
      setActiveCategory(data.user.category);
      setActiveSessionId(data.sessionId || null);
      setAuthReady(true);
    } catch {
      setAuthError(
        'Unable to reach the authentication server. Please verify VITE_API_BASE_URL.'
      );
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signInWithCredentials = useCallback(async (username: string, password: string) => {
    setAuthError(null);
    setPendingRoleNotice(null);
    if (isStaticHostWithoutApi()) {
      setPortalApiAvailable(false);
      setAuthError(
        'Username/password login requires the authentication backend (VITE_API_BASE_URL) to be configured.'
      );
      return;
    }
    setIsSigningIn(true);
    try {
      const resp = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: JSON.stringify({ username: username.trim(), password })
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setPortalApiAvailable(false);
        setAuthError(
          'Authentication backend is not available on this host. Configure VITE_API_BASE_URL or continue in Guest Mode.'
        );
        return;
      }
      const data = (await resp.json()) as {
        error?: string;
        setupRequired?: boolean;
        token?: string;
        sessionId?: string;
        user?: AuthUserProfile;
      };

      if (!resp.ok || !data.token || !data.user) {
        if (data.setupRequired) {
          setPortalSetupRequired(true);
        }
        setAuthError(data.error || 'Invalid username or password.');
        return;
      }

      portalTokenRef.current = data.token;
      setPortalToken(data.token);
      setPortalApiAvailable(true);
      setAuthMethod('portal');
      setProfile(data.user);
      setActiveCategory(data.user.category);
      setActiveSessionId(data.sessionId || null);
      setAuthReady(true);
    } catch {
      setAuthError(
        'Unable to reach the authentication server. Please verify your backend service URL (VITE_API_BASE_URL) and CORS_ALLOWED_ORIGINS.'
      );
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const enterLocalGuestWorkspace = useCallback((guestName?: string) => {
    const cleanName = (guestName || '').trim().slice(0, 60) || 'Guest User';
    const nowIso = new Date().toISOString();
    portalTokenRef.current = null;
    setPortalToken(null);
    setAuthMethod('guest');
    setProfile({
      uid: 'guest_workspace',
      username: 'guest',
      employeeId: 'GUEST',
      displayName: cleanName,
      email: 'guest@turag.local',
      designation: 'Guest Workspace User',
      department: 'Guest Access',
      unitScope: 'All Units',
      category: 'Guest',
      status: 'Active',
      source: 'admin_created',
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso
    });
    setActiveCategory('Guest');
    setActiveSessionId(null);
    setAuthReady(true);
  }, []);

  const signInAsGuest = useCallback(
    async (guestName?: string, passCode?: string) => {
      setAuthError(null);
      setPendingRoleNotice(null);

      // On static hosts without a backend API (e.g. GitHub Pages without Cloud Run), enter local Guest Workspace directly
      if (isStaticHostWithoutApi() || !portalApiAvailable) {
        enterLocalGuestWorkspace(guestName);
        return;
      }

      setIsSigningIn(true);
      try {
        const resp = await fetch(apiUrl('/api/auth/guest-login'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest'
          },
          body: JSON.stringify({
            guestName: (guestName || '').trim(),
            passCode: (passCode || '').trim()
          })
        });
        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          setPortalApiAvailable(false);
          enterLocalGuestWorkspace(guestName);
          return;
        }
        const data = (await resp.json()) as {
          error?: string;
          token?: string;
          sessionId?: string;
          user?: AuthUserProfile;
        };
        if (!resp.ok || !data.token || !data.user) {
          setAuthError(data.error || 'Unable to sign in as Guest.');
          if (resp.status === 403) {
            void fetchPortalStatus();
          }
          return;
        }

        portalTokenRef.current = data.token;
        setPortalToken(data.token);
        setPortalApiAvailable(true);
        setAuthMethod('portal');
        setProfile(data.user);
        setActiveCategory('Guest');
        setActiveSessionId(data.sessionId || null);
        setAuthReady(true);
      } catch {
        enterLocalGuestWorkspace(guestName);
      } finally {
        setIsSigningIn(false);
      }
    },
    [enterLocalGuestWorkspace, fetchPortalStatus, portalApiAvailable]
  );

  const signInWithGoogle = useCallback(async (selectedCategory?: LoginCategory) => {
    setAuthError(null);
    setPendingRoleNotice(null);
    setIsSigningIn(true);
    requestedCategoryRef.current = selectedCategory ?? null;
    try {
      if (selectedCategory) {
        localStorage.setItem(VIEW_CATEGORY_KEY, selectedCategory);
        sessionStorage.setItem(VIEW_CATEGORY_KEY, selectedCategory);
      } else {
        localStorage.removeItem(VIEW_CATEGORY_KEY);
        sessionStorage.removeItem(VIEW_CATEGORY_KEY);
      }
    } catch {
      // ignore
    }

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      requestedCategoryRef.current = null;
      setIsSigningIn(false);
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in window was closed before completing authentication.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Sign-in popup was blocked by your browser. Please allow popups and try again.');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `Domain "${host}" is not yet authorized for Google Sign-In. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains, then try again.`
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError('Google Sign-In is not enabled in Firebase Authentication settings.');
      } else {
        setAuthError('Unable to sign in with Google right now. Please try again.');
      }
    }
  }, []);

  const confirmManagementFallback = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    const fallbackCategory: LoginCategory =
      pendingRoleNotice?.actual === 'User' ? 'User' : 'Management';
    setPendingRoleNotice(null);
    setActiveCategory(fallbackCategory);
    try {
      localStorage.setItem(VIEW_CATEGORY_KEY, fallbackCategory);
      sessionStorage.setItem(VIEW_CATEGORY_KEY, fallbackCategory);
    } catch {
      // ignore
    }
    await createLoginSessionRecord(firebaseUser, profile, fallbackCategory);
  }, [createLoginSessionRecord, firebaseUser, pendingRoleNotice?.actual, profile]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setPendingRoleNotice(null);

    if (authMethod === 'guest') {
      setAuthMethod(null);
      setProfile(null);
      setActiveCategory(null);
      setActiveSessionId(null);
      void fetchPortalStatus();
      return;
    }

    if (portalTokenRef.current) {
      const tok = portalTokenRef.current;
      portalTokenRef.current = null;
      setPortalToken(null);
      setAuthMethod(null);
      setProfile(null);
      setActiveCategory(null);
      setActiveSessionId(null);
      try {
        await fetch(apiUrl('/api/auth/logout'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${tok}`,
            'X-Requested-With': 'XMLHttpRequest'
          }
        });
      } catch {
        // ignore network errors on logout
      }
      void fetchPortalStatus();
      return;
    }

    await closeActiveFirestoreSession();
    try {
      localStorage.removeItem(VIEW_CATEGORY_KEY);
      sessionStorage.removeItem(VIEW_CATEGORY_KEY);
    } catch {
      // ignore
    }
    await firebaseSignOut(auth);
  }, [authMethod, closeActiveFirestoreSession, fetchPortalStatus]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const updateUserCategory = useCallback(
    async (targetUid: string, targetEmail: string, nextCategory: LoginCategory) => {
      if (!isAuthorizedAdmin) {
        throw new Error('Only Admin users can modify account panels.');
      }

      // Portal account update via server API (works for both Portal Admin and Google Admin!)
      if (targetUid.startsWith('portal_')) {
        const authHeader = await getAdminAuthHeader();
        if (!authHeader) {
          throw new Error('Admin authentication header unavailable.');
        }
        const targetUsername = targetUid.replace(/^portal_/, '');
        const resp = await fetch(apiUrl(`/api/auth/users/${encodeURIComponent(targetUsername)}`), {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...authHeader
          },
          body: JSON.stringify({ category: nextCategory })
        });
        const data = (await resp.json()) as { error?: string };
        if (!resp.ok) {
          throw new Error(data.error || 'Unable to update portal account panel.');
        }
        return;
      }

      if (!firebaseUser) {
        throw new Error('Google Admin session required to modify Firebase user roles.');
      }

      const safeUid = sanitizeDocId(targetUid);
      const safeEmail = sanitizeString(targetEmail, BLUEPRINT_LIMITS.EMAIL_MAX, '');

      if (safeUid === firebaseUser.uid && nextCategory !== 'Admin') {
        throw new Error('You cannot remove Admin access from your own account.');
      }

      const adminDocPath = `admins/${safeUid}`;
      const userDocPath = `users/${safeUid}`;

      if (nextCategory === 'Admin') {
        try {
          await setDoc(doc(db, 'admins', safeUid), {
            uid: safeUid,
            email: safeEmail,
            grantedBy: sanitizeDocId(firebaseUser.uid),
            createdAt: serverTimestamp()
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, adminDocPath);
        }
      } else {
        try {
          await deleteDoc(doc(db, 'admins', safeUid));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, adminDocPath);
        }
      }

      try {
        await updateDoc(doc(db, 'users', safeUid), {
          category: nextCategory,
          updatedAt: serverTimestamp()
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userDocPath);
      }
    },
    [firebaseUser, getAdminAuthHeader, isAuthorizedAdmin]
  );

  const updateFirestoreUserProfile = useCallback(
    async (targetUid: string, targetEmail: string, updates: UpdateFirestoreUserPayload) => {
      if (!isAuthorizedAdmin || !firebaseUser) {
        throw new Error('Google Admin session required to update Google user profiles.');
      }
      const safeUid = sanitizeDocId(targetUid);
      const safeEmail = sanitizeString(targetEmail, BLUEPRINT_LIMITS.EMAIL_MAX, '');

      if (safeUid === firebaseUser.uid) {
        if (updates.category && updates.category !== 'Admin') {
          throw new Error('You cannot remove Admin access from your own account.');
        }
        if (updates.status && updates.status !== 'Active') {
          throw new Error('You cannot disable your own active Admin account.');
        }
      }

      if (updates.category) {
        const adminDocPath = `admins/${safeUid}`;
        if (updates.category === 'Admin') {
          try {
            await setDoc(doc(db, 'admins', safeUid), {
              uid: safeUid,
              email: safeEmail,
              grantedBy: sanitizeDocId(firebaseUser.uid),
              createdAt: serverTimestamp()
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, adminDocPath);
          }
        } else {
          try {
            await deleteDoc(doc(db, 'admins', safeUid));
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, adminDocPath);
          }
        }
      }

      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp()
      };
      if (updates.displayName !== undefined) {
        payload.displayName = sanitizeString(
          updates.displayName,
          BLUEPRINT_LIMITS.DISPLAY_NAME_MAX,
          'Turag User'
        );
      }
      if (updates.department !== undefined) {
        payload.department = sanitizeString(
          updates.department,
          BLUEPRINT_LIMITS.DEPARTMENT_MAX,
          'Factory Management'
        );
      }
      if (updates.employeeId !== undefined) {
        payload.employeeId = updates.employeeId.trim().slice(0, BLUEPRINT_LIMITS.EMPLOYEE_ID_MAX);
      }
      if (updates.phone !== undefined) {
        payload.phone = updates.phone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX);
      }
      if (updates.designation !== undefined) {
        payload.designation = updates.designation.trim().slice(0, BLUEPRINT_LIMITS.DESIGNATION_MAX);
      }
      if (updates.unitScope !== undefined) {
        payload.unitScope = updates.unitScope.trim().slice(0, BLUEPRINT_LIMITS.UNIT_SCOPE_MAX);
      }
      if (updates.category !== undefined) {
        payload.category = updates.category;
      }
      if (updates.status !== undefined) {
        payload.status = updates.status;
      }
      if (updates.allowedMenus !== undefined) {
        if (updates.allowedMenus === null) {
          payload.allowedMenus = deleteField();
        } else {
          const targetCat = updates.category || 'User';
          const cleaned = sanitizeAllowedMenus(updates.allowedMenus, targetCat) ?? [];
          payload.allowedMenus =
            targetCat === 'Admin' && !cleaned.includes('user_control')
              ? [...cleaned, 'user_control']
              : cleaned;
        }
      }

      try {
        await updateDoc(doc(db, 'users', safeUid), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${safeUid}`);
      }
    },
    [firebaseUser, isAuthorizedAdmin]
  );

  const updateUserMenuAccess = useCallback(
    async (
      targetUid: string,
      targetCategory: LoginCategory,
      allowedMenus: ModuleTab[] | null
    ) => {
      if (!isAuthorizedAdmin) {
        throw new Error('Only Admin users can configure user-wise menu access.');
      }

      const normalizedMenus =
        allowedMenus === null
          ? null
          : (() => {
              const cleaned = sanitizeAllowedMenus(allowedMenus, targetCategory) ?? [];
              if (targetCategory === 'Admin' && !cleaned.includes('user_control')) {
                return [...cleaned, 'user_control'] as ModuleTab[];
              }
              return cleaned;
            })();

      // Portal account update via server API
      if (targetUid.startsWith('portal_')) {
        const authHeader = await getAdminAuthHeader();
        if (!authHeader) {
          throw new Error('Admin authentication header unavailable.');
        }
        const targetUsername = targetUid.replace(/^portal_/, '');
        const resp = await fetch(apiUrl(`/api/auth/users/${encodeURIComponent(targetUsername)}`), {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...authHeader
          },
          body: JSON.stringify({ allowedMenus: normalizedMenus })
        });
        const data = (await resp.json()) as { error?: string; user?: AuthUserProfile };
        if (!resp.ok) {
          throw new Error(data.error || 'Unable to update user menu access.');
        }
        if (profile?.uid === targetUid && data.user) {
          setProfile(prev => (prev ? { ...prev, allowedMenus: data.user?.allowedMenus } : prev));
        }
        return;
      }

      // Firebase Google account update in Firestore
      if (!firebaseUser) {
        throw new Error('Google Admin session required to update Firebase user menu permissions.');
      }
      const safeUid = sanitizeDocId(targetUid);
      try {
        await updateDoc(doc(db, 'users', safeUid), {
          allowedMenus: normalizedMenus === null ? deleteField() : normalizedMenus,
          updatedAt: serverTimestamp()
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${safeUid}`);
      }
    },
    [firebaseUser, getAdminAuthHeader, isAuthorizedAdmin, profile?.uid]
  );

  return (
    <AuthContext.Provider
      value={{
        authMethod,
        isAuthenticated,
        firebaseUser,
        portalToken,
        portalApiAvailable,
        portalSetupRequired,
        portalStatusLoading,
        guestAccessStatus,
        profile,
        activeCategory,
        effectiveAllowedMenus,
        hasMenuAccess,
        isAuthorizedAdmin,
        isBootstrappedAdmin,
        authReady,
        isSigningIn,
        authError,
        pendingRoleNotice,
        activeSessionId,
        getAdminAuthHeader,
        refreshPortalStatus: fetchPortalStatus,
        signInWithCredentials,
        signInAsGuest,
        setupPortalCredentials,
        signInWithGoogle,
        confirmManagementFallback,
        signOutUser,
        clearAuthError,
        updateUserCategory,
        updateFirestoreUserProfile,
        updateUserMenuAccess
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
};
