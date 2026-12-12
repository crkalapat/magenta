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
  Check,
  X,
  Flag,
} from 'lucide-react';
import type {
  AppSettings,
  ChoiceId,
  Question,
  TestDocument,
  TestMode,
  TestProgress,
} from '../../shared/types';
import { MathText, mathToSpeechText } from './MathText';
import { QuestionOverviewModal } from './QuestionOverviewModal';
import { TestResultsView } from './TestResultsView';

interface TestModeViewProps {
  test: TestDocument;
  initialMode: TestMode;
  settings: AppSettings;
  onUpdateProgress: (progress: TestProgress) => void;
  onToggleTheme: () => void;
  onExitHome: () => void;
}

type FocusZone = 'header' | 'choices' | 'nav';
type HeaderItem = 'home' | 'mode' | 'speak' | 'theme';
type NavItem = 'prev' | 'overview' | 'next';

const HEADER_ITEMS: HeaderItem[] = ['home', 'mode', 'speak', 'theme'];
const NAV_ITEMS: NavItem[] = ['prev', 'overview', 'next'];

function useIsLandscape(): boolean {
  const getLandscape = () =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 820 && window.innerWidth >= window.innerHeight
      : true;

  const [isLandscape, setIsLandscape] = useState(getLandscape);

  useEffect(() => {
    const onResize = () => setIsLandscape(getLandscape());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isLandscape;
}

function getChoiceTextSizeClass(choices: Question['choices'], isLandscape: boolean): string {
  const maxLen = Math.max(...choices.map((c) => c.text.replace(/\$|\\dfrac|\\frac|\\times|\\div/g, '').length));
  if (isLandscape) {
    if (maxLen <= 14) return 'text-[clamp(1.75rem,3.3vw,3.15rem)] leading-[1.15]';
    if (maxLen <= 32) return 'text-[clamp(1.45rem,2.4vw,2.35rem)] leading-[1.2]';
    if (maxLen <= 75) return 'text-[clamp(1.18rem,1.75vw,1.65rem)] leading-[1.3]';
    return 'text-[clamp(1rem,1.35vw,1.3rem)] leading-[1.38]';
  } else {
    if (maxLen <= 14) return 'text-[clamp(1.55rem,5.2vw,2.55rem)] leading-[1.15]';
    if (maxLen <= 32) return 'text-[clamp(1.3rem,4.1vw,2rem)] leading-[1.22]';
    if (maxLen <= 75) return 'text-[clamp(1.08rem,3.2vw,1.45rem)] leading-[1.32]';
    return 'text-[clamp(0.95rem,2.7vw,1.22rem)] leading-[1.38]';
  }
}

function getPromptTypography(
  prompt: string,
  isLandscape: boolean
): { fontSize: string; lineHeight: number } {
  const cleanLen = prompt.replace(/\$|\\dfrac|\\frac|\\times|\\div|\\text|\\quad|\\underline|\\hspace\{[^}]*\}/g, '').length;
  const lineCount = prompt.split('\n').length;

  if (isLandscape) {
    if (cleanLen <= 28 && lineCount <= 2) {
      return { fontSize: 'clamp(2rem, 3.6vw, 3.35rem)', lineHeight: 1.25 };
    }
    if (cleanLen <= 95 && lineCount <= 3) {
      return { fontSize: 'clamp(1.45rem, 2.35vw, 2.2rem)', lineHeight: 1.38 };
    }
    return { fontSize: 'clamp(1.2rem, 1.85vw, 1.72rem)', lineHeight: 1.45 };
  } else {
    if (cleanLen <= 28 && lineCount <= 2) {
      return { fontSize: 'clamp(1.7rem, 5.4vw, 2.65rem)', lineHeight: 1.25 };
    }
    if (cleanLen <= 95 && lineCount <= 3) {
      return { fontSize: 'clamp(1.25rem, 3.8vw, 1.8rem)', lineHeight: 1.38 };
    }
    return { fontSize: 'clamp(1.06rem, 3.1vw, 1.42rem)', lineHeight: 1.42 };
  }
}

export const TestModeView: React.FC<TestModeViewProps> = ({
  test,
  initialMode,
  settings,
  onUpdateProgress,
  onToggleTheme,
  onExitHome,
}) => {
  const isLandscape = useIsLandscape();

  const [currentIndex, setCurrentIndex] = useState<number>(() => {
    const saved = test.progress?.currentIndex ?? 0;
    return Math.min(Math.max(0, saved), Math.max(0, test.questions.length - 1));
  });
  const [mode, setMode] = useState<TestMode>(test.progress?.mode ?? initialMode);
  const [answers, setAnswers] = useState<Record<string, ChoiceId>>(
    () => test.progress?.answers ?? {}
  );
  const [showOverview, setShowOverview] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Smart-TV 2D focus state
  const [zone, setZone] = useState<FocusZone>('choices');
  const [choiceIdx, setChoiceIdx] = useState(0);
  const [headerIdx, setHeaderIdx] = useState(0);
  const [navIdx, setNavIdx] = useState<number>(2); // 0=prev, 1=overview, 2=next

  const lastChoiceIdxRef = useRef(0);
  const question = test.questions[currentIndex];
  const totalQuestions = test.questions.length;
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

  // Persist progress whenever answers, index, or mode changes
  const bestScoreRef = useRef(test.progress?.bestScore);
  const persistProgress = useCallback(
    (nextIndex: number, nextMode: TestMode, nextAnswers: Record<string, ChoiceId>, markComplete?: boolean) => {
      let bestScore = bestScoreRef.current;
      let lastScore = test.progress?.lastScore;
      let completedAt = test.progress?.completedAt;

      if (markComplete) {
        let correct = 0;
        for (const q of test.questions) {
          if (nextAnswers[q.id] === q.correctChoiceId) correct++;
        }
        lastScore = { correct, total: test.questions.length };
        completedAt = Date.now();
        if (
          !bestScore ||
          correct / Math.max(1, test.questions.length) >=
            bestScore.correct / Math.max(1, bestScore.total)
        ) {
          bestScore = lastScore;
          bestScoreRef.current = bestScore;
        }
      }

      onUpdateProgress({
        currentIndex: nextIndex,
        mode: nextMode,
        answers: nextAnswers,
        completedAt,
        lastScore,
        bestScore,
      });
    },
    [onUpdateProgress, test.progress?.completedAt, test.progress?.lastScore, test.questions]
  );

  // Speech synthesis helper
  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakCurrentQuestion = useCallback(() => {
    if (!question || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();

    const parts = [
      question.label ? `${question.label}.` : `Question ${currentIndex + 1}.`,
      mathToSpeechText(question.prompt),
      ...question.choices.map((c) => `Choice ${c.id}: ${mathToSpeechText(c.text)}.`),
    ];

    const utterance = new SpeechSynthesisUtterance(parts.join(' '));
    utterance.rate = 0.96;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }, [question, currentIndex]);

  // Auto read-aloud when enabled in settings
  useEffect(() => {
    if (settings.readAloud && !showOverview && !showResults) {
      speakCurrentQuestion();
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [currentIndex, settings.readAloud, showOverview, showResults, speakCurrentQuestion]);

  const handleToggleSpeak = useCallback(() => {
    if (isSpeaking) stopSpeaking();
    else speakCurrentQuestion();
  }, [isSpeaking, stopSpeaking, speakCurrentQuestion]);

  const handleSelectChoice = useCallback(
    (choiceId: ChoiceId) => {
      if (!question) return;
      const nextAnswers = { ...answers, [question.id]: choiceId };
      setAnswers(nextAnswers);
      persistProgress(currentIndex, mode, nextAnswers);
    },
    [question, answers, currentIndex, mode, persistProgress]
  );

  const goToQuestion = useCallback(
    (nextIndex: number, focusTarget: FocusZone = 'choices') => {
      const clamped = Math.min(Math.max(0, nextIndex), totalQuestions - 1);
      stopSpeaking();
      setCurrentIndex(clamped);
      setChoiceIdx(0);
      setZone(focusTarget);
      persistProgress(clamped, mode, answers);
    },
    [totalQuestions, stopSpeaking, persistProgress, mode, answers]
  );

  const handlePrev = useCallback(() => {
    if (!isFirst) {
      goToQuestion(currentIndex - 1, 'choices');
    }
  }, [isFirst, currentIndex, goToQuestion]);

  const handleFinish = useCallback(() => {
    stopSpeaking();
    setShowOverview(false);
    persistProgress(currentIndex, mode, answers, true);
    setShowResults(true);
  }, [stopSpeaking, persistProgress, currentIndex, mode, answers]);

  const handleNextOrFinish = useCallback(() => {
    if (isLast) {
      handleFinish();
    } else {
      goToQuestion(currentIndex + 1, 'choices');
    }
  }, [isLast, handleFinish, goToQuestion, currentIndex]);

  const handleToggleMode = useCallback(() => {
    const nextMode: TestMode = mode === 'test' ? 'practice' : 'test';
    setMode(nextMode);
    persistProgress(currentIndex, nextMode, answers);
  }, [mode, currentIndex, answers, persistProgress]);

  const handleRetake = useCallback(() => {
    setAnswers({});
    setCurrentIndex(0);
    setChoiceIdx(0);
    setZone('choices');
    setShowResults(false);
    persistProgress(0, mode, {});
  }, [mode, persistProgress]);

  const handleExit = useCallback(() => {
    stopSpeaking();
    onExitHome();
  }, [stopSpeaking, onExitHome]);

  // Core Smart-TV 4-Arrow + Enter Keyboard Controller
  useEffect(() => {
    if (showOverview || showResults || !question) return;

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
          setHeaderIdx((i) => Math.min(HEADER_ITEMS.length - 1, i + 1));
        } else if (e.key === 'ArrowDown') {
          if (isLandscape && headerIdx === 0) {
            setZone('nav');
            setNavIdx(isFirst ? 2 : 0);
          } else {
            setZone('choices');
            setChoiceIdx(0);
          }
        } else if (e.key === 'Enter') {
          const item = HEADER_ITEMS[headerIdx];
          if (item === 'home') handleExit();
          else if (item === 'mode') handleToggleMode();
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
            // Portrait: bottom nav is directly below choices
            setZone('nav');
            setNavIdx(selectedChoiceId ? 2 : isFirst ? 2 : 0);
          }
        } else if (e.key === 'ArrowLeft') {
          if (isLandscape) {
            // Landscape: left pane holds the question & navigation controls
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
            // Landscape: pressing Right from Next smoothly crosses into the Right Pane choices
            setZone('choices');
            setChoiceIdx(Math.min(lastChoiceIdxRef.current, choiceCount - 1));
          }
        } else if (e.key === 'ArrowUp') {
          if (isLandscape) {
            setZone('header');
            setHeaderIdx(0);
          } else {
            // Portrait: choices are directly above nav bar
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
    zone,
    choiceIdx,
    headerIdx,
    navIdx,
    isLandscape,
    isFirst,
    selectedChoiceId,
    handleExit,
    handleToggleMode,
    handleToggleSpeak,
    onToggleTheme,
    handleSelectChoice,
    handlePrev,
    handleNextOrFinish,
  ]);

  const choiceTextClass = useMemo(
    () => (question ? getChoiceTextSizeClass(question.choices, isLandscape) : ''),
    [question, isLandscape]
  );

  const promptTypography = useMemo(
    () =>
      question
        ? getPromptTypography(question.prompt, isLandscape)
        : { fontSize: '1.5rem', lineHeight: 1.38 },
    [question, isLandscape]
  );

  if (showResults) {
    return (
      <TestResultsView
        test={test}
        answers={answers}
        onReviewQuestion={(idx) => {
          setShowResults(false);
          goToQuestion(idx, 'choices');
        }}
        onRetake={handleRetake}
        onExitHome={handleExit}
      />
    );
  }

  if (!question) return null;

  const answeredCount = Object.keys(answers).length;
  const progressPct = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;
  const showPracticeFeedback = mode === 'practice' && Boolean(selectedChoiceId);
  const isPickedCorrect = selectedChoiceId === question.correctChoiceId;

  // Shared Navigation Controls Bar (placed at bottom in Portrait, bottom of left pane in Landscape)
  const navBar = (
    <div
      className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 sm:gap-3 shrink-0"
      aria-label="Question navigation"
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
        data-focused={zone === 'nav' && navIdx === 2}
        onMouseEnter={() => {
          setZone('nav');
          setNavIdx(2);
        }}
        onClick={handleNextOrFinish}
        className={`tv-focusable ${
          selectedChoiceId || isLast ? 'tv-focusable-primary' : ''
        } h-14 sm:h-15 px-4 sm:px-5 rounded-2xl border-2 font-semibold text-base sm:text-lg inline-flex items-center justify-center gap-2`}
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

  // Shared Question Prompt Block
  const questionBlock = (
    <div
      className={`flex flex-col ${
        isLandscape
          ? 'justify-center flex-1 py-4 px-2 sm:px-4 overflow-y-auto'
          : 'items-center text-center py-2 px-1 max-h-[34vh] overflow-y-auto'
      }`}
    >
      {question.label && (
        <div
          className={`text-xs sm:text-sm font-bold uppercase tracking-widest mb-3 ${
            isLandscape ? '' : 'mx-auto'
          }`}
          style={{ color: 'var(--accent)' }}
        >
          {question.label}
        </div>
      )}

      <div
        className="font-semibold"
        style={{
          color: 'var(--text-primary)',
          fontSize: `calc(${promptTypography.fontSize} * ${settings.questionFontScale})`,
          lineHeight: promptTypography.lineHeight,
        }}
      >
        <MathText text={question.prompt} />
      </div>

      {/* Practice Mode instant feedback callout */}
      {showPracticeFeedback && (
        <div
          className={`mt-5 rounded-xl border px-4 py-3 text-sm sm:text-base font-medium flex items-start gap-2.5 ${
            isLandscape ? 'max-w-xl' : 'max-w-2xl text-left'
          }`}
          style={{
            backgroundColor: isPickedCorrect ? 'var(--correct-bg)' : 'var(--wrong-bg)',
            borderColor: isPickedCorrect ? 'var(--correct-border)' : 'var(--wrong-border)',
            color: isPickedCorrect ? 'var(--correct)' : 'var(--wrong)',
          }}
        >
          {isPickedCorrect ? (
            <Check size={19} className="shrink-0 mt-0.5" strokeWidth={2.6} />
          ) : (
            <X size={19} className="shrink-0 mt-0.5" strokeWidth={2.6} />
          )}
          <div>
            <span className="font-bold">
              {isPickedCorrect
                ? 'Correct.'
                : `Not quite — the correct answer is ${question.correctChoiceId}.`}
            </span>{' '}
            {question.explanation && (
              <span className="opacity-90">{question.explanation}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );

  // Shared Vertical Stack of Large, Clean Answer Choices
  const choicesStack = (
    <div
      className="flex flex-col min-h-0 h-full justify-center gap-3 sm:gap-4"
      role="radiogroup"
      aria-label="Answer choices"
    >
      {question.choices.map((choice, idx) => {
        const isFocused = zone === 'choices' && choiceIdx === idx;
        const isSelected = selectedChoiceId === choice.id;
        const isCorrectChoice = choice.id === question.correctChoiceId;

        let cardBg = 'var(--bg-card)';
        let cardBorder = 'var(--border-subtle)';
        let badgeBg = 'var(--bg-surface-subtle)';
        let badgeColor = 'var(--text-primary)';
        let statusIcon: React.ReactNode = null;

        if (showPracticeFeedback) {
          if (isCorrectChoice) {
            cardBg = 'var(--correct-bg)';
            cardBorder = 'var(--correct-border)';
            badgeBg = 'var(--correct)';
            badgeColor = '#ffffff';
            statusIcon = (
              <span
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--correct)', color: '#ffffff' }}
                aria-label="Correct answer"
              >
                <Check size={20} strokeWidth={2.8} />
              </span>
            );
          } else if (isSelected && !isCorrectChoice) {
            cardBg = 'var(--wrong-bg)';
            cardBorder = 'var(--wrong-border)';
            badgeBg = 'var(--wrong)';
            badgeColor = '#ffffff';
            statusIcon = (
              <span
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--wrong)', color: '#ffffff' }}
                aria-label="Incorrect selection"
              >
                <X size={20} strokeWidth={2.8} />
              </span>
            );
          }
        } else if (isSelected) {
          cardBg = 'var(--accent-soft)';
          cardBorder = 'var(--accent)';
          badgeBg = 'var(--accent)';
          badgeColor = '#ffffff';
        }

        const isTinted =
          (showPracticeFeedback && (isCorrectChoice || isSelected)) ||
          (!showPracticeFeedback && isSelected);

        return (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            data-focused={isFocused}
            data-tinted={isTinted || undefined}
            onMouseEnter={() => {
              setZone('choices');
              setChoiceIdx(idx);
            }}
            onClick={() => {
              setZone('choices');
              setChoiceIdx(idx);
              handleSelectChoice(choice.id);
            }}
            className="tv-focusable tv-focusable-choice flex-1 min-h-[72px] max-h-[210px] w-full rounded-2xl border-2 px-5 sm:px-7 py-3.5 sm:py-5 flex items-center gap-4 sm:gap-6 text-left"
            style={{
              backgroundColor: cardBg,
              borderColor: cardBorder,
              boxShadow: 'var(--shadow-card)',
            }}
          >
            {/* Clear Letter Badge */}
            <span
              className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl font-extrabold text-lg sm:text-2xl flex items-center justify-center shrink-0 transition-colors"
              style={{
                backgroundColor: badgeBg,
                color: badgeColor,
              }}
            >
              {choice.id}
            </span>

            {/* Centered Large Choice Text */}
            <span
              className={`flex-1 text-center font-semibold px-1 ${choiceTextClass}`}
              style={{ color: 'var(--text-primary)' }}
            >
              <MathText text={choice.text} />
            </span>

            {/* Right-side balanced spacer or check/x badge */}
            <span className="w-9 sm:w-12 flex items-center justify-end shrink-0">
              {statusIcon}
            </span>
          </button>
        );
      })}
    </div>
  );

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
            data-focused={zone === 'header' && headerIdx === 1}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(1);
            }}
            onClick={handleToggleMode}
            className="tv-focusable h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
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

          <button
            type="button"
            data-focused={zone === 'header' && headerIdx === 2}
            onMouseEnter={() => {
              setZone('header');
              setHeaderIdx(2);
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
      <main className="flex-1 min-h-0 w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-4 sm:py-7">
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
        questions={test.questions}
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
