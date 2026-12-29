import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  Clock,
  Download,
  Search,
  StickyNote,
} from 'lucide-react';
import type { DeckMeta, ExamRecord, QuestionProgress, StoredQuestion } from '../types';
import { exportStudySheetMarkdown } from '../lib/importer';

interface ReviewViewProps {
  deck: DeckMeta | null;
  questions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  examHistory: ExamRecord[];
  onOpenQuestionList: (title: string, questionIds: string[], deckIds?: string[]) => void;
  onOpenImport: () => void;
  onToast: (message: string) => void;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  deck,
  questions,
  progressMap,
  examHistory,
  onOpenQuestionList,
  onOpenImport,
  onToast,
}) => {
  const [query, setQuery] = useState('');
  const [chapterFilter, setChapterFilter] = useState<string>('all');
  const [mode, setMode] = useState<'insights' | 'flagged' | 'noted' | 'exams' | 'search'>('insights');
  const [showAllChapters, setShowAllChapters] = useState(false);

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

    return {
      answered,
      correct,
      mastered,
      incorrectIds,
      flaggedIds,
      notedIds,
      reviewIds,
      chapterBreakdown,
    };
  }, [questions, progressMap]);

  const searchMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q && chapterFilter === 'all') return { total: 0, items: [] as StoredQuestion[] };
    const matched: StoredQuestion[] = [];
    for (const item of questions) {
      if (chapterFilter !== 'all' && item.chapter !== chapterFilter) continue;
      if (q) {
        const p = progressMap.get(item.id);
        const haystack =
          `${item.id} ${item.chapter} ${item.subsection ?? ''} ${item.question} ${Object.values(item.options).join(' ')} ${item.explanation ?? ''} ${p?.note ?? ''}`.toLowerCase();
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

  const notedQuestions = summary.notedIds
    .map((id) => questions.find((q) => q.id === id))
    .filter((q): q is StoredQuestion => Boolean(q));

  const overallAccuracy =
    summary.answered > 0 ? Math.round((summary.correct / summary.answered) * 100) : 0;

  const visibleChapters = showAllChapters
    ? summary.chapterBreakdown
    : summary.chapterBreakdown.slice(0, 8);

  const handleExportSheet = (kind: 'flagged' | 'noted' | 'incorrect') => {
    const count = exportStudySheetMarkdown(deck, questions, progressMap, kind);
    if (count > 0) {
      onToast(`Exported ${count} questions as Markdown.`);
    } else {
      onToast('No questions in that category yet.');
    }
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
          {flaggedQuestions.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleExportSheet('flagged')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#767680]/10 px-3.5 text-xs font-semibold text-[#1C1C1E] hover:bg-[#767680]/16 dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              >
                <Download className="h-3.5 w-3.5" />
                Export Study Sheet (.md)
              </button>
            </div>
          )}
          <QuestionSubList
            items={flaggedQuestions}
            emptyIcon={<Bookmark className="h-6 w-6 text-[#8E8E93]" />}
            emptyText="No flagged questions yet. Tap the bookmark icon during practice to save questions here."
            progressMap={progressMap}
            onSelect={(id) => {
              const ordered = [id, ...summary.flaggedIds.filter((x) => x !== id)];
              onOpenQuestionList('Flagged Questions', ordered);
            }}
          />
        </div>
      ) : mode === 'noted' ? (
        <div className="space-y-3">
          {notedQuestions.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleExportSheet('noted')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#767680]/10 px-3.5 text-xs font-semibold text-[#1C1C1E] hover:bg-[#767680]/16 dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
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

          {(summary.incorrectIds.length > 0 || summary.reviewIds.length > 0) && (
            <div className="ios-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
              <div>
                <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Review missed & hard questions
                </p>
                <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                  {summary.incorrectIds.length} incorrect · {summary.reviewIds.length} marked Hard/Again
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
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
  onSelect: (id: string) => void;
}> = ({ items, emptyIcon, emptyText, progressMap, showNote, onSelect }) => (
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
          <button
            key={q.id}
            type="button"
            onClick={() => onSelect(q.id)}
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
              {showNote && p?.note && (
                <p className="mt-1 line-clamp-2 text-xs text-[#007AFF] dark:text-[#409CFF]">
                  Note: {p.note}
                </p>
              )}
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
          </button>
        );
      })
    )}
  </div>
);
