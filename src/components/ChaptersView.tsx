import React, { useMemo, useState } from 'react';
import { ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react';
import type {
  DeckMeta,
  QuestionProgress,
  SessionFilter,
  SessionMode,
  StoredQuestion,
} from '../types';

interface ChaptersViewProps {
  deck: DeckMeta | null;
  questions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  onStartChapter: (chapter: string) => void;
  onStartCustomSession: (opts: {
    title: string;
    mode: SessionMode;
    filter: SessionFilter;
    chapters: string[];
    shuffle: boolean;
    limit: number | null;
  }) => void;
  onOpenImport: () => void;
}

export const ChaptersView: React.FC<ChaptersViewProps> = ({
  deck,
  questions,
  progressMap,
  onStartChapter,
  onStartCustomSession,
  onOpenImport,
}) => {
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'in_progress' | 'unstarted'>('all');
  const [showBuilder, setShowBuilder] = useState(false);

  const chapterStats = useMemo(() => {
    const map = new Map<
      string,
      { name: string; total: number; answered: number; correct: number; flagged: number; images: number }
    >();
    for (const q of questions) {
      let row = map.get(q.chapter);
      if (!row) {
        row = { name: q.chapter, total: 0, answered: 0, correct: 0, flagged: 0, images: 0 };
        map.set(q.chapter, row);
      }
      row.total++;
      if (q.question_images.length > 0 || q.explanation_images.length > 0) row.images++;
      const p = progressMap.get(q.id);
      if (p?.flagged) row.flagged++;
      if (p?.selectedOption) {
        row.answered++;
        if (p.isCorrect) row.correct++;
      }
    }
    return Array.from(map.values());
  }, [questions, progressMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chapterStats.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q)) return false;
      if (filterTab === 'in_progress' && (c.answered === 0 || c.answered === c.total)) return false;
      if (filterTab === 'unstarted' && c.answered > 0) return false;
      return true;
    });
  }, [chapterStats, query, filterTab]);

  if (!deck) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-lg font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
          No bank loaded yet
        </p>
        <p className="mt-1.5 text-sm text-[#636366] dark:text-[#AEAEB2]">
          Load a compiled ZIP bundle or JSON file to browse chapters offline.
        </p>
        <button
          type="button"
          onClick={onOpenImport}
          className="mt-5 inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#007AFF] px-5 text-sm font-semibold text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
        >
          Load Question Bank
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1C1E] sm:text-3xl dark:text-[#F5F5F7]">
            Chapters
          </h1>
          <p className="mt-0.5 text-sm text-[#636366] tabular-nums dark:text-[#AEAEB2]">
            {chapterStats.length} chapters · {questions.length.toLocaleString()} questions
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowBuilder(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#007AFF] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0066D6] whitespace-nowrap shrink-0 dark:bg-[#0A84FF]"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Custom Session
        </button>
      </div>

      {/* Search + Segmented Control */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter chapters…"
            className="min-h-[44px] w-full rounded-xl bg-[#767680]/12 pl-10 pr-4 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7] dark:focus:bg-[#1C1C1E]"
          />
        </div>

        <div className="grid grid-cols-3 rounded-[11px] bg-[#767680]/12 p-[3px] sm:w-auto sm:min-w-[280px] dark:bg-[#2C2C2E]">
          {(
            [
              ['all', 'All'],
              ['in_progress', 'Active'],
              ['unstarted', 'New'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterTab(key)}
              className={`min-h-[38px] rounded-[8px] px-3 text-xs font-semibold transition-all whitespace-nowrap ${
                filterTab === key
                  ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                  : 'text-[#636366] hover:text-[#1C1C1E] dark:text-[#AEAEB2] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Inset Grouped Chapter List */}
      <div className="ios-card overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
            No chapters match your current filter.
          </div>
        ) : (
          filtered.map((ch, idx) => {
            const pct = ch.total > 0 ? Math.round((ch.answered / ch.total) * 100) : 0;
            const acc = ch.answered > 0 ? Math.round((ch.correct / ch.answered) * 100) : null;
            return (
              <button
                key={ch.name}
                type="button"
                onClick={() => onStartChapter(ch.name)}
                className={`flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors min-h-[68px] hover:bg-[#F2F2F7]/70 active:bg-[#E5E5EA]/70 dark:hover:bg-[#2C2C2E] ${
                  idx > 0 ? 'border-t ios-separator' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-[15px] font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                      {ch.name}
                    </p>
                    <span className="shrink-0 text-xs font-medium text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                      {ch.answered}/{ch.total}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#2C2C2E]">
                      <div
                        className="h-full rounded-full bg-[#007AFF] transition-all duration-200 dark:bg-[#0A84FF]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                      {acc !== null ? `${acc}% acc` : `${ch.images > 0 ? `${ch.images} img` : 'Not started'}`}
                    </span>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC] dark:text-[#636366]" />
              </button>
            );
          })
        )}
      </div>

      {showBuilder && (
        <CustomSessionSheet
          chapters={chapterStats.map((c) => ({ name: c.name, total: c.total }))}
          onClose={() => setShowBuilder(false)}
          onStart={(opts) => {
            setShowBuilder(false);
            onStartCustomSession(opts);
          }}
        />
      )}
    </div>
  );
};

interface CustomSessionSheetProps {
  chapters: Array<{ name: string; total: number }>;
  onClose: () => void;
  onStart: (opts: {
    title: string;
    mode: SessionMode;
    filter: SessionFilter;
    chapters: string[];
    shuffle: boolean;
    limit: number | null;
  }) => void;
}

const CustomSessionSheet: React.FC<CustomSessionSheetProps> = ({ chapters, onClose, onStart }) => {
  const [mode, setMode] = useState<SessionMode>('study');
  const [filter, setFilter] = useState<SessionFilter>('all');
  const [shuffle, setShuffle] = useState(true);
  const [limit, setLimit] = useState<number | null>(25);
  const [selected, setSelected] = useState<string[]>([]);

  const toggleChapter = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Custom practice session"
        className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-[#F2F2F7] shadow-2xl sm:rounded-[24px] animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-5 pt-3 pb-4 border-b ios-separator">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              Custom Session
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E5E5EA] text-[#636366] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Mode */}
          <div>
            <p className="mb-2 text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">Mode</p>
            <div className="grid grid-cols-2 rounded-[11px] bg-[#767680]/12 p-[3px] dark:bg-[#2C2C2E]">
              {(
                [
                  ['study', 'Study (Instant)'],
                  ['exam', 'Exam (Timed)'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMode(val)}
                  className={`min-h-[40px] rounded-[8px] text-xs font-semibold transition-all ${
                    mode === val
                      ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                      : 'text-[#636366] dark:text-[#AEAEB2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Filter */}
          <div>
            <p className="mb-2 text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
              Question pool
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['all', 'All'],
                  ['unanswered', 'Unanswered'],
                  ['incorrect', 'Incorrect'],
                  ['flagged', 'Flagged'],
                  ['with_images', 'With images'],
                  ['noted', 'With notes'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFilter(val)}
                  className={`min-h-[40px] rounded-xl px-2 text-xs font-semibold transition-colors ${
                    filter === val
                      ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                      : 'bg-white text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Length & Shuffle */}
          <div className="ios-card overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b ios-separator">
              <span className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                Question limit
              </span>
              <div className="flex items-center gap-1.5">
                {([10, 25, 50, null] as const).map((n) => (
                  <button
                    key={n ?? 'all'}
                    type="button"
                    onClick={() => setLimit(n)}
                    className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold tabular-nums ${
                      limit === n
                        ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                        : 'bg-[#F2F2F7] text-[#1C1C1E] dark:bg-[#3A3A3C] dark:text-[#F5F5F7]'
                    }`}
                  >
                    {n ?? 'All'}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex cursor-pointer items-center justify-between px-4 py-3 min-h-[50px]">
              <span className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                Shuffle question order
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={shuffle}
                onClick={() => setShuffle((s) => !s)}
                className={`relative h-7 w-12 rounded-full transition-colors ${
                  shuffle ? 'bg-[#34C759]' : 'bg-[#E5E5EA] dark:bg-[#3A3A3C]'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    shuffle ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </label>
          </div>

          {/* Chapter filter */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                Chapters ({selected.length === 0 ? 'All' : `${selected.length} selected`})
              </p>
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="text-xs font-semibold text-[#007AFF] dark:text-[#409CFF]"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="ios-card max-h-48 overflow-y-auto divide-y divide-[var(--separator)]">
              {chapters.map((ch) => {
                const isOn = selected.includes(ch.name);
                return (
                  <button
                    key={ch.name}
                    type="button"
                    onClick={() => toggleChapter(ch.name)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm min-h-[44px]"
                  >
                    <span className="truncate text-[#1C1C1E] dark:text-[#F5F5F7]">{ch.name}</span>
                    <span
                      className={`shrink-0 text-xs font-semibold tabular-nums ${
                        isOn
                          ? 'text-[#007AFF] dark:text-[#409CFF]'
                          : 'text-[#8E8E93]'
                      }`}
                    >
                      {isOn ? 'Selected' : ch.total}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t ios-separator p-4 pb-safe">
          <button
            type="button"
            onClick={() =>
              onStart({
                title:
                  selected.length === 1
                    ? selected[0]
                    : mode === 'exam'
                      ? 'Timed Exam'
                      : 'Custom Practice',
                mode,
                filter,
                chapters: selected,
                shuffle,
                limit,
              })
            }
            className="w-full min-h-[50px] rounded-2xl bg-[#007AFF] text-sm font-semibold text-white transition-colors hover:bg-[#0066D6] active:scale-[0.99] dark:bg-[#0A84FF]"
          >
            Start {mode === 'exam' ? 'Exam' : 'Session'}
          </button>
        </div>
      </div>
    </div>
  );
};
