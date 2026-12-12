import React, { useEffect, useRef, useState } from 'react';
import { X, Flag } from 'lucide-react';
import type { ChoiceId, Question, TestMode } from '../../shared/types';

interface QuestionOverviewModalProps {
  isOpen: boolean;
  questions: Question[];
  currentIndex: number;
  answers: Record<string, ChoiceId>;
  mode: TestMode;
  onSelectQuestion: (index: number) => void;
  onFinishTest: () => void;
  onClose: () => void;
}

type ModalZone = 'actions' | 'grid';

export const QuestionOverviewModal: React.FC<QuestionOverviewModalProps> = ({
  isOpen,
  questions,
  currentIndex,
  answers,
  mode,
  onSelectQuestion,
  onFinishTest,
  onClose,
}) => {
  const [zone, setZone] = useState<ModalZone>('grid');
  const [gridIdx, setGridIdx] = useState(currentIndex);
  const [actionIdx, setActionIdx] = useState(0); // 0 = Finish, 1 = Close
  const [cols, setCols] = useState(7);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (isOpen) {
      setZone('grid');
      setGridIdx(currentIndex);
    }
  }, [isOpen, currentIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const el = gridRef.current;
    if (!el) return;
    const measure = () => {
      const count = window
        .getComputedStyle(el)
        .gridTemplateColumns.split(' ')
        .filter(Boolean).length;
      if (count >= 1) setCols(count);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || zone !== 'grid') return;
    cellRefs.current[gridIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [isOpen, zone, gridIdx]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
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

      if (zone === 'actions') {
        if (e.key === 'ArrowLeft') setActionIdx(0);
        else if (e.key === 'ArrowRight') setActionIdx(1);
        else if (e.key === 'ArrowDown') setZone('grid');
        else if (e.key === 'Enter') {
          if (actionIdx === 0) onFinishTest();
          else onClose();
        }
        return;
      }

      // zone === 'grid'
      const total = questions.length;
      if (e.key === 'ArrowLeft') {
        setGridIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight') {
        setGridIdx((i) => Math.min(total - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        if (gridIdx - cols >= 0) {
          setGridIdx(gridIdx - cols);
        } else {
          setZone('actions');
        }
      } else if (e.key === 'ArrowDown') {
        if (gridIdx + cols < total) {
          setGridIdx(gridIdx + cols);
        } else if (Math.floor(gridIdx / cols) < Math.floor((total - 1) / cols)) {
          setGridIdx(total - 1);
        }
      } else if (e.key === 'Enter') {
        onSelectQuestion(gridIdx);
      }
    };

    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [
    isOpen,
    zone,
    gridIdx,
    actionIdx,
    cols,
    questions.length,
    onSelectQuestion,
    onFinishTest,
    onClose,
  ]);

  if (!isOpen) return null;

  const answeredCount = Object.keys(answers).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(15, 14, 19, 0.56)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Jump to question"
        className="w-full max-w-2xl max-h-[84vh] rounded-2xl border flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-modal)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Row */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Questions
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {answeredCount} / {questions.length}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-focused={zone === 'actions' && actionIdx === 0}
              onMouseEnter={() => {
                setZone('actions');
                setActionIdx(0);
              }}
              onClick={onFinishTest}
              className="tv-focusable tv-focusable-primary inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold text-white border border-transparent"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Flag size={15} />
              <span>Finish</span>
            </button>

            <button
              type="button"
              data-focused={zone === 'actions' && actionIdx === 1}
              onMouseEnter={() => {
                setZone('actions');
                setActionIdx(1);
              }}
              onClick={onClose}
              aria-label="Close overview"
              className="tv-focusable w-10 h-10 rounded-xl border flex items-center justify-center"
              style={{
                backgroundColor: 'var(--bg-surface-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Question Grid */}
        <div className="p-6 overflow-y-auto flex-1">
          <div
            ref={gridRef}
            className="grid grid-cols-5 sm:grid-cols-7 gap-2.5"
          >
            {questions.map((q, idx) => {
              const picked = answers[q.id];
              const isCurrent = idx === currentIndex;
              const isFocused = zone === 'grid' && gridIdx === idx;
              const isCorrect = picked && picked === q.correctChoiceId;

              let bg = 'var(--bg-canvas)';
              let border = 'var(--border-subtle)';
              let color = 'var(--text-primary)';

              if (picked) {
                if (mode === 'practice') {
                  bg = isCorrect ? 'var(--correct-bg)' : 'var(--wrong-bg)';
                  border = isCorrect ? 'var(--correct-border)' : 'var(--wrong-border)';
                  color = isCorrect ? 'var(--correct)' : 'var(--wrong)';
                } else {
                  bg = 'var(--accent-soft)';
                  border = 'var(--accent-soft-border)';
                  color = 'var(--accent-ink)';
                }
              }

              return (
                <button
                  key={q.id}
                  ref={(el) => {
                    cellRefs.current[idx] = el;
                  }}
                  type="button"
                  data-focused={isFocused}
                  onMouseEnter={() => {
                    setZone('grid');
                    setGridIdx(idx);
                  }}
                  onClick={() => onSelectQuestion(idx)}
                  className="tv-focusable h-12 rounded-xl border-2 font-bold text-base flex flex-col items-center justify-center relative"
                  style={{
                    backgroundColor: bg,
                    borderColor: isCurrent ? 'var(--accent)' : border,
                    color,
                  }}
                >
                  <span>{idx + 1}</span>
                  {isCurrent && (
                    <span
                      className="w-1.5 h-1.5 rounded-full absolute bottom-1"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
