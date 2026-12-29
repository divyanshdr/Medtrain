import React, { useMemo, useState } from 'react';
import { Bookmark, ChevronRight, Search, StickyNote } from 'lucide-react';
import type { DeckMeta, QuestionProgress, StoredQuestion } from '../types';

interface ReviewViewProps {
  deck: DeckMeta | null;
  questions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  onOpenQuestionList: (title: string, questionIds: string[]) => void;
  onOpenImport: () => void;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  deck,
  questions,
  progressMap,
  onOpenQuestionList,
  onOpenImport,
}) => {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'insights' | 'flagged' | 'noted' | 'search'>('insights');

  const summary = useMemo(() => {
    let answered = 0;
    let correct = 0;
    let incorrectIds: string[] = [];
    let flaggedIds: string[] = [];
    let notedIds: string[] = [];

    const chMap = new Map<string, { name: string; answered: number; correct: number }>();

    for (const q of questions) {
      const p = progressMap.get(q.id);
      if (p?.flagged) flaggedIds.push(q.id);
      if (p?.note?.trim()) notedIds.push(q.id);
      if (p?.selectedOption) {
        answered++;
        if (p.isCorrect) correct++;
        else incorrectIds.push(q.id);

        const row = chMap.get(q.chapter) ?? { name: q.chapter, answered: 0, correct: 0 };
        row.answered++;
        if (p.isCorrect) row.correct++;
        chMap.set(q.chapter, row);
      }
    }

    const weakChapters = Array.from(chMap.values())
      .map((c) => ({ ...c, accuracy: Math.round((c.correct / c.answered) * 100) }))
      .sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered)
      .slice(0, 8);

    return { answered, correct, incorrectIds, flaggedIds, notedIds, weakChapters };
  }, [questions, progressMap]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: StoredQuestion[] = [];
    for (const item of questions) {
      const p = progressMap.get(item.id);
      const haystack =
        `${item.id} ${item.chapter} ${item.question} ${Object.values(item.options).join(' ')} ${p?.note ?? ''}`.toLowerCase();
      if (haystack.includes(q)) {
        out.push(item);
        if (out.length >= 60) break;
      }
    }
    return out;
  }, [questions, progressMap, query]);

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

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 lg:py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1C1C1E] sm:text-3xl dark:text-[#F5F5F7]">
          Review & Search
        </h1>
        <p className="mt-0.5 text-sm text-[#636366] dark:text-[#AEAEB2]">
          Instant offline search across {questions.length.toLocaleString()} questions, notes, and bookmarks.
        </p>
      </div>

      {/* Offline Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim()) setMode('search');
            else if (mode === 'search') setMode('insights');
          }}
          placeholder="Search question text, ID, topic, or your notes…"
          className="min-h-[46px] w-full rounded-xl bg-[#767680]/12 pl-10 pr-4 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7] dark:focus:bg-[#1C1C1E]"
        />
      </div>

      {/* Segmented tabs */}
      <div className="grid grid-cols-3 rounded-[11px] bg-[#767680]/12 p-[3px] sm:max-w-sm dark:bg-[#2C2C2E]">
        {(
          [
            ['insights', 'Stats'],
            ['flagged', `Flagged (${summary.flaggedIds.length})`],
            ['noted', `Notes (${summary.notedIds.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              setQuery('');
              setMode(k);
            }}
            className={`min-h-[38px] rounded-[8px] px-2 text-xs font-semibold transition-all tabular-nums whitespace-nowrap ${
              mode === k
                ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                : 'text-[#636366] dark:text-[#AEAEB2]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'search' ? (
        <div className="ios-card overflow-hidden">
          {searchResults.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
              No matching questions for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            searchResults.map((q, idx) => (
              <button
                key={q.id}
                type="button"
                onClick={() =>
                  onOpenQuestionList(
                    `Search: ${query}`,
                    [q.id, ...searchResults.map((r) => r.id).filter((id) => id !== q.id)]
                  )
                }
                className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E] ${
                  idx > 0 ? 'border-t ios-separator' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                    {q.id} · {q.chapter}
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
      ) : mode === 'flagged' ? (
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
      ) : mode === 'noted' ? (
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
            <MetricCard label="Flagged" value={summary.flaggedIds.length.toLocaleString()} />
          </div>

          {summary.incorrectIds.length > 0 && (
            <div className="ios-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
              <div>
                <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Review missed questions
                </p>
                <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                  {summary.incorrectIds.length} questions answered incorrectly across this bank
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenQuestionList('Incorrect Questions', summary.incorrectIds)}
                className="min-h-[42px] rounded-xl bg-[#007AFF] px-4 text-xs font-semibold text-white whitespace-nowrap dark:bg-[#0A84FF]"
              >
                Practice Missed
              </button>
            </div>
          )}

          {/* Weak Chapters */}
          <section>
            <h2 className="mb-3 px-1 text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              Chapters Needing Focus
            </h2>
            <div className="ios-card overflow-hidden">
              {summary.weakChapters.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
                  Answer a few questions to see chapter-by-chapter accuracy.
                </div>
              ) : (
                summary.weakChapters.map((ch, idx) => (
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
