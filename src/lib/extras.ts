import { getDeckExamHistory, getDeckProgress, listDecks, saveExamRecord, saveProgressBatch, bankOf } from './db';
import type { ActiveSession } from '../types';

const SESSION = 'meddeck-resume-session';
export const read = <T,>(k: string): T | null => {
  try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; }
};
export const write = (k: string, v: unknown) => {
  try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ }
};
export const saveSession = (s: ActiveSession) => write(SESSION, s.submittedAt ? null : { s, at: Date.now() });
export const clearSaved = () => write(SESSION, null);
/** Time spent while the app was closed is not counted. */
export const loadSession = (): ActiveSession | null => {
  const v = read<{ s: ActiveSession; at: number }>(SESSION);
  return v ? { ...v.s, startedAt: v.s.startedAt + (Date.now() - v.at) } : null;
};

export async function exportAll() {
  const decks = await Promise.all((await listDecks()).map(async (d) => ({
    id: d.id, name: d.name, bank: bankOf(d),
    progress: Array.from((await getDeckProgress(d.id)).values()),
    exams: await getDeckExamHistory(d.id),
  })));
  const settings = Object.fromEntries(Object.keys(localStorage)
    .filter((k) => k.startsWith('meddeck-') && k !== SESSION && k !== 'meddeck-active-deck-id')
    .map((k) => [k, localStorage.getItem(k)]));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ full: 1, decks, settings })], { type: 'application/json' }));
  a.download = `medtrain_full_backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Banks are matched by id, then name. Returns the names of banks not on this device. */
export async function importAll(file: File): Promise<string[]> {
  const data = JSON.parse(await file.text());
  if (!data.full) throw new Error('Not a full backup file.');
  const local = await listDecks();
  const missing: string[] = [];
  for (const d of data.decks) {
    const to = local.find((x) => x.id === d.id) ?? local.find((x) => x.name === d.name && (!d.bank || bankOf(x) === d.bank));
    if (!to) { missing.push(d.name); continue; }
    await saveProgressBatch(d.progress.map((p: any) => ({ ...p, deckId: to.id, key: `${to.id}::${p.questionId}` })));
    for (const e of d.exams) await saveExamRecord({ ...e, deckId: to.id });
  }
  for (const [k, v] of Object.entries(data.settings)) localStorage.setItem(k, v as string);
  return missing;
}
