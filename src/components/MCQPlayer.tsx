import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Grid3x3,
  Info,
  RotateCcw,
  StickyNote,
  Strikethrough,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ActiveSession,
  FontSizePref,
  QuestionProgress,
  StoredQuestion,
} from '../types';
import { getUniqueWhyWrong, parseExplanationBlocks } from '../lib/textFormat';
import { ImageGallery } from './ImageGallery';

interface MCQPlayerProps {
  deckId: string;
  session: ActiveSession;
  questionsById: Map<string, StoredQuestion>;
  progressMap: Map<string, QuestionProgress>;
  fontSize: FontSizePref;
  imageVersion: number;
  onExit: () => void;
  onChangeIndex: (idx: number) => void;
  onAnswerStudy: (question: StoredQuestion, option: string) => void;
  onResetQuestion: (question: StoredQuestion) => void;
  onSetConfidence: (question: StoredQuestion, confidence: 'again' | 'hard' | 'good') => void;
  onAnswerExam: (questionId: string, option: string) => void;
  onSubmitExam: () => void;
  onToggleFlag: (question: StoredQuestion) => void;
  onSaveNote: (question: StoredQuestion, note: string) => void;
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

export const MCQPlayer: React.FC<MCQPlayerProps> = ({
  deckId,
  session,
  questionsById,
  progressMap,
  fontSize,
  imageVersion,
  onExit,
  onChangeIndex,
  onAnswerStudy,
  onResetQuestion,
  onSetConfidence,
  onAnswerExam,
  onSubmitExam,
  onToggleFlag,
  onSaveNote,
  onAttachImages,
}) => {
  const [showNavigator, setShowNavigator] = useState(false);
  const [navFilter, setNavFilter] = useState<'all' | 'unanswered' | 'incorrect' | 'flagged'>('all');
  const [showExamSummary, setShowExamSummary] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [forceShowExplanation, setForceShowExplanation] = useState(false);
  const [eliminatedMap, setEliminatedMap] = useState<Record<string, string[]>>({});
  const [autoSubmitted, setAutoSubmitted] = useState(false);

  const qId = session.questionIds[session.currentIndex];
  const question = questionsById.get(qId);
  const progress = question ? progressMap.get(question.id) : undefined;

  const isExam = session.mode === 'exam';
  const examSubmitted = Boolean(session.submittedAt);
  const timeLimitSec = session.timeLimitSeconds;

  // Timer for active exam (counts up or down if timeLimitSeconds is set)
  useEffect(() => {
    if (!isExam || examSubmitted) return;
    const tick = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000));
      setElapsedSec(elapsed);
      if (timeLimitSec && elapsed >= timeLimitSec && !autoSubmitted) {
        setAutoSubmitted(true);
        onSubmitExam();
        setShowExamSummary(true);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isExam, examSubmitted, session.startedAt, timeLimitSec, autoSubmitted, onSubmitExam]);

  // Reset per-question UI state
  useEffect(() => {
    setNoteDraft(progress?.note ?? '');
    setNoteOpen(Boolean(progress?.note));
    setForceShowExplanation(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [qId]);

  const selectedOption = isExam ? session.examAnswers[qId] : progress?.selectedOption;
  const isRevealed = isExam ? examSubmitted : Boolean(selectedOption) || forceShowExplanation;
  const isFlagged = isExam
    ? Boolean(session.examFlags[qId] ?? progress?.flagged)
    : Boolean(progress?.flagged);
  const eliminatedForQ = eliminatedMap[qId] ?? [];

  const optionEntries = useMemo(() => {
    if (!question) return [];
    const entries = Object.entries(question.options);
    if (session.shuffleOptions && entries.length > 1) {
      return deterministicShuffle(entries, `${session.id}::${question.id}`);
    }
    return entries;
  }, [question, session.id, session.shuffleOptions]);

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

  // Keyboard shortcuts (A–F, 1–6, arrows, Space/Enter next, F flag, E explain, N note, R retry)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      if (!question || showNavigator || showExamSummary) return;

      const key = e.key.toLowerCase();
      if (key === 'arrowright' && session.currentIndex < session.questionIds.length - 1) {
        onChangeIndex(session.currentIndex + 1);
      } else if (key === 'arrowleft' && session.currentIndex > 0) {
        onChangeIndex(session.currentIndex - 1);
      } else if ((key === ' ' || key === 'enter') && isRevealed && session.currentIndex < session.questionIds.length - 1) {
        e.preventDefault();
        onChangeIndex(session.currentIndex + 1);
      } else if (key === 'f') {
        onToggleFlag(question);
      } else if (key === 'n') {
        setNoteOpen((v) => !v);
      } else if (key === 'r' && !isExam && selectedOption) {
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
          if (isExam && !examSubmitted) onAnswerExam(question.id, chosen);
          else if (!isExam && !selectedOption) onAnswerStudy(question, chosen);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    question,
    optionEntries,
    session.currentIndex,
    session.questionIds.length,
    isExam,
    examSubmitted,
    isRevealed,
    selectedOption,
    showNavigator,
    showExamSummary,
    onChangeIndex,
    onToggleFlag,
    onResetQuestion,
    onAnswerExam,
    onAnswerStudy,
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
    fontSize === 'large'
      ? 'text-[19px] leading-[1.65]'
      : fontSize === 'compact'
        ? 'text-[15px] leading-[1.55]'
        : 'text-[16.5px] leading-[1.62]';

  const optTextClass =
    fontSize === 'large'
      ? 'text-[16.5px] leading-snug'
      : fontSize === 'compact'
        ? 'text-[14px] leading-snug'
        : 'text-[15px] leading-snug';

  const handleSelectOption = (optKey: string) => {
    if (isExam) {
      if (!examSubmitted) onAnswerExam(question.id, optKey);
      return;
    }
    if (!selectedOption) {
      onAnswerStudy(question, optKey);
    }
  };

  const toggleEliminate = (optKey: string) => {
    setEliminatedMap((prev) => {
      const list = prev[qId] ?? [];
      const next = list.includes(optKey)
        ? list.filter((k) => k !== optKey)
        : [...list, optKey];
      return { ...prev, [qId]: next };
    });
  };

  const handleSubmitExamConfirm = () => {
    onSubmitExam();
    setShowExamSummary(true);
  };

  const formatTimer = (sec: number) => {
    const safe = Math.max(0, sec);
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const remainingSec = timeLimitSec ? Math.max(0, timeLimitSec - elapsedSec) : null;
  const lowTime = remainingSec !== null && remainingSec <= 120;

  const examAnsweredCount = Object.keys(session.examAnswers).length;
  const examCorrectCount = session.questionIds.reduce((acc, id) => {
    const q = questionsById.get(id);
    if (q && session.examAnswers[id] === q.correct_answer) return acc + 1;
    return acc;
  }, 0);

  return (
    <div className="relative flex min-h-[100dvh] flex-col">
      {/* Compact Sticky Top Bar (48px) */}
      <header className="ios-glass sticky top-0 z-30 border-b ios-separator pt-safe">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-2 sm:px-4">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[44px] items-center gap-0.5 rounded-xl px-2 text-sm font-semibold text-[#007AFF] hover:bg-[#007AFF]/8 whitespace-nowrap shrink-0 dark:text-[#409CFF]"
          >
            <ChevronLeft className="h-5 w-5" />
            <span>Back</span>
          </button>

          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-sm font-semibold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
              {session.currentIndex + 1} of {session.questionIds.length}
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
              ) : (
                question.chapter
              )}
            </p>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFlag(question)}
              aria-label={isFlagged ? 'Remove flag' : 'Flag question'}
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                isFlagged
                  ? 'text-[#FF9500] dark:text-[#FF9F0A]'
                  : 'text-[#636366] hover:bg-[#767680]/10 dark:text-[#AEAEB2]'
              }`}
            >
              <Bookmark className={`h-5 w-5 ${isFlagged ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setShowNavigator(true)}
              aria-label="Question navigator"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#636366] hover:bg-[#767680]/10 dark:text-[#AEAEB2]"
            >
              <Grid3x3 className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="h-[2px] w-full bg-[#E5E5EA]/70 dark:bg-[#2C2C2E]">
          <div
            className="h-full bg-[#007AFF] transition-all duration-200 dark:bg-[#0A84FF]"
            style={{
              width: `${((session.currentIndex + 1) / session.questionIds.length) * 100}%`,
            }}
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(6.25rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:pt-6">
        <div
          key={question.id}
          className={`grid gap-5 animate-question-in ${
            isRevealed ? 'lg:grid-cols-12 lg:items-start' : 'lg:grid-cols-12'
          }`}
        >
          {/* Left Column: Question Stem + Images + Options */}
          <div
            className={`min-w-0 ${
              isRevealed ? 'space-y-4 lg:col-span-7' : 'space-y-4 lg:col-span-8 lg:col-start-3'
            }`}
          >
            <article className="ios-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                <span className="truncate font-medium">
                  {question.id} · {question.chapter}
                  {question.pdf_page ? ` · p.${question.pdf_page}` : ''}
                </span>
                {!isExam && selectedOption && (
                  <button
                    type="button"
                    onClick={() => onResetQuestion(question)}
                    className="inline-flex items-center gap-1 font-semibold text-[#007AFF] hover:underline whitespace-nowrap shrink-0 dark:text-[#409CFF]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                )}
              </div>

              <p
                className={`mt-3.5 font-normal text-[#1C1C1E] wrap-anywhere dark:text-[#F5F5F7] ${stemClass}`}
              >
                {question.question}
              </p>

              {question.notes && question.notes.length > 0 && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#FF9500]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[#8C4A05] dark:bg-[#FF9F0A]/14 dark:text-[#FFD60A]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{question.notes.join(' · ')}</span>
                </div>
              )}

              {question.question_images.length > 0 && (
                <div className="mt-5">
                  <ImageGallery
                    deckId={deckId}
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
                    key={key}
                    className={`flex items-stretch gap-1 rounded-2xl transition-all duration-150 ${containerStyle} ${
                      isEliminated ? 'opacity-50' : ''
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={isRevealed && !isExam}
                      onClick={() => handleSelectOption(key)}
                      className="flex min-w-0 flex-1 items-start gap-3.5 p-4 text-left min-h-[58px] active:scale-[0.99] disabled:active:scale-100"
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${badgeStyle}`}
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
                            className={`mt-1 inline-flex items-center gap-1 text-xs font-semibold ${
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
                        className={`mr-1.5 my-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                          isEliminated
                            ? 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#409CFF]'
                            : 'text-[#AEAEB2] hover:bg-[#767680]/10 hover:text-[#5C5C60] dark:hover:text-[#F5F5F7]'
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/80 px-4 py-2.5 shadow-sm dark:bg-[#1C1C1E]/90">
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
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onSetConfidence(question, val)}
                        className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-all ${
                          isActive
                            ? `${activeCls} ring-1 ring-current`
                            : 'bg-[#767680]/10 text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Secondary actions under options */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!isExam && !isRevealed && (
                <button
                  type="button"
                  onClick={() => setForceShowExplanation(true)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-[#1C1C1E] shadow-sm hover:bg-[#E5E5EA]/70 dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:border dark:border-white/10"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Reveal Explanation
                </button>
              )}
              <button
                type="button"
                onClick={() => setNoteOpen((v) => !v)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-[#1C1C1E] shadow-sm hover:bg-[#E5E5EA]/70 dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:border dark:border-white/10"
              >
                <StickyNote className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#409CFF]" />
                {progress?.note ? 'Edit Note' : 'Add Note'}
              </button>
              {isExam && !examSubmitted && (
                <button
                  type="button"
                  onClick={handleSubmitExamConfirm}
                  className="ml-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#007AFF] px-4 text-xs font-semibold text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
                >
                  Submit Exam ({examAnsweredCount}/{session.questionIds.length})
                </button>
              )}
              {isExam && examSubmitted && (
                <button
                  type="button"
                  onClick={() => setShowExamSummary(true)}
                  className="ml-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#007AFF]/10 px-4 text-xs font-semibold text-[#007AFF] dark:bg-[#0A84FF]/15 dark:text-[#409CFF]"
                >
                  View Exam Score ({examCorrectCount}/{session.questionIds.length})
                </button>
              )}
            </div>

            {/* Personal Note Editor */}
            {noteOpen && (
              <div className="ios-card p-4 animate-fade-in">
                <label className="block text-xs font-semibold text-[#636366] dark:text-[#AEAEB2]">
                  Personal Study Note (saved offline)
                </label>
                <textarea
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onBlur={() => onSaveNote(question, noteDraft)}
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

          {/* Right Column (Desktop) / Below Options (Mobile): Explanation & Figures */}
          {isRevealed && (
            <aside className="min-w-0 space-y-4 lg:col-span-5 lg:sticky lg:top-[4.75rem] lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto lg:pr-0.5 animate-fade-in">
              <div className="ios-card p-5 sm:p-6">
                <div className="flex items-start gap-2.5">
                  {selectedOption === question.correct_answer ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1E8E3E] dark:text-[#30D158]" />
                  ) : selectedOption ? (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D93025] dark:text-[#FF453A]" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#007AFF] dark:text-[#409CFF]" />
                  )}
                  <h2 className="min-w-0 text-base font-semibold leading-snug text-[#1C1C1E] wrap-anywhere dark:text-[#F5F5F7]">
                    Answer: {question.correct_answer}
                    {question.options[question.correct_answer]
                      ? ` · ${question.options[question.correct_answer]}`
                      : ''}
                  </h2>
                </div>

                {explanationBlocks.length > 0 ? (
                  <div className="mt-4 space-y-2.5 text-[14.5px] leading-[1.62] text-[#2C2C2E] wrap-anywhere dark:text-[#E5E5EA]">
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
                      return <p key={i}>{b.text}</p>;
                    })}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-[#636366] dark:text-[#AEAEB2]">
                    No additional explanation text provided for this question.
                  </p>
                )}

                {uniqueWhyWrong.length > 0 && (
                  <div className="mt-5 border-t ios-separator pt-4">
                    <h3 className="text-xs font-bold text-[#636366] dark:text-[#AEAEB2]">
                      Why other options are wrong
                    </h3>
                    <div className="mt-2.5 space-y-2.5">
                      {uniqueWhyWrong.map((item) => (
                        <div
                          key={item.option}
                          className="text-sm leading-relaxed text-[#2C2C2E] wrap-anywhere dark:text-[#E5E5EA]"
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
                      deckId={deckId}
                      paths={question.explanation_images}
                      label="Explanation Figure"
                      onAttachImages={onAttachImages}
                      imageVersion={imageVersion}
                    />
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      </main>

      {/* Floating Liquid Glass Bottom Action Dock */}
      <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
        <div className="ios-glass-dock pointer-events-auto mx-auto flex h-[56px] max-w-6xl items-center justify-between gap-3 rounded-[26px] px-2 sm:px-3">
          <button
            type="button"
            disabled={session.currentIndex === 0}
            onClick={() => onChangeIndex(session.currentIndex - 1)}
            className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-[18px] bg-[#767680]/10 px-4 text-sm font-semibold text-[#1C1C1E] transition-all hover:bg-[#767680]/16 active:scale-[0.97] disabled:opacity-35 whitespace-nowrap dark:bg-white/10 dark:text-[#F5F5F7]"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Previous</span>
          </button>

          <span className="hidden text-xs text-[#5C5C60] sm:inline dark:text-[#AEAEB2]">
            A–E select · Enter next · F flag · N note · R retry
          </span>

          <button
            type="button"
            disabled={session.currentIndex >= session.questionIds.length - 1}
            onClick={() => {
              if (session.currentIndex < session.questionIds.length - 1) {
                onChangeIndex(session.currentIndex + 1);
              }
            }}
            className="inline-flex min-h-[42px] min-w-[116px] items-center justify-center gap-1 rounded-[18px] bg-[#007AFF] px-5 text-sm font-semibold text-white shadow-[0_6px_16px_-6px_rgba(0,122,255,0.55)] transition-all hover:bg-[#0062CC] active:scale-[0.97] disabled:opacity-35 whitespace-nowrap dark:bg-[#0A84FF]"
          >
            <span>Next</span>
            <ChevronRight className="h-4 w-4" />
          </button>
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
              <div className="flex items-center justify-between gap-3">
                <h2 className="truncate text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  {session.title}
                </h2>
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

            <div className="grid auto-rows-min content-start grid-cols-5 gap-2 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:grid-cols-8">
              {session.questionIds.map((id, idx) => {
                const p = progressMap.get(id);
                const q = questionsById.get(id);
                const ans = isExam ? session.examAnswers[id] : p?.selectedOption;
                const corr = isExam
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
                    key={id}
                    type="button"
                    onClick={() => {
                      onChangeIndex(idx);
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
              })}
            </div>
          </div>
        </div>
      )}

      {/* Exam Results Summary Sheet */}
      {showExamSummary && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
          onClick={() => setShowExamSummary(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Exam results"
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white p-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />
            <h2 className="text-xl font-bold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
              Exam Complete
            </h2>
            <p className="mt-1 text-sm text-[#636366] dark:text-[#AEAEB2]">
              Time elapsed: {formatTimer(session.durationSeconds ?? elapsedSec)}
            </p>

            <div className="mt-5 grid grid-cols-3 gap-3 rounded-2xl bg-[#F2F2F7] p-4 text-center dark:bg-[#2C2C2E]">
              <div>
                <p className="text-2xl font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                  {Math.round((examCorrectCount / session.questionIds.length) * 100)}%
                </p>
                <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">Score</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#1E8E3E] tabular-nums dark:text-[#30D158]">
                  {examCorrectCount}
                </p>
                <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">Correct</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#D93025] tabular-nums dark:text-[#FF453A]">
                  {session.questionIds.length - examCorrectCount}
                </p>
                <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">Missed</p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowExamSummary(false);
                  onChangeIndex(0);
                }}
                className="min-h-[48px] w-full rounded-xl bg-[#007AFF] text-sm font-semibold text-white dark:bg-[#0A84FF]"
              >
                Review All Explanations
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExamSummary(false);
                  onExit();
                }}
                className="min-h-[48px] w-full rounded-xl bg-[#F2F2F7] text-sm font-semibold text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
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
