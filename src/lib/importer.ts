import JSZip from 'jszip';
import type { DeckMeta, ImportProgress, ImportResult, Question, QuestionProgress } from '../types';
import {
  getBasename,
  getDeck,
  getDeckImageKeys,
  getDeckImagesForExport,
  getDeckProgress,
  getDeckQuestions,
  normalizeImageKey,
  saveDeckMeta,
  saveImagesBatch,
  saveProgressBatch,
  saveQuestionsBatch,
} from './db';

const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i;

function guessMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

function cleanDeckName(fileName: string): string {
  return fileName
    .replace(/\.(zip|json)$/i, '')
    .replace(/_[0-9a-f]{6,}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase()) || 'Question Bank';
}

function extractQuestionsArray(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    for (const key of ['questions', 'items', 'data', 'mcqs', 'qbank']) {
      if (Array.isArray(obj[key])) return obj[key] as unknown[];
    }
  }
  throw new Error('Could not find a list of MCQ questions in the JSON file.');
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) return null;
  const mime = match[1] || 'image/jpeg';
  const isBase64 = Boolean(match[2]);
  const payload = match[3] || '';
  if (isBase64) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(payload)], { type: mime });
}

function normalizeImageList(
  raw: unknown,
  questionId: string,
  kind: 'Q' | 'E',
  embedded: Array<{ path: string; blob: Blob; mimeType?: string }>
): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  raw.forEach((entry, idx) => {
    if (typeof entry !== 'string' || !entry.trim()) return;
    const trimmed = entry.trim();
    if (trimmed.startsWith('data:image/')) {
      const blob = dataUrlToBlob(trimmed);
      if (blob) {
        const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
        const virtualPath = `images/${questionId}_${kind}${idx + 1}.${ext}`;
        embedded.push({ path: virtualPath, blob, mimeType: blob.type });
        out.push(virtualPath);
      }
    } else {
      out.push(trimmed);
    }
  });
  return out;
}

function normalizeOptions(raw: unknown): Record<string, string> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const entries: Array<[string, string]> = [];
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (v !== null && v !== undefined) {
        entries.push([k.trim().toUpperCase(), String(v)]);
      }
    }
    return Object.fromEntries(entries);
  }
  if (Array.isArray(raw)) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const obj: Record<string, string> = {};
    raw.forEach((item, i) => {
      if (item !== null && item !== undefined) {
        obj[letters[i] || String(i + 1)] = String(item);
      }
    });
    return obj;
  }
  return {};
}

function normalizeQuestions(
  rawList: unknown[],
  embeddedImages: Array<{ path: string; blob: Blob; mimeType?: string }>
): Question[] {
  const seenIds = new Set<string>();
  const questions: Question[] = [];
  rawList.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const r = raw as Record<string, unknown>;
    const stem = String(r.question ?? r.stem ?? r.prompt ?? '').trim();
    const options = normalizeOptions(r.options ?? r.choices);
    if (!stem && Object.keys(options).length === 0) return;

    let id = String(r.id ?? `Q${idx + 1}`).trim();
    if (seenIds.has(id)) {
      id = `${id}-${idx + 1}`;
    }
    seenIds.add(id);

    const correctRaw = String(r.correct_answer ?? r.answer ?? r.correctOption ?? '').trim().toUpperCase();
    const correctAnswer =
      options[correctRaw] !== undefined
        ? correctRaw
        : correctRaw.charAt(0) && options[correctRaw.charAt(0)] !== undefined
          ? correctRaw.charAt(0)
          : correctRaw;

    const whyRaw =
      r.why_others_are_wrong && typeof r.why_others_are_wrong === 'object'
        ? (r.why_others_are_wrong as Record<string, string | null>)
        : undefined;

    questions.push({
      id,
      chapter: String(r.chapter ?? r.topic ?? r.subject ?? 'General').trim() || 'General',
      number: typeof r.number === 'number' ? r.number : idx + 1,
      pdf_page: typeof r.pdf_page === 'number' ? r.pdf_page : undefined,
      question: stem,
      options,
      correct_answer: correctAnswer,
      correct_answer_text:
        typeof r.correct_answer_text === 'string'
          ? r.correct_answer_text
          : options[correctAnswer],
      explanation: typeof r.explanation === 'string' ? r.explanation : undefined,
      why_others_are_wrong: whyRaw,
      question_images: normalizeImageList(r.question_images ?? r.images, id, 'Q', embeddedImages),
      explanation_images: normalizeImageList(r.explanation_images, id, 'E', embeddedImages),
      notes: Array.isArray(r.notes) ? r.notes.map(String).filter(Boolean) : [],
    });
  });

  if (questions.length === 0) {
    throw new Error('No valid MCQ entries found in the JSON file.');
  }
  return questions;
}

function computeDeckStats(
  questions: Question[],
  availableKeys: Set<string>
): {
  chapters: Array<{ name: string; count: number }>;
  referencedImages: number;
  matchedImages: number;
  missingImages: number;
} {
  const chapterMap = new Map<string, number>();
  const referencedSet = new Set<string>();
  for (const q of questions) {
    chapterMap.set(q.chapter, (chapterMap.get(q.chapter) ?? 0) + 1);
    for (const img of [...q.question_images, ...q.explanation_images]) {
      referencedSet.add(normalizeImageKey(img));
    }
  }
  let matched = 0;
  for (const ref of referencedSet) {
    const base = getBasename(ref);
    if (availableKeys.has(ref) || availableKeys.has(`__base__/${base}`) || availableKeys.has(base)) {
      matched++;
    }
  }
  return {
    chapters: Array.from(chapterMap.entries()).map(([name, count]) => ({ name, count })),
    referencedImages: referencedSet.size,
    matchedImages: matched,
    missingImages: Math.max(0, referencedSet.size - matched),
  };
}

function stripCommonPrefix(path: string): string {
  const norm = path.replace(/\\/g, '/').replace(/^\.?\//, '');
  const idx = norm.toLowerCase().indexOf('/images/');
  if (idx >= 0) return norm.slice(idx + 1);
  return norm;
}

export async function importCompiledFiles(
  fileList: File[] | FileList,
  onProgress?: (p: ImportProgress) => void
): Promise<ImportResult> {
  const files = Array.from(fileList).filter((f) => !f.name.startsWith('.'));
  if (files.length === 0) {
    throw new Error('No files selected.');
  }

  // Case 1: Single ZIP archive containing JSON + optional images
  if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
    return importZipBundle(files[0], onProgress);
  }

  // Check if a zip exists among dropped files
  const zipFile = files.find((f) => f.name.toLowerCase().endsWith('.zip'));
  const jsonFiles = files.filter((f) => f.name.toLowerCase().endsWith('.json'));
  const imageFiles = files.filter((f) => IMAGE_EXT_REGEX.test(f.name));

  if (zipFile && jsonFiles.length === 0) {
    return importZipBundle(zipFile, onProgress);
  }

  if (jsonFiles.length === 0) {
    throw new Error('Include a .json question bank file or a compiled .zip bundle.');
  }

  // Pick largest JSON file (most likely the main question bank)
  const mainJson = [...jsonFiles].sort((a, b) => b.size - a.size)[0];
  onProgress?.({ stage: 'reading', message: `Reading ${mainJson.name}…`, current: 0, total: 1 });
  const text = await mainJson.text();

  const images = imageFiles.map((f) => {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    return {
      path: stripCommonPrefix(rel),
      blob: f,
      mimeType: f.type || guessMime(f.name),
    };
  });

  return finalizeImport({
    deckName: cleanDeckName(mainJson.name),
    sourceFileName: mainJson.name,
    rawJsonText: text,
    images,
    onProgress,
  });
}

async function importZipBundle(
  zipFile: File,
  onProgress?: (p: ImportProgress) => void
): Promise<ImportResult> {
  onProgress?.({ stage: 'reading', message: `Opening ${zipFile.name}…`, current: 0, total: 1 });
  const zip = await JSZip.loadAsync(zipFile);

  const jsonEntries: JSZip.JSZipObject[] = [];
  const imageEntries: JSZip.JSZipObject[] = [];

  zip.forEach((relPath, entry) => {
    if (entry.dir) return;
    if (relPath.includes('__MACOSX/') || relPath.split('/').pop()?.startsWith('.')) return;
    if (relPath.toLowerCase().endsWith('.json')) {
      jsonEntries.push(entry);
    } else if (IMAGE_EXT_REGEX.test(relPath)) {
      imageEntries.push(entry);
    }
  });

  if (jsonEntries.length === 0) {
    throw new Error('No .json question bank was found inside this ZIP bundle.');
  }

  // Read JSON candidates and pick the largest non-manifest one
  let chosenEntry = jsonEntries[0];
  let bestText = '';
  for (const entry of jsonEntries) {
    const text = await entry.async('string');
    if (text.length > bestText.length) {
      bestText = text;
      chosenEntry = entry;
    }
  }

  const images: Array<{ path: string; blob: Blob; mimeType?: string }> = [];
  for (let i = 0; i < imageEntries.length; i++) {
    const entry = imageEntries[i];
    onProgress?.({
      stage: 'reading',
      message: `Extracting images (${i + 1} / ${imageEntries.length})…`,
      current: i + 1,
      total: imageEntries.length,
    });
    const rawBlob = await entry.async('blob');
    const mimeType = guessMime(entry.name);
    const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mimeType });
    images.push({
      path: stripCommonPrefix(entry.name),
      blob: typedBlob,
      mimeType,
    });
  }

  const deckName = cleanDeckName(
    zipFile.name || chosenEntry.name.split('/').pop() || 'Question Bank'
  );

  return finalizeImport({
    deckName,
    sourceFileName: zipFile.name,
    rawJsonText: bestText,
    images,
    onProgress,
  });
}

async function finalizeImport({
  deckName,
  sourceFileName,
  rawJsonText,
  images,
  onProgress,
  explicitId,
}: {
  deckName: string;
  sourceFileName: string;
  rawJsonText: string;
  images: Array<{ path: string; blob: Blob; mimeType?: string }>;
  onProgress?: (p: ImportProgress) => void;
  explicitId?: string;
}): Promise<ImportResult> {
  onProgress?.({ stage: 'parsing', message: 'Parsing questions and chapters…', current: 0, total: 1 });
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    throw new Error('The JSON file could not be parsed. Please check its formatting.');
  }

  const rawList = extractQuestionsArray(parsed);
  const embeddedImages: Array<{ path: string; blob: Blob; mimeType?: string }> = [];
  const questions = normalizeQuestions(rawList, embeddedImages);
  const allImages = [...images, ...embeddedImages];

  const deckId = explicitId || `deck-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  onProgress?.({
    stage: 'saving_questions',
    message: `Saving ${questions.length.toLocaleString()} questions for offline use…`,
    current: 0,
    total: questions.length,
  });

  await saveQuestionsBatch(deckId, questions, (saved, total) => {
    onProgress?.({
      stage: 'saving_questions',
      message: `Saving questions (${saved.toLocaleString()} / ${total.toLocaleString()})…`,
      current: saved,
      total,
    });
  });

  if (allImages.length > 0) {
    onProgress?.({
      stage: 'saving_images',
      message: `Saving ${allImages.length.toLocaleString()} images offline…`,
      current: 0,
      total: allImages.length,
    });
    await saveImagesBatch(deckId, allImages, (saved, total) => {
      onProgress?.({
        stage: 'saving_images',
        message: `Saving images (${saved.toLocaleString()} / ${total.toLocaleString()})…`,
        current: saved,
        total,
      });
    });
  }

  const availableKeys = await getDeckImageKeys(deckId);
  const stats = computeDeckStats(questions, availableKeys);
  const now = Date.now();
  const deck: DeckMeta = {
    id: deckId,
    name: deckName,
    createdAt: now,
    updatedAt: now,
    questionCount: questions.length,
    chapterCount: stats.chapters.length,
    chapters: stats.chapters,
    imageCount: allImages.length,
    referencedImageCount: stats.referencedImages,
    sourceFileName,
  };

  await saveDeckMeta(deck);
  onProgress?.({ stage: 'done', message: 'Saved and ready offline.', current: 1, total: 1 });

  return {
    deck,
    matchedImages: stats.matchedImages,
    missingImages: stats.missingImages,
    totalImagesSaved: allImages.length,
  };
}

export async function attachImagesToDeck(
  deckId: string,
  fileList: File[] | FileList,
  onProgress?: (p: ImportProgress) => void
): Promise<ImportResult> {
  const deck = await getDeck(deckId);
  if (!deck) throw new Error('Deck not found.');

  const files = Array.from(fileList).filter((f) => !f.name.startsWith('.'));
  const images: Array<{ path: string; blob: Blob; mimeType?: string }> = [];

  for (const f of files) {
    if (f.name.toLowerCase().endsWith('.zip')) {
      onProgress?.({ stage: 'reading', message: `Opening ${f.name}…`, current: 0, total: 1 });
      const zip = await JSZip.loadAsync(f);
      const entries: JSZip.JSZipObject[] = [];
      zip.forEach((rel, entry) => {
        if (!entry.dir && !rel.includes('__MACOSX/') && IMAGE_EXT_REGEX.test(rel)) {
          entries.push(entry);
        }
      });
      for (let i = 0; i < entries.length; i++) {
        onProgress?.({
          stage: 'reading',
          message: `Extracting images (${i + 1} / ${entries.length})…`,
          current: i + 1,
          total: entries.length,
        });
        const rawBlob = await entries[i].async('blob');
        const mimeType = guessMime(entries[i].name);
        images.push({
          path: stripCommonPrefix(entries[i].name),
          blob: rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mimeType }),
          mimeType,
        });
      }
    } else if (IMAGE_EXT_REGEX.test(f.name)) {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      images.push({
        path: stripCommonPrefix(rel),
        blob: f,
        mimeType: f.type || guessMime(f.name),
      });
    }
  }

  if (images.length === 0) {
    throw new Error('No image files (.jpg, .png, .webp, .gif) were found.');
  }

  await saveImagesBatch(deckId, images, (saved, total) => {
    onProgress?.({
      stage: 'saving_images',
      message: `Saving images (${saved.toLocaleString()} / ${total.toLocaleString()})…`,
      current: saved,
      total,
    });
  });

  const questions = await getDeckQuestions(deckId);
  const availableKeys = await getDeckImageKeys(deckId);
  const stats = computeDeckStats(questions, availableKeys);
  const uniqueImageCount = Array.from(availableKeys).filter((k) => !k.startsWith('__base__/')).length;

  const updated: DeckMeta = {
    ...deck,
    updatedAt: Date.now(),
    imageCount: uniqueImageCount,
    referencedImageCount: stats.referencedImages,
  };
  await saveDeckMeta(updated);

  onProgress?.({ stage: 'done', message: `Attached ${images.length.toLocaleString()} images.`, current: 1, total: 1 });
  return {
    deck: updated,
    matchedImages: stats.matchedImages,
    missingImages: stats.missingImages,
    totalImagesSaved: images.length,
  };
}

export async function loadBundledSurgerySample(
  onProgress?: (p: ImportProgress) => void
): Promise<ImportResult> {
  onProgress?.({ stage: 'reading', message: 'Loading Surgery QBank sample…', current: 0, total: 1 });
  const res = await fetch('/assets/aistudio/Surgery_qbank_57e1ed54.json');
  if (!res.ok) {
    throw new Error('Unable to load the bundled Surgery sample file.');
  }
  const text = await res.text();
  return finalizeImport({
    deckName: 'Surgery QBank',
    sourceFileName: 'Surgery_qbank.json',
    rawJsonText: text,
    images: [],
    onProgress,
    explicitId: 'sample-surgery-qbank',
  });
}

export async function exportProgressBackup(deck: DeckMeta): Promise<void> {
  const progressMap = await getDeckProgress(deck.id);
  const payload = {
    app: 'MedDeck Offline',
    version: 1,
    deckId: deck.id,
    deckName: deck.name,
    exportedAt: new Date().toISOString(),
    progress: Array.from(progressMap.values()),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `${deck.name.toLowerCase().replace(/\s+/g, '_')}_progress.json`);
}

export async function importProgressBackup(deckId: string, file: File): Promise<number> {
  const text = await file.text();
  const parsed = JSON.parse(text) as { progress?: Partial<QuestionProgress>[] };
  if (!parsed || !Array.isArray(parsed.progress)) {
    throw new Error('This file does not look like a MedDeck progress backup.');
  }
  const items: QuestionProgress[] = parsed.progress
    .filter((p) => typeof p.questionId === 'string')
    .map((p) => ({
      key: `${deckId}::${p.questionId}`,
      deckId,
      questionId: p.questionId!,
      selectedOption: p.selectedOption,
      isCorrect: p.isCorrect,
      attempts: p.attempts ?? (p.selectedOption ? 1 : 0),
      flagged: Boolean(p.flagged),
      note: p.note ?? '',
      answeredAt: p.answeredAt,
      updatedAt: p.updatedAt ?? Date.now(),
    }));
  await saveProgressBatch(items);
  return items.length;
}

export async function exportCompiledZip(
  deck: DeckMeta,
  onProgress?: (message: string) => void
): Promise<void> {
  onProgress?.('Preparing questions…');
  const questions = await getDeckQuestions(deck.id);
  const cleanQuestions: Question[] = questions.map((q) => ({
    id: q.id,
    chapter: q.chapter,
    number: q.number,
    pdf_page: q.pdf_page,
    question: q.question,
    options: q.options,
    correct_answer: q.correct_answer,
    correct_answer_text: q.correct_answer_text,
    explanation: q.explanation,
    why_others_are_wrong: q.why_others_are_wrong,
    question_images: q.question_images,
    explanation_images: q.explanation_images,
    notes: q.notes,
  }));

  const zip = new JSZip();
  zip.file(`${deck.name.toLowerCase().replace(/\s+/g, '_')}.json`, JSON.stringify(cleanQuestions, null, 2));

  const images = await getDeckImagesForExport(deck.id);
  images.forEach((img) => {
    zip.file(img.path, img.blob);
  });

  onProgress?.('Compressing bundle…');
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${deck.name.toLowerCase().replace(/\s+/g, '_')}_bundle.zip`);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
