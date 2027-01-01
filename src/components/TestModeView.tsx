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
  RefreshCw,
  Loader2,
  Shuffle,
  RotateCcw,
} from 'lucide-react';
import type {
  AppSettings,
  ChoiceId,
  PracticeVariantState,
  Question,
  TestDocument,
  TestMode,
  TestProgress,
} from '../../shared/types';
import { speakWithSettings, stopSpeech } from '../lib/speech';
import {
  buildShuffledPracticeQuestions,
  limitQuestionToMaxChoices,
  MAX_MULTIPLE_CHOICES,
  varyPracticeQuestions,
} from '../lib/practiceRandomizer';
import { mathToSpeechText } from './MathText';
import { QuestionOverviewModal } from './QuestionOverviewModal';
import { TestResultsView } from './TestResultsView';
import {
  QuestionChoicesStack,
  QuestionPromptPanel,
  useIsLandscape,
} from './QuestionCardStage';

interface TestModeViewProps {
  test: TestDocument;
  initialMode: TestMode;
  forceInitialMode?: boolean;
  initialVaryNumbers?: boolean;
  settings: AppSettings;
  onUpdateProgress: (progress: TestProgress) => void;
  onToggleTheme: () => void;
  onExitHome: () => void;
}

type FocusZone = 'header' | 'choices' | 'nav';
type HeaderItem = 'home' | 'mode' | 'vary' | 'speak' | 'theme';
type NavItem = 'prev' | 'overview' | 'next';

const NAV_ITEMS: NavItem[] = ['prev', 'overview', 'next'];

function hasInProgressPractice(
  session: PracticeVariantState | undefined,
  expectedQuestionCount: number
): session is PracticeVariantState {
  if (!session) return false;
  if (!Array.isArray(session.questions) || session.questions.length !== expectedQuestionCount) {
    return false;
  }
  // If an older saved practice session has more than 3 choices, refresh it cleanly
  if (session.questions.some((q) => q.choices.length > MAX_MULTIPLE_CHOICES)) {
    return false;
  }
  const answeredCount = Object.keys(session.answers ?? {}).length;
  return answeredCount > 0 && !session.completedAt;
}

export const TestModeView: React.FC<TestModeViewProps> = ({
  test,
  initialMode,
  forceInitialMode = false,
  initialVaryNumbers = false,
  settings,
  onUpdateProgress,
  onToggleTheme,
  onExitHome,
}) => {
  const isLandscape = useIsLandscape();

  // Always enforce at most 3 choices (A–C) in Test Mode too, even for previously saved tests
  const cappedTestQuestions = useMemo(
    () => test.questions.map((q) => limitQuestionToMaxChoices(q)),
    [test.questions]
  );

  const resolvedInitialMode: TestMode = forceInitialMode
    ? initialMode
    : test.progress?.mode ?? initialMode;

  const [mode, setMode] = useState<TestMode>(resolvedInitialMode);

  // Test mode state (uses original test questions capped cleanly to max 3 choices)
  const [testIndex, setTestIndex] = useState<number>(() => {
    const saved = test.progress?.currentIndex ?? 0;
    return Math.min(Math.max(0, saved), Math.max(0, test.questions.length - 1));
  });
  const [testAnswers, setTestAnswers] = useState<Record<string, ChoiceId>>(
    () => test.progress?.answers ?? {}
  );

  // Persistent choice-order memory so new practice runs NEVER repeat the same choice order
  const lastChoiceOrdersRef = useRef<Record<string, string[]>>(
    test.progress?.lastChoiceOrders ?? {}
  );
  const lastCorrectIdsRef = useRef<Record<string, ChoiceId>>(
    test.progress?.lastCorrectChoiceIds ?? {}
  );

  const createFreshShuffledSession = useCallback(
    (prevRound: number): PracticeVariantState => {
      const shuffled = buildShuffledPracticeQuestions(test.questions, {
        originalQuestions: cappedTestQuestions,
        lastChoiceOrders: lastChoiceOrdersRef.current,
        lastCorrectChoiceIds: lastCorrectIdsRef.current,
      });
      lastChoiceOrdersRef.current = shuffled.nextChoiceOrders;
      lastCorrectIdsRef.current = shuffled.nextCorrectChoiceIds;

      return {
        round: prevRound + 1,
        numbersChanged: false,
        questions: shuffled.questions,
        answers: {},
        currentIndex: 0,
        generatedAt: Date.now(),
        source: 'shuffle',
      };
    },
    [test.questions, cappedTestQuestions]
  );

  // Practice mode state (always randomized & max 3 choices; optionally with newly generated numbers)
  const [practiceSession, setPracticeSession] = useState<PracticeVariantState | null>(() => {
    if (
      !initialVaryNumbers &&
      hasInProgressPractice(test.progress?.practiceSession, test.questions.length)
    ) {
      return test.progress!.practiceSession!;
    }
    if (resolvedInitialMode === 'practice') {
      const prevRound = test.progress?.practiceSession?.round ?? 0;
      const shuffled = buildShuffledPracticeQuestions(test.questions, {
        originalQuestions: test.questions.map((q) => limitQuestionToMaxChoices(q)),
        lastChoiceOrders: test.progress?.lastChoiceOrders ?? {},
        lastCorrectChoiceIds: test.progress?.lastCorrectChoiceIds ?? {},
      });
      lastChoiceOrdersRef.current = shuffled.nextChoiceOrders;
      lastCorrectIdsRef.current = shuffled.nextCorrectChoiceIds;
      return {
        round: prevRound + 1,
        numbersChanged: false,
        questions: shuffled.questions,
        answers: {},
        currentIndex: 0,
        generatedAt: Date.now(),
        source: 'shuffle',
      };
    }
    return null;
  });

  const [isVaryingNumbers, setIsVaryingNumbers] = useState(false);
  const [practiceNotice, setPracticeNotice] = useState<string | null>(null);
  const [showOverview, setShowOverview] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Smart-TV 2D focus state
  const [zone, setZone] = useState<FocusZone>('choices');
  const [choiceIdx, setChoiceIdx] = useState(0);
  const [headerIdx, setHeaderIdx] = useState(0);
  const [navIdx, setNavIdx] = useState<number>(2); // 0=prev, 1=overview, 2=next

  const lastChoiceIdxRef = useRef(0);
  const bestScoreRef = useRef(test.progress?.bestScore);
  const lastScoreRef = useRef(test.progress?.lastScore);
  const completedAtRef = useRef(test.progress?.completedAt);
  const didInitialPersistRef = useRef(false);
  const didInitialVaryRef = useRef(false);

  const headerItems: HeaderItem[] = useMemo(
    () =>
      mode === 'practice'
        ? ['home', 'mode', 'vary', 'speak', 'theme']
        : ['home', 'mode', 'speak', 'theme'],
    [mode]
  );

  // Clamp headerIdx when switching between Practice (5 items) and Test (4 items)
  useEffect(() => {
    setHeaderIdx((prev) => Math.min(prev, headerItems.length - 1));
  }, [headerItems.length]);

  const activeQuestions: Question[] =
    mode === 'practice' && practiceSession ? practiceSession.questions : cappedTestQuestions;
  const currentIndex =
    mode === 'practice' && practiceSession
      ? Math.min(Math.max(0, practiceSession.currentIndex), Math.max(0, activeQuestions.length - 1))
      : testIndex;
  const answers: Record<string, ChoiceId> =
    mode === 'practice' && practiceSession ? practiceSession.answers : testAnswers;

  const question = activeQuestions[currentIndex];
  const totalQuestions = activeQuestions.length;
  const isFirst = currentIndex === 0;
  const isLast = currentIndex === totalQuestions - 1;
  const selectedChoiceId = question ? answers[question.id] : undefined;

  // Keep ref in sync so moving back into choices restores the last choice position
  useEffect(() => {
    lastChoiceIdxRef.current = choiceIdx;
  }, [choiceIdx]);

  // Clamp choiceIdx whenever question changes
  useEffect(() => {
    if (!question) return;
    setChoiceIdx((prev) => Math.min(prev, Math.max(0, question.choices.length - 1)));
  }, [question]);

  const persistState = useCallback(
    (params: {
      nextMode: TestMode;
      nextTestIndex: number;
      nextTestAnswers: Record<string, ChoiceId>;
      nextPractice: PracticeVariantState | null;
      markComplete?: boolean;
    }) => {
      const { nextMode, nextTestIndex, nextTestAnswers, nextPractice, markComplete } = params;

      let bestScore = bestScoreRef.current;
      let lastScore = lastScoreRef.current;
      let completedAt = completedAtRef.current;
      let finalPractice = nextPractice;

      if (markComplete) {
        const evalQuestions =
          nextMode === 'practice' && nextPractice ? nextPractice.questions : cappedTestQuestions;
        const evalAnswers =
          nextMode === 'practice' && nextPractice ? nextPractice.answers : nextTestAnswers;

        let correct = 0;
        for (const q of evalQuestions) {
          if (evalAnswers[q.id] === q.correctChoiceId) correct++;
        }
        lastScore = { correct, total: evalQuestions.length };
        lastScoreRef.current = lastScore;
        completedAt = Date.now();
        completedAtRef.current = completedAt;

        if (
          !bestScore ||
          correct / Math.max(1, evalQuestions.length) >=
            bestScore.correct / Math.max(1, bestScore.total)
        ) {
          bestScore = lastScore;
          bestScoreRef.current = bestScore;
        }

        if (nextMode === 'practice' && nextPractice) {
          finalPractice = { ...nextPractice, completedAt };
        }
      }

      onUpdateProgress({
        currentIndex: nextTestIndex,
        mode: nextMode,
        answers: nextTestAnswers,
        completedAt,
        lastScore,
        bestScore,
        practiceSession: finalPractice ?? undefined,
        lastChoiceOrders: lastChoiceOrdersRef.current,
        lastCorrectChoiceIds: lastCorrectIdsRef.current,
      });
    },
    [onUpdateProgress, cappedTestQuestions]
  );

  // Persist freshly randomized choice orders right away when opening in Practice mode
  useEffect(() => {
    if (didInitialPersistRef.current) return;
    didInitialPersistRef.current = true;
    if (resolvedInitialMode === 'practice' && practiceSession && !initialVaryNumbers) {
      persistState({
        nextMode: 'practice',
        nextTestIndex: testIndex,
        nextTestAnswers: testAnswers,
        nextPractice: practiceSession,
      });
    }
  }, [
    resolvedInitialMode,
    practiceSession,
    initialVaryNumbers,
    persistState,
    testIndex,
    testAnswers,
  ]);

  // Speech synthesis helper
  const stopSpeaking = useCallback(() => {
    stopSpeech();
    setIsSpeaking(false);
  }, []);

  const speakCurrentQuestion = useCallback(() => {
    if (!question) return;
    const parts = [
      question.label ? `${question.label}.` : `Question ${currentIndex + 1}.`,
      mathToSpeechText(question.prompt),
      ...question.choices.map((c) => `Choice ${c.id}: ${mathToSpeechText(c.text)}.`),
    ];

    setIsSpeaking(true);
    speakWithSettings(parts.join(' '), settings, {
      baseRate: 0.96,
      onEnd: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  }, [question, currentIndex, settings]);

  // Auto read-aloud when enabled in settings
  useEffect(() => {
    if (settings.readAloud && !showOverview && !showResults && !isVaryingNumbers) {
      speakCurrentQuestion();
    }
    return () => {
      stopSpeech();
    };
  }, [
    currentIndex,
    practiceSession?.round,
    settings.readAloud,
    showOverview,
    showResults,
    isVaryingNumbers,
    speakCurrentQuestion,
  ]);

  const handleToggleSpeak = useCallback(() => {
    if (isSpeaking) stopSpeaking();
    else speakCurrentQuestion();
  }, [isSpeaking, stopSpeaking, speakCurrentQuestion]);

  const handleChangeNumbers = useCallback(async () => {
    if (isVaryingNumbers) return;
    stopSpeaking();
    setIsVaryingNumbers(true);
    setPracticeNotice(null);

    try {
      const result = await varyPracticeQuestions({
        test,
        currentPracticeQuestions: practiceSession?.questions,
        settings,
        lastChoiceOrders: lastChoiceOrdersRef.current,
        lastCorrectChoiceIds: lastCorrectIdsRef.current,
      });

      lastChoiceOrdersRef.current = result.nextChoiceOrders;
      lastCorrectIdsRef.current = result.nextCorrectChoiceIds;

      const prevRound = practiceSession?.round ?? test.progress?.practiceSession?.round ?? 0;
      const nextSession: PracticeVariantState = {
        round: prevRound + 1,
        numbersChanged: result.changedCount > 0,
        questions: result.questions,
        answers: {},
        currentIndex: 0,
        generatedAt: Date.now(),
        changedCount: result.changedCount,
        source: result.source,
      };

      setMode('practice');
      setPracticeSession(nextSession);
      setShowResults(false);
      setShowOverview(false);
      setChoiceIdx(0);
      setZone('choices');

      if (result.changedCount > 0) {
        setPracticeNotice(
          `New numbers ready on ${result.changedCount} ${
            result.changedCount === 1 ? 'question' : 'questions'
          } — answer choices have been mixed up.`
        );
      } else {
        setPracticeNotice(
          result.notice ||
            'No math numbers to change on this test — answer choices have been mixed up into a fresh order.'
        );
      }

      persistState({
        nextMode: 'practice',
        nextTestIndex: testIndex,
        nextTestAnswers: testAnswers,
        nextPractice: nextSession,
      });
    } finally {
      setIsVaryingNumbers(false);
    }
  }, [
    isVaryingNumbers,
    stopSpeaking,
    test,
    practiceSession,
    settings,
    persistState,
    testIndex,
    testAnswers,
  ]);

  // If launched from UploadModal with "Change numbers for practice" checked, run immediately
  useEffect(() => {
    if (!initialVaryNumbers || didInitialVaryRef.current) return;
    didInitialVaryRef.current = true;
    void handleChangeNumbers();
  }, [initialVaryNumbers, handleChangeNumbers]);

  const handleResetToOriginalNumbers = useCallback(() => {
    if (isVaryingNumbers) return;
    stopSpeaking();
    const prevRound = practiceSession?.round ?? 0;
    const nextSession = createFreshShuffledSession(prevRound);
    setPracticeSession(nextSession);
    setShowResults(false);
    setChoiceIdx(0);
    setZone('choices');
    setPracticeNotice('Back to the original numbers — answer choices are freshly shuffled.');
    persistState({
      nextMode: 'practice',
      nextTestIndex: testIndex,
      nextTestAnswers: testAnswers,
      nextPractice: nextSession,
    });
  }, [
    isVaryingNumbers,
    stopSpeaking,
    practiceSession?.round,
    createFreshShuffledSession,
    persistState,
    testIndex,
    testAnswers,
  ]);

  const handleSelectChoice = useCallback(
    (choiceId: ChoiceId) => {
      if (!question || isVaryingNumbers) return;
      if (mode === 'practice' && practiceSession) {
        const nextPractice: PracticeVariantState = {
          ...practiceSession,
          answers: { ...practiceSession.answers, [question.id]: choiceId },
        };
        setPracticeSession(nextPractice);
        persistState({
          nextMode: 'practice',
          nextTestIndex: testIndex,
          nextTestAnswers: testAnswers,
          nextPractice,
        });
      } else {
        const nextAnswers = { ...testAnswers, [question.id]: choiceId };
        setTestAnswers(nextAnswers);
        persistState({
          nextMode: 'test',
          nextTestIndex: testIndex,
          nextTestAnswers: nextAnswers,
          nextPractice: practiceSession,
        });
      }
    },
    [question, isVaryingNumbers, mode, practiceSession, persistState, testIndex, testAnswers]
  );

  const goToQuestion = useCallback(
    (nextIndex: number, focusTarget: FocusZone = 'choices') => {
      const clamped = Math.min(Math.max(0, nextIndex), totalQuestions - 1);
      stopSpeaking();
      setChoiceIdx(0);
      setZone(focusTarget);

      if (mode === 'practice' && practiceSession) {
        const nextPractice: PracticeVariantState = {
          ...practiceSession,
          currentIndex: clamped,
        };
        setPracticeSession(nextPractice);
        persistState({
          nextMode: 'practice',
          nextTestIndex: testIndex,
          nextTestAnswers: testAnswers,
          nextPractice,
        });
      } else {
        setTestIndex(clamped);
        persistState({
          nextMode: 'test',
          nextTestIndex: clamped,
          nextTestAnswers: testAnswers,
          nextPractice: practiceSession,
        });
      }
    },
    [totalQuestions, stopSpeaking, mode, practiceSession, persistState, testIndex, testAnswers]
  );

  const handlePrev = useCallback(() => {
    if (!isFirst) {
      goToQuestion(currentIndex - 1, 'choices');
    }
  }, [isFirst, currentIndex, goToQuestion]);

  const handleFinish = useCallback(() => {
    stopSpeaking();
    setShowOverview(false);
    if (mode === 'practice' && practiceSession) {
      const completedPractice: PracticeVariantState = {
        ...practiceSession,
        completedAt: Date.now(),
      };
      setPracticeSession(completedPractice);
      persistState({
        nextMode: 'practice',
        nextTestIndex: testIndex,
        nextTestAnswers: testAnswers,
        nextPractice: completedPractice,
        markComplete: true,
      });
    } else {
      persistState({
        nextMode: 'test',
        nextTestIndex: testIndex,
        nextTestAnswers: testAnswers,
        nextPractice: practiceSession,
        markComplete: true,
      });
    }
    setShowResults(true);
  }, [stopSpeaking, mode, practiceSession, persistState, testIndex, testAnswers]);

  const handleNextOrFinish = useCallback(() => {
    if (isLast) {
      handleFinish();
    } else {
      goToQuestion(currentIndex + 1, 'choices');
    }
  }, [isLast, handleFinish, goToQuestion, currentIndex]);

  const handleToggleMode = useCallback(() => {
    if (isVaryingNumbers) return;
    stopSpeaking();
    const nextMode: TestMode = mode === 'test' ? 'practice' : 'test';
    setMode(nextMode);
    setPracticeNotice(null);

    if (nextMode === 'practice') {
      let nextPractice = practiceSession;
      if (!hasInProgressPractice(nextPractice ?? undefined, test.questions.length)) {
        const prevRound = nextPractice?.round ?? test.progress?.practiceSession?.round ?? 0;
        nextPractice = createFreshShuffledSession(prevRound);
        setPracticeSession(nextPractice);
      }
      persistState({
        nextMode: 'practice',
        nextTestIndex: testIndex,
        nextTestAnswers: testAnswers,
        nextPractice,
      });
    } else {
      persistState({
        nextMode: 'test',
        nextTestIndex: testIndex,
        nextTestAnswers: testAnswers,
        nextPractice: practiceSession,
      });
    }
  }, [
    isVaryingNumbers,
    stopSpeaking,
    mode,
    practiceSession,
    test.questions.length,
    test.progress?.practiceSession?.round,
    createFreshShuffledSession,
    persistState,
    testIndex,
    testAnswers,
  ]);

  const handleRetake = useCallback(() => {
    stopSpeaking();
    setChoiceIdx(0);
    setZone('choices');
    setShowResults(false);

    if (mode === 'practice') {
      const prevRound = practiceSession?.round ?? 0;
      const nextPractice = createFreshShuffledSession(prevRound);
      setPracticeSession(nextPractice);
      setPracticeNotice('Fresh practice round — answer choices are in a brand-new order.');
      persistState({
        nextMode: 'practice',
        nextTestIndex: testIndex,
        nextTestAnswers: testAnswers,
        nextPractice,
      });
    } else {
      setTestAnswers({});
      setTestIndex(0);
      persistState({
        nextMode: 'test',
        nextTestIndex: 0,
        nextTestAnswers: {},
        nextPractice: practiceSession,
      });
    }
  }, [
    stopSpeaking,
    mode,
    practiceSession,
    createFreshShuffledSession,
    persistState,
    testIndex,
    testAnswers,
  ]);

  const handleExit = useCallback(() => {
    stopSpeaking();
    onExitHome();
  }, [stopSpeaking, onExitHome]);

  // Core Smart-TV 4-Arrow + Enter Keyboard Controller
  useEffect(() => {
    if (showOverview || showResults || !question || isVaryingNumbers) return;

    const choiceCount = question.choices.length;

    const handleKeyDown = (e: KeyboardEvent) => {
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

      // 1. HEADER ZONE
      if (zone === 'header') {
        if (e.key === 'ArrowLeft') {
          setHeaderIdx((i) => Math.max(0, i - 1));
        } else if (e.key === 'ArrowRight') {
          setHeaderIdx((i) => Math.min(headerItems.length - 1, i + 1));
        } else if (e.key === 'ArrowDown') {
          if (isLandscape && headerIdx === 0) {
            setZone('nav');
            setNavIdx(isFirst ? 2 : 0);
          } else {
            setZone('choices');
            setChoiceIdx(0);
          }
        } else if (e.key === 'Enter') {
          const item = headerItems[headerIdx];
          if (item === 'home') handleExit();
          else if (item === 'mode') handleToggleMode();
          else if (item === 'vary') void handleChangeNumbers();
          else if (item === 'speak') handleToggleSpeak();
          else if (item === 'theme') onToggleTheme();
        }
        return;
      }

      // 2. CHOICES ZONE
      if (zone === 'choices') {
        if (e.key === 'ArrowUp') {
          if (choiceIdx > 0) {
            setChoiceIdx(choiceIdx - 1);
          } else {
            setZone('header');
            setHeaderIdx(isLandscape ? 1 : 0);
          }
        } else if (e.key === 'ArrowDown') {
          if (choiceIdx < choiceCount - 1) {
            setChoiceIdx(choiceIdx + 1);
          } else if (!isLandscape) {
            setZone('nav');
            setNavIdx(selectedChoiceId ? 2 : isFirst ? 2 : 0);
          }
        } else if (e.key === 'ArrowLeft') {
          if (isLandscape) {
            setZone('nav');
            setNavIdx(selectedChoiceId ? 2 : isFirst ? 1 : 2);
          }
        } else if (e.key === 'ArrowRight') {
          // Stay cleanly inside choices (rightmost pane)
        } else if (e.key === 'Enter') {
          const choice = question.choices[choiceIdx];
          if (choice) handleSelectChoice(choice.id);
        }
        return;
      }

      // 3. NAVIGATION BAR ZONE (prev, overview, next)
      if (zone === 'nav') {
        if (e.key === 'ArrowLeft') {
          if (navIdx === 2) setNavIdx(1);
          else if (navIdx === 1 && !isFirst) setNavIdx(0);
        } else if (e.key === 'ArrowRight') {
          if (navIdx === 0) setNavIdx(1);
          else if (navIdx === 1) setNavIdx(2);
          else if (navIdx === 2 && isLandscape) {
            setZone('choices');
            setChoiceIdx(Math.min(lastChoiceIdxRef.current, choiceCount - 1));
          }
        } else if (e.key === 'ArrowUp') {
          if (isLandscape) {
            setZone('header');
            setHeaderIdx(0);
          } else {
            setZone('choices');
            setChoiceIdx(choiceCount - 1);
          }
        } else if (e.key === 'Enter') {
          const item = NAV_ITEMS[navIdx];
          if (item === 'prev') handlePrev();
          else if (item === 'overview') setShowOverview(true);
          else if (item === 'next') handleNextOrFinish();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showOverview,
    showResults,
    question,
    isVaryingNumbers,
    zone,
    choiceIdx,
    headerIdx,
    headerItems,
    navIdx,
    isLandscape,
    isFirst,
    selectedChoiceId,
    handleExit,
    handleToggleMode,
    handleChangeNumbers,
    handleToggleSpeak,
    onToggleTheme,
    handleSelectChoice,
    handlePrev,
    handleNextOrFinish,
  ]);

  if (showResults) {
    return (
      <TestResultsView
        test={test}
        questions={activeQuestions}
        mode={mode}
        numbersChanged={Boolean(practiceSession?.numbersChanged)}
        isVaryingNumbers={isVaryingNumbers}
        answers={answers}
        onReviewQuestion={(idx) => {
          setShowResults(false);
          goToQuestion(idx, 'choices');
        }}
        onRetake={handleRetake}
        onRetakeWithNewNumbers={
          mode === 'practice' ? () => void handleChangeNumbers() : undefined
        }
        onExitHome={handleExit}
      />
    );
  }

  if (!question) return null;

  const answeredCount = Object.keys(answers).length;
  const progressPct = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;

  const headerIndexOf = (item: HeaderItem) => headerItems.indexOf(item);

  // Shared Navigation Controls Bar
  const navBar = (
    <div
      className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 sm:gap-3 shrink-0"
      aria-label="Question navigation"
    >
      <button
        type="button"
        disabled={isFirst || isVaryingNumbers}
        data-focused={zone === 'nav' && navIdx === 0 && !isFirst}
        onMouseEnter={() => {
          if (!isFirst) {
            setZone('nav');
            setNavIdx(0);
          }
        }}
        onClick={handlePrev}
        className="tv-focusable h-14 sm:h-15 px-4 sm:px-5 rounded-2xl border-2 font-semibold text-base sm:text-lg inline-flex items-center justify-center gap-2 disabled:opacity-35 disabled:cursor-not-allowed"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      >
        <ChevronLeft size={22} />
        <span>Previous</span>
      </button>

      <button
        type="button"
        disabled={isVaryingNumbers}
        data-focused={zone === 'nav' && navIdx === 1}
        onMouseEnter={() => {
          setZone('nav');
          setNavIdx(1);
        }}
        onClick={() => setShowOverview(true)}
        aria-label="Open question list"
        className="tv-focusable h-14 sm:h-15 px-4 sm:px-5 rounded-2xl border-2 font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <Grid size={18} />
        <span>
          {currentIndex + 1} / {totalQuestions}
        </span>
      </button>

      <button
        type="button"
        disabled={isVaryingNumbers}
        data-focused={zone === 'nav' && navIdx === 2}
        onMouseEnter={() => {
          setZone('nav');
          setNavIdx(2);
        }}
        onClick={handleNextOrFinish}
        className={`tv-focusable ${
          selectedChoiceId || isLast ? 'tv-focusable-primary' : ''
        } h-14 sm:h-15 px-4 sm:px-5 rounded-2xl border-2 font-semibold text-base sm:text-lg inline-flex items-center justify-center gap-2 whitespace-nowrap`}
        style={
          selectedChoiceId || isLast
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
        {isLast ? <Flag size={19} /> : <ChevronRight size={22} />}
      </button>
    </div>
  );

  // Subtle Practice status pill & optional "Original Numbers" restore link
  const practiceBadge =
    mode === 'practice' && practiceSession ? (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-0.5 rounded-full"
        style={{
          backgroundColor: 'var(--accent-soft)',
          color: 'var(--accent-ink)',
        }}
      >
        <Shuffle size={11} />
        <span>
          {practiceSession.numbersChanged ? 'New Numbers' : 'Shuffled Choices'}
        </span>
      </span>
    ) : undefined;

  const practiceFooterSlot =
    mode === 'practice' && (practiceNotice || practiceSession?.numbersChanged) ? (
      <div
        className={`mt-4 flex flex-wrap items-center gap-2.5 text-xs sm:text-sm ${
          isLandscape ? '' : 'justify-center'
        }`}
      >
        {practiceNotice && (
          <span
            className="font-medium px-3 py-1.5 rounded-lg border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {practiceNotice}
          </span>
        )}
        {practiceSession?.numbersChanged && (
          <button
            type="button"
            disabled={isVaryingNumbers}
            onClick={handleResetToOriginalNumbers}
            className="inline-flex items-center gap-1.5 font-semibold px-3 py-1.5 rounded-lg border transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <RotateCcw size={13} />
            <span>Use original numbers</span>
          </button>
        )}
      </div>
    ) : undefined;

  // Shared Question Prompt Block
  const questionBlock = (
    <QuestionPromptPanel
      question={question}
      isLandscape={isLandscape}
      questionFontScale={settings.questionFontScale}
      selectedChoiceId={selectedChoiceId}
      showImmediateFeedback={mode === 'practice'}
      badge={practiceBadge}
      footerSlot={practiceFooterSlot}
    />
  );

  // Shared Vertical Stack of Large, Clean Answer Choices
  const choicesStack = (
    <QuestionChoicesStack
      question={question}
      isLandscape={isLandscape}
      selectedChoiceId={selectedChoiceId}
      showImmediateFeedback={mode === 'practice'}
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
  );

  const homeIdx = headerIndexOf('home');
  const modeIdx = headerIndexOf('mode');
  const varyIdx = headerIndexOf('vary');
  const speakIdx = headerIndexOf('speak');
  const themeIdx = headerIndexOf('theme');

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
            data-focused={zone === 'header' && headerIdx === homeIdx}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(homeIdx);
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
            <span>Home</span>
          </button>

          <div className="hidden md:block truncate">
            <div
              className="text-sm font-bold truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {test.title}
            </div>
          </div>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isVaryingNumbers}
            data-focused={zone === 'header' && headerIdx === modeIdx}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(modeIdx);
            }}
            onClick={handleToggleMode}
            className="tv-focusable h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
            style={{
              backgroundColor:
                mode === 'practice' ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor:
                mode === 'practice' ? 'var(--accent-soft-border)' : 'var(--border-subtle)',
              color: mode === 'practice' ? 'var(--accent-ink)' : 'var(--text-primary)',
            }}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor:
                  mode === 'practice' ? 'var(--accent)' : 'var(--text-muted)',
              }}
            />
            <span>{mode === 'practice' ? 'Practice' : 'Test'}</span>
          </button>

          {mode === 'practice' && (
            <button
              type="button"
              disabled={isVaryingNumbers}
              data-focused={zone === 'header' && headerIdx === varyIdx}
              onMouseEnter={() => {
                setZone('header');
                setHeaderIdx(varyIdx);
              }}
              onClick={() => void handleChangeNumbers()}
              aria-label="Change numbers and shuffle answer choices for practice"
              className="tv-focusable h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-70"
              style={{
                backgroundColor: practiceSession?.numbersChanged
                  ? 'var(--accent)'
                  : 'var(--bg-surface)',
                borderColor: practiceSession?.numbersChanged
                  ? 'var(--accent)'
                  : 'var(--border-subtle)',
                color: practiceSession?.numbersChanged ? '#ffffff' : 'var(--text-primary)',
              }}
            >
              {isVaryingNumbers ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <RefreshCw size={15} />
              )}
              <span>{isVaryingNumbers ? 'New Numbers…' : 'Change Numbers'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={isVaryingNumbers}
            data-focused={zone === 'header' && headerIdx === speakIdx}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(speakIdx);
            }}
            onClick={handleToggleSpeak}
            aria-label={isSpeaking ? 'Stop reading aloud' : 'Read question aloud'}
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
            data-focused={zone === 'header' && headerIdx === themeIdx}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(themeIdx);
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

        {/* Hairline Progress Track across bottom of header — only shown once started */}
        {answeredCount > 0 && (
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
        )}
      </header>

      {/* Main Responsive Stage */}
      <main className="flex-1 min-h-0 w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-4 sm:py-7 relative">
        {isVaryingNumbers && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center p-6"
            style={{ backgroundColor: 'rgba(15, 14, 19, 0.28)', backdropFilter: 'blur(3px)' }}
            aria-live="polite"
          >
            <div
              className="rounded-2xl border px-7 py-6 flex flex-col items-center gap-3 text-center max-w-sm"
              style={{
                backgroundColor: 'var(--bg-modal)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-modal)',
              }}
            >
              <Loader2 size={28} className="animate-spin" style={{ color: 'var(--accent)' }} />
              <div className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Creating fresh practice numbers…
              </div>
              <div className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Picking new numbers and mixing up the answer choices so every question feels new.
              </div>
            </div>
          </div>
        )}

        {isLandscape ? (
          /* LANDSCAPE: Question & Navigation on Left, Choices stacked vertically on Right */
          <div className="test-stage test-stage--landscape">
            <section
              className="flex flex-col justify-between min-h-0 rounded-3xl border p-6 lg:p-9"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {questionBlock}
              <div className="pt-5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                {navBar}
              </div>
            </section>

            <section className="min-h-0 flex flex-col justify-center">
              {choicesStack}
            </section>
          </div>
        ) : (
          /* PORTRAIT: Question on Top, Choices stacked vertically below, Navigation below Choices */
          <div className="test-stage test-stage--portrait">
            <section
              className="rounded-2xl border px-5 py-5 sm:px-7 sm:py-6"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {questionBlock}
            </section>

            <section className="min-h-0 flex flex-col justify-center">
              {choicesStack}
            </section>

            <section>{navBar}</section>
          </div>
        )}
      </main>

      {/* Question Overview Jump Modal */}
      <QuestionOverviewModal
        isOpen={showOverview}
        questions={activeQuestions}
        currentIndex={currentIndex}
        answers={answers}
        mode={mode}
        onSelectQuestion={(idx) => {
          setShowOverview(false);
          goToQuestion(idx, 'choices');
        }}
        onFinishTest={handleFinish}
        onClose={() => setShowOverview(false)}
      />
    </div>
  );
};
