import type { EquationPresetId, QuestionProgress } from '../types';

export type EquationStage = 'new' | 'priority' | 'confirming' | 'cooled';

export interface EquationWeightInfo {
  weight: number;
  stage: EquationStage;
  wrongCount: number;
  streak: number;
  label: string;
}

export interface EquationPresetConfig {
  id: EquationPresetId;
  name: string;
  tagline: string;
  formulaSummary: string;
  targetStreak: number;
  description: string;
}

export const EQUATION_PRESETS: Record<EquationPresetId, EquationPresetConfig> = {
  balanced: {
    id: 'balanced',
    name: 'Balanced Grind',
    tagline: '2-streak lock · steady bank pace',
    formulaSummary: 'Wrong ×(2 + 1.35w) · Cool after 2 right',
    targetStreak: 2,
    description:
      'Mixes unseen questions steadily while bringing missed questions back sooner until you get 2 right in a row.',
  },
  blitz: {
    id: 'blitz',
    name: 'Weakness Blitz',
    tagline: 'Aggressive error fix · fast repeat',
    formulaSummary: 'Wrong ×(3.6 + 2.2w) · Cool after 3 right',
    targetStreak: 3,
    description:
      'Heavily boosts missed and low-streak items, returns errors within 1–4 questions, and locks them only after 3 right in a row.',
  },
  rapid_clear: {
    id: 'rapid_clear',
    name: 'First-Pass Sweeper',
    tagline: '1-right cool · max coverage speed',
    formulaSummary: 'New ×2.8 · Cool after 1 right',
    targetStreak: 1,
    description:
      'Prioritizes unseen questions so you sweep big question banks fast; only missed items return in the same run.',
  },
  mastery_lock: {
    id: 'mastery_lock',
    name: 'INI-CET 3-Streak',
    tagline: 'Strict 3-in-a-row concept proof',
    formulaSummary: 'Hard +1.8 · Cool after 3 right',
    targetStreak: 3,
    description:
      'Built for strict negative-marking exams: keeps Hard/Again and missed questions active until confirmed 3 times in a row.',
  },
  srs_mix: {
    id: 'srs_mix',
    name: 'Spaced Memory Mix',
    tagline: 'Due-card priority + fresh discovery',
    formulaSummary: 'Due ×4.0 · Hard ×2.6 · New ×1.7',
    targetStreak: 2,
    description:
      'Surfaces spaced-repetition cards due today alongside unseen questions while resting recently mastered cards.',
  },
};

export const EQUATION_PRESET_LIST: EquationPresetConfig[] = [
  EQUATION_PRESETS.balanced,
  EQUATION_PRESETS.blitz,
  EQUATION_PRESETS.rapid_clear,
  EQUATION_PRESETS.mastery_lock,
  EQUATION_PRESETS.srs_mix,
];

/**
 * Adaptive Equation scoring per question tuned by the active EquationPresetId.
 */
export function computeQuestionWeight(
  progress?: QuestionProgress,
  preset: EquationPresetId = 'balanced',
  now: number = Date.now()
): EquationWeightInfo {
  const cfg = EQUATION_PRESETS[preset] ?? EQUATION_PRESETS.balanced;
  const wrongCount =
    progress?.wrongCount ??
    (progress?.selectedOption && progress.isCorrect === false ? 1 : 0);
  const streak =
    progress?.streak ??
    (progress?.selectedOption && progress.isCorrect === true ? 1 : 0);
  const hasAttempt = Boolean((progress?.attempts ?? 0) > 0 || progress?.selectedOption);
  const isDue = Boolean(
    progress?.nextReviewAt !== undefined && progress.nextReviewAt <= now
  );
  const isHardOrAgain =
    progress?.confidence === 'again' || progress?.confidence === 'hard';

  if (!hasAttempt) {
    const newWeight =
      preset === 'rapid_clear'
        ? 2.8
        : preset === 'blitz'
          ? 0.95
          : preset === 'mastery_lock'
            ? 1.5
            : preset === 'srs_mix'
              ? 1.7
              : 1.6;
    return {
      weight: newWeight,
      stage: 'new',
      wrongCount: 0,
      streak: 0,
      label: 'New · balanced',
    };
  }

  // SRS Mix prioritizes overdue scheduled cards first
  if (preset === 'srs_mix' && isDue) {
    const dueBoost = 3.8 + Math.min(2.5, wrongCount * 0.7) + (isHardOrAgain ? 0.9 : 0);
    return {
      weight: dueBoost,
      stage: 'priority',
      wrongCount,
      streak,
      label: wrongCount > 0 ? `Due · missed ${wrongCount}×` : 'Due today · priority',
    };
  }

  // Mastered / cooled once streak meets the selected equation's targetStreak
  if (streak >= cfg.targetStreak) {
    const decay = Math.pow(preset === 'blitz' ? 0.32 : 0.42, Math.max(1, streak - (cfg.targetStreak - 1)));
    const base =
      preset === 'blitz'
        ? 0.45
        : preset === 'rapid_clear'
          ? 0.35
          : preset === 'srs_mix'
            ? 0.55
            : 1.0;
    const raw = (base + Math.min(3.5, wrongCount * 0.4)) * decay;
    const minFloor = preset === 'blitz' || preset === 'rapid_clear' ? 0.12 : 0.18;
    const weight = Math.max(minFloor, Math.min(1.0, raw));
    return {
      weight,
      stage: 'cooled',
      wrongCount,
      streak,
      label: `Locked · ${streak} right in a row`,
    };
  }

  // Currently missed / 0 streak
  if (streak === 0 && (wrongCount > 0 || isHardOrAgain)) {
    const hardBonus = isHardOrAgain && preset === 'mastery_lock' ? 1.8 : isHardOrAgain ? 0.8 : 0;
    const weight =
      preset === 'blitz'
        ? Math.min(8.5, 3.6 + wrongCount * 2.2 + hardBonus)
        : preset === 'mastery_lock'
          ? Math.min(7.5, 2.4 + wrongCount * 1.5 + hardBonus)
          : preset === 'rapid_clear'
            ? Math.min(4.8, 1.8 + wrongCount * 1.0)
            : Math.min(6.5, 2.0 + wrongCount * 1.35 + hardBonus);
    return {
      weight,
      stage: 'priority',
      wrongCount,
      streak,
      label: wrongCount > 0 ? `Priority · missed ${wrongCount}×` : 'Hard · priority',
    };
  }

  // In-progress confirmation (1 or 2 right answers on way to targetStreak)
  const hardBoost = isHardOrAgain ? (preset === 'mastery_lock' ? 1.6 : 0.7) : 0;
  const confirmingWeight =
    preset === 'blitz'
      ? Math.min(6.5, 2.0 + wrongCount * 1.2 + hardBoost)
      : preset === 'mastery_lock'
        ? Math.min(5.5, 1.6 + wrongCount * 0.95 + hardBoost)
        : Math.min(5.0, 1.3 + wrongCount * 0.85 + hardBoost);

  return {
    weight: confirmingWeight,
    stage: 'confirming',
    wrongCount,
    streak,
    label:
      wrongCount > 0
        ? `${streak}/${cfg.targetStreak} right · missed ${wrongCount}×`
        : `${streak}/${cfg.targetStreak} right · confirming`,
  };
}

/**
 * Efraimidis–Spirakis weighted random shuffle.
 */
export function weightedShuffleIds(
  questionIds: string[],
  progressMap: Map<string, QuestionProgress>,
  preset: EquationPresetId = 'balanced'
): string[] {
  const now = Date.now();
  return questionIds
    .map((id) => {
      const { weight } = computeQuestionWeight(progressMap.get(id), preset, now);
      const u = Math.max(1e-6, Math.random());
      const score = Math.pow(u, 1 / Math.max(0.1, weight));
      return { id, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.id);
}

/**
 * Chapter / subsection queue rule:
 * - While the section is NOT yet 100% attempted (at least one unanswered question),
 *   skip already-correct questions so the user finishes unseen + incorrect items first.
 * - Once every question in the section has been attempted (100% complete),
 *   switch to full random Equation Mode across the entire section using the active equation preset.
 */
export function buildChapterEquationQueue(
  questionIds: string[],
  progressMap: Map<string, QuestionProgress>,
  preset: EquationPresetId = 'balanced'
): { orderedIds: string[]; isFirstPass: boolean; skippedCorrectCount: number } {
  const unseenOrIncorrect: string[] = [];
  let hasUnanswered = false;
  let skippedCorrectCount = 0;

  for (const id of questionIds) {
    const p = progressMap.get(id);
    if (!p?.selectedOption) {
      hasUnanswered = true;
      unseenOrIncorrect.push(id);
    } else if (p.isCorrect === false) {
      unseenOrIncorrect.push(id);
    } else {
      skippedCorrectCount++;
    }
  }

  if (hasUnanswered && unseenOrIncorrect.length > 0) {
    return {
      orderedIds: weightedShuffleIds(unseenOrIncorrect, progressMap, preset),
      isFirstPass: true,
      skippedCorrectCount,
    };
  }

  return {
    orderedIds: weightedShuffleIds(questionIds, progressMap, preset),
    isFirstPass: false,
    skippedCorrectCount: 0,
  };
}

export function computeWrongReinsertOffset(
  remainingAhead: number,
  wrongCount: number,
  preset: EquationPresetId = 'balanced'
): number {
  if (remainingAhead <= 1) return remainingAhead;
  if (preset === 'blitz') {
    const minGap = 1;
    const maxGap = wrongCount >= 2 ? 3 : 4;
    const gap = minGap + Math.floor(Math.random() * (maxGap - minGap + 1));
    return Math.min(remainingAhead, gap);
  }
  if (preset === 'rapid_clear') {
    const gap = 4 + Math.floor(Math.random() * 5); // 4..8
    return Math.min(remainingAhead, gap);
  }
  const minGap = wrongCount >= 3 ? 2 : wrongCount === 2 ? 3 : 4;
  const maxGap = wrongCount >= 3 ? 5 : wrongCount === 2 ? 7 : 10;
  const gap = minGap + Math.floor(Math.random() * (maxGap - minGap + 1));
  return Math.min(remainingAhead, gap);
}

export function computeConfirmReinsertOffset(
  remainingAhead: number,
  preset: EquationPresetId = 'balanced'
): number {
  if (remainingAhead <= 2) return remainingAhead;
  const minGap = preset === 'blitz' ? 5 : preset === 'mastery_lock' ? 7 : 8;
  const maxGap = preset === 'blitz' ? 9 : preset === 'mastery_lock' ? 12 : 15;
  const gap = minGap + Math.floor(Math.random() * (maxGap - minGap + 1));
  return Math.min(remainingAhead, gap);
}

export function computePresetReinsertOffset(
  preset: EquationPresetId,
  remainingAhead: number,
  wrongCount: number,
  isCorrect: boolean,
  newStreak: number,
  usedCount: number
): number | null {
  const cfg = EQUATION_PRESETS[preset] ?? EQUATION_PRESETS.balanced;
  const maxReinserts = preset === 'blitz' ? 4 : preset === 'rapid_clear' ? 2 : 3;

  if (isCorrect && newStreak >= cfg.targetStreak) return null;
  if (usedCount >= maxReinserts) return null;

  if (!isCorrect) {
    return computeWrongReinsertOffset(remainingAhead, wrongCount, preset);
  }

  // In Rapid Clear (targetStreak 1), correct answers never reinsert
  if (cfg.targetStreak <= 1) return null;

  // Confirm right answer if it was previously missed or if preset requires 3-streak lock
  if ((wrongCount > 0 || preset === 'mastery_lock') && newStreak < cfg.targetStreak && usedCount < 2) {
    return computeConfirmReinsertOffset(remainingAhead, preset);
  }

  return null;
}
