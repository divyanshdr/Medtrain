import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Layers,
  Plus,
  Settings,
} from 'lucide-react';
import type {
  ActiveSession,
  DeckMeta,
  ImportResult,
  QuestionProgress,
  SessionFilter,
  SessionMode,
  StoredQuestion,
  TabKey,
} from './types';
import {
  clearDeckProgress,
  deleteDeck,
  getDeckProgress,
  getDeckQuestions,
  listDecks,
  saveDeckMeta,
  saveProgressItem,
} from './lib/db';
import { importCompiledFiles, loadBundledSurgerySample } from './lib/importer';
import { useFontSize, useTheme } from './hooks/usePWA';
import { OfflineBanner } from './components/IconsAndBadges';
import { ImportModal } from './components/ImportModal';
import { LibraryView } from './components/LibraryView';
import { ChaptersView } from './components/ChaptersView';
import { ReviewView } from './components/ReviewView';
import { SettingsView } from './components/SettingsView';
import { MCQPlayer } from './components/MCQPlayer';

const ACTIVE_DECK_KEY = 'meddeck-active-deck-id';

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function App() {
  const { theme, setTheme } = useTheme();
  const { fontSize, setFontSize } = useFontSize();

  const [booting, setBooting] = useState(true);
  const [decks, setDecks] = useState<DeckMeta[]>([]);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<StoredQuestion[]>([]);
  const [progressMap, setProgressMap] = useState<Map<string, QuestionProgress>>(new Map());
  const [tab, setTab] = useState<TabKey>('library');
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [importModal, setImportModal] = useState<{
    open: boolean;
    mode: 'bundle' | 'attach_images';
  }>({ open: false, mode: 'bundle' });
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [imageVersion, setImageVersion] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(id);
  }, [toast]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) ?? null,
    [decks, activeDeckId]
  );

  const questionsById = useMemo(() => {
    const map = new Map<string, StoredQuestion>();
    for (const q of questions) map.set(q.id, q);
    return map;
  }, [questions]);

  const loadDeckData = useCallback(async (deckId: string) => {
    const [qs, prog] = await Promise.all([
      getDeckQuestions(deckId),
      getDeckProgress(deckId),
    ]);
    setQuestions(qs);
    setProgressMap(prog);
  }, []);

  const refreshDecks = useCallback(
    async (preferredId?: string | null) => {
      const all = await listDecks();
      setDecks(all);
      const nextId =
        preferredId && all.some((d) => d.id === preferredId)
          ? preferredId
          : all[0]?.id ?? null;
      setActiveDeckId(nextId);
      if (nextId) {
        try {
          localStorage.setItem(ACTIVE_DECK_KEY, nextId);
        } catch {
          // ignore
        }
        await loadDeckData(nextId);
      } else {
        setQuestions([]);
        setProgressMap(new Map());
      }
    },
    [loadDeckData]
  );

  useEffect(() => {
    let savedId: string | null = null;
    try {
      savedId = localStorage.getItem(ACTIVE_DECK_KEY);
    } catch {
      // ignore
    }
    refreshDecks(savedId).finally(() => setBooting(false));
  }, [refreshDecks]);

  const handleSelectDeck = async (deckId: string) => {
    setActiveDeckId(deckId);
    setSession(null);
    try {
      localStorage.setItem(ACTIVE_DECK_KEY, deckId);
    } catch {
      // ignore
    }
    await loadDeckData(deckId);
  };

  const handleImportSuccess = async (result: ImportResult) => {
    await refreshDecks(result.deck.id);
    setImageVersion((v) => v + 1);
    if (result.totalImagesSaved > 0) {
      showToast(
        `Saved ${result.deck.questionCount.toLocaleString()} Qs · ${result.matchedImages.toLocaleString()} images matched`
      );
    } else {
      showToast(
        `Saved ${result.deck.questionCount.toLocaleString()} Qs offline${
          result.missingImages > 0 ? ' · Attach images anytime' : ''
        }`
      );
    }
  };

  const handleLoadSample = async () => {
    setIsLoadingSample(true);
    try {
      const res = await loadBundledSurgerySample();
      await handleImportSuccess(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load Surgery sample.');
    } finally {
      setIsLoadingSample(false);
    }
  };

  const persistLastPosition = useCallback(
    async (question: StoredQuestion) => {
      if (!activeDeck) return;
      if (activeDeck.lastQuestionId === question.id) return;
      const updated: DeckMeta = {
        ...activeDeck,
        lastQuestionId: question.id,
        lastChapter: question.chapter,
        updatedAt: Date.now(),
      };
      setDecks((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      await saveDeckMeta(updated);
    },
    [activeDeck]
  );

  const openSession = (
    title: string,
    questionIds: string[],
    mode: SessionMode = 'study',
    startIndex = 0
  ) => {
    if (questionIds.length === 0) {
      showToast('No questions match that filter yet.');
      return;
    }
    setSession({
      id: `sess-${Date.now()}`,
      title,
      mode,
      questionIds,
      currentIndex: Math.min(startIndex, questionIds.length - 1),
      startedAt: Date.now(),
      examAnswers: {},
      examFlags: {},
    });
  };

  const handleStartQuickSession = (
    kind: 'continue' | 'incorrect' | 'flagged' | 'exam' | 'images'
  ) => {
    if (!activeDeck || questions.length === 0) return;

    if (kind === 'continue') {
      if (activeDeck.lastChapter) {
        const chapterIds = questions
          .filter((q) => q.chapter === activeDeck.lastChapter)
          .map((q) => q.id);
        const startIdx = Math.max(0, chapterIds.indexOf(activeDeck.lastQuestionId ?? ''));
        openSession(activeDeck.lastChapter, chapterIds, 'study', startIdx);
      } else {
        const firstCh = questions[0].chapter;
        const ids = questions.filter((q) => q.chapter === firstCh).map((q) => q.id);
        openSession(firstCh, ids, 'study', 0);
      }
      return;
    }

    if (kind === 'incorrect') {
      const ids = questions
        .filter((q) => {
          const p = progressMap.get(q.id);
          return p?.selectedOption && p.isCorrect === false;
        })
        .map((q) => q.id);
      openSession('Incorrect Questions', ids, 'study');
      return;
    }

    if (kind === 'flagged') {
      const ids = questions
        .filter((q) => progressMap.get(q.id)?.flagged)
        .map((q) => q.id);
      openSession('Flagged Questions', ids, 'study');
      return;
    }

    if (kind === 'images') {
      const ids = questions
        .filter((q) => q.question_images.length > 0 || q.explanation_images.length > 0)
        .map((q) => q.id);
      openSession('Image-Based Questions', ids, 'study');
      return;
    }

    if (kind === 'exam') {
      const pool = shuffleArray(questions.map((q) => q.id)).slice(0, 25);
      openSession('Timed Exam', pool, 'exam');
    }
  };

  const handleStartChapter = (chapter: string) => {
    const ids = questions.filter((q) => q.chapter === chapter).map((q) => q.id);
    // Resume at first unanswered question inside the chapter
    const firstOpen = ids.findIndex((id) => !progressMap.get(id)?.selectedOption);
    openSession(chapter, ids, 'study', firstOpen >= 0 ? firstOpen : 0);
  };

  const handleStartCustomSession = ({
    title,
    mode,
    filter,
    chapters,
    shuffle,
    limit,
  }: {
    title: string;
    mode: SessionMode;
    filter: SessionFilter;
    chapters: string[];
    shuffle: boolean;
    limit: number | null;
  }) => {
    let pool = questions;
    if (chapters.length > 0) {
      const chSet = new Set(chapters);
      pool = pool.filter((q) => chSet.has(q.chapter));
    }
    if (filter === 'unanswered') {
      pool = pool.filter((q) => !progressMap.get(q.id)?.selectedOption);
    } else if (filter === 'incorrect') {
      pool = pool.filter((q) => {
        const p = progressMap.get(q.id);
        return p?.selectedOption && p.isCorrect === false;
      });
    } else if (filter === 'flagged') {
      pool = pool.filter((q) => progressMap.get(q.id)?.flagged);
    } else if (filter === 'with_images') {
      pool = pool.filter(
        (q) => q.question_images.length > 0 || q.explanation_images.length > 0
      );
    } else if (filter === 'noted') {
      pool = pool.filter((q) => Boolean(progressMap.get(q.id)?.note?.trim()));
    }

    let ids = pool.map((q) => q.id);
    if (shuffle) ids = shuffleArray(ids);
    if (limit !== null) ids = ids.slice(0, limit);
    openSession(title, ids, mode);
  };

  const upsertProgress = async (
    questionId: string,
    patch: Partial<QuestionProgress>
  ) => {
    if (!activeDeck) return;
    const prev = progressMap.get(questionId);
    const next: QuestionProgress = {
      key: `${activeDeck.id}::${questionId}`,
      deckId: activeDeck.id,
      questionId,
      selectedOption: prev?.selectedOption,
      isCorrect: prev?.isCorrect,
      attempts: prev?.attempts ?? 0,
      flagged: prev?.flagged ?? false,
      note: prev?.note ?? '',
      answeredAt: prev?.answeredAt,
      ...patch,
      updatedAt: Date.now(),
    };
    setProgressMap((m) => {
      const copy = new Map(m);
      copy.set(questionId, next);
      return copy;
    });
    await saveProgressItem(next);
  };

  const handleAnswerStudy = async (question: StoredQuestion, option: string) => {
    const isCorrect = option === question.correct_answer;
    const prevAttempts = progressMap.get(question.id)?.attempts ?? 0;
    await upsertProgress(question.id, {
      selectedOption: option,
      isCorrect,
      attempts: prevAttempts + 1,
      answeredAt: Date.now(),
    });
    await persistLastPosition(question);
  };

  const handleResetQuestion = async (question: StoredQuestion) => {
    await upsertProgress(question.id, {
      selectedOption: undefined,
      isCorrect: undefined,
    });
  };

  const handleToggleFlag = async (question: StoredQuestion) => {
    const current = progressMap.get(question.id)?.flagged ?? false;
    const nextVal = !current;
    await upsertProgress(question.id, { flagged: nextVal });
    if (session?.mode === 'exam') {
      setSession((s) =>
        s
          ? { ...s, examFlags: { ...s.examFlags, [question.id]: nextVal } }
          : null
      );
    }
  };

  const handleSaveNote = async (question: StoredQuestion, note: string) => {
    await upsertProgress(question.id, { note });
    showToast('Note saved offline.');
  };

  const handleSubmitExam = async () => {
    if (!session || !activeDeck) return;
    const durationSeconds = Math.max(
      1,
      Math.floor((Date.now() - session.startedAt) / 1000)
    );
    setSession((s) =>
      s ? { ...s, submittedAt: Date.now(), durationSeconds } : null
    );
    // Persist exam answers to deck progress
    for (const [qId, opt] of Object.entries(session.examAnswers)) {
      const q = questionsById.get(qId);
      if (!q) continue;
      const prevAttempts = progressMap.get(qId)?.attempts ?? 0;
      await upsertProgress(qId, {
        selectedOption: opt,
        isCorrect: opt === q.correct_answer,
        attempts: prevAttempts + 1,
        answeredAt: Date.now(),
      });
    }
  };

  const handleResetProgress = async (deckId: string) => {
    await clearDeckProgress(deckId);
    setProgressMap(new Map());
    showToast('Progress cleared.');
  };

  const handleDeleteDeck = async (deckId: string) => {
    await deleteDeck(deckId);
    setSession(null);
    await refreshDecks(null);
    showToast('Bank deleted from device.');
  };

  const handleChangeSessionIndex = (idx: number) => {
    setSession((s) => {
      if (!s) return null;
      const q = questionsById.get(s.questionIds[idx]);
      if (q) persistLastPosition(q);
      return { ...s, currentIndex: idx };
    });
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F2F2F7] dark:bg-black">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#007AFF] border-t-transparent dark:border-[#0A84FF]" />
      </div>
    );
  }

  // Full-screen distraction-free MCQ player
  if (session && activeDeck) {
    return (
      <>
        <OfflineBanner />
        <MCQPlayer
          deckId={activeDeck.id}
          session={session}
          questionsById={questionsById}
          progressMap={progressMap}
          fontSize={fontSize}
          imageVersion={imageVersion}
          onExit={() => setSession(null)}
          onChangeIndex={handleChangeSessionIndex}
          onAnswerStudy={handleAnswerStudy}
          onResetQuestion={handleResetQuestion}
          onAnswerExam={(qId, opt) =>
            setSession((s) =>
              s ? { ...s, examAnswers: { ...s.examAnswers, [qId]: opt } } : null
            )
          }
          onSubmitExam={handleSubmitExam}
          onToggleFlag={handleToggleFlag}
          onSaveNote={handleSaveNote}
          onAttachImages={() => setImportModal({ open: true, mode: 'attach_images' })}
        />
        <ImportModal
          isOpen={importModal.open}
          mode={importModal.mode}
          targetDeck={activeDeck}
          onClose={() => setImportModal((m) => ({ ...m, open: false }))}
          onSuccess={handleImportSuccess}
        />
        {toast && <Toast message={toast} />}
      </>
    );
  }

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'library', label: 'Library', icon: <Layers className="h-5 w-5" /> },
    { key: 'chapters', label: 'Chapters', icon: <BookOpen className="h-5 w-5" /> },
    { key: 'review', label: 'Review', icon: <BarChart3 className="h-5 w-5" /> },
    { key: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
  ];

  const handleGlobalDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (!e.dataTransfer.files?.length) return;
    try {
      const result = await importCompiledFiles(e.dataTransfer.files);
      await handleImportSuccess(result);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to import dropped files.');
    }
  };

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleGlobalDrop}
      className="flex min-h-screen flex-col bg-[#F2F2F7] text-[#1C1C1E] dark:bg-black dark:text-[#F5F5F7]"
    >
      <OfflineBanner />

      {/* Clean 3-Zone Top Bar (48px mobile, 56px desktop) */}
      <header className="ios-glass sticky top-0 z-30 border-b ios-separator pt-safe">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 md:h-14">
          <button
            type="button"
            onClick={() => setTab('library')}
            className="text-lg font-bold tracking-tight text-[#1C1C1E] whitespace-nowrap shrink-0 dark:text-[#F5F5F7]"
          >
            MedDeck
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.key
                    ? 'font-semibold text-[#007AFF] dark:text-[#409CFF]'
                    : 'text-[#636366] hover:text-[#1C1C1E] dark:text-[#AEAEB2] dark:hover:text-[#F5F5F7]'
                }`}
              >
                {item.label}
                {tab === item.key && (
                  <span className="absolute -bottom-[17px] left-0 right-0 h-[2px] rounded-full bg-[#007AFF] dark:bg-[#0A84FF]" />
                )}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => setImportModal({ open: true, mode: 'bundle' })}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#007AFF] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0066D6] whitespace-nowrap shrink-0 dark:bg-[#0A84FF]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Import</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20 md:pb-8">
        {tab === 'library' && (
          <LibraryView
            decks={decks}
            activeDeck={activeDeck}
            questions={questions}
            progressMap={progressMap}
            isLoadingSample={isLoadingSample}
            onSelectDeck={handleSelectDeck}
            onOpenImport={(mode) => setImportModal({ open: true, mode })}
            onLoadSample={handleLoadSample}
            onStartQuickSession={handleStartQuickSession}
            onGoToChapters={() => setTab('chapters')}
          />
        )}
        {tab === 'chapters' && (
          <ChaptersView
            deck={activeDeck}
            questions={questions}
            progressMap={progressMap}
            onStartChapter={handleStartChapter}
            onStartCustomSession={handleStartCustomSession}
            onOpenImport={() => setImportModal({ open: true, mode: 'bundle' })}
          />
        )}
        {tab === 'review' && (
          <ReviewView
            deck={activeDeck}
            questions={questions}
            progressMap={progressMap}
            onOpenQuestionList={(title, ids) => openSession(title, ids, 'study')}
            onOpenImport={() => setImportModal({ open: true, mode: 'bundle' })}
          />
        )}
        {tab === 'settings' && (
          <SettingsView
            activeDeck={activeDeck}
            theme={theme}
            fontSize={fontSize}
            onChangeTheme={setTheme}
            onChangeFontSize={setFontSize}
            onOpenImport={(mode) => setImportModal({ open: true, mode })}
            onResetProgress={handleResetProgress}
            onDeleteDeck={handleDeleteDeck}
            onProgressImported={async () => {
              if (activeDeckId) await loadDeckData(activeDeckId);
            }}
            onToast={showToast}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (56px, safe-area aware) */}
      <nav
        aria-label="Primary navigation"
        className="ios-glass fixed bottom-0 left-0 right-0 z-40 border-t ios-separator pb-safe md:hidden"
      >
        <div className="grid h-14 grid-cols-4 items-center">
          {navItems.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-[#007AFF] dark:text-[#0A84FF]'
                    : 'text-[#8E8E93] dark:text-[#8E8E93]'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ImportModal
        isOpen={importModal.open}
        mode={importModal.mode}
        targetDeck={activeDeck}
        onClose={() => setImportModal((m) => ({ ...m, open: false }))}
        onSuccess={handleImportSuccess}
      />

      {toast && <Toast message={toast} />}
    </div>
  );
}

const Toast: React.FC<{ message: string }> = ({ message }) => (
  <div
    role="status"
    aria-live="polite"
    className="fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-2xl bg-[#1C1C1E]/92 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-md animate-pop-in md:bottom-6 dark:bg-[#2C2C2E]/95"
  >
    {message}
  </div>
);
