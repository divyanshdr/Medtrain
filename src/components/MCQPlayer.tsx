import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Folder,
  FolderPlus,
  Grid3x3,
  Info,
  RotateCcw,
  StickyNote,
  Strikethrough,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ActiveSession,
  EquationPresetId,
  FontSizePref,
  QuestionProgress,
  StoredQuestion,
} from '../types';
import { getUniqueWhyWrong, parseExplanationBlocks } from '../lib/textFormat';
import { DataTable, RichStem } from './RichText';
import { computeQuestionWeight, EQUATION_PRESETS } from '../lib/equation';
import { formatIntervalLabel, previewIntervalDays } from '../lib/srs';
import {
  playCorrectSound,
  playFinishSound,
  playFlagSound,
  playNavigateSound,
  playTapSound,
  playWrongSound,
} from '../lib/sound';
import { ImageGallery } from './ImageGallery';
import { QuestionTools } from './QuestionTools';
import { BOOKMARK_FOLDER_PRESETS } from '../hooks/usePWA';

interface SessionFinishSummary {
  correct: number;
  answered: number;
  total: number;
  accuracy: number;
  efficiency: number;
  durationSeconds: number;
}

interface MCQPlayerProps {
  deckId: string;
  session: ActiveSession;
  questionsById: Map<string, StoredQuestion>;
  progressMap: Map<string, QuestionProgress>;
  allSubsections: string[];
  fontSize: FontSizePref;
  soundEnabled: boolean;
  equationPreset?: EquationPresetId;
  imageVersion: number;
  onExit: () => void;
  onToggleSound: () => void;
  onChangeIndex: (idx: number) => void;
  onAnswerStudy: (question: StoredQuestion, option: string) => void;
  onResetQuestion: (question: StoredQuestion) => void;
  onSetConfidence: (question: StoredQuestion, confidence: 'again' | 'hard' | 'good') => void;
  onAnswerExam: (questionId: string, option: string) => void;
  onSubmitExam: (efficiency: number) => void;
  onFinishStudySession: (summary: SessionFinishSummary) => void;
  onRequeueEquation?: (
    questionId: string,
    wrongCount: number,
    isCorrect: boolean,
    newStreak: number
  ) => number | null;
  onToggleFlag: (question: StoredQuestion) => void;
  bookmarkFolders: string[];
  onSetBookmarkFolder: (question: StoredQuestion, folder: string) => Promise<void>;
  onAddBookmarkFolder: (name: string) => void;
  onSaveNote: (question: StoredQuestion, note: string) => void;
  onUpdateSubsection: (question: StoredQuestion, subsection: string) => Promise<void>;
  onAttachImages: () => void;
}

function deterministicShuffle<T>(items: T[], seedText: string): T[] {
  let seed = 0;
  for (let i = 0; i < seedText.length; i++) {
    seed = (seed * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function computeEfficiency(
  correct: number,
  answered: number,
  total: number,
  durationSeconds: number
): number {
  if (answered <= 0 || total <= 0) return 0;
  const accuracyRatio = correct / answered;
  const completionRatio = answered / total;
  const avgSec = durationSeconds / answered;
  const speedScore = avgSec <= 45 ? 1 : Math.max(0.25, 1 - (avgSec - 45) / 150);
  return Math.round((accuracyRatio * 0.65 + speedScore * 0.2 + completionRatio * 0.15) * 100);
}

const CONFETTI_PIECES = [
  { left: '6%', color: '#007AFF', delay: '0ms', rotate: '-18deg' },
  { left: '12%', color: '#34C759', delay: '90ms', rotate: '22deg' },
  { left: '19%', color: '#FF9500', delay: '40ms', rotate: '-10deg' },
  { left: '25%', color: '#AF52DE', delay: '140ms', rotate: '35deg' },
  { left: '32%', color: '#FF3B30', delay: '20ms', rotate: '-25deg' },
  { left: '39%', color: '#5AC8FA', delay: '110ms', rotate: '14deg' },
  { left: '46%', color: '#FFCC00', delay: '60ms', rotate: '-14deg' },
  { left: '53%', color: '#34C759', delay: '130ms', rotate: '28deg' },
  { left: '60%', color: '#007AFF', delay: '30ms', rotate: '-22deg' },
  { left: '67%', color: '#FF2D55', delay: '100ms', rotate: '18deg' },
  { left: '74%', color: '#FF9500', delay: '50ms', rotate: '-30deg' },
  { left: '81%', color: '#AF52DE', delay: '150ms', rotate: '12deg' },
  { left: '87%', color: '#5AC8FA', delay: '70ms', rotate: '-16deg' },
  { left: '93%', color: '#FFCC00', delay: '120ms', rotate: '25deg' },
  { left: '15%', color: '#FF2D55', delay: '180ms', rotate: '-8deg' },
  { left: '78%', color: '#34C759', delay: '170ms', rotate: '20deg' },
];

export const MCQPlayer: React.FC<MCQPlayerProps> = ({
  deckId,
  session,
  questionsById,
  progressMap,
  allSubsections,
  fontSize,
  soundEnabled,
  equationPreset = 'balanced',
  imageVersion,
  onExit,
  onToggleSound,
  onChangeIndex,
  onAnswerStudy,
  onResetQuestion,
  onSetConfidence,
  onAnswerExam,
  onSubmitExam,
  onFinishStudySession,
  onRequeueEquation,
  onToggleFlag,
  bookmarkFolders,
  onSetBookmarkFolder,
  onAddBookmarkFolder,
  onSaveNote,
  onUpdateSubsection,
  onAttachImages,
}) => {
  const [showNavigator, setShowNavigator] = useState(false);
  const [navFilter, setNavFilter] = useState<'all' | 'unanswered' | 'incorrect' | 'flagged'>('all');
  const [showSummary, setShowSummary] = useState(false);
  const [ringAnimated, setRingAnimated] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [subEditorOpen, setSubEditorOpen] = useState(false);
  const [subDraft, setSubDraft] = useState('');
  const [subSaving, setSubSaving] = useState(false);
  const [folderEditorOpen, setFolderEditorOpen] = useState(false);
  const [folderDraft, setFolderDraft] = useState('');
  const [folderSaving, setFolderSaving] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [textSize, setTextSize] = useState(fontSize);
  const [forceShowExplanation, setForceShowExplanation] = useState(false);
  const [eliminatedMap, setEliminatedMap] = useState<Record<string, string[]>>({});
  const [autoSubmitted, setAutoSubmitted] = useState(false);
  const [frozenDurationSec, setFrozenDurationSec] = useState<number | null>(null);
  const [answerFeedback, setAnswerFeedback] = useState<{
    qId: string;
    option: string;
    isCorrect: boolean;
    nonce: number;
  } | null>(null);
  const [equationSlotAnswers, setEquationSlotAnswers] = useState<Record<number, string>>({});
  const [equationBanner, setEquationBanner] = useState<string | null>(null);
  const [flagAnimNonce, setFlagAnimNonce] = useState(0);
  const touchSwipeRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastSavedStudyKeyRef = useRef<string>('');

  const [, setEditCount] = useState(0);
  const questionSeconds = useRef<Record<number, number>>({});
  const qId = session.questionIds[session.currentIndex];
  const question = questionsById.get(qId);
  const progress = question ? progressMap.get(qId) : undefined;

  const isExam = session.mode === 'exam';
  const isEquation = session.mode === 'equation';
  const examSubmitted = Boolean(session.submittedAt);
  const timeLimitSec = session.timeLimitSeconds;

  const computeSessionMetrics = (overrideDuration?: number) => {
    const total = session.questionIds.length;
    const durationSeconds = Math.max(
      1,
      overrideDuration ??
        session.durationSeconds ??
        frozenDurationSec ??
        Math.floor((Date.now() - session.startedAt) / 1000)
    );

    let answered = 0;
    let correct = 0;
    let currentStreak = 0;
    let bestStreak = 0;
    const missedIds: string[] = [];
    const missedIndices: number[] = [];
    const groupMap = new Map<string, { label: string; correct: number; answered: number; total: number }>();

    for (let idx = 0; idx < session.questionIds.length; idx++) {
      const id = session.questionIds[idx];
      const q = questionsById.get(id);
      if (!q) continue;
      const ans = isExam
        ? session.examAnswers[id]
        : isEquation
          ? equationSlotAnswers[idx]
          : (progressMap.get(id)?.selectedOption ?? session.studyAnswers?.[q.key] ?? session.studyAnswers?.[id]);

      const groupLabel = q.subsection ? `${q.chapter} › ${q.subsection}` : q.chapter;
      const g = groupMap.get(groupLabel) ?? { label: groupLabel, correct: 0, answered: 0, total: 0 };
      g.total += 1;

      if (ans) {
        answered += 1;
        g.answered += 1;
        if (ans === q.correct_answer) {
          correct += 1;
          g.correct += 1;
          currentStreak += 1;
          if (currentStreak > bestStreak) bestStreak = currentStreak;
        } else {
          missedIds.push(id);
          missedIndices.push(idx);
          currentStreak = 0;
        }
      } else {
        currentStreak = 0;
      }
      groupMap.set(groupLabel, g);
    }

    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
    const answeredAccuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    const efficiency = computeEfficiency(correct, answered, total, durationSeconds);
    const avgSec = answered > 0 ? Math.round(durationSeconds / answered) : 0;
    const breakdown = Array.from(groupMap.values())
      .filter((g) => g.answered > 0 || groupMap.size <= 8)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    return {
      total,
      answered,
      correct,
      missedIds,
      missedIndices,
      accuracy,
      answeredAccuracy,
      efficiency,
      avgSec,
      bestStreak,
      durationSeconds,
      breakdown,
    };
  };

  const timing = !examSubmitted && !showSummary && !(question && (isExam ? false : progressMap.get(qId)?.selectedOption));
  useEffect(() => {
    if (!timing) return;
    const idx = session.currentIndex;
    const t = window.setInterval(() => {
      questionSeconds.current[idx] = (questionSeconds.current[idx] ?? 0) + 1;
    }, 1000);
    return () => window.clearInterval(t);
  }, [timing, session.currentIndex]);

  // The interval below outlives many renders, so it must call the latest submit logic.
  // Calling the first render's copy would save a timed-out exam with no answers.
  const autoSubmitRef = useRef<(elapsed: number) => void>(() => {});
  autoSubmitRef.current = (elapsed: number) => {
    setAutoSubmitted(true);
    const m = computeSessionMetrics(elapsed);
    setFrozenDurationSec(elapsed);
    onSubmitExam(m.efficiency);
    playFinishSound(soundEnabled, m.accuracy);
    setShowSummary(true);
  };

  // Timer for active session (exam countdown/elapsed & study elapsed)
  useEffect(() => {
    if (examSubmitted) return;
    const tick = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000));
      setElapsedSec(elapsed);
      if (isExam && timeLimitSec && elapsed >= timeLimitSec && !autoSubmitted) {
        autoSubmitRef.current(elapsed);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isExam, examSubmitted, session.startedAt, timeLimitSec, autoSubmitted]);

  // Animate score ring smoothly after summary opens
  useEffect(() => {
    if (!showSummary) {
      setRingAnimated(false);
      return;
    }
    const raf = requestAnimationFrame(() => setRingAnimated(true));
    return () => cancelAnimationFrame(raf);
  }, [showSummary]);

  // Reset per-question UI state
  useEffect(() => {
    setNoteDraft(progress?.note ?? '');
    setNoteOpen(Boolean(progress?.note));
    setSubDraft(question?.subsection ?? '');
    setSubEditorOpen(false);
    setFolderDraft(progress?.bookmarkFolder ?? '');
    setFolderEditorOpen(false);
    setForceShowExplanation(false);
    setEquationBanner(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [qId, session.currentIndex]);

  const selectedOption = isExam
    ? session.examAnswers[qId]
    : isEquation
      ? equationSlotAnswers[session.currentIndex]
      : progress?.selectedOption;
  const isRevealed = isExam ? examSubmitted : Boolean(selectedOption) || forceShowExplanation;
  const isFlagged = isExam
    ? Boolean(session.examFlags[qId] ?? progress?.flagged)
    : Boolean(progress?.flagged);
  const eliminatedForQ = eliminatedMap[qId] ?? [];
  const activeEquation = EQUATION_PRESETS[equationPreset] ?? EQUATION_PRESETS.balanced;
  const equationInfo = isEquation ? computeQuestionWeight(progress, equationPreset) : null;

  const optionEntries = useMemo(() => {
    if (!question) return [];
    const entries = Object.entries(question.options);
    if (session.shuffleOptions && entries.length > 1) {
      return deterministicShuffle(
        entries,
        `${session.id}::${qId}::${isEquation ? session.currentIndex : 0}`
      );
    }
    return entries;
  }, [question, qId, session.id, session.shuffleOptions, session.currentIndex, isEquation]);

  const explanationBlocks = useMemo(
    () => parseExplanationBlocks(question?.explanation),
    [question?.explanation]
  );

  const uniqueWhyWrong = useMemo(
    () =>
      question
        ? getUniqueWhyWrong(
            question.why_others_are_wrong,
            question.explanation,
            question.correct_answer
          )
        : [],
    [question]
  );

  const handleSelectOption = (optKey: string) => {
    if (!question) return;
    if (isExam) {
      if (!examSubmitted) {
        playTapSound(soundEnabled);
        onAnswerExam(qId, optKey);
      }
      return;
    }
    if (!selectedOption) {
      const isCorrect = optKey === question.correct_answer;
      setAnswerFeedback({ qId, option: optKey, isCorrect, nonce: Date.now() });
      if (isCorrect) playCorrectSound(soundEnabled);
      else playWrongSound(soundEnabled);

      if (isEquation) {
        setEquationSlotAnswers((prev) => ({ ...prev, [session.currentIndex]: optKey }));
        const prevWrong = progress?.wrongCount ?? (progress?.selectedOption && progress.isCorrect === false ? 1 : 0);
        const prevStreak = progress?.streak ?? (progress?.isCorrect ? 1 : 0);
        const nextWrong = isCorrect ? prevWrong : prevWrong + 1;
        const nextStreak = isCorrect ? prevStreak + 1 : 0;

        const gap = onRequeueEquation?.(qId, nextWrong, isCorrect, nextStreak) ?? null;
        const target = activeEquation.targetStreak;
        if (!isCorrect) {
          setEquationBanner(
            gap ? `Boosted · returns in ~${gap} Qs` : 'Boosted · high priority'
          );
        } else if (nextStreak >= target) {
          setEquationBanner(
            `Locked · ${nextStreak} right in a row (${activeEquation.name})`
          );
        } else if (nextWrong > 0 || target >= 3) {
          setEquationBanner(
            gap
              ? `${nextStreak}/${target} right · returns in ~${gap} Qs`
              : `${nextStreak}/${target} right · ${target - nextStreak} more to lock`
          );
        } else {
          setEquationBanner(`${nextStreak}/${target} right · steady`);
        }
      }
      onAnswerStudy(question, optKey);
    }
  };

  const handleNavigate = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= session.questionIds.length || nextIdx === session.currentIndex) {
      return;
    }
    playNavigateSound(soundEnabled);
    onChangeIndex(nextIdx);
  };

  const handleToggleFlagWithSound = () => {
    if (!question) return;
    playFlagSound(soundEnabled);
    setFlagAnimNonce((n) => n + 1);
    onToggleFlag(question);
  };

  const handleFinishClick = () => {
    const nowElapsed = Math.max(1, Math.floor((Date.now() - session.startedAt) / 1000));
    const m = computeSessionMetrics(examSubmitted ? session.durationSeconds : nowElapsed);
    if (isExam && !examSubmitted) {
      setFrozenDurationSec(nowElapsed);
      onSubmitExam(m.efficiency);
    } else if (!isExam && m.answered > 0) {
      setFrozenDurationSec(nowElapsed);
      const saveKey = `${session.id}:${m.answered}:${m.correct}`;
      if (lastSavedStudyKeyRef.current !== saveKey) {
        lastSavedStudyKeyRef.current = saveKey;
        onFinishStudySession({
          correct: m.correct,
          answered: m.answered,
          total: m.total,
          accuracy: m.accuracy,
          efficiency: m.efficiency,
          durationSeconds: nowElapsed,
        });
      }
    }
    playFinishSound(soundEnabled, m.accuracy);
    setShowSummary(true);
  };

  const handleSaveSubsection = async (val: string) => {
    if (!question) return;
    setSubSaving(true);
    try {
      await onUpdateSubsection(question, val.trim());
      setSubDraft(val.trim());
      setSubEditorOpen(false);
      playTapSound(soundEnabled);
    } finally {
      setSubSaving(false);
    }
  };

  const handleSaveFolder = async (val: string) => {
    if (!question) return;
    const clean = val.trim();
    setFolderSaving(true);
    try {
      if (clean) onAddBookmarkFolder(clean);
      await onSetBookmarkFolder(question, clean);
      setFolderDraft(clean);
      setFolderEditorOpen(false);
      playTapSound(soundEnabled);
    } finally {
      setFolderSaving(false);
    }
  };

  // Keyboard shortcuts (A–F, 1–6, arrows, Space/Enter next, F flag, E explain, N note, R retry, Escape close overlays)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[aria-label="Image viewer"]')) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (subEditorOpen) setSubEditorOpen(false);
        else if (folderEditorOpen) setFolderEditorOpen(false);
        else if (showNavigator) setShowNavigator(false);
        else if (showSummary) setShowSummary(false);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      if (!question || showNavigator || showSummary) return;

      if (key === 'arrowright' && session.currentIndex < session.questionIds.length - 1) {
        handleNavigate(session.currentIndex + 1);
      } else if (key === 'arrowleft' && session.currentIndex > 0) {
        handleNavigate(session.currentIndex - 1);
      } else if (
        (key === ' ' || key === 'enter') &&
        isRevealed &&
        session.currentIndex < session.questionIds.length - 1
      ) {
        e.preventDefault();
        handleNavigate(session.currentIndex + 1);
      } else if (key === 'f') {
        handleToggleFlagWithSound();
      } else if (key === 'n') {
        setNoteOpen((v) => !v);
      } else if (key === 'r' && !isExam && !isEquation && selectedOption) {
        onResetQuestion(question);
      } else if (key === 'e' && !isExam) {
        setForceShowExplanation((v) => !v);
      } else if (!isRevealed || isExam) {
        const numMap: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5 };
        let chosen = '';
        if (key in numMap && optionEntries[numMap[key]]) {
          chosen = optionEntries[numMap[key]][0];
        } else if (['a', 'b', 'c', 'd', 'e', 'f'].includes(key)) {
          const upper = key.toUpperCase();
          if (question.options[upper] !== undefined) chosen = upper;
        }
        if (chosen) {
          handleSelectOption(chosen);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    question,
    qId,
    optionEntries,
    session.currentIndex,
    session.questionIds.length,
    isExam,
    isEquation,
    examSubmitted,
    isRevealed,
    selectedOption,
    showNavigator,
    showSummary,
    subEditorOpen,
    folderEditorOpen,
    soundEnabled,
  ]);

  if (!question) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-base font-semibold">No questions available in this session.</p>
        <button
          type="button"
          onClick={onExit}
          className="mt-4 min-h-[44px] rounded-xl bg-[#007AFF] px-5 text-sm font-semibold text-white"
        >
          Back
        </button>
      </div>
    );
  }

  const stemClass =
    textSize === 'large'
      ? 'text-[19px] leading-[1.65]'
      : textSize === 'compact'
        ? 'text-[15px] leading-[1.55]'
        : 'text-[16.5px] leading-[1.62]';

  const optTextClass =
    textSize === 'large'
      ? 'text-[16.5px] leading-snug'
      : textSize === 'compact'
        ? 'text-[14px] leading-snug'
        : 'text-[15px] leading-snug';

  const toggleEliminate = (optKey: string) => {
    playTapSound(soundEnabled);
    setEliminatedMap((prev) => {
      const list = prev[qId] ?? [];
      const next = list.includes(optKey)
        ? list.filter((k) => k !== optKey)
        : [...list, optKey];
      return { ...prev, [qId]: next };
    });
  };

  const formatTimer = (sec: number) => {
    const safe = Math.max(0, sec);
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const remainingSec = timeLimitSec ? Math.max(0, timeLimitSec - elapsedSec) : null;
  const lowTime = remainingSec !== null && remainingSec <= 120;
  const isLastQuestion = session.currentIndex >= session.questionIds.length - 1;
  const examAnsweredCount = Object.keys(session.examAnswers).length;
  const summaryStats = showSummary ? computeSessionMetrics() : null;

  const liveStats = useMemo(() => {
    let answered = 0;
    let correct = 0;
    let streak = 0;
    for (let idx = 0; idx < session.questionIds.length; idx++) {
      const id = session.questionIds[idx];
      const q = questionsById.get(id);
      if (!q) continue;
      const ans = isExam
        ? session.examAnswers[id]
        : isEquation
          ? equationSlotAnswers[idx]
          : (progressMap.get(id)?.selectedOption ?? session.studyAnswers?.[q.key] ?? session.studyAnswers?.[id]);
      if (ans) {
        answered++;
        if (ans === q.correct_answer) {
          correct++;
          streak++;
        } else {
          streak = 0;
        }
      }
    }
    return {
      answered,
      correct,
      streak,
      accuracy: answered > 0 ? Math.round((correct / answered) * 100) : null,
    };
  }, [
    session.questionIds,
    session.examAnswers,
    session.studyAnswers,
    questionsById,
    progressMap,
    equationSlotAnswers,
    isExam,
    isEquation,
  ]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchSwipeRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchSwipeRef.current;
    touchSwipeRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    if (showNavigator || showSummary || subEditorOpen || folderEditorOpen || noteOpen) return;
    const dt = Date.now() - start.time;
    if (dt > 500) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 74 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      if (dx < 0 && !isLastQuestion) {
        handleNavigate(session.currentIndex + 1);
      } else if (dx > 0 && session.currentIndex > 0) {
        handleNavigate(session.currentIndex - 1);
      }
    }
  };

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = summaryStats
    ? ringCircumference * (1 - (ringAnimated ? summaryStats.accuracy / 100 : 0))
    : ringCircumference;

  return (
    <div className="relative flex min-h-[100dvh] flex-col">
      {/* Compact Sticky Top Bar */}
      <header className="ios-glass sticky top-0 z-30 border-b ios-separator pt-safe">
        <div className="mx-auto flex h-11 max-w-6xl items-center justify-between gap-2 px-2 sm:h-12 sm:px-4">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[44px] items-center gap-0.5 rounded-xl px-2 text-sm font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/8 active:scale-[0.97] whitespace-nowrap shrink-0 dark:text-[#409CFF]"
          >
            <ChevronLeft className="h-5 w-5" />
            <span>Back</span>
          </button>

          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-sm font-semibold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
              {session.currentIndex + 1} / {session.questionIds.length}
              {!isExam && liveStats.accuracy !== null ? (
                <span className="ml-2 text-xs font-medium text-[#5C5C60] dark:text-[#AEAEB2]">
                  · {liveStats.accuracy}%
                </span>
              ) : null}
            </p>
            <p className="truncate text-[11px] text-[#636366] dark:text-[#AEAEB2]">
              {isExam && !examSubmitted ? (
                <span
                  className={`inline-flex items-center gap-1 tabular-nums ${
                    lowTime ? 'font-semibold text-[#D93025] dark:text-[#FF453A]' : ''
                  }`}
                >
                  <Clock className="h-3 w-3" />
                  {remainingSec !== null
                    ? `${formatTimer(remainingSec)} left`
                    : formatTimer(elapsedSec)}{' '}
                  · {examAnsweredCount} answered
                </span>
              ) : isEquation ? (
                session.multiDeckNames?.[question.deckId]
                  ? `${session.multiDeckNames[question.deckId]} · ${question.chapter}`
                  : question.subsection
                    ? `${question.chapter} › ${question.subsection}`
                    : question.chapter
              ) : question.subsection ? (
                `${question.chapter} › ${question.subsection}`
              ) : (
                question.chapter
              )}
            </p>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute sounds' : 'Enable sounds'}
              title={soundEnabled ? 'Sound on' : 'Sound muted'}
              className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl text-[#636366] transition-colors hover:bg-[#767680]/10 dark:text-[#AEAEB2]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleToggleFlagWithSound}
              aria-label={isFlagged ? 'Remove flag' : 'Flag question'}
              className={`flex h-11 w-10 items-center justify-center rounded-xl transition-colors ${
                isFlagged
                  ? 'text-[#FF9500] dark:text-[#FF9F0A]'
                  : 'text-[#636366] hover:bg-[#767680]/10 dark:text-[#AEAEB2]'
              }`}
            >
              <Bookmark
                key={flagAnimNonce}
                className={`h-5 w-5 ${isFlagged ? 'fill-current' : ''} ${
                  flagAnimNonce > 0 ? 'animate-bookmark-pop' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => setShowNavigator(true)}
              aria-label="Question navigator"
              className="flex h-11 w-10 items-center justify-center rounded-xl text-[#636366] transition-colors hover:bg-[#767680]/10 dark:text-[#AEAEB2]"
            >
              <Grid3x3 className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="h-[2px] w-full bg-[#E5E5EA]/70 dark:bg-[#2C2C2E]">
          <div
            className="h-full bg-[#007AFF] transition-[width] duration-300 ease-out dark:bg-[#0A84FF]"
            style={{
              width: `${((session.currentIndex + 1) / session.questionIds.length) * 100}%`,
            }}
          />
        </div>
      </header>

      {/* Main Anchored Stage (zero layout jump when selecting options) */}
      <main
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pt-6"
      >
        <div
          key={`${qId}-${session.currentIndex}`}
          className="grid gap-5 lg:grid-cols-12 lg:items-start animate-question-in"
        >
          {/* Left Column: Question Stem + Images + Options */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <article className="ios-card p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b ios-separator pb-3 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className="truncate font-medium tabular-nums">
                    {session.multiDeckNames?.[question.deckId]
                      ? `${session.multiDeckNames[question.deckId]} · `
                      : ''}
                    {question.id} · {question.chapter}
                    {question.pdf_page ? ` · p.${question.pdf_page}` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSubDraft(question.subsection ?? '');
                      setFolderEditorOpen(false);
                      setSubEditorOpen((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[#007AFF] hover:underline whitespace-nowrap dark:text-[#409CFF]"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>{question.subsection ? question.subsection : 'Subsection'}</span>
                  </button>
                  {isFlagged && (
                    <button
                      type="button"
                      onClick={() => {
                        setFolderDraft(progress?.bookmarkFolder ?? '');
                        setSubEditorOpen(false);
                        setFolderEditorOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#B25E09] hover:underline whitespace-nowrap dark:text-[#FF9F0A]"
                    >
                      <Folder className="h-3.5 w-3.5" />
                      <span>
                        {progress?.bookmarkFolder?.trim() ? progress.bookmarkFolder.trim() : 'Folder'}
                      </span>
                    </button>
                  )}
                  {!isExam && !isEquation && selectedOption && (
                    <button
                      type="button"
                      onClick={() => onResetQuestion(question)}
                      className="inline-flex items-center gap-1 font-semibold text-[#007AFF] hover:underline whitespace-nowrap dark:text-[#409CFF]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  )}
                </div>
              </div>

              {isEquation && equationInfo && (
                <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold tabular-nums">
                  <span
                    className={
                      equationInfo.stage === 'priority'
                        ? 'text-[#D93025] dark:text-[#FF453A]'
                        : equationInfo.stage === 'cooled'
                          ? 'text-[#1E8E3E] dark:text-[#30D158]'
                          : 'text-[#007AFF] dark:text-[#409CFF]'
                    }
                  >
                    {equationBanner ?? equationInfo.label}
                  </span>
                </div>
              )}

              {/* Inline Subsection Editor */}
              {subEditorOpen && (
                <div className="mt-3 rounded-xl bg-[#F2F2F7] p-3 animate-fade-in dark:bg-[#2C2C2E]">
                  <label className="block text-[11px] font-semibold text-[#636366] dark:text-[#AEAEB2]">
                    Assign subsection for {question.id}
                  </label>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={subDraft}
                      onChange={(e) => setSubDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveSubsection(subDraft);
                        if (e.key === 'Escape') setSubEditorOpen(false);
                      }}
                      placeholder="e.g., Trauma, Hernia, Endocrine"
                      className="min-h-[38px] min-w-0 flex-1 rounded-lg bg-white px-3 text-xs text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
                    />
                    <button
                      type="button"
                      disabled={subSaving}
                      onClick={() => handleSaveSubsection(subDraft)}
                      className="min-h-[38px] rounded-lg bg-[#007AFF] px-3 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50 dark:bg-[#0A84FF]"
                    >
                      Save
                    </button>
                    {question.subsection && (
                      <button
                        type="button"
                        disabled={subSaving}
                        onClick={() => handleSaveSubsection('')}
                        className="min-h-[38px] rounded-lg bg-[#767680]/15 px-2.5 text-xs font-semibold text-[#5C5C60] whitespace-nowrap dark:bg-[#3A3A3C] dark:text-[#E5E5EA]"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {allSubsections.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {allSubsections.slice(0, 12).map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => handleSaveSubsection(sub)}
                          className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#1C1C1E] hover:bg-[#007AFF]/10 hover:text-[#007AFF] dark:bg-[#1C1C1E] dark:text-[#E5E5EA]"
                        >
                          {sub}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Inline Bookmark Folder Editor */}
              {isFlagged && folderEditorOpen && (
                <div className="mt-3 rounded-xl bg-[#FF9500]/10 p-3 animate-fade-in dark:bg-[#FF9F0A]/14">
                  <label className="block text-[11px] font-semibold text-[#8C4A05] dark:text-[#FFD60A]">
                    Bookmark folder for {question.id}
                  </label>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={folderDraft}
                      onChange={(e) => setFolderDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveFolder(folderDraft);
                        if (e.key === 'Escape') setFolderEditorOpen(false);
                      }}
                      placeholder="e.g., High Yield, Exam Trap"
                      className="min-h-[38px] min-w-0 flex-1 rounded-lg bg-white px-3 text-xs text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#FF9500] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
                    />
                    <button
                      type="button"
                      disabled={folderSaving}
                      onClick={() => handleSaveFolder(folderDraft)}
                      className="min-h-[38px] rounded-lg bg-[#FF9500] px-3 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50 dark:bg-[#FF9F0A] dark:text-black"
                    >
                      Save
                    </button>
                    {progress?.bookmarkFolder && (
                      <button
                        type="button"
                        disabled={folderSaving}
                        onClick={() => handleSaveFolder('')}
                        className="min-h-[38px] rounded-lg bg-[#767680]/15 px-2.5 text-xs font-semibold text-[#5C5C60] whitespace-nowrap dark:bg-[#3A3A3C] dark:text-[#E5E5EA]"
                      >
                        Unfile
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Array.from(new Set([...bookmarkFolders, ...BOOKMARK_FOLDER_PRESETS])).map(
                      (folderName) => {
                        const isCurrent =
                          progress?.bookmarkFolder?.trim().toLowerCase() ===
                          folderName.toLowerCase();
                        return (
                          <button
                            key={folderName}
                            type="button"
                            onClick={() => handleSaveFolder(folderName)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              isCurrent
                                ? 'bg-[#FF9500] text-white dark:bg-[#FF9F0A] dark:text-black'
                                : 'bg-white text-[#1C1C1E] hover:bg-[#FF9500]/15 dark:bg-[#1C1C1E] dark:text-[#E5E5EA]'
                            }`}
                          >
                            {folderName}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

              <QuestionTools
                canEdit={!isExam || examSubmitted}
                onEdited={() => setEditCount((n) => n + 1)}
                key={`${qId}-${session.currentIndex}`}
                question={question}
                answered={Boolean(selectedOption)}
                onCycleTextSize={() =>
                  setTextSize((v) => (v === 'compact' ? 'default' : v === 'default' ? 'large' : 'compact'))
                }
              />

              <RichStem
                className={`mt-3.5 font-normal text-[#1C1C1E] wrap-anywhere dark:text-[#F5F5F7] ${stemClass}`}
                text={question.question}
              />

              {question.notes && question.notes.length > 0 && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#FF9500]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[#8C4A05] dark:bg-[#FF9F0A]/14 dark:text-[#FFD60A]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{question.notes.join(' · ')}</span>
                </div>
              )}

              {question.question_images.length > 0 && (
                <div className="mt-5">
                  <ImageGallery
                    deckId={question.deckId || deckId}
                    paths={question.question_images}
                    label="Question Figure"
                    onAttachImages={onAttachImages}
                    imageVersion={imageVersion}
                  />
                </div>
              )}
            </article>

            {/* Options with optional Strike-Out elimination */}
            <div className="space-y-2.5" role="radiogroup" aria-label="Answer choices">
              {optionEntries.map(([key, text], displayIdx) => {
                const displayLetter = session.shuffleOptions
                  ? String.fromCharCode(65 + displayIdx)
                  : key;
                const isSelected = selectedOption === key;
                const isCorrectKey = key === question.correct_answer;
                const isEliminated = eliminatedForQ.includes(key) && !isRevealed;
                const isAnimatedPick =
                  !isExam &&
                  answerFeedback &&
                  answerFeedback.qId === qId &&
                  answerFeedback.option === key;
                const feedbackAnimClass = isAnimatedPick
                  ? answerFeedback.isCorrect
                    ? 'animate-correct-pop'
                    : 'animate-option-shake'
                  : '';

                let containerStyle =
                  'bg-white/95 hover:bg-white shadow-[var(--card-shadow)] border border-white/80 dark:bg-[#1C1C1E]/92 dark:hover:bg-[#2C2C2E] dark:border-white/9';
                let badgeStyle =
                  'bg-[#F2F2F7] text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]';
                let stateIcon: React.ReactNode = null;
                let stateLabel = '';

                if (isRevealed) {
                  if (isCorrectKey) {
                    containerStyle =
                      'bg-[#34C759]/11 ring-1 ring-inset ring-[#34C759]/65 dark:bg-[#30D158]/15 dark:ring-[#30D158]/65';
                    badgeStyle = 'bg-[#1E8E3E] text-white dark:bg-[#30D158] dark:text-black';
                    stateIcon = (
                      <Check className="h-4 w-4 shrink-0 text-[#1E8E3E] dark:text-[#30D158]" />
                    );
                    stateLabel = isSelected ? 'Your answer · Correct' : 'Correct answer';
                  } else if (isSelected && !isCorrectKey) {
                    containerStyle =
                      'bg-[#FF3B30]/10 ring-1 ring-inset ring-[#FF3B30]/60 dark:bg-[#FF453A]/15 dark:ring-[#FF453A]/60';
                    badgeStyle = 'bg-[#D93025] text-white dark:bg-[#FF453A] dark:text-black';
                    stateIcon = (
                      <X className="h-4 w-4 shrink-0 text-[#D93025] dark:text-[#FF453A]" />
                    );
                    stateLabel = 'Your answer · Incorrect';
                  } else {
                    containerStyle =
                      'bg-white/60 border border-black/4 opacity-75 dark:bg-[#1C1C1E]/60 dark:border-white/5';
                  }
                } else if (isSelected) {
                  containerStyle =
                    'bg-[#007AFF]/10 ring-1 ring-inset ring-[#007AFF] dark:bg-[#0A84FF]/18 dark:ring-[#0A84FF]';
                  badgeStyle = 'bg-[#007AFF] text-white dark:bg-[#0A84FF]';
                }

                return (
                  <div
                    key={isAnimatedPick ? `${key}-${answerFeedback.nonce}` : key}
                    style={{ animationDelay: `${Math.min(displayIdx, 5) * 32}ms` }}
                    className={`group flex items-stretch gap-1 rounded-2xl transition-all duration-200 ${containerStyle} ${
                      isAnimatedPick ? feedbackAnimClass : 'animate-option-in'
                    } ${isEliminated ? 'opacity-50' : ''}`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={isRevealed && !isExam}
                      onClick={() => handleSelectOption(key)}
                      className="flex min-w-0 flex-1 items-start gap-3.5 p-4 text-left min-h-[58px] transition-transform active:scale-[0.985] disabled:active:scale-100"
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-transform duration-150 group-hover:scale-105 ${badgeStyle}`}
                      >
                        {displayLetter}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span
                          className={`block text-[#1C1C1E] wrap-anywhere dark:text-[#F5F5F7] ${optTextClass} ${
                            isEliminated ? 'line-through' : ''
                          }`}
                        >
                          {text}
                        </span>
                        {stateLabel && (
                          <span
                            className={`mt-1.5 inline-flex items-center gap-1 text-xs font-semibold animate-fade-in ${
                              isCorrectKey
                                ? 'text-[#1E8E3E] dark:text-[#30D158]'
                                : 'text-[#D93025] dark:text-[#FF453A]'
                            }`}
                          >
                            {stateIcon}
                            {stateLabel}
                          </span>
                        )}
                      </div>
                    </button>
                    {!isRevealed && (
                      <button
                        type="button"
                        onClick={() => toggleEliminate(key)}
                        aria-label={
                          isEliminated
                            ? `Restore option ${displayLetter}`
                            : `Cross out option ${displayLetter}`
                        }
                        title={isEliminated ? 'Restore choice' : 'Eliminate choice'}
                        className={`mr-1.5 my-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all ${
                          isEliminated
                            ? 'bg-[#007AFF]/12 text-[#007AFF] opacity-100 dark:bg-[#0A84FF]/20 dark:text-[#409CFF]'
                            : 'text-[#AEAEB2] opacity-60 sm:opacity-45 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-[#767680]/10 hover:text-[#5C5C60] dark:hover:text-[#F5F5F7]'
                        }`}
                      >
                        <Strikethrough className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Confidence Rating (Study Mode after answering) */}
            {!isExam && selectedOption && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/85 px-4 py-2.5 shadow-sm animate-reveal-panel dark:bg-[#1C1C1E]/90">
                <span className="text-xs font-medium text-[#5C5C60] dark:text-[#AEAEB2]">
                  How confident?
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['again', 'Again', 'bg-[#FF3B30]/12 text-[#D93025] dark:bg-[#FF453A]/20 dark:text-[#FF453A]'],
                      ['hard', 'Hard', 'bg-[#FF9500]/14 text-[#B25E09] dark:bg-[#FF9F0A]/20 dark:text-[#FF9F0A]'],
                      ['good', 'Got it', 'bg-[#34C759]/14 text-[#1E8E3E] dark:bg-[#30D158]/20 dark:text-[#30D158]'],
                    ] as const
                  ).map(([val, label, activeCls]) => {
                    const isActive = progress?.confidence === val;
                    const days = previewIntervalDays(progress, val);
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          playTapSound(soundEnabled);
                          onSetConfidence(question, val);
                        }}
                        className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-all active:scale-95 tabular-nums whitespace-nowrap ${
                          isActive
                            ? `${activeCls} ring-1 ring-current`
                            : 'bg-[#767680]/10 text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                        }`}
                      >
                        {label} · {formatIntervalLabel(days)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Secondary actions under options */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {!isExam && !isRevealed && (
                <button
                  type="button"
                  onClick={() => setForceShowExplanation(true)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-black/5 bg-white px-4 text-xs font-semibold text-[#1C1C1E] shadow-sm transition-all hover:bg-[#E5E5EA]/70 active:scale-[0.97] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:border-white/10"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Reveal Explanation
                </button>
              )}
              <button
                type="button"
                onClick={() => setNoteOpen((v) => !v)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-black/5 bg-white px-4 text-xs font-semibold text-[#1C1C1E] shadow-sm transition-all hover:bg-[#E5E5EA]/70 active:scale-[0.97] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:border-white/10"
              >
                <StickyNote className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#409CFF]" />
                {progress?.note ? 'Edit Note' : 'Add Note'}
              </button>
            </div>

            {/* Personal Note Editor */}
            {noteOpen && (
              <div className="ios-card p-4 animate-reveal-panel">
                <label className="block text-xs font-semibold text-[#636366] dark:text-[#AEAEB2]">
                  Personal Study Note (saved offline)
                </label>
                <textarea
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onBlur={() => {
                    if (noteDraft !== (progress?.note ?? '')) {
                      onSaveNote(question, noteDraft);
                    }
                  }}
                  rows={3}
                  placeholder="Write a mnemonic, key takeaway, or reminder…"
                  className="mt-2 w-full rounded-xl bg-[#F2F2F7] px-3.5 py-2.5 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                />
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onSaveNote(question, noteDraft)}
                    className="min-h-[36px] rounded-lg bg-[#007AFF] px-3.5 text-xs font-semibold text-white dark:bg-[#0A84FF]"
                  >
                    Save Note
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column (Desktop always anchored) / Below Options (Mobile once revealed) */}
          <aside className="min-w-0 space-y-4 lg:col-span-5 lg:sticky lg:top-[4.25rem] lg:max-h-[calc(100dvh-9.5rem)] lg:overflow-y-auto lg:pr-0.5">
            {isRevealed ? (
              <div className="ios-card p-5 sm:p-6 animate-reveal-panel">
                <div className="flex items-start gap-2.5 border-b ios-separator pb-3.5">
                  {selectedOption === question.correct_answer ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1E8E3E] dark:text-[#30D158]" />
                  ) : selectedOption ? (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D93025] dark:text-[#FF453A]" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#007AFF] dark:text-[#409CFF]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#636366] dark:text-[#AEAEB2]">
                      {selectedOption === question.correct_answer
                        ? 'Correct'
                        : selectedOption
                          ? 'Incorrect'
                          : 'Explanation'}
                    </p>
                    <h2 className="mt-0.5 text-base font-semibold leading-snug text-[#1C1C1E] wrap-anywhere dark:text-[#F5F5F7]">
                      Answer: {question.correct_answer}
                      {question.options[question.correct_answer]
                        ? ` · ${question.options[question.correct_answer]}`
                        : ''}
                    </h2>
                  </div>
                </div>

                {explanationBlocks.length > 0 ? (
                  <div className="mt-4 space-y-2.5 text-[14.5px] leading-[1.65] text-[#2C2C2E] wrap-anywhere dark:text-[#E5E5EA]">
                    {explanationBlocks.map((b, i) => {
                      if (b.type === 'heading') {
                        return (
                          <h3
                            key={i}
                            className="pt-2 text-xs font-bold tracking-wide text-[#636366] dark:text-[#AEAEB2]"
                          >
                            {b.text}
                          </h3>
                        );
                      }
                      if (b.type === 'bullet') {
                        return (
                          <div key={i} className="flex items-start gap-2.5 pl-1">
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#007AFF] dark:bg-[#0A84FF]" />
                            <span>{b.text}</span>
                          </div>
                        );
                      }
                      if (b.type === 'table') {
                        return <DataTable key={i} header={b.header} rows={b.rows ?? []} />;
                      }
                      return <p key={i}>{b.text}</p>;
                    })}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-[#636366] dark:text-[#AEAEB2]">
                    No additional explanation text provided for this question.
                  </p>
                )}

                {uniqueWhyWrong.length > 0 && (
                  <div className="mt-5 border-t ios-separator pt-4">
                    <h3 className="text-xs font-bold text-[#636366] dark:text-[#AEAEB2]">
                      Why other options are wrong
                    </h3>
                    <div className="mt-2.5 space-y-2">
                      {uniqueWhyWrong.map((item) => (
                        <div
                          key={item.option}
                          className="rounded-xl bg-[#767680]/6 px-3 py-2.5 text-sm leading-relaxed text-[#2C2C2E] wrap-anywhere dark:bg-[#2C2C2E]/70 dark:text-[#E5E5EA]"
                        >
                          <span className="font-semibold text-[#D93025] dark:text-[#FF453A]">
                            Option {item.option}:{' '}
                          </span>
                          <span>{item.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {question.explanation_images.length > 0 && (
                  <div className="mt-5 border-t ios-separator pt-4">
                    <ImageGallery
                      deckId={question.deckId || deckId}
                      paths={question.explanation_images}
                      label="Explanation Figure"
                      onAttachImages={onAttachImages}
                      imageVersion={imageVersion}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden lg:block ios-card p-5 space-y-4">
                <div>
                  <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                    {session.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                    Select an answer choice to reveal the full explanation and distractor breakdown.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2.5 border-t ios-separator pt-4 text-center">
                  <div>
                    <p className="text-lg font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                      {liveStats.answered}
                    </p>
                    <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Answered</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-[#007AFF] tabular-nums dark:text-[#409CFF]">
                      {isExam && !examSubmitted
                        ? 'Hidden'
                        : liveStats.accuracy !== null
                          ? `${liveStats.accuracy}%`
                          : '—'}
                    </p>
                    <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Accuracy</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-[#1E8E3E] tabular-nums dark:text-[#30D158]">
                      {isExam && !examSubmitted ? '—' : liveStats.streak}
                    </p>
                    <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Streak</p>
                  </div>
                </div>

                <div className="border-t ios-separator pt-3.5 text-[11px] text-[#636366] dark:text-[#AEAEB2]">
                  Shortcuts: A–E answer · Space next · F bookmark · N note · E explain
                </div>
              </div>
            )}
          </aside>
        </div>
      </main>

      {/* Floating Liquid Glass Bottom Action Dock */}
      <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.45rem,env(safe-area-inset-bottom))]">
        <div className="ios-glass-dock pointer-events-auto mx-auto flex h-[48px] max-w-6xl items-center justify-between gap-2 rounded-[24px] px-1.5 sm:h-[54px] sm:gap-3 sm:px-3">
          <button
            type="button"
            disabled={session.currentIndex === 0}
            onClick={() => handleNavigate(session.currentIndex - 1)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-[18px] bg-[#767680]/10 px-3.5 text-sm font-semibold text-[#1C1C1E] transition-all hover:bg-[#767680]/16 active:scale-[0.96] disabled:opacity-35 whitespace-nowrap sm:px-4 dark:bg-white/10 dark:text-[#F5F5F7]"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Prev</span>
          </button>

          {!isLastQuestion && (
            <button
              type="button"
              onClick={handleFinishClick}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[18px] bg-[#34C759]/12 px-4 text-sm font-semibold text-[#1E8E3E] transition-all hover:bg-[#34C759]/20 active:scale-[0.96] whitespace-nowrap dark:bg-[#30D158]/16 dark:text-[#30D158]"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{examSubmitted ? 'Score' : 'Finish'}</span>
            </button>
          )}

          {isLastQuestion ? (
            <button
              type="button"
              onClick={handleFinishClick}
              className="inline-flex min-h-[40px] min-w-[116px] items-center justify-center gap-1.5 rounded-[18px] bg-[#1E8E3E] px-5 text-sm font-semibold text-white shadow-[0_6px_16px_-6px_rgba(30,142,62,0.55)] transition-all hover:bg-[#197834] active:scale-[0.96] whitespace-nowrap dark:bg-[#30D158] dark:text-black"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{examSubmitted ? 'View Score' : 'Finish'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNavigate(session.currentIndex + 1)}
              className="inline-flex min-h-[40px] min-w-[104px] items-center justify-center gap-1 rounded-[18px] bg-[#007AFF] px-4 text-sm font-semibold text-white shadow-[0_6px_16px_-6px_rgba(0,122,255,0.55)] transition-all hover:bg-[#0062CC] active:scale-[0.96] whitespace-nowrap sm:min-w-[116px] sm:px-5 dark:bg-[#0A84FF]"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </footer>

      {/* Question Navigator Sheet */}
      {showNavigator && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
          onClick={() => setShowNavigator(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Question navigator"
            className="flex max-h-[85dvh] w-full max-w-xl flex-col rounded-t-[28px] bg-[#F2F2F7] shadow-2xl sm:rounded-[24px] animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 border-b ios-separator px-5 pt-3 pb-4">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />
              <div className="flex items-center justify-between gap-2">
                <h2 className="min-w-0 flex-1 truncate text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  {session.title}
                </h2>
                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-label={soundEnabled ? 'Mute sounds' : 'Enable sounds'}
                  title={soundEnabled ? 'Sound on' : 'Sound muted'}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                    soundEnabled
                      ? 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#409CFF]'
                      : 'bg-[#E5E5EA] text-[#636366] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                  }`}
                >
                  {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setShowNavigator(false)}
                  aria-label="Close navigator"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E5E5EA] text-[#636366] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 grid grid-cols-4 rounded-[10px] bg-[#767680]/12 p-[3px] dark:bg-[#2C2C2E]">
                {(
                  [
                    ['all', 'All'],
                    ['unanswered', 'Open'],
                    ['incorrect', 'Wrong'],
                    ['flagged', 'Flagged'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setNavFilter(k)}
                    className={`min-h-[34px] rounded-[7px] text-xs font-semibold ${
                      navFilter === k
                        ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                        : 'text-[#636366] dark:text-[#AEAEB2]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const tiles = session.questionIds
                .map((id, idx) => {
                  const p = progressMap.get(id);
                  const q = questionsById.get(id);
                  const ans = isExam
                    ? session.examAnswers[id]
                    : isEquation
                      ? equationSlotAnswers[idx]
                      : p?.selectedOption;
                  const corr = isExam || isEquation
                    ? ans !== undefined && q?.correct_answer === ans
                    : p?.isCorrect;
                  const flag = isExam
                    ? Boolean(session.examFlags[id] ?? p?.flagged)
                    : Boolean(p?.flagged);

                  if (navFilter === 'unanswered' && ans) return null;
                  if (navFilter === 'incorrect' && (!ans || corr || (isExam && !examSubmitted)))
                    return null;
                  if (navFilter === 'flagged' && !flag) return null;

                  let tileClass = 'bg-white text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]';
                  if (isExam && !examSubmitted && ans) {
                    tileClass = 'bg-[#007AFF] text-white dark:bg-[#0A84FF]';
                  } else if (ans && corr) {
                    tileClass =
                      'bg-[#34C759]/20 text-[#1E8E3E] dark:bg-[#30D158]/22 dark:text-[#30D158]';
                  } else if (ans && !corr) {
                    tileClass =
                      'bg-[#FF3B30]/18 text-[#D93025] dark:bg-[#FF453A]/22 dark:text-[#FF453A]';
                  }

                  const isCurrent = idx === session.currentIndex;
                  return (
                    <button
                      key={`${id}-${idx}`}
                      type="button"
                      onClick={() => {
                        handleNavigate(idx);
                        setShowNavigator(false);
                      }}
                      className={`relative flex h-11 items-center justify-center rounded-xl text-xs font-semibold tabular-nums transition-transform active:scale-95 ${tileClass} ${
                        isCurrent ? 'ring-2 ring-[#007AFF] dark:ring-[#0A84FF]' : ''
                      }`}
                    >
                      {idx + 1}
                      {flag && (
                        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#FF9500]" />
                      )}
                    </button>
                  );
                })
                .filter(Boolean);

              if (tiles.length === 0) {
                const emptyCopy =
                  navFilter === 'unanswered'
                    ? 'Every question in this session has been answered.'
                    : navFilter === 'incorrect'
                      ? isExam && !examSubmitted
                        ? 'Finish and submit the exam to inspect incorrect answers.'
                        : 'No missed questions in this session yet.'
                      : 'No flagged questions in this session yet.';
                return (
                  <div className="px-5 py-12 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
                    {emptyCopy}
                  </div>
                );
              }

              return (
                <div className="grid auto-rows-min content-start grid-cols-5 gap-2 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:grid-cols-8">
                  {tiles}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Unified Session Complete Summary Sheet */}
      {showSummary && summaryStats && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
          onClick={() => setShowSummary(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Session results"
            className="relative max-h-[90dvh] w-full max-w-md overflow-x-hidden overflow-y-auto rounded-t-[28px] bg-white p-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
            onClick={(e) => e.stopPropagation()}
          >
            {summaryStats.accuracy >= 70 && (
              <div className="pointer-events-none absolute inset-x-0 top-0 h-44 overflow-hidden" aria-hidden="true">
                {CONFETTI_PIECES.map((piece, idx) => (
                  <span
                    key={idx}
                    className="confetti-piece"
                    style={{
                      left: piece.left,
                      backgroundColor: piece.color,
                      animationDelay: piece.delay,
                      transform: `rotate(${piece.rotate})`,
                    }}
                  />
                ))}
              </div>
            )}

            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />

            <div className="relative flex flex-col items-center text-center">
              <div className="relative flex h-28 w-28 items-center justify-center">
                <svg className="-rotate-90 h-28 w-28" viewBox="0 0 108 108">
                  <circle
                    cx="54"
                    cy="54"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="9"
                    className="text-[#E5E5EA] dark:text-[#2C2C2E]"
                  />
                  <circle
                    cx="54"
                    cy="54"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className={`transition-[stroke-dashoffset] duration-700 ease-out ${
                      summaryStats.accuracy >= 75
                        ? 'text-[#1E8E3E] dark:text-[#30D158]'
                        : summaryStats.accuracy >= 50
                          ? 'text-[#FF9500] dark:text-[#FF9F0A]'
                          : 'text-[#D93025] dark:text-[#FF453A]'
                    }`}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold tracking-tight text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                    {summaryStats.accuracy}%
                  </span>
                  <span className="text-[11px] font-medium text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                    {summaryStats.correct}/{summaryStats.total}
                  </span>
                </div>
              </div>

              <h2 className="mt-3 text-xl font-bold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
                {summaryStats.accuracy >= 85
                  ? 'Outstanding Session'
                  : summaryStats.accuracy >= 70
                    ? 'Great Progress'
                    : isExam
                      ? 'Exam Complete'
                      : 'Session Summary'}
              </h2>
              <p className="mt-0.5 text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                {session.title} · {formatTimer(summaryStats.durationSeconds)}
              </p>
            </div>

            {/* Key Score & Efficiency Grid */}
            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-[#F2F2F7] p-3 text-center dark:bg-[#2C2C2E]">
                <p className="text-lg font-bold text-[#007AFF] tabular-nums dark:text-[#409CFF]">
                  {summaryStats.efficiency}%
                </p>
                <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Efficiency</p>
              </div>
              <div className="rounded-2xl bg-[#F2F2F7] p-3 text-center dark:bg-[#2C2C2E]">
                <p className="text-lg font-bold text-[#1E8E3E] tabular-nums dark:text-[#30D158]">
                  {summaryStats.answered > 0 ? `${summaryStats.answeredAccuracy}%` : '—'}
                </p>
                <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Accuracy</p>
              </div>
              <div className="rounded-2xl bg-[#F2F2F7] p-3 text-center dark:bg-[#2C2C2E]">
                <p className="text-lg font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                  {summaryStats.avgSec > 0 ? `${summaryStats.avgSec}s` : '—'}
                </p>
                <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Avg / Q</p>
              </div>
              <div className="rounded-2xl bg-[#F2F2F7] p-3 text-center dark:bg-[#2C2C2E]">
                <p className="text-lg font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                  {summaryStats.answered}/{summaryStats.total}
                </p>
                <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Answered</p>
              </div>
              <div className="rounded-2xl bg-[#F2F2F7] p-3 text-center dark:bg-[#2C2C2E]">
                <p className="text-lg font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                  {summaryStats.bestStreak}
                </p>
                <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Best Streak</p>
              </div>
              <div className="rounded-2xl bg-[#F2F2F7] p-3 text-center dark:bg-[#2C2C2E]">
                <p className="text-lg font-bold text-[#D93025] tabular-nums dark:text-[#FF453A]">
                  {summaryStats.missedIds.length}
                </p>
                <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Missed</p>
              </div>
            </div>

            {isExam && (
              <p className="mt-3 text-center text-xs text-[#636366] dark:text-[#AEAEB2]">
                With negative marking (+4 / −1): {summaryStats.correct * 4 - (summaryStats.answered - summaryStats.correct)} of {summaryStats.total * 4}
              </p>
            )}
            {Object.keys(questionSeconds.current).length > 0 && (
              <p className="mt-2 text-center text-xs text-[#636366] dark:text-[#AEAEB2]">
                Slowest: {Object.entries(questionSeconds.current)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 3)
                  .map(([i, sec]) => `Q${Number(i) + 1} (${sec}s)`)
                  .join(', ')}
              </p>
            )}

            {/* Chapter / Subsection Breakdown */}
            {summaryStats.breakdown.length > 0 && (
              <div className="mt-4 rounded-2xl bg-[#F2F2F7]/80 p-3.5 dark:bg-[#2C2C2E]/80">
                <p className="text-[11px] font-semibold text-[#636366] dark:text-[#AEAEB2]">
                  Section breakdown
                </p>
                <div className="mt-2 space-y-1.5">
                  {summaryStats.breakdown.map((row) => {
                    const pct = row.answered > 0 ? Math.round((row.correct / row.answered) * 100) : 0;
                    return (
                      <div key={row.label} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-[#1C1C1E] dark:text-[#F5F5F7]">
                          {row.label}
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-[#5C5C60] dark:text-[#AEAEB2]">
                          {row.correct}/{row.answered} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              {summaryStats.missedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const firstMissedIdx = summaryStats.missedIndices[0] ?? -1;
                    setShowSummary(false);
                    if (firstMissedIdx >= 0) handleNavigate(firstMissedIdx);
                    setNavFilter('incorrect');
                  }}
                  className="min-h-[46px] w-full rounded-xl bg-[#D93025] text-sm font-semibold text-white hover:bg-[#B8251C] dark:bg-[#FF453A] dark:text-black"
                >
                  Review Missed ({summaryStats.missedIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowSummary(false);
                  handleNavigate(0);
                }}
                className="min-h-[46px] w-full rounded-xl bg-[#007AFF] text-sm font-semibold text-white dark:bg-[#0A84FF]"
              >
                Review All Explanations
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSummary(false);
                  onExit();
                }}
                className="min-h-[46px] w-full rounded-xl bg-[#F2F2F7] text-sm font-semibold text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              >
                Back to Library
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

