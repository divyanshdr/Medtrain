import React, { useEffect, useState } from 'react';
import type { StoredQuestion } from '../types';

interface Props {
  question: StoredQuestion;
  answered: boolean;
  onCycleTextSize: () => void;
}

export const QuestionTools: React.FC<Props> = ({ question, answered, onCycleTextSize }) => {
  const [seconds, setSeconds] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState('');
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
    </div>
  );
};
