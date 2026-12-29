import React from 'react';
import {
  AlertCircle,
  Bookmark,
  ChevronRight,
  Clock,
  FileArchive,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Play,
  Plus,
} from 'lucide-react';
import type { DeckMeta, QuestionProgress, StoredQuestion } from '../types';
import { PWAInstallButton } from './IconsAndBadges';

interface LibraryViewProps {
  decks: DeckMeta[];
  activeDeck: DeckMeta | null;
  questions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  isLoadingSample: boolean;
  onSelectDeck: (deckId: string) => void;
  onOpenImport: (mode: 'bundle' | 'attach_images') => void;
  onLoadSample: () => void;
  onStartQuickSession: (kind: 'continue' | 'incorrect' | 'flagged' | 'exam' | 'images') => void;
  onGoToChapters: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  decks,
  activeDeck,
  questions,
  progressMap,
  isLoadingSample,
  onSelectDeck,
  onOpenImport,
  onLoadSample,
  onStartQuickSession,
  onGoToChapters,
}) => {
  // Compute real stats for active deck
  let answered = 0;
  let correct = 0;
  let incorrect = 0;
  let flagged = 0;
  let withImages = 0;

  for (const q of questions) {
    if (q.question_images.length > 0 || q.explanation_images.length > 0) withImages++;
    const p = progressMap.get(q.id);
    if (!p) continue;
    if (p.flagged) flagged++;
    if (p.selectedOption) {
      answered++;
      if (p.isCorrect) correct++;
      else incorrect++;
    }
  }

  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
  const completionPct =
    questions.length > 0 ? Math.round((answered / questions.length) * 100) : 0;

  const lastQ = activeDeck?.lastQuestionId
    ? questions.find((q) => q.id === activeDeck.lastQuestionId)
    : undefined;

  if (!activeDeck) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-16">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <h1 className="text-[clamp(2rem,4vw,3rem)] font-bold leading-[1.08] tracking-tight text-[#1C1C1E] [text-wrap:balance] dark:text-[#F5F5F7]">
              Study compiled MCQ banks completely offline.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#636366] dark:text-[#AEAEB2]">
              Load a compiled ZIP containing your question bank JSON and images, or open a standalone JSON file. Everything saves locally on your device for instant practice across phone, tablet, and desktop.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onLoadSample}
                disabled={isLoadingSample}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-6 text-sm font-semibold text-white transition-all hover:bg-[#0066D6] active:scale-[0.98] disabled:opacity-60 whitespace-nowrap dark:bg-[#0A84FF]"
              >
                {isLoadingSample ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    <span>Saving Offline…</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Load Surgery Sample (1,791 Qs)</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onOpenImport('bundle')}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-white px-5 text-sm font-semibold text-[#1C1C1E] shadow-sm transition-all hover:bg-[#E5E5EA]/70 active:scale-[0.98] whitespace-nowrap dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:border dark:border-white/10"
              >
                <FileArchive className="h-4 w-4 text-[#007AFF] dark:text-[#409CFF]" />
                <span>Import ZIP / JSON</span>
              </button>
              <PWAInstallButton />
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="ios-card overflow-hidden">
              <div className="border-b ios-separator px-5 py-4">
                <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Supported Bundles
                </p>
              </div>
              <ul className="divide-y divide-[var(--separator)] text-sm">
                <li className="px-5 py-3.5">
                  <p className="font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                    Compiled ZIP Archive
                  </p>
                  <p className="mt-0.5 text-xs text-[#636366] dark:text-[#AEAEB2]">
                    JSON file paired with its images folder, unpacked in one click.
                  </p>
                </li>
                <li className="px-5 py-3.5">
                  <p className="font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                    Folder or Multi-File Drop
                  </p>
                  <p className="mt-0.5 text-xs text-[#636366] dark:text-[#AEAEB2]">
                    Select a folder containing both your JSON and image files.
                  </p>
                </li>
                <li className="px-5 py-3.5">
                  <p className="font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                    JSON First, Images Later
                  </p>
                  <p className="mt-0.5 text-xs text-[#636366] dark:text-[#AEAEB2]">
                    Start practicing immediately and attach images whenever you want.
                  </p>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const missingImages = Math.max(0, activeDeck.referencedImageCount - activeDeck.imageCount);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:py-8">
      {/* Primary Active Deck Hero */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
        <section className="ios-card flex flex-col justify-between p-5 sm:p-6 lg:col-span-8">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                  Active bank · {activeDeck.chapterCount} chapters · {activeDeck.questionCount.toLocaleString()} questions
                </p>
                <h1 className="mt-1 truncate text-2xl font-bold tracking-tight text-[#1C1C1E] sm:text-3xl dark:text-[#F5F5F7]">
                  {activeDeck.name}
                </h1>
              </div>
              <ProgressRing value={completionPct} />
            </div>

            <div className="mt-5 grid grid-cols-3 gap-4 border-t ios-separator pt-4">
              <div>
                <p className="text-2xl font-bold tracking-tight text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                  {answered.toLocaleString()}
                </p>
                <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">Answered</p>
              </div>
              <div>
                <p className="text-2xl font-bold tracking-tight text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                  {answered > 0 ? `${accuracy}%` : '—'}
                </p>
                <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">Accuracy</p>
              </div>
              <div>
                <p className="text-2xl font-bold tracking-tight text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                  {activeDeck.imageCount.toLocaleString()}
                </p>
                <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">
                  {activeDeck.referencedImageCount > 0
                    ? `of ${activeDeck.referencedImageCount.toLocaleString()} imgs`
                    : 'Images'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStartQuickSession('continue')}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#007AFF] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0066D6] active:scale-[0.98] sm:flex-initial whitespace-nowrap dark:bg-[#0A84FF]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{lastQ ? `Resume ${lastQ.chapter}` : 'Start Practicing'}</span>
            </button>
            <button
              type="button"
              onClick={onGoToChapters}
              className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#F2F2F7] px-4 text-sm font-semibold text-[#1C1C1E] transition-colors hover:bg-[#E5E5EA] whitespace-nowrap dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            >
              Browse Chapters
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* Secondary Action Card: Images or Load Bundle */}
        <section className="ios-card flex flex-col justify-between p-5 sm:p-6 lg:col-span-4">
          <div>
            <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              {missingImages > 0 ? 'Missing Image Figures' : 'Add Another Bank'}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-[#636366] dark:text-[#AEAEB2]">
              {missingImages > 0
                ? `${missingImages.toLocaleString()} referenced figures aren't saved yet. Attach your images ZIP or folder anytime to show them offline.`
                : 'Load another compiled ZIP or standalone JSON file to keep multiple subjects saved on this device.'}
            </p>
          </div>
          <div className="mt-5 flex flex-col gap-2.5">
            {missingImages > 0 && (
              <button
                type="button"
                onClick={() => onOpenImport('attach_images')}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#007AFF]/10 px-4 text-sm font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/15 whitespace-nowrap dark:bg-[#0A84FF]/15 dark:text-[#409CFF]"
              >
                <ImagePlus className="h-4 w-4" />
                Attach Images Folder / ZIP
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenImport('bundle')}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#F2F2F7] px-4 text-sm font-semibold text-[#1C1C1E] transition-colors hover:bg-[#E5E5EA] whitespace-nowrap dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            >
              <Plus className="h-4 w-4" />
              Load Compiled ZIP / JSON
            </button>
          </div>
        </section>
      </div>

      {/* Quick Study Modes */}
      <section>
        <h2 className="mb-3 px-1 text-lg font-semibold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
          Quick Sessions
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <QuickActionCard
            icon={<AlertCircle className="h-5 w-5 text-[#D93025] dark:text-[#FF453A]" />}
            iconBg="bg-[#FF3B30]/10 dark:bg-[#FF453A]/15"
            title="Incorrect"
            meta={`${incorrect.toLocaleString()} to review`}
            disabled={incorrect === 0}
            onClick={() => onStartQuickSession('incorrect')}
          />
          <QuickActionCard
            icon={<Bookmark className="h-5 w-5 text-[#B25E09] dark:text-[#FF9F0A]" />}
            iconBg="bg-[#FF9500]/12 dark:bg-[#FF9F0A]/15"
            title="Flagged"
            meta={`${flagged.toLocaleString()} saved`}
            disabled={flagged === 0}
            onClick={() => onStartQuickSession('flagged')}
          />
          <QuickActionCard
            icon={<Clock className="h-5 w-5 text-[#007AFF] dark:text-[#409CFF]" />}
            iconBg="bg-[#007AFF]/10 dark:bg-[#0A84FF]/15"
            title="Timed Exam"
            meta="25 mixed questions"
            disabled={questions.length === 0}
            onClick={() => onStartQuickSession('exam')}
          />
          <QuickActionCard
            icon={<ImageIcon className="h-5 w-5 text-[#1E8E3E] dark:text-[#30D158]" />}
            iconBg="bg-[#34C759]/12 dark:bg-[#30D158]/16"
            title="Image Cases"
            meta={`${withImages.toLocaleString()} questions`}
            disabled={withImages === 0}
            onClick={() => onStartQuickSession('images')}
          />
        </div>
      </section>

      {/* Saved Banks List */}
      <section>
        <div className="mb-3 flex items-center justify-between px-1">
          <h2 className="text-lg font-semibold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
            Saved Offline Banks
          </h2>
          <span className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
            {decks.length} {decks.length === 1 ? 'bank' : 'banks'}
          </span>
        </div>

        <div className="ios-card overflow-hidden">
          {decks.map((deck, idx) => {
            const isActive = deck.id === activeDeck.id;
            return (
              <button
                key={deck.id}
                type="button"
                onClick={() => onSelectDeck(deck.id)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors min-h-[64px] hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E] ${
                  idx > 0 ? 'border-t ios-separator' : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      isActive
                        ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                        : 'bg-[#F2F2F7] text-[#636366] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                    }`}
                  >
                    <Layers className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                      {deck.name}
                    </p>
                    <p className="truncate text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                      {deck.questionCount.toLocaleString()} Qs · {deck.chapterCount} chapters · {deck.imageCount.toLocaleString()} images
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-semibold text-[#007AFF] dark:text-[#409CFF]">
                  {isActive ? 'Open' : 'Switch'}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

const QuickActionCard: React.FC<{
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  meta: string;
  disabled?: boolean;
  onClick: () => void;
}> = ({ icon, iconBg, title, meta, disabled, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="ios-card flex min-h-[104px] flex-col items-start justify-between p-4 text-left transition-all hover:bg-white/90 active:scale-[0.98] disabled:opacity-45 disabled:hover:bg-white dark:hover:bg-[#2C2C2E] dark:disabled:hover:bg-[#1C1C1E]"
  >
    <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconBg}`}>
      {icon}
    </span>
    <div className="mt-3">
      <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">{title}</p>
      <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">{meta}</p>
    </div>
  </button>
);

const ProgressRing: React.FC<{ value: number }> = ({ value }) => {
  const size = 56;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.min(100, Math.max(0, value)) / 100) * c;

  return (
    <div className="relative h-14 w-14 shrink-0" aria-label={`${value}% complete`}>
      <svg className="h-full w-full -rotate-90" viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-[#E5E5EA] dark:text-[#2C2C2E]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="text-[#007AFF] transition-all duration-300 dark:text-[#0A84FF]"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
        {value}%
      </span>
    </div>
  );
};
