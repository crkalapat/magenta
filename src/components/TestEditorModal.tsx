import React, { useEffect, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Check,
  ChevronUp,
  ChevronDown,
  RotateCcw,
} from 'lucide-react';
import type { ChoiceId, Question, TestDocument } from '../../shared/types';
import { MathText } from './MathText';

interface TestEditorModalProps {
  test: TestDocument | null;
  onSave: (updated: TestDocument) => void;
  onDelete: (testId: string) => void;
  onClose: () => void;
}

const CHOICE_IDS: ChoiceId[] = ['A', 'B', 'C'];

function relabelChoices(choices: Question['choices'], correctId: ChoiceId): {
  choices: Question['choices'];
  correctChoiceId: ChoiceId;
} {
  const oldCorrectIndex = Math.max(
    0,
    choices.findIndex((c) => c.id === correctId)
  );
  const correctRef = choices[oldCorrectIndex];
  let trimmed = choices;
  if (choices.length > 3 && correctRef) {
    const distractors = choices.filter((_, i) => i !== oldCorrectIndex).slice(0, 2);
    const keepSet = new Set([correctRef, ...distractors]);
    trimmed = choices.filter((c) => keepSet.has(c)).slice(0, 3);
  }
  const relabeled = trimmed.map((c, idx) => ({
    ...c,
    id: CHOICE_IDS[idx],
  }));
  const newCorrectIdx = correctRef ? trimmed.indexOf(correctRef) : 0;
  const nextCorrect =
    newCorrectIdx >= 0 && newCorrectIdx < relabeled.length
      ? relabeled[newCorrectIdx].id
      : relabeled[0].id;
  return { choices: relabeled, correctChoiceId: nextCorrect };
}

export const TestEditorModal: React.FC<TestEditorModalProps> = ({
  test,
  onSave,
  onDelete,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [clearProgress, setClearProgress] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!test) return;
    setTitle(test.title);
    setSubject(test.subject || '');
    setQuestions(
      test.questions.map((q) => ({
        ...q,
        choices: q.choices.map((c) => ({ ...c })),
      }))
    );
    setSelectedIdx(0);
    setClearProgress(false);
    setConfirmDelete(false);
  }, [test]);

  useEffect(() => {
    if (!test) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [test, onClose]);

  if (!test) return null;

  const activeQuestion = questions[selectedIdx] ?? questions[0];
  const hasProgress = Boolean(
    !clearProgress &&
      test.progress &&
      (Object.keys(test.progress.answers || {}).length > 0 || test.progress.bestScore)
  );

  const updateQuestion = (index: number, updater: (q: Question) => Question) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? updater(q) : q)));
  };

  const handleAddQuestion = () => {
    const nextNum = questions.length + 1;
    const newQuestion: Question = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: `Question ${nextNum}`,
      prompt: '',
      choices: [
        { id: 'A', text: '' },
        { id: 'B', text: '' },
        { id: 'C', text: '' },
        { id: 'D', text: '' },
      ],
      correctChoiceId: 'A',
    };
    setQuestions((prev) => [...prev, newQuestion]);
    setSelectedIdx(questions.length);
  };

  const handleDeleteQuestion = (index: number) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, i) => i !== index));
    setSelectedIdx((prev) => Math.max(0, Math.min(prev, questions.length - 2)));
  };

  const handleMoveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setSelectedIdx(target);
  };

  const handleAddChoice = () => {
    if (!activeQuestion || activeQuestion.choices.length >= 3) return;
    const nextId = CHOICE_IDS[activeQuestion.choices.length];
    updateQuestion(selectedIdx, (q) => ({
      ...q,
      choices: [...q.choices, { id: nextId, text: '' }],
    }));
  };

  const handleRemoveChoice = (choiceIndex: number) => {
    if (!activeQuestion || activeQuestion.choices.length <= 2) return;
    updateQuestion(selectedIdx, (q) => {
      const remaining = q.choices.filter((_, i) => i !== choiceIndex);
      const { choices, correctChoiceId } = relabelChoices(remaining, q.correctChoiceId);
      return { ...q, choices, correctChoiceId };
    });
  };

  const handleSave = () => {
    const cleanedQuestions: Question[] = questions
      .map((q, idx) => {
        const cleanedChoices = q.choices.map((c) => ({
          ...c,
          text: c.text.trim() || `Option ${c.id}`,
        }));
        const { choices, correctChoiceId } = relabelChoices(
          cleanedChoices,
          q.correctChoiceId
        );
        return {
          ...q,
          label: q.label?.trim() || undefined,
          prompt: q.prompt.trim() || `Question ${idx + 1}`,
          choices,
          correctChoiceId,
          explanation: q.explanation?.trim() || undefined,
        };
      });

    const updated: TestDocument = {
      ...test,
      title: title.trim() || test.title,
      subject: subject.trim() || undefined,
      questions: cleanedQuestions,
      progress: clearProgress ? undefined : test.progress,
    };
    onSave(updated);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      style={{ backgroundColor: 'rgba(15, 14, 19, 0.56)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit test"
        className="w-full max-w-5xl h-[88vh] max-h-[820px] rounded-2xl border flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-modal)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header with Title & Subject */}
        <div
          className="px-5 py-4 border-b flex flex-wrap items-center gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Test title"
            aria-label="Test title"
            className="flex-1 min-w-[200px] h-10 px-3 rounded-xl border text-base font-bold"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />

          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            aria-label="Subject"
            className="w-40 h-10 px-3 rounded-xl border text-sm font-medium"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X size={17} />
          </button>
        </div>

        {/* Body: Question List + Active Question Editor */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Sidebar Question List */}
          <aside
            className="md:w-64 border-b md:border-b-0 md:border-r flex flex-col shrink-0 max-h-40 md:max-h-none"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex-1 overflow-y-auto p-3 flex md:flex-col gap-1.5 overflow-x-auto">
              {questions.map((q, idx) => {
                const isActive = idx === selectedIdx;
                const snippet = q.prompt
                  .replace(/\$/g, '')
                  .replace(/\n+/g, ' ')
                  .trim();

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className="shrink-0 md:shrink text-left px-3 py-2.5 rounded-xl border transition-colors flex items-center gap-2.5 min-w-[140px] md:min-w-0"
                    style={{
                      backgroundColor: isActive
                        ? 'var(--bg-surface)'
                        : 'transparent',
                      borderColor: isActive
                        ? 'var(--accent)'
                        : 'transparent',
                      boxShadow: isActive ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    <span
                      className="w-6 h-6 rounded-md text-xs font-bold flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: isActive
                          ? 'var(--accent)'
                          : 'var(--bg-surface-subtle)',
                        color: isActive ? '#ffffff' : 'var(--text-secondary)',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span
                      className="text-xs font-medium truncate flex-1"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {snippet || 'Untitled'}
                    </span>
                    <span
                      className="text-[11px] font-bold shrink-0"
                      style={{ color: 'var(--correct)' }}
                    >
                      {q.correctChoiceId}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              className="p-3 border-t shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                onClick={handleAddQuestion}
                className="w-full h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Plus size={14} />
                <span>Add Question</span>
              </button>
            </div>
          </aside>

          {/* Active Question Editor */}
          {activeQuestion && (
            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
              {/* Question Toolbar */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: 'var(--accent)' }}
                  >
                    Question {selectedIdx + 1} / {questions.length}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={selectedIdx === 0}
                    onClick={() => handleMoveQuestion(selectedIdx, -1)}
                    aria-label="Move question up"
                    className="w-8 h-8 rounded-lg border flex items-center justify-center disabled:opacity-35"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={selectedIdx === questions.length - 1}
                    onClick={() => handleMoveQuestion(selectedIdx, 1)}
                    aria-label="Move question down"
                    className="w-8 h-8 rounded-lg border flex items-center justify-center disabled:opacity-35"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <ChevronDown size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={questions.length <= 1}
                    onClick={() => handleDeleteQuestion(selectedIdx)}
                    aria-label="Delete question"
                    className="w-8 h-8 rounded-lg border flex items-center justify-center disabled:opacity-35"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--wrong)',
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Label */}
              <div>
                <label
                  htmlFor="edit-q-label"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Label
                </label>
                <input
                  id="edit-q-label"
                  type="text"
                  value={activeQuestion.label || ''}
                  onChange={(e) =>
                    updateQuestion(selectedIdx, (q) => ({ ...q, label: e.target.value }))
                  }
                  placeholder={`Question ${selectedIdx + 1}`}
                  className="w-full h-10 px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Prompt */}
              <div>
                <label
                  htmlFor="edit-q-prompt"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Question
                </label>
                <textarea
                  id="edit-q-prompt"
                  rows={3}
                  value={activeQuestion.prompt}
                  onChange={(e) =>
                    updateQuestion(selectedIdx, (q) => ({ ...q, prompt: e.target.value }))
                  }
                  placeholder="Enter question text…"
                  className="w-full p-3 rounded-xl border text-sm leading-relaxed resize-y"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                {activeQuestion.prompt.includes('$') && (
                  <div
                    className="mt-2 px-3.5 py-2.5 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-surface-subtle)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <MathText text={activeQuestion.prompt} />
                  </div>
                )}
              </div>

              {/* Answer Choices */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Choices
                  </span>
                  {activeQuestion.choices.length < 3 && (
                    <button
                      type="button"
                      onClick={handleAddChoice}
                      className="text-xs font-semibold inline-flex items-center gap-1"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Plus size={13} />
                      Add choice
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {activeQuestion.choices.map((choice, cIdx) => {
                    const isCorrect = activeQuestion.correctChoiceId === choice.id;
                    return (
                      <div key={choice.id} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(selectedIdx, (q) => ({
                              ...q,
                              correctChoiceId: choice.id,
                            }))
                          }
                          aria-label={`Mark ${choice.id} as correct`}
                          title="Mark as correct answer"
                          className="w-10 h-10 rounded-xl border-2 font-bold text-sm flex items-center justify-center shrink-0 transition-colors"
                          style={{
                            backgroundColor: isCorrect
                              ? 'var(--correct)'
                              : 'var(--bg-canvas)',
                            borderColor: isCorrect
                              ? 'var(--correct)'
                              : 'var(--border-subtle)',
                            color: isCorrect ? '#ffffff' : 'var(--text-primary)',
                          }}
                        >
                          {isCorrect ? <Check size={16} strokeWidth={2.8} /> : choice.id}
                        </button>

                        <input
                          type="text"
                          value={choice.text}
                          onChange={(e) =>
                            updateQuestion(selectedIdx, (q) => ({
                              ...q,
                              choices: q.choices.map((c, idx) =>
                                idx === cIdx ? { ...c, text: e.target.value } : c
                              ),
                            }))
                          }
                          placeholder={`Choice ${choice.id}`}
                          className="flex-1 h-10 px-3 rounded-xl border text-sm"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: isCorrect
                              ? 'var(--correct-border)'
                              : 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />

                        {activeQuestion.choices.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveChoice(cIdx)}
                            aria-label={`Remove choice ${choice.id}`}
                            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Explanation */}
              <div>
                <label
                  htmlFor="edit-q-explanation"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Explanation
                </label>
                <input
                  id="edit-q-explanation"
                  type="text"
                  value={activeQuestion.explanation || ''}
                  onChange={(e) =>
                    updateQuestion(selectedIdx, (q) => ({
                      ...q,
                      explanation: e.target.value,
                    }))
                  }
                  placeholder="Optional"
                  className="w-full h-10 px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDelete(test.id);
                    onClose();
                  }}
                  className="h-9 px-3.5 rounded-xl text-xs font-semibold text-white"
                  style={{ backgroundColor: 'var(--wrong)' }}
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-9 px-3 rounded-xl text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--wrong)',
                }}
              >
                <Trash2 size={14} />
                <span>Delete Test</span>
              </button>
            )}

            {hasProgress && (
              <button
                type="button"
                onClick={() => setClearProgress(true)}
                className="h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <RotateCcw size={13} />
                <span>Reset Progress</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border text-sm font-semibold"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-10 px-5 rounded-xl text-sm font-semibold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
