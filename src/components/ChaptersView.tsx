import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Image as ImageIcon,
  Search,
  Shuffle,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  DeckMeta,
  QuestionProgress,
  SessionFilter,
  SessionMode,
  StoredQuestion,
} from '../types';
import { SUBJECT_TAG_NAMES } from '../lib/readiness';

interface ChaptersViewProps {
  deck: DeckMeta | null;
  decks: DeckMeta[];
  questions: StoredQuestion[];
  allBankQuestions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  onStartChapter: (chapter: string) => void;
  onStartChapterImages: (chapter: string) => void;
  onOpenDeckChapter: (deckId: string, chapter: string) => void;
  onOpenBankQuestion: (deckId: string, questionId: string) => void;
  onStartSubsection: (chapter: string, subsection: string) => void;
  onAssignSubsection: (questionIds: string[], subsection: string) => Promise<void>;
  onSetChapterSubject: (chapter: string, subject: string) => Promise<void>;
  onStartCustomSession: (opts: {
    title: string;
    mode: SessionMode;
    filter: SessionFilter;
    chapters: string[];
    subsections: string[];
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
  decks,
  questions,
  allBankQuestions,
  progressMap,
  onStartChapter,
  onStartChapterImages,
  onOpenDeckChapter,
  onOpenBankQuestion,
  onStartSubsection,
  onAssignSubsection,
  onSetChapterSubject,
  onStartCustomSession,
  onOpenImport,
}) => {
  const [query, setQuery] = useState('');
  const [subjectTag, setSubjectTag] = useState<string>('all');
  const [filterTab, setFilterTab] = useState<ChapterFilter>('all');
  const [sortBy, setSortBy] = useState<ChapterSort>('order');
  const [showBuilder, setShowBuilder] = useState(false);
  const [expandedChapter, setExpandedChapter] = useState<string | null>(null);
  const [organizingChapter, setOrganizingChapter] = useState<string | null>(null);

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
        subsections: Map<string, { name: string; total: number; answered: number; correct: number }>;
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
          subsections: new Map(),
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

      if (q.subsection?.trim()) {
        const subName = q.subsection.trim();
        let sub = row.subsections.get(subName);
        if (!sub) {
          sub = { name: subName, total: 0, answered: 0, correct: 0 };
          row.subsections.set(subName, sub);
        }
        sub.total++;
        if (p?.selectedOption) {
          sub.answered++;
          if (p.isCorrect) sub.correct++;
        }
      }
    }
    return Array.from(map.values()).map((r) => ({
      ...r,
      subjectTag: deck?.chapterSubjects?.[r.name] ?? deck?.subject ?? '',
      accuracy: r.answered > 0 ? Math.round((r.correct / r.answered) * 100) : null,
      remaining: r.total - r.answered,
      subsectionList: Array.from(r.subsections.values()).map((s) => ({
        ...s,
        accuracy: s.answered > 0 ? Math.round((s.correct / s.answered) * 100) : null,
      })),
    }));
  }, [questions, progressMap, deck]);

  const allSubjectTags = useMemo(() => {
    const set = new Set<string>();
    for (const d of decks) {
      if (d.subject?.trim()) set.add(d.subject.trim());
      if (d.chapterSubjects) {
        for (const tag of Object.values(d.chapterSubjects)) {
          if (tag?.trim()) set.add(tag.trim());
        }
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [decks]);

  useEffect(() => {
    setExpandedChapter(null);
    setOrganizingChapter(null);
  }, [deck?.id]);

  useEffect(() => {
    if (
      subjectTag !== 'all' &&
      !allSubjectTags.some((t) => t.toLowerCase() === subjectTag.toLowerCase())
    ) {
      setSubjectTag('all');
    }
  }, [allSubjectTags, subjectTag]);

  const otherBankChapters = useMemo(() => {
    if (subjectTag === 'all') return [];
    const rows: Array<{ deckId: string; deckName: string; chapter: string; count: number; subject: string }> = [];
    for (const d of decks) {
      if (d.id === deck?.id) continue;
      for (const ch of d.chapters) {
        const effTag = (d.chapterSubjects?.[ch.name] ?? d.subject ?? '').trim();
        if (effTag.toLowerCase() === subjectTag.toLowerCase()) {
          rows.push({
            deckId: d.id,
            deckName: d.name,
            chapter: ch.name,
            count: ch.count,
            subject: effTag,
          });
        }
      }
    }
    return rows;
  }, [decks, deck?.id, subjectTag]);

  const deckNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of decks) m.set(d.id, d.name);
    return m;
  }, [decks]);

  const crossBankSearch = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;

    const otherChapters: Array<{
      deckId: string;
      deckName: string;
      chapter: string;
      count: number;
      subject: string;
    }> = [];
    for (const d of decks) {
      if (d.id === deck?.id) continue;
      for (const ch of d.chapters) {
        const effTag = (d.chapterSubjects?.[ch.name] ?? d.subject ?? '').trim();
        if (`${ch.name} ${d.name} ${effTag}`.toLowerCase().includes(q)) {
          otherChapters.push({
            deckId: d.id,
            deckName: d.name,
            chapter: ch.name,
            count: ch.count,
            subject: effTag,
          });
        }
      }
    }

    const pool = allBankQuestions.length > 0 ? allBankQuestions : questions;
    const matchedQuestions: StoredQuestion[] = [];
    let totalQuestions = 0;
    for (const item of pool) {
      const bankName = deckNameById.get(item.deckId) ?? '';
      const hay =
        `${item.id} ${bankName} ${item.chapter} ${item.subsection ?? ''} ${item.question} ${Object.values(item.options).join(' ')} ${item.explanation ?? ''}`.toLowerCase();
      if (hay.includes(q)) {
        totalQuestions++;
        if (matchedQuestions.length < 40) matchedQuestions.push(item);
      }
    }

    return {
      otherChapters: otherChapters.slice(0, 20),
      questions: matchedQuestions,
      totalQuestions,
    };
  }, [query, decks, deck?.id, allBankQuestions, questions, deckNameById]);

  const allSubsections = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      const sub = q.subsection?.trim();
      if (sub) map.set(sub, (map.get(sub) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [questions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = chapterStats.filter((c) => {
      if (subjectTag !== 'all') {
        if (c.subjectTag.trim().toLowerCase() !== subjectTag.toLowerCase()) return false;
      }
      if (q) {
        const matchCh = c.name.toLowerCase().includes(q);
        const matchSub = c.subsectionList.some((s) => s.name.toLowerCase().includes(q));
        const matchTag = c.subjectTag.toLowerCase().includes(q);
        if (!matchCh && !matchSub && !matchTag) return false;
      }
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
  }, [chapterStats, query, subjectTag, filterTab, sortBy]);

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
            Chapters & Subsections
          </h1>
          <p className="mt-0.5 text-sm text-[#636366] tabular-nums dark:text-[#AEAEB2]">
            {chapterStats.length} chapters
            {allSubsections.length > 0 ? ` · ${allSubsections.length} subsections` : ''} ·{' '}
            {questions.length.toLocaleString()} questions · Random equation active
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

      {/* Search, Subject Filter + Sort */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chapters, subsections, or questions across all banks…"
            className="min-h-[44px] w-full rounded-xl bg-[#767680]/12 pl-10 pr-10 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7] dark:focus:bg-[#1C1C1E]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-[#767680]/20 text-[#636366] dark:text-[#AEAEB2]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {allSubjectTags.length > 0 && (
          <select
            aria-label="Filter by subject tag"
            value={subjectTag}
            onChange={(e) => setSubjectTag(e.target.value)}
            className="min-h-[44px] rounded-xl bg-[#767680]/12 px-3.5 text-xs font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
          >
            <option value="all">All Subjects</option>
            {allSubjectTags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        )}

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

      {/* Inset Grouped Chapter + Subsection List */}
      {(filtered.length > 0 || otherBankChapters.length === 0) && (
        <div className="ios-card overflow-hidden">
          {filtered.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-[#636366] dark:text-[#AEAEB2]">
              {subjectTag !== 'all'
                ? `No chapters tagged "${subjectTag}" yet. Tap the folder icon on any chapter to assign it.`
                : 'No chapters match your current filter.'}
            </div>
          ) : (
          filtered.map((ch, idx) => {
            const pct = ch.total > 0 ? Math.round((ch.answered / ch.total) * 100) : 0;
            const hasSubs = ch.subsectionList.length > 0;
            const isExpanded = expandedChapter === ch.name;

            return (
              <div key={ch.name} className={idx > 0 ? 'border-t ios-separator' : ''}>
                <div className="flex items-center gap-1 px-4 py-3 min-h-[68px] hover:bg-[#F2F2F7]/60 dark:hover:bg-[#2C2C2E]/70">
                  <button
                    type="button"
                    onClick={() => onStartChapter(ch.name)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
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
                          {ch.subjectTag ? `${ch.subjectTag} · ` : ''}
                          {ch.accuracy !== null
                            ? `${ch.accuracy}% acc`
                            : ch.images > 0
                              ? `${ch.images} img`
                              : hasSubs
                                ? `${ch.subsectionList.length} sub`
                                : 'New'}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0 pl-1">
                    {ch.images > 0 && (
                      <button
                        type="button"
                        onClick={() => onStartChapterImages(ch.name)}
                        aria-label={`Practice image questions in ${ch.name}`}
                        title={`${ch.images} image questions only`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#1E8E3E] hover:bg-[#34C759]/12 dark:text-[#30D158]"
                      >
                        <ImageIcon className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOrganizingChapter(ch.name)}
                      aria-label={`Add or manage subsections in ${ch.name}`}
                      title="Organize subsections"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[#007AFF] hover:bg-[#007AFF]/10 dark:text-[#409CFF]"
                    >
                      <FolderPlus className="h-4 w-4" />
                    </button>
                    {hasSubs ? (
                      <button
                        type="button"
                        onClick={() => setExpandedChapter(isExpanded ? null : ch.name)}
                        aria-label={isExpanded ? 'Collapse subsections' : 'Expand subsections'}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#636366] hover:bg-[#767680]/12 dark:text-[#AEAEB2]"
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform duration-150 ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[#C7C7CC] dark:text-[#636366] mx-2.5" />
                    )}
                  </div>
                </div>

                {/* Expandable Subsections */}
                {hasSubs && isExpanded && (
                  <div className="border-t ios-separator bg-[#F2F2F7]/50 dark:bg-[#141416]/70">
                    {ch.subsectionList.map((sub, sIdx) => (
                      <button
                        key={sub.name}
                        type="button"
                        onClick={() => onStartSubsection(ch.name, sub.name)}
                        className={`flex w-full items-center justify-between gap-3 py-3 pl-8 pr-4 text-left transition-colors hover:bg-[#007AFF]/6 min-h-[48px] ${
                          sIdx > 0 ? 'border-t ios-separator' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                            {sub.name}
                          </p>
                          <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                            {sub.answered}/{sub.total} answered
                            {sub.accuracy !== null ? ` · ${sub.accuracy}% acc` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 text-[#007AFF] dark:text-[#409CFF]">
                          <Shuffle className="h-3.5 w-3.5 opacity-75" />
                          <ChevronRight className="h-4 w-4 text-[#C7C7CC] dark:text-[#636366]" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>
      )}

      {/* Chapters from other saved banks matching the selected Subject Tag */}
      {otherBankChapters.length > 0 && (
        <section className="space-y-2">
          <p className="px-1 text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
            More {subjectTag} chapters from other banks
          </p>
          <div className="ios-card overflow-hidden">
            {otherBankChapters.map((item, idx) => (
              <button
                key={`${item.deckId}::${item.chapter}`}
                type="button"
                onClick={() => onOpenDeckChapter(item.deckId, item.chapter)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F2F2F7]/70 min-h-[58px] dark:hover:bg-[#2C2C2E] ${
                  idx > 0 ? 'border-t ios-separator' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                    {item.chapter}
                  </p>
                  <p className="truncate text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                    {item.deckName} · {item.count} Qs
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Cross-Bank Real-Time Search Results */}
      {crossBankSearch && crossBankSearch.otherChapters.length > 0 && (
        <section className="space-y-2">
          <p className="px-1 text-xs font-medium text-[#636366] tabular-nums dark:text-[#AEAEB2]">
            Matching chapters in other banks ({crossBankSearch.otherChapters.length})
          </p>
          <div className="ios-card overflow-hidden">
            {crossBankSearch.otherChapters.map((item, idx) => (
              <button
                key={`${item.deckId}::${item.chapter}`}
                type="button"
                onClick={() => onOpenDeckChapter(item.deckId, item.chapter)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F2F2F7]/70 min-h-[56px] dark:hover:bg-[#2C2C2E] ${
                  idx > 0 ? 'border-t ios-separator' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                    {item.chapter}
                  </p>
                  <p className="truncate text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                    {item.deckName}
                    {item.subject ? ` · ${item.subject}` : ''} · {item.count} Qs
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
              </button>
            ))}
          </div>
        </section>
      )}

      {crossBankSearch && crossBankSearch.questions.length > 0 && (
        <section className="space-y-2">
          <p className="px-1 text-xs font-medium text-[#636366] tabular-nums dark:text-[#AEAEB2]">
            Matching questions across all banks ({crossBankSearch.totalQuestions.toLocaleString()}
            {crossBankSearch.totalQuestions > 40 ? ' · showing first 40' : ''})
          </p>
          <div className="ios-card overflow-hidden">
            {crossBankSearch.questions.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onOpenBankQuestion(item.deckId, item.id)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E] ${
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
        </section>
      )}

      {organizingChapter && (
        <SubsectionOrganizerSheet
          key={`${deck.id}-${organizingChapter}`}
          chapter={organizingChapter}
          currentSubject={deck?.chapterSubjects?.[organizingChapter] ?? deck?.subject ?? ''}
          allSubjectTags={allSubjectTags}
          questions={questions.filter((q) => q.chapter === organizingChapter)}
          existingSubsections={allSubsections.map((s) => s.name)}
          onClose={() => setOrganizingChapter(null)}
          onSaveSubject={async (subj) => {
            await onSetChapterSubject(organizingChapter, subj);
          }}
          onSave={async (qIds, subName) => {
            await onAssignSubsection(qIds, subName);
            setExpandedChapter(organizingChapter);
            setOrganizingChapter(null);
          }}
        />
      )}

      {showBuilder && (
        <CustomSessionSheet
          questions={questions}
          progressMap={progressMap}
          chapters={chapterStats.map((c) => ({ name: c.name, total: c.total }))}
          subsections={allSubsections}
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

interface SubsectionOrganizerSheetProps {
  chapter: string;
  currentSubject: string;
  allSubjectTags: string[];
  questions: StoredQuestion[];
  existingSubsections: string[];
  onClose: () => void;
  onSaveSubject: (subject: string) => Promise<void>;
  onSave: (questionIds: string[], subsection: string) => Promise<void>;
}

const SubsectionOrganizerSheet: React.FC<SubsectionOrganizerSheetProps> = ({
  chapter,
  currentSubject,
  allSubjectTags,
  questions,
  existingSubsections,
  onClose,
  onSaveSubject,
  onSave,
}) => {
  const [chapterSubject, setChapterSubject] = useState(currentSubject);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'range' | 'pick'>('range');
  const [fromIdx, setFromIdx] = useState(1);
  const [toIdx, setToIdx] = useState(Math.min(questions.length, 20));
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const subjectOptions = useMemo(
    () => Array.from(new Set([...SUBJECT_TAG_NAMES, ...allSubjectTags])),
    [allSubjectTags]
  );

  const toggleQ = (id: string) => {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const targetIds =
    mode === 'range'
      ? questions
          .slice(
            Math.max(0, Math.min(fromIdx, toIdx) - 1),
            Math.min(questions.length, Math.max(fromIdx, toIdx))
          )
          .map((q) => q.id)
      : picked;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Organize subsections for ${chapter}`}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-[#F2F2F7] shadow-2xl sm:rounded-[24px] animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 border-b ios-separator px-5 pt-3 pb-4">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                Assign Subsection
              </h2>
              <p className="truncate text-xs text-[#636366] dark:text-[#AEAEB2]">
                {chapter} · {questions.length} questions
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E5E5EA] text-[#636366] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {/* Chapter Subject Tag */}
          <div className="ios-card p-3.5 space-y-2.5">
            <label className="block text-xs font-semibold text-[#636366] dark:text-[#AEAEB2]">
              Chapter subject tag
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={chapterSubject}
                onChange={(e) => setChapterSubject(e.target.value)}
                placeholder="e.g., Surgery, Medicine, OBGYN"
                className="min-h-[40px] min-w-0 flex-1 rounded-xl bg-[#F2F2F7] px-3 text-xs text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              />
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  await onSaveSubject(chapterSubject.trim());
                  setSaving(false);
                }}
                className="min-h-[40px] rounded-xl bg-[#007AFF] px-3.5 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50 dark:bg-[#0A84FF]"
              >
                Save Tag
              </button>
            </div>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {subjectOptions.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={async () => {
                    setChapterSubject(sub);
                    await onSaveSubject(sub);
                  }}
                  className={`min-h-[28px] rounded-lg px-2.5 text-[11px] font-medium transition-colors ${
                    chapterSubject.toLowerCase() === sub.toLowerCase()
                      ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                      : 'bg-[#F2F2F7] text-[#5C5C60] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
              Subsection name (leave blank to clear)
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Trauma, Hernia, Thyroid, ECGs…"
              className="mt-1.5 min-h-[44px] w-full rounded-xl bg-white px-3.5 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            />
            {existingSubsections.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {existingSubsections.slice(0, 12).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setName(sub)}
                    className={`min-h-[30px] rounded-lg px-2.5 text-xs font-medium ${
                      name === sub
                        ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                        : 'bg-white text-[#5C5C60] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 rounded-[11px] bg-[#767680]/12 p-[3px] dark:bg-[#2C2C2E]">
            <button
              type="button"
              onClick={() => setMode('range')}
              className={`min-h-[38px] rounded-[8px] text-xs font-semibold ${
                mode === 'range'
                  ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                  : 'text-[#636366] dark:text-[#AEAEB2]'
              }`}
            >
              By Question Range
            </button>
            <button
              type="button"
              onClick={() => setMode('pick')}
              className={`min-h-[38px] rounded-[8px] text-xs font-semibold ${
                mode === 'pick'
                  ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                  : 'text-[#636366] dark:text-[#AEAEB2]'
              }`}
            >
              Pick Questions ({picked.length})
            </button>
          </div>

          {mode === 'range' ? (
            <div className="ios-card grid grid-cols-2 gap-3 p-4">
              <div>
                <label className="block text-xs text-[#636366] dark:text-[#AEAEB2]">From #</label>
                <input
                  type="number"
                  min={1}
                  max={questions.length}
                  value={fromIdx}
                  onChange={(e) => setFromIdx(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-1 min-h-[42px] w-full rounded-xl bg-[#F2F2F7] px-3 text-sm font-semibold tabular-nums text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#636366] dark:text-[#AEAEB2]">To #</label>
                <input
                  type="number"
                  min={1}
                  max={questions.length}
                  value={toIdx}
                  onChange={(e) =>
                    setToIdx(Math.min(questions.length, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl bg-[#F2F2F7] px-3 text-sm font-semibold tabular-nums text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                />
              </div>
            </div>
          ) : (
            <div className="ios-card max-h-56 overflow-y-auto divide-y divide-[var(--separator)]">
              {questions.map((q, idx) => {
                const isOn = picked.includes(q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => toggleQ(q.id)}
                    className={`flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left min-h-[48px] ${
                      isOn ? 'bg-[#007AFF]/8' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                        #{idx + 1} · {q.id}
                        {q.subsection ? ` · ${q.subsection}` : ''}
                      </p>
                      <p className="line-clamp-1 text-sm text-[#1C1C1E] dark:text-[#F5F5F7]">
                        {q.question}
                      </p>
                    </div>
                    <span
                      className={`mt-1 shrink-0 text-xs font-semibold ${
                        isOn ? 'text-[#007AFF] dark:text-[#409CFF]' : 'text-[#8E8E93]'
                      }`}
                    >
                      {isOn ? 'Selected' : 'Pick'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="shrink-0 border-t ios-separator p-4 pb-safe">
          <button
            type="button"
            disabled={targetIds.length === 0 || saving}
            onClick={async () => {
              setSaving(true);
              await onSave(targetIds, name.trim());
              setSaving(false);
            }}
            className="min-h-[48px] w-full rounded-2xl bg-[#007AFF] text-sm font-semibold text-white hover:bg-[#0066D6] disabled:opacity-45 tabular-nums dark:bg-[#0A84FF]"
          >
            {saving
              ? 'Saving…'
              : name.trim()
                ? `Assign "${name.trim()}" to ${targetIds.length} Qs`
                : `Clear subsection for ${targetIds.length} Qs`}
          </button>
        </div>
      </div>
    </div>
  );
};

interface CustomSessionSheetProps {
  questions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  chapters: Array<{ name: string; total: number }>;
  subsections: Array<{ name: string; total: number }>;
  onClose: () => void;
  onStart: (opts: {
    title: string;
    mode: SessionMode;
    filter: SessionFilter;
    chapters: string[];
    subsections: string[];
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
  subsections,
  onClose,
  onStart,
}) => {
  const [mode, setMode] = useState<SessionMode>('equation');
  const [filter, setFilter] = useState<SessionFilter>('all');
  const [shuffle, setShuffle] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [limit, setLimit] = useState<number | null>(null);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [selectedSubs, setSelectedSubs] = useState<string[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const matchingCount = useMemo(() => {
    const chSet = selected.length > 0 ? new Set(selected) : null;
    const subSet = selectedSubs.length > 0 ? new Set(selectedSubs) : null;
    let count = 0;
    for (const q of questions) {
      if (chSet && !chSet.has(q.chapter)) continue;
      if (subSet && !subSet.has(q.subsection?.trim() ?? '')) continue;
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
        !(
          p?.confidence === 'again' ||
          p?.confidence === 'hard' ||
          (p?.selectedOption && p.isCorrect === false)
        )
      )
        continue;
      count++;
    }
    return count;
  }, [questions, progressMap, selected, selectedSubs, filter]);

  const effectiveCount = limit === null ? matchingCount : Math.min(limit, matchingCount);

  const toggleChapter = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
    );
  };

  const toggleSub = (name: string) => {
    setSelectedSubs((prev) =>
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
          <div>
            <p className="mb-2 text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">Mode</p>
            <div className="grid grid-cols-3 rounded-[11px] bg-[#767680]/12 p-[3px] dark:bg-[#2C2C2E]">
              {(
                [
                  ['equation', 'Equation'],
                  ['study', 'Study'],
                  ['exam', 'Exam'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setMode(val);
                    if (val === 'equation') setLimit(null);
                  }}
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
            {mode === 'equation' && (
              <p className="mt-1.5 text-[11px] text-[#5C5C60] dark:text-[#AEAEB2]">
                Random adaptive queue: missed questions return more often until you get 2 right in a row.
              </p>
            )}
          </div>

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

            {mode !== 'equation' && (
              <ToggleRow
                label="Shuffle question order"
                checked={shuffle}
                onToggle={() => setShuffle((s) => !s)}
                divider
              />
            )}
            <ToggleRow
              label="Shuffle answer choices (A–E)"
              checked={shuffleOptions}
              onToggle={() => setShuffleOptions((s) => !s)}
            />
          </div>

          {subsections.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
                  Subsections ({selectedSubs.length === 0 ? 'All' : `${selectedSubs.length} selected`})
                </p>
                {selectedSubs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSubs([])}
                    className="text-xs font-semibold text-[#007AFF] dark:text-[#409CFF]"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {subsections.map((sub) => {
                  const isOn = selectedSubs.includes(sub.name);
                  return (
                    <button
                      key={sub.name}
                      type="button"
                      onClick={() => toggleSub(sub.name)}
                      className={`min-h-[34px] rounded-xl px-3 text-xs font-semibold transition-colors tabular-nums ${
                        isOn
                          ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                          : 'bg-white text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]'
                      }`}
                    >
                      {sub.name} · {sub.total}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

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
                  selectedSubs.length === 1
                    ? selectedSubs[0]
                    : selected.length === 1
                      ? selected[0]
                      : mode === 'exam'
                        ? 'Timed Exam'
                        : mode === 'equation'
                          ? 'Equation Practice'
                          : 'Custom Practice',
                mode,
                filter,
                chapters: selected,
                subsections: selectedSubs,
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
