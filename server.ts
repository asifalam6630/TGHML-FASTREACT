import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  initializeApp as initializeAdminApp,
  applicationDefault,
  getApps
} from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

type LoginCategory = 'Admin' | 'Management' | 'User' | 'Guest';
type AccountStatus = 'Active' | 'Disabled';
type GuestPassStatus = 'Active' | 'Revoked';

interface GuestAccessConfig {
  enabled: boolean;
  requirePassCode: boolean;
  defaultDurationHours: number;
  welcomeNote: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface GuestPassRecord {
  id: string;
  label: string;
  codePreview: string;
  salt: string;
  codeHash: string;
  status: GuestPassStatus;
  maxUses: number; // 0 = unlimited
  usedCount: number;
  durationHours: number;
  expiresAt: string;
  createdAt: string;
  createdBy: string;
  lastUsedAt: string | null;
}

interface GuestPassResponse {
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

interface PortalAccount {
  uid: string;
  username: string;
  employeeId: string;
  displayName: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  unitScope: string;
  category: LoginCategory;
  status: AccountStatus;
  allowedMenus?: string[];
  salt: string;
  passwordHash: string;
  passwordUpdatedAt: string;
  source: 'env' | 'setup' | 'admin_created';
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

interface PortalAccountResponse {
  uid: string;
  username: string;
  employeeId: string;
  displayName: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  unitScope: string;
  category: LoginCategory;
  status: AccountStatus;
  allowedMenus?: string[];
  passwordSet: boolean;
  passwordUpdatedAt: string | null;
  source: 'env' | 'setup' | 'admin_created';
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

interface PortalSessionRecord {
  sessionId: string;
  userId: string;
  username: string;
  userName: string;
  email: string;
  category: LoginCategory;
  department: string;
  unitScope: string;
  status: 'online' | 'logged_out';
  device: string;
  loginAt: string;
  logoutAt: string | null;
  durationSec: number;
  guestPassId?: string;
  guestPassLabel?: string;
  expiresAt?: string;
}

interface TokenPayload {
  sub: string;
  username: string;
  category: LoginCategory;
  sid: string;
  iat: number;
  exp: number;
  guestPassId?: string;
  guestName?: string;
}

interface VerifiedAdminIdentity {
  uid: string;
  username: string;
  email: string;
  authType: 'portal' | 'firebase';
}

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours
const PORTAL_SESSION_COOKIE = 'turag_portal_session';
const BOOTSTRAPPED_ADMIN_EMAIL = 'asifalamipe@gmail.com';
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const configuredSessionSecret = process.env.AUTH_SESSION_SECRET?.trim();
if (process.env.NODE_ENV === 'production' && (!configuredSessionSecret || configuredSessionSecret.length < 32)) {
  console.warn(
    'AUTH_SESSION_SECRET is not configured (>=32 chars); falling back to an ephemeral runtime signing secret.'
  );
}
const SESSION_SIGNING_SECRET =
  configuredSessionSecret && configuredSessionSecret.length >= 32
    ? configuredSessionSecret
    : crypto.randomBytes(32).toString('hex');

function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    return typeof parsed.projectId === 'string' && parsed.projectId.trim()
      ? parsed.projectId.trim()
      : null;
  } catch {
    return null;
  }
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
function loadFirebaseDatabaseId(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { firestoreDatabaseId?: string };
    return typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()
      ? parsed.firestoreDatabaseId.trim() : '(default)';
  } catch { return '(default)'; }
}
const FIRESTORE_DATABASE_ID = loadFirebaseDatabaseId();
const ADMIN_APP_NAME = 'turag-planning-backend';

function initPersistenceFirestore(): Firestore | null {
  try {
    const existing = getApps().find(app => app.name === ADMIN_APP_NAME);
    const adminApp =
      existing ||
      initializeAdminApp(
        {
          credential: applicationDefault(),
          ...(FIREBASE_PROJECT_ID ? { projectId: FIREBASE_PROJECT_ID } : {})
        },
        ADMIN_APP_NAME
      );
    return FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
      ? getFirestore(adminApp, FIRESTORE_DATABASE_ID)
      : getFirestore(adminApp);
  } catch (error) {
    console.warn('Firebase Admin SDK initialization skipped; running with in-memory portal state:', error);
    return null;
  }
}

const persistenceDb: Firestore | null = initPersistenceFirestore();

class FirestoreBackedMap<V extends object> extends Map<string, V> {
  private readonly collectionName: string;
  private pendingWrites = new Map<string, Promise<void>>();
  constructor(collectionName: string) {
    super();
    this.collectionName = collectionName;
  }
  private save(key: string, value: V) {
    if (!persistenceDb) return;
    const db = persistenceDb;
    const plain = JSON.parse(JSON.stringify(value));
    const previous = this.pendingWrites.get(key) || Promise.resolve();
    const next = previous
      .then(() => db.collection(this.collectionName).doc(key).set(plain))
      .then(() => undefined)
      .catch(error => {
        console.error('Firestore persistence failed:', this.collectionName, key, error);
      });
    this.pendingWrites.set(key, next);
  }
  private wrap(key: string, value: V): V {
    return new Proxy(value, {
      set: (target, property, next) => {
        Reflect.set(target, property, next);
        this.save(key, target);
        return true;
      }
    });
  }
  set(key: string, value: V): this {
    super.set(key, this.wrap(key, value));
    this.save(key, value);
    return this;
  }
  hydrate(key: string, value: V): void {
    super.set(key, this.wrap(key, value));
  }
  delete(key: string): boolean {
    const removed = super.delete(key);
    if (!persistenceDb) return removed;
    const db = persistenceDb;
    const previous = this.pendingWrites.get(key) || Promise.resolve();
    const next = previous
      .then(() => db.collection(this.collectionName).doc(key).delete())
      .then(() => undefined)
      .catch(error => console.error('Firestore delete failed:', error));
    this.pendingWrites.set(key, next);
    return removed;
  }
  async flushAll(): Promise<void> {
    await Promise.all(this.pendingWrites.values());
  }
}
class FirestoreBackedSet extends Set<string> {
  private pendingWrites = new Map<string, Promise<void>>();
  add(value: string): this {
    super.add(value);
    if (!persistenceDb) return this;
    const db = persistenceDb;
    const previous = this.pendingWrites.get(value) || Promise.resolve();
    const next = previous
      .then(() =>
        db.collection('revokedPortalSessions').doc(value).set({ revokedAt: new Date().toISOString() })
      )
      .then(() => undefined)
      .catch(error => console.error('Could not persist session revocation:', error));
    this.pendingWrites.set(value, next);
    return this;
  }
  hydrate(value: string): void {
    super.add(value);
  }
  delete(value: string): boolean {
    const removed = super.delete(value);
    if (!persistenceDb) return removed;
    const db = persistenceDb;
    const previous = this.pendingWrites.get(value) || Promise.resolve();
    const next = previous
      .then(() => db.collection('revokedPortalSessions').doc(value).delete())
      .then(() => undefined)
      .catch(error => console.error('Could not delete session revocation:', error));
    this.pendingWrites.set(value, next);
    return removed;
  }
  async flushAll(): Promise<void> {
    await Promise.all(this.pendingWrites.values());
  }
}
async function hydratePersistentState(): Promise<void> {
  if (!persistenceDb) return;
  const [accounts, sessions, revoked, meta, guestPasses, guestMeta] = await Promise.all([
    persistenceDb.collection('portalAccounts').get(),
    persistenceDb.collection('portalSessions').get(),
    persistenceDb.collection('revokedPortalSessions').get(),
    persistenceDb.collection('portalMeta').doc('global').get(),
    persistenceDb.collection('portalGuestPasses').get(),
    persistenceDb.collection('portalMeta').doc('guestConfig').get()
  ]);
  for (const item of accounts.docs) accountsByUsername.hydrate(item.id, item.data() as PortalAccount);
  for (const item of sessions.docs) sessionsById.hydrate(item.id, item.data() as PortalSessionRecord);
  for (const item of revoked.docs) revokedSessionIds.hydrate(item.id);
  for (const item of guestPasses.docs) guestPassesById.hydrate(item.id, item.data() as GuestPassRecord);
  setupClaimed = meta.exists && meta.data()?.setupClaimed === true;
  if (guestMeta.exists) {
    const raw = guestMeta.data() as Partial<GuestAccessConfig>;
    guestConfig = {
      enabled: raw.enabled !== false,
      requirePassCode: raw.requirePassCode === true,
      defaultDurationHours:
        typeof raw.defaultDurationHours === 'number' &&
        raw.defaultDurationHours >= 1 &&
        raw.defaultDurationHours <= 24
          ? Math.round(raw.defaultDurationHours)
          : 8,
      welcomeNote:
        typeof raw.welcomeNote === 'string' && raw.welcomeNote.trim()
          ? raw.welcomeNote.trim().slice(0, 220)
          : 'Direct guest workspace access with full planning & operational module controls.',
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
      updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : null
    };
  }
}
let cachedGoogleCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

async function getGoogleSecureTokenCerts(): Promise<Record<string, string> | null> {
  const now = Date.now();
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAtMs > now) {
    return cachedGoogleCerts.certs;
  }
  try {
    const resp = await fetch(FIREBASE_CERTS_URL);
    if (!resp.ok) return cachedGoogleCerts?.certs || null;
    const certs = (await resp.json()) as Record<string, string>;
    const cc = resp.headers.get('cache-control') || '';
    const match = cc.match(/max-age=(\d+)/i);
    const maxAgeSec = match ? Math.min(86400, Math.max(60, Number(match[1]))) : 3600;
    cachedGoogleCerts = { certs, expiresAtMs: now + maxAgeSec * 1000 };
    return certs;
  } catch {
    return cachedGoogleCerts?.certs || null;
  }
}

async function verifyFirebaseAdminIdToken(token: string): Promise<VerifiedAdminIdentity | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const certs = await getGoogleSecureTokenCerts();
    const certPem = certs?.[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(certPem, sigBuf)) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (payload.email_verified !== true || typeof payload.email !== 'string') return null;

    const normalizedEmail = payload.email.trim().toLowerCase();
    const isAdminEmail =
      normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() ||
      Array.from(accountsByUsername.values()).some(
        acc =>
          acc.category === 'Admin' &&
          acc.status === 'Active' &&
          acc.email.trim().toLowerCase() === normalizedEmail
      );

    if (!isAdminEmail) return null;

    return {
      uid: payload.sub,
      username: normalizedEmail.split('@')[0] || payload.sub,
      email: normalizedEmail,
      authType: 'firebase'
    };
  } catch {
    return null;
  }
}

const accountsByUsername = new FirestoreBackedMap<PortalAccount>('portalAccounts');
const sessionsById = new FirestoreBackedMap<PortalSessionRecord>('portalSessions');
const guestPassesById = new FirestoreBackedMap<GuestPassRecord>('portalGuestPasses');
const revokedSessionIds = new FirestoreBackedSet();
const loginAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

let guestConfig: GuestAccessConfig = {
  enabled: true,
  requirePassCode: false,
  defaultDurationHours: 8,
  welcomeNote: 'Direct guest workspace access with full planning & operational module controls.',
  updatedAt: null,
  updatedBy: null
};

async function persistGuestConfig(): Promise<void> {
  if (!persistenceDb) return;
  try {
    await persistenceDb.collection('portalMeta').doc('guestConfig').set(guestConfig);
  } catch (error) {
    console.error('Could not persist guest access config:', error);
  }
}

async function flushPortalPersistence(): Promise<void> {
  await Promise.all([
    accountsByUsername.flushAll(),
    sessionsById.flushAll(),
    guestPassesById.flushAll(),
    revokedSessionIds.flushAll()
  ]);
}

let setupClaimed = false;

function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasswordHash(password: string, salt: string, storedHash: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function normalizeUsername(value: unknown): string {
  const raw = sanitizeText(value, 64).toLowerCase();
  return raw.replace(/[^a-z0-9._@-]/g, '');
}

function parseLoginCategory(value: unknown): LoginCategory | null {
  if (value === 'Admin' || value === 'Management' || value === 'User') {
    return value;
  }
  return null;
}

function parseAccountStatus(value: unknown): AccountStatus | null {
  if (value === 'Active' || value === 'Disabled') {
    return value;
  }
  return null;
}

const ALLOWED_MENU_KEYS = new Set<string>([
  'planning',
  'reports',
  'engine',
  'production_tracking',
  'ie_cad',
  'operator_skill_matrix',
  'orders',
  'import',
  'master',
  'audit',
  'user_control'
]);

function parseAllowedMenus(
  value: unknown,
  category: LoginCategory
): { provided: boolean; resetToDefault: boolean; menus?: string[]; error?: string } {
  if (value === undefined) {
    return { provided: false, resetToDefault: false };
  }
  if (value === null) {
    return { provided: true, resetToDefault: true };
  }
  if (!Array.isArray(value)) {
    return { provided: true, resetToDefault: false, error: 'allowedMenus must be an array of menu IDs or null.' };
  }
  if (value.length > 15) {
    return { provided: true, resetToDefault: false, error: 'Too many menu entries provided.' };
  }
  const deduped: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !ALLOWED_MENU_KEYS.has(item)) {
      return { provided: true, resetToDefault: false, error: 'Invalid menu key in allowedMenus.' };
    }
    if (item === 'user_control' && category !== 'Admin') {
      continue;
    }
    if (!deduped.includes(item)) {
      deduped.push(item);
    }
  }
  if (category === 'Admin' && !deduped.includes('user_control')) {
    deduped.push('user_control');
  }
  return { provided: true, resetToDefault: false, menus: deduped };
}

function defaultDepartmentForCategory(category: LoginCategory): string {
  if (category === 'Admin') return 'IE & Planning';
  if (category === 'Management') return 'Factory Management';
  if (category === 'Guest') return 'Guest Visitor';
  return 'Production Floor';
}

function defaultDesignationForCategory(category: LoginCategory): string {
  if (category === 'Admin') return 'System Administrator';
  if (category === 'Management') return 'Management Executive';
  if (category === 'Guest') return 'Guest Workspace User';
  return 'Planning Operator';
}

function defaultUnitScopeForCategory(category: LoginCategory): string {
  if (category === 'Admin') return 'All Units';
  if (category === 'Management') return 'Executive Overview';
  if (category === 'Guest') return 'All Units';
  return 'Unit 1';
}

function normalizeGuestCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function generateGuestPassCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let raw = '';
  for (let i = 0; i < 8; i += 1) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `TG-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

function maskGuestPassCode(code: string): string {
  if (code.length <= 4) return '••••';
  const tail = code.slice(-4);
  if (code.startsWith('TG-')) return `TG-••••-${tail}`;
  return `••••-${tail}`;
}

function resolveGuestPassForResponse(pass: GuestPassRecord): GuestPassResponse {
  const isExpired = new Date(pass.expiresAt).getTime() <= Date.now();
  const effectiveStatus: 'Active' | 'Revoked' | 'Expired' =
    pass.status === 'Revoked' ? 'Revoked' : isExpired ? 'Expired' : 'Active';
  return {
    id: pass.id,
    label: pass.label,
    codePreview: pass.codePreview,
    status: effectiveStatus,
    maxUses: pass.maxUses,
    usedCount: pass.usedCount,
    durationHours: pass.durationHours,
    expiresAt: pass.expiresAt,
    createdAt: pass.createdAt,
    createdBy: pass.createdBy,
    lastUsedAt: pass.lastUsedAt
  };
}

function revokeGuestSessions(passId?: string): number {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  let revokedCount = 0;
  for (const sess of sessionsById.values()) {
    if (sess.category !== 'Guest' || sess.status !== 'online') continue;
    if (passId && sess.guestPassId !== passId) continue;
    revokedSessionIds.add(sess.sessionId);
    const start = new Date(sess.loginAt).getTime();
    sess.status = 'logged_out';
    sess.logoutAt = nowIso;
    sess.durationSec = Math.max(0, Math.round((now - start) / 1000));
    revokedCount += 1;
  }
  return revokedCount;
}

function getEnvAdminCredentials(): { username: string; password: string } | null {
  const password = (
    process.env.PORTAL_PASSWORD ||
    process.env.PORTAL_ADMIN_PASSWORD ||
    ''
  ).trim();
  if (!password) return null;
  const username =
    normalizeUsername(process.env.PORTAL_USERNAME || process.env.PORTAL_ADMIN_USERNAME || 'admin') ||
    'admin';
  return { username, password };
}

function isPortalConfigured(): boolean {
  if (getEnvAdminCredentials()) return true;
  if (setupClaimed) return true;
  for (const acc of accountsByUsername.values()) {
    if (acc.category === 'Admin') return true;
  }
  return false;
}

function signToken(payload: TokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  if (!constantTimeStringEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (revokedSessionIds.has(parsed.sid)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function extractCookieToken(req: express.Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === PORTAL_SESSION_COOKIE) {
      try {
        const val = decodeURIComponent(part.slice(eqIdx + 1).trim());
        return val || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isCookieMutationAllowed(req: express.Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.trim().length > 0) {
    return true;
  }
  const origin = req.headers.origin;
  const rawHost = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  const expectedHost = rawHost.split(',')[0].trim().toLowerCase();
  if (typeof origin === 'string' && origin.length > 0 && expectedHost) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}

function setPortalSessionCookie(res: express.Response, token: string): void {
  const cookieValue = [
    `${PORTAL_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_TTL_SEC}`,
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned'
  ].join('; ');
  res.setHeader('Set-Cookie', cookieValue);
}

function clearPortalSessionCookie(res: express.Response): void {
  const cookieValue = [
    `${PORTAL_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned'
  ].join('; ');
  res.setHeader('Set-Cookie', cookieValue);
}

function extractPortalSessionToken(req: express.Request): string | null {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  const cookieToken = extractCookieToken(req);
  if (!cookieToken) return null;
  if (!isCookieMutationAllowed(req)) return null;
  return cookieToken;
}

function detectDeviceFromUserAgent(uaHeader: string | undefined): string {
  const ua = uaHeader || '';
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
  return `${isMobile ? 'Mobile' : 'Desktop'} · ${browser}`;
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttemptsByIp.get(ip);
  if (!entry || entry.resetAt <= now) {
    return true;
  }
  return entry.count < 20;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttemptsByIp.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttemptsByIp.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearFailedAttempts(ip: string): void {
  loginAttemptsByIp.delete(ip);
}

function revokeAllUserSessions(username: string): void {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  for (const sess of sessionsById.values()) {
    if (sess.username === username && sess.status === 'online') {
      revokedSessionIds.add(sess.sessionId);
      const start = new Date(sess.loginAt).getTime();
      sess.status = 'logged_out';
      sess.logoutAt = nowIso;
      sess.durationSec = Math.max(0, Math.round((now - start) / 1000));
    }
  }
}

function resolveAccountForResponse(account: PortalAccount): PortalAccountResponse {
  return {
    uid: account.uid,
    username: account.username,
    employeeId: account.employeeId,
    displayName: account.displayName,
    email: account.email,
    phone: account.phone,
    designation: account.designation,
    department: account.department,
    unitScope: account.unitScope,
    category: account.category,
    status: account.status,
    ...(Array.isArray(account.allowedMenus) ? { allowedMenus: account.allowedMenus } : {}),
    passwordSet: true,
    passwordUpdatedAt: account.passwordUpdatedAt,
    source: account.source,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
    lastLoginAt: account.lastLoginAt
  };
}

function createPortalSession(
  account: {
    uid: string;
    username: string;
    displayName: string;
    email: string;
    category: LoginCategory;
    department: string;
    unitScope: string;
  },
  userAgent: string | undefined,
  options?: {
    ttlSec?: number;
    guestPassId?: string;
    guestPassLabel?: string;
  }
): { token: string; sessionId: string; expiresAt: string } {
  const sessionId = `${account.category === 'Guest' ? 'gsess' : 'psess'}_${crypto.randomBytes(10).toString('hex')}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = Math.max(300, Math.min(24 * 60 * 60, options?.ttlSec || SESSION_TTL_SEC));
  const nowIso = new Date().toISOString();
  const expiresAtIso = new Date((nowSec + ttlSec) * 1000).toISOString();

  const record: PortalSessionRecord = {
    sessionId,
    userId: account.uid,
    username: account.username,
    userName: account.displayName,
    email: account.email,
    category: account.category,
    department: account.department,
    unitScope: account.unitScope,
    status: 'online',
    device: detectDeviceFromUserAgent(userAgent),
    loginAt: nowIso,
    logoutAt: null,
    durationSec: 0,
    ...(options?.guestPassId ? { guestPassId: options.guestPassId } : {}),
    ...(options?.guestPassLabel ? { guestPassLabel: options.guestPassLabel } : {}),
    expiresAt: expiresAtIso
  };
  sessionsById.set(sessionId, record);

  const token = signToken({
    sub: account.uid,
    username: account.username,
    category: account.category,
    sid: sessionId,
    iat: nowSec,
    exp: nowSec + ttlSec,
    ...(options?.guestPassId ? { guestPassId: options.guestPassId } : {}),
    ...(account.category === 'Guest' ? { guestName: account.displayName } : {})
  });

  return { token, sessionId, expiresAt: expiresAtIso };
}

function authenticatePortalRequest(req: express.Request): TokenPayload | null {
  const token = extractPortalSessionToken(req);
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;

  // Live validation for time-limited Guest sessions
  if (payload.category === 'Guest') {
    if (!guestConfig.enabled) return null;
    const sess = sessionsById.get(payload.sid);
    if (!sess || sess.status !== 'online') return null;
    if (payload.guestPassId) {
      const pass = guestPassesById.get(payload.guestPassId);
      if (!pass || pass.status !== 'Active' || new Date(pass.expiresAt).getTime() <= Date.now()) {
        return null;
      }
    }
    return payload;
  }

  // Re-verify live account status & role so revoked/disabled accounts lose access immediately
  const envAdmin = getEnvAdminCredentials();
  if (envAdmin && payload.username === envAdmin.username) {
    return payload;
  }
  const account = accountsByUsername.get(payload.username);
  if (!account || account.status !== 'Active') return null;
  return {
    ...payload,
    category: account.category
  };
}

async function authenticateAdminRequest(req: express.Request): Promise<VerifiedAdminIdentity | null> {
  // 1. Check Portal Bearer Token or HttpOnly Session Cookie
  const portalPayload = authenticatePortalRequest(req);
  if (portalPayload && portalPayload.category === 'Admin') {
    const acc = accountsByUsername.get(portalPayload.username);
    return {
      uid: portalPayload.sub,
      username: portalPayload.username,
      email: acc?.email || `${portalPayload.username}@turag.local`,
      authType: 'portal'
    };
  }

  // 2. Check Verified Firebase Google Admin ID Token
  const bearerToken = extractBearerToken(req);
  if (!bearerToken) return null;
  return verifyFirebaseAdminIdToken(bearerToken);
}

function getAllVisibleAccounts(): PortalAccountResponse[] {
  const list = new Map<string, PortalAccountResponse>();

  for (const acc of accountsByUsername.values()) {
    list.set(acc.username, resolveAccountForResponse(acc));
  }

  const envAdmin = getEnvAdminCredentials();
  if (envAdmin) {
    const existing = list.get(envAdmin.username);
    const nowIso = new Date().toISOString();
    list.set(envAdmin.username, {
      uid: `portal_${envAdmin.username}`,
      username: envAdmin.username,
      employeeId: existing?.employeeId || 'TG-ADMIN-01',
      displayName: existing?.displayName || 'Turag Admin',
      email: existing?.email || `${envAdmin.username}@turag.local`,
      phone: existing?.phone || '',
      designation: existing?.designation || 'System Administrator',
      department: existing?.department || 'IE & Planning',
      unitScope: existing?.unitScope || 'All Units',
      category: 'Admin',
      status: 'Active',
      passwordSet: true,
      passwordUpdatedAt: existing?.passwordUpdatedAt || null,
      source: 'env',
      createdAt: existing?.createdAt || nowIso,
      updatedAt: existing?.updatedAt || nowIso,
      lastLoginAt: existing?.lastLoginAt || null
    });
  }

  return Array.from(list.values());
}

async function startServer() {
  // Hydrate Firestore state asynchronously so startup never blocks or crashes Cloud Run health checks
  const hydrationPromise: Promise<void> = hydratePersistentState()
    .then(() => {
      if (persistenceDb) {
        console.info('Turag portal persistence connected to Firestore.');
      }
    })
    .catch(error => {
      console.warn(
        'Unable to initialize Firestore persistence; continuing with in-memory state:',
        error instanceof Error ? error.message : error
      );
    });

  const app = express();
  app.set('trust proxy', 1);
  const allowedOrigins = new Set(
    (process.env.CORS_ALLOWED_ORIGINS || 'https://asifalam6630.github.io')
      .split(',').map(value => value.trim()).filter(Boolean)
  );
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-Requested-With');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      if (!origin || !allowedOrigins.has(origin)) return res.sendStatus(403);
      return res.sendStatus(204);
    }
    next();
  });
  app.use(express.json({ limit: '16kb' }));
  app.get('/healthz', (_req, res) => res.status(200).json({ ok: true, service: 'turag-planning-auth' }));

  // Give initial Firestore hydration up to 1.5s to settle before handling /api/auth/* requests
  app.use('/api/auth', async (_req, _res, next) => {
    await Promise.race([hydrationPromise, new Promise<void>(resolve => setTimeout(resolve, 1500))]);
    next();
  });

  // 1. Check whether initial first-run portal credentials need to be claimed & whether Guest Login is enabled
  app.get('/api/auth/status', (_req, res) => {
    const envConfigured = Boolean(getEnvAdminCredentials());
    res.json({
      setupRequired: !isPortalConfigured(),
      envConfigured,
      guestAccess: {
        enabled: guestConfig.enabled,
        requirePassCode: guestConfig.requirePassCode,
        defaultDurationHours: guestConfig.defaultDurationHours,
        welcomeNote: guestConfig.welcomeNote
      }
    });
  });

  // 2. First-run one-time portal credential claim route
  app.post('/api/auth/setup', async (req, res) => {
    if (isPortalConfigured()) {
      res.status(409).json({
        error: 'Portal credentials have already been configured. Please sign in.'
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const username = normalizeUsername(body?.username || body?.adminUsername || 'admin') || 'admin';
    const password =
      typeof body?.password === 'string'
        ? body.password
        : typeof body?.adminPassword === 'string'
          ? body.adminPassword
          : '';

    if (username.length < 3 || username.length > 40) {
      res.status(400).json({ error: 'Username must be between 3 and 40 characters.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const hashed = hashPassword(password);
    const adminAccount: PortalAccount = {
      uid: `portal_${username}`,
      username,
      employeeId: 'TG-ADMIN-01',
      displayName: 'Turag Admin',
      email: `${username}@turag.local`,
      phone: '',
      designation: 'System Administrator',
      department: 'IE & Planning',
      unitScope: 'All Units',
      category: 'Admin',
      status: 'Active',
      salt: hashed.salt,
      passwordHash: hashed.hash,
      passwordUpdatedAt: nowIso,
      source: 'setup',
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso
    };
    accountsByUsername.set(username, adminAccount);

    setupClaimed = true;
    if (persistenceDb) {
      try {
        await persistenceDb
          .collection('portalMeta')
          .doc('global')
          .set({ setupClaimed: true, updatedAt: new Date().toISOString() });
      } catch (error) {
        console.error('Could not persist portalMeta/global:', error);
      }
    }
    const { token, sessionId } = createPortalSession(adminAccount, req.headers['user-agent']);
    setPortalSessionCookie(res, token);
    await flushPortalPersistence();

    res.status(201).json({
      token,
      sessionId,
      user: resolveAccountForResponse(adminAccount)
    });
  });

  // 3. Username + Password sign-in (verified strictly on server)
  app.post('/api/auth/login', async (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a few minutes and try again.'
      });
      return;
    }

    if (!isPortalConfigured()) {
      res.status(409).json({
        error: 'Portal password has not been set up yet. Complete first-time setup to continue.',
        setupRequired: true
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const username = normalizeUsername(body?.username);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password || password.length > 128) {
      res.status(400).json({ error: 'Please enter both your username and password.' });
      return;
    }

    const nowIso = new Date().toISOString();

    // Environment-configured credentials always override any claimed fallback hashes
    const envAdmin = getEnvAdminCredentials();
    if (envAdmin && username === envAdmin.username) {
      if (constantTimeStringEqual(password, envAdmin.password)) {
        clearFailedAttempts(clientIp);
        const existing = accountsByUsername.get(username);
        const userRecord: PortalAccountResponse = {
          uid: `portal_${envAdmin.username}`,
          username: envAdmin.username,
          employeeId: existing?.employeeId || 'TG-ADMIN-01',
          displayName: existing?.displayName || 'Planning Admin',
          email: existing?.email || `${envAdmin.username}@turag.local`,
          phone: existing?.phone || '',
          designation: existing?.designation || 'System Administrator',
          department: existing?.department || 'IE & Planning',
          unitScope: existing?.unitScope || 'All Units',
          category: 'Admin',
          status: 'Active',
          passwordSet: true,
          passwordUpdatedAt: existing?.passwordUpdatedAt || null,
          source: 'env',
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
          lastLoginAt: nowIso
        };
        if (existing) existing.lastLoginAt = nowIso;
        const { token, sessionId } = createPortalSession(userRecord, req.headers['user-agent']);
        setPortalSessionCookie(res, token);
        await flushPortalPersistence();
        res.json({ token, sessionId, user: userRecord });
        return;
      }
      recordFailedAttempt(clientIp);
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    // Check server-stored scrypt-hashed accounts
    const account = accountsByUsername.get(username);
    if (!account || !verifyPasswordHash(password, account.salt, account.passwordHash)) {
      recordFailedAttempt(clientIp);
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (account.status !== 'Active') {
      res.status(403).json({
        error: 'This account is currently disabled. Please contact your Admin.'
      });
      return;
    }

    clearFailedAttempts(clientIp);
    account.lastLoginAt = nowIso;
    const { token, sessionId } = createPortalSession(account, req.headers['user-agent']);
    setPortalSessionCookie(res, token);
    await flushPortalPersistence();

    res.json({
      token,
      sessionId,
      user: resolveAccountForResponse(account)
    });
  });

  // 4. Verify current Bearer token or HttpOnly session cookie (restores session on page reload)
  app.get('/api/auth/me', (req, res) => {
    const rawToken = extractPortalSessionToken(req);
    const payload = authenticatePortalRequest(req);
    if (!payload || !rawToken) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }

    if (payload.category === 'Guest') {
      const sess = sessionsById.get(payload.sid);
      if (!sess || sess.status !== 'online') {
        clearPortalSessionCookie(res);
        res.status(401).json({ error: 'Guest session expired or revoked.' });
        return;
      }
      const guestProfile: PortalAccountResponse = {
        uid: payload.sub,
        username: payload.username,
        employeeId: 'GUEST',
        displayName: sess.userName || payload.guestName || 'Guest Visitor',
        email: sess.email || 'guest@turag.local',
        phone: '',
        designation: defaultDesignationForCategory('Guest'),
        department: sess.department || defaultDepartmentForCategory('Guest'),
        unitScope: sess.unitScope || defaultUnitScopeForCategory('Guest'),
        category: 'Guest',
        status: 'Active',
        passwordSet: false,
        passwordUpdatedAt: null,
        source: 'admin_created',
        createdAt: sess.loginAt,
        updatedAt: sess.loginAt,
        lastLoginAt: sess.loginAt
      };
      res.json({ user: guestProfile, sessionId: payload.sid, token: rawToken });
      return;
    }

    const matching = getAllVisibleAccounts().find(u => u.username === payload.username);
    if (!matching || matching.status !== 'Active') {
      clearPortalSessionCookie(res);
      res.status(401).json({ error: 'Account no longer active.' });
      return;
    }
    res.json({ user: matching, sessionId: payload.sid, token: rawToken });
  });

  // 5. Sign out & close active portal session
  app.post('/api/auth/logout', async (req, res) => {
    const token = extractPortalSessionToken(req);
    const payload = token ? verifyToken(token) : null;
    if (payload) {
      revokedSessionIds.add(payload.sid);
      const sess = sessionsById.get(payload.sid);
      if (sess && sess.status === 'online') {
        const now = Date.now();
        const start = new Date(sess.loginAt).getTime();
        sess.status = 'logged_out';
        sess.logoutAt = new Date(now).toISOString();
        sess.durationSec = Math.max(0, Math.round((now - start) / 1000));
      }
    }
    await flushPortalPersistence();
    clearPortalSessionCookie(res);
    res.json({ ok: true });
  });

  // 6. Admin-only: list all portal UCP accounts
  app.get('/api/auth/users', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    res.json({ users: getAllVisibleAccounts() });
  });

  // 7. Admin-only: create portal UCP account (Admin, Management, or User) with full user info & password
  app.post('/api/auth/users', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const username = normalizeUsername(body?.username);
    const displayName = sanitizeText(body?.displayName, 120) || username;
    const employeeId = sanitizeText(body?.employeeId, 40);
    const rawEmail = sanitizeText(body?.email, 200);
    const email = rawEmail && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rawEmail)
      ? rawEmail
      : `${username}@turag.local`;
    const phone = sanitizeText(body?.phone, 40);
    const password = typeof body?.password === 'string' ? body.password : '';
    const category = parseLoginCategory(body?.category) ?? 'User';
    const status = parseAccountStatus(body?.status) ?? 'Active';
    const designation =
      sanitizeText(body?.designation, 80) || defaultDesignationForCategory(category);
    const department =
      sanitizeText(body?.department, 100) || defaultDepartmentForCategory(category);
    const unitScope =
      sanitizeText(body?.unitScope, 80) || defaultUnitScopeForCategory(category);

    if (username.length < 3 || username.length > 40) {
      res.status(400).json({ error: 'Username must be between 3 and 40 characters.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters long.' });
      return;
    }

    const envAdmin = getEnvAdminCredentials();
    if (accountsByUsername.has(username) || (envAdmin && envAdmin.username === username)) {
      res.status(409).json({ error: `Username "${username}" already exists.` });
      return;
    }

    const parsedMenus = parseAllowedMenus(body?.allowedMenus, category);
    if (parsedMenus.error) {
      res.status(400).json({ error: parsedMenus.error });
      return;
    }

    const nowIso = new Date().toISOString();
    const hashed = hashPassword(password);
    const newAccount: PortalAccount = {
      uid: `portal_${username}`,
      username,
      employeeId,
      displayName,
      email,
      phone,
      designation,
      department,
      unitScope,
      category,
      status,
      ...(parsedMenus.provided && !parsedMenus.resetToDefault && parsedMenus.menus
        ? { allowedMenus: parsedMenus.menus }
        : {}),
      salt: hashed.salt,
      passwordHash: hashed.hash,
      passwordUpdatedAt: nowIso,
      source: 'admin_created',
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: null
    };
    accountsByUsername.set(username, newAccount);
    await flushPortalPersistence();
    res.status(201).json({ user: resolveAccountForResponse(newAccount) });
  });

  // 8. Admin-only: update user information, panel role, status, or reset password
  app.patch('/api/auth/users/:username', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    const targetUsername = normalizeUsername(req.params.username);
    const body = req.body as Record<string, unknown>;
    const isSelfPortal = admin.authType === 'portal' && targetUsername === admin.username;

    const envAdmin = getEnvAdminCredentials();
    if (envAdmin && targetUsername === envAdmin.username) {
      res.status(400).json({
        error: 'Environment-managed admin credentials cannot be modified from the panel.'
      });
      return;
    }

    const account = accountsByUsername.get(targetUsername);
    if (!account) {
      res.status(404).json({ error: 'Account was not found.' });
      return;
    }

    if (body?.category !== undefined) {
      const nextCategory = parseLoginCategory(body.category);
      if (!nextCategory) {
        res.status(400).json({ error: 'Invalid user panel. Choose Admin, Management, or User.' });
        return;
      }
      if (isSelfPortal && nextCategory !== 'Admin') {
        res.status(400).json({ error: 'You cannot remove Admin access from your own account.' });
        return;
      }
      account.category = nextCategory;
      if (nextCategory !== 'Admin' && Array.isArray(account.allowedMenus)) {
        account.allowedMenus = account.allowedMenus.filter(m => m !== 'user_control');
      }
    }

    if (body?.allowedMenus !== undefined) {
      const parsedMenus = parseAllowedMenus(body.allowedMenus, account.category);
      if (parsedMenus.error) {
        res.status(400).json({ error: parsedMenus.error });
        return;
      }
      if (parsedMenus.resetToDefault) {
        delete account.allowedMenus;
      } else if (parsedMenus.menus) {
        account.allowedMenus = parsedMenus.menus;
      }
    }

    if (body?.status !== undefined) {
      const nextStatus = parseAccountStatus(body.status);
      if (!nextStatus) {
        res.status(400).json({ error: 'Invalid status. Choose Active or Disabled.' });
        return;
      }
      if (isSelfPortal && nextStatus !== 'Active') {
        res.status(400).json({ error: 'You cannot disable your own active Admin account.' });
        return;
      }
      account.status = nextStatus;
      if (nextStatus === 'Disabled') {
        revokeAllUserSessions(targetUsername);
      }
    }

    if (typeof body?.displayName === 'string') {
      const cleanName = sanitizeText(body.displayName, 120);
      if (cleanName) account.displayName = cleanName;
    }
    if (typeof body?.employeeId === 'string') {
      account.employeeId = sanitizeText(body.employeeId, 40);
    }
    if (typeof body?.email === 'string') {
      const cleanEmail = sanitizeText(body.email, 200);
      if (cleanEmail && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
        account.email = cleanEmail;
      }
    }
    if (typeof body?.phone === 'string') {
      account.phone = sanitizeText(body.phone, 40);
    }
    if (typeof body?.designation === 'string') {
      account.designation = sanitizeText(body.designation, 80);
    }
    if (typeof body?.department === 'string') {
      const cleanDept = sanitizeText(body.department, 100);
      if (cleanDept) account.department = cleanDept;
    }
    if (typeof body?.unitScope === 'string') {
      const cleanScope = sanitizeText(body.unitScope, 80);
      if (cleanScope) account.unitScope = cleanScope;
    }

    const rawNewPassword =
      typeof body?.newPassword === 'string'
        ? body.newPassword
        : typeof body?.password === 'string'
          ? body.password
          : '';
    if (rawNewPassword.length > 0) {
      if (rawNewPassword.length < 6 || rawNewPassword.length > 128) {
        res.status(400).json({ error: 'New password must be between 6 and 128 characters long.' });
        return;
      }
      const hashed = hashPassword(rawNewPassword);
      account.salt = hashed.salt;
      account.passwordHash = hashed.hash;
      account.passwordUpdatedAt = new Date().toISOString();
      if (!isSelfPortal) {
        revokeAllUserSessions(targetUsername);
      }
    }

    account.updatedAt = new Date().toISOString();
    await flushPortalPersistence();
    res.json({ user: resolveAccountForResponse(account) });
  });

  // 9. Admin-only: delete portal user account
  app.delete('/api/auth/users/:username', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    const targetUsername = normalizeUsername(req.params.username);
    if (admin.authType === 'portal' && targetUsername === admin.username) {
      res.status(400).json({ error: 'You cannot delete your own active Admin account.' });
      return;
    }

    const envAdmin = getEnvAdminCredentials();
    if (envAdmin && targetUsername === envAdmin.username) {
      res.status(400).json({ error: 'Environment-managed admin account cannot be deleted.' });
      return;
    }

    if (!accountsByUsername.has(targetUsername)) {
      res.status(404).json({ error: 'Account was not found.' });
      return;
    }

    revokeAllUserSessions(targetUsername);
    accountsByUsername.delete(targetUsername);
    await flushPortalPersistence();
    res.json({ ok: true });
  });

  // 10. Admin-only: list and delete portal login sessions
  app.get('/api/auth/sessions', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const list = Array.from(sessionsById.values()).sort(
      (a, b) => new Date(b.loginAt).getTime() - new Date(a.loginAt).getTime()
    );
    res.json({ sessions: list });
  });

  app.delete('/api/auth/sessions/:sessionId', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const sessionId = sanitizeText(req.params.sessionId, 80);
    revokedSessionIds.add(sessionId);
    sessionsById.delete(sessionId);
    await flushPortalPersistence();
    res.json({ ok: true });
  });

  // 11. Public: Guest sign-in (strictly gated by Admin guest access settings & optional pass code)
  app.post('/api/auth/guest-login', async (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Too many guest sign-in attempts. Please wait a few minutes and try again.'
      });
      return;
    }

    if (!guestConfig.enabled) {
      res.status(403).json({
        error: 'Guest access is currently disabled by the Administrator.'
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const rawGuestName = sanitizeText(body?.guestName, 60);
    const normalizedCode = normalizeGuestCode(body?.passCode);

    let matchedPass: GuestPassRecord | null = null;
    if (guestConfig.requirePassCode || normalizedCode.length > 0) {
      if (!normalizedCode || normalizedCode.length < 4 || normalizedCode.length > 64) {
        recordFailedAttempt(clientIp);
        res.status(400).json({ error: 'Please enter a valid Guest Access Code provided by Admin.' });
        return;
      }

      const nowMs = Date.now();
      for (const pass of guestPassesById.values()) {
        if (pass.status !== 'Active') continue;
        if (new Date(pass.expiresAt).getTime() <= nowMs) continue;
        if (verifyPasswordHash(normalizedCode, pass.salt, pass.codeHash)) {
          matchedPass = pass;
          break;
        }
      }

      if (!matchedPass) {
        recordFailedAttempt(clientIp);
        res.status(401).json({ error: 'Invalid, revoked, or expired Guest Access Code.' });
        return;
      }

      if (matchedPass.maxUses > 0 && matchedPass.usedCount >= matchedPass.maxUses) {
        res.status(403).json({
          error: 'This Guest Access Pass has reached its maximum number of uses. Please request a new pass from Admin.'
        });
        return;
      }
    }

    clearFailedAttempts(clientIp);
    const nowIso = new Date().toISOString();
    if (matchedPass) {
      matchedPass.usedCount += 1;
      matchedPass.lastUsedAt = nowIso;
    }

    const shortId = crypto.randomBytes(3).toString('hex');
    const guestDisplayName =
      rawGuestName || (matchedPass ? `${matchedPass.label} (Guest)` : `Guest Visitor #${shortId.slice(0, 4).toUpperCase()}`);
    const guestUsername = `guest_${shortId}`;
    const guestUid = `guest_${crypto.randomBytes(6).toString('hex')}`;
    const durationHours = matchedPass?.durationHours || guestConfig.defaultDurationHours || 4;
    const ttlSec = Math.min(24, Math.max(1, durationHours)) * 3600;

    const guestProfile: PortalAccountResponse = {
      uid: guestUid,
      username: guestUsername,
      employeeId: matchedPass ? `PASS-${matchedPass.codePreview.slice(-4)}` : 'GUEST',
      displayName: guestDisplayName,
      email: `${guestUsername}@guest.turag.local`,
      phone: '',
      designation: defaultDesignationForCategory('Guest'),
      department: matchedPass ? `Guest · ${matchedPass.label}` : 'Guest Visitor',
      unitScope: 'Read-Only Preview',
      category: 'Guest',
      status: 'Active',
      passwordSet: false,
      passwordUpdatedAt: null,
      source: 'admin_created',
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso
    };

    const { token, sessionId, expiresAt } = createPortalSession(
      {
        uid: guestProfile.uid,
        username: guestProfile.username,
        displayName: guestProfile.displayName,
        email: guestProfile.email,
        category: 'Guest',
        department: guestProfile.department,
        unitScope: guestProfile.unitScope
      },
      req.headers['user-agent'],
      {
        ttlSec,
        guestPassId: matchedPass?.id,
        guestPassLabel: matchedPass?.label
      }
    );

    setPortalSessionCookie(res, token);
    await flushPortalPersistence();
    res.json({ token, sessionId, expiresAt, user: guestProfile });
  });

  // 12. Admin-only: get Guest Access configuration & Admin-issued passes
  app.get('/api/auth/guest-config', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    const passes = Array.from(guestPassesById.values())
      .map(resolveGuestPassForResponse)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const activeGuestSessionsCount = Array.from(sessionsById.values()).filter(
      s => s.category === 'Guest' && s.status === 'online'
    ).length;

    res.json({
      config: guestConfig,
      passes,
      activeGuestSessionsCount
    });
  });

  // 13. Admin-only: update Guest Access policy (toggle ON/OFF, pass code mode, duration, welcome note)
  app.patch('/api/auth/guest-config', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const wasEnabled = guestConfig.enabled;
    const nextEnabled =
      typeof body?.enabled === 'boolean' ? body.enabled : guestConfig.enabled;
    const nextRequirePassCode =
      typeof body?.requirePassCode === 'boolean'
        ? body.requirePassCode
        : guestConfig.requirePassCode;
    const rawDuration = Number(body?.defaultDurationHours);
    const nextDurationHours =
      Number.isFinite(rawDuration) && rawDuration >= 1 && rawDuration <= 24
        ? Math.round(rawDuration)
        : guestConfig.defaultDurationHours;
    const nextWelcomeNote =
      typeof body?.welcomeNote === 'string'
        ? sanitizeText(body.welcomeNote, 220) || 'Read-only guest preview authorized by Turag Admin.'
        : guestConfig.welcomeNote;

    guestConfig = {
      enabled: nextEnabled,
      requirePassCode: nextRequirePassCode,
      defaultDurationHours: nextDurationHours,
      welcomeNote: nextWelcomeNote,
      updatedAt: new Date().toISOString(),
      updatedBy: admin.username || admin.email
    };

    let revokedCount = 0;
    if (wasEnabled && !nextEnabled) {
      revokedCount = revokeGuestSessions();
    }

    await persistGuestConfig();
    await flushPortalPersistence();
    res.json({ config: guestConfig, revokedCount });
  });

  // 14. Admin-only: generate a new time-limited Guest Access Pass (returns plaintext code ONCE)
  app.post('/api/auth/guest-passes', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const label = sanitizeText(body?.label, 80) || 'Guest Visitor Pass';
    const rawExpiresHours = Number(body?.expiresInHours);
    const expiresInHours =
      Number.isFinite(rawExpiresHours) && rawExpiresHours >= 1 && rawExpiresHours <= 24 * 90
        ? Math.round(rawExpiresHours)
        : 24;
    const rawDurationHours = Number(body?.durationHours);
    const durationHours =
      Number.isFinite(rawDurationHours) && rawDurationHours >= 1 && rawDurationHours <= 24
        ? Math.round(rawDurationHours)
        : guestConfig.defaultDurationHours;
    const rawMaxUses = Number(body?.maxUses);
    const maxUses =
      Number.isFinite(rawMaxUses) && rawMaxUses >= 0 && rawMaxUses <= 500
        ? Math.round(rawMaxUses)
        : 5;

    const customCode = normalizeGuestCode(body?.customCode);
    if (customCode.length > 0 && (customCode.length < 6 || customCode.length > 32)) {
      res.status(400).json({ error: 'Custom pass code must be between 6 and 32 characters.' });
      return;
    }

    const plainCode = customCode || generateGuestPassCode();
    const hashed = hashPassword(plainCode);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + expiresInHours * 3600 * 1000).toISOString();
    const passId = `gpass_${crypto.randomBytes(8).toString('hex')}`;

    const record: GuestPassRecord = {
      id: passId,
      label,
      codePreview: maskGuestPassCode(plainCode),
      salt: hashed.salt,
      codeHash: hashed.hash,
      status: 'Active',
      maxUses,
      usedCount: 0,
      durationHours,
      expiresAt,
      createdAt: nowIso,
      createdBy: admin.username || admin.email,
      lastUsedAt: null
    };

    guestPassesById.set(passId, record);

    // Automatically ensure Guest Access is enabled when Admin creates a pass if requested
    if (body?.autoEnable === true && !guestConfig.enabled) {
      guestConfig = {
        ...guestConfig,
        enabled: true,
        updatedAt: nowIso,
        updatedBy: admin.username || admin.email
      };
      await persistGuestConfig();
    }

    await flushPortalPersistence();
    res.status(201).json({
      pass: resolveGuestPassForResponse(record),
      plainCode,
      config: guestConfig
    });
  });

  // 15. Admin-only: revoke a Guest Access Pass & disconnect active sessions using it
  app.patch('/api/auth/guest-passes/:passId/revoke', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const passId = sanitizeText(req.params.passId, 80);
    const pass = guestPassesById.get(passId);
    if (!pass) {
      res.status(404).json({ error: 'Guest pass not found.' });
      return;
    }
    pass.status = 'Revoked';
    const revokedCount = revokeGuestSessions(passId);
    await flushPortalPersistence();
    res.json({ pass: resolveGuestPassForResponse(pass), revokedCount });
  });

  // 16. Admin-only: delete a Guest Access Pass
  app.delete('/api/auth/guest-passes/:passId', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const passId = sanitizeText(req.params.passId, 80);
    if (!guestPassesById.has(passId)) {
      res.status(404).json({ error: 'Guest pass not found.' });
      return;
    }
    const revokedCount = revokeGuestSessions(passId);
    guestPassesById.delete(passId);
    await flushPortalPersistence();
    res.json({ ok: true, revokedCount });
  });

  // 17. Admin-only: revoke all currently active Guest sessions immediately
  app.post('/api/auth/guest-sessions/revoke-all', async (req, res) => {
    const admin = await authenticateAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const revokedCount = revokeGuestSessions();
    await flushPortalPersistence();
    res.json({ ok: true, revokedCount });
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    }
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(200).json({ ok: true, service: 'turag-planning-auth' });
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Turag Planning server listening on port ${PORT}`);
  });
}

startServer().catch(error => {
  console.error('Fatal error starting Turag Planning server:', error);
  process.exit(1);
});
