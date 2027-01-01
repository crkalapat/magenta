import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Grid,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  Flag,
  Sparkles,
  BookOpen,
  Check,
  X,
  CheckCircle2,
  XCircle,
  MinusCircle,
  RotateCcw,
  Eye,
  Keyboard,
  ListChecks,
  HelpCircle,
  CloudUpload,
  Download,
  Target,
} from 'lucide-react';
import type {
  AppSettings,
  ChoiceId,
  LessonDocument,
  LessonInputMode,
  LessonProgress,
  LessonQuestion,
  LessonQuestionMetrics,
  LessonSection,
  LessonSessionRecord,
  VisualPromptLevel,
  VoiceStyle,
} from '../../shared/types';
import { getLessonQuestionCategoryMeta } from '../lib/features';
import {
  formatPromptLevelLabel,
  type DriveSyncResult,
} from '../lib/googleDriveSync';
import {
  formatVoiceStyleLabel,
  speakVoiceSample,
  speakWithSettings,
  stopSpeech,
} from '../lib/speech';
import { MathText, mathToSpeechText } from './MathText';
import {
  QuestionChoicesStack,
  QuestionPromptPanel,
  getPromptTypography,
  useIsLandscape,
} from './QuestionCardStage';
import { limitQuestionToMaxChoices } from '../lib/practiceRandomizer';
import {
  SpellboardPanel,
  checkSpelledAnswer,
  evaluateKeyPoke,
  fadePromptLevelDown,
  getExpectedNextKey,
  getSpellboardRows,
  normalizeSpellText,
  type SpellKeyDef,
  type SpellboardLayout,
  type ThreeBoardPage,
} from './SpellboardPanel';

interface LessonModeViewProps {
  lesson: LessonDocument;
  settings: AppSettings;
  onUpdateProgress: (progress: LessonProgress) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onSessionCompleted: (record: LessonSessionRecord) => void;
  onSyncProgressToDrive?: () => Promise<DriveSyncResult>;
  onDownloadProgressCsv?: () => void;
  driveSyncStatus?: {
    state: 'idle' | 'saving' | 'saved' | 'error';
    message?: string;
    webViewLink?: string;
  };
  onToggleTheme: () => void;
  onExitHome: () => void;
}

type LessonStep =
  | {
      kind: 'reading';
      stepIndex: number;
      sectionIdx: number;
      section: LessonSection;
    }
  | {
      kind: 'question';
      stepIndex: number;
      sectionIdx: number;
      section: LessonSection;
      questionIdx: number;
      question: LessonQuestion;
    };

type FocusZone = 'header' | 'keywords' | 'board' | 'choices' | 'nav';
type HeaderItem = 'home' | 'inputMode' | 'speak' | 'theme';
type NavItem = 'prev' | 'outline' | 'next';

const HEADER_ITEMS: HeaderItem[] = ['home', 'inputMode', 'speak', 'theme'];
const NAV_ITEMS: NavItem[] = ['prev', 'outline', 'next'];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Renders a Wonderopolis passage with target Wonder Words highlighted cleanly in context.
 * Falls back to MathText when LaTeX math ($...$) is present in the passage.
 */
const HighlightedPassage: React.FC<{ passage: string; keyWords: string[] }> = ({
  passage,
  keyWords,
}) => {
  const hasMath = /\$[^$\s]/.test(passage);
  if (hasMath || keyWords.length === 0) {
    return <MathText text={passage} />;
  }

  const sorted = [...keyWords]
    .map((w) => w.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  if (sorted.length === 0) {
    return <MathText text={passage} />;
  }

  const regex = new RegExp(`\\b(${sorted.map(escapeRegex).join('|')})\\b`, 'gi');
  const lines = passage.split('\n');

  return (
    <span>
      {lines.map((line, lIdx) => {
        const parts = line.split(regex);
        return (
          <span key={lIdx} className={lIdx > 0 ? 'block mt-[0.55em]' : ''}>
            {parts.map((part, pIdx) => {
              const isMatch = sorted.some(
                (kw) => kw.toLowerCase() === part.toLowerCase()
              );
              if (!isMatch) {
                return <React.Fragment key={pIdx}>{part}</React.Fragment>;
              }
              return (
                <mark
                  key={pIdx}
                  className="px-1 py-0.5 rounded-md font-extrabold"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  {part}
                </mark>
              );
            })}
          </span>
        );
      })}
    </span>
  );
};

export const LessonModeView: React.FC<LessonModeViewProps> = ({
  lesson,
  settings,
  onUpdateProgress,
  onUpdateSettings,
  onSessionCompleted,
  onSyncProgressToDrive,
  onDownloadProgressCsv,
  driveSyncStatus,
  onToggleTheme,
  onExitHome,
}) => {
  const isLandscape = useIsLandscape();

  // Flatten sections into linear reading -> question screens
  const steps = useMemo<LessonStep[]>(() => {
    const out: LessonStep[] = [];
    lesson.sections.forEach((section, sectionIdx) => {
      out.push({
        kind: 'reading',
        stepIndex: out.length,
        sectionIdx,
        section,
      });
      section.questions.forEach((rawQuestion, questionIdx) => {
        const question = limitQuestionToMaxChoices(rawQuestion);
        out.push({
          kind: 'question',
          stepIndex: out.length,
          sectionIdx,
          section,
          questionIdx,
          question,
        });
      });
    });
    return out;
  }, [lesson.sections]);

  const allQuestions = useMemo(
    () => lesson.sections.flatMap((s) => s.questions.map((q) => limitQuestionToMaxChoices(q))),
    [lesson.sections]
  );

  const allKeyWords = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const s of lesson.sections) {
      for (const kw of s.keyWords) {
        const lower = kw.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          list.push(kw);
        }
      }
    }
    return list;
  }, [lesson.sections]);

  const [currentStepIndex, setCurrentStepIndex] = useState<number>(() => {
    const saved = lesson.progress?.currentStepIndex ?? 0;
    return Math.min(Math.max(0, saved), Math.max(0, steps.length - 1));
  });
  const [inputMode, setInputMode] = useState<LessonInputMode>('spellboard');
  const [boardLayout, setBoardLayout] = useState<SpellboardLayout>('az');
  const [threeBoardPage, setThreeBoardPage] = useState<ThreeBoardPage>(0);
  const [talkingBoard, setTalkingBoard] = useState<boolean>(true);

  const [visualPromptLevel, setVisualPromptLevel] = useState<VisualPromptLevel>(
    () => settings.visualPromptLevel ?? 'medium'
  );
  const [autoFadeVisualPrompts, setAutoFadeVisualPrompts] = useState<boolean>(
    () => settings.autoFadeVisualPrompts ?? true
  );
  const [autoFadeBanner, setAutoFadeBanner] = useState<string | null>(null);
  const startingPromptLevelRef = useRef<VisualPromptLevel>(
    settings.visualPromptLevel ?? 'medium'
  );
  const consecutiveCleanRef = useRef<number>(0);
  const savedRunRecordRef = useRef<LessonSessionRecord | null>(null);

  type RawQuestionMetric = {
    misPokes: number;
    accuratePokes: number;
    promptedPokes: number;
    hintsUsed: number;
    promptLevel: VisualPromptLevel;
  };
  const [questionMetrics, setQuestionMetrics] = useState<
    Record<string, RawQuestionMetric>
  >({});
  const metricsRef = useRef<Record<string, RawQuestionMetric>>({});
  const updateMetricForQuestion = useCallback(
    (
      questionId: string,
      updater: (prev: RawQuestionMetric) => RawQuestionMetric
    ) => {
      const prevMap = metricsRef.current;
      const existing: RawQuestionMetric = prevMap[questionId] ?? {
        misPokes: 0,
        accuratePokes: 0,
        promptedPokes: 0,
        hintsUsed: 0,
        promptLevel: visualPromptLevel,
      };
      const nextMetric = updater(existing);
      const nextMap = { ...prevMap, [questionId]: nextMetric };
      metricsRef.current = nextMap;
      setQuestionMetrics(nextMap);
    },
    [visualPromptLevel]
  );

  const [answers, setAnswers] = useState<Record<string, ChoiceId>>(
    () => lesson.progress?.answers ?? {}
  );
  const [spelledAnswers, setSpelledAnswers] = useState<Record<string, string>>(
    () => lesson.progress?.spelledAnswers ?? {}
  );
  const [spelledCorrect, setSpelledCorrect] = useState<Record<string, boolean>>(
    () => lesson.progress?.spelledCorrect ?? {}
  );

  // Local draft string for the current Spellboard question
  const [draftSpelled, setDraftSpelled] = useState('');
  const [checkedQuestionId, setCheckedQuestionId] = useState<string | null>(null);
  const [lastPressedKeyId, setLastPressedKeyId] = useState<string | null>(null);
  const [peekPassage, setPeekPassage] = useState(false);

  const [showOutline, setShowOutline] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Smart-TV 2D focus state
  const [zone, setZone] = useState<FocusZone>('nav');
  const [headerIdx, setHeaderIdx] = useState(0);
  const [keywordIdx, setKeywordIdx] = useState(0);
  const [choiceIdx, setChoiceIdx] = useState(0);
  const [boardRow, setBoardRow] = useState(0);
  const [boardCol, setBoardCol] = useState(0);
  const [navIdx, setNavIdx] = useState(2); // 0=prev, 1=outline, 2=next

  // Outline & Summary focus states
  const [outlineIdx, setOutlineIdx] = useState(0);
  const [summaryActionIdx, setSummaryActionIdx] = useState(0);

  const step = steps[currentStepIndex];
  const totalSteps = steps.length;
  const isFirst = currentStepIndex === 0;
  const isLast = currentStepIndex === totalSteps - 1;
  const bestScoreRef = useRef(lesson.progress?.bestScore);
  const keyFlashTimerRef = useRef<number | null>(null);
  const fadeBannerTimerRef = useRef<number | null>(null);

  const handleChangeVisualPromptLevel = useCallback(
    (level: VisualPromptLevel) => {
      setVisualPromptLevel(level);
      onUpdateSettings({ visualPromptLevel: level });
      if (step?.kind === 'question') {
        updateMetricForQuestion(step.question.id, (prev) => ({
          ...prev,
          promptLevel: level,
        }));
      }
    },
    [onUpdateSettings, step, updateMetricForQuestion]
  );

  const handleToggleAutoFade = useCallback(() => {
    setAutoFadeVisualPrompts((prev) => {
      const next = !prev;
      onUpdateSettings({ autoFadeVisualPrompts: next });
      return next;
    });
  }, [onUpdateSettings]);

  // Sync draftSpelled and initial focus when step changes
  useEffect(() => {
    setPeekPassage(false);
    if (!step) return;
    if (step.kind === 'reading') {
      setDraftSpelled('');
      setCheckedQuestionId(null);
      setKeywordIdx(0);
      setZone('nav');
      setNavIdx(2);
    } else {
      const q = step.question;
      const existingSpelled = spelledAnswers[q.id] ?? '';
      setDraftSpelled(existingSpelled);
      setCheckedQuestionId(
        q.id in spelledCorrect ? q.id : null
      );
      setChoiceIdx(0);
      setBoardRow(0);
      setBoardCol(0);
      // Auto-select 123 board if answer is purely numeric, otherwise A-Z (unless user chose 3-board or QWERTY)
      if (/^\d+([./]\d+)?$/.test(q.spellAnswer.trim())) {
        setBoardLayout('numbers');
      } else if (boardLayout === 'numbers') {
        setBoardLayout('az');
      }
      setZone(inputMode === 'spellboard' || q.category === 'spell' ? 'board' : 'choices');
    }
  }, [currentStepIndex]);

  // Clamp board row/col when layout or 3-board page changes
  useEffect(() => {
    const rows = getSpellboardRows(boardLayout, threeBoardPage);
    setBoardRow((r) => Math.min(r, rows.length - 1));
    setBoardCol((c) => {
      const row = rows[Math.min(boardRow, rows.length - 1)];
      return Math.min(c, Math.max(0, (row?.length ?? 1) - 1));
    });
  }, [boardLayout, threeBoardPage]);

  // Helper to evaluate total score across choices + spellboard
  const computeScore = useCallback(
    (
      ansMap: Record<string, ChoiceId>,
      spellCorrectMap: Record<string, boolean>
    ): { correct: number; answered: number; total: number } => {
      let correct = 0;
      let answered = 0;
      for (const q of allQuestions) {
        const hasChoice = Boolean(ansMap[q.id]);
        const hasSpell = q.id in spellCorrectMap;
        if (hasChoice || hasSpell) answered++;
        if (spellCorrectMap[q.id] === true || ansMap[q.id] === q.correctChoiceId) {
          correct++;
        }
      }
      return { correct, answered, total: allQuestions.length };
    },
    [allQuestions]
  );

  const persistProgress = useCallback(
    (
      nextStepIndex: number,
      nextAnswers: Record<string, ChoiceId>,
      nextSpelled: Record<string, string>,
      nextSpelledCorrect: Record<string, boolean>,
      markComplete?: boolean
    ) => {
      let bestScore = bestScoreRef.current;
      let lastScore = lesson.progress?.lastScore;
      let completedAt = lesson.progress?.completedAt;

      if (markComplete) {
        const score = computeScore(nextAnswers, nextSpelledCorrect);
        lastScore = { correct: score.correct, total: score.total };
        completedAt = Date.now();
        if (
          !bestScore ||
          score.correct / Math.max(1, score.total) >=
            bestScore.correct / Math.max(1, bestScore.total)
        ) {
          bestScore = lastScore;
          bestScoreRef.current = bestScore;
        }
      }

      onUpdateProgress({
        currentStepIndex: nextStepIndex,
        answers: nextAnswers,
        spelledAnswers: nextSpelled,
        spelledCorrect: nextSpelledCorrect,
        completedAt,
        lastScore,
        bestScore,
      });
    },
    [computeScore, lesson.progress?.completedAt, lesson.progress?.lastScore, onUpdateProgress]
  );

  // Speech synthesis (uses user's selected Human vs. Robotic voice)
  const stopSpeaking = useCallback(() => {
    stopSpeech();
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    (text: string, rate = 0.95) => {
      setIsSpeaking(true);
      speakWithSettings(text, settings, {
        baseRate: rate,
        onEnd: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    },
    [settings]
  );

  const handleChangeVoiceStyle = useCallback(
    (style: VoiceStyle) => {
      const nextSettings: AppSettings = {
        ...settings,
        voiceStyle: style,
        voiceURI: '',
      };
      onUpdateSettings({ voiceStyle: style, voiceURI: '' });
      speakVoiceSample(nextSettings);
    },
    [settings, onUpdateSettings]
  );

  const speakCurrentStep = useCallback(() => {
    if (!step) return;
    if (step.kind === 'reading') {
      const parts: string[] = [];
      if (step.sectionIdx === 0 && lesson.wonderQuestion) {
        parts.push(lesson.wonderQuestion);
      }
      parts.push(step.section.heading + '.');
      parts.push(mathToSpeechText(step.section.passage));
      if (step.section.didYouKnow) {
        parts.push(`Did you know? ${mathToSpeechText(step.section.didYouKnow)}`);
      }
      if (step.section.keyWords.length > 0) {
        parts.push(`Wonder Words: ${step.section.keyWords.join(', ')}.`);
      }
      speakText(parts.join(' '));
    } else {
      const q = step.question;
      const useChoices = inputMode === 'choices' && q.category !== 'spell';
      const parts = [mathToSpeechText(q.prompt)];
      if (useChoices) {
        parts.push(...q.choices.map((c) => `Choice ${c.id}: ${mathToSpeechText(c.text)}.`));
      }
      speakText(parts.join(' '));
    }
  }, [step, lesson.wonderQuestion, inputMode, speakText]);

  const speakWordAndSpell = useCallback(
    (word: string) => {
      const letters = word
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .split('')
        .join(', ');
      speakText(`${word}. ${letters}. ${word}.`, 0.9);
    },
    [speakText]
  );

  // Auto read-aloud when enabled
  useEffect(() => {
    if (settings.readAloud && !showOutline && !showSummary) {
      speakCurrentStep();
    }
    return () => {
      stopSpeech();
    };
  }, [currentStepIndex, settings.readAloud, showOutline, showSummary, speakCurrentStep]);

  const handleToggleSpeak = useCallback(() => {
    if (isSpeaking) stopSpeaking();
    else speakCurrentStep();
  }, [isSpeaking, stopSpeaking, speakCurrentStep]);

  const goToStep = useCallback(
    (idx: number) => {
      const clamped = Math.min(Math.max(0, idx), Math.max(0, totalSteps - 1));
      stopSpeaking();
      setCurrentStepIndex(clamped);
      persistProgress(clamped, answers, spelledAnswers, spelledCorrect);
    },
    [totalSteps, stopSpeaking, persistProgress, answers, spelledAnswers, spelledCorrect]
  );

  const handlePrev = useCallback(() => {
    if (!isFirst) goToStep(currentStepIndex - 1);
  }, [isFirst, currentStepIndex, goToStep]);

  const buildSessionRecord = useCallback((): LessonSessionRecord => {
    const score = computeScore(answers, spelledCorrect);
    const perQuestion: LessonQuestionMetrics[] = allQuestions.map((q) => {
      const m = metricsRef.current[q.id];
      const spelled = spelledAnswers[q.id];
      const picked = answers[q.id];
      const isRight =
        spelledCorrect[q.id] === true || picked === q.correctChoiceId;
      return {
        questionId: q.id,
        prompt: q.prompt,
        category: q.category,
        targetAnswer: q.spellAnswer,
        spelledAnswer: spelled,
        misPokes: m?.misPokes ?? 0,
        accuratePokes: m?.accuratePokes ?? 0,
        promptLevel: m?.promptLevel ?? visualPromptLevel,
        promptedPokes: m?.promptedPokes ?? 0,
        hintsUsed: m?.hintsUsed ?? 0,
        correct: isRight,
      };
    });

    const totalMisPokes = perQuestion.reduce((acc, q) => acc + q.misPokes, 0);
    const totalAccuratePokes = perQuestion.reduce((acc, q) => acc + q.accuratePokes, 0);
    const totalPromptedPokes = perQuestion.reduce((acc, q) => acc + q.promptedPokes, 0);
    const totalHintsUsed = perQuestion.reduce((acc, q) => acc + q.hintsUsed, 0);
    const totalPokes = totalAccuratePokes + totalMisPokes;
    const letterAccuracyPct =
      totalPokes > 0 ? Math.round((totalAccuratePokes / totalPokes) * 100) : 100;
    const activeVoiceStyle: VoiceStyle = settings.voiceStyle ?? 'human_warm';

    return {
      id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      completedAt: Date.now(),
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      subject: lesson.subject,
      lessonType: lesson.lessonType,
      questionsCorrect: score.correct,
      questionsTotal: score.total,
      totalMisPokes,
      totalAccuratePokes,
      letterAccuracyPct,
      startingPromptLevel: startingPromptLevelRef.current,
      endingPromptLevel: visualPromptLevel,
      totalPromptedPokes,
      totalHintsUsed,
      voiceStyle: activeVoiceStyle,
      voiceLabel: formatVoiceStyleLabel(activeVoiceStyle),
      perQuestion,
    };
  }, [
    allQuestions,
    answers,
    computeScore,
    lesson.id,
    lesson.lessonType,
    lesson.subject,
    lesson.title,
    settings.voiceStyle,
    spelledAnswers,
    spelledCorrect,
    visualPromptLevel,
  ]);

  const handleFinish = useCallback(() => {
    stopSpeaking();
    setShowOutline(false);
    persistProgress(currentStepIndex, answers, spelledAnswers, spelledCorrect, true);
    if (!savedRunRecordRef.current) {
      const record = buildSessionRecord();
      savedRunRecordRef.current = record;
      onSessionCompleted(record);
    }
    setSummaryActionIdx(0);
    setShowSummary(true);
  }, [
    stopSpeaking,
    persistProgress,
    currentStepIndex,
    answers,
    spelledAnswers,
    spelledCorrect,
    buildSessionRecord,
    onSessionCompleted,
  ]);

  const handleNextOrFinish = useCallback(() => {
    if (isLast) handleFinish();
    else goToStep(currentStepIndex + 1);
  }, [isLast, handleFinish, goToStep, currentStepIndex]);

  const handleToggleInputMode = useCallback(() => {
    setInputMode((prev) => {
      const next: LessonInputMode = prev === 'spellboard' ? 'choices' : 'spellboard';
      if (step?.kind === 'question' && step.question.category !== 'spell') {
        setZone(next === 'spellboard' ? 'board' : 'choices');
      }
      return next;
    });
  }, [step]);

  const handleSelectChoice = useCallback(
    (choiceId: ChoiceId) => {
      if (!step || step.kind !== 'question') return;
      const q = step.question;
      const nextAnswers = { ...answers, [q.id]: choiceId };
      setAnswers(nextAnswers);
      persistProgress(currentStepIndex, nextAnswers, spelledAnswers, spelledCorrect);
    },
    [step, answers, currentStepIndex, spelledAnswers, spelledCorrect, persistProgress]
  );

  const commitSpellCheck = useCallback(
    (valueToCheck: string) => {
      if (!step || step.kind !== 'question') return;
      const q = step.question;
      const trimmed = valueToCheck.trim();
      if (!trimmed) return;

      const isRight = checkSpelledAnswer(
        trimmed,
        q.spellAnswer,
        q.acceptedAnswers,
        q.isOpenEnded
      );

      // Record an incomplete-answer mis-poke only if DONE was pressed early with 0 letter mis-pokes so far
      const currentMetric = metricsRef.current[q.id];
      if (!isRight && !q.isOpenEnded && (currentMetric?.misPokes ?? 0) === 0) {
        updateMetricForQuestion(q.id, (prev) => ({
          ...prev,
          misPokes: prev.misPokes + 1,
          promptLevel: visualPromptLevel,
        }));
      }

      // Gentle Auto-Fade: after 2 consecutive accurate questions with <=1 mis-poke and 0 hints, fade prompts down 1 step
      if (!q.isOpenEnded) {
        const latestMetric = metricsRef.current[q.id];
        const misPokesOnQ = latestMetric?.misPokes ?? 0;
        const hintsOnQ = latestMetric?.hintsUsed ?? 0;
        if (isRight && misPokesOnQ <= 1 && hintsOnQ === 0) {
          consecutiveCleanRef.current += 1;
          if (
            autoFadeVisualPrompts &&
            visualPromptLevel !== 'off' &&
            consecutiveCleanRef.current >= 2
          ) {
            const faded = fadePromptLevelDown(visualPromptLevel);
            consecutiveCleanRef.current = 0;
            setVisualPromptLevel(faded);
            onUpdateSettings({ visualPromptLevel: faded });
            setAutoFadeBanner(
              faded === 'off'
                ? 'Awesome accuracy! Visual prompts faded to Independent (Off).'
                : `Great accuracy! Visual prompts faded to ${formatPromptLevelLabel(faded)}.`
            );
            if (fadeBannerTimerRef.current) {
              window.clearTimeout(fadeBannerTimerRef.current);
            }
            fadeBannerTimerRef.current = window.setTimeout(() => {
              setAutoFadeBanner(null);
            }, 6000);
          }
        } else {
          consecutiveCleanRef.current = 0;
        }
      }

      const nextSpelled = { ...spelledAnswers, [q.id]: trimmed.toUpperCase() };
      const nextSpelledCorrect = { ...spelledCorrect, [q.id]: isRight };
      setSpelledAnswers(nextSpelled);
      setSpelledCorrect(nextSpelledCorrect);
      setCheckedQuestionId(q.id);
      persistProgress(currentStepIndex, answers, nextSpelled, nextSpelledCorrect);

      if (talkingBoard || settings.readAloud) {
        if (q.isOpenEnded) {
          speakText(`${trimmed}. Wonderful thought!`);
        } else if (isRight) {
          speakText(`${trimmed}. Great job!`);
        } else {
          speakText(`Good try! The answer is ${q.spellAnswer}.`);
        }
      }
    },
    [
      step,
      spelledAnswers,
      spelledCorrect,
      currentStepIndex,
      answers,
      persistProgress,
      talkingBoard,
      settings.readAloud,
      speakText,
      updateMetricForQuestion,
      visualPromptLevel,
      autoFadeVisualPrompts,
      onUpdateSettings,
    ]
  );

  const speakLetterCue = useCallback(
    (label: string) => {
      if (!talkingBoard) return;
      speakWithSettings(label, settings, { baseRate: 1.06 });
    },
    [talkingBoard, settings]
  );

  const handleSpeakTyped = useCallback(() => {
    const clean = draftSpelled.trim();
    if (!clean) return;
    speakText(clean.toLowerCase(), 0.92);
  }, [draftSpelled, speakText]);

  const handleSpellKeyTrigger = useCallback(
    (keyDef: SpellKeyDef) => {
      if (!step || step.kind !== 'question') return;
      const q = step.question;

      // Visual press flash
      setLastPressedKeyId(keyDef.id);
      if (keyFlashTimerRef.current) window.clearTimeout(keyFlashTimerRef.current);
      keyFlashTimerRef.current = window.setTimeout(() => setLastPressedKeyId(null), 160);

      if (keyDef.action === 'char' && keyDef.value) {
        const evaluation = evaluateKeyPoke(
          draftSpelled,
          keyDef.value,
          q.spellAnswer,
          q.acceptedAnswers,
          q.isOpenEnded
        );

        if (evaluation === 'mispoke') {
          updateMetricForQuestion(q.id, (prev) => ({
            ...prev,
            misPokes: prev.misPokes + 1,
            promptLevel: visualPromptLevel,
          }));
        } else if (evaluation === 'accurate') {
          updateMetricForQuestion(q.id, (prev) => ({
            ...prev,
            accuratePokes: prev.accuratePokes + 1,
            promptedPokes:
              visualPromptLevel !== 'off'
                ? prev.promptedPokes + 1
                : prev.promptedPokes,
            promptLevel: visualPromptLevel,
          }));
        }

        const nextVal = `${draftSpelled}${keyDef.value}`.slice(0, 64);
        setDraftSpelled(nextVal);
        setCheckedQuestionId(null);

        // Talking letterboard speaks the selected letter clearly
        speakLetterCue(keyDef.spokenLabel);

        // Auto-celebrate as soon as a "spell" warm-up word is completely & accurately spelled!
        if (
          q.category === 'spell' &&
          normalizeSpellText(nextVal) === normalizeSpellText(q.spellAnswer)
        ) {
          window.setTimeout(() => commitSpellCheck(nextVal), 280);
        }
      } else if (keyDef.action === 'space') {
        if (draftSpelled.length > 0 && !draftSpelled.endsWith(' ')) {
          const evaluation = evaluateKeyPoke(
            draftSpelled,
            ' ',
            q.spellAnswer,
            q.acceptedAnswers,
            q.isOpenEnded
          );
          if (evaluation === 'mispoke') {
            updateMetricForQuestion(q.id, (prev) => ({
              ...prev,
              misPokes: prev.misPokes + 1,
              promptLevel: visualPromptLevel,
            }));
          } else if (evaluation === 'accurate') {
            updateMetricForQuestion(q.id, (prev) => ({
              ...prev,
              accuratePokes: prev.accuratePokes + 1,
              promptedPokes:
                visualPromptLevel !== 'off'
                  ? prev.promptedPokes + 1
                  : prev.promptedPokes,
              promptLevel: visualPromptLevel,
            }));
          }

          const lastWord = draftSpelled.trim().split(/\s+/).pop();
          setDraftSpelled((prev) => `${prev} `.slice(0, 64));
          setCheckedQuestionId(null);
          // Speak the word just completed (or "space") for natural auditory reinforcement
          speakLetterCue(lastWord && lastWord.length >= 2 ? lastWord.toLowerCase() : 'space');
        } else {
          speakLetterCue('space');
        }
      } else if (keyDef.action === 'backspace') {
        setDraftSpelled((prev) => prev.slice(0, -1));
        setCheckedQuestionId(null);
        speakLetterCue('delete');
      } else if (keyDef.action === 'clear') {
        setDraftSpelled('');
        setCheckedQuestionId(null);
        speakLetterCue('clear');
      } else if (keyDef.action === 'speak') {
        handleSpeakTyped();
      } else if (keyDef.action === 'toggle_numbers') {
        setBoardLayout((prev) => (prev === 'numbers' ? 'az' : 'numbers'));
        setBoardRow(0);
        setBoardCol(0);
        speakLetterCue(boardLayout === 'numbers' ? 'letters' : 'numbers');
      } else if (keyDef.action === 'hint') {
        if (q.isOpenEnded) return;
        const target = normalizeSpellText(q.spellAnswer);
        if (!target) return;
        updateMetricForQuestion(q.id, (prev) => ({
          ...prev,
          hintsUsed: prev.hintsUsed + 1,
          promptLevel: visualPromptLevel,
        }));
        const current = draftSpelled.toUpperCase();
        let matchLen = 0;
        while (
          matchLen < current.length &&
          matchLen < target.length &&
          current[matchLen] === target[matchLen]
        ) {
          matchLen++;
        }
        const nextChar = target[matchLen];
        const nextVal = target.slice(0, Math.min(target.length, matchLen + 1));
        setDraftSpelled(nextVal);
        setCheckedQuestionId(null);
        if (nextChar) speakLetterCue(nextChar.toLowerCase());
        if (normalizeSpellText(nextVal) === target) {
          window.setTimeout(() => commitSpellCheck(nextVal), 280);
        }
      } else if (keyDef.action === 'check') {
        commitSpellCheck(draftSpelled);
      }
    },
    [
      step,
      draftSpelled,
      boardLayout,
      speakLetterCue,
      handleSpeakTyped,
      commitSpellCheck,
      updateMetricForQuestion,
      visualPromptLevel,
    ]
  );

  const handleRestart = useCallback(() => {
    setAnswers({});
    setSpelledAnswers({});
    setSpelledCorrect({});
    setDraftSpelled('');
    setCheckedQuestionId(null);
    setQuestionMetrics({});
    metricsRef.current = {};
    consecutiveCleanRef.current = 0;
    startingPromptLevelRef.current = visualPromptLevel;
    savedRunRecordRef.current = null;
    setAutoFadeBanner(null);
    setCurrentStepIndex(0);
    setShowSummary(false);
    persistProgress(0, {}, {}, {});
  }, [persistProgress, visualPromptLevel]);

  const handleExit = useCallback(() => {
    stopSpeaking();
    onExitHome();
  }, [stopSpeaking, onExitHome]);

  // Outline Modal keyboard navigation
  useEffect(() => {
    if (!showOutline) return;
    setOutlineIdx(currentStepIndex);
  }, [showOutline, currentStepIndex]);

  useEffect(() => {
    if (!showOutline) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowOutline(false);
        return;
      }
      if (
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown' &&
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight' &&
        e.key !== 'Enter'
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        setOutlineIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        setOutlineIdx((i) => Math.min(totalSteps - 1, i + 1));
      } else if (e.key === 'Enter') {
        setShowOutline(false);
        goToStep(outlineIdx);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [showOutline, outlineIdx, totalSteps, goToStep]);

  // Summary Screen keyboard navigation
  useEffect(() => {
    if (!showSummary) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight' &&
        e.key !== 'Enter'
      ) {
        return;
      }
      e.preventDefault();
      if (e.key === 'ArrowLeft') setSummaryActionIdx((i) => Math.max(0, i - 1));
      else if (e.key === 'ArrowRight') setSummaryActionIdx((i) => Math.min(2, i + 1));
      else if (e.key === 'Enter') {
        if (summaryActionIdx === 0) handleRestart();
        else if (summaryActionIdx === 1) {
          setShowSummary(false);
          goToStep(0);
        } else handleExit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSummary, summaryActionIdx, handleRestart, goToStep, handleExit]);

  // Main Smart-TV 4-Arrow + Enter Keyboard Controller (Reading, Spellboard & Choices!)
  useEffect(() => {
    if (showOutline || showSummary || !step) return;

    const isSpellboardActive =
      step.kind === 'question' &&
      (inputMode === 'spellboard' || step.question.category === 'spell');

    const handleKeyDown = (e: KeyboardEvent) => {
      // Allow physical keyboard letters/numbers/punctuation/Backspace directly on Spellboard steps
      if (isSpellboardActive) {
        if (e.key === 'Backspace') {
          e.preventDefault();
          handleSpellKeyTrigger({
            id: 'k-back',
            label: 'X',
            spokenLabel: 'delete',
            action: 'backspace',
          });
          return;
        }
        if (e.key === ' ') {
          e.preventDefault();
          handleSpellKeyTrigger({
            id: 'k-space',
            label: 'SPACE',
            spokenLabel: 'space',
            action: 'space',
          });
          return;
        }
        if (/^[a-zA-Z0-9.'!?\-+]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          const upper = e.key.toUpperCase();
          const spokenMap: Record<string, string> = {
            '.': 'period',
            "'": 'apostrophe',
            '!': 'exclamation mark',
            '?': 'question mark',
            '+': 'plus',
            '-': 'minus',
          };
          handleSpellKeyTrigger({
            id: `k-${upper}`,
            label: upper,
            spokenLabel: spokenMap[upper] ?? upper.toLowerCase(),
            action: 'char',
            value: upper,
          });
          return;
        }
      }

      if (
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown' &&
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight' &&
        e.key !== 'Enter'
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      if (
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body
      ) {
        document.activeElement.blur();
      }

      // 1. HEADER ZONE
      if (zone === 'header') {
        if (e.key === 'ArrowLeft') {
          setHeaderIdx((i) => Math.max(0, i - 1));
        } else if (e.key === 'ArrowRight') {
          setHeaderIdx((i) => Math.min(HEADER_ITEMS.length - 1, i + 1));
        } else if (e.key === 'ArrowDown') {
          if (step.kind === 'reading') {
            if (step.section.keyWords.length > 0) {
              setZone('keywords');
              setKeywordIdx(0);
            } else {
              setZone('nav');
              setNavIdx(2);
            }
          } else if (isSpellboardActive) {
            setZone('board');
            setBoardRow(0);
            const firstKey = getSpellboardRows(boardLayout, threeBoardPage)[0]?.[boardCol] ??
              getSpellboardRows(boardLayout, threeBoardPage)[0]?.[0];
            if (firstKey) speakLetterCue(firstKey.spokenLabel);
          } else {
            setZone('choices');
            setChoiceIdx(0);
          }
        } else if (e.key === 'Enter') {
          const item = HEADER_ITEMS[headerIdx];
          if (item === 'home') handleExit();
          else if (item === 'inputMode') handleToggleInputMode();
          else if (item === 'speak') handleToggleSpeak();
          else if (item === 'theme') onToggleTheme();
        }
        return;
      }

      // 2. READING SCREEN WONDER WORDS ZONE
      if (zone === 'keywords' && step.kind === 'reading') {
        const kwCount = step.section.keyWords.length;
        if (e.key === 'ArrowLeft') {
          setKeywordIdx((i) => Math.max(0, i - 1));
        } else if (e.key === 'ArrowRight') {
          setKeywordIdx((i) => Math.min(kwCount - 1, i + 1));
        } else if (e.key === 'ArrowUp') {
          setZone('header');
          setHeaderIdx(0);
        } else if (e.key === 'ArrowDown') {
          setZone('nav');
          setNavIdx(2);
        } else if (e.key === 'Enter') {
          const word = step.section.keyWords[keywordIdx];
          if (word) speakWordAndSpell(word);
        }
        return;
      }

      // 3. SPELLBOARD 2D GRID ZONE (Talking on every arrow move + Enter selection!)
      if (zone === 'board' && isSpellboardActive) {
        const rows = getSpellboardRows(boardLayout, threeBoardPage);
        const curRow = Math.min(boardRow, rows.length - 1);
        const curRowKeys = rows[curRow] || [];
        const curCol = Math.min(boardCol, Math.max(0, curRowKeys.length - 1));

        if (e.key === 'ArrowLeft') {
          if (curCol > 0) {
            const nextCol = curCol - 1;
            setBoardCol(nextCol);
            const targetKey = curRowKeys[nextCol];
            if (targetKey) speakLetterCue(targetKey.spokenLabel);
          } else if (isLandscape) {
            // Cross from left edge of Spellboard into the Left Pane nav bar
            setZone('nav');
            setNavIdx(2);
          }
        } else if (e.key === 'ArrowRight') {
          if (curCol < curRowKeys.length - 1) {
            const nextCol = curCol + 1;
            setBoardCol(nextCol);
            const targetKey = curRowKeys[nextCol];
            if (targetKey) speakLetterCue(targetKey.spokenLabel);
          }
        } else if (e.key === 'ArrowUp') {
          if (curRow > 0) {
            const targetRow = rows[curRow - 1];
            const ratio = curRowKeys.length > 1 ? curCol / (curRowKeys.length - 1) : 0;
            const nextCol = Math.round(ratio * (targetRow.length - 1));
            setBoardRow(curRow - 1);
            setBoardCol(nextCol);
            const targetKey = targetRow[nextCol];
            if (targetKey) speakLetterCue(targetKey.spokenLabel);
          } else {
            setZone('header');
            setHeaderIdx(1);
          }
        } else if (e.key === 'ArrowDown') {
          if (curRow < rows.length - 1) {
            const targetRow = rows[curRow + 1];
            const ratio = curRowKeys.length > 1 ? curCol / (curRowKeys.length - 1) : 0;
            const nextCol = Math.round(ratio * (targetRow.length - 1));
            setBoardRow(curRow + 1);
            setBoardCol(nextCol);
            const targetKey = targetRow[nextCol];
            if (targetKey) speakLetterCue(targetKey.spokenLabel);
          } else {
            setZone('nav');
            setNavIdx(2);
          }
        } else if (e.key === 'Enter') {
          const keyDef = curRowKeys[curCol];
          if (keyDef) handleSpellKeyTrigger(keyDef);
        }
        return;
      }

      // 4. CHOICES ZONE (reused Tests question navigation)
      if (zone === 'choices' && step.kind === 'question') {
        const choiceCount = step.question.choices.length;
        if (e.key === 'ArrowUp') {
          if (choiceIdx > 0) setChoiceIdx(choiceIdx - 1);
          else {
            setZone('header');
            setHeaderIdx(1);
          }
        } else if (e.key === 'ArrowDown') {
          if (choiceIdx < choiceCount - 1) setChoiceIdx(choiceIdx + 1);
          else if (!isLandscape) {
            setZone('nav');
            setNavIdx(2);
          }
        } else if (e.key === 'ArrowLeft') {
          if (isLandscape) {
            setZone('nav');
            setNavIdx(2);
          }
        } else if (e.key === 'Enter') {
          const choice = step.question.choices[choiceIdx];
          if (choice) handleSelectChoice(choice.id);
        }
        return;
      }

      // 5. NAVIGATION BAR ZONE (prev, outline, next)
      if (zone === 'nav') {
        if (e.key === 'ArrowLeft') {
          if (navIdx === 2) setNavIdx(1);
          else if (navIdx === 1 && !isFirst) setNavIdx(0);
        } else if (e.key === 'ArrowRight') {
          if (navIdx === 0) setNavIdx(1);
          else if (navIdx === 1) setNavIdx(2);
          else if (navIdx === 2 && isLandscape && step.kind === 'question') {
            setZone(isSpellboardActive ? 'board' : 'choices');
            if (isSpellboardActive) {
              const rows = getSpellboardRows(boardLayout, threeBoardPage);
              const k = rows[Math.min(boardRow, rows.length - 1)]?.[boardCol];
              if (k) speakLetterCue(k.spokenLabel);
            }
          }
        } else if (e.key === 'ArrowUp') {
          if (step.kind === 'reading') {
            if (step.section.keyWords.length > 0) {
              setZone('keywords');
              setKeywordIdx(0);
            } else {
              setZone('header');
              setHeaderIdx(0);
            }
          } else if (isLandscape) {
            setZone('header');
            setHeaderIdx(0);
          } else {
            setZone(isSpellboardActive ? 'board' : 'choices');
            if (isSpellboardActive) {
              const rows = getSpellboardRows(boardLayout, threeBoardPage);
              const k = rows[Math.min(boardRow, rows.length - 1)]?.[boardCol];
              if (k) speakLetterCue(k.spokenLabel);
            }
          }
        } else if (e.key === 'Enter') {
          const item = NAV_ITEMS[navIdx];
          if (item === 'prev') handlePrev();
          else if (item === 'outline') setShowOutline(true);
          else if (item === 'next') handleNextOrFinish();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    showOutline,
    showSummary,
    step,
    inputMode,
    zone,
    headerIdx,
    keywordIdx,
    boardLayout,
    threeBoardPage,
    boardRow,
    boardCol,
    choiceIdx,
    navIdx,
    isLandscape,
    isFirst,
    handleExit,
    handleToggleInputMode,
    handleToggleSpeak,
    onToggleTheme,
    speakWordAndSpell,
    speakLetterCue,
    handleSpellKeyTrigger,
    handleSelectChoice,
    handlePrev,
    handleNextOrFinish,
  ]);

  if (!step) return null;

  // Lesson Complete Summary Screen
  if (showSummary) {
    const summaryRecord = savedRunRecordRef.current ?? buildSessionRecord();
    const score = {
      correct: summaryRecord.questionsCorrect,
      total: summaryRecord.questionsTotal,
    };
    const pct = score.total > 0 ? Math.round((score.correct / score.total) * 100) : 100;

    return (
      <div className="min-h-full flex flex-col">
        <div className="max-w-4xl w-full mx-auto px-5 sm:px-8 py-8 sm:py-12 space-y-8">
          <section
            className="rounded-3xl border p-7 sm:p-10"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <div
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest px-2.5 py-1 rounded-lg mb-3"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  <Sparkles size={13} />
                  <span>Lesson Complete</span>
                </div>
                <h1
                  className="text-2xl sm:text-3xl font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {lesson.title}
                </h1>
                {lesson.wonderQuestion && (
                  <p className="text-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                    {lesson.wonderQuestion}
                  </p>
                )}
              </div>

              <div className="sm:text-right">
                <div
                  className="text-5xl sm:text-6xl font-extrabold tracking-tight leading-none"
                  style={{ color: pct >= 70 ? 'var(--correct)' : 'var(--accent)' }}
                >
                  {pct}%
                </div>
                <div
                  className="text-sm font-medium mt-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {score.correct} of {score.total} checks
                </div>
              </div>
            </div>

            {/* Motor-Planning & Accuracy Progress Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
              <div
                className="rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Mis-Pokes
                </div>
                <div
                  className="text-2xl sm:text-3xl font-extrabold mt-1"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {summaryRecord.totalMisPokes}
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  across {score.total} checks
                </div>
              </div>

              <div
                className="rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Letter Accuracy
                </div>
                <div
                  className="text-2xl sm:text-3xl font-extrabold mt-1"
                  style={{
                    color:
                      summaryRecord.letterAccuracyPct >= 80
                        ? 'var(--correct)'
                        : 'var(--accent)',
                  }}
                >
                  {summaryRecord.letterAccuracyPct}%
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {summaryRecord.totalAccuratePokes} accurate letters
                </div>
              </div>

              <div
                className="rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Visual Prompts
                </div>
                <div
                  className="text-base sm:text-lg font-extrabold mt-1.5 leading-tight"
                  style={{ color: '#b45309' }}
                >
                  {summaryRecord.startingPromptLevel === summaryRecord.endingPromptLevel
                    ? formatPromptLevelLabel(summaryRecord.endingPromptLevel)
                    : `${formatPromptLevelLabel(summaryRecord.startingPromptLevel)} → ${formatPromptLevelLabel(
                        summaryRecord.endingPromptLevel
                      )}`}
                </div>
                <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                  {summaryRecord.totalPromptedPokes} prompted letters
                </div>
              </div>

              <div
                className="rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Hints Used
                </div>
                <div
                  className="text-2xl sm:text-3xl font-extrabold mt-1"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {summaryRecord.totalHintsUsed}
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Voice: {summaryRecord.voiceLabel || 'Human · Warm'}
                </div>
              </div>
            </div>

            {/* Save to Google Drive / Download Spreadsheet Bar */}
            {(onSyncProgressToDrive || onDownloadProgressCsv) && (
              <div
                className="mt-5 rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="min-w-0">
                  <div
                    className="text-sm font-bold flex items-center gap-2"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <CheckCircle2 size={16} style={{ color: 'var(--correct)' }} />
                    <span>Session recorded in Progress History</span>
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {driveSyncStatus?.state === 'saving'
                      ? 'Saving progress spreadsheet to Google Drive…'
                      : driveSyncStatus?.state === 'saved'
                        ? driveSyncStatus.message ||
                          'Saved to your "Magenta Progress" folder in Google Drive.'
                        : driveSyncStatus?.state === 'error'
                          ? driveSyncStatus.message
                          : 'Save a running progress spreadsheet to Google Drive or download a copy anytime.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onSyncProgressToDrive && (
                    <button
                      type="button"
                      disabled={driveSyncStatus?.state === 'saving'}
                      onClick={() => void onSyncProgressToDrive()}
                      className="h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-soft-border)',
                        color: 'var(--accent-ink)',
                      }}
                    >
                      <CloudUpload size={15} />
                      <span>
                        {driveSyncStatus?.state === 'saving'
                          ? 'Saving…'
                          : 'Save to Google Drive'}
                      </span>
                    </button>
                  )}
                  {onDownloadProgressCsv && (
                    <button
                      type="button"
                      onClick={onDownloadProgressCsv}
                      className="h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Download size={15} />
                      <span>Download Spreadsheet</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {allKeyWords.length > 0 && (
              <div
                className="mt-6 pt-6 border-t"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div
                  className="text-xs font-bold uppercase tracking-wider mb-2.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Wonder Words Explored
                </div>
                <div className="flex flex-wrap gap-2">
                  {allKeyWords.map((word) => (
                    <button
                      key={word}
                      type="button"
                      onClick={() => speakWordAndSpell(word)}
                      className="px-3 py-1.5 rounded-xl border text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--accent-soft-border)',
                        color: 'var(--accent-ink)',
                      }}
                    >
                      <Volume2 size={12} />
                      <span>{word}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-8">
              <button
                type="button"
                data-focused={summaryActionIdx === 0}
                onMouseEnter={() => setSummaryActionIdx(0)}
                onClick={handleRestart}
                className="tv-focusable tv-focusable-primary h-13 px-5 rounded-xl font-semibold text-base text-white inline-flex items-center justify-center gap-2 border-2 border-transparent"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <RotateCcw size={18} />
                <span>Practice Again</span>
              </button>

              <button
                type="button"
                data-focused={summaryActionIdx === 1}
                onMouseEnter={() => setSummaryActionIdx(1)}
                onClick={() => {
                  setShowSummary(false);
                  goToStep(0);
                }}
                className="tv-focusable h-13 px-5 rounded-xl font-semibold text-base inline-flex items-center justify-center gap-2 border-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Eye size={18} />
                <span>Review Lesson</span>
              </button>

              <button
                type="button"
                data-focused={summaryActionIdx === 2}
                onMouseEnter={() => setSummaryActionIdx(2)}
                onClick={handleExit}
                className="tv-focusable h-13 px-5 rounded-xl font-semibold text-base inline-flex items-center justify-center gap-2 border-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <ArrowLeft size={18} />
                <span>Back to Lessons</span>
              </button>
            </div>
          </section>

          {/* Review of Answers & Spelled Responses */}
          <section className="space-y-2.5">
            <h2
              className="text-sm font-bold uppercase tracking-wider px-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              Session Transcript
            </h2>
            {allQuestions.map((q) => {
              const spelled = spelledAnswers[q.id];
              const picked = answers[q.id];
              const isRight =
                spelledCorrect[q.id] === true || picked === q.correctChoiceId;
              const isAnswered = Boolean(spelled) || Boolean(picked);
              const meta = getLessonQuestionCategoryMeta(q.category);
              const qMetric = summaryRecord.perQuestion.find(
                (item) => item.questionId === q.id
              );

              return (
                <div
                  key={q.id}
                  className="rounded-2xl border p-4 sm:p-5 flex items-start gap-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="pt-0.5 shrink-0">
                    {!isAnswered ? (
                      <MinusCircle size={20} style={{ color: 'var(--text-muted)' }} />
                    ) : isRight ? (
                      <CheckCircle2 size={20} style={{ color: 'var(--correct)' }} />
                    ) : (
                      <XCircle size={20} style={{ color: 'var(--wrong)' }} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-block text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border"
                        style={{
                          backgroundColor: meta.bg,
                          borderColor: meta.border,
                          color: meta.color,
                        }}
                      >
                        {meta.label}
                      </span>
                      {qMetric && (
                        <span
                          className="text-[11px] font-bold px-2 py-0.5 rounded-md border"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          Mis-pokes: {qMetric.misPokes} · Prompt:{' '}
                          {formatPromptLevelLabel(qMetric.promptLevel)}
                        </span>
                      )}
                    </div>
                    <div
                      className="text-base font-semibold leading-snug"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <MathText text={q.prompt} />
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      {spelled && (
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Spelled:{' '}
                          <strong
                            style={{ color: isRight ? 'var(--correct)' : 'var(--wrong)' }}
                          >
                            {spelled}
                          </strong>
                        </span>
                      )}
                      {picked && (
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Choice:{' '}
                          <strong
                            style={{
                              color:
                                picked === q.correctChoiceId
                                  ? 'var(--correct)'
                                  : 'var(--wrong)',
                            }}
                          >
                            {picked}
                          </strong>
                        </span>
                      )}
                      {!isRight && !q.isOpenEnded && (
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Answer:{' '}
                          <strong style={{ color: 'var(--correct)' }}>
                            {q.spellAnswer}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      </div>
    );
  }

  const progressPct = totalSteps > 0 ? ((currentStepIndex + 1) / totalSteps) * 100 : 0;
  const isQuestionStep = step.kind === 'question';
  const currentQuestion = step.kind === 'question' ? step.question : null;
  const useSpellboardHere =
    Boolean(currentQuestion) &&
    (inputMode === 'spellboard' || currentQuestion?.category === 'spell');
  const currentIsChecked =
    Boolean(currentQuestion) &&
    checkedQuestionId === currentQuestion?.id &&
    draftSpelled.trim().length > 0;
  const currentSpellCorrect = Boolean(
    currentQuestion && spelledCorrect[currentQuestion.id] === true
  );
  const currentStepAnswered =
    step.kind === 'reading' ||
    Boolean(currentQuestion && (answers[currentQuestion.id] || currentQuestion.id in spelledCorrect));
  const currentTargetNextKey =
    currentQuestion && useSpellboardHere
      ? getExpectedNextKey(
          draftSpelled,
          currentQuestion.spellAnswer,
          currentQuestion.acceptedAnswers,
          currentQuestion.isOpenEnded
        )
      : null;
  const currentQuestionMetric = currentQuestion
    ? questionMetrics[currentQuestion.id]
    : undefined;
  const sessionTotalMisPokes = Object.values(questionMetrics).reduce(
    (sum, m) => sum + m.misPokes,
    0
  );

  // Navigation Bar (shared between Reading and Question screens)
  const navBar = (
    <div
      className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-2.5 shrink-0"
      aria-label="Lesson navigation"
    >
      <button
        type="button"
        disabled={isFirst}
        data-focused={zone === 'nav' && navIdx === 0 && !isFirst}
        onMouseEnter={() => {
          if (!isFirst) {
            setZone('nav');
            setNavIdx(0);
          }
        }}
        onClick={handlePrev}
        className="tv-focusable h-13 sm:h-14 px-3 sm:px-4 rounded-2xl border-2 font-semibold text-sm sm:text-base whitespace-nowrap inline-flex items-center justify-center gap-1.5 disabled:opacity-35 disabled:cursor-not-allowed"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      >
        <ChevronLeft size={20} className="shrink-0" />
        <span>Previous</span>
      </button>

      <button
        type="button"
        data-focused={zone === 'nav' && navIdx === 1}
        onMouseEnter={() => {
          setZone('nav');
          setNavIdx(1);
        }}
        onClick={() => setShowOutline(true)}
        aria-label="Open lesson outline"
        className="tv-focusable h-13 sm:h-14 px-3 sm:px-4 rounded-2xl border-2 font-bold text-sm whitespace-nowrap inline-flex items-center justify-center gap-1.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <Grid size={16} className="shrink-0" />
        <span>
          {currentStepIndex + 1} / {totalSteps}
        </span>
      </button>

      <button
        type="button"
        data-focused={zone === 'nav' && navIdx === 2}
        data-tinted={currentStepAnswered || isLast || undefined}
        onMouseEnter={() => {
          setZone('nav');
          setNavIdx(2);
        }}
        onClick={handleNextOrFinish}
        className={`tv-focusable ${
          currentStepAnswered || isLast ? 'tv-focusable-primary' : ''
        } h-13 sm:h-14 px-3 sm:px-4 rounded-2xl border-2 font-semibold text-sm sm:text-base whitespace-nowrap inline-flex items-center justify-center gap-1.5`}
        style={
          currentStepAnswered || isLast
            ? {
                backgroundColor: 'var(--accent)',
                borderColor: 'var(--accent)',
                color: '#ffffff',
              }
            : {
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }
        }
      >
        <span>{isLast ? 'Finish' : 'Next'}</span>
        {isLast ? <Flag size={18} className="shrink-0" /> : <ChevronRight size={20} className="shrink-0" />}
      </button>
    </div>
  );

  // Question Screen Left / Top Prompt Content (for Spellboard mode)
  const spellQuestionPrompt =
    currentQuestion && useSpellboardHere ? (
      <div
        className={`flex flex-col ${
          isLandscape
            ? 'justify-center flex-1 py-4 px-2 sm:px-4 overflow-y-auto'
            : 'items-center text-center py-1 px-1 max-h-[30vh] overflow-y-auto'
        }`}
      >
        {(() => {
          const catMeta = getLessonQuestionCategoryMeta(currentQuestion.category);
          const typo = getPromptTypography(currentQuestion.prompt, isLandscape);
          const isSpellChecked = checkedQuestionId === currentQuestion.id;

          return (
            <>
              <div
                className={`flex flex-wrap items-center gap-2 mb-3 ${
                  isLandscape ? '' : 'justify-center'
                }`}
              >
                <span
                  className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg border"
                  style={{
                    backgroundColor: catMeta.bg,
                    borderColor: catMeta.border,
                    color: catMeta.color,
                  }}
                >
                  {catMeta.label}
                </span>
                <span
                  className="text-xs font-bold uppercase tracking-widest"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Part {step.sectionIdx + 1} · {step.section.heading}
                </span>
              </div>

              <div
                className="font-semibold"
                style={{
                  color: 'var(--text-primary)',
                  fontSize: `calc(${typo.fontSize} * ${settings.questionFontScale})`,
                  lineHeight: typo.lineHeight,
                }}
              >
                <MathText text={currentQuestion.prompt} />
              </div>

              {/* Calm Partner Tracking Pill (Mis-pokes & Prompt Level) */}
              {!currentQuestion.isOpenEnded && (
                <div
                  className={`mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold ${
                    isLandscape ? '' : 'justify-center'
                  }`}
                >
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                    title="Mis-pokes on this question (and total in this session)"
                  >
                    <Target size={13} style={{ color: 'var(--accent)' }} />
                    <span>
                      Mis-pokes: <strong>{currentQuestionMetric?.misPokes ?? 0}</strong>
                      {sessionTotalMisPokes > (currentQuestionMetric?.misPokes ?? 0) && (
                        <span className="opacity-70"> ({sessionTotalMisPokes} total)</span>
                      )}
                    </span>
                  </span>

                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border"
                    style={{
                      backgroundColor:
                        visualPromptLevel !== 'off'
                          ? 'rgba(245, 158, 11, 0.1)'
                          : 'var(--bg-surface)',
                      borderColor:
                        visualPromptLevel !== 'off'
                          ? 'rgba(245, 158, 11, 0.35)'
                          : 'var(--border-subtle)',
                      color:
                        visualPromptLevel !== 'off'
                          ? '#b45309'
                          : 'var(--text-secondary)',
                    }}
                  >
                    <Eye size={13} />
                    <span>{formatPromptLevelLabel(visualPromptLevel)}</span>
                  </span>
                </div>
              )}

              {/* Gentle Auto-Fade Celebration Banner */}
              {autoFadeBanner && (
                <div
                  className="mt-3 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-2"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-soft-border)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  <Sparkles size={15} className="shrink-0" />
                  <span>{autoFadeBanner}</span>
                </div>
              )}

              {/* Immediate Feedback Banner */}
              {isSpellChecked && (
                <div
                  className={`mt-5 rounded-xl border px-4 py-3 text-sm sm:text-base font-medium flex items-start gap-2.5 ${
                    isLandscape ? 'max-w-xl' : 'max-w-2xl text-left'
                  }`}
                  style={{
                    backgroundColor: currentSpellCorrect
                      ? 'var(--correct-bg)'
                      : 'var(--wrong-bg)',
                    borderColor: currentSpellCorrect
                      ? 'var(--correct-border)'
                      : 'var(--wrong-border)',
                    color: currentSpellCorrect ? 'var(--correct)' : 'var(--wrong)',
                  }}
                >
                  {currentSpellCorrect ? (
                    <Check size={19} className="shrink-0 mt-0.5" strokeWidth={2.6} />
                  ) : (
                    <X size={19} className="shrink-0 mt-0.5" strokeWidth={2.6} />
                  )}
                  <div>
                    <span className="font-bold">
                      {currentQuestion.isOpenEnded
                        ? 'Wonderful thought!'
                        : currentSpellCorrect
                          ? 'Great spelling!'
                          : `Good try — the answer is ${currentQuestion.spellAnswer.toUpperCase()}.`}
                    </span>{' '}
                    {currentQuestion.explanation && (
                      <span className="opacity-90">{currentQuestion.explanation}</span>
                    )}
                  </div>
                </div>
              )}

              {/* Peek at Passage Toggle */}
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setPeekPassage((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border"
                  style={{
                    backgroundColor: peekPassage
                      ? 'var(--accent-soft)'
                      : 'var(--bg-surface)',
                    borderColor: peekPassage
                      ? 'var(--accent-soft-border)'
                      : 'var(--border-subtle)',
                    color: peekPassage ? 'var(--accent-ink)' : 'var(--text-secondary)',
                  }}
                >
                  <BookOpen size={13} />
                  <span>{peekPassage ? 'Hide Passage' : 'Peek at Passage'}</span>
                </button>

                {peekPassage && (
                  <div
                    className="mt-3 rounded-xl border p-3.5 text-sm leading-relaxed text-left"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <HighlightedPassage
                      passage={step.section.passage}
                      keyWords={step.section.keyWords}
                    />
                  </div>
                )}
              </div>
            </>
          );
        })()}
      </div>
    ) : null;

  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      {/* Slim, Uncluttered Top Bar */}
      <header
        className="h-14 sm:h-16 px-4 sm:px-7 border-b flex items-center justify-between gap-3 shrink-0 relative"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            data-focused={zone === 'header' && headerIdx === 0}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(0);
            }}
            onClick={handleExit}
            className="tv-focusable h-10 px-3.5 rounded-xl border font-semibold text-sm inline-flex items-center gap-2 shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowLeft size={16} />
            <span>Lessons</span>
          </button>

          <div className="hidden md:flex items-center gap-2 min-w-0">
            <span
              className="text-xs font-bold px-2.5 py-1 rounded-lg shrink-0"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-ink)',
              }}
            >
              {lesson.subject}
            </span>
            <div
              className="text-sm font-bold truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {lesson.title}
            </div>
          </div>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-focused={zone === 'header' && headerIdx === 1}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(1);
            }}
            onClick={handleToggleInputMode}
            title="Switch between Spellboard and Multiple Choice for comprehension checks"
            className="tv-focusable h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
            style={{
              backgroundColor:
                inputMode === 'spellboard' ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor:
                inputMode === 'spellboard'
                  ? 'var(--accent-soft-border)'
                  : 'var(--border-subtle)',
              color:
                inputMode === 'spellboard' ? 'var(--accent-ink)' : 'var(--text-primary)',
            }}
          >
            {inputMode === 'spellboard' ? (
              <Keyboard size={15} />
            ) : (
              <ListChecks size={15} />
            )}
            <span>{inputMode === 'spellboard' ? 'Spellboard' : 'Choices'}</span>
          </button>

          <button
            type="button"
            data-focused={zone === 'header' && headerIdx === 2}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(2);
            }}
            onClick={handleToggleSpeak}
            aria-label={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
            className="tv-focusable w-10 h-10 rounded-xl border flex items-center justify-center"
            style={{
              backgroundColor: isSpeaking ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: isSpeaking ? 'var(--accent-soft-border)' : 'var(--border-subtle)',
              color: isSpeaking ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            {isSpeaking ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>

          <button
            type="button"
            data-focused={zone === 'header' && headerIdx === 3}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(3);
            }}
            onClick={onToggleTheme}
            aria-label={
              settings.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
            }
            className="tv-focusable w-10 h-10 rounded-xl border flex items-center justify-center"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {settings.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>

        {/* Hairline Progress Bar */}
        <div
          className="absolute left-0 right-0 bottom-0 h-[3px]"
          style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
        >
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${progressPct}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>
      </header>

      {/* MAIN STAGE */}
      {step.kind === 'reading' ? (
        /* WONDEROPOLIS READING SCREEN */
        <main className="flex-1 min-h-0 w-full max-w-4xl mx-auto px-4 sm:px-8 py-4 sm:py-6 flex flex-col justify-between gap-4">
          <article
            className="flex-1 min-h-0 overflow-y-auto rounded-3xl border px-6 py-5 sm:px-9 sm:py-7 flex flex-col"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div className="my-auto">
              {/* Wonderopolis Opening Curiosity Hook on Section 1 */}
              {step.sectionIdx === 0 && lesson.wonderQuestion && (
                <div
                  className="mb-4 rounded-2xl border px-4 py-2.5 flex items-center gap-2.5"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-soft-border)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  <HelpCircle size={18} className="shrink-0" />
                  <span className="text-sm sm:text-base font-bold">
                    {lesson.wonderQuestion}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2 mb-2">
                <span
                  className="text-xs font-extrabold uppercase tracking-widest"
                  style={{ color: 'var(--accent)' }}
                >
                  Part {step.sectionIdx + 1} of {lesson.sections.length}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>·</span>
                <span
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Read Together
                </span>
              </div>

              <h1
                className="text-2xl sm:text-3xl font-extrabold tracking-tight mb-4"
                style={{ color: 'var(--text-primary)' }}
              >
                {step.section.heading}
              </h1>

              <div
                className="font-medium leading-relaxed"
                style={{
                  color: 'var(--text-primary)',
                  fontSize: `calc(clamp(1.15rem, 2vw, 1.55rem) * ${settings.questionFontScale})`,
                  lineHeight: 1.6,
                }}
              >
                <HighlightedPassage
                  passage={step.section.passage}
                  keyWords={step.section.keyWords}
                />
              </div>

              {/* Wonderopolis "Did You Know?" Curiosity Note */}
              {step.section.didYouKnow && (
                <div
                  className="mt-4 rounded-2xl border px-4 py-3 flex items-start gap-3"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <Sparkles
                    size={17}
                    className="shrink-0 mt-0.5"
                    style={{ color: 'var(--accent)' }}
                  />
                  <div className="text-sm sm:text-base" style={{ color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>Did you know? </strong>
                    <MathText text={step.section.didYouKnow} />
                  </div>
                </div>
              )}

              {/* Wonder Words (Key Words) Bar — click or press Enter to hear & spell aloud */}
              {step.section.keyWords.length > 0 && (
                <div
                  className="mt-5 pt-4 border-t"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div
                    className="text-xs font-bold uppercase tracking-wider mb-2"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Wonder Words · Select to hear &amp; spell
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {step.section.keyWords.map((word, idx) => (
                      <button
                        key={word}
                        type="button"
                        data-focused={zone === 'keywords' && keywordIdx === idx}
                        onMouseEnter={() => {
                          setZone('keywords');
                          setKeywordIdx(idx);
                        }}
                        onClick={() => {
                          setZone('keywords');
                          setKeywordIdx(idx);
                          speakWordAndSpell(word);
                        }}
                        className="tv-focusable px-3.5 py-2 rounded-xl border-2 text-sm font-extrabold uppercase tracking-wider inline-flex items-center gap-2"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent-soft-border)',
                          color: 'var(--accent-ink)',
                        }}
                      >
                        <Volume2 size={14} />
                        <span>{word}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </article>

          {navBar}
        </main>
      ) : (
        /* QUESTION / SPELLBOARD SCREEN (Reuses Test Stage Responsive Split Layout!) */
        <main className="flex-1 min-h-0 w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-4 sm:py-6">
          {isQuestionStep && currentQuestion && (
            <>
              {isLandscape ? (
                <div
                  className={`test-stage ${
                    useSpellboardHere
                      ? 'lesson-spell-stage--landscape'
                      : 'test-stage--landscape'
                  }`}
                >
                  <section
                    className="flex flex-col justify-between min-h-0 rounded-3xl border p-5 lg:p-7"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {useSpellboardHere ? (
                      spellQuestionPrompt
                    ) : (
                      <QuestionPromptPanel
                        question={currentQuestion}
                        isLandscape={isLandscape}
                        questionFontScale={settings.questionFontScale}
                        selectedChoiceId={answers[currentQuestion.id]}
                        showImmediateFeedback={true}
                        badge={(() => {
                          const m = getLessonQuestionCategoryMeta(currentQuestion.category);
                          return (
                            <span
                              className="inline-flex items-center text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg border"
                              style={{
                                backgroundColor: m.bg,
                                borderColor: m.border,
                                color: m.color,
                              }}
                            >
                              {m.label}
                            </span>
                          );
                        })()}
                      />
                    )}
                    <div
                      className="pt-5 border-t"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      {navBar}
                    </div>
                  </section>

                  <section className="min-h-0 flex flex-col justify-center">
                    {useSpellboardHere ? (
                      <SpellboardPanel
                        layout={boardLayout}
                        threeBoardPage={threeBoardPage}
                        onChangeLayout={setBoardLayout}
                        onChangeThreeBoardPage={setThreeBoardPage}
                        talkingEnabled={talkingBoard}
                        onToggleTalking={() => setTalkingBoard((v) => !v)}
                        voiceStyle={settings.voiceStyle ?? 'human_warm'}
                        onChangeVoiceStyle={handleChangeVoiceStyle}
                        visualPromptLevel={visualPromptLevel}
                        autoFadeVisualPrompts={autoFadeVisualPrompts}
                        targetNextKey={currentTargetNextKey}
                        onChangeVisualPromptLevel={handleChangeVisualPromptLevel}
                        onToggleAutoFade={handleToggleAutoFade}
                        questionFontScale={settings.questionFontScale}
                        spelledText={draftSpelled}
                        guidedTargetWord={
                          currentQuestion.category === 'spell'
                            ? currentQuestion.spellAnswer
                            : undefined
                        }
                        isOpenEnded={currentQuestion.isOpenEnded}
                        isChecked={currentIsChecked}
                        isCorrect={currentSpellCorrect}
                        isBoardFocused={zone === 'board'}
                        focusedRow={boardRow}
                        focusedCol={boardCol}
                        lastPressedKeyId={lastPressedKeyId}
                        onHoverKey={(r, c) => {
                          setZone('board');
                          setBoardRow(r);
                          setBoardCol(c);
                        }}
                        onTriggerKey={handleSpellKeyTrigger}
                        onSpeakTyped={handleSpeakTyped}
                        onClearText={() => {
                          setDraftSpelled('');
                          setCheckedQuestionId(null);
                        }}
                      />
                    ) : (
                      <QuestionChoicesStack
                        question={currentQuestion}
                        isLandscape={isLandscape}
                        selectedChoiceId={answers[currentQuestion.id]}
                        showImmediateFeedback={true}
                        isChoicesZoneFocused={zone === 'choices'}
                        focusedChoiceIdx={choiceIdx}
                        onHoverChoice={(idx) => {
                          setZone('choices');
                          setChoiceIdx(idx);
                        }}
                        onSelectChoice={(choiceId, idx) => {
                          setZone('choices');
                          setChoiceIdx(idx);
                          handleSelectChoice(choiceId);
                        }}
                      />
                    )}
                  </section>
                </div>
              ) : (
                <div className="test-stage test-stage--portrait">
                  <section
                    className="rounded-2xl border px-5 py-4 sm:px-7 sm:py-5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {useSpellboardHere ? (
                      spellQuestionPrompt
                    ) : (
                      <QuestionPromptPanel
                        question={currentQuestion}
                        isLandscape={isLandscape}
                        questionFontScale={settings.questionFontScale}
                        selectedChoiceId={answers[currentQuestion.id]}
                        showImmediateFeedback={true}
                        badge={(() => {
                          const m = getLessonQuestionCategoryMeta(currentQuestion.category);
                          return (
                            <span
                              className="inline-flex items-center text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg border"
                              style={{
                                backgroundColor: m.bg,
                                borderColor: m.border,
                                color: m.color,
                              }}
                            >
                              {m.label}
                            </span>
                          );
                        })()}
                      />
                    )}
                  </section>

                  <section className="min-h-0 flex flex-col justify-center">
                    {useSpellboardHere ? (
                      <SpellboardPanel
                        layout={boardLayout}
                        threeBoardPage={threeBoardPage}
                        onChangeLayout={setBoardLayout}
                        onChangeThreeBoardPage={setThreeBoardPage}
                        talkingEnabled={talkingBoard}
                        onToggleTalking={() => setTalkingBoard((v) => !v)}
                        voiceStyle={settings.voiceStyle ?? 'human_warm'}
                        onChangeVoiceStyle={handleChangeVoiceStyle}
                        visualPromptLevel={visualPromptLevel}
                        autoFadeVisualPrompts={autoFadeVisualPrompts}
                        targetNextKey={currentTargetNextKey}
                        onChangeVisualPromptLevel={handleChangeVisualPromptLevel}
                        onToggleAutoFade={handleToggleAutoFade}
                        questionFontScale={settings.questionFontScale}
                        spelledText={draftSpelled}
                        guidedTargetWord={
                          currentQuestion.category === 'spell'
                            ? currentQuestion.spellAnswer
                            : undefined
                        }
                        isOpenEnded={currentQuestion.isOpenEnded}
                        isChecked={currentIsChecked}
                        isCorrect={currentSpellCorrect}
                        isBoardFocused={zone === 'board'}
                        focusedRow={boardRow}
                        focusedCol={boardCol}
                        lastPressedKeyId={lastPressedKeyId}
                        onHoverKey={(r, c) => {
                          setZone('board');
                          setBoardRow(r);
                          setBoardCol(c);
                        }}
                        onTriggerKey={handleSpellKeyTrigger}
                        onSpeakTyped={handleSpeakTyped}
                        onClearText={() => {
                          setDraftSpelled('');
                          setCheckedQuestionId(null);
                        }}
                      />
                    ) : (
                      <QuestionChoicesStack
                        question={currentQuestion}
                        isLandscape={isLandscape}
                        selectedChoiceId={answers[currentQuestion.id]}
                        showImmediateFeedback={true}
                        isChoicesZoneFocused={zone === 'choices'}
                        focusedChoiceIdx={choiceIdx}
                        onHoverChoice={(idx) => {
                          setZone('choices');
                          setChoiceIdx(idx);
                        }}
                        onSelectChoice={(choiceId, idx) => {
                          setZone('choices');
                          setChoiceIdx(idx);
                          handleSelectChoice(choiceId);
                        }}
                      />
                    )}
                  </section>

                  <section>{navBar}</section>
                </div>
              )}
            </>
          )}
        </main>
      )}

      {/* Lesson Outline Jump Modal */}
      {showOutline && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          style={{ backgroundColor: 'rgba(15, 14, 19, 0.56)', backdropFilter: 'blur(4px)' }}
          onClick={() => setShowOutline(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Lesson outline"
            className="w-full max-w-xl max-h-[84vh] rounded-2xl border flex flex-col overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-modal)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-modal)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  Lesson Steps
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {lesson.sections.length} reading parts · {allQuestions.length} checks
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleFinish}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Flag size={14} />
                  <span>Summary</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowOutline(false)}
                  aria-label="Close outline"
                  className="w-9 h-9 rounded-xl border flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--bg-surface-subtle)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-2">
              {steps.map((s) => {
                const isCurrent = s.stepIndex === currentStepIndex;
                const isFocused = outlineIdx === s.stepIndex;
                const isQ = s.kind === 'question';
                const qAnswered =
                  isQ &&
                  (Boolean(answers[s.question.id]) || s.question.id in spelledCorrect);
                const qRight =
                  isQ &&
                  (spelledCorrect[s.question.id] === true ||
                    answers[s.question.id] === s.question.correctChoiceId);

                return (
                  <button
                    key={s.stepIndex}
                    type="button"
                    data-focused={isFocused}
                    onMouseEnter={() => setOutlineIdx(s.stepIndex)}
                    onClick={() => {
                      setShowOutline(false);
                      goToStep(s.stepIndex);
                    }}
                    className="tv-focusable w-full text-left px-4 py-3 rounded-xl border-2 flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: isCurrent ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0"
                        style={{
                          backgroundColor:
                            s.kind === 'reading'
                              ? 'var(--accent-soft)'
                              : qAnswered
                                ? qRight
                                  ? 'var(--correct-bg)'
                                  : 'var(--wrong-bg)'
                                : 'var(--bg-card)',
                          color:
                            s.kind === 'reading'
                              ? 'var(--accent-ink)'
                              : qAnswered
                                ? qRight
                                  ? 'var(--correct)'
                                  : 'var(--wrong)'
                                : 'var(--text-secondary)',
                        }}
                      >
                        {s.kind === 'reading' ? (
                          <BookOpen size={14} />
                        ) : qAnswered ? (
                          qRight ? (
                            <Check size={14} />
                          ) : (
                            <X size={14} />
                          )
                        ) : (
                          s.stepIndex + 1
                        )}
                      </span>
                      <div className="min-w-0">
                        <div
                          className="text-sm font-bold truncate"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {s.kind === 'reading'
                            ? `Part ${s.sectionIdx + 1}: ${s.section.heading}`
                            : s.question.prompt}
                        </div>
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {s.kind === 'reading'
                            ? `${s.section.keyWords.length} Wonder Words`
                            : getLessonQuestionCategoryMeta(s.question.category).label}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={16} style={{ color: 'var(--text-muted)' }} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
