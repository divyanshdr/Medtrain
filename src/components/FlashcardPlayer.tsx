import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Shuffle,
  StickyNote,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  FlashcardSession,
  FontSizePref,
  QuestionProgress,
  StoredQuestion,
} from '../types';
import { parseExplanationBlocks, getUniqueWhyWrong } from '../lib/textFormat';
import { DataTable, RichStem } from './RichText';
import { formatIntervalLabel, previewIntervalDays } from '../lib/srs';
import {
  playCorrectSound,
  playFinishSound,
  playFlagSound,
  playNavigateSound,
  playTapSound,
} from '../lib/sound';
import { ImageGallery } from './ImageGallery';

interface FlashcardPlayerProps {
  deckId: string;
  session: FlashcardSession;
  questionsById: Map<string, StoredQuestion>;
  progressMap: Map<string, QuestionProgress>;
  fontSize: FontSizePref;
  soundEnabled: boolean;
  imageVersion: number;
  onExit: () => void;
  onToggleSound: () => void;
  onChangeIndex: (idx: number) => void;
  onShuffleCards: () => void;
  onRateCard: (question: StoredQuestion, rating: 'again' | 'hard' | 'good') => Promise<void>;
  onToggleFlag: (question: StoredQuestion) => void;
  onAttachImages: () => void;
}

export const FlashcardPlayer: React.FC<FlashcardPlayerProps> = ({
  deckId,
  session,
  questionsById,
  progressMap,
  fontSize,
  soundEnabled,
  imageVersion,
  onExit,
  onToggleSound,
  onChangeIndex,
  onShuffleCards,
  onRateCard,
  onToggleFlag,
  onAttachImages,
}) => {
  const [flipped, setFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);
  const swipeRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const qId = session.questionIds[session.currentIndex];
  const question = questionsById.get(qId);
  const progress = question ? progressMap.get(question.id) : undefined;

  useEffect(() => {
    setFlipped(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [session.currentIndex, session.id]);

  const stemClass =
    fontSize === 'compact'
      ? 'text-[15.5px] leading-[1.6]'
      : fontSize === 'large'
        ? 'text-[19px] leading-[1.62]'
        : 'text-[17px] leading-[1.62]';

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
          ).slice(0, 3)
        : [],
    [question]
  );

  const goTo = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= session.questionIds.length) return;
    playNavigateSound(soundEnabled);
    onChangeIndex(nextIdx);
  };

  const handleFlip = () => {
    playTapSound(soundEnabled);
    setFlipped((f) => !f);
  };

  const handleRate = async (rating: 'again' | 'hard' | 'good') => {
    if (!question || ratingBusy) return;
    setRatingBusy(true);
    try {
      await onRateCard(question, rating);
      setReviewedCount((c) => c + 1);
      if (rating === 'good') playCorrectSound(soundEnabled);
      else playTapSound(soundEnabled);

      if (session.currentIndex >= session.questionIds.length - 1) {
        playFinishSound(soundEnabled, 85);
        setCompleted(true);
      } else {
        onChangeIndex(session.currentIndex + 1);
      }
    } finally {
      setRatingBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') {
        onExit();
        return;
      }
      if (completed) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleFlip();
      } else if (e.key === 'ArrowRight') {
        goTo(session.currentIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        goTo(session.currentIndex - 1);
      } else if ((e.key === 'f' || e.key === 'F') && question) {
        playFlagSound(soundEnabled);
        onToggleFlag(question);
      } else if (flipped && e.key === '1') {
        handleRate('again');
      } else if (flipped && e.key === '2') {
        handleRate('hard');
      } else if (flipped && e.key === '3') {
        handleRate('good');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session.currentIndex, flipped, completed, question, soundEnabled]);

  if (!question) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
        <p className="text-base font-semibold">No cards available in this flashcard deck.</p>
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

  const pct =
    session.questionIds.length > 0
      ? Math.round(((session.currentIndex + 1) / session.questionIds.length) * 100)
      : 0;

  return (
    <div className="relative flex min-h-[100dvh] flex-col">
      {/* Compact Sticky Header */}
      <header className="ios-glass sticky top-0 z-30 border-b ios-separator pt-safe">
        <div className="mx-auto flex h-11 max-w-5xl items-center justify-between gap-2 px-2 sm:h-12 sm:px-4">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[44px] items-center gap-0.5 rounded-xl px-2 text-sm font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/8 whitespace-nowrap shrink-0 dark:text-[#409CFF]"
          >
            <ChevronLeft className="h-5 w-5" />
            <span>Back</span>
          </button>

          <div className="min-w-0 text-center">
            <p className="truncate text-xs font-semibold text-[#1C1C1E] tabular-nums sm:text-sm dark:text-[#F5F5F7]">
              {session.currentIndex + 1} / {session.questionIds.length}
              <span className="font-normal text-[#5C5C60] dark:text-[#AEAEB2]">
                {' · '}
                {reviewedCount} rated
              </span>
            </p>
            <p className="truncate text-[11px] text-[#5C5C60] dark:text-[#AEAEB2]">
              Flashcards · {session.title}
            </p>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playTapSound(soundEnabled);
                onShuffleCards();
              }}
              aria-label="Shuffle flashcards"
              title="Shuffle flashcards"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#5C5C60] hover:bg-[#767680]/10 hover:text-[#1C1C1E] dark:text-[#AEAEB2]"
            >
              <Shuffle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute sounds' : 'Enable sounds'}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#5C5C60] hover:bg-[#767680]/10 dark:text-[#AEAEB2]"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#007AFF] dark:text-[#409CFF]" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                playFlagSound(soundEnabled);
                onToggleFlag(question);
              }}
              aria-label={progress?.flagged ? 'Remove bookmark' : 'Bookmark card'}
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                progress?.flagged
                  ? 'text-[#FF9500] dark:text-[#FF9F0A]'
                  : 'text-[#5C5C60] hover:bg-[#767680]/10 dark:text-[#AEAEB2]'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${progress?.flagged ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>
        <div className="h-[2.5px] w-full bg-[#E5E5EA]/80 dark:bg-[#2C2C2E]">
          <div
            className="h-full bg-[#007AFF] transition-[width] duration-300 ease-out dark:bg-[#0A84FF]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </header>

      {/* Main Flashcard Stage */}
      <main
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: Date.now() };
        }}
        onTouchEnd={(e) => {
          const s = swipeRef.current;
          swipeRef.current = null;
          if (!s || e.changedTouches.length !== 1 || completed) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - s.x;
          const dy = t.clientY - s.y;
          if (Date.now() - s.time < 480 && Math.abs(dx) > 74 && Math.abs(dx) > Math.abs(dy) * 1.8) {
            if (dx < 0) goTo(session.currentIndex + 1);
            else goTo(session.currentIndex - 1);
          }
        }}
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-3 py-5 pb-24 sm:px-6 sm:py-8"
      >
        {completed ? (
          <div className="ios-card p-7 text-center animate-pop-in space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#34C759]/15 text-[#1E8E3E] dark:bg-[#30D158]/20 dark:text-[#30D158]">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#1C1C1E] dark:text-[#F5F5F7]">
                Flashcard deck complete
              </h2>
              <p className="mt-1 text-sm text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                Reviewed {reviewedCount} {reviewedCount === 1 ? 'card' : 'cards'} · Spaced review intervals updated
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCompleted(false);
                  onChangeIndex(0);
                }}
                className="min-h-[44px] rounded-xl bg-[#767680]/12 px-5 text-sm font-semibold text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              >
                Review Again
              </button>
              <button
                type="button"
                onClick={onExit}
                className="min-h-[44px] rounded-xl bg-[#007AFF] px-6 text-sm font-semibold text-white dark:bg-[#0A84FF]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div key={`${question.id}-${session.currentIndex}`} className="flip-scene animate-question-in">
            <div className={`flip-card min-h-[380px] sm:min-h-[430px] ${flipped ? 'is-flipped' : ''}`}>
              {/* Front Face */}
              <div
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('button')) return;
                  handleFlip();
                }}
                className={`flip-face ios-card flex flex-col justify-between p-5 sm:p-7 cursor-pointer ${
                  flipped
                    ? 'pointer-events-none absolute inset-0 overflow-hidden'
                    : 'relative min-h-[380px] sm:min-h-[430px]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                    <span className="truncate">
                      {question.chapter}
                      {question.subsection ? ` › ${question.subsection}` : ''} · {question.id}
                    </span>
                    <span className="shrink-0 font-semibold text-[#007AFF] dark:text-[#409CFF]">
                      Prompt
                    </span>
                  </div>

                  <RichStem className={`font-medium text-[#1C1C1E] wrap-anywhere dark:text-[#F5F5F7] ${stemClass}`} text={question.question} />

                  {question.question_images.length > 0 && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <ImageGallery
                        deckId={question.deckId || deckId}
                        paths={question.question_images}
                        label="Card Figure"
                        onAttachImages={onAttachImages}
                        imageVersion={imageVersion}
                      />
                    </div>
                  )}
                </div>

                <div className="mt-6 flex items-center justify-between border-t ios-separator pt-4 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                  <span>Tap card or press Space to reveal answer</span>
                  <RotateCw className="h-4 w-4 text-[#007AFF] dark:text-[#409CFF]" />
                </div>
              </div>

              {/* Back Face */}
              <div
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('button')) return;
                  handleFlip();
                }}
                className={`flip-face flip-face-back ios-card flex flex-col justify-between p-5 sm:p-7 cursor-pointer ${
                  flipped
                    ? 'relative min-h-[380px] sm:min-h-[430px]'
                    : 'pointer-events-none absolute inset-0 overflow-hidden'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                    <span className="truncate">
                      {question.chapter} · {question.id}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleFlip();
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#007AFF] hover:underline whitespace-nowrap shrink-0 dark:text-[#409CFF]"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      Show prompt
                    </button>
                  </div>

                  {/* Answer Highlight */}
                  <div className="rounded-2xl bg-[#34C759]/12 p-4 ring-1 ring-inset ring-[#34C759]/40 dark:bg-[#30D158]/16 dark:ring-[#30D158]/45">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#1E8E3E] dark:text-[#30D158]">
                      Correct Answer · {question.correct_answer}
                    </p>
                    <p className="mt-1 text-base font-semibold leading-snug text-[#1C1C1E] wrap-anywhere dark:text-[#F5F5F7]">
                      {question.options[question.correct_answer] ?? question.correct_answer_text ?? question.correct_answer}
                    </p>
                  </div>

                  {explanationBlocks.length > 0 && (
                    <div className="space-y-2 text-[14.5px] leading-[1.65] text-[#2C2C2E] wrap-anywhere dark:text-[#E5E5EA]">
                      {explanationBlocks.slice(0, 6).map((b, i) =>
                        b.type === 'table' ? (
                          <DataTable key={i} header={b.header} rows={b.rows ?? []} />
                        ) : b.type === 'bullet' ? (
                          <div key={i} className="flex items-start gap-2 pl-1">
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#007AFF] dark:bg-[#0A84FF]" />
                            <span>{b.text}</span>
                          </div>
                        ) : (
                          <p key={i} className={b.type === 'heading' ? 'font-semibold text-xs text-[#636366] pt-1 dark:text-[#AEAEB2]' : ''}>
                            {b.text}
                          </p>
                        )
                      )}
                    </div>
                  )}

                  {progress?.note?.trim() && (
                    <div className="rounded-xl bg-[#007AFF]/8 p-3 text-xs text-[#1C1C1E] dark:bg-[#0A84FF]/14 dark:text-[#F5F5F7]">
                      <p className="inline-flex items-center gap-1 font-semibold text-[#007AFF] dark:text-[#409CFF]">
                        <StickyNote className="h-3.5 w-3.5" />
                        Your Note
                      </p>
                      <p className="mt-1 whitespace-pre-wrap leading-relaxed">{progress.note}</p>
                    </div>
                  )}

                  {uniqueWhyWrong.length > 0 && (
                    <div className="space-y-1.5 border-t ios-separator pt-3">
                      <p className="text-xs font-semibold text-[#636366] dark:text-[#AEAEB2]">
                        Key distinctions
                      </p>
                      {uniqueWhyWrong.map((w) => (
                        <p key={w.option} className="text-xs leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
                          <span className="font-semibold text-[#D93025] dark:text-[#FF453A]">
                            {w.option}:{' '}
                          </span>
                          {w.text}
                        </p>
                      ))}
                    </div>
                  )}

                  {question.explanation_images.length > 0 && (
                    <div onClick={(e) => e.stopPropagation()}>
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
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Action Dock */}
      {!completed && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <div className="ios-glass-dock pointer-events-auto mx-auto flex max-w-2xl items-center justify-between gap-2 rounded-[22px] p-2">
            {!flipped ? (
              <>
                <button
                  type="button"
                  disabled={session.currentIndex === 0}
                  onClick={() => goTo(session.currentIndex - 1)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-2xl px-4 text-sm font-semibold text-[#1C1C1E] hover:bg-[#767680]/10 disabled:opacity-35 dark:text-[#F5F5F7]"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>
                <button
                  type="button"
                  onClick={handleFlip}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#0062CC] active:scale-[0.98] dark:bg-[#0A84FF]"
                >
                  <RotateCw className="h-4 w-4" />
                  Flip Answer
                </button>
                <button
                  type="button"
                  disabled={session.currentIndex >= session.questionIds.length - 1}
                  onClick={() => goTo(session.currentIndex + 1)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-2xl px-4 text-sm font-semibold text-[#1C1C1E] hover:bg-[#767680]/10 disabled:opacity-35 dark:text-[#F5F5F7]"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="grid w-full grid-cols-3 gap-2">
                {(
                  [
                    [
                      'again',
                      'Again',
                      'bg-[#FF3B30]/12 text-[#D93025] hover:bg-[#FF3B30]/20 dark:bg-[#FF453A]/20 dark:text-[#FF453A]',
                    ],
                    [
                      'hard',
                      'Hard',
                      'bg-[#FF9500]/14 text-[#B25E09] hover:bg-[#FF9500]/22 dark:bg-[#FF9F0A]/20 dark:text-[#FF9F0A]',
                    ],
                    [
                      'good',
                      'Got it',
                      'bg-[#34C759]/16 text-[#1E8E3E] hover:bg-[#34C759]/24 dark:bg-[#30D158]/22 dark:text-[#30D158]',
                    ],
                  ] as const
                ).map(([rating, label, cls]) => {
                  const days = previewIntervalDays(progress, rating);
                  return (
                    <button
                      key={rating}
                      type="button"
                      disabled={ratingBusy}
                      onClick={() => handleRate(rating)}
                      className={`flex min-h-[46px] flex-col items-center justify-center rounded-2xl px-2 py-1 text-xs font-semibold transition-all active:scale-[0.97] disabled:opacity-50 ${cls}`}
                    >
                      <span>{label}</span>
                      <span className="text-[10px] font-medium opacity-80 tabular-nums">
                        {formatIntervalLabel(days)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
