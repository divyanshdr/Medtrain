import type {
  DeckMeta,
  ExamRecord,
  Question,
  QuestionProgress,
  StoredQuestion,
} from '../types';

const DB_NAME = 'meddeck-offline-v1';
const DB_VERSION = 2;

interface ImageRecord {
  key: string; // `${deckId}::${normalizedPath}`
  deckId: string;
  path: string;
  basename: string;
  blob: Blob;
  mimeType: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open offline database'));
    };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('decks')) {
        db.createObjectStore('decks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('questions')) {
        const store = db.createObjectStore('questions', { keyPath: 'key' });
        store.createIndex('byDeck', 'deckId', { unique: false });
      }
      if (!db.objectStoreNames.contains('images')) {
        const store = db.createObjectStore('images', { keyPath: 'key' });
        store.createIndex('byDeck', 'deckId', { unique: false });
      }
      if (!db.objectStoreNames.contains('progress')) {
        const store = db.createObjectStore('progress', { keyPath: 'key' });
        store.createIndex('byDeck', 'deckId', { unique: false });
      }
      if (!db.objectStoreNames.contains('examHistory')) {
        const store = db.createObjectStore('examHistory', { keyPath: 'id' });
        store.createIndex('byDeck', 'deckId', { unique: false });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Database write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Database transaction aborted'));
  });
}

export function guessImageMime(rawPath: string): string {
  const clean = rawPath.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

export function ensureImageBlobMime(blob: Blob, rawPath: string): Blob {
  if (blob.type && blob.type.startsWith('image/')) return blob;
  return new Blob([blob], { type: guessImageMime(rawPath) });
}

export function normalizeImageKey(rawPath: string): string {
  let decoded = rawPath.trim().split('?')[0].split('#')[0];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw string if percent-encoding is malformed
  }
  return decoded
    .replace(/\\/g, '/')
    .replace(/^[a-zA-Z]:\//, '')
    .replace(/^(\.\.\/)+/g, '')
    .replace(/^\.?\//, '')
    .replace(/\/+/g, '/')
    .toLowerCase();
}

export function getBasename(rawPath: string): string {
  const normalized = normalizeImageKey(rawPath);
  const parts = normalized.split('/');
  return parts[parts.length - 1] || normalized;
}

export function getImageStem(rawPath: string): string {
  const base = getBasename(rawPath);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}


export const DEFAULT_BANK = 'My bank';
export const bankOf = (deck: DeckMeta): string => deck.bank || DEFAULT_BANK;

export async function listDecks(): Promise<DeckMeta[]> {
  const db = await openDB();
  const tx = db.transaction('decks', 'readonly');
  const decks = await reqToPromise<DeckMeta[]>(tx.objectStore('decks').getAll());
  return decks.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getDeck(deckId: string): Promise<DeckMeta | undefined> {
  const db = await openDB();
  const tx = db.transaction('decks', 'readonly');
  return reqToPromise<DeckMeta | undefined>(tx.objectStore('decks').get(deckId));
}

export async function saveDeckMeta(deck: DeckMeta): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('decks', 'readwrite');
  tx.objectStore('decks').put(deck);
  await txDone(tx);
}

export async function updateDeckDetails(
  deckId: string,
  patch: Partial<Pick<DeckMeta, 'name' | 'subject' | 'chapterSubjects'>>
): Promise<DeckMeta | undefined> {
  const deck = await getDeck(deckId);
  if (!deck) return undefined;
  const updated: DeckMeta = {
    ...deck,
    ...patch,
    updatedAt: Date.now(),
  };
  await saveDeckMeta(updated);
  return updated;
}

export async function setChapterSubject(
  deckId: string,
  chapter: string,
  subject: string
): Promise<DeckMeta | undefined> {
  const deck = await getDeck(deckId);
  if (!deck) return undefined;
  const nextMap: Record<string, string> = { ...(deck.chapterSubjects ?? {}) };
  const clean = subject.trim();
  if (clean) nextMap[chapter] = clean;
  else delete nextMap[chapter];
  const updated: DeckMeta = {
    ...deck,
    chapterSubjects: nextMap,
    updatedAt: Date.now(),
  };
  await saveDeckMeta(updated);
  return updated;
}

export async function saveQuestionsBatch(
  deckId: string,
  questions: Question[],
  onProgress?: (saved: number, total: number) => void,
  startOrder = 0
): Promise<void> {
  const db = await openDB();
  const chunkSize = 250;
  for (let i = 0; i < questions.length; i += chunkSize) {
    const slice = questions.slice(i, i + chunkSize);
    const tx = db.transaction('questions', 'readwrite');
    const store = tx.objectStore('questions');
    slice.forEach((q, offset) => {
      const record: StoredQuestion = {
        ...q,
        key: `${deckId}::${q.id}`,
        deckId,
        order: startOrder + i + offset,
      };
      store.put(record);
    });
    await txDone(tx);
    onProgress?.(Math.min(i + slice.length, questions.length), questions.length);
  }
}

export async function getDeckQuestions(deckId: string): Promise<StoredQuestion[]> {
  const db = await openDB();
  const tx = db.transaction('questions', 'readonly');
  const idx = tx.objectStore('questions').index('byDeck');
  const items = await reqToPromise<StoredQuestion[]>(idx.getAll(deckId));
  return items.sort((a, b) => a.order - b.order);
}

export async function saveImagesBatch(
  deckId: string,
  images: Array<{ path: string; blob: Blob; mimeType?: string }>,
  onProgress?: (saved: number, total: number) => void
): Promise<void> {
  if (images.length === 0) return;
  const db = await openDB();
  const chunkSize = 40;
  for (let i = 0; i < images.length; i += chunkSize) {
    const slice = images.slice(i, i + chunkSize);
    const tx = db.transaction('images', 'readwrite');
    const store = tx.objectStore('images');
    for (const img of slice) {
      const normPath = normalizeImageKey(img.path);
      const basename = getBasename(img.path);
      const rec: ImageRecord = {
        key: `${deckId}::${normPath}`,
        deckId,
        path: normPath,
        basename,
        blob: img.blob,
        mimeType: img.mimeType || img.blob.type || 'image/jpeg',
      };
      store.put(rec);
      if (basename && basename !== normPath) {
        store.put({
          key: `${deckId}::__base__/${basename}`,
          deckId,
          path: `__base__/${basename}`,
          basename,
          blob: img.blob,
          mimeType: rec.mimeType,
        });
      }
    }
    await txDone(tx);
    onProgress?.(Math.min(i + slice.length, images.length), images.length);
  }
}

export async function getImageBlob(deckId: string, rawPath: string): Promise<Blob | null> {
  const db = await openDB();
  const tx = db.transaction('images', 'readonly');
  const store = tx.objectStore('images');
  const norm = normalizeImageKey(rawPath);
  const direct = await reqToPromise<ImageRecord | undefined>(store.get(`${deckId}::${norm}`));
  if (direct?.blob) return ensureImageBlobMime(direct.blob, direct.path || rawPath);

  const base = getBasename(rawPath);
  const byBase = await reqToPromise<ImageRecord | undefined>(
    store.get(`${deckId}::__base__/${base}`)
  );
  if (byBase?.blob) return ensureImageBlobMime(byBase.blob, byBase.basename || rawPath);

  const baseOnly = await reqToPromise<ImageRecord | undefined>(store.get(`${deckId}::${base}`));
  if (baseOnly?.blob) return ensureImageBlobMime(baseOnly.blob, baseOnly.path || rawPath);

  // Fallback: match by extension-insensitive stem or suffix across all keys in this deck
  const stem = getImageStem(rawPath);
  const idx = store.index('byDeck');
  const allKeys = await reqToPromise<IDBValidKey[]>(idx.getAllKeys(deckId));
  const prefix = `${deckId}::`;
  let matchedKey: string | null = null;
  for (const k of allKeys) {
    const keyStr = String(k);
    if (!keyStr.startsWith(prefix)) continue;
    const rel = keyStr.slice(prefix.length);
    if (rel.startsWith('__base__/')) continue;
    if (rel.endsWith(`/${base}`) || rel === base || getImageStem(rel) === stem) {
      matchedKey = keyStr;
      break;
    }
  }
  if (matchedKey) {
    const rec = await reqToPromise<ImageRecord | undefined>(store.get(matchedKey));
    if (rec?.blob) return ensureImageBlobMime(rec.blob, rec.path || rawPath);
  }
  return null;
}

export async function bulkUpdateQuestionSubsections(
  deckId: string,
  questionIds: string[],
  subsection: string
): Promise<void> {
  if (questionIds.length === 0) return;
  const cleanSub = subsection.trim() || undefined;
  const db = await openDB();
  const tx = db.transaction('questions', 'readwrite');
  const store = tx.objectStore('questions');
  for (const qId of questionIds) {
    const key = `${deckId}::${qId}`;
    const existing = await reqToPromise<StoredQuestion | undefined>(store.get(key));
    if (existing) {
      existing.subsection = cleanSub;
      store.put(existing);
    }
  }
  await txDone(tx);
}


export async function updateQuestion(key: string, patch: Partial<Question>): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('questions', 'readwrite');
  const store = tx.objectStore('questions');
  const existing = await reqToPromise<StoredQuestion | undefined>(store.get(key));
  if (existing) store.put({ ...existing, ...patch });
  await txDone(tx);
}

export async function renameBank(from: string, to: string): Promise<void> {
  for (const d of await listDecks()) {
    if (bankOf(d) === from) await saveDeckMeta({ ...d, bank: to });
  }
}

export async function getDeckImageKeys(deckId: string): Promise<Set<string>> {
  const db = await openDB();
  const tx = db.transaction('images', 'readonly');
  const idx = tx.objectStore('images').index('byDeck');
  const all = await reqToPromise<IDBValidKey[]>(idx.getAllKeys(deckId));
  const prefix = `${deckId}::`;
  const result = new Set<string>();
  for (const k of all) {
    const str = String(k);
    if (str.startsWith(prefix)) {
      result.add(str.slice(prefix.length));
    }
  }
  return result;
}

export async function getDeckImagesForExport(
  deckId: string
): Promise<Array<{ path: string; blob: Blob }>> {
  const db = await openDB();
  const tx = db.transaction('images', 'readonly');
  const idx = tx.objectStore('images').index('byDeck');
  const all = await reqToPromise<ImageRecord[]>(idx.getAll(deckId));
  return all
    .filter((rec) => !rec.path.startsWith('__base__/'))
    .map((rec) => ({ path: rec.path, blob: rec.blob }));
}

export async function getDeckProgress(deckId: string): Promise<Map<string, QuestionProgress>> {
  const db = await openDB();
  const tx = db.transaction('progress', 'readonly');
  const idx = tx.objectStore('progress').index('byDeck');
  const items = await reqToPromise<QuestionProgress[]>(idx.getAll(deckId));
  const map = new Map<string, QuestionProgress>();
  for (const item of items) {
    map.set(item.questionId, item);
  }
  return map;
}

export async function saveProgressItem(item: QuestionProgress): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('progress', 'readwrite');
  tx.objectStore('progress').put(item);
  await txDone(tx);
}

export async function saveProgressBatch(items: QuestionProgress[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDB();
  const chunkSize = 250;
  for (let i = 0; i < items.length; i += chunkSize) {
    const tx = db.transaction('progress', 'readwrite');
    const store = tx.objectStore('progress');
    for (const item of items.slice(i, i + chunkSize)) {
      store.put(item);
    }
    await txDone(tx);
  }
}

export async function saveExamRecord(record: ExamRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('examHistory', 'readwrite');
  tx.objectStore('examHistory').put(record);
  await txDone(tx);
}

export async function getDeckExamHistory(deckId: string): Promise<ExamRecord[]> {
  const db = await openDB();
  if (!db.objectStoreNames.contains('examHistory')) return [];
  const tx = db.transaction('examHistory', 'readonly');
  const idx = tx.objectStore('examHistory').index('byDeck');
  const items = await reqToPromise<ExamRecord[]>(idx.getAll(deckId));
  return items.sort((a, b) => b.completedAt - a.completedAt);
}

export async function clearDeckExamHistory(deckId: string): Promise<void> {
  const db = await openDB();
  if (!db.objectStoreNames.contains('examHistory')) return;
  const tx = db.transaction('examHistory', 'readwrite');
  const idx = tx.objectStore('examHistory').index('byDeck');
  const keys = await reqToPromise<IDBValidKey[]>(idx.getAllKeys(deckId));
  const store = tx.objectStore('examHistory');
  for (const k of keys) store.delete(k);
  await txDone(tx);
}

export async function clearDeckProgress(deckId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('progress', 'readwrite');
  const idx = tx.objectStore('progress').index('byDeck');
  const keys = await reqToPromise<IDBValidKey[]>(idx.getAllKeys(deckId));
  const store = tx.objectStore('progress');
  for (const k of keys) store.delete(k);
  await txDone(tx);
}

export async function deleteDeck(deckId: string): Promise<void> {
  const db = await openDB();
  // One transaction with no awaits inside: either everything goes or nothing does
  const tx = db.transaction(['decks', 'questions', 'images', 'progress', 'examHistory'], 'readwrite');
  const done = txDone(tx);
  const ownKeys = IDBKeyRange.bound(`${deckId}::`, `${deckId}::\uffff`);
  for (const name of ['questions', 'images', 'progress']) tx.objectStore(name).delete(ownKeys);
  const history = tx.objectStore('examHistory');
  const cursorReq = history.index('byDeck').openKeyCursor(IDBKeyRange.only(deckId));
  cursorReq.onsuccess = () => {
    const cursor = cursorReq.result;
    if (!cursor) return;
    history.delete(cursor.primaryKey);
    cursor.continue();
  };
  tx.objectStore('decks').delete(deckId);
  await done;
}

export async function getStorageEstimate(): Promise<{ usageBytes: number; quotaBytes: number } | null> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    const est = await navigator.storage.estimate();
    return {
      usageBytes: est.usage ?? 0,
      quotaBytes: est.quota ?? 0,
    };
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
