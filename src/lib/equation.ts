import type { QuestionProgress } from '../types';

export type EquationStage = 'new' | 'priority' | 'confirming' | 'cooled';

export interface EquationWeightInfo {
  weight: number;
  stage: EquationStage;
  wrongCount: number;
  streak: number;
  label: string;
}

/**
 * Balanced Equation scoring per question:
 * - Questions marked wrong more often receive a strong priority boost.
 * - After 2 consecutive right answers (`streak >= 2`), weight drops sharply
 *   so mastered questions appear far less often.
 * - Fresh (unseen) questions sit at a balanced baseline (1.6) so the whole
 *   bank progresses naturally alongside boosted weak items.
 */
export function computeQuestionWeight(progress?: QuestionProgress): EquationWeightInfo {
  const wrongCount =
    progress?.wrongCount ??
    (progress?.selectedOption && progress.isCorrect === false ? 1 : 0);
  const streak =
    progress?.streak ??
    (progress?.selectedOption && progress.isCorrect === true ? 1 : 0);
  const hasAttempt = Boolean((progress?.attempts ?? 0) > 0 || progress?.selectedOption);

  if (!hasAttempt) {
    return {
      weight: 1.6,
      stage: 'new',
      wrongCount: 0,
      streak: 0,
      label: 'New · balanced',
    };
  }

  // After 2+ consecutive correct clicks, sharply cool down the question
  if (streak >= 2) {
    const decay = Math.pow(0.42, streak - 1);
    const raw = (1.0 + Math.min(4, wrongCount * 0.45)) * decay;
    const weight = Math.max(0.15, Math.min(1.0, raw));
    return {
      weight,
      stage: 'cooled',
      wrongCount,
      streak,
      label: `Balanced · ${streak} right in a row`,
    };
  }

  // Previously missed, now 1 right answer — keep active until a 2nd right confirms it
  if (wrongCount > 0 && streak === 1) {
    const weight = Math.min(5.0, 1.3 + wrongCount * 0.85);
    return {
      weight,
      stage: 'confirming',
      wrongCount,
      streak,
      label: `1/2 right · missed ${wrongCount}×`,
    };
  }

  // Currently missed or wrong history with 0 streak — highest priority
  if (wrongCount > 0) {
    const weight = Math.min(6.5, 2.0 + wrongCount * 1.35);
    return {
      weight,
      stage: 'priority',
      wrongCount,
      streak,
      label: `Priority · missed ${wrongCount}×`,
    };
  }

  return {
    weight: 1.0,
    stage: 'confirming',
    wrongCount: 0,
    streak,
    label: '1/2 right · steady',
  };
}

/**
 * Efraimidis–Spirakis weighted random shuffle.
 * Every run produces a fresh random order where higher-weight questions
 * naturally rise to the front while 2-right cooled questions sink back.
 */
export function weightedShuffleIds(
  questionIds: string[],
  progressMap: Map<string, QuestionProgress>
): string[] {
  return questionIds
    .map((id) => {
      const { weight } = computeQuestionWeight(progressMap.get(id));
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
 *   switch to full random Equation Mode across the entire section with missed
 *   questions returning more often.
 */
export function buildChapterEquationQueue(
  questionIds: string[],
  progressMap: Map<string, QuestionProgress>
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
      orderedIds: weightedShuffleIds(unseenOrIncorrect, progressMap),
      isFirstPass: true,
      skippedCorrectCount,
    };
  }

  return {
    orderedIds: weightedShuffleIds(questionIds, progressMap),
    isFirstPass: false,
    skippedCorrectCount: 0,
  };
}

/**
 * Random gap for re-inserting a wrong question back into the upcoming queue.
 * Higher wrong counts return sooner (still randomized so it never feels rigid).
 */
export function computeWrongReinsertOffset(remainingAhead: number, wrongCount: number): number {
  if (remainingAhead <= 1) return remainingAhead;
  const minGap = wrongCount >= 3 ? 2 : wrongCount === 2 ? 3 : 4;
  const maxGap = wrongCount >= 3 ? 5 : wrongCount === 2 ? 7 : 10;
  const gap = minGap + Math.floor(Math.random() * (maxGap - minGap + 1));
  return Math.min(remainingAhead, gap);
}

/**
 * Random gap for gently bringing back a previously missed question once after
 * its 1st right answer so the user can prove it a 2nd time in a row.
 */
export function computeConfirmReinsertOffset(remainingAhead: number): number {
  if (remainingAhead <= 2) return remainingAhead;
  const minGap = 8;
  const maxGap = 15;
  const gap = minGap + Math.floor(Math.random() * (maxGap - minGap + 1));
  return Math.min(remainingAhead, gap);
}
