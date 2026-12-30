export interface Question {
  id: string;
  chapter: string;
  subsection?: string;
  number: number;
  pdf_page?: number;
  question: string;
  options: Record<string, string>;
  correct_answer: string;
  correct_answer_text?: string;
  explanation?: string;
  why_others_are_wrong?: Record<string, string | null>;
  question_images: string[];
  explanation_images: string[];
  notes?: string[];
  source_file?: string;
}

export interface StoredQuestion extends Question {
  key: string; // `${deckId}::${id}`
  deckId: string;
  order: number;
}

export interface ImportDiagnostics {
  totalFound: number;
  loadedCount: number;
  duplicatesMerged: number;
  skippedCount: number;
  skippedReasons: string[];
  jsonFilesRead: number;
  jsonFilesSkipped: number;
  files: Array<{ name: string; count: number }>;
  importedAt: number;
}

export interface DeckMeta {
  id: string;
  name: string;
  subject?: string;
  chapterSubjects?: Record<string, string>;
  createdAt: number;
  updatedAt: number;
  questionCount: number;
  chapterCount: number;
  chapters: Array<{ name: string; count: number }>;
  imageCount: number;
  referencedImageCount: number;
  matchedImageCount?: number;
  missingImageCount?: number;
  sourceFileName: string;
  sourceFilesCount?: number;
  lastQuestionId?: string;
  lastChapter?: string;
  lastImportSummary?: ImportDiagnostics;
  bank?: string; // named set this subject belongs to, e.g. "Ladder"
}

export interface QuestionProgress {
  key: string; // `${deckId}::${questionId}`
  deckId: string;
  questionId: string;
  selectedOption?: string;
  isCorrect?: boolean;
  attempts: number;
  streak?: number;
  wrongCount?: number;
  rightCount?: number;
  confidence?: 'again' | 'hard' | 'good';
  nextReviewAt?: number;
  intervalDays?: number;
  easeFactor?: number;
  flagged: boolean;
  bookmarkFolder?: string;
  note: string;
  answeredAt?: number;
  updatedAt: number;
}

export interface FlashcardSession {
  id: string;
  title: string;
  questionIds: string[];
  currentIndex: number;
  deckId?: string;
}

export interface ExamRecord {
  id: string;
  deckId: string;
  title: string;
  total: number;
  answered: number;
  correct: number;
  accuracy: number;
  efficiency?: number;
  durationSeconds: number;
  completedAt: number;
  questionIds: string[];
  deckIds?: string[];
}

export type SessionMode = 'study' | 'exam' | 'equation';
export type SessionFilter =
  | 'all'
  | 'unanswered'
  | 'incorrect'
  | 'flagged'
  | 'with_images'
  | 'noted'
  | 'needs_review';

export interface ActiveSession {
  id: string;
  title: string;
  mode: SessionMode;
  questionIds: string[];
  currentIndex: number;
  startedAt: number;
  submittedAt?: number;
  examAnswers: Record<string, string>;
  examFlags: Record<string, boolean>;
  studyAnswers?: Record<string, string>;
  durationSeconds?: number;
  timeLimitSeconds?: number;
  shuffleOptions?: boolean;
  eliminatedOptions?: Record<string, string[]>;
  isMultiDeck?: boolean;
  multiDeckIds?: string[];
  multiDeckNames?: Record<string, string>;
}

export interface ImportProgress {
  stage: 'reading' | 'parsing' | 'saving_questions' | 'saving_images' | 'done' | 'error';
  message: string;
  current: number;
  total: number;
}

export interface ImportResult {
  deck: DeckMeta;
  matchedImages: number;
  missingImages: number;
  totalImagesSaved: number;
  diagnostics: ImportDiagnostics;
  mergedIntoExisting?: boolean;
}

export type TabKey = 'home' | 'library' | 'chapters' | 'review' | 'settings';
export type ThemePref = 'system' | 'light' | 'dark';
export type FontSizePref = 'compact' | 'default' | 'large';

export type ExamTarget = 'FMGE' | 'NEET_PG' | 'INICET';

export type EquationPresetId =
  | 'balanced'
  | 'blitz'
  | 'rapid_clear'
  | 'mastery_lock'
  | 'srs_mix';

export type MedicalAvatarId =
  | 'rookie'
  | 'night_owl'
  | 'surgeon'
  | 'cardiologist'
  | 'neurologist'
  | 'radiologist'
  | 'ortho'
  | 'pathologist'
  | 'psychiatrist'
  | 'anesthetist'
  | 'resident'
  | 'pediatrician';

export interface UserProfile {
  name: string;
  avatarId: MedicalAvatarId;
  examTarget: ExamTarget;
  equationPreset: EquationPresetId;
  onboarded: boolean;
}

