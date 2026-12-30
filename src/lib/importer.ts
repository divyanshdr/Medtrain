import JSZip from 'jszip';
import type {
  DeckMeta,
  ImportDiagnostics,
  ImportProgress,
  ImportResult,
  Question,
  QuestionProgress,
} from '../types';
import {
  listDecks,
  bankOf,
  getBasename,
  getDeck,
  getDeckImageKeys,
  getDeckImagesForExport,
  getDeckProgress,
  getDeckQuestions,
  getImageStem,
  normalizeImageKey,
  saveDeckMeta,
  saveImagesBatch,
  saveProgressBatch,
  saveQuestionsBatch,
} from './db';

const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i;
const META_FILENAME_REGEX = /(^|\/)(manifest|meta|metadata|package|tsconfig|config|settings|summary|readme|schema)\.json$/i;
const QUESTION_ARRAY_KEYS = [
  'questions',
  'items',
  'data',
  'mcqs',
  'mcq',
  'qbank',
  'quiz',
  'results',
  'records',
  'list',
  'cards',
  'entries',
  'bank',
  'problems',
];
const CONTAINER_ARRAY_KEYS = [
  'chapters',
  'sections',
  'topics',
  'modules',
  'pages',
  'batches',
  'banks',
  'subjects',
  'units',
  'decks',
  'groups',
  'sets',
  'parts',
];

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
  return (
    fileName
      .replace(/\.(zip|json|jsonl|ndjson)$/i, '')
      .replace(/_[0-9a-f]{6,}$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase()) || 'Question Bank'
  );
}

function cleanChapterFromPath(relPath: string): string {
  const base = relPath.split('/').pop() || relPath;
  const cleaned = cleanDeckName(base)
    .replace(/\b(questions|mcqs|qbank|part|batch|compiled|final|all|data)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'General';
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

/**
 * Safely parses standard JSON, JSON with trailing commas, JSONL/NDJSON,
 * or multiple concatenated JSON arrays/objects.
 */
function parseFlexibleJson(rawText: string): unknown[] {
  const trimmed = stripBom(rawText).trim();
  if (!trimmed) return [];

  // 1. Standard JSON parse
  try {
    return [JSON.parse(trimmed)];
  } catch {
    // continue to fallbacks
  }

  // 2. Trailing comma sanitization (common in hand-compiled/exported MCQ files)
  try {
    const noTrailingCommas = trimmed.replace(/,\s*([}\]])/g, '$1');
    return [JSON.parse(noTrailingCommas)];
  } catch {
    // continue
  }

  // 3. JSONL / NDJSON (one JSON object per line)
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    const parsedLines: unknown[] = [];
    let okLines = 0;
    for (const line of lines) {
      try {
        parsedLines.push(JSON.parse(line.replace(/,$/, '')));
        okLines++;
      } catch {
        // skip non-JSON line
      }
    }
    if (okLines > 0 && okLines >= Math.floor(lines.length * 0.5)) {
      return parsedLines;
    }
  }

  throw new Error('Could not parse JSON format (invalid syntax or corrupted file).');
}

function looksLikeQuestionObject(obj: Record<string, unknown>): boolean {
  const hasStem =
    typeof obj.question === 'string' ||
    typeof obj.stem === 'string' ||
    typeof obj.prompt === 'string' ||
    typeof obj.question_text === 'string' ||
    typeof obj.stem_text === 'string' ||
    typeof obj.clinical_vignette === 'string' ||
    typeof obj.vignette === 'string' ||
    typeof obj.statement === 'string' ||
    typeof obj.problem === 'string' ||
    typeof obj.q === 'string' ||
    (typeof obj.text === 'string' && (obj.options !== undefined || obj.choices !== undefined || obj.answer !== undefined));

  const hasOptions =
    obj.options !== undefined ||
    obj.choices !== undefined ||
    obj.answers !== undefined ||
    obj.answer_choices !== undefined ||
    obj.alts !== undefined ||
    obj.option_a !== undefined ||
    obj.opt_a !== undefined ||
    obj.choice_a !== undefined ||
    (typeof obj.A === 'string' && typeof obj.B === 'string');

  const hasAnswer =
    obj.correct_answer !== undefined ||
    obj.answer !== undefined ||
    obj.correctOption !== undefined ||
    obj.correct_option !== undefined ||
    obj.correct !== undefined ||
    obj.ans !== undefined ||
    obj.key !== undefined;

  const hasImages =
    Array.isArray(obj.question_images) ||
    Array.isArray(obj.images) ||
    typeof obj.image === 'string' ||
    typeof obj.question_image === 'string';

  if (hasStem && (hasOptions || hasAnswer || hasImages)) return true;
  if (hasOptions && hasAnswer) return true;
  if (hasOptions && hasImages) return true;
  return false;
}

interface RawExtractedEntry {
  raw: Record<string, unknown>;
  inheritedChapter?: string;
  sourceFile: string;
}

/**
 * Recursively walks any JSON tree (flat array, nested chapters/sections/topics/pages,
 * or chapter-keyed dictionaries) so zero MCQs are ever silently dropped.
 */
function collectRawQuestions(
  node: unknown,
  sourceFile: string,
  inheritedChapter: string | undefined,
  out: RawExtractedEntry[],
  depth = 0
): void {
  if (depth > 8 || node === null || node === undefined) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const obj = item as Record<string, unknown>;
        if (looksLikeQuestionObject(obj)) {
          out.push({ raw: obj, inheritedChapter, sourceFile });
        } else {
          // Container item (e.g., a chapter object inside chapters[])
          const label = extractContainerLabel(obj) ?? inheritedChapter;
          collectRawQuestions(obj, sourceFile, label, out, depth + 1);
        }
      } else if (Array.isArray(item)) {
        collectRawQuestions(item, sourceFile, inheritedChapter, out, depth + 1);
      }
    }
    return;
  }

  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if (looksLikeQuestionObject(obj)) {
      out.push({ raw: obj, inheritedChapter, sourceFile });
      return;
    }

    const ownLabel = extractContainerLabel(obj) ?? inheritedChapter;

    // Prioritize known question list keys first
    let foundKnown = false;
    for (const key of QUESTION_ARRAY_KEYS) {
      if (key in obj && Array.isArray(obj[key])) {
        foundKnown = true;
        collectRawQuestions(obj[key], sourceFile, ownLabel, out, depth + 1);
      }
    }

    // Also inspect container array keys (chapters, sections, topics, etc.)
    for (const key of CONTAINER_ARRAY_KEYS) {
      if (key in obj && obj[key] !== undefined) {
        foundKnown = true;
        collectRawQuestions(obj[key], sourceFile, ownLabel, out, depth + 1);
      }
    }

    // If nothing matched known keys, treat object keys as potential chapter names / nested groups
    if (!foundKnown) {
      for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object') {
          const isNumericOrGeneric =
            /^\d+$/.test(k) ||
            ['meta', 'metadata', 'info', 'header', 'config', 'stats', 'summary'].includes(
              k.toLowerCase()
            );
          if (['meta', 'metadata', 'config', 'stats', 'summary'].includes(k.toLowerCase())) {
            continue;
          }
          const nextChapter = isNumericOrGeneric ? ownLabel : k.replace(/[_-]+/g, ' ').trim();
          collectRawQuestions(v, sourceFile, nextChapter || ownLabel, out, depth + 1);
        }
      }
    }
  }
}

function extractContainerLabel(obj: Record<string, unknown>): string | undefined {
  for (const key of ['chapter', 'chapter_name', 'topic', 'subject', 'section', 'title', 'name', 'module', 'unit']) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim() && val.trim().length < 120) {
      return val.trim();
    }
  }
  return undefined;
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
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' && raw.trim() ? [raw] : [];
  const out: string[] = [];
  list.forEach((entry, idx) => {
    const candidate =
      typeof entry === 'string'
        ? entry.trim()
        : entry && typeof entry === 'object'
          ? String(
              (entry as Record<string, unknown>).path ??
                (entry as Record<string, unknown>).src ??
                (entry as Record<string, unknown>).file ??
                (entry as Record<string, unknown>).url ??
                ''
            ).trim()
          : '';
    if (!candidate) return;
    if (candidate.startsWith('data:image/')) {
      const blob = dataUrlToBlob(candidate);
      if (blob) {
        const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
        const virtualPath = `images/${questionId}_${kind}${idx + 1}.${ext}`;
        embedded.push({ path: virtualPath, blob, mimeType: blob.type });
        out.push(virtualPath);
      }
    } else {
      out.push(candidate);
    }
  });
  return out;
}

function normalizeOptions(rawObj: Record<string, unknown>): Record<string, string> {
  const rawOptions =
    rawObj.options ?? rawObj.choices ?? rawObj.answers ?? rawObj.answer_choices ?? rawObj.alts;

  if (rawOptions && typeof rawOptions === 'object' && !Array.isArray(rawOptions)) {
    const entries: Array<[string, string]> = [];
    for (const [k, v] of Object.entries(rawOptions as Record<string, unknown>)) {
      if (v === null || v === undefined) continue;
      const cleanKey = k.trim().replace(/^option[_\s-]*/i, '').replace(/[.):]+$/, '').toUpperCase();
      const valText =
        typeof v === 'string'
          ? v
          : typeof v === 'object'
            ? String(
                (v as Record<string, unknown>).text ??
                  (v as Record<string, unknown>).value ??
                  (v as Record<string, unknown>).label ??
                  JSON.stringify(v)
              )
            : String(v);
      entries.push([cleanKey || k.trim().toUpperCase(), valText]);
    }
    if (entries.length > 0) return Object.fromEntries(entries);
  }

  if (Array.isArray(rawOptions)) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const obj: Record<string, string> = {};
    rawOptions.forEach((item, i) => {
      if (item === null || item === undefined) return;
      if (typeof item === 'object' && !Array.isArray(item)) {
        const rec = item as Record<string, unknown>;
        const k = String(rec.key ?? rec.label ?? rec.id ?? letters[i] ?? i + 1)
          .trim()
          .replace(/[.):]+$/, '')
          .toUpperCase();
        const v = String(rec.text ?? rec.value ?? rec.option ?? rec.choice ?? '');
        if (k) obj[k] = v;
      } else {
        obj[letters[i] || String(i + 1)] = String(item);
      }
    });
    if (Object.keys(obj).length > 0) return obj;
  }

  // Fallback: flat keys like option_a, opt_a, choice_a, or A/B/C/D directly on the question object
  const flatLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const flatObj: Record<string, string> = {};
  for (const letter of flatLetters) {
    const lower = letter.toLowerCase();
    for (const candidate of [
      `option_${lower}`,
      `option_${letter}`,
      `opt_${lower}`,
      `opt${lower}`,
      `choice_${lower}`,
      `choice_${letter}`,
      letter,
    ]) {
      const val = rawObj[candidate];
      if (typeof val === 'string' && val.trim()) {
        flatObj[letter] = val.trim();
        break;
      }
    }
  }
  return flatObj;
}

function resolveCorrectAnswer(
  rawCorrect: unknown,
  options: Record<string, string>
): string {
  const keys = Object.keys(options);
  if (rawCorrect === undefined || rawCorrect === null) return '';

  // Numeric index (0-based or 1-based)
  if (typeof rawCorrect === 'number' && Number.isInteger(rawCorrect)) {
    if (keys[rawCorrect]) return keys[rawCorrect];
    if (rawCorrect >= 1 && keys[rawCorrect - 1]) return keys[rawCorrect - 1];
    return String(rawCorrect);
  }

  const text = String(rawCorrect).trim();
  if (!text) return '';

  const upper = text.toUpperCase();
  if (options[upper] !== undefined) return upper;

  // Patterns like "Option B", "(B)", "B.", "Answer: C", "b)"
  const letterMatch = /(?:OPTION|ANSWER|ANS)?\s*\(?([A-F])\)?[.):\s-]*$/i.exec(text) ??
    /^\(?([A-F])\)?[.):\s]/i.exec(text);
  if (letterMatch) {
    const k = letterMatch[1].toUpperCase();
    if (options[k] !== undefined) return k;
  }

  // Exact numeric string
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    if (keys[n]) return keys[n];
    if (n >= 1 && keys[n - 1]) return keys[n - 1];
  }

  // Match option text directly
  const normTarget = text.toLowerCase().replace(/\s+/g, ' ');
  for (const [k, v] of Object.entries(options)) {
    if (v.trim().toLowerCase().replace(/\s+/g, ' ') === normTarget) {
      return k;
    }
  }

  return upper.charAt(0) && options[upper.charAt(0)] !== undefined ? upper.charAt(0) : upper;
}

function extractStemText(r: Record<string, unknown>): string {
  for (const k of [
    'question',
    'stem',
    'prompt',
    'question_text',
    'stem_text',
    'clinical_vignette',
    'vignette',
    'statement',
    'problem',
    'q',
    'text',
    'body',
  ]) {
    const val = r[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return '';
}

function normalizeFingerprint(stem: string, options: Record<string, string>, images: string[]): string {
  const stemKey = stem.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const optKey = Object.values(options)
    .slice(0, 4)
    .map((v) => v.toLowerCase().replace(/[^a-z0-9]+/g, ''))
    .join('|');
  const imgKey = images.length > 0 ? getBasename(images[0]) : '';
  return `${stemKey}::${optKey}::${imgKey}`;
}

function normalizeRawEntries(
  rawEntries: RawExtractedEntry[],
  embeddedImages: Array<{ path: string; blob: Blob; mimeType?: string }>,
  existingIds: Set<string>,
  existingFingerprints: Set<string>
): {
  questions: Question[];
  duplicatesMerged: number;
  skippedCount: number;
  skippedReasons: string[];
} {
  const seenIds = new Set<string>(existingIds);
  const seenFingerprints = new Set<string>(existingFingerprints);
  const questions: Question[] = [];
  let duplicatesMerged = 0;
  let skippedCount = 0;
  const skippedReasonCounts = new Map<string, number>();

  const recordSkip = (reason: string) => {
    skippedCount++;
    skippedReasonCounts.set(reason, (skippedReasonCounts.get(reason) ?? 0) + 1);
  };

  rawEntries.forEach(({ raw: r, inheritedChapter, sourceFile }, idx) => {
    const stem = extractStemText(r);
    const options = normalizeOptions(r);
    const rawQImages = [
      r.question_images,
      r.images,
      r.question_image,
      r.image,
      r.question_figures,
      r.figures,
      r.img,
      r.imgs,
      r.image_url,
      r.image_urls,
      r.image_path,
      r.image_paths,
      r.media,
      r.diagrams,
      r.picture,
    ].flatMap((v) => (Array.isArray(v) ? v : v !== undefined && v !== null ? [v] : []));
    const rawEImages = [
      r.explanation_images,
      r.explanationImages,
      r.explanation_image,
      r.solution_images,
      r.explanation_figures,
      r.ans_images,
      r.answer_images,
    ].flatMap((v) => (Array.isArray(v) ? v : v !== undefined && v !== null ? [v] : []));

    const provisionalId = String(r.id ?? r.qid ?? r.question_id ?? `Q${idx + 1}`).trim() || `Q${idx + 1}`;
    const qImages = Array.from(new Set(normalizeImageList(rawQImages, provisionalId, 'Q', embeddedImages)));
    const eImages = Array.from(new Set(normalizeImageList(rawEImages, provisionalId, 'E', embeddedImages)));

    if (!stem && Object.keys(options).length === 0 && qImages.length === 0) {
      recordSkip('Missing stem, options, and image');
      return;
    }

    // Deduplicate only true identical questions (e.g., when a ZIP has both a combined JSON and chapter JSONs)
    const fp = normalizeFingerprint(stem, options, qImages);
    if (fp !== '::::' && seenFingerprints.has(fp)) {
      duplicatesMerged++;
      return;
    }
    if (fp !== '::::') {
      seenFingerprints.add(fp);
    }

    let id = provisionalId;
    if (seenIds.has(id)) {
      let suffix = idx + 1;
      while (seenIds.has(`${provisionalId}-${suffix}`)) {
        suffix++;
      }
      id = `${provisionalId}-${suffix}`;
    }
    seenIds.add(id);

    const correctAnswer = resolveCorrectAnswer(
      r.correct_answer ??
        r.answer ??
        r.correctOption ??
        r.correct_option ??
        r.correct ??
        r.ans ??
        r.key,
      options
    );

    const whyRaw =
      r.why_others_are_wrong && typeof r.why_others_are_wrong === 'object'
        ? (r.why_others_are_wrong as Record<string, string | null>)
        : r.option_explanations && typeof r.option_explanations === 'object'
          ? (r.option_explanations as Record<string, string | null>)
          : undefined;

    const chapterCandidate =
      (typeof r.chapter === 'string' && r.chapter.trim()) ||
      (typeof r.chapter_name === 'string' && r.chapter_name.trim()) ||
      (typeof r.topic === 'string' && r.topic.trim()) ||
      (typeof r.subject === 'string' && r.subject.trim()) ||
      (typeof r.section === 'string' && r.section.trim()) ||
      inheritedChapter ||
      cleanChapterFromPath(sourceFile);

    const subsectionCandidate =
      (typeof r.subsection === 'string' && r.subsection.trim()) ||
      (typeof r.sub_section === 'string' && r.sub_section.trim()) ||
      (typeof r.subchapter === 'string' && r.subchapter.trim()) ||
      (typeof r.sub_chapter === 'string' && r.sub_chapter.trim()) ||
      (typeof r.subtopic === 'string' && r.subtopic.trim()) ||
      (typeof r.sub_topic === 'string' && r.sub_topic.trim()) ||
      (typeof r.category === 'string' && r.category.trim()) ||
      undefined;

    const explanationRaw = r.explanation ?? r.rationale ?? r.solution ?? r.discussion;
    const numVal =
      typeof r.number === 'number'
        ? r.number
        : typeof r.number === 'string' && /^\d+$/.test(r.number.trim())
          ? Number(r.number.trim())
          : idx + 1;

    questions.push({
      id,
      chapter: chapterCandidate.trim() || 'General',
      subsection: subsectionCandidate,
      number: numVal,
      pdf_page:
        typeof r.pdf_page === 'number'
          ? r.pdf_page
          : typeof r.page === 'number'
            ? r.page
            : undefined,
      question: stem || 'Refer to the attached image and select the best answer.',
      options,
      correct_answer: correctAnswer,
      correct_answer_text:
        typeof r.correct_answer_text === 'string'
          ? r.correct_answer_text
          : options[correctAnswer],
      explanation: typeof explanationRaw === 'string' ? explanationRaw : undefined,
      why_others_are_wrong: whyRaw,
      question_images: qImages,
      explanation_images: eImages,
      notes: Array.isArray(r.notes)
        ? r.notes.map(String).filter(Boolean)
        : typeof r.note === 'string' && r.note.trim()
          ? [r.note.trim()]
          : [],
      source_file: sourceFile,
    });
  });

  if (questions.length === 0 && duplicatesMerged === 0) {
    throw new Error('No valid MCQ entries found in the uploaded file(s).');
  }

  const skippedReasons = Array.from(skippedReasonCounts.entries()).map(
    ([reason, count]) => `${count} skipped (${reason})`
  );

  return {
    questions,
    duplicatesMerged,
    skippedCount,
    skippedReasons,
  };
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
  const availableStems = new Set<string>();
  for (const k of availableKeys) {
    if (!k.startsWith('__base__/')) availableStems.add(getImageStem(k));
  }
  let matched = 0;
  for (const ref of referencedSet) {
    const base = getBasename(ref);
    const stem = getImageStem(ref);
    if (
      availableKeys.has(ref) ||
      availableKeys.has(`__base__/${base}`) ||
      availableKeys.has(base) ||
      availableStems.has(stem)
    ) {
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

interface JsonCandidate {
  name: string;
  text: string;
}

function extractEntriesFromCandidates(candidates: JsonCandidate[]): {
  rawEntries: RawExtractedEntry[];
  fileCounts: Array<{ name: string; count: number }>;
  jsonFilesRead: number;
  jsonFilesSkipped: number;
  parseErrors: string[];
} {
  const rawEntries: RawExtractedEntry[] = [];
  const fileCounts: Array<{ name: string; count: number }> = [];
  const parseErrors: string[] = [];
  let jsonFilesRead = 0;
  let jsonFilesSkipped = 0;

  // Sort deterministically by filename (natural numeric sort so ch2 comes before ch10)
  const sorted = [...candidates].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  // Move likely combined/master JSONs first so chapter names & IDs stay consistent
  const ordered = [
    ...sorted.filter((c) => !META_FILENAME_REGEX.test(c.name)),
    ...sorted.filter((c) => META_FILENAME_REGEX.test(c.name)),
  ];

  for (const cand of ordered) {
    if (META_FILENAME_REGEX.test(cand.name) && sorted.length > 1) {
      jsonFilesSkipped++;
      continue;
    }
    try {
      const roots = parseFlexibleJson(cand.text);
      const before = rawEntries.length;
      const fallbackChapter =
        ordered.length > 1 ? cleanChapterFromPath(cand.name) : undefined;
      for (const root of roots) {
        const start = rawEntries.length;
        collectRawQuestions(root, cand.name, fallbackChapter, rawEntries);
        const moduleName = (root as { moduleName?: unknown } | null)?.moduleName;
        if (typeof moduleName === 'string' && /\bPYQ$/i.test(moduleName.trim())) {
          for (const entry of rawEntries.slice(start)) {
            const topic = entry.raw.chapter ?? entry.raw.topic;
            if (typeof topic === 'string' && !/\bPYQ$/i.test(topic)) {
              entry.raw = { ...entry.raw, chapter: `${topic} - PYQ` };
            }
          }
        }
      }
      const added = rawEntries.length - before;
      if (added > 0) {
        jsonFilesRead++;
        fileCounts.push({ name: cand.name.split('/').pop() || cand.name, count: added });
      } else {
        jsonFilesSkipped++;
      }
    } catch (err) {
      jsonFilesSkipped++;
      parseErrors.push(
        `${cand.name.split('/').pop()}: ${err instanceof Error ? err.message : 'Invalid JSON'}`
      );
    }
  }

  return { rawEntries, fileCounts, jsonFilesRead, jsonFilesSkipped, parseErrors };
}

type ImportOptions = { mergeIntoDeckId?: string; bank?: string };

async function importOneBank(
  fileList: File[] | FileList,
  onProgress?: (p: ImportProgress) => void,
  options?: ImportOptions
): Promise<ImportResult> {
  const files = Array.from(fileList).filter((f) => !f.name.startsWith('.'));
  if (files.length === 0) {
    throw new Error('No files selected.');
  }

  const zipFiles = files.filter((f) => f.name.toLowerCase().endsWith('.zip'));
  const jsonFiles = files.filter((f) => /\.(json|jsonl|ndjson)$/i.test(f.name));
  const imageFiles = files.filter((f) => IMAGE_EXT_REGEX.test(f.name));

  // Case: one or more ZIP archives + optional extra JSON/image files
  const jsonCandidates: JsonCandidate[] = [];
  const images: Array<{ path: string; blob: Blob; mimeType?: string }> = [];

  for (let z = 0; z < zipFiles.length; z++) {
    const zipFile = zipFiles[z];
    onProgress?.({
      stage: 'reading',
      message:
        zipFiles.length > 1
          ? `Opening ${zipFile.name} (${z + 1}/${zipFiles.length})…`
          : `Opening ${zipFile.name}…`,
      current: z,
      total: zipFiles.length,
    });
    const zip = await JSZip.loadAsync(zipFile);

    const zipJsonEntries: JSZip.JSZipObject[] = [];
    const zipImageEntries: JSZip.JSZipObject[] = [];

    zip.forEach((relPath, entry) => {
      if (entry.dir) return;
      const base = relPath.split('/').pop() || '';
      if (relPath.includes('__MACOSX/') || base.startsWith('.')) return;
      if (/\.(json|jsonl|ndjson)$/i.test(relPath)) {
        zipJsonEntries.push(entry);
      } else if (IMAGE_EXT_REGEX.test(relPath)) {
        zipImageEntries.push(entry);
      }
    });

    for (let i = 0; i < zipJsonEntries.length; i++) {
      const entry = zipJsonEntries[i];
      onProgress?.({
        stage: 'reading',
        message:
          zipJsonEntries.length > 1
            ? `Reading JSON files (${i + 1} / ${zipJsonEntries.length})…`
            : `Reading ${entry.name.split('/').pop()}…`,
        current: i + 1,
        total: zipJsonEntries.length,
      });
      const text = await entry.async('string');
      jsonCandidates.push({ name: entry.name, text });
    }

    for (let i = 0; i < zipImageEntries.length; i++) {
      const entry = zipImageEntries[i];
      onProgress?.({
        stage: 'reading',
        message: `Extracting images (${i + 1} / ${zipImageEntries.length})…`,
        current: i + 1,
        total: zipImageEntries.length,
      });
      const rawBlob = await entry.async('blob');
      const mimeType = guessMime(entry.name);
      const typedBlob =
        rawBlob.type && rawBlob.type.startsWith('image/')
          ? rawBlob
          : new Blob([rawBlob], { type: mimeType });
      images.push({
        path: stripCommonPrefix(entry.name),
        blob: typedBlob,
        mimeType,
      });
    }
  }

  // Also include loose JSON files selected alongside or without a ZIP
  for (let i = 0; i < jsonFiles.length; i++) {
    const f = jsonFiles[i];
    onProgress?.({
      stage: 'reading',
      message: `Reading ${f.name}…`,
      current: i + 1,
      total: jsonFiles.length,
    });
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    jsonCandidates.push({ name: rel, text: await f.text() });
  }

  // Loose image files
  for (const f of imageFiles) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    images.push({
      path: stripCommonPrefix(rel),
      blob: f,
      mimeType: f.type || guessMime(f.name),
    });
  }

  if (jsonCandidates.length === 0) {
    throw new Error('No .json question bank file was found in the selected files or ZIP.');
  }

  const primaryName =
    zipFiles[0]?.name || jsonFiles[0]?.name || jsonCandidates[0]?.name || 'Question Bank';

  const deckName = cleanDeckName(primaryName);
  // Re-importing a subject into the same set adds to it (duplicates are skipped)
  const sameSubject = options?.bank
    ? (await listDecks()).find(
        (d) => bankOf(d) === options.bank && d.name.toLowerCase() === deckName.toLowerCase()
      )
    : undefined;

  return finalizeImport({
    deckName,
    bank: options?.bank,
    sourceFileName: primaryName,
    jsonCandidates,
    images,
    onProgress,
    mergeIntoDeckId: options?.mergeIntoDeckId ?? sameSubject?.id,
  });
}

async function finalizeImport({
  deckName,
  bank,
  sourceFileName,
  jsonCandidates,
  images,
  onProgress,
  mergeIntoDeckId,
}: {
  deckName: string;
  bank?: string;
  sourceFileName: string;
  jsonCandidates: JsonCandidate[];
  images: Array<{ path: string; blob: Blob; mimeType?: string }>;
  onProgress?: (p: ImportProgress) => void;
  mergeIntoDeckId?: string;
}): Promise<ImportResult> {
  onProgress?.({
    stage: 'parsing',
    message: `Scanning ${jsonCandidates.length} JSON ${jsonCandidates.length === 1 ? 'file' : 'files'} for all MCQs…`,
    current: 0,
    total: 1,
  });

  const extraction = extractEntriesFromCandidates(jsonCandidates);
  if (extraction.rawEntries.length === 0) {
    const hint =
      extraction.parseErrors.length > 0
        ? ` (${extraction.parseErrors[0]})`
        : '';
    throw new Error(`No MCQ questions could be detected in the JSON files.${hint}`);
  }

  const existingDeck = mergeIntoDeckId ? await getDeck(mergeIntoDeckId) : undefined;
  const existingQuestions = existingDeck ? await getDeckQuestions(existingDeck.id) : [];
  const existingIds = new Set(existingQuestions.map((q) => q.id));
  const existingFingerprints = new Set(
    existingQuestions.map((q) => normalizeFingerprint(q.question, q.options, q.question_images))
  );

  const embeddedImages: Array<{ path: string; blob: Blob; mimeType?: string }> = [];
  const normalized = normalizeRawEntries(
    extraction.rawEntries,
    embeddedImages,
    existingIds,
    existingFingerprints
  );

  const allImages = [...images, ...embeddedImages];
  const deckId =
    existingDeck?.id || `deck-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (normalized.questions.length > 0) {
    onProgress?.({
      stage: 'saving_questions',
      message: `Saving ${normalized.questions.length.toLocaleString()} questions for offline use…`,
      current: 0,
      total: normalized.questions.length,
    });
    await saveQuestionsBatch(
      deckId,
      normalized.questions,
      (saved, total) => {
        onProgress?.({
          stage: 'saving_questions',
          message: `Saving questions (${saved.toLocaleString()} / ${total.toLocaleString()})…`,
          current: saved,
          total,
        });
      },
      existingQuestions.length
    );
  }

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

  const finalQuestions = [...existingQuestions, ...normalized.questions];
  const availableKeys = await getDeckImageKeys(deckId);
  const stats = computeDeckStats(finalQuestions, availableKeys);
  const uniqueImageCount = Array.from(availableKeys).filter((k) => !k.startsWith('__base__/')).length;

  const diagnostics: ImportDiagnostics = {
    totalFound: extraction.rawEntries.length,
    loadedCount: normalized.questions.length,
    duplicatesMerged: normalized.duplicatesMerged,
    skippedCount: normalized.skippedCount,
    skippedReasons: [...normalized.skippedReasons, ...extraction.parseErrors],
    jsonFilesRead: extraction.jsonFilesRead,
    jsonFilesSkipped: extraction.jsonFilesSkipped,
    files: extraction.fileCounts,
    importedAt: Date.now(),
  };

  const now = Date.now();
  const deck: DeckMeta = existingDeck
    ? {
        ...existingDeck,
        updatedAt: now,
        questionCount: finalQuestions.length,
        chapterCount: stats.chapters.length,
        chapters: stats.chapters,
        imageCount: uniqueImageCount,
        referencedImageCount: stats.referencedImages,
        matchedImageCount: stats.matchedImages,
        missingImageCount: stats.missingImages,
        sourceFilesCount: (existingDeck.sourceFilesCount ?? 1) + extraction.jsonFilesRead,
        lastImportSummary: diagnostics,
      }
    : {
        id: deckId,
        name: deckName,
        bank,
        createdAt: now,
        updatedAt: now,
        questionCount: finalQuestions.length,
        chapterCount: stats.chapters.length,
        chapters: stats.chapters,
        imageCount: uniqueImageCount,
        referencedImageCount: stats.referencedImages,
        matchedImageCount: stats.matchedImages,
        missingImageCount: stats.missingImages,
        sourceFileName,
        sourceFilesCount: extraction.jsonFilesRead,
        lastImportSummary: diagnostics,
      };

  await saveDeckMeta(deck);
  onProgress?.({
    stage: 'done',
    message: existingDeck
      ? `Added ${normalized.questions.length.toLocaleString()} new MCQs to ${existingDeck.name}.`
      : `Loaded ${normalized.questions.length.toLocaleString()} of ${extraction.rawEntries.length.toLocaleString()} MCQs.`,
    current: 1,
    total: 1,
  });

  return {
    deck,
    matchedImages: stats.matchedImages,
    missingImages: stats.missingImages,
    totalImagesSaved: allImages.length,
    diagnostics,
    mergedIntoExisting: Boolean(existingDeck),
  };
}

/**
 * A "bundle" ZIP holds one ZIP per subject instead of JSON files. Returns those
 * inner ZIPs, or the file itself when it is a normal bank.
 */
async function expandBundle(file: File, depth = 0): Promise<File[]> {
  if (depth > 2 || !file.name.toLowerCase().endsWith('.zip')) return [file];
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter(
    (e) => !e.dir && !e.name.includes('__MACOSX/') && !(e.name.split('/').pop() || '').startsWith('.')
  );
  const inner = entries.filter((e) => e.name.toLowerCase().endsWith('.zip'));
  if (inner.length === 0 || entries.some((e) => /\.(json|jsonl|ndjson)$/i.test(e.name))) {
    return [file];
  }
  inner.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const out: File[] = [];
  for (const entry of inner) {
    // "05-Pharmacology-1489.zip" becomes a bank named "Pharmacology"
    const name = (entry.name.split('/').pop() || entry.name)
      .replace(/^\d+[-_ ]+/, '')
      .replace(/[-_ ]+\d+(?=\.zip$)/i, '');
    const child = new File([await entry.async('blob')], name, { type: 'application/zip' });
    out.push(...(await expandBundle(child, depth + 1)));
  }
  return out;
}

export async function importCompiledFiles(
  fileList: File[] | FileList,
  onProgress?: (p: ImportProgress) => void,
  options?: ImportOptions
): Promise<ImportResult> {
  const files = Array.from(fileList).filter((f) => !f.name.startsWith('.'));
  const expanded: File[] = [];
  let isBundle = false;
  for (const f of files) {
    const parts = await expandBundle(f);
    if (parts.length !== 1 || parts[0] !== f) isBundle = true;
    expanded.push(...parts);
  }
  if (!isBundle) return importOneBank(files, onProgress, options);

  // Each inner ZIP becomes its own bank, so image names cannot collide between subjects
  const results: ImportResult[] = [];
  const failures: string[] = [];
  for (let i = 0; i < expanded.length; i++) {
    const part = expanded[i];
    try {
      results.push(
        await importOneBank(
          [part],
          (p) =>
            onProgress?.({
              ...p,
              stage: p.stage === 'done' ? 'parsing' : p.stage,
              message: `${i + 1}/${expanded.length} ${part.name.replace(/\.zip$/i, '')}: ${p.message}`,
            }),
          options
        )
      );
    } catch (err) {
      failures.push(`${part.name}: ${err instanceof Error ? err.message : 'Import failed'}`);
    }
  }
  if (results.length === 0) {
    throw new Error(failures[0] ?? 'No question banks were found in the ZIP.');
  }

  const sum = (pick: (r: ImportResult) => number) => results.reduce((t, r) => t + pick(r), 0);
  const merged = Boolean(options?.mergeIntoDeckId);
  const last = results[results.length - 1];
  // Summary for the dialog only; every bank has already been saved on its own
  const deck: DeckMeta = merged
    ? last.deck
    : {
        ...results[0].deck,
        name: `${results.length} question banks`,
        questionCount: sum((r) => r.deck.questionCount),
        chapterCount: sum((r) => r.deck.chapterCount),
        referencedImageCount: sum((r) => r.deck.referencedImageCount),
      };

  return {
    deck,
    matchedImages: sum((r) => r.matchedImages),
    missingImages: sum((r) => r.missingImages),
    totalImagesSaved: sum((r) => r.totalImagesSaved),
    mergedIntoExisting: merged,
    diagnostics: {
      totalFound: sum((r) => r.diagnostics.totalFound),
      loadedCount: sum((r) => r.diagnostics.loadedCount),
      duplicatesMerged: sum((r) => r.diagnostics.duplicatesMerged),
      skippedCount: sum((r) => r.diagnostics.skippedCount),
      skippedReasons: [...results.flatMap((r) => r.diagnostics.skippedReasons), ...failures],
      jsonFilesRead: sum((r) => r.diagnostics.jsonFilesRead),
      jsonFilesSkipped: sum((r) => r.diagnostics.jsonFilesSkipped),
      files: results.map((r) => ({
        name: merged ? r.diagnostics.files[0]?.name ?? r.deck.name : r.deck.name,
        count: r.diagnostics.loadedCount,
      })),
      importedAt: Date.now(),
    },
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
          blob:
            rawBlob.type && rawBlob.type.startsWith('image/')
              ? rawBlob
              : new Blob([rawBlob], { type: mimeType }),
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
    matchedImageCount: stats.matchedImages,
    missingImageCount: stats.missingImages,
  };
  await saveDeckMeta(updated);

  onProgress?.({
    stage: 'done',
    message: `Attached ${images.length.toLocaleString()} images.`,
    current: 1,
    total: 1,
  });
  return {
    deck: updated,
    matchedImages: stats.matchedImages,
    missingImages: stats.missingImages,
    totalImagesSaved: images.length,
    diagnostics: deck.lastImportSummary ?? {
      totalFound: deck.questionCount,
      loadedCount: deck.questionCount,
      duplicatesMerged: 0,
      skippedCount: 0,
      skippedReasons: [],
      jsonFilesRead: 0,
      jsonFilesSkipped: 0,
      files: [],
      importedAt: Date.now(),
    },
  };
}

export async function exportProgressBackup(deck: DeckMeta): Promise<void> {
  const progressMap = await getDeckProgress(deck.id);
  const payload = {
    app: 'MedDeck Offline',
    version: 2,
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
  const parsed = JSON.parse(stripBom(text)) as { progress?: Partial<QuestionProgress>[] };
  if (!parsed || !Array.isArray(parsed.progress)) {
    throw new Error('This file does not look like a MedDeck progress backup.');
  }
  const items: QuestionProgress[] = parsed.progress
    .filter((p) => typeof p.questionId === 'string')
    .map((p) => ({
      ...p, // keeps wrong/right counts and review dates, which readiness and scheduling use
      key: `${deckId}::${p.questionId}`,
      deckId,
      questionId: p.questionId!,
      selectedOption: p.selectedOption,
      isCorrect: p.isCorrect,
      attempts: p.attempts ?? (p.selectedOption ? 1 : 0),
      streak: p.streak ?? (p.isCorrect ? 1 : 0),
      confidence: p.confidence,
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
    subsection: q.subsection,
  }));

  const zip = new JSZip();
  zip.file(
    `${deck.name.toLowerCase().replace(/\s+/g, '_')}.json`,
    JSON.stringify(cleanQuestions, null, 2)
  );

  const images = await getDeckImagesForExport(deck.id);
  images.forEach((img) => {
    zip.file(img.path, img.blob);
  });

  onProgress?.('Compressing bundle…');
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${deck.name.toLowerCase().replace(/\s+/g, '_')}_bundle.zip`);
}

export function exportStudySheetMarkdown(
  deck: DeckMeta,
  questions: Question[],
  progressMap: Map<string, QuestionProgress>,
  filter: 'flagged' | 'noted' | 'incorrect',
  folderFilter?: string
): number {
  const selected = questions.filter((q) => {
    const p = progressMap.get(q.id);
    if (!p) return false;
    if (filter === 'flagged') {
      if (!p.flagged) return false;
      if (!folderFilter || folderFilter === '__all__') return true;
      if (folderFilter === '__unfiled__') return !p.bookmarkFolder?.trim();
      return (p.bookmarkFolder ?? '').trim().toLowerCase() === folderFilter.toLowerCase();
    }
    if (filter === 'noted') return Boolean(p.note?.trim());
    return Boolean(p.selectedOption && p.isCorrect === false);
  });
  if (selected.length === 0) return 0;

  const titleMap = {
    flagged:
      folderFilter && folderFilter !== '__all__'
        ? `Flagged · ${folderFilter === '__unfiled__' ? 'Unfiled' : folderFilter}`
        : 'Flagged Questions',
    noted: 'Personal Study Notes',
    incorrect: 'Missed Questions Review',
  };

  const lines: string[] = [
    `# ${deck.name} — ${titleMap[filter]}`,
    ``,
    `Exported: ${new Date().toLocaleDateString()} · ${selected.length} questions`,
    ``,
    `---`,
    ``,
  ];

  selected.forEach((q, idx) => {
    const p = progressMap.get(q.id);
    const folderTag =
      filter === 'flagged' && p?.bookmarkFolder?.trim()
        ? ` · [${p.bookmarkFolder.trim()}]`
        : '';
    lines.push(
      `## ${idx + 1}. [${q.id}] ${q.chapter}${q.subsection ? ` › ${q.subsection}` : ''}${folderTag}`
    );
    lines.push(``);
    lines.push(q.question);
    lines.push(``);
    for (const [k, v] of Object.entries(q.options)) {
      const mark = k === q.correct_answer ? ' ✓' : '';
      lines.push(`- **${k}.** ${v}${mark}`);
    }
    lines.push(``);
    lines.push(`**Correct Answer:** ${q.correct_answer}${q.options[q.correct_answer] ? ` — ${q.options[q.correct_answer]}` : ''}`);
    if (q.explanation) {
      lines.push(``);
      lines.push(`**Explanation:** ${q.explanation}`);
    }
    if (p?.note?.trim()) {
      lines.push(``);
      lines.push(`> **My Note:** ${p.note.trim()}`);
    }
    lines.push(``);
    lines.push(`---`);
    lines.push(``);
  });

  const suffix =
    filter === 'flagged' && folderFilter && folderFilter !== '__all__'
      ? `flagged_${folderFilter === '__unfiled__' ? 'unfiled' : folderFilter.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
      : filter;
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${deck.name.toLowerCase().replace(/\s+/g, '_')}_${suffix}.md`);
  return selected.length;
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
