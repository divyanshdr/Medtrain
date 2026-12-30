import React, { useState } from 'react';
import { getDeckQuestions } from '../lib/db';
import { exportAll, importAll, read, write } from '../lib/extras';
import { inferCanonicalSubject, fmgeCounts } from '../lib/readiness';
import type { DeckMeta } from '../types';

const mix = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const btn = 'min-h-[44px] w-full rounded-xl border border-[#007AFF] px-3 text-sm font-semibold text-[#007AFF]';

interface Props {
  decks: DeckMeta[];
  onMock: (deckIds: string[], keys: string[], title: string) => void;
}

export const StudyTools: React.FC<Props> = ({ decks, onMock }) => {
  const [msg, setMsg] = useState('');
  const [date, setDate] = useState(() => read<string>('meddeck-exam-date') ?? '');
  const [part2, setPart2] = useState(() => read<{ ids: string[]; keys: string[] }>('meddeck-mock-part2'));
  const master = decks.filter((d) => !d.separate);
  const last = read<Record<string, [number, number]>>('meddeck-mock-result');
  const total = master.reduce((t, d) => t + d.questionCount, 0);
  const days = date ? Math.ceil((new Date(date).getTime() - Date.now()) / 864e5) : 0;

  const mock = async () => {
    setMsg('Building mock…');
    const pools: Record<string, { key: string; deck: string }[]> = {};
    for (const d of master) {
      for (const q of await getDeckQuestions(d.id)) {
        const s = inferCanonicalSubject(d.chapterSubjects?.[q.chapter] ?? d.subject, q.chapter, d.name);
        if (s) (pools[s] ??= []).push({ key: q.key, deck: d.id });
      }
    }
    const picked = Object.entries(fmgeCounts()).flatMap(([s, n]) => mix(pools[s] ?? []).slice(0, n));
    if (!picked.length) return setMsg('No questions matched an FMGE subject.');
    const all = mix(picked);
    const half = Math.ceil(all.length / 2);
    const ids = [...new Set(all.map((p) => p.deck))];
    const next = { ids, keys: all.slice(half).map((p) => p.key) };
    write('meddeck-mock-part2', next);
    setPart2(next);
    setMsg(all.length < 300 ? `Only ${all.length} of 300 available by subject.` : '');
    onMock(ids, all.slice(0, half).map((p) => p.key), 'FMGE Mock · Part 1');
  };

  const remind = () => {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Medtrain//EN', 'BEGIN:VEVENT', 'UID:medtrain-daily',
      `DTSTAMP:${day}T000000Z`, `DTSTART:${day}T200000`, 'DURATION:PT30M', 'RRULE:FREQ=DAILY', 'SUMMARY:Medtrain review',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Medtrain review', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = 'medtrain_reminder.ics';
    a.click();
  };

  return (
    <section className="mx-auto max-w-6xl px-4 pt-3 sm:px-6">
      <details className="rounded-2xl bg-white p-4 text-[#1C1C1E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]">
        <summary className="cursor-pointer text-base font-bold">Exam tools</summary>
        <div className="mt-3 space-y-2 text-sm">
          <button type="button" className={btn} onClick={mock}>Start FMGE mock, part 1</button>
          {part2 && <button type="button" className={btn} onClick={() => onMock(part2.ids, part2.keys, 'FMGE Mock · Part 2')}>Start part 2</button>}
          {last && <ul>{Object.entries(last).map(([s, [c, n]]) => <li key={s}>{s}: {c}/{n}</li>)}</ul>}
          <label className="block">Exam date <input type="date" value={date} onChange={(e) => { setDate(e.target.value); write('meddeck-exam-date', e.target.value); }} className="bg-transparent" /></label>
          {days > 0 && <p>{days} days left. About {Math.ceil(total / Math.max(1, Math.floor(days * 0.8)))} questions a day covers the bank, keeping the last 20% for revision.</p>}
          <button type="button" className={btn} onClick={remind}>Add 8 pm daily reminder to calendar</button>
          <button type="button" className={btn} onClick={() => exportAll()}>Back up everything</button>
          <label className="block">Restore full backup <input type="file" accept=".json" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              const missing = await importAll(f);
              if (missing.length) alert(`Import these banks first, then restore again: ${missing.join(', ')}`);
              location.reload();
            } catch (err) { setMsg(err instanceof Error ? err.message : 'Restore failed.'); }
          }} /></label>
          {msg && <p>{msg}</p>}
        </div>
      </details>
    </section>
  );
};
