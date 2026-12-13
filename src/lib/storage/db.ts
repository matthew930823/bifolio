import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_READER_SETTINGS,
  type AnnotationRecord,
  type GlossaryEntry,
  type PaperRecord,
  type ReaderSettings,
  type TargetLanguage,
  type TranslationCacheRecord,
} from '@/types';

const DB_NAME = 'bifolio-db';
const DB_VERSION = 1;
const SETTINGS_STORAGE_KEY = 'bifolio:reader-settings:v1';

interface BifolioDBSchema extends DBSchema {
  papers: {
    key: string;
    value: PaperRecord;
    indexes: { 'by-last-opened': number };
  };
  pdfBlobs: {
    key: string;
    value: { paperId: string; buffer: ArrayBuffer };
  };
  translations: {
    key: string;
    value: TranslationCacheRecord;
    indexes: { 'by-paper': string; 'by-paper-page': [string, number] };
  };
  annotations: {
    key: string;
    value: AnnotationRecord;
    indexes: { 'by-paper': string };
  };
  glossary: {
    key: string;
    value: GlossaryEntry;
  };
}

let dbPromise: Promise<IDBPDatabase<BifolioDBSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<BifolioDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<BifolioDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('papers')) {
          const store = db.createObjectStore('papers', { keyPath: 'id' });
          store.createIndex('by-last-opened', 'lastOpenedAt');
        }
        if (!db.objectStoreNames.contains('pdfBlobs')) {
          db.createObjectStore('pdfBlobs', { keyPath: 'paperId' });
        }
        if (!db.objectStoreNames.contains('translations')) {
          const store = db.createObjectStore('translations', { keyPath: 'cacheKey' });
          store.createIndex('by-paper', 'paperId');
          store.createIndex('by-paper-page', ['paperId', 'pageNumber']);
        }
        if (!db.objectStoreNames.contains('annotations')) {
          const store = db.createObjectStore('annotations', { keyPath: 'id' });
          store.createIndex('by-paper', 'paperId');
        }
        if (!db.objectStoreNames.contains('glossary')) {
          db.createObjectStore('glossary', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

// ---------------------------------------------------------------------------
// Settings (localStorage)
// ---------------------------------------------------------------------------

export function loadSettings(): ReaderSettings {
  if (typeof window === 'undefined') return DEFAULT_READER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_READER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    return {
      ...DEFAULT_READER_SETTINGS,
      ...parsed,
      apiKeys: { ...DEFAULT_READER_SETTINGS.apiKeys, ...(parsed.apiKeys ?? {}) },
      models: { ...DEFAULT_READER_SETTINGS.models, ...(parsed.models ?? {}) },
      baseUrls: { ...DEFAULT_READER_SETTINGS.baseUrls, ...(parsed.baseUrls ?? {}) },
    };
  } catch {
    return DEFAULT_READER_SETTINGS;
  }
}

export function saveSettings(settings: ReaderSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

// ---------------------------------------------------------------------------
// Papers & PDF Blobs
// ---------------------------------------------------------------------------

export async function listPapers(): Promise<PaperRecord[]> {
  const db = await getDb();
  const all = await db.getAll('papers');
  return all.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function getPaper(paperId: string): Promise<PaperRecord | undefined> {
  const db = await getDb();
  return db.get('papers', paperId);
}

export async function savePaperWithBlob(
  paper: PaperRecord,
  buffer: ArrayBuffer
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['papers', 'pdfBlobs'], 'readwrite');
  await tx.objectStore('papers').put(paper);
  await tx.objectStore('pdfBlobs').put({ paperId: paper.id, buffer });
  await tx.done;
}

export async function updatePaperMeta(
  paperId: string,
  patch: Partial<PaperRecord>
): Promise<void> {
  const db = await getDb();
  const existing = await db.get('papers', paperId);
  if (!existing) return;
  await db.put('papers', { ...existing, ...patch });
}

export async function getPaperBlob(paperId: string): Promise<ArrayBuffer | undefined> {
  const db = await getDb();
  const row = await db.get('pdfBlobs', paperId);
  return row?.buffer;
}

export async function deletePaper(paperId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['papers', 'pdfBlobs', 'translations', 'annotations'], 'readwrite');
  await tx.objectStore('papers').delete(paperId);
  await tx.objectStore('pdfBlobs').delete(paperId);

  // Clean associated translations
  const transIdx = tx.objectStore('translations').index('by-paper');
  let cursor = await transIdx.openCursor(paperId);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }

  // Clean associated annotations
  const annIdx = tx.objectStore('annotations').index('by-paper');
  let annCursor = await annIdx.openCursor(paperId);
  while (annCursor) {
    await annCursor.delete();
    annCursor = await annCursor.continue();
  }

  await tx.done;
}

// ---------------------------------------------------------------------------
// Translation Cache
// ---------------------------------------------------------------------------

export function buildTranslationCacheKey(params: {
  paperId: string;
  pageNumber: number;
  blockId: string;
  targetLang: TargetLanguage;
  providerSignature: string;
  glossaryHash: string;
}): string {
  return [
    params.paperId,
    `p${params.pageNumber}`,
    params.blockId,
    params.targetLang,
    params.providerSignature,
    params.glossaryHash,
  ].join('::');
}

export async function getCachedTranslationsForPage(
  paperId: string,
  pageNumber: number,
  targetLang: TargetLanguage,
  providerSignature: string,
  glossaryHash: string
): Promise<Map<string, string>> {
  const db = await getDb();
  const rows = await db.getAllFromIndex('translations', 'by-paper-page', [paperId, pageNumber]);
  const map = new Map<string, string>();
  for (const row of rows) {
    if (
      row.targetLang === targetLang &&
      row.providerSignature === providerSignature &&
      row.glossaryHash === glossaryHash
    ) {
      map.set(row.blockId, row.translatedText);
    }
  }
  return map;
}

export async function saveCachedTranslations(records: TranslationCacheRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('translations', 'readwrite');
  for (const rec of records) {
    await tx.store.put(rec);
  }
  await tx.done;
}

export async function clearPaperTranslations(paperId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('translations', 'readwrite');
  const idx = tx.store.index('by-paper');
  let cursor = await idx.openCursor(paperId);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  await tx.done;
}

// ---------------------------------------------------------------------------
// Annotations (Highlights & Notes)
// ---------------------------------------------------------------------------

export async function listAnnotations(paperId: string): Promise<AnnotationRecord[]> {
  const db = await getDb();
  const rows = await db.getAllFromIndex('annotations', 'by-paper', paperId);
  return rows.sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt);
}

export async function saveAnnotation(record: AnnotationRecord): Promise<void> {
  const db = await getDb();
  await db.put('annotations', record);
}

export async function deleteAnnotation(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('annotations', id);
}

// ---------------------------------------------------------------------------
// Glossary
// ---------------------------------------------------------------------------

export async function listGlossary(): Promise<GlossaryEntry[]> {
  const db = await getDb();
  const rows = await db.getAll('glossary');
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveGlossaryEntry(entry: GlossaryEntry): Promise<void> {
  const db = await getDb();
  await db.put('glossary', entry);
}

export async function deleteGlossaryEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('glossary', id);
}
