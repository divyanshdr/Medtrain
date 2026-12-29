import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  Bookmark,
  CalendarDays,
  ChevronRight,
  Clock,
  Download,
  Flame,
  Folder,
  FolderPlus,
  Play,
  Repeat,
  Search,
  StickyNote,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DeckMeta,
  ExamRecord,
  ExamTarget,
  QuestionProgress,
  StoredQuestion,
  UserProfile,
} from '../types';
import { exportStudySheetMarkdown } from '../lib/importer';
import { computeExamReadiness, EXAM_TARGET_LIST } from '../lib/readiness';
import { toLocalDateKey } from '../lib/srs';
import { BOOKMARK_FOLDER_PRESETS } from '../hooks/usePWA';

interface ReviewViewProps {
  deck: DeckMeta | null;
  decks?: DeckMeta[];
  questions: StoredQuestion[];
  allBankQuestions?: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  allProgressByKey?: Map<string, QuestionProgress>;
  examHistory: ExamRecord[];
  allExamHistory: ExamRecord[];
  profile: UserProfile;
  onChangeExamTarget: (exam: ExamTarget) => void;
  dailyActivity: Record<string, number>;
  dailyGoal: number;
  streak: { current: number; best: number; todayCount: number };
  bookmarkFolders: string[];
  onAddBookmarkFolder: (name: string) => void;
  onDeleteBookmarkFolder: (name: string) => void;
  onSetBookmarkFolder: (question: StoredQuestion, folder: string) => Promise<void>;
  onOpenQuestionList: (title: string, questionIds: string[], deckIds?: string[]) => void;
  onStartWeakDrill: (title: string, questionIds: string[]) => void;
  onStartFlashcards: (title: string, questionIds: string[]) => void;
  onOpenImport: () => void;
  onToast: (message: string) => void;
}

interface TrendPoint {
  idx: number;
  label: string;
  title: string;
  dateFull: string;
  accuracy: number;
  efficiency: number | null;
  correct: number;
  total: number;
  durationSeconds: number;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  deck,
  decks,
  questions,
  allBankQuestions,
  progressMap,
  allProgressByKey,
  examHistory,
  allExamHistory,
  profile,
  onChangeExamTarget,
  dailyActivity,
  dailyGoal,
  streak,
  bookmarkFolders,
  onAddBookmarkFolder,
  onDeleteBookmarkFolder,
  onSetBookmarkFolder,
  onOpenQuestionList,
  onStartWeakDrill,
  onStartFlashcards,
  onOpenImport,
  onToast,
}) => {
  const [query, setQuery] = useState('');
  const [chapterFilter, setChapterFilter] = useState<string>('all');
  const [mode, setMode] = useState<'insights' | 'flagged' | 'noted' | 'exams' | 'search'>('insights');
  const [showAllChapters, setShowAllChapters] = useState(false);

  // Trend chart controls
  const [chartMetric, setChartMetric] = useState<'both' | 'accuracy' | 'efficiency'>('both');
  const [chartRange, setChartRange] = useState<'10' | '25' | 'all'>('all');

  // Bookmark folder state
  const [selectedFolder, setSelectedFolder] = useState<string>('__all__');
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderDraft, setNewFolderDraft] = useState('');
  const chartGradId = useId().replace(/:/g, '');

  useEffect(() => {
    setChapterFilter('all');
    setShowAllChapters(false);
    setMode((prev) => (prev === 'search' && !query.trim() ? 'insights' : prev));
  }, [deck?.id]);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) set.add(q.chapter);
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [questions]);

  const summary = useMemo(() => {
    let answered = 0;
    let correct = 0;
    let mastered = 0;
    const incorrectIds: string[] = [];
    const flaggedIds: string[] = [];
    const notedIds: string[] = [];
    const reviewIds: string[] = [];

    const chMap = new Map<string, { name: string; answered: number; correct: number }>();

    for (const q of questions) {
      const p = progressMap.get(q.id);
      if (p?.flagged) flaggedIds.push(q.id);
      if (p?.note?.trim()) notedIds.push(q.id);
      if (p?.confidence === 'again' || p?.confidence === 'hard') reviewIds.push(q.id);
      if (p?.selectedOption) {
        answered++;
        if (p.isCorrect) {
          correct++;
          if ((p.streak ?? 1) >= 2 || p.confidence === 'good') mastered++;
        } else {
          incorrectIds.push(q.id);
        }

        const row = chMap.get(q.chapter) ?? { name: q.chapter, answered: 0, correct: 0 };
        row.answered++;
        if (p.isCorrect) row.correct++;
        chMap.set(q.chapter, row);
      }
    }

    const chapterBreakdown = Array.from(chMap.values())
      .map((c) => ({ ...c, accuracy: Math.round((c.correct / c.answered) * 100) }))
      .sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered);

    // Weak-Spot Auto-Drill detection: focus on chapters < 75% accuracy (or lowest 3)
    const weakChapters = chapterBreakdown.filter((c) => c.accuracy < 75).slice(0, 4);
    const targetChapters =
      weakChapters.length > 0 ? weakChapters : chapterBreakdown.slice(0, 2);
    const targetChapterSet = new Set(targetChapters.map((c) => c.name));
    const weakDrillIds = questions
      .filter((q) => {
        const p = progressMap.get(q.id);
        const isWeakItem =
          (p?.selectedOption && p.isCorrect === false) ||
          p?.confidence === 'again' ||
          p?.confidence === 'hard';
        if (targetChapterSet.has(q.chapter)) {
          return !p?.selectedOption || isWeakItem || (p?.streak ?? 0) < 2;
        }
        return isWeakItem;
      })
      .map((q) => q.id);

    return {
      answered,
      correct,
      mastered,
      incorrectIds,
      flaggedIds,
      notedIds,
      reviewIds,
      chapterBreakdown,
      weakChapters: targetChapters,
      weakDrillIds,
    };
  }, [questions, progressMap]);

  const trendData = useMemo<TrendPoint[]>(() => {
    const ordered = [...examHistory].reverse();
    const sliced =
      chartRange === '10'
        ? ordered.slice(-10)
        : chartRange === '25'
          ? ordered.slice(-25)
          : ordered;
    return sliced.map((ex, i) => {
      const d = new Date(ex.completedAt);
      return {
        idx: i + 1,
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        title: ex.title,
        dateFull: d.toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        accuracy: ex.accuracy,
        efficiency: typeof ex.efficiency === 'number' ? ex.efficiency : null,
        correct: ex.correct,
        total: ex.total,
        durationSeconds: ex.durationSeconds,
      };
    });
  }, [examHistory, chartRange]);

  const hasEfficiencyData = useMemo(
    () => trendData.some((pt) => pt.efficiency !== null),
    [trendData]
  );

  const trendDelta = useMemo(() => {
    if (trendData.length < 2) return null;
    return trendData[trendData.length - 1].accuracy - trendData[0].accuracy;
  }, [trendData]);

  const allBookmarkFolders = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (raw?: string) => {
      const clean = raw?.trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      list.push(clean);
    };
    bookmarkFolders.forEach(push);
    for (const qId of summary.flaggedIds) {
      push(progressMap.get(qId)?.bookmarkFolder);
    }
    return list;
  }, [bookmarkFolders, summary.flaggedIds, progressMap]);

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unfiled = 0;
    for (const qId of summary.flaggedIds) {
      const f = progressMap.get(qId)?.bookmarkFolder?.trim();
      if (!f) {
        unfiled++;
      } else {
        const match = allBookmarkFolders.find((x) => x.toLowerCase() === f.toLowerCase()) ?? f;
        counts.set(match, (counts.get(match) ?? 0) + 1);
      }
    }
    return { counts, unfiled };
  }, [summary.flaggedIds, progressMap, allBookmarkFolders]);

  const searchMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q && chapterFilter === 'all') return { total: 0, items: [] as StoredQuestion[] };
    const matched: StoredQuestion[] = [];
    for (const item of questions) {
      if (chapterFilter !== 'all' && item.chapter !== chapterFilter) continue;
      if (q) {
        const p = progressMap.get(item.id);
        const haystack =
          `${item.id} ${item.chapter} ${item.subsection ?? ''} ${item.question} ${Object.values(item.options).join(' ')} ${item.explanation ?? ''} ${p?.note ?? ''} ${p?.bookmarkFolder ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }
      matched.push(item);
    }
    return { total: matched.length, items: matched };
  }, [questions, progressMap, query, chapterFilter]);

  if (!deck) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-lg font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
          Nothing to review yet
        </p>
        <p className="mt-1.5 text-sm text-[#636366] dark:text-[#AEAEB2]">
          Load a question bank to track accuracy, bookmarks, notes, and search offline.
        </p>
        <button
          type="button"
          onClick={onOpenImport}
          className="mt-5 inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#007AFF] px-5 text-sm font-semibold text-white dark:bg-[#0A84FF]"
        >
          Load Question Bank
        </button>
      </div>
    );
  }

  const flaggedQuestions = summary.flaggedIds
    .map((id) => questions.find((q) => q.id === id))
    .filter((q): q is StoredQuestion => Boolean(q));

  const effectiveSelectedFolder =
    selectedFolder === '__all__' ||
    selectedFolder === '__unfiled__' ||
    allBookmarkFolders.includes(selectedFolder)
      ? selectedFolder
      : '__all__';

  const visibleFlaggedQuestions = flaggedQuestions.filter((q) => {
    if (effectiveSelectedFolder === '__all__') return true;
    const f = progressMap.get(q.id)?.bookmarkFolder?.trim() ?? '';
    if (effectiveSelectedFolder === '__unfiled__') return !f;
    return f.toLowerCase() === effectiveSelectedFolder.toLowerCase();
  });

  const notedQuestions = summary.notedIds
    .map((id) => questions.find((q) => q.id === id))
    .filter((q): q is StoredQuestion => Boolean(q));

  const overallAccuracy =
    summary.answered > 0 ? Math.round((summary.correct / summary.answered) * 100) : 0;

  const visibleChapters = showAllChapters
    ? summary.chapterBreakdown
    : summary.chapterBreakdown.slice(0, 8);

  const handleExportSheet = (kind: 'flagged' | 'noted' | 'incorrect', folderFilter?: string) => {
    const count = exportStudySheetMarkdown(deck, questions, progressMap, kind, folderFilter);
    if (count > 0) {
      onToast(`Exported ${count} questions as Markdown.`);
    } else {
      onToast('No questions in that category yet.');
    }
  };

  const handleCreateFolder = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    onAddBookmarkFolder(clean);
    setSelectedFolder(clean);
    setNewFolderDraft('');
    setShowNewFolder(false);
    onToast(`Folder "${clean}" ready.`);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 lg:py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1C1C1E] sm:text-3xl dark:text-[#F5F5F7]">
          Review & Search
        </h1>
        <p className="mt-0.5 text-sm text-[#636366] dark:text-[#AEAEB2]">
          Offline search across {questions.length.toLocaleString()} questions, explanations, notes, and exam history.
        </p>
      </div>

      {/* Offline Search */}
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (val.trim() || chapterFilter !== 'all') setMode('search');
              else if (mode === 'search') setMode('insights');
            }}
            placeholder="Search stems, options, explanations, ID, or notes…"
            className="min-h-[46px] w-full rounded-xl bg-[#767680]/12 pl-10 pr-4 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7] dark:focus:bg-[#1C1C1E]"
          />
        </div>
        {chapters.length > 1 && (
          <select
            aria-label="Filter search by chapter"
            value={chapterFilter}
            onChange={(e) => {
              setChapterFilter(e.target.value);
              if (e.target.value !== 'all' || query.trim()) setMode('search');
              else if (mode === 'search') setMode('insights');
            }}
            className="min-h-[46px] rounded-xl bg-[#767680]/12 px-3.5 text-xs font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF] sm:max-w-[200px] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
          >
            <option value="all">All chapters</option>
            {chapters.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Segmented tabs */}
      <div className="flex gap-1 overflow-x-auto no-scrollbar rounded-[12px] bg-[#767680]/12 p-[3px] dark:bg-[#2C2C2E]">
        {(
          [
            ['insights', 'Stats'],
            ['flagged', `Flagged · ${summary.flaggedIds.length}`],
            ['noted', `Notes · ${summary.notedIds.length}`],
            ['exams', `Exams · ${examHistory.length}`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setQuery('');
              setChapterFilter('all');
              setMode(k);
            }}
            className={`min-h-[38px] flex-1 min-w-fit rounded-[9px] px-3 text-xs font-semibold transition-all tabular-nums whitespace-nowrap ${
              mode === k
                ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                : 'text-[#5C5C60] dark:text-[#AEAEB2]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'search' ? (
        <div className="space-y-3">
          {searchMatches.total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-xs font-medium text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                {searchMatches.total.toLocaleString()}{' '}
                {searchMatches.total === 1 ? 'match' : 'matches'}
                {searchMatches.total > 150 ? ' (showing first 150)' : ''}
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenQuestionList(
                    query ? `Search: ${query}` : chapterFilter,
                    searchMatches.items.map((q) => q.id)
                  )
                }
                className="min-h-[36px] rounded-lg bg-[#007AFF] px-3 text-xs font-semibold text-white whitespace-nowrap dark:bg-[#0A84FF]"
              >
                Practice All {searchMatches.total}
              </button>
            </div>
          )}
          <div className="ios-card overflow-hidden">
            {searchMatches.items.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
                No matching questions found.
              </div>
            ) : (
              searchMatches.items.slice(0, 150).map((q, idx) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() =>
                    onOpenQuestionList(
                      query ? `Search: ${query}` : chapterFilter,
                      [q.id, ...searchMatches.items.map((r) => r.id).filter((id) => id !== q.id)]
                    )
                  }
                  className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E] ${
                    idx > 0 ? 'border-t ios-separator' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                      {q.id} · {q.chapter}
                      {q.subsection ? ` › ${q.subsection}` : ''}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-sm text-[#1C1C1E] dark:text-[#F5F5F7]">
                      {q.question}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
                </button>
              ))
            )}
          </div>
        </div>
      ) : mode === 'flagged' ? (
        <div className="space-y-3">
          {/* Bookmark Folders Filter & Creator */}
          <div className="ios-card p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Folder className="h-4 w-4 shrink-0 text-[#B25E09] dark:text-[#FF9F0A]" />
                <span className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Bookmark Folders
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowNewFolder((v) => !v)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#007AFF]/10 px-3 text-xs font-semibold text-[#007AFF] hover:bg-[#007AFF]/16 whitespace-nowrap dark:bg-[#0A84FF]/16 dark:text-[#409CFF]"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                {showNewFolder ? 'Cancel' : 'New Folder'}
              </button>
            </div>

            {showNewFolder && (
              <div className="rounded-xl bg-[#F2F2F7] p-3 space-y-2.5 animate-fade-in dark:bg-[#2C2C2E]">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newFolderDraft}
                    onChange={(e) => setNewFolderDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateFolder(newFolderDraft);
                      if (e.key === 'Escape') setShowNewFolder(false);
                    }}
                    placeholder="Folder name (e.g., High Yield, Exam Trap)…"
                    className="min-h-[38px] min-w-0 flex-1 rounded-lg bg-white px-3 text-xs text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
                  />
                  <button
                    type="button"
                    disabled={!newFolderDraft.trim()}
                    onClick={() => handleCreateFolder(newFolderDraft)}
                    className="min-h-[38px] rounded-lg bg-[#007AFF] px-3.5 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-45 dark:bg-[#0A84FF]"
                  >
                    Create
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BOOKMARK_FOLDER_PRESETS.filter(
                    (preset) => !allBookmarkFolders.some((f) => f.toLowerCase() === preset.toLowerCase())
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleCreateFolder(preset)}
                      className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#5C5C60] hover:text-[#007AFF] dark:bg-[#1C1C1E] dark:text-[#AEAEB2]"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedFolder('__all__')}
                className={`min-h-[38px] shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  effectiveSelectedFolder === '__all__'
                    ? 'bg-[#FF9500] text-white dark:bg-[#FF9F0A] dark:text-black'
                    : 'bg-[#767680]/12 text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                }`}
              >
                All Flagged · {flaggedQuestions.length}
              </button>
              <button
                type="button"
                onClick={() => setSelectedFolder('__unfiled__')}
                className={`min-h-[38px] shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  effectiveSelectedFolder === '__unfiled__'
                    ? 'bg-[#FF9500] text-white dark:bg-[#FF9F0A] dark:text-black'
                    : 'bg-[#767680]/12 text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                }`}
              >
                Unfiled · {folderCounts.unfiled}
              </button>
              {allBookmarkFolders.map((folder) => {
                const count = folderCounts.counts.get(folder) ?? 0;
                const active = effectiveSelectedFolder === folder;
                return (
                  <div key={folder} className="inline-flex shrink-0 items-center">
                    <button
                      type="button"
                      onClick={() => setSelectedFolder(active ? '__all__' : folder)}
                      className={`min-h-[38px] shrink-0 px-3 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                        active
                          ? 'rounded-l-xl bg-[#FF9500] text-white dark:bg-[#FF9F0A] dark:text-black'
                          : 'rounded-xl bg-[#767680]/12 text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                      }`}
                    >
                      {folder} · {count}
                    </button>
                    {active && (
                      <button
                        type="button"
                        aria-label={`Delete folder ${folder}`}
                        title={`Delete "${folder}" (keeps questions flagged as Unfiled)`}
                        onClick={() => {
                          onDeleteBookmarkFolder(folder);
                          setSelectedFolder('__all__');
                        }}
                        className="flex h-[38px] w-9 items-center justify-center rounded-r-xl bg-[#E08200] text-white hover:bg-[#C77200] dark:bg-[#E08A00] dark:text-black"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {visibleFlaggedQuestions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t ios-separator pt-3">
                <span className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                  {visibleFlaggedQuestions.length}{' '}
                  {visibleFlaggedQuestions.length === 1 ? 'question' : 'questions'}
                  {effectiveSelectedFolder !== '__all__'
                    ? ` in ${effectiveSelectedFolder === '__unfiled__' ? 'Unfiled' : effectiveSelectedFolder}`
                    : ''}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportSheet('flagged', effectiveSelectedFolder)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#767680]/10 px-3 text-xs font-semibold text-[#1C1C1E] hover:bg-[#767680]/16 whitespace-nowrap dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export .md
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartFlashcards(
                        effectiveSelectedFolder === '__all__'
                          ? 'Flagged Flashcards'
                          : effectiveSelectedFolder === '__unfiled__'
                            ? 'Unfiled Flashcards'
                            : `${effectiveSelectedFolder} Cards`,
                        visibleFlaggedQuestions.map((q) => q.id)
                      )
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#007AFF]/12 px-3 text-xs font-semibold text-[#007AFF] hover:bg-[#007AFF]/18 whitespace-nowrap dark:bg-[#0A84FF]/18 dark:text-[#409CFF]"
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    Flashcards
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenQuestionList(
                        effectiveSelectedFolder === '__all__'
                          ? 'Flagged Questions'
                          : effectiveSelectedFolder === '__unfiled__'
                            ? 'Unfiled Bookmarks'
                            : `Folder: ${effectiveSelectedFolder}`,
                        visibleFlaggedQuestions.map((q) => q.id)
                      )
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#007AFF] px-3.5 text-xs font-semibold text-white whitespace-nowrap dark:bg-[#0A84FF]"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Practice Folder
                  </button>
                </div>
              </div>
            )}
          </div>

          <QuestionSubList
            items={visibleFlaggedQuestions}
            emptyIcon={<Bookmark className="h-6 w-6 text-[#8E8E93]" />}
            emptyText={
              effectiveSelectedFolder === '__all__'
                ? 'No flagged questions yet. Tap the bookmark icon during practice to save questions here.'
                : 'No bookmarked questions in this folder yet. Assign any flagged question below or from the player.'
            }
            progressMap={progressMap}
            bookmarkFolders={allBookmarkFolders}
            onChangeFolder={onSetBookmarkFolder}
            onSelect={(id) => {
              const ids = visibleFlaggedQuestions.map((q) => q.id);
              const ordered = [id, ...ids.filter((x) => x !== id)];
              onOpenQuestionList(
                effectiveSelectedFolder === '__all__'
                  ? 'Flagged Questions'
                  : effectiveSelectedFolder === '__unfiled__'
                    ? 'Unfiled Bookmarks'
                    : `Folder: ${effectiveSelectedFolder}`,
                ordered
              );
            }}
          />
        </div>
      ) : mode === 'noted' ? (
        <div className="space-y-3">
          {notedQuestions.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  onStartFlashcards(
                    'Noted Flashcards',
                    notedQuestions.map((q) => q.id)
                  )
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#007AFF]/12 px-3.5 text-xs font-semibold text-[#007AFF] hover:bg-[#007AFF]/18 whitespace-nowrap dark:bg-[#0A84FF]/18 dark:text-[#409CFF]"
              >
                <Repeat className="h-3.5 w-3.5" />
                Flashcards ({notedQuestions.length})
              </button>
              <button
                type="button"
                onClick={() => handleExportSheet('noted')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#767680]/10 px-3.5 text-xs font-semibold text-[#1C1C1E] hover:bg-[#767680]/16 whitespace-nowrap dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              >
                <Download className="h-3.5 w-3.5" />
                Export Notes (.md)
              </button>
            </div>
          )}
          <QuestionSubList
            items={notedQuestions}
            emptyIcon={<StickyNote className="h-6 w-6 text-[#8E8E93]" />}
            emptyText="No personal notes yet. Add notes below any question during study mode."
            progressMap={progressMap}
            showNote
            onSelect={(id) => {
              const ordered = [id, ...summary.notedIds.filter((x) => x !== id)];
              onOpenQuestionList('Noted Questions', ordered);
            }}
          />
        </div>
      ) : mode === 'exams' ? (
        <div className="ios-card overflow-hidden">
          {examHistory.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <Clock className="h-6 w-6 text-[#8E8E93]" />
              <p className="mt-3 max-w-xs text-sm text-[#636366] dark:text-[#AEAEB2]">
                No completed exams yet. Run a Timed Exam from Library or Custom Session to log your scores.
              </p>
            </div>
          ) : (
            examHistory.map((ex, idx) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => onOpenQuestionList(`Review: ${ex.title}`, ex.questionIds, ex.deckIds)}
                className={`flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E] ${
                  idx > 0 ? 'border-t ios-separator' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                    {ex.title}
                  </p>
                  <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                    {new Date(ex.completedAt).toLocaleDateString()} · {ex.correct}/{ex.total} correct ·{' '}
                    {Math.floor(ex.durationSeconds / 60)}m {ex.durationSeconds % 60}s
                    {ex.efficiency !== undefined ? ` · ${ex.efficiency}% eff` : ''}
                  </p>
                </div>
                <span
                  className={`text-sm font-bold tabular-nums ${
                    ex.accuracy >= 75
                      ? 'text-[#1E8E3E] dark:text-[#30D158]'
                      : ex.accuracy >= 50
                        ? 'text-[#B25E09] dark:text-[#FF9F0A]'
                        : 'text-[#D93025] dark:text-[#FF453A]'
                  }`}
                >
                  {ex.accuracy}%
                </span>
              </button>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Exam-Calibrated Readiness Card */}
          {(() => {
            const readiness = computeExamReadiness(
              profile.examTarget,
              questions,
              progressMap,
              allExamHistory,
              streak.current,
              {
                decks,
                allBankQuestions,
                allProgressByKey,
              }
            );
            const activeSubjects = readiness.subjectBreakdown.filter((s) => s.total > 0);
            const previewSubjects =
              activeSubjects.length > 0
                ? activeSubjects.slice(0, 6)
                : readiness.subjectBreakdown.slice(0, 6);
            return (
              <section className="ios-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#007AFF] dark:text-[#409CFF]">
                      {readiness.exam.fullName}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                      <h2 className="text-2xl font-bold tracking-tight text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                        {readiness.answeredCount > 0
                          ? `${readiness.score}% Ready`
                          : 'Baseline Ready'}
                      </h2>
                      <span className="text-xs font-semibold text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                        · {readiness.tierLabel}
                        {readiness.answeredCount > 0
                          ? ` · Est. ${readiness.projectedScore} ${readiness.exam.scoreUnit}`
                          : ` (Target ${readiness.exam.targetAccuracy}%+)`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#636366] dark:text-[#AEAEB2]">
                      {readiness.nextAction}
                    </p>
                  </div>

                  <select
                    aria-label="Target exam blueprint"
                    value={profile.examTarget}
                    onChange={(e) => onChangeExamTarget(e.target.value as ExamTarget)}
                    className="min-h-[38px] shrink-0 rounded-xl bg-[#767680]/12 px-3 text-xs font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                  >
                    {EXAM_TARGET_LIST.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.label} ({ex.totalExamQuestions} Qs)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-3 border-t ios-separator pt-3.5 sm:grid-cols-3">
                  {readiness.pillars.map((pillar) => (
                    <div key={pillar.label} className="min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                          {pillar.label}
                        </span>
                        <span className="shrink-0 font-bold text-[#007AFF] tabular-nums dark:text-[#409CFF]">
                          {pillar.score}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#3A3A3C]">
                        <div
                          className="h-full rounded-full bg-[#007AFF] transition-all duration-300 dark:bg-[#0A84FF]"
                          style={{ width: `${Math.max(3, pillar.score)}%` }}
                        />
                      </div>
                      <p className="mt-1 truncate text-[11px] text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                        {pillar.detail}
                      </p>
                    </div>
                  ))}
                </div>

                {previewSubjects.length > 0 && (
                  <div className="border-t ios-separator pt-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#5C5C60] dark:text-[#AEAEB2]">
                      <span>{readiness.exam.label} Subject Weightage Balance</span>
                      <span className="tabular-nums">
                        {readiness.coveredWeightPct}% syllabus active
                      </span>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {previewSubjects.map((row) => (
                        <div
                          key={row.subject}
                          className="flex items-center justify-between gap-2 rounded-xl bg-[#767680]/6 px-3 py-2 text-xs dark:bg-[#2C2C2E]/70"
                        >
                          <span className="truncate font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                            {row.subject}{' '}
                            <span className="text-[11px] text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                              · {row.expectedQuestions}Q ({row.examWeightPct}%)
                            </span>
                          </span>
                          <span
                            className={`shrink-0 font-bold tabular-nums ${
                              row.answered === 0
                                ? 'text-[#8E8E93]'
                                : row.accuracyPct >= readiness.exam.targetAccuracy
                                  ? 'text-[#1E8E3E] dark:text-[#30D158]'
                                  : row.accuracyPct >= readiness.exam.passLine
                                    ? 'text-[#007AFF] dark:text-[#409CFF]'
                                    : 'text-[#D93025] dark:text-[#FF453A]'
                            }`}
                          >
                            {row.answered > 0 ? `${row.accuracyPct}%` : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          })()}

          {/* Summary Metrics */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricCard label="Answered" value={summary.answered.toLocaleString()} />
            <MetricCard
              label="Accuracy"
              value={summary.answered > 0 ? `${overallAccuracy}%` : '—'}
            />
            <MetricCard label="Incorrect" value={summary.incorrectIds.length.toLocaleString()} />
            <MetricCard label="Mastered" value={summary.mastered.toLocaleString()} />
          </div>

          {/* Interactive Accuracy & Efficiency Trend Chart */}
          <section className="ios-card p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/18 dark:text-[#409CFF]">
                  <TrendingUp className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                      Score Progression
                    </h2>
                    {trendDelta !== null && (
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          trendDelta > 0
                            ? 'text-[#1E8E3E] dark:text-[#30D158]'
                            : trendDelta < 0
                              ? 'text-[#D93025] dark:text-[#FF453A]'
                              : 'text-[#636366] dark:text-[#AEAEB2]'
                        }`}
                      >
                        {trendDelta > 0 ? `+${trendDelta}%` : `${trendDelta}%`}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">
                    Accuracy{hasEfficiencyData ? ' & efficiency' : ''} across completed sessions
                  </p>
                </div>
              </div>

              {trendData.length >= 2 && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="inline-flex rounded-[10px] bg-[#767680]/12 p-[2px] dark:bg-[#2C2C2E]">
                    {(
                      [
                        ['both', 'Both'],
                        ['accuracy', 'Accuracy'],
                        ['efficiency', 'Efficiency'],
                      ] as const
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        disabled={k === 'efficiency' && !hasEfficiencyData}
                        onClick={() => setChartMetric(k)}
                        className={`min-h-[30px] rounded-[8px] px-2.5 text-[11px] font-semibold transition-all whitespace-nowrap disabled:opacity-40 ${
                          chartMetric === k
                            ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                            : 'text-[#5C5C60] dark:text-[#AEAEB2]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {examHistory.length > 10 && (
                    <div className="inline-flex rounded-[10px] bg-[#767680]/12 p-[2px] dark:bg-[#2C2C2E]">
                      {(
                        [
                          ['10', '10'],
                          ['25', '25'],
                          ['all', 'All'],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setChartRange(k)}
                          className={`min-h-[30px] rounded-[8px] px-2 text-[11px] font-semibold transition-all tabular-nums ${
                            chartRange === k
                              ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                              : 'text-[#5C5C60] dark:text-[#AEAEB2]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {trendData.length < 2 ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-2xl bg-[#767680]/6 px-5 py-9 text-center dark:bg-[#2C2C2E]/50">
                <TrendingUp className="h-6 w-6 text-[#8E8E93]" />
                <p className="mt-2.5 max-w-xs text-sm text-[#636366] dark:text-[#AEAEB2]">
                  {trendData.length === 1
                    ? `First session logged (${trendData[0].accuracy}%). Complete one more session to unlock your trend line.`
                    : 'Finish at least 2 practice or exam sessions to visualize your accuracy progression over time.'}
                </p>
              </div>
            ) : (
              <div className="mt-4">
                <div className="h-[230px] w-full sm:h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={trendData}
                      margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id={`meddeckAccFill-${chartGradId}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#007AFF" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#007AFF" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="rgba(142, 142, 147, 0.22)"
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#8E8E93' }}
                        tickLine={false}
                        axisLine={false}
                        minTickGap={20}
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fontSize: 11, fill: '#8E8E93' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip
                        content={<TrendTooltip />}
                        cursor={{ stroke: 'rgba(142, 142, 147, 0.35)', strokeWidth: 1 }}
                      />
                      {(chartMetric === 'both' || chartMetric === 'accuracy') && (
                        <Area
                          type="monotone"
                          dataKey="accuracy"
                          name="Accuracy"
                          stroke="#007AFF"
                          strokeWidth={2.5}
                          fill={`url(#meddeckAccFill-${chartGradId})`}
                          dot={{ r: 3.5, fill: '#007AFF', strokeWidth: 0 }}
                          activeDot={{ r: 6, fill: '#007AFF', stroke: '#fff', strokeWidth: 2 }}
                        />
                      )}
                      {(chartMetric === 'both' || chartMetric === 'efficiency') &&
                        hasEfficiencyData && (
                          <Line
                            type="monotone"
                            dataKey="efficiency"
                            name="Efficiency"
                            stroke="#34C759"
                            strokeWidth={2.2}
                            strokeDasharray="5 4"
                            connectNulls
                            dot={{ r: 3, fill: '#34C759', strokeWidth: 0 }}
                            activeDot={{ r: 5.5, fill: '#34C759', stroke: '#fff', strokeWidth: 2 }}
                          />
                        )}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-end gap-4 text-[11px] font-medium text-[#636366] dark:text-[#AEAEB2]">
                  {(chartMetric === 'both' || chartMetric === 'accuracy') && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#007AFF]" />
                      Accuracy %
                    </span>
                  )}
                  {(chartMetric === 'both' || chartMetric === 'efficiency') &&
                    hasEfficiencyData && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-0.5 w-4 border-t-2 border-dashed border-[#34C759]" />
                        Efficiency %
                      </span>
                    )}
                </div>
              </div>
            )}
          </section>

          {/* Daily Activity Heatmap */}
          <DailyActivityHeatmap
            dailyActivity={dailyActivity}
            dailyGoal={dailyGoal}
            streak={streak}
          />

          {/* Weak-Spot Auto-Drill */}
          {summary.weakDrillIds.length > 0 && (
            <section className="ios-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF3B30]/10 text-[#D93025] dark:bg-[#FF453A]/18 dark:text-[#FF453A]">
                  <Target className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                    Weak-Spot Auto-Drill
                  </p>
                  <p className="mt-0.5 text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                    {summary.weakChapters.length > 0
                      ? summary.weakChapters
                          .slice(0, 3)
                          .map((c) => `${c.name} (${c.accuracy}%)`)
                          .join(' · ')
                      : `${summary.weakDrillIds.length} priority questions`}{' '}
                    · {summary.weakDrillIds.length.toLocaleString()} Qs queued
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onStartWeakDrill('Weak-Spot Auto-Drill', summary.weakDrillIds)
                }
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#007AFF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0062CC] whitespace-nowrap shrink-0 dark:bg-[#0A84FF]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Drill Weakest Topics
              </button>
            </section>
          )}

          {(summary.incorrectIds.length > 0 || summary.reviewIds.length > 0) && (
            <div className="ios-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
              <div>
                <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Review missed &amp; hard questions
                </p>
                <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                  {summary.incorrectIds.length} incorrect · {summary.reviewIds.length} marked Hard/Again
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(summary.incorrectIds.length > 0 || summary.reviewIds.length > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartFlashcards(
                        'Missed & Hard Cards',
                        Array.from(new Set([...summary.incorrectIds, ...summary.reviewIds]))
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#007AFF]/12 px-3.5 text-xs font-semibold text-[#007AFF] whitespace-nowrap dark:bg-[#0A84FF]/18 dark:text-[#409CFF]"
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    Flashcards
                  </button>
                )}
                {summary.incorrectIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleExportSheet('incorrect')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#767680]/10 px-3.5 text-xs font-semibold text-[#1C1C1E] whitespace-nowrap dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export .md
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenQuestionList('Incorrect Questions', summary.incorrectIds)}
                      className="min-h-[40px] rounded-xl bg-[#007AFF] px-4 text-xs font-semibold text-white whitespace-nowrap dark:bg-[#0A84FF]"
                    >
                      Practice Missed
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Chapter Accuracy Breakdown */}
          <section>
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                Chapter Accuracy
              </h2>
              {summary.chapterBreakdown.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllChapters((v) => !v)}
                  className="text-xs font-semibold text-[#007AFF] dark:text-[#409CFF]"
                >
                  {showAllChapters
                    ? 'Show top 8'
                    : `Show all ${summary.chapterBreakdown.length}`}
                </button>
              )}
            </div>
            <div className="ios-card overflow-hidden">
              {visibleChapters.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
                  Answer a few questions to see chapter-by-chapter accuracy.
                </div>
              ) : (
                visibleChapters.map((ch, idx) => (
                  <button
                    key={ch.name}
                    type="button"
                    onClick={() =>
                      onOpenQuestionList(
                        ch.name,
                        questions.filter((q) => q.chapter === ch.name).map((q) => q.id)
                      )
                    }
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E] ${
                      idx > 0 ? 'border-t ios-separator' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                        {ch.name}
                      </p>
                      <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                        {ch.correct} of {ch.answered} correct
                      </p>
                    </div>
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        ch.accuracy >= 75
                          ? 'text-[#1E8E3E] dark:text-[#30D158]'
                          : ch.accuracy >= 50
                            ? 'text-[#B25E09] dark:text-[#FF9F0A]'
                            : 'text-[#D93025] dark:text-[#FF453A]'
                      }`}
                    >
                      {ch.accuracy}%
                    </span>
                  </button>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

const TrendTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload: TrendPoint }>;
}> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const pt = payload[0].payload;
  return (
    <div className="rounded-2xl border border-black/8 bg-white/96 p-3 shadow-xl backdrop-blur-md dark:border-white/12 dark:bg-[#1C1C1E]/96">
      <p className="max-w-[200px] truncate text-xs font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
        {pt.title}
      </p>
      <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">{pt.dateFull}</p>
      <div className="mt-2 space-y-1 text-xs tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#007AFF] font-medium dark:text-[#409CFF]">Accuracy</span>
          <span className="font-bold text-[#1C1C1E] dark:text-[#F5F5F7]">
            {pt.accuracy}% ({pt.correct}/{pt.total})
          </span>
        </div>
        {pt.efficiency !== null && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#1E8E3E] font-medium dark:text-[#30D158]">Efficiency</span>
            <span className="font-bold text-[#1C1C1E] dark:text-[#F5F5F7]">
              {pt.efficiency}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

const DailyActivityHeatmap: React.FC<{
  dailyActivity: Record<string, number>;
  dailyGoal: number;
  streak: { current: number; best: number; todayCount: number };
}> = ({ dailyActivity, dailyGoal, streak }) => {
  const [selectedDay, setSelectedDay] = useState<{ dateKey: string; label: string; count: number } | null>(null);

  const { weeks, total84 } = useMemo(() => {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    // Align end to upcoming Saturday so weeks form neat 7-day columns (Sun..Sat)
    const totalDays = 84;
    const end = new Date(today);
    const start = new Date(today);
    start.setDate(end.getDate() - (totalDays - 1));
    // Rewind start to Sunday so rows line up Mon/Wed/Fri cleanly
    const leadPad = start.getDay();
    const gridStart = new Date(start);
    gridStart.setDate(start.getDate() - leadPad);

    const cols: Array<Array<{ dateKey: string; label: string; count: number; future: boolean }>> = [];
    let cursor = new Date(gridStart);
    let sum = 0;

    while (cursor <= end || cols.length < 12) {
      const col: Array<{ dateKey: string; label: string; count: number; future: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const key = toLocalDateKey(cursor.getTime());
        const future = cursor > end;
        const count = future ? 0 : (dailyActivity[key] ?? 0);
        if (!future) sum += count;
        col.push({
          dateKey: key,
          label: cursor.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          count,
          future,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(col);
      if (cursor > end && cols.length >= 12) break;
    }

    return { weeks: cols, total84: sum };
  }, [dailyActivity]);

  const cellColor = (count: number, future: boolean) => {
    if (future) return 'bg-transparent';
    if (count === 0) return 'bg-[#E5E5EA]/75 dark:bg-[#2C2C2E]';
    if (count < Math.max(5, Math.round(dailyGoal * 0.35))) {
      return 'bg-[#007AFF]/28 dark:bg-[#0A84FF]/32';
    }
    if (count < Math.max(12, Math.round(dailyGoal * 0.75))) {
      return 'bg-[#007AFF]/58 dark:bg-[#0A84FF]/62';
    }
    if (count < dailyGoal) {
      return 'bg-[#007AFF] dark:bg-[#0A84FF]';
    }
    return 'bg-[#1E8E3E] dark:bg-[#30D158]';
  };

  return (
    <section className="ios-card p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FF9500]/12 text-[#B25E09] dark:bg-[#FF9F0A]/18 dark:text-[#FF9F0A]">
            <CalendarDays className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              Daily Study Activity
            </h2>
            <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
              {selectedDay
                ? `${selectedDay.label}: ${selectedDay.count} ${selectedDay.count === 1 ? 'question' : 'questions'}`
                : `${total84.toLocaleString()} solved over last 12 weeks`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs font-semibold tabular-nums text-[#5C5C60] dark:text-[#AEAEB2]">
          <span className="inline-flex items-center gap-1 text-[#B25E09] dark:text-[#FF9F0A]">
            <Flame className="h-3.5 w-3.5 fill-current" />
            {streak.current}d current
          </span>
          <span>·</span>
          <span>{streak.best}d best</span>
        </div>
      </div>

      <div className="overflow-x-auto no-scrollbar pb-1">
        <div className="inline-grid w-max grid-flow-col auto-cols-max gap-1.5">
          {weeks.map((week, wIdx) => (
            <div key={wIdx} className="grid grid-rows-7 gap-1.5">
              {week.map((cell) => (
                <button
                  key={cell.dateKey}
                  type="button"
                  disabled={cell.future}
                  onMouseEnter={() =>
                    !cell.future &&
                    setSelectedDay({ dateKey: cell.dateKey, label: cell.label, count: cell.count })
                  }
                  onClick={() =>
                    !cell.future &&
                    setSelectedDay({ dateKey: cell.dateKey, label: cell.label, count: cell.count })
                  }
                  aria-label={`${cell.label}: ${cell.count} solved`}
                  className={`h-3.5 w-3.5 sm:h-4 sm:w-4 rounded-[4px] transition-transform hover:scale-110 focus:outline-none ${cellColor(
                    cell.count,
                    cell.future
                  )} ${
                    selectedDay?.dateKey === cell.dateKey ? 'ring-2 ring-[#1C1C1E] dark:ring-white' : ''
                  }`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#636366] dark:text-[#AEAEB2]">
        <span>Tap any square to inspect daily count</span>
        <div className="flex items-center gap-1">
          <span>Less</span>
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E5E5EA]/75 dark:bg-[#2C2C2E]" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[#007AFF]/30 dark:bg-[#0A84FF]/32" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[#007AFF]/60 dark:bg-[#0A84FF]/62" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[#007AFF] dark:bg-[#0A84FF]" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1E8E3E] dark:bg-[#30D158]" />
          <span>Goal+</span>
        </div>
      </div>
    </section>
  );
};

const MetricCard: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="ios-card p-4">
    <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">{label}</p>
    <p className="mt-1 text-2xl font-bold tracking-tight text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
      {value}
    </p>
  </div>
);

const QuestionSubList: React.FC<{
  items: StoredQuestion[];
  emptyIcon: React.ReactNode;
  emptyText: string;
  progressMap: Map<string, QuestionProgress>;
  showNote?: boolean;
  bookmarkFolders?: string[];
  onChangeFolder?: (question: StoredQuestion, folder: string) => Promise<void>;
  onSelect: (id: string) => void;
}> = ({
  items,
  emptyIcon,
  emptyText,
  progressMap,
  showNote,
  bookmarkFolders,
  onChangeFolder,
  onSelect,
}) => (
  <div className="ios-card overflow-hidden">
    {items.length === 0 ? (
      <div className="flex flex-col items-center px-6 py-12 text-center">
        {emptyIcon}
        <p className="mt-3 max-w-xs text-sm text-[#636366] dark:text-[#AEAEB2]">{emptyText}</p>
      </div>
    ) : (
      items.map((q, idx) => {
        const p = progressMap.get(q.id);
        return (
          <div
            key={q.id}
            className={`flex flex-col gap-2 px-4 py-3.5 transition-colors hover:bg-[#F2F2F7]/50 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-[#2C2C2E]/60 ${
              idx > 0 ? 'border-t ios-separator' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => onSelect(q.id)}
              className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                  {q.id} · {q.chapter}
                  {q.subsection ? ` › ${q.subsection}` : ''}
                </p>
                <p className="mt-0.5 line-clamp-2 text-sm text-[#1C1C1E] dark:text-[#F5F5F7]">
                  {q.question}
                </p>
                {showNote && p?.note && (
                  <p className="mt-1 line-clamp-2 text-xs text-[#007AFF] dark:text-[#409CFF]">
                    Note: {p.note}
                  </p>
                )}
              </div>
              {!onChangeFolder && <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />}
            </button>
            {onChangeFolder && bookmarkFolders && (
              <div className="flex items-center gap-2 shrink-0 sm:pl-2">
                <select
                  aria-label={`Assign folder for ${q.id}`}
                  value={p?.bookmarkFolder?.trim() ?? ''}
                  onChange={(e) => onChangeFolder(q, e.target.value)}
                  className="min-h-[34px] max-w-[160px] rounded-lg bg-[#767680]/12 px-2.5 text-xs font-medium text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#FF9500] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  <option value="">Unfiled</option>
                  {bookmarkFolders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onSelect(q.id)}
                  aria-label={`Open ${q.id}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8E8E93] hover:bg-[#767680]/12"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        );
      })
    )}
  </div>
);
