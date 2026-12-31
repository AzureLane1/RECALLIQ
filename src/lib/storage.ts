import type { AppDatabase, AppSettings } from '../types';

const DB_NAME = 'studypulse_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'state';
const STATE_KEY = 'app_database';
const FALLBACK_KEY = 'studypulse_fallback_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  studentName: 'Student',
  theme: 'system',
  dailyGoalActivities: 3,
  soundEnabled: true,
  showHints: true,
  reduceMotionOverride: false,
  aiProvider: 'local',
  aiApiKey: '',
  aiModel: 'gemini-3.8-flash',
  aiBaseUrl: 'http://127.0.0.1:31415/v1',
  aiTopicTarget: 0,
};

export const EMPTY_DB: AppDatabase = {
  version: 1,
  materials: [],
  activities: [],
  attempts: [],
  srs: {},
  settings: DEFAULT_SETTINGS,
};

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function normalizeDB(raw: Partial<AppDatabase> | null | undefined): AppDatabase {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(EMPTY_DB);
  }
  return {
    version: 1,
    materials: Array.isArray(raw.materials) ? raw.materials : [],
    activities: Array.isArray(raw.activities) ? raw.activities : [],
    attempts: Array.isArray(raw.attempts) ? raw.attempts : [],
    srs: raw.srs && typeof raw.srs === 'object' ? raw.srs : {},
    settings: {
      ...DEFAULT_SETTINGS,
      ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}),
    },
  };
}

export async function loadDatabase(): Promise<AppDatabase> {
  try {
    const db = await openIDB();
    const data = await new Promise<AppDatabase | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve(req.result as AppDatabase | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (data) return normalizeDB(data);
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (raw) {
      return normalizeDB(JSON.parse(raw) as Partial<AppDatabase>);
    }
  } catch {
    // Ignore parse/storage errors
  }

  return structuredClone(EMPTY_DB);
}

export async function saveDatabase(data: AppDatabase): Promise<void> {
  const normalized = normalizeDB(data);
  try {
    const db = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(normalized, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
    return;
  } catch {
    // Fallback to localStorage
  }

  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(normalized));
  } catch (err) {
    console.warn('Storage quota reached or unavailable:', err);
  }
}

export async function clearDatabase(): Promise<void> {
  try {
    const db = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(FALLBACK_KEY);
  } catch {
    // ignore
  }
}

export function exportDatabaseJson(data: AppDatabase): string {
  // Never export raw API keys inside shared backups unless user keeps them manually
  const safeCopy: AppDatabase = {
    ...data,
    settings: {
      ...data.settings,
      aiApiKey: '',
    },
  };
  return JSON.stringify(safeCopy, null, 2);
}

export function parseImportedDatabase(jsonText: string): AppDatabase {
  const parsed = JSON.parse(jsonText) as Partial<AppDatabase>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  return normalizeDB(parsed);
}
