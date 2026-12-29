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
    shuffleOptions: boolean;
    limit: number | null;
    timeLimitMinutes: number | null;
  }) => void;
  onOpenImport: () => void;
}

type ChapterSort = 'order' | 'name' | 'remaining' | 'weakest' | 'size';
type ChapterFilter = 'all' | 'in_progress' | 'unstarted' | 'completed' | 'weak';

export const ChaptersView: React.FC<ChaptersViewProps> = ({
  deck,
  questions,
  progressMap,
  onStartChapter,
  onStartCustomSession,
  onOpenImport,
}) => {
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<ChapterFilter>('all');
  const [sortBy, setSortBy] = useState<ChapterSort>('order');
  const [showBuilder, setShowBuilder] = useState(false);

  const chapterStats = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        order: number;
        total: number;
        answered: number;
        correct: number;
        flagged: number;
        images: number;
      }
    >();
    let orderIdx = 0;
    for (const q of questions) {
      let row = map.get(q.chapter);
      if (!row) {
        row = {
          name: q.chapter,
          order: orderIdx++,
          total: 0,
          answered: 0,
          correct: 0,
          flagged: 0,
          images: 0,
        };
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
    return Array.from(map.values()).map((r) => ({
      ...r,
      accuracy: r.answered > 0 ? Math.round((r.correct / r.answered) * 100) : null,
      remaining: r.total - r.answered,
    }));
  }, [questions, progressMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = chapterStats.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q)) return false;
      if (filterTab === 'in_progress' && (c.answered === 0 || c.answered === c.total)) return false;
      if (filterTab === 'unstarted' && c.answered > 0) return false;
      if (filterTab === 'completed' && c.answered < c.total) return false;
      if (filterTab === 'weak' && (c.accuracy === null || c.accuracy >= 60)) return false;
      return true;
    });
    return list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name, undefined, { numeric: true });
      if (sortBy === 'size') return b.total - a.total;
      if (sortBy === 'remaining') return b.remaining - a.remaining;
      if (sortBy === 'weakest') {
        const accA = a.accuracy ?? 999;
        const accB = b.accuracy ?? 999;
        return accA - accB || b.answered - a.answered;
      }
      return a.order - b.order;
    });
  }, [chapterStats, query, filterTab, sortBy]);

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

      {/* Search + Sort */}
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

        <select
          aria-label="Sort chapters"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as ChapterSort)}
          className="min-h-[44px] rounded-xl bg-[#767680]/12 px-3.5 text-xs font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
        >
          <option value="order">Sort: Original order</option>
          <option value="weakest">Sort: Weakest accuracy</option>
          <option value="remaining">Sort: Most remaining</option>
          <option value="size">Sort: Most questions</option>
          <option value="name">Sort: Name (A–Z)</option>
        </select>
      </div>

      {/* Segmented Filter */}
      <div className="flex gap-1 overflow-x-auto no-scrollbar rounded-[12px] bg-[#767680]/12 p-[3px] dark:bg-[#2C2C2E]">
        {(
          [
            ['all', 'All'],
            ['in_progress', 'Active'],
            ['unstarted', 'New'],
            ['completed', 'Done'],
            ['weak', 'Weak (<60%)'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterTab(key)}
            className={`min-h-[38px] flex-1 rounded-[9px] px-3 text-xs font-semibold transition-all whitespace-nowrap ${
              filterTab === key
                ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                : 'text-[#636366] hover:text-[#1C1C1E] dark:text-[#AEAEB2] dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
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
                        className={`h-full rounded-full transition-all duration-200 ${
                          ch.accuracy !== null && ch.accuracy < 60
                            ? 'bg-[#D93025] dark:bg-[#FF453A]'
                            : ch.answered === ch.total && ch.total > 0
                              ? 'bg-[#1E8E3E] dark:bg-[#30D158]'
                              : 'bg-[#007AFF] dark:bg-[#0A84FF]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                      {ch.accuracy !== null
                        ? `${ch.accuracy}% acc`
                        : ch.images > 0
                          ? `${ch.images} img`
                          : 'Not started'}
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
          questions={questions}
          progressMap={progressMap}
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
  questions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  chapters: Array<{ name: string; total: number }>;
  onClose: () => void;
  onStart: (opts: {
    title: string;
    mode: SessionMode;
    filter: SessionFilter;
    chapters: string[];
    shuffle: boolean;
    shuffleOptions: boolean;
    limit: number | null;
    timeLimitMinutes: number | null;
  }) => void;
}

const CustomSessionSheet: React.FC<CustomSessionSheetProps> = ({
  questions,
  progressMap,
  chapters,
  onClose,
  onStart,
}) => {
  const [mode, setMode] = useState<SessionMode>('study');
  const [filter, setFilter] = useState<SessionFilter>('all');
  const [shuffle, setShuffle] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [limit, setLimit] = useState<number | null>(25);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const matchingCount = useMemo(() => {
    const chSet = selected.length > 0 ? new Set(selected) : null;
    let count = 0;
    for (const q of questions) {
      if (chSet && !chSet.has(q.chapter)) continue;
      const p = progressMap.get(q.id);
      if (filter === 'unanswered' && p?.selectedOption) continue;
      if (filter === 'incorrect' && !(p?.selectedOption && p.isCorrect === false)) continue;
      if (filter === 'flagged' && !p?.flagged) continue;
      if (
        filter === 'with_images' &&
        q.question_images.length === 0 &&
        q.explanation_images.length === 0
      )
        continue;
      if (filter === 'noted' && !p?.note?.trim()) continue;
      if (
        filter === 'needs_review' &&
        !(p?.confidence === 'again' || p?.confidence === 'hard' || (p?.selectedOption && p.isCorrect === false))
      )
        continue;
      count++;
    }
    return count;
  }, [questions, progressMap, selected, filter]);

  const effectiveCount = limit === null ? matchingCount : Math.min(limit, matchingCount);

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
                  ['needs_review', 'Hard / Missed'],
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

          {/* Length, Timer & Shuffles */}
          <div className="ios-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b ios-separator">
              <span className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                Limit
              </span>
              <div className="flex items-center gap-1.5">
                {([10, 25, 50, 100, null] as const).map((n) => (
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

            {mode === 'exam' && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b ios-separator">
                <span className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Countdown
                </span>
                <div className="flex items-center gap-1.5">
                  {([null, 15, 30, 60] as const).map((m) => (
                    <button
                      key={m ?? 'none'}
                      type="button"
                      onClick={() => setTimeLimitMinutes(m)}
                      className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold tabular-nums ${
                        timeLimitMinutes === m
                          ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                          : 'bg-[#F2F2F7] text-[#1C1C1E] dark:bg-[#3A3A3C] dark:text-[#F5F5F7]'
                      }`}
                    >
                      {m === null ? 'Open' : `${m}m`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <ToggleRow
              label="Shuffle question order"
              checked={shuffle}
              onToggle={() => setShuffle((s) => !s)}
              divider
            />
            <ToggleRow
              label="Shuffle answer choices (A–E)"
              checked={shuffleOptions}
              onToggle={() => setShuffleOptions((s) => !s)}
            />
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
                        isOn ? 'text-[#007AFF] dark:text-[#409CFF]' : 'text-[#8E8E93]'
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
            disabled={effectiveCount === 0}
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
                shuffleOptions,
                limit,
                timeLimitMinutes: mode === 'exam' ? timeLimitMinutes : null,
              })
            }
            className="w-full min-h-[50px] rounded-2xl bg-[#007AFF] text-sm font-semibold text-white transition-colors hover:bg-[#0066D6] active:scale-[0.99] disabled:opacity-45 tabular-nums dark:bg-[#0A84FF]"
          >
            {effectiveCount === 0
              ? 'No matching questions'
              : `Start ${mode === 'exam' ? 'Exam' : 'Session'} (${effectiveCount} Qs)`}
          </button>
        </div>
      </div>
    </div>
  );
};

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onToggle: () => void;
  divider?: boolean;
}> = ({ label, checked, onToggle, divider }) => (
  <div
    className={`flex items-center justify-between px-4 py-3 min-h-[50px] ${
      divider ? 'border-b ios-separator' : ''
    }`}
  >
    <span className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">{label}</span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`relative h-7 w-12 rounded-full transition-colors ${
        checked ? 'bg-[#34C759]' : 'bg-[#E5E5EA] dark:bg-[#3A3A3C]'
      }`}
    >
      <span
        className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);
