import React, { useState } from 'react';
import { getDeckProgress, getDeckQuestions } from '../lib/db';
import { isDueForReview } from '../lib/srs';
import type { DeckMeta } from '../types';

const QUICK_SIZE = 20;
const isPyq = (chapter: string) => /\bPYQs?(?![a-z])/i.test(chapter.trim());

interface Props {
  decks: DeckMeta[];
  onStart: (deckId: string, keys: string[], title: string) => void;
  onImportSeparate: () => void;
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const PyqSection: React.FC<Props> = ({ decks, onStart, onImportSeparate }) => {
  const [busy, setBusy] = useState<string | null>(null);
  if (decks.length === 0) return null;

  const start = async (deck: DeckMeta, pyqOnly: boolean, quick: boolean) => {
    setBusy(deck.id);
    try {
      const [all, progress] = await Promise.all([getDeckQuestions(deck.id), getDeckProgress(deck.id)]);
      let pool = pyqOnly ? all.filter((q) => isPyq(q.chapter)) : all;
      if (quick) {
        // Unseen first, then due, then wrong, then the rest
        const rank = (id: string) => {
          const p = progress.get(id);
          return !p?.selectedOption ? 0 : isDueForReview(p) ? 1 : p.isCorrect === false ? 2 : 3;
        };
        pool = shuffle(pool).sort((a, b) => rank(a.id) - rank(b.id)).slice(0, QUICK_SIZE);
      }
      const label = `${deck.name}${pyqOnly ? ' PYQ' : ''}${quick ? ' quick session' : ''}`;
      onStart(deck.id, shuffle(pool).map((q) => q.key), label);
    } finally {
      setBusy(null);
    }
  };

  const rows = decks
    .map((deck) => ({
      deck,
      pyq: deck.chapters.filter((c) => isPyq(c.name)).reduce((t, c) => t + c.count, 0),
    }))
    .sort((a, b) => a.deck.name.localeCompare(b.deck.name, undefined, { numeric: true }));

  const group = (title: string, list: typeof rows) =>
    list.length > 0 && (
      <div>
        <h3 className="mb-1 text-xs font-semibold text-[#8E8E93]">{title}</h3>
        <ul className="divide-y divide-[#8E8E93]/20">
          {list.map(({ deck, pyq }) => (
            <li key={deck.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{deck.name}</p>
                <p className="text-xs text-[#8E8E93]">
                  {pyq > 0 ? `${pyq.toLocaleString()} PYQs` : `No PYQs, ${deck.questionCount.toLocaleString()} questions`}
                </p>
              </div>
              {pyq > 0 && (
                <button type="button" disabled={busy !== null} onClick={() => start(deck, true, false)}
                  className="min-h-[40px] rounded-xl px-3 text-xs font-semibold text-[#007AFF] disabled:opacity-40">
                  All PYQs
                </button>
              )}
              <button type="button" disabled={busy !== null} onClick={() => start(deck, pyq > 0, true)}
                className="min-h-[40px] rounded-xl bg-[#007AFF] px-3 text-xs font-semibold text-white disabled:opacity-40">
                {busy === deck.id ? 'Loading…' : 'Quick session'}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <section className="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
      <details open className="rounded-2xl bg-white p-4 text-[#1C1C1E] shadow-[var(--card-shadow)] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]">
        <summary className="cursor-pointer text-base font-bold">Previous year questions</summary>
        <div className="mt-3 space-y-4">
          {group('Master bank', rows.filter((r) => !r.deck.separate))}
          {group('Added separately', rows.filter((r) => r.deck.separate))}
          <button type="button" onClick={onImportSeparate}
            className="min-h-[44px] w-full rounded-xl border border-dashed border-[#007AFF] text-sm font-semibold text-[#007AFF]">
            Import new ZIP separately
          </button>
        </div>
      </details>
    </section>
  );
};
