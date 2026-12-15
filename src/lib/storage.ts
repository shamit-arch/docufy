import {
  LayoutSettings,
  PracticalItem,
  PracticalSection,
  SubmissionMeta,
} from '../types';

const META_STORAGE_KEY = 'practicalFormatter_meta_v1';
const SETTINGS_STORAGE_KEY = 'practicalFormatter_settings_v1';

const DB_NAME = 'practicalFormatterDB';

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
    accentColor: '#4f46e5',
    smartOcrEnabled: true,
  };
}

// This app intentionally saves nothing to disk between visits: no
// localStorage, no IndexedDB. Every session starts from a clean, empty
// workspace so screenshots, names and enrollment numbers are never left
// sitting in browser storage. These functions keep their old signatures
// (so callers don't need to change) but are now pure in-memory no-ops.

export function loadSubmissionMeta(): SubmissionMeta {
  return getDefaultMeta();
}

export function saveSubmissionMeta(_meta: SubmissionMeta): void {
  // Intentionally not persisted — nothing is cached.
}

export function loadLayoutSettings(): LayoutSettings {
  return getDefaultSettings();
}

export function saveLayoutSettings(_settings: LayoutSettings): void {
  // Intentionally not persisted — nothing is cached.
}

export async function loadWorkspaceDraft(): Promise<WorkspaceDraft | null> {
  return null;
}

export async function saveWorkspaceDraft(_draft: WorkspaceDraft): Promise<void> {
  // Intentionally not persisted — nothing is cached.
}

export async function clearWorkspaceDraft(): Promise<void> {
  // Nothing is ever saved, so there's nothing to clear here.
}

/**
 * One-time cleanup for browsers that still have data saved by older
 * versions of this app (before it stopped caching). Wipes the old
 * localStorage keys and deletes the old IndexedDB database outright, so
 * no stale screenshots or details can linger or ever get picked back up.
 */
export function purgeAllLocalCaches(): void {
  try {
    localStorage.removeItem(META_STORAGE_KEY);
    localStorage.removeItem(SETTINGS_STORAGE_KEY);
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions)
  }
  try {
    if (typeof indexedDB !== 'undefined' && indexedDB.deleteDatabase) {
      indexedDB.deleteDatabase(DB_NAME);
    }
  } catch {
    // Ignore — nothing more we can do if IndexedDB is unavailable
  }
}
