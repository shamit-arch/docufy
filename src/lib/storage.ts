import {
  LayoutSettings,
  PracticalItem,
  PracticalSection,
  SubmissionMeta,
} from '../types';

const META_STORAGE_KEY = 'practicalFormatter_meta_v1';
const SETTINGS_STORAGE_KEY = 'practicalFormatter_settings_v1';

const DB_NAME = 'practicalFormatterDB';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const DRAFT_KEY = 'currentDraft';

export interface WorkspaceDraft {
  items: PracticalItem[];
  sections: PracticalSection[];
  updatedAt: number;
}

export function getDefaultMeta(): SubmissionMeta {
  const today = new Date().toISOString().slice(0, 10);
  return {
    collegeName: '',
    department: '',
    subjectName: '',
    subjectCode: '',
    semester: '',
    assignmentTitle: 'Practical Submission',
    studentName: '',
    enrollmentNumber: '',
    rollNumber: '',
    classBatch: '',
    facultyName: '',
    submissionDate: today,
  };
}

export function getDefaultSettings(): LayoutSettings {
  return {
    pageSize: 'a4',
    theme: 'classic-academic',
    headerStyle: 'compact-header',
    fitMode: 'auto-pair',
    sortMode: 'pair-by-section',
    compression: 'balanced-5mb',
    startingPracticalNumber: 1,
    showBadges: true,
    showFileNames: false,
    showPageNumbers: true,
    accentColor: '#4f46e5',
    smartOcrEnabled: true,
  };
}

export function loadSubmissionMeta(): SubmissionMeta {
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return getDefaultMeta();
    return { ...getDefaultMeta(), ...JSON.parse(raw) };
  } catch {
    return getDefaultMeta();
  }
}

export function saveSubmissionMeta(meta: SubmissionMeta): void {
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLayoutSettings(): LayoutSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return getDefaultSettings();
    return { ...getDefaultSettings(), ...JSON.parse(raw) };
  } catch {
    return getDefaultSettings();
  }
}

export function saveLayoutSettings(settings: LayoutSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function openWorkspaceDb(): Promise<IDBDatabase> {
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

export async function loadWorkspaceDraft(): Promise<WorkspaceDraft | null> {
  try {
    const db = await openWorkspaceDb();
    const raw = await new Promise<WorkspaceDraft | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DRAFT_KEY);
      req.onsuccess = () => resolve((req.result as WorkspaceDraft | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (!raw) return null;
    return {
      updatedAt: raw.updatedAt ?? Date.now(),
      sections: (raw.sections ?? []).map((s, idx) => ({
        id: s.id,
        number: s.number ?? idx + 1,
        name: s.name ?? `Practical ${idx + 1}`,
        aim: s.aim ?? '',
        theoryText: s.theoryText ?? '',
        conclusion: s.conclusion ?? '',
        matchReason: s.matchReason,
      })),
      items: (raw.items ?? []).map((it) => ({
        ...it,
        caption: it.caption ?? '',
        rotation: it.rotation ?? 0,
      })),
    };
  } catch {
    return null;
  }
}

export async function saveWorkspaceDraft(draft: WorkspaceDraft): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(draft, DRAFT_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IDB failure in restricted contexts
  }
}

export async function clearWorkspaceDraft(): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(DRAFT_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore
  }
}
