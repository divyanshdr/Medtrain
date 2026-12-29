import type { ExamRecord, QuestionProgress } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIVITY_STORAGE_KEY = 'meddeck-daily-activity';

export type ConfidenceRating = 'again' | 'hard' | 'good';

export interface SRSSchedule {
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: number;
}

/**
 * Computes the next interval in days for display on rating buttons or scheduling.
 * Progression for "Got it": 1d -> 3d -> 7d -> 14d -> 21d+ (scaled by easeFactor).
 */
export function previewIntervalDays(
  prev: QuestionProgress | undefined,
  rating: ConfidenceRating
): number {
  const prevInterval = Math.max(0, prev?.intervalDays ?? 0);
  const ease = Math.min(2.8, Math.max(1.3, prev?.easeFactor ?? 2.1));

  if (rating === 'again') {
    return 1;
  }
  if (rating === 'hard') {
    if (prevInterval <= 1) return 3;
    return Math.max(3, Math.min(30, Math.round(prevInterval * 1.35)));
  }
  // 'good'
  if (prevInterval === 0) return 3;
  if (prevInterval <= 3) return 7;
  if (prevInterval <= 7) return 14;
  if (prevInterval <= 14) return 21;
  return Math.min(90, Math.round(prevInterval * ease));
}

export function computeNextSchedule(
  prev: QuestionProgress | undefined,
  rating: ConfidenceRating,
  now = Date.now()
): SRSSchedule {
  const prevEase = Math.min(2.8, Math.max(1.3, prev?.easeFactor ?? 2.1));
  const nextEase =
    rating === 'again'
      ? Math.max(1.3, prevEase - 0.2)
      : rating === 'hard'
        ? Math.max(1.4, prevEase - 0.05)
        : Math.min(2.8, prevEase + 0.1);

  const intervalDays = previewIntervalDays(prev, rating);
  // Schedule for the start of that future calendar day (or exact interval minus small grace
  // so morning reviews on the target day show up right away)
  const target = new Date(now + intervalDays * DAY_MS);
  target.setHours(4, 0, 0, 0);
  return {
    intervalDays,
    easeFactor: Number(nextEase.toFixed(2)),
    nextReviewAt: target.getTime(),
  };
}

/**
 * Automatic light scheduling when a user answers an MCQ without explicitly
 * tapping Again / Hard / Good afterwards.
 */
export function computeAutoScheduleFromAnswer(
  prev: QuestionProgress | undefined,
  isCorrect: boolean,
  now = Date.now()
): SRSSchedule {
  if (!isCorrect) {
    return computeNextSchedule(prev, 'again', now);
  }
  const streak = (prev?.streak ?? 0) + 1;
  return computeNextSchedule(prev, streak >= 2 ? 'good' : 'hard', now);
}

export function isDueForReview(p: QuestionProgress | undefined, now = Date.now()): boolean {
  if (!p) return false;
  if (typeof p.nextReviewAt === 'number') {
    return p.nextReviewAt <= now;
  }
  // Fallback for legacy progress saved before SRS fields existed
  if (p.confidence === 'again') return true;
  if (p.confidence === 'hard' && p.answeredAt) {
    return now - p.answeredAt >= 2 * DAY_MS;
  }
  if (p.selectedOption && p.isCorrect === false && p.answeredAt) {
    return now - p.answeredAt >= DAY_MS;
  }
  return false;
}

export function formatIntervalLabel(days: number): string {
  if (days <= 0) return 'Today';
  if (days === 1) return '1d';
  if (days >= 30) {
    const months = Math.round(days / 30);
    return `${months}mo`;
  }
  return `${days}d`;
}

export function toLocalDateKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDailyActivityMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && v > 0) {
          out[k] = v;
        }
      }
      return out;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function recordDailyActivity(increment = 1, ts = Date.now()): Record<string, number> {
  const current = getDailyActivityMap();
  const key = toLocalDateKey(ts);
  current[key] = (current[key] ?? 0) + Math.max(1, increment);
  try {
    localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore storage quota errors
  }
  return current;
}

/**
 * Merges persisted daily log with timestamps in progressMap and examHistory
 * so historical study sessions automatically populate streaks & the heatmap.
 */
export function buildMergedActivityMap(
  storedMap: Record<string, number>,
  progressMap: Map<string, QuestionProgress>,
  examHistory: ExamRecord[]
): Record<string, number> {
  const derived: Record<string, number> = {};

  for (const p of progressMap.values()) {
    if (p.answeredAt) {
      const k = toLocalDateKey(p.answeredAt);
      derived[k] = (derived[k] ?? 0) + 1;
    }
  }
  for (const ex of examHistory) {
    if (ex.completedAt && ex.answered > 0) {
      const k = toLocalDateKey(ex.completedAt);
      derived[k] = Math.max(derived[k] ?? 0, ex.answered);
    }
  }

  const merged: Record<string, number> = { ...derived };
  for (const [k, val] of Object.entries(storedMap)) {
    merged[k] = Math.max(merged[k] ?? 0, val);
  }
  return merged;
}

export function computeStudyStreak(activityMap: Record<string, number>, now = Date.now()): {
  current: number;
  best: number;
  todayCount: number;
} {
  const todayKey = toLocalDateKey(now);
  const todayCount = activityMap[todayKey] ?? 0;

  // Current streak: start from today if active, otherwise from yesterday
  let current = 0;
  const cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0);
  if (todayCount === 0) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (true) {
    const k = toLocalDateKey(cursor.getTime());
    if ((activityMap[k] ?? 0) > 0) {
      current++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  // Best consecutive run across all recorded dates
  const activeDates = Object.keys(activityMap)
    .filter((k) => (activityMap[k] ?? 0) > 0)
    .sort();
  let best = current;
  let run = 0;
  let prevMs: number | null = null;
  for (const dateStr of activeDates) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const ms = new Date(y, m - 1, d, 12, 0, 0).getTime();
    if (prevMs !== null && Math.round((ms - prevMs) / DAY_MS) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prevMs = ms;
  }

  return { current, best, todayCount };
}
