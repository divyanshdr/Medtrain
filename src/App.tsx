import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  FileArchive,
  Layers,
  Plus,
  Settings,
} from 'lucide-react';
import type {
  ActiveSession,
  DeckMeta,
  ExamRecord,
  FlashcardSession,
  ImportResult,
  QuestionProgress,
  SessionFilter,
  SessionMode,
  StoredQuestion,
  TabKey,
} from './types';
import {
  bulkUpdateQuestionSubsections,
  clearDeckProgress,
  deleteDeck,
  getDeckExamHistory,
  getDeckProgress,
  getDeckQuestions,
  listDecks,
  saveDeckMeta,
  saveExamRecord,
  saveProgressItem,
  setChapterSubject,
  updateDeckDetails,
} from './lib/db';
import {
  buildChapterEquationQueue,
  computeConfirmReinsertOffset,
  computeWrongReinsertOffset,
  weightedShuffleIds,
} from './lib/equation';
import {
  buildMergedActivityMap,
  computeAutoScheduleFromAnswer,
  computeNextSchedule,
  computeStudyStreak,
  formatIntervalLabel,
  getDailyActivityMap,
  isDueForReview,
  recordDailyActivity,
} from './lib/srs';
import { importCompiledFiles } from './lib/importer';
import {
  useAppUpdate,
  useBookmarkFolders,
  useDailyGoal,
  useFontSize,
  useShuffleOptionsPref,
  useSoundPref,
  useTheme,
} from './hooks/usePWA';
import { OfflineBanner, UpdateBanner } from './components/IconsAndBadges';
import { ImportModal } from './components/ImportModal';
import { LibraryView } from './components/LibraryView';
import { ChaptersView } from './components/ChaptersView';
import { ReviewView } from './components/ReviewView';
import { SettingsView } from './components/SettingsView';
import { MCQPlayer } from './components/MCQPlayer';
import { FlashcardPlayer } from './components/FlashcardPlayer';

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
  const { dailyGoal, setDailyGoal } = useDailyGoal();
  const { soundEnabled, setSoundEnabled } = useSoundPref();
  const { shuffleOptionsPref, setShuffleOptionsPref } = useShuffleOptionsPref();
  const {
    folders: bookmarkFolders,
    addFolder: addBookmarkFolder,
    removeFolder: removeBookmarkFolder,
  } = useBookmarkFolders();

  const [booting, setBooting] = useState(true);
  const [decks, setDecks] = useState<DeckMeta[]>([]);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<StoredQuestion[]>([]);
  const [allBankQuestions, setAllBankQuestions] = useState<StoredQuestion[]>([]);
  const [progressMap, setProgressMap] = useState<Map<string, QuestionProgress>>(new Map());
  const [examHistory, setExamHistory] = useState<ExamRecord[]>([]);
  const [dailyActivity, setDailyActivity] = useState<Record<string, number>>(() =>
    getDailyActivityMap()
  );
  const [tab, setTab] = useState<TabKey>('library');
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [flashcardSession, setFlashcardSession] = useState<FlashcardSession | null>(null);
  const [importModal, setImportModal] = useState<{
    open: boolean;
    mode: 'bundle' | 'attach_images' | 'merge';
  }>({ open: false, mode: 'bundle' });
  const [imageVersion, setImageVersion] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [multiDeckQuestionsByKey, setMultiDeckQuestionsByKey] = useState<Map<string, StoredQuestion>>(
    new Map()
  );
  const [multiDeckProgressByKey, setMultiDeckProgressByKey] = useState<Map<string, QuestionProgress>>(
    new Map()
  );
  const dragDepthRef = useRef(0);
  const equationRequeueCountsRef = useRef<Record<string, number>>({});

  const mergedActivity = useMemo(
    () => buildMergedActivityMap(dailyActivity, progressMap, examHistory),
    [dailyActivity, progressMap, examHistory]
  );

  const studyStreak = useMemo(() => computeStudyStreak(mergedActivity), [mergedActivity]);

  const isInActiveExam = Boolean(session && session.mode === 'exam' && !session.submittedAt);
  const appUpdate = useAppUpdate({ suppressAutoReload: isInActiveExam });

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3400);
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

  const allSubsections = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) {
      if (q.subsection?.trim()) set.add(q.subsection.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [questions]);

  const loadDeckData = useCallback(async (deckId: string) => {
    const [qs, prog, history] = await Promise.all([
      getDeckQuestions(deckId),
      getDeckProgress(deckId),
      getDeckExamHistory(deckId),
    ]);
    setQuestions(qs);
    setProgressMap(prog);
    setExamHistory(history);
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
        setExamHistory([]);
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
    deleteDeck('sample-surgery-qbank')
      .catch(() => {})
      .finally(() => {
        const nextId = savedId === 'sample-surgery-qbank' ? null : savedId;
        refreshDecks(nextId).finally(() => setBooting(false));
      });
  }, [refreshDecks]);

  // Keep a lightweight cached index of questions across all loaded banks for instant search
  const deckSignature = useMemo(
    () => decks.map((d) => `${d.id}:${d.questionCount}:${d.chapterCount}`).join('|'),
    [decks]
  );

  useEffect(() => {
    if (decks.length === 0) {
      setAllBankQuestions([]);
      return;
    }
    let cancelled = false;
    Promise.all(decks.map((d) => getDeckQuestions(d.id)))
      .then((lists) => {
        if (!cancelled) {
          setAllBankQuestions(lists.flat());
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [deckSignature]);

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

  const handleRenameDeck = async (deckId: string, name: string, subject: string) => {
    const updated = await updateDeckDetails(deckId, {
      name,
      subject: subject || undefined,
    });
    if (updated) {
      setDecks((prev) => prev.map((d) => (d.id === deckId ? updated : d)));
      showToast('Bank details updated.');
    }
  };

  const handleImportSuccess = async (result: ImportResult) => {
    await refreshDecks(result.deck.id);
    setImageVersion((v) => v + 1);
    const { loadedCount, totalFound } = result.diagnostics;
    if (result.totalImagesSaved > 0) {
      showToast(
        `Loaded ${loadedCount.toLocaleString()} of ${totalFound.toLocaleString()} Qs · ${result.matchedImages.toLocaleString()} images matched`
      );
    } else {
      showToast(
        `Loaded ${result.deck.questionCount.toLocaleString()} Qs offline${
          result.missingImages > 0 ? ' · Attach images anytime' : ''
        }`
      );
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
    startIndex = 0,
    extras?: { shuffleOptions?: boolean; timeLimitSeconds?: number }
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
      shuffleOptions: extras?.shuffleOptions,
      timeLimitSeconds: extras?.timeLimitSeconds,
    });
  };

  const handleStartQuickSession = (
    kind: 'continue' | 'incorrect' | 'flagged' | 'exam' | 'images' | 'equation' | 'due'
  ) => {
    if (!activeDeck || questions.length === 0) return;

    if (kind === 'equation') {
      equationRequeueCountsRef.current = {};
      const ordered = weightedShuffleIds(
        questions.map((q) => q.id),
        progressMap
      );
      openSession('Equation Mode', ordered, 'equation', 0, {
        shuffleOptions: shuffleOptionsPref,
      });
      return;
    }

    if (kind === 'due') {
      const now = Date.now();
      const dueIds = questions.filter((q) => isDueForReview(progressMap.get(q.id), now)).map((q) => q.id);
      if (dueIds.length === 0) {
        showToast('No cards due today yet.');
        return;
      }
      equationRequeueCountsRef.current = {};
      const ordered = weightedShuffleIds(dueIds, progressMap);
      openSession('Due Today · Spaced Review', ordered, 'equation', 0, {
        shuffleOptions: shuffleOptionsPref,
      });
      return;
    }

    if (kind === 'continue') {
      const targetChapter = activeDeck.lastChapter ?? questions[0].chapter;
      const chapterIds = questions
        .filter((q) => q.chapter === targetChapter)
        .map((q) => q.id);
      equationRequeueCountsRef.current = {};
      const { orderedIds, isFirstPass, skippedCorrectCount } = buildChapterEquationQueue(
        chapterIds,
        progressMap
      );
      if (isFirstPass && skippedCorrectCount > 0) {
        showToast(
          `${orderedIds.length} left/missed in ${targetChapter} (${skippedCorrectCount} completed Qs held until 100%)`
        );
      }
      openSession(`${targetChapter} · Equation`, orderedIds, 'equation', 0, {
        shuffleOptions: shuffleOptionsPref,
      });
      return;
    }

    if (kind === 'incorrect') {
      const ids = questions
        .filter((q) => {
          const p = progressMap.get(q.id);
          return p?.selectedOption && p.isCorrect === false;
        })
        .map((q) => q.id);
      if (ids.length === 0) {
        openSession('Incorrect Questions', ids, 'study');
        return;
      }
      equationRequeueCountsRef.current = {};
      const ordered = weightedShuffleIds(ids, progressMap);
      openSession('Incorrect · Equation', ordered, 'equation', 0, {
        shuffleOptions: shuffleOptionsPref,
      });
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
      if (ids.length === 0) {
        openSession('Image-Based Questions', ids, 'study');
        return;
      }
      equationRequeueCountsRef.current = {};
      const ordered = weightedShuffleIds(ids, progressMap);
      openSession('Image Cases · Equation', ordered, 'equation', 0, {
        shuffleOptions: shuffleOptionsPref,
      });
      return;
    }

    if (kind === 'exam') {
      const pool = shuffleArray(questions.map((q) => q.id)).slice(0, 25);
      openSession('Timed Exam', pool, 'exam', 0, { timeLimitSeconds: pool.length * 60 });
    }
  };

  const handleStartFlashcards = (title: string, questionIds: string[]) => {
    if (questionIds.length === 0) {
      showToast('No cards match that filter yet.');
      return;
    }
    setFlashcardSession({
      id: `fc-${Date.now()}`,
      title,
      questionIds,
      currentIndex: 0,
      deckId: activeDeck?.id,
    });
  };

  const handleStartWeakDrill = (title: string, questionIds: string[]) => {
    if (questionIds.length === 0) {
      showToast('No weak topics detected yet — keep practicing!');
      return;
    }
    equationRequeueCountsRef.current = {};
    const ordered = weightedShuffleIds(questionIds, progressMap);
    openSession(title, ordered, 'equation', 0, {
      shuffleOptions: shuffleOptionsPref,
    });
  };

  const handleStartMultiEquation = async (
    targetDeckIds: string[],
    preselectedIds?: string[],
    customTitle?: string,
    opts?: { imagesOnly?: boolean }
  ) => {
    const validIds = targetDeckIds.filter((id) => decks.some((d) => d.id === id));
    if (validIds.length === 0) return;
    const onlyImages = Boolean(opts?.imagesOnly);

    // Single bank chosen -> use standard single-bank equation session
    if (validIds.length === 1 && !preselectedIds) {
      const onlyId = validIds[0];
      const meta = decks.find((d) => d.id === onlyId);
      let targetQs = questions;
      let targetProg = progressMap;
      if (onlyId !== activeDeckId) {
        setActiveDeckId(onlyId);
        try {
          localStorage.setItem(ACTIVE_DECK_KEY, onlyId);
        } catch {
          // ignore
        }
        const [qs, prog, history] = await Promise.all([
          getDeckQuestions(onlyId),
          getDeckProgress(onlyId),
          getDeckExamHistory(onlyId),
        ]);
        targetQs = qs;
        targetProg = prog;
        setQuestions(qs);
        setProgressMap(prog);
        setExamHistory(history);
      }
      const filteredQs = onlyImages
        ? targetQs.filter(
            (q) => q.question_images.length > 0 || q.explanation_images.length > 0
          )
        : targetQs;
      if (filteredQs.length === 0) {
        showToast('No image-based questions in this bank.');
        return;
      }
      equationRequeueCountsRef.current = {};
      const ordered = weightedShuffleIds(
        filteredQs.map((q) => q.id),
        targetProg
      );
      const bankTitle = meta?.name ?? 'Equation Mode';
      openSession(
        onlyImages ? `${bankTitle} · Images` : `${bankTitle} · Equation`,
        ordered,
        'equation',
        0,
        { shuffleOptions: shuffleOptionsPref }
      );
      return;
    }

    const loaded = await Promise.all(
      validIds.map(async (dId) => {
        const [qs, prog] = await Promise.all([
          getDeckQuestions(dId),
          getDeckProgress(dId),
        ]);
        const meta = decks.find((d) => d.id === dId);
        return { dId, name: meta?.name ?? 'Bank', qs, prog };
      })
    );

    const qByKey = new Map<string, StoredQuestion>();
    const pByKey = new Map<string, QuestionProgress>();
    const names: Record<string, string> = {};
    const allKeys: string[] = [];

    for (const entry of loaded) {
      names[entry.dId] = entry.name;
      for (const q of entry.qs) {
        if (onlyImages && q.question_images.length === 0 && q.explanation_images.length === 0) {
          continue;
        }
        qByKey.set(q.key, q);
        allKeys.push(q.key);
        const p = entry.prog.get(q.id);
        if (p) pByKey.set(q.key, p);
      }
    }

    if (allKeys.length === 0) {
      showToast(
        onlyImages
          ? 'No image-based questions found in the selected banks.'
          : 'No questions found in the selected banks.'
      );
      return;
    }

    setMultiDeckQuestionsByKey(qByKey);
    setMultiDeckProgressByKey(pByKey);
    equationRequeueCountsRef.current = {};

    const ordered = preselectedIds
      ? preselectedIds.filter((k) => qByKey.has(k))
      : weightedShuffleIds(allKeys, pByKey);

    const title =
      customTitle ??
      (onlyImages
        ? `Equation · Images Only (${validIds.length} Banks)`
        : validIds.length === decks.length
          ? `Equation Mode · All Banks (${validIds.length})`
          : `Equation Mode · ${validIds.length} Banks`);

    setSession({
      id: `sess-multi-${Date.now()}`,
      title,
      mode: 'equation',
      questionIds: ordered,
      currentIndex: 0,
      startedAt: Date.now(),
      examAnswers: {},
      examFlags: {},
      shuffleOptions: shuffleOptionsPref,
      isMultiDeck: true,
      multiDeckIds: validIds,
      multiDeckNames: names,
    });
  };

  const handleStartDeckImages = async (deckId: string) => {
    const meta = decks.find((d) => d.id === deckId);
    let targetQs = questions;
    let targetProg = progressMap;
    if (deckId !== activeDeckId) {
      setActiveDeckId(deckId);
      try {
        localStorage.setItem(ACTIVE_DECK_KEY, deckId);
      } catch {
        // ignore
      }
      const [qs, prog, history] = await Promise.all([
        getDeckQuestions(deckId),
        getDeckProgress(deckId),
        getDeckExamHistory(deckId),
      ]);
      targetQs = qs;
      targetProg = prog;
      setQuestions(qs);
      setProgressMap(prog);
      setExamHistory(history);
    }
    const ids = targetQs
      .filter((q) => q.question_images.length > 0 || q.explanation_images.length > 0)
      .map((q) => q.id);
    if (ids.length === 0) {
      showToast('No image-based questions found in this bank.');
      return;
    }
    equationRequeueCountsRef.current = {};
    const ordered = weightedShuffleIds(ids, targetProg);
    openSession(
      meta ? `${meta.name} · Images` : 'Image-Based Questions · Equation',
      ordered,
      'equation',
      0,
      { shuffleOptions: shuffleOptionsPref }
    );
  };

  const handleStartChapter = (chapter: string) => {
    const ids = questions.filter((q) => q.chapter === chapter).map((q) => q.id);
    if (ids.length === 0) return;
    equationRequeueCountsRef.current = {};
    const { orderedIds, isFirstPass, skippedCorrectCount } = buildChapterEquationQueue(
      ids,
      progressMap
    );
    if (isFirstPass && skippedCorrectCount > 0) {
      showToast(
        `${orderedIds.length} remaining/missed Qs (${skippedCorrectCount} completed held until 100%)`
      );
    }
    openSession(`${chapter} · Equation`, orderedIds, 'equation', 0, {
      shuffleOptions: shuffleOptionsPref,
    });
  };

  const handleStartChapterImages = (chapter: string) => {
    const ids = questions
      .filter(
        (q) =>
          q.chapter === chapter &&
          (q.question_images.length > 0 || q.explanation_images.length > 0)
      )
      .map((q) => q.id);
    if (ids.length === 0) {
      showToast('No image-based questions in this chapter.');
      return;
    }
    equationRequeueCountsRef.current = {};
    const { orderedIds } = buildChapterEquationQueue(ids, progressMap);
    openSession(`${chapter} · Images`, orderedIds, 'equation', 0, {
      shuffleOptions: shuffleOptionsPref,
    });
  };

  const handleOpenDeckChapter = async (deckId: string, chapter: string) => {
    if (deckId === activeDeckId) {
      handleStartChapter(chapter);
      return;
    }
    setActiveDeckId(deckId);
    try {
      localStorage.setItem(ACTIVE_DECK_KEY, deckId);
    } catch {
      // ignore
    }
    const [qs, prog, history] = await Promise.all([
      getDeckQuestions(deckId),
      getDeckProgress(deckId),
      getDeckExamHistory(deckId),
    ]);
    setQuestions(qs);
    setProgressMap(prog);
    setExamHistory(history);
    const ids = qs.filter((q) => q.chapter === chapter).map((q) => q.id);
    if (ids.length === 0) return;
    equationRequeueCountsRef.current = {};
    const { orderedIds, isFirstPass, skippedCorrectCount } = buildChapterEquationQueue(ids, prog);
    if (isFirstPass && skippedCorrectCount > 0) {
      showToast(
        `${orderedIds.length} remaining/missed Qs (${skippedCorrectCount} completed held until 100%)`
      );
    }
    openSession(`${chapter} · Equation`, orderedIds, 'equation', 0, {
      shuffleOptions: shuffleOptionsPref,
    });
  };

  const handleOpenBankQuestion = async (deckId: string, questionId: string) => {
    if (deckId === activeDeckId) {
      const target = questions.find((q) => q.id === questionId);
      if (!target) return;
      const ids = questions.filter((q) => q.chapter === target.chapter).map((q) => q.id);
      const startIdx = Math.max(0, ids.indexOf(questionId));
      openSession(target.chapter, ids, 'study', startIdx);
      return;
    }
    setActiveDeckId(deckId);
    try {
      localStorage.setItem(ACTIVE_DECK_KEY, deckId);
    } catch {
      // ignore
    }
    const [qs, prog, history] = await Promise.all([
      getDeckQuestions(deckId),
      getDeckProgress(deckId),
      getDeckExamHistory(deckId),
    ]);
    setQuestions(qs);
    setProgressMap(prog);
    setExamHistory(history);
    const target = qs.find((q) => q.id === questionId);
    if (!target) return;
    const ids = qs.filter((q) => q.chapter === target.chapter).map((q) => q.id);
    const startIdx = Math.max(0, ids.indexOf(questionId));
    openSession(target.chapter, ids, 'study', startIdx);
  };

  const handleSetChapterSubject = async (chapter: string, subject: string) => {
    if (!activeDeck) return;
    const updated = await setChapterSubject(activeDeck.id, chapter, subject);
    if (updated) {
      setDecks((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      showToast(
        subject.trim()
          ? `Tagged "${chapter}" under ${subject.trim()}.`
          : `Removed subject tag from "${chapter}".`
      );
    }
  };

  const handleStartSubsection = (chapter: string, subsection: string) => {
    const ids = questions
      .filter((q) => q.chapter === chapter && (q.subsection ?? '') === subsection)
      .map((q) => q.id);
    if (ids.length === 0) return;
    equationRequeueCountsRef.current = {};
    const { orderedIds, isFirstPass, skippedCorrectCount } = buildChapterEquationQueue(
      ids,
      progressMap
    );
    if (isFirstPass && skippedCorrectCount > 0) {
      showToast(
        `${orderedIds.length} remaining/missed Qs (${skippedCorrectCount} completed held until 100%)`
      );
    }
    openSession(`${chapter} › ${subsection} · Equation`, orderedIds, 'equation', 0, {
      shuffleOptions: shuffleOptionsPref,
    });
  };

  const handleAssignSubsection = async (
    questionIds: string[],
    subsection: string,
    overrideDeckId?: string
  ) => {
    const targetDeckId = overrideDeckId ?? activeDeck?.id;
    if (!targetDeckId || questionIds.length === 0) return;
    const trimmed = subsection.trim();
    await bulkUpdateQuestionSubsections(targetDeckId, questionIds, trimmed);
    const idSet = new Set(questionIds);
    if (targetDeckId === activeDeckId) {
      setQuestions((prev) =>
        prev.map((q) => (idSet.has(q.id) ? { ...q, subsection: trimmed || undefined } : q))
      );
    }
    setAllBankQuestions((prev) =>
      prev.map((q) =>
        q.deckId === targetDeckId && idSet.has(q.id)
          ? { ...q, subsection: trimmed || undefined }
          : q
      )
    );
    if (session?.isMultiDeck) {
      setMultiDeckQuestionsByKey((prev) => {
        const copy = new Map(prev);
        for (const qId of questionIds) {
          const k = `${targetDeckId}::${qId}`;
          const existing = copy.get(k);
          if (existing) copy.set(k, { ...existing, subsection: trimmed || undefined });
        }
        return copy;
      });
    }
    showToast(
      trimmed
        ? `Assigned "${trimmed}" to ${questionIds.length} ${questionIds.length === 1 ? 'question' : 'questions'}.`
        : `Cleared subsection from ${questionIds.length} ${questionIds.length === 1 ? 'question' : 'questions'}.`
    );
  };

  const handleStartCustomSession = ({
    title,
    mode,
    filter,
    chapters,
    subsections,
    shuffle,
    shuffleOptions,
    limit,
    timeLimitMinutes,
  }: {
    title: string;
    mode: SessionMode;
    filter: SessionFilter;
    chapters: string[];
    subsections: string[];
    shuffle: boolean;
    shuffleOptions: boolean;
    limit: number | null;
    timeLimitMinutes: number | null;
  }) => {
    let pool = questions;
    if (chapters.length > 0) {
      const chSet = new Set(chapters);
      pool = pool.filter((q) => chSet.has(q.chapter));
    }
    if (subsections.length > 0) {
      const subSet = new Set(subsections);
      pool = pool.filter((q) => Boolean(q.subsection && subSet.has(q.subsection)));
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
    } else if (filter === 'needs_review') {
      pool = pool.filter((q) => {
        const p = progressMap.get(q.id);
        return (
          p?.confidence === 'again' ||
          p?.confidence === 'hard' ||
          Boolean(p?.selectedOption && p.isCorrect === false)
        );
      });
    }

    let ids = pool.map((q) => q.id);
    if (mode === 'equation') {
      equationRequeueCountsRef.current = {};
      ids = weightedShuffleIds(ids, progressMap);
    } else if (shuffle) {
      ids = shuffleArray(ids);
    }
    if (limit !== null) ids = ids.slice(0, limit);
    openSession(title, ids, mode, 0, {
      shuffleOptions,
      timeLimitSeconds: mode === 'exam' && timeLimitMinutes ? timeLimitMinutes * 60 : undefined,
    });
  };

  const upsertProgress = async (
    questionId: string,
    patch: Partial<QuestionProgress>,
    overrideDeckId?: string
  ) => {
    const targetDeckId = overrideDeckId ?? activeDeck?.id;
    if (!targetDeckId) return;
    const fullKey = `${targetDeckId}::${questionId}`;
    const prev =
      session?.isMultiDeck
        ? multiDeckProgressByKey.get(fullKey)
        : targetDeckId === activeDeckId
          ? progressMap.get(questionId)
          : undefined;
    const next: QuestionProgress = {
      key: fullKey,
      deckId: targetDeckId,
      questionId,
      selectedOption: prev?.selectedOption,
      isCorrect: prev?.isCorrect,
      attempts: prev?.attempts ?? 0,
      streak: prev?.streak ?? 0,
      wrongCount: prev?.wrongCount ?? 0,
      rightCount: prev?.rightCount ?? 0,
      confidence: prev?.confidence,
      nextReviewAt: prev?.nextReviewAt,
      intervalDays: prev?.intervalDays,
      easeFactor: prev?.easeFactor,
      flagged: prev?.flagged ?? false,
      bookmarkFolder: prev?.bookmarkFolder,
      note: prev?.note ?? '',
      answeredAt: prev?.answeredAt,
      ...patch,
      updatedAt: Date.now(),
    };
    if (targetDeckId === activeDeckId) {
      setProgressMap((m) => {
        const copy = new Map(m);
        copy.set(questionId, next);
        return copy;
      });
    }
    if (session?.isMultiDeck) {
      setMultiDeckProgressByKey((m) => {
        const copy = new Map(m);
        copy.set(fullKey, next);
        return copy;
      });
    }
    await saveProgressItem(next);
  };

  const handleAnswerStudy = async (question: StoredQuestion, option: string) => {
    const isCorrect = option === question.correct_answer;
    const prev = session?.isMultiDeck
      ? multiDeckProgressByKey.get(question.key)
      : progressMap.get(question.id);
    const prevWrong =
      prev?.wrongCount ?? (prev?.selectedOption && prev.isCorrect === false ? 1 : 0);
    const prevRight =
      prev?.rightCount ?? (prev?.selectedOption && prev.isCorrect === true ? 1 : 0);
    const srs = computeAutoScheduleFromAnswer(prev, isCorrect);
    setDailyActivity(recordDailyActivity(1));
    setSession((s) =>
      s
        ? { ...s, studyAnswers: { ...(s.studyAnswers ?? {}), [question.key]: option } }
        : null
    );
    await upsertProgress(
      question.id,
      {
        selectedOption: option,
        isCorrect,
        attempts: (prev?.attempts ?? 0) + 1,
        streak: isCorrect ? (prev?.streak ?? 0) + 1 : 0,
        wrongCount: isCorrect ? prevWrong : prevWrong + 1,
        rightCount: isCorrect ? prevRight + 1 : prevRight,
        ...srs,
        answeredAt: Date.now(),
      },
      question.deckId
    );
    if (!session?.isMultiDeck) await persistLastPosition(question);
  };

  const handleRequeueEquation = (
    questionId: string,
    wrongCount: number,
    isCorrect: boolean,
    newStreak: number
  ): number | null => {
    if (!session || session.mode !== 'equation') return null;
    const used = equationRequeueCountsRef.current[questionId] ?? 0;
    const remainingAhead = Math.max(0, session.questionIds.length - (session.currentIndex + 1));

    // After 2+ consecutive right clicks, never re-insert — let it cool down
    if (isCorrect && newStreak >= 2) return null;

    // Limit total re-insertions per question per run so a session always concludes cleanly
    if (used >= 3) return null;

    let offset: number | null = null;
    if (!isCorrect) {
      offset = computeWrongReinsertOffset(remainingAhead, wrongCount);
    } else if (wrongCount > 0 && newStreak === 1 && used < 2) {
      // One gentle confirmation pass so user can earn their 2nd consecutive right click
      offset = computeConfirmReinsertOffset(remainingAhead);
    }

    if (offset === null) return null;
    equationRequeueCountsRef.current[questionId] = used + 1;
    const insertAt = session.currentIndex + 1 + offset;
    setSession((s) => {
      if (!s || s.mode !== 'equation') return s;
      const nextIds = [...s.questionIds];
      nextIds.splice(Math.min(insertAt, nextIds.length), 0, questionId);
      return { ...s, questionIds: nextIds };
    });
    return offset;
  };

  const handleResetQuestion = async (question: StoredQuestion) => {
    await upsertProgress(
      question.id,
      {
        selectedOption: undefined,
        isCorrect: undefined,
      },
      question.deckId
    );
  };

  const handleSetConfidence = async (
    question: StoredQuestion,
    confidence: 'again' | 'hard' | 'good'
  ) => {
    const prev = session?.isMultiDeck
      ? multiDeckProgressByKey.get(question.key)
      : progressMap.get(question.id);
    const srs = computeNextSchedule(prev, confidence);
    await upsertProgress(question.id, { confidence, ...srs }, question.deckId);
    showToast(`Next review in ${formatIntervalLabel(srs.intervalDays)}.`);
  };

  const handleRateFlashcard = async (
    question: StoredQuestion,
    rating: 'again' | 'hard' | 'good'
  ) => {
    const prev = progressMap.get(question.id);
    const srs = computeNextSchedule(prev, rating);
    setDailyActivity(recordDailyActivity(1));
    await upsertProgress(
      question.id,
      {
        confidence: rating,
        ...srs,
        answeredAt: Date.now(),
      },
      question.deckId
    );
  };

  const handleToggleFlag = async (question: StoredQuestion) => {
    const current = session?.isMultiDeck
      ? (multiDeckProgressByKey.get(question.key)?.flagged ?? false)
      : (progressMap.get(question.id)?.flagged ?? false);
    const nextVal = !current;
    await upsertProgress(question.id, { flagged: nextVal }, question.deckId);
    if (session?.mode === 'exam') {
      setSession((s) =>
        s ? { ...s, examFlags: { ...s.examFlags, [question.id]: nextVal } } : null
      );
    }
  };

  const handleSetBookmarkFolder = async (question: StoredQuestion, folder: string) => {
    const clean = folder.trim();
    if (clean) addBookmarkFolder(clean);
    await upsertProgress(
      question.id,
      { flagged: true, bookmarkFolder: clean || undefined },
      question.deckId
    );
  };

  const handleDeleteBookmarkFolder = async (folderName: string) => {
    removeBookmarkFolder(folderName);
    const lower = folderName.trim().toLowerCase();
    const toClear = Array.from(progressMap.values()).filter(
      (p) => (p.bookmarkFolder ?? '').trim().toLowerCase() === lower
    );
    if (toClear.length > 0) {
      setProgressMap((prev) => {
        const copy = new Map(prev);
        for (const item of toClear) {
          copy.set(item.questionId, { ...item, bookmarkFolder: undefined, updatedAt: Date.now() });
        }
        return copy;
      });
      await Promise.all(
        toClear.map((item) =>
          saveProgressItem({ ...item, bookmarkFolder: undefined, updatedAt: Date.now() })
        )
      );
    }
    showToast(`Deleted folder "${folderName}".`);
  };

  const handleSaveNote = async (question: StoredQuestion, note: string) => {
    await upsertProgress(question.id, { note }, question.deckId);
    showToast('Note saved offline.');
  };

  const handleSubmitExam = async (efficiency: number) => {
    if (!session || !activeDeck) return;
    const durationSeconds = Math.max(
      1,
      Math.floor((Date.now() - session.startedAt) / 1000)
    );
    setSession((s) =>
      s ? { ...s, submittedAt: Date.now(), durationSeconds } : null
    );
    let correctCount = 0;
    const answerEntries = Object.entries(session.examAnswers);
    for (const [qId, opt] of answerEntries) {
      const q = questionsById.get(qId);
      if (!q) continue;
      const isCorrect = opt === q.correct_answer;
      if (isCorrect) correctCount++;
      const prev = progressMap.get(qId);
      const prevWrong =
        prev?.wrongCount ?? (prev?.selectedOption && prev.isCorrect === false ? 1 : 0);
      const prevRight =
        prev?.rightCount ?? (prev?.selectedOption && prev.isCorrect === true ? 1 : 0);
      const srs = computeAutoScheduleFromAnswer(prev, isCorrect);
      await upsertProgress(qId, {
        selectedOption: opt,
        isCorrect,
        attempts: (prev?.attempts ?? 0) + 1,
        streak: isCorrect ? (prev?.streak ?? 0) + 1 : 0,
        wrongCount: isCorrect ? prevWrong : prevWrong + 1,
        rightCount: isCorrect ? prevRight + 1 : prevRight,
        ...srs,
        answeredAt: Date.now(),
      });
    }
    if (answerEntries.length > 0) {
      setDailyActivity(recordDailyActivity(answerEntries.length));
    }

    const record: ExamRecord = {
      id: `exam-${Date.now()}`,
      deckId: activeDeck.id,
      title: session.title,
      total: session.questionIds.length,
      answered: answerEntries.length,
      correct: correctCount,
      accuracy:
        session.questionIds.length > 0
          ? Math.round((correctCount / session.questionIds.length) * 100)
          : 0,
      efficiency,
      durationSeconds,
      completedAt: Date.now(),
      questionIds: session.questionIds,
    };
    await saveExamRecord(record);
    setExamHistory((prev) => [record, ...prev]);
  };

  const handleFinishStudySession = async (summary: {
    correct: number;
    answered: number;
    total: number;
    accuracy: number;
    efficiency: number;
    durationSeconds: number;
  }) => {
    if (!session || !activeDeck) return;
    const record: ExamRecord = {
      id: `study-${Date.now()}`,
      deckId: activeDeck.id,
      title: session.title,
      total: summary.total,
      answered: summary.answered,
      correct: summary.correct,
      accuracy: summary.accuracy,
      efficiency: summary.efficiency,
      durationSeconds: summary.durationSeconds,
      completedAt: Date.now(),
      questionIds: session.questionIds,
      deckIds: session.isMultiDeck ? session.multiDeckIds : undefined,
    };
    await saveExamRecord(record);
    setExamHistory((prev) => [record, ...prev]);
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

  const handleGlobalDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    if (importModal.open) return;
    if (e.dataTransfer.types.includes('Files')) {
      dragDepthRef.current += 1;
      setIsDraggingOver(true);
    }
  };

  const handleGlobalDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingOver(false);
  };

  const handleGlobalDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    if (importModal.open) return;
    if (!e.dataTransfer.files?.length) return;
    try {
      const result = await importCompiledFiles(e.dataTransfer.files);
      await handleImportSuccess(result);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to import dropped files.');
    }
  };

  if (booting) {
    return (
      <div className="relative flex min-h-[100dvh] items-center justify-center bg-[var(--bg-canvas)]">
        <div className="ios-ambient-bg" aria-hidden="true" />
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#007AFF] border-t-transparent dark:border-[#0A84FF]" />
      </div>
    );
  }

  // Full-screen Flashcard Flip Mode
  if (flashcardSession && activeDeck) {
    return (
      <div className="relative min-h-[100dvh]">
        <div className="ios-ambient-bg" aria-hidden="true" />
        <OfflineBanner />
        <FlashcardPlayer
          deckId={activeDeck.id}
          session={flashcardSession}
          questionsById={questionsById}
          progressMap={progressMap}
          fontSize={fontSize}
          soundEnabled={soundEnabled}
          imageVersion={imageVersion}
          onExit={() => setFlashcardSession(null)}
          onToggleSound={() => setSoundEnabled(!soundEnabled)}
          onChangeIndex={(idx) =>
            setFlashcardSession((s) => (s ? { ...s, currentIndex: idx } : null))
          }
          onShuffleCards={() => {
            setFlashcardSession((s) =>
              s ? { ...s, questionIds: shuffleArray(s.questionIds), currentIndex: 0 } : null
            );
            showToast('Flashcards shuffled.');
          }}
          onRateCard={handleRateFlashcard}
          onToggleFlag={handleToggleFlag}
          onAttachImages={() => setImportModal({ open: true, mode: 'attach_images' })}
        />
        <ImportModal
          isOpen={importModal.open}
          mode={importModal.mode}
          targetDeck={activeDeck}
          onClose={() => setImportModal((m) => ({ ...m, open: false }))}
          onSuccess={handleImportSuccess}
        />
        <UpdateBanner
          visible={appUpdate.updateAvailable}
          onUpdate={appUpdate.applyUpdate}
          onDismiss={appUpdate.dismissUpdate}
        />
        {toast && <Toast message={toast} elevated />}
      </div>
    );
  }

  // Full-screen distraction-free MCQ player
  if (session && activeDeck) {
    return (
      <div className="relative min-h-[100dvh]">
        <div className="ios-ambient-bg" aria-hidden="true" />
        <OfflineBanner />
        <MCQPlayer
          deckId={activeDeck.id}
          session={session}
          questionsById={session.isMultiDeck ? multiDeckQuestionsByKey : questionsById}
          progressMap={session.isMultiDeck ? multiDeckProgressByKey : progressMap}
          allSubsections={allSubsections}
          fontSize={fontSize}
          soundEnabled={soundEnabled}
          imageVersion={imageVersion}
          onExit={() => setSession(null)}
          onToggleSound={() => setSoundEnabled(!soundEnabled)}
          onChangeIndex={handleChangeSessionIndex}
          onAnswerStudy={handleAnswerStudy}
          onResetQuestion={handleResetQuestion}
          onSetConfidence={handleSetConfidence}
          onAnswerExam={(qId, opt) =>
            setSession((s) =>
              s ? { ...s, examAnswers: { ...s.examAnswers, [qId]: opt } } : null
            )
          }
          onSubmitExam={handleSubmitExam}
          onFinishStudySession={handleFinishStudySession}
          onRequeueEquation={handleRequeueEquation}
          onToggleFlag={handleToggleFlag}
          bookmarkFolders={bookmarkFolders}
          onSetBookmarkFolder={handleSetBookmarkFolder}
          onAddBookmarkFolder={addBookmarkFolder}
          onSaveNote={handleSaveNote}
          onUpdateSubsection={(q, sub) => handleAssignSubsection([q.id], sub, q.deckId)}
          onAttachImages={() => setImportModal({ open: true, mode: 'attach_images' })}
        />
        <ImportModal
          isOpen={importModal.open}
          mode={importModal.mode}
          targetDeck={activeDeck}
          onClose={() => setImportModal((m) => ({ ...m, open: false }))}
          onSuccess={handleImportSuccess}
        />
        <UpdateBanner
          visible={appUpdate.updateAvailable}
          onUpdate={appUpdate.applyUpdate}
          onDismiss={appUpdate.dismissUpdate}
        />
        {toast && <Toast message={toast} elevated />}
      </div>
    );
  }

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'library', label: 'Library', icon: <Layers className="h-5 w-5" /> },
    { key: 'chapters', label: 'Chapters', icon: <BookOpen className="h-5 w-5" /> },
    { key: 'review', label: 'Review', icon: <BarChart3 className="h-5 w-5" /> },
    { key: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
  ];

  return (
    <div
      onDragEnter={handleGlobalDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={handleGlobalDragLeave}
      onDrop={handleGlobalDrop}
      className="relative flex min-h-[100dvh] flex-col text-[var(--text-primary)]"
    >
      <div className="ios-ambient-bg" aria-hidden="true" />
      <OfflineBanner />

      {/* Clean 3-Zone Liquid Glass Top Bar */}
      <header className="ios-glass sticky top-0 z-30 border-b ios-separator pt-safe">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 md:h-14">
          <button
            type="button"
            onClick={() => setTab('library')}
            className="text-[17px] font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            MedDeck
          </button>

          <nav
            aria-label="Desktop navigation"
            className="hidden md:flex h-full items-center gap-1 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`relative flex h-full items-center px-3.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'font-semibold text-[#007AFF] dark:text-[#409CFF]'
                      : 'text-[#5C5C60] hover:text-[#1C1C1E] dark:text-[#AEAEB2] dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-t-full bg-[#007AFF] dark:bg-[#0A84FF]" />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setImportModal({ open: true, mode: 'bundle' })}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#007AFF] px-4 text-xs font-semibold text-white shadow-sm transition-all hover:bg-[#0062CC] active:scale-[0.97] whitespace-nowrap shrink-0 dark:bg-[#0A84FF] dark:hover:bg-[#409CFF]"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>Import</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10">
        {tab === 'library' && (
          <LibraryView
            decks={decks}
            activeDeck={activeDeck}
            questions={questions}
            allBankQuestions={allBankQuestions}
            progressMap={progressMap}
            dailyGoal={dailyGoal}
            streak={studyStreak}
            shuffleOptionsPref={shuffleOptionsPref}
            onToggleShuffleOptions={() => setShuffleOptionsPref(!shuffleOptionsPref)}
            onSelectDeck={handleSelectDeck}
            onRenameDeck={handleRenameDeck}
            onOpenImport={(mode) => setImportModal({ open: true, mode })}
            onStartQuickSession={handleStartQuickSession}
            onStartFlashcards={handleStartFlashcards}
            onStartMultiEquation={(ids, opts) =>
              handleStartMultiEquation(ids, undefined, undefined, opts)
            }
            onStartDeckImages={handleStartDeckImages}
            onOpenDeckChapter={handleOpenDeckChapter}
            onOpenBankQuestion={handleOpenBankQuestion}
            onGoToChapters={() => setTab('chapters')}
          />
        )}
        {tab === 'chapters' && (
          <ChaptersView
            deck={activeDeck}
            decks={decks}
            questions={questions}
            allBankQuestions={allBankQuestions}
            progressMap={progressMap}
            onStartChapter={handleStartChapter}
            onStartChapterImages={handleStartChapterImages}
            onOpenDeckChapter={handleOpenDeckChapter}
            onOpenBankQuestion={handleOpenBankQuestion}
            onStartSubsection={handleStartSubsection}
            onStartCustomSession={handleStartCustomSession}
            onAssignSubsection={handleAssignSubsection}
            onSetChapterSubject={handleSetChapterSubject}
            onOpenImport={() => setImportModal({ open: true, mode: 'bundle' })}
          />
        )}
        {tab === 'review' && (
          <ReviewView
            deck={activeDeck}
            questions={questions}
            progressMap={progressMap}
            examHistory={examHistory}
            dailyActivity={mergedActivity}
            dailyGoal={dailyGoal}
            streak={studyStreak}
            bookmarkFolders={bookmarkFolders}
            onAddBookmarkFolder={addBookmarkFolder}
            onDeleteBookmarkFolder={handleDeleteBookmarkFolder}
            onSetBookmarkFolder={handleSetBookmarkFolder}
            onOpenQuestionList={(title, ids, deckIds) => {
              if (deckIds && deckIds.length > 1) {
                handleStartMultiEquation(deckIds, ids, title);
              } else {
                openSession(title, ids, 'study');
              }
            }}
            onStartWeakDrill={handleStartWeakDrill}
            onStartFlashcards={handleStartFlashcards}
            onOpenImport={() => setImportModal({ open: true, mode: 'bundle' })}
            onToast={showToast}
          />
        )}
        {tab === 'settings' && (
          <SettingsView
            activeDeck={activeDeck}
            theme={theme}
            fontSize={fontSize}
            dailyGoal={dailyGoal}
            soundEnabled={soundEnabled}
            shuffleOptionsPref={shuffleOptionsPref}
            buildId={appUpdate.buildId}
            buildTime={appUpdate.buildTime}
            checkingUpdate={appUpdate.checking}
            updateAvailable={appUpdate.updateAvailable}
            lastCheckedAt={appUpdate.lastCheckedAt}
            onChangeTheme={setTheme}
            onChangeFontSize={setFontSize}
            onChangeDailyGoal={setDailyGoal}
            onChangeSoundEnabled={setSoundEnabled}
            onChangeShuffleOptions={setShuffleOptionsPref}
            onCheckUpdate={() => appUpdate.checkForUpdate(true)}
            onApplyUpdate={appUpdate.applyUpdate}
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

      {/* Floating iOS Liquid Glass Bottom Dock (Mobile < md) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">
        <nav
          aria-label="Primary navigation"
          className="ios-glass-dock pointer-events-auto mx-auto grid h-[58px] max-w-md grid-cols-4 items-center gap-1 rounded-[28px] p-1.5"
        >
          {navItems.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[22px] transition-all duration-150 active:scale-[0.96] ${
                  active
                    ? 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#409CFF]'
                    : 'text-[#636366] hover:text-[#1C1C1E] dark:text-[#AEAEB2]'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-semibold tracking-tight leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Full-screen Drag & Drop Overlay */}
      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-black/25 p-6 backdrop-blur-md animate-fade-in">
          <div className="ios-card flex max-w-sm flex-col items-center px-8 py-10 text-center ring-2 ring-[#007AFF] dark:ring-[#0A84FF]">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#409CFF]">
              <FileArchive className="h-7 w-7" />
            </span>
            <p className="mt-4 text-lg font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              Drop to save offline
            </p>
            <p className="mt-1 text-sm text-[#5C5C60] dark:text-[#AEAEB2]">
              Release your compiled ZIP bundle or JSON files to import all MCQs immediately.
            </p>
          </div>
        </div>
      )}

      <ImportModal
        isOpen={importModal.open}
        mode={importModal.mode}
        targetDeck={activeDeck}
        onClose={() => setImportModal((m) => ({ ...m, open: false }))}
        onSuccess={handleImportSuccess}
      />

      <UpdateBanner
        visible={appUpdate.updateAvailable}
        onUpdate={appUpdate.applyUpdate}
        onDismiss={appUpdate.dismissUpdate}
      />

      {toast && <Toast message={toast} />}
    </div>
  );
}

const Toast: React.FC<{ message: string; elevated?: boolean }> = ({ message, elevated }) => (
  <div
    role="status"
    aria-live="polite"
    className={`fixed left-1/2 z-[65] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl bg-[#1C1C1E]/92 px-4 py-2.5 text-center text-xs font-medium text-white shadow-xl backdrop-blur-xl animate-pop-in dark:bg-[#2C2C2E]/95 ${
      elevated
        ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
        : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6'
    }`}
  >
    {message}
  </div>
);
