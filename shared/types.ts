export type ChoiceId = 'A' | 'B' | 'C' | 'D';

export type TestMode = 'test' | 'practice';

export type ThemeMode = 'light' | 'dark';

export type GeminiModelId = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  picture?: string;
  isLocalDev?: boolean;
}

export interface QuestionChoice {
  id: ChoiceId;
  text: string;
  isSynthetic?: boolean;
}

export interface Question {
  id: string;
  label?: string;
  prompt: string;
  choices: QuestionChoice[];
  correctChoiceId: ChoiceId;
  explanation?: string;
}

export interface PracticeVariantState {
  round: number;
  numbersChanged: boolean;
  questions: Question[];
  answers: Record<string, ChoiceId>;
  currentIndex: number;
  generatedAt: number;
  completedAt?: number;
  changedCount?: number;
  source?: 'ai' | 'local' | 'shuffle';
}

export interface TestProgress {
  currentIndex: number;
  mode: TestMode;
  answers: Record<string, ChoiceId>;
  completedAt?: number;
  lastScore?: {
    correct: number;
    total: number;
  };
  bestScore?: {
    correct: number;
    total: number;
  };
  /** Active Practice Mode session (always keeps original test.questions intact). */
  practiceSession?: PracticeVariantState;
  /** Previous choice-text orders per question ID so a new practice round never repeats the same order. */
  lastChoiceOrders?: Record<string, string[]>;
  /** Previous correct choice letter per question ID so answer positions stay varied across runs. */
  lastCorrectChoiceIds?: Record<string, ChoiceId>;
}

export interface TestDocument {
  id: string;
  title: string;
  subject?: string;
  sourceFileName?: string;
  createdAt: number;
  lastOpenedAt: number;
  isSample?: boolean;
  questions: Question[];
  progress?: TestProgress;
}

export type VisualPromptLevel = 'off' | 'subtle' | 'medium' | 'full';

export type VoiceStyle = 'human_warm' | 'human_calm' | 'classic' | 'robotic';

export interface AppSettings {
  theme: ThemeMode;
  geminiModel: GeminiModelId;
  defaultMode: TestMode;
  readAloud: boolean;
  questionFontScale: number;
  visualPromptLevel?: VisualPromptLevel;
  autoFadeVisualPrompts?: boolean;
  autoSaveDriveProgress?: boolean;
  voiceStyle?: VoiceStyle;
  voiceURI?: string;
  voiceRate?: number;
}

export interface ParsePdfResponse {
  title: string;
  subject?: string;
  questions: Question[];
  modelUsed: string;
  stats: {
    questionCount: number;
    syntheticChoiceCount: number;
  };
}

export interface VaryTestResponse {
  questions: Question[];
  changedCount: number;
  totalCount: number;
  modelUsed: string;
}

export type ScanPreset = 'crisp' | 'bold' | 'smooth';

export type WorksheetPaperStyle = 'white' | 'cream' | 'dark';

export type WorksheetLineSpacing = 'comfortable' | 'roomy' | 'extra';

export type WorksheetBlockType =
  | 'heading'
  | 'directions'
  | 'paragraph'
  | 'question'
  | 'list'
  | 'word_bank'
  | 'visual_note';

export interface WorksheetBlock {
  id: string;
  type: WorksheetBlockType;
  number?: string;
  text: string;
  choices?: string[];
  items?: string[];
  answerLines?: number;
}

export interface WorksheetViewPrefs {
  fontSizePx: number;
  lineSpacing: WorksheetLineSpacing;
  paperStyle: WorksheetPaperStyle;
  scanPreset: ScanPreset;
  scanDarkness: number;
  scanSharpness: number;
}

export interface CleanWorksheetResponse {
  title: string;
  subject?: string;
  subtitle?: string;
  blocks: WorksheetBlock[];
  modelUsed: string;
}

export interface CleanedWorksheetDocument {
  id: string;
  title: string;
  subject?: string;
  sourceFileName?: string;
  createdAt: number;
  lastOpenedAt: number;
  pageCount: number;
  largePrint?: {
    subtitle?: string;
    blocks: WorksheetBlock[];
    modelUsed: string;
  };
  savedScanPages?: string[];
  viewPrefs?: WorksheetViewPrefs;
}

export type AppTabId = 'home' | 'tests' | 'worksheets' | 'lessons';

export type LessonType =
  | 'wonder'
  | 'guided'
  | 'reading'
  | 'vocabulary'
  | 'concept'
  | 'review';

export type LessonQuestionCategory =
  | 'spell'
  | 'known'
  | 'semi_open'
  | 'prior_knowledge'
  | 'open';

export interface LessonQuestion extends Question {
  category: LessonQuestionCategory;
  /** Primary short answer to spell on the Spellboard (1–3 words or a number). */
  spellAnswer: string;
  /** Additional acceptable spelled answers (synonyms, variants, keywords). */
  acceptedAnswers?: string[];
  /** True for open-ended "What do you think?" reflection questions where any thoughtful spelled answer is celebrated. */
  isOpenEnded?: boolean;
}

export interface LessonSection {
  id: string;
  heading: string;
  passage: string;
  /** Short Wonderopolis-style curiosity callout ("Did You Know?") */
  didYouKnow?: string;
  keyWords: string[];
  questions: LessonQuestion[];
}

export type LessonInputMode = 'spellboard' | 'choices';

export interface LessonProgress {
  currentStepIndex: number;
  answers: Record<string, ChoiceId>;
  spelledAnswers?: Record<string, string>;
  spelledCorrect?: Record<string, boolean>;
  completedAt?: number;
  lastScore?: {
    correct: number;
    total: number;
  };
  bestScore?: {
    correct: number;
    total: number;
  };
}

export interface LessonDocument {
  id: string;
  title: string;
  /** Curiosity-sparking Wonderopolis question hook, e.g. "Why Do Leaves Change Color?" */
  wonderQuestion?: string;
  subject: string;
  lessonType: LessonType;
  summary?: string;
  sourceFileNames?: string[];
  modelUsed?: string;
  createdAt: number;
  lastOpenedAt: number;
  sections: LessonSection[];
  progress?: LessonProgress;
}

export interface GenerateLessonResponse {
  title: string;
  wonderQuestion?: string;
  subject: string;
  lessonType: LessonType;
  summary?: string;
  sections: LessonSection[];
  modelUsed: string;
  stats: {
    sectionCount: number;
    questionCount: number;
    keyWordCount: number;
  };
}

export interface LessonQuestionMetrics {
  questionId: string;
  prompt: string;
  category: LessonQuestionCategory;
  targetAnswer: string;
  spelledAnswer?: string;
  misPokes: number;
  accuratePokes: number;
  promptLevel: VisualPromptLevel;
  promptedPokes: number;
  hintsUsed: number;
  correct: boolean;
}

export interface LessonSessionRecord {
  id: string;
  completedAt: number;
  lessonId: string;
  lessonTitle: string;
  subject: string;
  lessonType: LessonType;
  questionsCorrect: number;
  questionsTotal: number;
  totalMisPokes: number;
  totalAccuratePokes: number;
  letterAccuracyPct: number;
  startingPromptLevel: VisualPromptLevel;
  endingPromptLevel: VisualPromptLevel;
  totalPromptedPokes: number;
  totalHintsUsed: number;
  voiceStyle?: VoiceStyle;
  voiceLabel?: string;
  perQuestion: LessonQuestionMetrics[];
  syncedToDriveAt?: number;
}


