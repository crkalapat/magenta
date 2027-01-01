import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  RotateCcw,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Eye,
  Shuffle,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import type { ChoiceId, Question, TestDocument, TestMode } from '../../shared/types';
import { MathText } from './MathText';

interface TestResultsViewProps {
  test: TestDocument;
  questions: Question[];
  mode: TestMode;
  numbersChanged?: boolean;
  isVaryingNumbers?: boolean;
  answers: Record<string, ChoiceId>;
  onReviewQuestion: (index: number) => void;
  onRetake: () => void;
  onRetakeWithNewNumbers?: () => void;
  onExitHome: () => void;
}

type ResultZone = 'actions' | 'list';

export const TestResultsView: React.FC<TestResultsViewProps> = ({
  test,
  questions,
  mode,
  numbersChanged = false,
  isVaryingNumbers = false,
  answers,
  onReviewQuestion,
  onRetake,
  onRetakeWithNewNumbers,
  onExitHome,
}) => {
  const isPractice = mode === 'practice' && Boolean(onRetakeWithNewNumbers);
  const actionCount = isPractice ? 4 : 3;

  const [zone, setZone] = useState<ResultZone>('actions');
  const [actionIdx, setActionIdx] = useState(0);
  const [listIdx, setListIdx] = useState(0);

  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const total = questions.length;
  let correct = 0;
  let incorrect = 0;
  let skipped = 0;

  for (const q of questions) {
    const picked = answers[q.id];
    if (!picked) skipped++;
    else if (picked === q.correctChoiceId) correct++;
    else incorrect++;
  }

  const percent = total > 0 ? Math.round((correct / total) * 100) : 0;

  useEffect(() => {
    setActionIdx((prev) => Math.min(prev, actionCount - 1));
  }, [actionCount]);

  useEffect(() => {
    if (zone === 'list') {
      rowRefs.current[listIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [zone, listIdx]);

  // 4-arrow + Enter spatial navigation
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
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

      if (zone === 'actions') {
        if (e.key === 'ArrowLeft') setActionIdx((i) => Math.max(0, i - 1));
        else if (e.key === 'ArrowRight') setActionIdx((i) => Math.min(actionCount - 1, i + 1));
        else if (e.key === 'ArrowDown' && total > 0) setZone('list');
        else if (e.key === 'Enter') {
          if (isPractice) {
            if (actionIdx === 0 && !isVaryingNumbers) onRetakeWithNewNumbers?.();
            else if (actionIdx === 1) onRetake();
            else if (actionIdx === 2) onReviewQuestion(0);
            else if (actionIdx === 3) onExitHome();
          } else {
            if (actionIdx === 0) onRetake();
            else if (actionIdx === 1) onReviewQuestion(0);
            else onExitHome();
          }
        }
        return;
      }

      // zone === 'list'
      if (e.key === 'ArrowUp') {
        if (listIdx > 0) setListIdx((i) => i - 1);
        else setZone('actions');
      } else if (e.key === 'ArrowDown') {
        setListIdx((i) => Math.min(total - 1, i + 1));
      } else if (e.key === 'Enter') {
        onReviewQuestion(listIdx);
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    zone,
    actionIdx,
    actionCount,
    isPractice,
    isVaryingNumbers,
    listIdx,
    total,
    onRetake,
    onRetakeWithNewNumbers,
    onReviewQuestion,
    onExitHome,
  ]);

  return (
    <div className="min-h-full flex flex-col">
      <div className="max-w-4xl w-full mx-auto px-5 sm:px-8 py-8 sm:py-12 space-y-8">
        {/* Score Summary Card */}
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
              {mode === 'practice' && (
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-ink)',
                    }}
                  >
                    <Shuffle size={12} />
                    {numbersChanged ? 'Practice · New Numbers' : 'Practice · Shuffled Choices'}
                  </span>
                </div>
              )}
              <h1
                className="text-2xl sm:text-3xl font-bold"
                style={{ color: 'var(--text-primary)' }}
              >
                {test.title}
              </h1>
              <div className="flex flex-wrap items-center gap-4 mt-4 text-sm font-semibold">
                <span
                  className="inline-flex items-center gap-1.5"
                  style={{ color: 'var(--correct)' }}
                >
                  <CheckCircle2 size={17} />
                  {correct} Correct
                </span>
                <span
                  className="inline-flex items-center gap-1.5"
                  style={{ color: 'var(--wrong)' }}
                >
                  <XCircle size={17} />
                  {incorrect} Incorrect
                </span>
                {skipped > 0 && (
                  <span
                    className="inline-flex items-center gap-1.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <MinusCircle size={17} />
                    {skipped} Skipped
                  </span>
                )}
              </div>
            </div>

            <div className="sm:text-right">
              <div
                className="text-5xl sm:text-6xl font-extrabold tracking-tight leading-none"
                style={{
                  color: percent >= 70 ? 'var(--correct)' : 'var(--accent)',
                }}
              >
                {percent}%
              </div>
              <div
                className="text-sm font-medium mt-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                {correct} of {total} points
              </div>
            </div>
          </div>

          {/* Primary TV-Navigable Actions */}
          {isPractice ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-8">
              <button
                type="button"
                disabled={isVaryingNumbers}
                data-focused={zone === 'actions' && actionIdx === 0}
                onMouseEnter={() => {
                  setZone('actions');
                  setActionIdx(0);
                }}
                onClick={() => onRetakeWithNewNumbers?.()}
                className="tv-focusable tv-focusable-primary h-13 px-4 rounded-xl font-semibold text-sm sm:text-base text-white inline-flex items-center justify-center gap-2 border-2 border-transparent disabled:opacity-70"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {isVaryingNumbers ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <RefreshCw size={18} />
                )}
                <span>{isVaryingNumbers ? 'Creating…' : 'New Numbers'}</span>
              </button>

              <button
                type="button"
                data-focused={zone === 'actions' && actionIdx === 1}
                onMouseEnter={() => {
                  setZone('actions');
                  setActionIdx(1);
                }}
                onClick={onRetake}
                className="tv-focusable h-13 px-4 rounded-xl font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2 border-2"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent-soft-border)',
                  color: 'var(--accent-ink)',
                }}
              >
                <Shuffle size={18} />
                <span>Shuffle Again</span>
              </button>

              <button
                type="button"
                data-focused={zone === 'actions' && actionIdx === 2}
                onMouseEnter={() => {
                  setZone('actions');
                  setActionIdx(2);
                }}
                onClick={() => onReviewQuestion(0)}
                className="tv-focusable h-13 px-4 rounded-xl font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2 border-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Eye size={18} />
                <span>Review</span>
              </button>

              <button
                type="button"
                data-focused={zone === 'actions' && actionIdx === 3}
                onMouseEnter={() => {
                  setZone('actions');
                  setActionIdx(3);
                }}
                onClick={onExitHome}
                className="tv-focusable h-13 px-4 rounded-xl font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2 border-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <ArrowLeft size={18} />
                <span>Home</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-8">
              <button
                type="button"
                data-focused={zone === 'actions' && actionIdx === 0}
                onMouseEnter={() => {
                  setZone('actions');
                  setActionIdx(0);
                }}
                onClick={onRetake}
                className="tv-focusable tv-focusable-primary h-13 px-5 rounded-xl font-semibold text-base text-white inline-flex items-center justify-center gap-2 border-2 border-transparent"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <RotateCcw size={18} />
                <span>Retake Test</span>
              </button>

              <button
                type="button"
                data-focused={zone === 'actions' && actionIdx === 1}
                onMouseEnter={() => {
                  setZone('actions');
                  setActionIdx(1);
                }}
                onClick={() => onReviewQuestion(0)}
                className="tv-focusable h-13 px-5 rounded-xl font-semibold text-base inline-flex items-center justify-center gap-2 border-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Eye size={18} />
                <span>Review Questions</span>
              </button>

              <button
                type="button"
                data-focused={zone === 'actions' && actionIdx === 2}
                onMouseEnter={() => {
                  setZone('actions');
                  setActionIdx(2);
                }}
                onClick={onExitHome}
                className="tv-focusable h-13 px-5 rounded-xl font-semibold text-base inline-flex items-center justify-center gap-2 border-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <ArrowLeft size={18} />
                <span>Back to Home</span>
              </button>
            </div>
          )}
        </section>

        {/* Detailed Question Breakdown */}
        <section className="space-y-3">
          <div className="px-1">
            <h2
              className="text-sm font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              Review
            </h2>
          </div>

          <div className="space-y-2.5">
            {questions.map((q, idx) => {
              const picked = answers[q.id];
              const isCorrect = picked === q.correctChoiceId;
              const pickedChoice = q.choices.find((c) => c.id === picked);
              const correctChoice = q.choices.find((c) => c.id === q.correctChoiceId);
              const isFocused = zone === 'list' && listIdx === idx;

              return (
                <button
                  key={q.id}
                  ref={(el) => {
                    rowRefs.current[idx] = el;
                  }}
                  type="button"
                  data-focused={isFocused}
                  onMouseEnter={() => {
                    setZone('list');
                    setListIdx(idx);
                  }}
                  onClick={() => onReviewQuestion(idx)}
                  className="tv-focusable w-full text-left rounded-2xl border p-4 sm:p-5 flex items-start gap-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="pt-0.5 shrink-0">
                    {!picked ? (
                      <MinusCircle size={20} style={{ color: 'var(--text-muted)' }} />
                    ) : isCorrect ? (
                      <CheckCircle2 size={20} style={{ color: 'var(--correct)' }} />
                    ) : (
                      <XCircle size={20} style={{ color: 'var(--wrong)' }} />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span style={{ color: 'var(--text-muted)' }}>
                        {q.label || `Question ${idx + 1}`}
                      </span>
                    </div>

                    <div
                      className="text-base font-medium leading-snug"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <MathText text={q.prompt} />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1 text-sm">
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Your answer:{' '}
                        <strong
                          style={{
                            color: !picked
                              ? 'var(--text-muted)'
                              : isCorrect
                                ? 'var(--correct)'
                                : 'var(--wrong)',
                          }}
                        >
                          {pickedChoice ? (
                            <>
                              {pickedChoice.id}. <MathText text={pickedChoice.text} />
                            </>
                          ) : (
                            'Skipped'
                          )}
                        </strong>
                      </span>

                      {!isCorrect && correctChoice && (
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Correct:{' '}
                          <strong style={{ color: 'var(--correct)' }}>
                            {correctChoice.id}. <MathText text={correctChoice.text} />
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
