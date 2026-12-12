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

export interface AppSettings {
  theme: ThemeMode;
  geminiModel: GeminiModelId;
  defaultMode: TestMode;
  readAloud: boolean;
  questionFontScale: number;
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
