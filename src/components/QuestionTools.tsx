import React, { useEffect, useState } from 'react';
import { updateQuestion } from '../lib/db';
import type { StoredQuestion } from '../types';

interface Props {
  question: StoredQuestion;
  answered: boolean;
  onCycleTextSize: () => void;
  onEdited: () => void;
  canEdit: boolean; // off during a live exam, where the form would reveal the answer
}

export const QuestionTools: React.FC<Props> = ({ question, answered, onCycleTextSize, onEdited, canEdit }) => {
  const [seconds, setSeconds] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState('');
  const [draft, setDraft] = useState<{ question: string; correct_answer: string; explanation: string } | null>(null);
  const [error, setError] = useState('');
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (answered) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [answered]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const text = () =>
    [question.question, ...Object.entries(question.options).map(([k, v]) => `${k}. ${v}`)].join('\n');

  const toggleSpeech = () => {
    window.speechSynthesis.cancel();
    if (speaking) return setSpeaking(false);
    const utterance = new SpeechSynthesisUtterance(text());
    utterance.onend = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied('Copied');
    } catch {
      setCopied('Copy failed');
    }
    window.setTimeout(() => setCopied(''), 1500);
  };

  const save = async () => {
    if (!draft || !draft.question.trim()) return setError('The question cannot be empty.');
    const patch = { ...draft, correct_answer_text: question.options[draft.correct_answer] };
    try {
      await updateQuestion(question.key, patch);
    } catch {
      return setError('Could not save. Try again.');
    }
    Object.assign(question, patch); // the open session holds this same object
    setDraft(null);
    onEdited();
  };

  const field = 'mt-1 w-full rounded-lg bg-[#767680]/12 p-2 text-sm font-normal';
  const btn = 'min-h-[36px] rounded-lg bg-[#767680]/12 px-3 font-semibold';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
      {/\bPYQ$/i.test(question.chapter) && (
        <span className="rounded-md bg-[#007AFF]/12 px-2 py-1 font-bold text-[#007AFF]">PYQ</span>
      )}
      <span className="mr-auto tabular-nums text-[#8E8E93]" aria-label="Time on this question">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </span>
      {canSpeak && (
        <button type="button" className={btn} onClick={toggleSpeech}>
          {speaking ? 'Stop reading' : 'Read aloud'}
        </button>
      )}
      <button type="button" className={btn} onClick={copy}>{copied || 'Copy'}</button>
      <button type="button" className={btn} onClick={onCycleTextSize} aria-label="Change text size">
        Text size
      </button>
      {canEdit && <button
        type="button"
        className={btn}
        onClick={() => {
          setError('');
          setDraft(draft ? null : { question: question.question, correct_answer: question.correct_answer, explanation: question.explanation ?? '' });
        }}
      >
        {draft ? 'Cancel edit' : 'Edit'}
      </button>}
      {draft && (
        // Keys pressed while typing must not answer or move the question
        <div className="w-full space-y-2 font-semibold" onKeyDown={(e) => e.stopPropagation()}>
          <label className="block">Question
            <textarea rows={4} className={field} value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} />
          </label>
          <label className="block">Correct answer
            <select className={field} value={draft.correct_answer} onChange={(e) => setDraft({ ...draft, correct_answer: e.target.value })}>
              {Object.entries(question.options).map(([k, v]) => (
                <option key={k} value={k}>{k}. {v}</option>
              ))}
            </select>
          </label>
          <label className="block">Explanation
            <textarea rows={6} className={field} value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} />
          </label>
          {error && <p role="alert" className="text-[#D93025]">{error}</p>}
          <button type="button" onClick={save} className="min-h-[40px] w-full rounded-lg bg-[#007AFF] text-white">Save question</button>
        </div>
      )}
    </div>
  );
};
