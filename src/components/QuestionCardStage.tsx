import React, { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { ChoiceId, Question } from '../../shared/types';
import { MathText } from './MathText';

export function useIsLandscape(): boolean {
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

export function getChoiceTextSizeClass(
  choices: Question['choices'],
  isLandscape: boolean
): string {
  const maxLen = Math.max(
    1,
    ...choices.map((c) => c.text.replace(/\$|\\dfrac|\\frac|\\times|\\div/g, '').length)
  );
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

export function getPromptTypography(
  prompt: string,
  isLandscape: boolean
): { fontSize: string; lineHeight: number } {
  const cleanLen = prompt.replace(
    /\$|\\dfrac|\\frac|\\times|\\div|\\text|\\quad|\\underline|\\hspace\{[^}]*\}/g,
    ''
  ).length;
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

interface QuestionPromptPanelProps {
  question: Question;
  isLandscape: boolean;
  questionFontScale: number;
  selectedChoiceId?: ChoiceId;
  showImmediateFeedback: boolean;
  /** Optional badge slot rendered above the question prompt (e.g., Spellers Method category badge) */
  badge?: React.ReactNode;
  /** Optional extra content below the prompt/feedback (e.g., Peek at Passage button) */
  footerSlot?: React.ReactNode;
}

export const QuestionPromptPanel: React.FC<QuestionPromptPanelProps> = ({
  question,
  isLandscape,
  questionFontScale,
  selectedChoiceId,
  showImmediateFeedback,
  badge,
  footerSlot,
}) => {
  const promptTypography = useMemo(
    () => getPromptTypography(question.prompt, isLandscape),
    [question.prompt, isLandscape]
  );

  const showFeedback = showImmediateFeedback && Boolean(selectedChoiceId);
  const isPickedCorrect = selectedChoiceId === question.correctChoiceId;

  return (
    <div
      className={`flex flex-col ${
        isLandscape
          ? 'justify-center flex-1 py-4 px-2 sm:px-4 overflow-y-auto'
          : 'items-center text-center py-2 px-1 max-h-[34vh] overflow-y-auto'
      }`}
    >
      {(badge || question.label) && (
        <div
          className={`flex flex-wrap items-center gap-2 mb-3 ${
            isLandscape ? '' : 'justify-center'
          }`}
        >
          {badge}
          {question.label && (
            <div
              className="text-xs sm:text-sm font-bold uppercase tracking-widest"
              style={{ color: 'var(--accent)' }}
            >
              {question.label}
            </div>
          )}
        </div>
      )}

      <div
        className="font-semibold"
        style={{
          color: 'var(--text-primary)',
          fontSize: `calc(${promptTypography.fontSize} * ${questionFontScale})`,
          lineHeight: promptTypography.lineHeight,
        }}
      >
        <MathText text={question.prompt} />
      </div>

      {showFeedback && (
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

      {footerSlot}
    </div>
  );
};

interface QuestionChoicesStackProps {
  question: Question;
  isLandscape: boolean;
  selectedChoiceId?: ChoiceId;
  showImmediateFeedback: boolean;
  isChoicesZoneFocused: boolean;
  focusedChoiceIdx: number;
  onHoverChoice: (idx: number) => void;
  onSelectChoice: (choiceId: ChoiceId, idx: number) => void;
}

export const QuestionChoicesStack: React.FC<QuestionChoicesStackProps> = ({
  question,
  isLandscape,
  selectedChoiceId,
  showImmediateFeedback,
  isChoicesZoneFocused,
  focusedChoiceIdx,
  onHoverChoice,
  onSelectChoice,
}) => {
  const choiceTextClass = useMemo(
    () => getChoiceTextSizeClass(question.choices, isLandscape),
    [question.choices, isLandscape]
  );

  const showFeedback = showImmediateFeedback && Boolean(selectedChoiceId);

  return (
    <div
      className="flex flex-col min-h-0 h-full justify-center gap-3 sm:gap-4"
      role="radiogroup"
      aria-label="Answer choices"
    >
      {question.choices.map((choice, idx) => {
        const isFocused = isChoicesZoneFocused && focusedChoiceIdx === idx;
        const isSelected = selectedChoiceId === choice.id;
        const isCorrectChoice = choice.id === question.correctChoiceId;

        let cardBg = 'var(--bg-card)';
        let cardBorder = 'var(--border-subtle)';
        let badgeBg = 'var(--bg-surface-subtle)';
        let badgeColor = 'var(--text-primary)';
        let statusIcon: React.ReactNode = null;

        if (showFeedback) {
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
          (showFeedback && (isCorrectChoice || isSelected)) ||
          (!showFeedback && isSelected);

        return (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            data-focused={isFocused}
            data-tinted={isTinted || undefined}
            onMouseEnter={() => onHoverChoice(idx)}
            onClick={() => onSelectChoice(choice.id, idx)}
            className="tv-focusable tv-focusable-choice flex-1 min-h-[72px] max-h-[210px] w-full rounded-2xl border-2 px-5 sm:px-7 py-3.5 sm:py-5 flex items-center gap-4 sm:gap-6 text-left"
            style={{
              backgroundColor: cardBg,
              borderColor: cardBorder,
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <span
              className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl font-extrabold text-lg sm:text-2xl flex items-center justify-center shrink-0 transition-colors"
              style={{
                backgroundColor: badgeBg,
                color: badgeColor,
              }}
            >
              {choice.id}
            </span>

            <span
              className={`flex-1 text-center font-semibold px-1 ${choiceTextClass}`}
              style={{ color: 'var(--text-primary)' }}
            >
              <MathText text={choice.text} />
            </span>

            <span className="w-9 sm:w-12 flex items-center justify-end shrink-0">
              {statusIcon}
            </span>
          </button>
        );
      })}
    </div>
  );
};
