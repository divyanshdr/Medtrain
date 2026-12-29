export interface Question {
  id: string;
  chapter: string;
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
}

export interface StoredQuestion extends Question {
  key: string; // `${deckId}::${id}`
  deckId: string;
  order: number;
}

export interface DeckMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  questionCount: number;
  chapterCount: number;
  chapters: Array<{ name: string; count: number }>;
  imageCount: number;
  referencedImageCount: number;
  sourceFileName: string;
  lastQuestionId?: string;
  lastChapter?: string;
}

export interface QuestionProgress {
  key: string; // `${deckId}::${questionId}`
  deckId: string;
  questionId: string;
  selectedOption?: string;
  isCorrect?: boolean;
  attempts: number;
  flagged: boolean;
  note: string;
  answeredAt?: number;
  updatedAt: number;
}

export type SessionMode = 'study' | 'exam';
export type SessionFilter = 'all' | 'unanswered' | 'incorrect' | 'flagged' | 'with_images' | 'noted';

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
  durationSeconds?: number;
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
}

export type TabKey = 'library' | 'chapters' | 'review' | 'settings';
export type ThemePref = 'system' | 'light' | 'dark';
export type FontSizePref = 'compact' | 'default' | 'large';
