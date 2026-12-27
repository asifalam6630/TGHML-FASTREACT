/**
 * IndexedDB storage helper for Planning Style Master records (including uploaded base64 garment images).
 * Keeps heavy image data out of localStorage so the browser's ~5 MB localStorage quota is never exceeded.
 */

import { Style } from '../types';

const IDB_NAME = 'turag_planning_styles_v1';
const IDB_STORE = 'styles_store';
const STYLES_KEY = 'planning_styles_list';

function openStylesDb(): Promise<IDBDatabase> {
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
    req.onerror = () => reject(req.error || new Error('Failed to open styles IndexedDB'));
  });
}

export async function loadStylesFromIdb(): Promise<Style[] | null> {
  const db = await openStylesDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(STYLES_KEY);
    req.onsuccess = () => {
      const result = req.result;
      resolve(Array.isArray(result) ? (result as Style[]) : null);
    };
    req.onerror = () => reject(req.error || new Error('Failed to read styles from IndexedDB'));
  });
}

export async function saveStylesToIdb(styles: Style[]): Promise<void> {
  const db = await openStylesDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const req = tx.objectStore(IDB_STORE).put(styles, STYLES_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Failed to write styles to IndexedDB'));
  });
}

/**
 * Strips inline base64 data URLs before writing a compact backup to localStorage.
 */
export function stripStyleImagesForLocalStorage(styles: Style[]): Style[] {
  return styles.map(s => {
    if (s.imageDataUrl && s.imageDataUrl.startsWith('data:')) {
      const { imageDataUrl: _omit, ...rest } = s;
      return rest;
    }
    return s;
  });
}

export function safeSetLocalStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.warn(`localStorage quota exceeded or unavailable for "${key}":`, err);
    return false;
  }
}
