import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  CalendarClock,
  ChevronRight,
  Clock,
  FileArchive,
  Flame,
  FolderOpen,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Pencil,
  Play,
  Plus,
  Repeat,
  Search,
  Shuffle,
  Target,
  X,
} from 'lucide-react';
import type { DeckMeta, QuestionProgress, StoredQuestion } from '../types';
import { isDueForReview } from '../lib/srs';
import { PWAInstallButton } from './IconsAndBadges';

interface LibraryViewProps {
  decks: DeckMeta[];
  activeDeck: DeckMeta | null;
  questions: StoredQuestion[];
  allBankQuestions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  dailyGoal: number;
  streak: { current: number; best: number; todayCount: number };
  shuffleOptionsPref: boolean;
  onToggleShuffleOptions: () => void;
  onSelectDeck: (deckId: string) => void;
  onRenameDeck: (deckId: string, name: string, subject: string) => Promise<void>;
  onOpenImport: (mode: 'bundle' | 'attach_images' | 'merge') => void;
  onStartQuickSession: (
    kind: 'continue' | 'incorrect' | 'flagged' | 'exam' | 'images' | 'equation' | 'due'
  ) => void;
  onStartFlashcards: (title: string, questionIds: string[]) => void;
  onStartMultiEquation: (deckIds: string[], opts?: { imagesOnly?: boolean }) => void;
  onStartDeckImages: (deckId: string) => void;
  onOpenDeckChapter: (deckId: string, chapter: string) => void;
  onOpenBankQuestion: (deckId: string, questionId: string) => void;
  onGoToChapters: () => void;
}

const SUBJECT_PRESETS = [
  'Medicine',
  'Surgery',
  'Pediatrics',
  'OBGYN',
  'Pathology',
  'Pharmacology',
  'Anatomy',
  'Physiology',
  'Microbiology',
  'Psychiatry',
];

export const LibraryView: React.FC<LibraryViewProps> = ({
  decks,
  activeDeck,
  questions,
  allBankQuestions,
  progressMap,
  dailyGoal,
  streak,
  shuffleOptionsPref,
  onToggleShuffleOptions,
  onSelectDeck,
  onRenameDeck,
  onOpenImport,
  onStartQuickSession,
  onStartFlashcards,
  onStartMultiEquation,
  onStartDeckImages,
  onOpenDeckChapter,
  onOpenBankQuestion,
  onGoToChapters,
}) => {
  const [globalSearch, setGlobalSearch] = useState('');
  const [deckSearch, setDeckSearch] = useState('');
  const [deckSort, setDeckSort] = useState<'recent' | 'name' | 'count'>('recent');
  const [editingDeck, setEditingDeck] = useState<DeckMeta | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [showEquationPicker, setShowEquationPicker] = useState(false);
  const [pickedBankIds, setPickedBankIds] = useState<string[]>([]);
  const [equationImagesOnly, setEquationImagesOnly] = useState(false);

  const deckNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of decks) m.set(d.id, d.name);
    return m;
  }, [decks]);

  const globalResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return null;

    const chapters: Array<{
      deckId: string;
      deckName: string;
      chapter: string;
      count: number;
      subject: string;
    }> = [];
    for (const d of decks) {
      for (const ch of d.chapters) {
        const effSub = (d.chapterSubjects?.[ch.name] ?? d.subject ?? '').trim();
        const hay = `${ch.name} ${d.name} ${effSub}`.toLowerCase();
        if (hay.includes(q)) {
          chapters.push({
            deckId: d.id,
            deckName: d.name,
            chapter: ch.name,
            count: ch.count,
            subject: effSub,
          });
        }
      }
    }

    const questionPool = allBankQuestions.length > 0 ? allBankQuestions : questions;
    const matchedQuestions: StoredQuestion[] = [];
    let totalQuestions = 0;
    for (const item of questionPool) {
      const bankName = deckNameById.get(item.deckId) ?? '';
      const hay =
        `${item.id} ${bankName} ${item.chapter} ${item.subsection ?? ''} ${item.question} ${Object.values(item.options).join(' ')} ${item.explanation ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        totalQuestions++;
        if (matchedQuestions.length < 40) matchedQuestions.push(item);
      }
    }

    return {
      chapters: chapters.slice(0, 20),
      totalChapters: chapters.length,
      questions: matchedQuestions,
      totalQuestions,
    };
  }, [globalSearch, decks, allBankQuestions, questions, deckNameById]);

  const stats = useMemo(() => {
    let answered = 0;
    let correct = 0;
    let incorrect = 0;
    let flagged = 0;
    let withImages = 0;
    let todayAnswered = 0;
    let dueCount = 0;
    const dueIds: string[] = [];
    const flashcardIds: string[] = [];

    const now = Date.now();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const startOfDayMs = startOfDay.getTime();

    for (const q of questions) {
      if (q.question_images.length > 0 || q.explanation_images.length > 0) withImages++;
      const p = progressMap.get(q.id);
      if (!p) continue;
      if (p.flagged) flagged++;
      if (isDueForReview(p, now)) {
        dueCount++;
        dueIds.push(q.id);
      }
      if (p.flagged || p.note?.trim() || (p.selectedOption && p.isCorrect === false) || p.confidence === 'again' || p.confidence === 'hard') {
        flashcardIds.push(q.id);
      }
      if (p.selectedOption) {
        answered++;
        if (p.isCorrect) correct++;
        else incorrect++;
        if (p.answeredAt && p.answeredAt >= startOfDayMs) {
          todayAnswered++;
        }
      }
    }
    return {
      answered,
      correct,
      incorrect,
      flagged,
      withImages,
      todayAnswered,
      dueCount,
      dueIds,
      flashcardIds,
    };
  }, [questions, progressMap]);

  const filteredDecks = useMemo(() => {
    const q = deckSearch.trim().toLowerCase();
    const list = decks.filter((d) => {
      if (!q) return true;
      return `${d.name} ${d.subject ?? ''} ${d.sourceFileName}`.toLowerCase().includes(q);
    });
    return list.sort((a, b) => {
      if (deckSort === 'name') return a.name.localeCompare(b.name);
      if (deckSort === 'count') return b.questionCount - a.questionCount;
      return b.updatedAt - a.updatedAt;
    });
  }, [decks, deckSearch, deckSort]);

  const accuracy = stats.answered > 0 ? Math.round((stats.correct / stats.answered) * 100) : 0;
  const completionPct =
    questions.length > 0 ? Math.round((stats.answered / questions.length) * 100) : 0;
  const todaySolved = Math.max(stats.todayAnswered, streak.todayCount);
  const goalPct = Math.min(100, Math.round((todaySolved / Math.max(1, dailyGoal)) * 100));

  const lastQ = activeDeck?.lastQuestionId
    ? questions.find((q) => q.id === activeDeck.lastQuestionId)
    : undefined;

  if (!activeDeck) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-16">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 lg:col-span-7">
            <h1 className="text-[clamp(2rem,4.2vw,3.25rem)] font-bold leading-[1.06] tracking-[-0.03em] text-[#1C1C1E] [text-wrap:balance] dark:text-[#F5F5F7]">
              Study compiled MCQ banks completely offline.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
              Import a compiled ZIP containing one or multiple JSON files and images, or drop an entire folder right onto this screen. Everything stays saved privately on your device across phone, tablet, and desktop.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenImport('bundle')}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-6 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(0,122,255,0.55)] transition-all hover:bg-[#0062CC] active:scale-[0.98] whitespace-nowrap dark:bg-[#0A84FF] dark:hover:bg-[#409CFF]"
              >
                <FileArchive className="h-4 w-4" />
                <span>Import ZIP / JSON</span>
              </button>
              <PWAInstallButton />
            </div>

            <div className="mt-8 grid gap-4 border-t ios-separator pt-6 sm:grid-cols-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Multi-JSON ZIP
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
                  Combines all chapter JSON files inside your ZIP without dropping MCQs.
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Folder Drop
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
                  Select or drag a folder to save every figure offline.
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Instant Updates
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
                  Installed app pulls new pushes automatically while keeping your banks safe.
                </p>
              </div>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-5">
            <button
              type="button"
              onClick={() => onOpenImport('bundle')}
              className="ios-card group flex w-full flex-col items-center overflow-hidden p-6 text-center transition-all hover:shadow-lg active:scale-[0.99] sm:p-8"
            >
              <div className="relative mb-6 flex h-36 w-full max-w-[240px] items-center justify-center">
                <div className="absolute h-28 w-44 -translate-x-3 -translate-y-2.5 -rotate-6 rounded-[22px] bg-gradient-to-br from-[#007AFF]/20 to-[#38BDF8]/18 ring-1 ring-[#007AFF]/15 transition-transform duration-300 group-hover:-rotate-8 dark:from-[#0A84FF]/28 dark:to-[#38BDF8]/12" />
                <div className="absolute h-28 w-44 translate-x-3 translate-y-2 rotate-6 rounded-[22px] bg-gradient-to-br from-[#E5E5EA] to-[#F2F2F7] ring-1 ring-black/5 transition-transform duration-300 group-hover:rotate-8 dark:from-[#2C2C2E] dark:to-[#1C1C1E] dark:ring-white/10" />
                <div className="relative flex h-28 w-44 flex-col justify-between rounded-[22px] bg-white p-4 shadow-[0_14px_30px_-14px_rgba(15,23,42,0.22)] ring-1 ring-black/6 transition-transform duration-300 group-hover:-translate-y-1 dark:bg-[#2C2C2E] dark:ring-white/12">
                  <div className="flex items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#007AFF] text-white dark:bg-[#0A84FF]">
                      <Layers className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-semibold text-[#5C5C60] dark:text-[#AEAEB2]">
                      JSON + IMG
                    </span>
                  </div>
                  <div className="space-y-1.5 text-left">
                    <div className="h-2 w-28 rounded-full bg-[#E5E5EA] dark:bg-[#48484A]" />
                    <div className="h-2 w-20 rounded-full bg-[#007AFF]/35 dark:bg-[#0A84FF]/45" />
                  </div>
                </div>
              </div>

              <p className="text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                Tap or drop your bundle here
              </p>
              <p className="mt-1 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                Supports .zip, multiple .json, .jsonl, and image folders
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#007AFF]/10 px-3.5 py-1.5 text-xs font-semibold text-[#007AFF] transition-colors group-hover:bg-[#007AFF]/15 dark:bg-[#0A84FF]/18 dark:text-[#409CFF]">
                <FolderOpen className="h-3.5 w-3.5" />
                Choose files
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const missingImages =
    typeof activeDeck.missingImageCount === 'number'
      ? activeDeck.missingImageCount
      : Math.max(0, activeDeck.referencedImageCount - activeDeck.imageCount);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:py-8">
      {/* Real-time Cross-Bank Keyword Search */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
          <input
            type="search"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search questions, chapters, or banks across all loaded banks…"
            className="min-h-[46px] w-full rounded-2xl bg-white/90 pl-10 pr-10 text-sm text-[#1C1C1E] shadow-[var(--card-shadow)] placeholder:text-[#8E8E93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#1C1C1E]/92 dark:text-[#F5F5F7] dark:focus:bg-[#1C1C1E]"
          />
          {globalSearch && (
            <button
              type="button"
              onClick={() => setGlobalSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#767680]/16 text-[#636366] hover:bg-[#767680]/25 dark:text-[#AEAEB2]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {globalResults && (
          <div className="ios-card overflow-hidden animate-fade-in">
            {globalResults.totalChapters === 0 && globalResults.totalQuestions === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
                No chapters or questions match &ldquo;{globalSearch.trim()}&rdquo;.
              </div>
            ) : (
              <div className="max-h-[420px] overflow-y-auto divide-y divide-[var(--separator)]">
                {globalResults.chapters.length > 0 && (
                  <div>
                    <div className="bg-[#F2F2F7]/75 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#636366] tabular-nums dark:bg-[#2C2C2E]/70 dark:text-[#AEAEB2]">
                      Chapters ({globalResults.totalChapters})
                    </div>
                    {globalResults.chapters.map((ch, idx) => (
                      <button
                        key={`${ch.deckId}::${ch.chapter}`}
                        type="button"
                        onClick={() => {
                          setGlobalSearch('');
                          onOpenDeckChapter(ch.deckId, ch.chapter);
                        }}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E] ${
                          idx > 0 ? 'border-t ios-separator' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                            {ch.chapter}
                          </p>
                          <p className="truncate text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                            {ch.deckName}
                            {ch.subject ? ` · ${ch.subject}` : ''} · {ch.count} Qs
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
                      </button>
                    ))}
                  </div>
                )}

                {globalResults.questions.length > 0 && (
                  <div>
                    <div className="bg-[#F2F2F7]/75 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#636366] tabular-nums dark:bg-[#2C2C2E]/70 dark:text-[#AEAEB2]">
                      Questions ({globalResults.totalQuestions.toLocaleString()}
                      {globalResults.totalQuestions > 40 ? ' · showing first 40' : ''})
                    </div>
                    {globalResults.questions.map((item, idx) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setGlobalSearch('');
                          onOpenBankQuestion(item.deckId, item.id);
                        }}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E] ${
                          idx > 0 ? 'border-t ios-separator' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                            {deckNameById.get(item.deckId) ?? 'Bank'} · {item.chapter}
                            {item.subsection ? ` › ${item.subsection}` : ''} · {item.id}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-sm text-[#1C1C1E] dark:text-[#F5F5F7]">
                            {item.question}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Primary Active Deck Bento */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
        <section className="ios-card flex min-w-0 flex-col justify-between p-5 sm:p-6 lg:col-span-8">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                  {activeDeck.subject ? `${activeDeck.subject} · ` : ''}
                  {activeDeck.chapterCount} chapters · {activeDeck.questionCount.toLocaleString()} Qs
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <h1 className="truncate text-2xl font-bold tracking-tight text-[#1C1C1E] sm:text-3xl dark:text-[#F5F5F7]">
                    {activeDeck.name}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDeck(activeDeck);
                      setDraftName(activeDeck.name);
                      setDraftSubject(activeDeck.subject ?? '');
                    }}
                    aria-label="Rename or categorize bank"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8E8E93] hover:bg-[#767680]/12 hover:text-[#1C1C1E] dark:hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <ProgressRing value={completionPct} />
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 border-t ios-separator pt-4 sm:gap-4">
              <div className="min-w-0">
                <p className="truncate text-xl font-bold tracking-tight text-[#1C1C1E] tabular-nums sm:text-2xl dark:text-[#F5F5F7]">
                  {stats.answered.toLocaleString()}
                </p>
                <p className="text-xs text-[#5C5C60] dark:text-[#AEAEB2]">Answered</p>
              </div>
              <div className="min-w-0">
                <p className="truncate text-xl font-bold tracking-tight text-[#1C1C1E] tabular-nums sm:text-2xl dark:text-[#F5F5F7]">
                  {stats.answered > 0 ? `${accuracy}%` : '—'}
                </p>
                <p className="text-xs text-[#5C5C60] dark:text-[#AEAEB2]">Accuracy</p>
              </div>
              <div className="min-w-0">
                <p className="truncate text-xl font-bold tracking-tight text-[#1C1C1E] tabular-nums sm:text-2xl dark:text-[#F5F5F7]">
                  {(activeDeck.matchedImageCount ?? activeDeck.imageCount).toLocaleString()}
                </p>
                <p className="truncate text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                  {activeDeck.referencedImageCount > 0
                    ? `of ${activeDeck.referencedImageCount.toLocaleString()} imgs`
                    : 'Images'}
                </p>
              </div>
            </div>

            {/* Today's Goal & Study Streak */}
            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[#767680]/6 px-3.5 py-2.5 dark:bg-[#2C2C2E]/70">
              <Target className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#409CFF]" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                    Today&apos;s goal
                  </span>
                  <span className="inline-flex items-center gap-2 font-semibold text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                    <span>
                      {todaySolved} / {dailyGoal}
                    </span>
                    {streak.current > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[#B25E09] dark:text-[#FF9F0A]">
                        <Flame className="h-3.5 w-3.5 fill-current" />
                        {streak.current}d streak
                      </span>
                    )}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#3A3A3C]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      goalPct >= 100
                        ? 'bg-[#1E8E3E] dark:bg-[#30D158]'
                        : 'bg-[#007AFF] dark:bg-[#0A84FF]'
                    }`}
                    style={{ width: `${goalPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStartQuickSession('continue')}
              className="inline-flex min-h-[48px] max-w-full flex-1 items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-5 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(0,122,255,0.5)] transition-all hover:bg-[#0062CC] active:scale-[0.98] sm:flex-initial dark:bg-[#0A84FF]"
            >
              <Play className="h-4 w-4 shrink-0 fill-current" />
              <span className="truncate max-w-[220px]">
                {lastQ ? `Resume ${lastQ.chapter}` : 'Start Practicing'}
              </span>
            </button>
            <button
              type="button"
              onClick={onGoToChapters}
              className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[#767680]/10 px-4 text-sm font-semibold text-[#1C1C1E] transition-colors hover:bg-[#767680]/16 whitespace-nowrap dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            >
              Browse Chapters
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* Secondary Action Card */}
        <section className="ios-card flex min-w-0 flex-col justify-between p-5 sm:p-6 lg:col-span-4">
          <div>
            <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              {missingImages > 0 ? 'Missing Image Figures' : 'Expand Your Library'}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
              {missingImages > 0
                ? `${missingImages.toLocaleString()} referenced figures aren't saved yet. Attach your images ZIP or folder anytime to show them offline.`
                : 'Merge extra chapter JSONs into this bank or load a brand-new compiled ZIP bundle.'}
            </p>
          </div>
          <div className="mt-5 flex flex-col gap-2.5">
            {missingImages > 0 && (
              <button
                type="button"
                onClick={() => onOpenImport('attach_images')}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#007AFF]/10 px-4 text-sm font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/15 whitespace-nowrap dark:bg-[#0A84FF]/16 dark:text-[#409CFF]"
              >
                <ImagePlus className="h-4 w-4 shrink-0" />
                <span className="truncate">Attach Images ZIP / Folder</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenImport('merge')}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#007AFF]/10 px-4 text-sm font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/15 whitespace-nowrap dark:bg-[#0A84FF]/16 dark:text-[#409CFF]"
            >
              <Layers className="h-4 w-4 shrink-0" />
              <span className="truncate">Add / Merge More MCQs</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenImport('bundle')}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#767680]/10 px-4 text-sm font-semibold text-[#1C1C1E] transition-colors hover:bg-[#767680]/16 whitespace-nowrap dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="truncate">Load New Bank</span>
            </button>
          </div>
        </section>
      </div>

      {/* Equation Mode (Whole-Bank / Multi-Bank Adaptive Random) */}
      <section className="ios-card p-4 sm:p-5">
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#007AFF] to-[#5856D6] text-white shadow-sm">
              <Shuffle className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                Equation Mode · Balanced Random
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
                {decks.length > 1
                  ? `${decks.reduce((acc, d) => acc + d.questionCount, 0).toLocaleString()} Qs across ${decks.length} banks — missed items return more until 2 right in a row`
                  : `All ${questions.length.toLocaleString()} Qs randomly in one go — missed questions appear more until you get 2 right in a row`}
              </p>
            </div>
          </div>

          {decks.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleShuffleOptions}
                aria-pressed={shuffleOptionsPref}
                title="Shuffle answer choices (A–E) on each question repeat"
                className={`min-h-[42px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  shuffleOptionsPref
                    ? 'bg-[#34C759]/15 text-[#1E8E3E] dark:bg-[#30D158]/20 dark:text-[#30D158]'
                    : 'bg-[#767680]/12 text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                }`}
              >
                Shuffle A–E: {shuffleOptionsPref ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                disabled={decks.reduce((acc, d) => acc + d.questionCount, 0) === 0}
                onClick={() => onStartMultiEquation(decks.map((d) => d.id))}
                className="min-h-[42px] rounded-xl bg-[#007AFF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0062CC] whitespace-nowrap disabled:opacity-45 tabular-nums dark:bg-[#0A84FF]"
              >
                All Banks ({decks.reduce((acc, d) => acc + d.questionCount, 0).toLocaleString()})
              </button>
              <button
                type="button"
                disabled={questions.length === 0}
                onClick={() => onStartQuickSession('equation')}
                className="min-h-[42px] rounded-xl bg-[#767680]/12 px-3.5 text-xs font-semibold text-[#1C1C1E] transition-colors hover:bg-[#767680]/18 whitespace-nowrap disabled:opacity-45 tabular-nums dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              >
                This Bank ({questions.length.toLocaleString()})
              </button>
              {decks.length > 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setPickedBankIds(decks.map((d) => d.id));
                    setShowEquationPicker(true);
                  }}
                  className="min-h-[42px] rounded-xl bg-[#767680]/12 px-3 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-[#767680]/18 whitespace-nowrap dark:bg-[#2C2C2E] dark:text-[#409CFF]"
                >
                  Pick
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleShuffleOptions}
                aria-pressed={shuffleOptionsPref}
                title="Shuffle answer choices (A–E) on each question repeat"
                className={`min-h-[42px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  shuffleOptionsPref
                    ? 'bg-[#34C759]/15 text-[#1E8E3E] dark:bg-[#30D158]/20 dark:text-[#30D158]'
                    : 'bg-[#767680]/12 text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                }`}
              >
                Shuffle A–E: {shuffleOptionsPref ? 'On' : 'Off'}
              </button>
              {stats.withImages > 0 && (
                <button
                  type="button"
                  onClick={() => onStartMultiEquation([activeDeck.id], { imagesOnly: true })}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#34C759]/14 px-3.5 text-xs font-semibold text-[#1E8E3E] transition-colors hover:bg-[#34C759]/22 whitespace-nowrap tabular-nums dark:bg-[#30D158]/16 dark:text-[#30D158]"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Images ({stats.withImages})</span>
                </button>
              )}
              <button
                type="button"
                disabled={questions.length === 0}
                onClick={() => onStartQuickSession('equation')}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#007AFF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0062CC] whitespace-nowrap shrink-0 disabled:opacity-45 dark:bg-[#0A84FF]"
              >
                <span>Start</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Multi-Bank Equation Picker Sheet */}
      {showEquationPicker && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
          onClick={() => setShowEquationPicker(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pick banks for Equation Mode"
            className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-[28px] bg-[#F2F2F7] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                Combine Banks
              </h2>
              <button
                type="button"
                onClick={() => setShowEquationPicker(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E5E5EA] text-[#636366] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#636366] dark:text-[#AEAEB2]">
              Select which banks to mix into one balanced random Equation run.
            </p>
            <div className="mt-4 ios-card max-h-60 overflow-y-auto divide-y divide-[var(--separator)]">
              {decks.map((d) => {
                const isOn = pickedBankIds.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      setPickedBankIds((prev) =>
                        prev.includes(d.id) ? prev.filter((id) => id !== d.id) : [...prev, d.id]
                      )
                    }
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left min-h-[52px] ${
                      isOn ? 'bg-[#007AFF]/8' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                        {d.name}
                      </p>
                      <p className="truncate text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                        {d.subject ? `${d.subject} · ` : ''}
                        {d.questionCount.toLocaleString()} Qs
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-semibold ${
                        isOn ? 'text-[#007AFF] dark:text-[#409CFF]' : 'text-[#8E8E93]'
                      }`}
                    >
                      {isOn ? 'Included' : 'Add'}
                    </span>
                  </button>
                );
              })}
            </div>
            <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-sm font-medium text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]">
              <span className="inline-flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-[#1E8E3E] dark:text-[#30D158]" />
                Images-only questions
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={equationImagesOnly}
                onClick={() => setEquationImagesOnly((v) => !v)}
                className={`relative inline-flex h-[28px] w-[48px] shrink-0 items-center rounded-full transition-colors ${
                  equationImagesOnly ? 'bg-[#34C759] dark:bg-[#30D158]' : 'bg-[#767680]/30 dark:bg-[#3A3A3C]'
                }`}
              >
                <span
                  className={`inline-block h-[24px] w-[24px] transform rounded-full bg-white shadow transition-transform ${
                    equationImagesOnly ? 'translate-x-[22px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </label>
            <button
              type="button"
              disabled={pickedBankIds.length === 0}
              onClick={() => {
                setShowEquationPicker(false);
                onStartMultiEquation(pickedBankIds, { imagesOnly: equationImagesOnly });
              }}
              className="mt-4 min-h-[48px] w-full rounded-xl bg-[#007AFF] text-sm font-semibold text-white hover:bg-[#0066D6] disabled:opacity-45 tabular-nums dark:bg-[#0A84FF]"
            >
              {equationImagesOnly ? 'Start Images-Only Equation' : 'Start Equation'} (
              {decks
                .filter((d) => pickedBankIds.includes(d.id))
                .reduce((acc, d) => acc + d.questionCount, 0)
                .toLocaleString()}{' '}
              Qs pool)
            </button>
          </div>
        </div>
      )}

      {/* Quick Study Modes */}
      <section>
        <h2 className="mb-3 px-1 text-lg font-semibold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
          Quick Sessions
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <QuickActionCard
            icon={<CalendarClock className="h-5 w-5 text-[#5856D6] dark:text-[#7D7AFF]" />}
            iconBg="bg-[#5856D6]/12 dark:bg-[#5E5CE6]/20"
            title="Due Today"
            meta={`${stats.dueCount.toLocaleString()} scheduled`}
            disabled={stats.dueCount === 0}
            onClick={() => onStartQuickSession('due')}
          />
          <QuickActionCard
            icon={<Repeat className="h-5 w-5 text-[#007AFF] dark:text-[#409CFF]" />}
            iconBg="bg-[#007AFF]/10 dark:bg-[#0A84FF]/16"
            title="Flashcards"
            meta={
              stats.flashcardIds.length > 0
                ? `${stats.flashcardIds.length.toLocaleString()} priority cards`
                : `${questions.length.toLocaleString()} cards`
            }
            disabled={questions.length === 0}
            onClick={() =>
              onStartFlashcards(
                stats.flashcardIds.length > 0
                  ? `${activeDeck.name} · Focus`
                  : activeDeck.name,
                stats.flashcardIds.length > 0
                  ? stats.flashcardIds
                  : questions.slice(0, 60).map((q) => q.id)
              )
            }
          />
          <QuickActionCard
            icon={<AlertCircle className="h-5 w-5 text-[#D93025] dark:text-[#FF453A]" />}
            iconBg="bg-[#FF3B30]/10 dark:bg-[#FF453A]/16"
            title="Incorrect"
            meta={`${stats.incorrect.toLocaleString()} to review`}
            disabled={stats.incorrect === 0}
            onClick={() => onStartQuickSession('incorrect')}
          />
          <QuickActionCard
            icon={<Bookmark className="h-5 w-5 text-[#B25E09] dark:text-[#FF9F0A]" />}
            iconBg="bg-[#FF9500]/12 dark:bg-[#FF9F0A]/16"
            title="Flagged"
            meta={`${stats.flagged.toLocaleString()} saved`}
            disabled={stats.flagged === 0}
            onClick={() => onStartQuickSession('flagged')}
          />
          <QuickActionCard
            icon={<Clock className="h-5 w-5 text-[#007AFF] dark:text-[#409CFF]" />}
            iconBg="bg-[#007AFF]/10 dark:bg-[#0A84FF]/16"
            title="Timed Exam"
            meta="25 mixed questions"
            disabled={questions.length === 0}
            onClick={() => onStartQuickSession('exam')}
          />
          <QuickActionCard
            icon={<ImageIcon className="h-5 w-5 text-[#1E8E3E] dark:text-[#30D158]" />}
            iconBg="bg-[#34C759]/12 dark:bg-[#30D158]/16"
            title="Image Cases"
            meta={`${stats.withImages.toLocaleString()} questions`}
            disabled={stats.withImages === 0}
            onClick={() => onStartQuickSession('images')}
          />
        </div>
      </section>

      {/* Saved Banks List */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-lg font-semibold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
            Saved Offline Banks
          </h2>
          <span className="text-xs text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
            {decks.length} {decks.length === 1 ? 'bank' : 'banks'}
          </span>
        </div>

        {decks.length > 2 && (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="search"
                value={deckSearch}
                onChange={(e) => setDeckSearch(e.target.value)}
                placeholder="Search banks or subjects…"
                className="min-h-[42px] w-full rounded-xl bg-[#767680]/12 pl-10 pr-4 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7] dark:focus:bg-[#1C1C1E]"
              />
            </div>
            <div className="grid grid-cols-3 rounded-[11px] bg-[#767680]/12 p-[3px] sm:w-56 dark:bg-[#2C2C2E]">
              {(
                [
                  ['recent', 'Recent'],
                  ['name', 'Name'],
                  ['count', 'Size'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDeckSort(k)}
                  className={`min-h-[36px] rounded-[8px] px-2 text-xs font-semibold transition-all ${
                    deckSort === k
                      ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                      : 'text-[#636366] dark:text-[#AEAEB2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="ios-card overflow-hidden">
          {filteredDecks.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
              No saved banks match your search.
            </div>
          ) : (
            filteredDecks.map((deck, idx) => {
              const isActive = deck.id === activeDeck.id;
              return (
                <div
                  key={deck.id}
                  className={`flex items-center justify-between gap-2 px-4 py-3.5 min-h-[64px] transition-colors hover:bg-[#767680]/6 dark:hover:bg-[#2C2C2E] ${
                    idx > 0 ? 'border-t ios-separator' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectDeck(deck.id)}
                    className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isActive
                          ? 'bg-[#007AFF] text-white shadow-sm dark:bg-[#0A84FF]'
                          : 'bg-[#767680]/10 text-[#5C5C60] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                      }`}
                    >
                      <Layers className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                        {deck.name}
                      </p>
                      <p className="truncate text-xs text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                        {isActive ? 'Active · ' : ''}
                        {deck.subject ? `${deck.subject} · ` : ''}
                        {deck.questionCount.toLocaleString()} Qs · {deck.chapterCount} ch ·{' '}
                        {deck.imageCount.toLocaleString()} imgs
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {((deck.matchedImageCount ?? deck.imageCount) > 0 ||
                      deck.referencedImageCount > 0) && (
                      <button
                        type="button"
                        onClick={() => onStartDeckImages(deck.id)}
                        aria-label={`Practice image questions from ${deck.name}`}
                        title="Image-based questions only"
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#34C759]/12 px-2.5 text-xs font-semibold text-[#1E8E3E] transition-all hover:bg-[#34C759]/20 active:scale-[0.97] whitespace-nowrap dark:bg-[#30D158]/16 dark:text-[#30D158]"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Images</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDeck(deck);
                        setDraftName(deck.name);
                        setDraftSubject(deck.subject ?? '');
                      }}
                      aria-label={`Edit ${deck.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[#8E8E93] transition-colors hover:bg-[#767680]/12 hover:text-[#1C1C1E] dark:hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={deck.questionCount === 0}
                      onClick={() => onStartMultiEquation([deck.id])}
                      title={`Start ${deck.name} in Equation Mode`}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#007AFF]/12 px-3 text-xs font-semibold text-[#007AFF] transition-all hover:bg-[#007AFF] hover:text-white active:scale-[0.97] disabled:opacity-40 whitespace-nowrap dark:bg-[#0A84FF]/18 dark:text-[#409CFF] dark:hover:bg-[#0A84FF] dark:hover:text-white"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>Open</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Rename / Organize Deck Sheet */}
      {editingDeck && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
          onClick={() => setEditingDeck(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Organize question bank"
            className="w-full max-w-md rounded-t-[28px] bg-[#F2F2F7] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                Organize Bank
              </h2>
              <button
                type="button"
                onClick={() => setEditingDeck(null)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E5E5EA] text-[#636366] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                  Bank name
                </label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl bg-white px-3.5 text-sm text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                  Subject folder / tag
                </label>
                <input
                  type="text"
                  value={draftSubject}
                  onChange={(e) => setDraftSubject(e.target.value)}
                  placeholder="e.g., Surgery, Medicine, OBGYN"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl bg-white px-3.5 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                />
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {SUBJECT_PRESETS.map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setDraftSubject(sub)}
                      className={`min-h-[32px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                        draftSubject === sub
                          ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                          : 'bg-white text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                const clean = draftName.trim();
                if (!clean) return;
                await onRenameDeck(editingDeck.id, clean, draftSubject.trim());
                setEditingDeck(null);
              }}
              className="mt-5 min-h-[48px] w-full rounded-xl bg-[#007AFF] text-sm font-semibold text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
            >
              Save Changes
            </button>
          </div>
        </div>
      )}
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
    className="ios-card flex min-h-[108px] min-w-0 flex-col items-start justify-between p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] disabled:opacity-45 disabled:hover:translate-y-0 disabled:shadow-none"
  >
    <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconBg}`}>
      {icon}
    </span>
    <div className="mt-3 w-full min-w-0">
      <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">{title}</p>
      <p className="truncate text-xs text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">{meta}</p>
    </div>
  </button>
);

const ProgressRing: React.FC<{ value: number }> = ({ value }) => {
  const size = 58;
  const stroke = 5.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.min(100, Math.max(0, value)) / 100) * c;

  return (
    <div className="relative h-[58px] w-[58px] shrink-0" aria-label={`${value}% complete`}>
      <svg className="h-full w-full -rotate-90" viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id="meddeck-ring" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0A84FF" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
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
          stroke="url(#meddeck-ring)"
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-300"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
        {value}%
      </span>
    </div>
  );
};
