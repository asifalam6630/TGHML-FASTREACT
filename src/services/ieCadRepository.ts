/**
 * Swappable Repository / Persistence Layer for Turag IE & CAD System.
 * Uses IndexedDB as primary local persistence with transparent localStorage fallback
 * so it can be replaced with a REST/SQL backend without changing any UI component.
 */

import { IECadStoreState } from '../types/ieCad';
import { createInitialIECadState } from '../data/ieCadSeedData';
import {
  DEFAULT_LEARNING_CURVE_CONFIG,
  SEED_ASSESSMENT_HISTORY,
  SEED_DAILY_PRODUCTION_LOGS,
  SEED_OPERATORS,
  SEED_SKILL_ASSESSMENTS,
  SEED_TRAINING_HISTORY
} from '../data/ieSkillSeedData';

const IDB_NAME = 'turag_ie_cad_erp_v1';
const IDB_STORE = 'state_store';
const STATE_KEY = 'ie_cad_root_state';
const LS_FALLBACK_KEY = 'turag_ie_cad_state_v1';

export interface IECadRepository {
  loadState(): Promise<IECadStoreState>;
  saveState(state: IECadStoreState): Promise<void>;
  resetToSeed(): Promise<IECadStoreState>;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error || new Error('IndexedDB get failed'));
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('IndexedDB put failed'));
  });
}

function validateStoreShape(raw: unknown): IECadStoreState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<IECadStoreState>;
  if (
    !Array.isArray(candidate.styles) ||
    !Array.isArray(candidate.operations) ||
    !Array.isArray(candidate.machines) ||
    !Array.isArray(candidate.chassisList) ||
    !Array.isArray(candidate.bulletins) ||
    !candidate.lookups ||
    !candidate.settings
  ) {
    return null;
  }

  // Non-destructive hydration of Skill Matrix & Learning Curve collections on existing saved states
  return {
    ...(candidate as IECadStoreState),
    version: Math.max(2, candidate.version || 2),
    operators: Array.isArray(candidate.operators) ? candidate.operators : SEED_OPERATORS,
    skillAssessments: Array.isArray(candidate.skillAssessments)
      ? candidate.skillAssessments
      : SEED_SKILL_ASSESSMENTS,
    skillAssessmentHistory: Array.isArray(candidate.skillAssessmentHistory)
      ? candidate.skillAssessmentHistory
      : SEED_ASSESSMENT_HISTORY,
    trainingHistory: Array.isArray(candidate.trainingHistory)
      ? candidate.trainingHistory
      : SEED_TRAINING_HISTORY,
    learningCurveConfig: candidate.learningCurveConfig || DEFAULT_LEARNING_CURVE_CONFIG,
    dailyProductionLogs: Array.isArray(candidate.dailyProductionLogs)
      ? candidate.dailyProductionLogs
      : SEED_DAILY_PRODUCTION_LOGS
  };
}

class LocalIECadRepository implements IECadRepository {
  async loadState(): Promise<IECadStoreState> {
    try {
      const stored = await idbGet<IECadStoreState>(STATE_KEY);
      const valid = validateStoreShape(stored);
      if (valid) return valid;
    } catch {
      // Fall back to localStorage
    }

    try {
      const lsRaw = localStorage.getItem(LS_FALLBACK_KEY);
      if (lsRaw) {
        const parsed = validateStoreShape(JSON.parse(lsRaw));
        if (parsed) return parsed;
      }
    } catch {
      // Ignore parse errors
    }

    const seed = createInitialIECadState();
    await this.saveState(seed);
    return seed;
  }

  async saveState(state: IECadStoreState): Promise<void> {
    try {
      await idbSet(STATE_KEY, state);
      try {
        localStorage.removeItem(LS_FALLBACK_KEY);
      } catch {
        // Ignore storage removal errors
      }
    } catch {
      try {
        localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
      } catch {
        // Ignore quota errors if large images exist
      }
    }
    notifyIECadListeners(state);
  }

  async resetToSeed(): Promise<IECadStoreState> {
    const seed = createInitialIECadState();
    await this.saveState(seed);
    return seed;
  }
}

type IECadStateListener = (state: IECadStoreState) => void;
const ieCadListeners = new Set<IECadStateListener>();

function notifyIECadListeners(state: IECadStoreState): void {
  ieCadListeners.forEach(listener => {
    try {
      listener(state);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeIECadState(listener: IECadStateListener): () => void {
  ieCadListeners.add(listener);
  return () => {
    ieCadListeners.delete(listener);
  };
}

export const ieCadRepository: IECadRepository = new LocalIECadRepository();

// Lightweight cross-module navigation handoff between Planning Board, Master Data, and IE & CAD Workspace
let pendingIEMasterSubTab: string | null = null;
let pendingIEStyleId: string | null = null;
let pendingIEStyleRequest: {
  styleCode: string;
  buyer?: string;
  orderQty?: number;
  productType?: string;
} | null = null;

export function setPendingIEMasterSubTab(subTab: string | null): void {
  pendingIEMasterSubTab = subTab;
}

export function consumePendingIEMasterSubTab(): string | null {
  const val = pendingIEMasterSubTab;
  pendingIEMasterSubTab = null;
  return val;
}

export function setPendingIEStyleId(styleId: string | null): void {
  pendingIEStyleId = styleId;
}

export function consumePendingIEStyleId(): string | null {
  const val = pendingIEStyleId;
  pendingIEStyleId = null;
  return val;
}

export function setPendingIEStyleRequest(
  req: { styleCode: string; buyer?: string; orderQty?: number; productType?: string } | null
): void {
  pendingIEStyleRequest = req;
}

export function consumePendingIEStyleRequest(): {
  styleCode: string;
  buyer?: string;
  orderQty?: number;
  productType?: string;
} | null {
  const val = pendingIEStyleRequest;
  pendingIEStyleRequest = null;
  return val;
}

