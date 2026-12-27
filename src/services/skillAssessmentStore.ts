/**
 * Persistence & CSV Hydration Store for Turag Sewing Operator Skill Matrix V7.
 * Keeps the 2,758-employee HR CSV cached in memory from `/assets/aistudio/Turag_Sewing_Operator_Skill_Matrix_V7_7bfc8cc8.csv`
 * while persisting compact user-editable rules, operation library, daily production/DHU logs,
 * quarterly payroll/behavioral records, custom employees, and decisions in IndexedDB + localStorage.
 */

import {
  EmployeeMasterRecord,
  SkillAssessmentPersistedData
} from '../types/skillAssessment';
import { createInitialSkillAssessmentData } from '../data/skillAssessmentSeed';
import { parseTuragEmployeeCsv } from '../calc/skillAssessmentEngine';

export const TURAG_EMPLOYEE_CSV_URL =
  '/assets/aistudio/Turag_Sewing_Operator_Skill_Matrix_V7_7bfc8cc8.csv';

const IDB_NAME = 'turag_skill_matrix_v7_db';
const IDB_STORE = 'skill_v7_store';
const STATE_KEY = 'skill_v7_root';
const LS_KEY = 'turag_skill_matrix_v7_state';

let cachedCsvEmployees: EmployeeMasterRecord[] | null = null;
let csvLoadPromise: Promise<EmployeeMasterRecord[]> | null = null;

function openDb(): Promise<IDBDatabase> {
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
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error || new Error('IndexedDB get failed'));
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const req = tx.objectStore(IDB_STORE).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('IndexedDB put failed'));
  });
}

function validateData(raw: unknown): SkillAssessmentPersistedData | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Partial<SkillAssessmentPersistedData>;
  if (!c.settings || !Array.isArray(c.operationLibrary) || !Array.isArray(c.dailyEntries)) {
    return null;
  }
  const seed = createInitialSkillAssessmentData();
  const mergedSettings = {
    ...seed.settings,
    ...c.settings,
    weights: { ...seed.settings.weights, ...c.settings.weights },
    behaviourMaxMarks:
      typeof c.settings.behaviourMaxMarks === 'number' && c.settings.behaviourMaxMarks > 0
        ? c.settings.behaviourMaxMarks
        : seed.settings.behaviourMaxMarks,
    behaviourRatingRules:
      Array.isArray(c.settings.behaviourRatingRules) && c.settings.behaviourRatingRules.length > 0
        ? c.settings.behaviourRatingRules
        : seed.settings.behaviourRatingRules
  };
  return {
    version: c.version || 1,
    settings: mergedSettings,
    operationLibrary: c.operationLibrary,
    customEmployees: Array.isArray(c.customEmployees) ? c.customEmployees : [],
    employeeGradeOverrides: c.employeeGradeOverrides || {},
    dailyEntries: c.dailyEntries,
    quarterlyRecords: Array.isArray(c.quarterlyRecords) ? c.quarterlyRecords : seed.quarterlyRecords,
    decisions: Array.isArray(c.decisions) ? c.decisions : seed.decisions,
    operatorExpertise: c.operatorExpertise || seed.operatorExpertise
  };
}

export async function loadBaseTuragCsvEmployees(): Promise<EmployeeMasterRecord[]> {
  if (cachedCsvEmployees) return cachedCsvEmployees;
  if (!csvLoadPromise) {
    csvLoadPromise = fetch(TURAG_EMPLOYEE_CSV_URL)
      .then(res => {
        if (!res.ok) throw new Error(`Failed to fetch Turag CSV (${res.status})`);
        return res.text();
      })
      .then(text => {
        cachedCsvEmployees = parseTuragEmployeeCsv(text, 'csv');
        return cachedCsvEmployees;
      })
      .catch(err => {
        console.warn('Could not load bundled Turag Employee CSV:', err);
        csvLoadPromise = null;
        return [];
      });
  }
  return csvLoadPromise;
}

export function mergeEmployeesWithOverrides(
  csvEmployees: EmployeeMasterRecord[],
  customEmployees: EmployeeMasterRecord[],
  gradeOverrides: Record<string, EmployeeMasterRecord['currentGrade']>
): EmployeeMasterRecord[] {
  const map = new Map<string, EmployeeMasterRecord>();
  for (const emp of csvEmployees) {
    const overrideGrade = gradeOverrides[emp.empId];
    map.set(emp.empId, overrideGrade ? { ...emp, currentGrade: overrideGrade } : emp);
  }
  for (const emp of customEmployees) {
    const overrideGrade = gradeOverrides[emp.empId];
    map.set(emp.empId, overrideGrade ? { ...emp, currentGrade: overrideGrade } : emp);
  }
  return Array.from(map.values());
}

export async function loadSkillAssessmentData(): Promise<SkillAssessmentPersistedData> {
  try {
    const fromIdb = await idbGet<SkillAssessmentPersistedData>(STATE_KEY);
    const valid = validateData(fromIdb);
    if (valid) return valid;
  } catch {
    // Fallback to localStorage
  }

  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const valid = validateData(JSON.parse(raw));
      if (valid) return valid;
    }
  } catch {
    // Ignore parse error
  }

  const initial = createInitialSkillAssessmentData();
  await saveSkillAssessmentData(initial);
  return initial;
}

export async function saveSkillAssessmentData(
  data: SkillAssessmentPersistedData
): Promise<void> {
  try {
    await idbSet(STATE_KEY, data);
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      // Ignore storage removal errors
    }
  } catch {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors if large imports exist
    }
  }
}

export async function resetSkillAssessmentData(): Promise<SkillAssessmentPersistedData> {
  const fresh = createInitialSkillAssessmentData();
  await saveSkillAssessmentData(fresh);
  return fresh;
}
