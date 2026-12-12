import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  ArrowRight,
} from 'lucide-react';
import type {
  AppSettings,
  ParsePdfResponse,
  TestDocument,
  TestMode,
} from '../../shared/types';
import { MathText } from './MathText';
import { apiUrl } from '../lib/googleAuth';

interface UploadModalProps {
  isOpen: boolean;
  initialFile: File | null;
  settings: AppSettings;
  hasServerApiKey: boolean;
  onSaveApiKey: (apiKey: string) => void;
  onClose: () => void;
  onTestSaved: (test: TestDocument) => void;
  onLaunchTest: (testId: string, launchMode: TestMode) => void;
}

type UploadStage = 'idle' | 'parsing' | 'review' | 'error';

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  initialFile,
  settings,
  hasServerApiKey,
  onSaveApiKey,
  onClose,
  onTestSaved,
  onLaunchTest,
}) => {
  const [stage, setStage] = useState<UploadStage>('idle');
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inlineKey, setInlineKey] = useState(settings.geminiApiKey);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedTest, setSavedTest] = useState<TestDocument | null>(null);
  const [syntheticCount, setSyntheticCount] = useState(0);
  const [editableTitle, setEditableTitle] = useState('');
  const [launchMode, setLaunchMode] = useState<TestMode>(settings.defaultMode);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const startedFileRef = useRef<File | null>(null);

  useEffect(() => {
    setInlineKey(settings.geminiApiKey);
    setLaunchMode(settings.defaultMode);
  }, [settings.geminiApiKey, settings.defaultMode]);

  useEffect(() => {
    if (!isOpen) {
      startedFileRef.current = null;
      return;
    }

    if (initialFile) {
      if (startedFileRef.current !== initialFile) {
        startedFileRef.current = initialFile;
        setErrorMsg('');
        setSavedTest(null);
        setSyntheticCount(0);
        void processFile(initialFile);
      }
      return;
    }

    setStage('idle');
    setSelectedFile(null);
    setErrorMsg('');
    setSavedTest(null);
    setSyntheticCount(0);
    setProgress(0);
  }, [isOpen, initialFile]);

  // Smooth continuous progress curve while parsing (0 -> ~93%, completes to 100% on finish)
  useEffect(() => {
    if (stage !== 'parsing') return;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsedSec = (now - startTime) / 1000;
      // Fast initial ramp, asymptotically approaching 93% so it never stalls abruptly
      const nextPct = Math.min(93, 93 * (1 - Math.exp(-elapsedSec / 5.5)));
      setProgress(Math.max(4, nextPct));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [stage]);

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage !== 'parsing') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, stage, onClose]);

  if (!isOpen) return null;

  const needsApiKey = !hasServerApiKey && !inlineKey.trim();

  const finalizeAndAutoSave = (payload: ParsePdfResponse, fileName?: string) => {
    const now = Date.now();
    const doc: TestDocument = {
      id: `test-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: payload.title,
      subject: payload.subject,
      sourceFileName: fileName,
      createdAt: now,
      lastOpenedAt: now,
      questions: payload.questions,
    };

    // Auto-save immediately upon successful conversion
    onTestSaved(doc);
    setSavedTest(doc);
    setEditableTitle(doc.title);
    setSyntheticCount(payload.stats.syntheticChoiceCount);
    setProgress(100);

    window.setTimeout(() => {
      setStage('review');
    }, 220);
  };

  const processFile = async (file: File) => {
    setSelectedFile(file);
    setErrorMsg('');

    if (file.name.toLowerCase().endsWith('.json')) {
      try {
        const raw = await file.text();
        const data = JSON.parse(raw) as Partial<TestDocument>;
        if (!Array.isArray(data.questions) || data.questions.length === 0) {
          throw new Error('Invalid test JSON.');
        }
        finalizeAndAutoSave(
          {
            title: data.title || file.name.replace(/\.json$/i, ''),
            subject: data.subject,
            questions: data.questions,
            modelUsed: 'JSON',
            stats: {
              questionCount: data.questions.length,
              syntheticChoiceCount: 0,
            },
          },
          file.name
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Invalid JSON file.');
        setStage('error');
      }
      return;
    }

    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMsg('Select a PDF file.');
      setStage('error');
      return;
    }

    if (!hasServerApiKey && !inlineKey.trim()) {
      setErrorMsg('Enter a Gemini API key first.');
      setStage('error');
      return;
    }

    if (inlineKey.trim() && inlineKey.trim() !== settings.geminiApiKey) {
      onSaveApiKey(inlineKey.trim());
    }

    setProgress(4);
    setStage('parsing');

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('model', settings.geminiModel);

      const headers: Record<string, string> = {};
      if (inlineKey.trim()) {
        headers['x-gemini-api-key'] = inlineKey.trim();
      }

      const response = await fetch(apiUrl('/api/parse-pdf'), {
        method: 'POST',
        headers,
        body: formData,
      });

      const payload = (await response.json()) as ParsePdfResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || 'Could not parse PDF.');
      }

      finalizeAndAutoSave(payload, file.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse PDF.');
      setStage('error');
    }
  };

  const handleTitleChange = (nextTitle: string) => {
    setEditableTitle(nextTitle);
    if (savedTest) {
      const trimmed = nextTitle.trim();
      if (trimmed) {
        const updated = { ...savedTest, title: trimmed };
        setSavedTest(updated);
        onTestSaved(updated);
      }
    }
  };

  const handleStartNow = () => {
    if (!savedTest) return;
    const finalTitle = editableTitle.trim() || savedTest.title;
    if (finalTitle !== savedTest.title) {
      onTestSaved({ ...savedTest, title: finalTitle });
    }
    onLaunchTest(savedTest.id, launchMode);
  };

  const parsingLabel =
    progress < 25
      ? 'Uploading…'
      : progress < 72
        ? 'Reading PDF…'
        : progress < 100
          ? 'Building test…'
          : 'Saved';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(15, 14, 19, 0.56)', backdropFilter: 'blur(4px)' }}
      onClick={() => {
        if (stage !== 'parsing') onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-modal-title"
        className="w-full max-w-lg rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-modal)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <h2
            id="upload-modal-title"
            className="text-base font-bold"
            style={{ color: 'var(--text-primary)' }}
          >
            New Test
          </h2>

          {stage !== 'parsing' && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{
                backgroundColor: 'var(--bg-surface-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6">
          {(stage === 'idle' || stage === 'error') && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void processFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl border-2 border-dashed py-10 px-6 text-center cursor-pointer transition-colors"
                style={{
                  borderColor: isDragging ? 'var(--accent-ring)' : 'var(--border-strong)',
                  backgroundColor: isDragging
                    ? 'var(--accent-soft)'
                    : 'var(--bg-surface-subtle)',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void processFile(file);
                    e.target.value = '';
                  }}
                />
                <div
                  className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center mb-3"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--accent)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <Upload size={22} />
                </div>
                <div
                  className="text-base font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Drop PDF or click to browse
                </div>
              </div>

              {!hasServerApiKey && (
                <div
                  className="rounded-xl border p-3.5 space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: needsApiKey
                      ? 'var(--accent-soft-border)'
                      : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="inline-gemini-key"
                      className="text-xs font-semibold inline-flex items-center gap-1.5"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <KeyRound size={13} />
                      Gemini API Key
                    </label>
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium underline"
                      style={{ color: 'var(--accent)' }}
                    >
                      Get key
                    </a>
                  </div>
                  <input
                    id="inline-gemini-key"
                    type="password"
                    value={inlineKey}
                    onChange={(e) => setInlineKey(e.target.value)}
                    placeholder="AIza..."
                    className="w-full h-10 px-3 rounded-lg border text-sm font-mono"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              )}

              {stage === 'error' && errorMsg && (
                <div
                  className="rounded-xl border p-3.5 flex items-start gap-2.5 text-sm"
                  style={{
                    backgroundColor: 'var(--wrong-bg)',
                    borderColor: 'var(--wrong-border)',
                    color: 'var(--wrong)',
                  }}
                >
                  <AlertCircle size={17} className="shrink-0 mt-0.5" />
                  <div className="flex-1 break-words">
                    <div>{errorMsg}</div>
                    {selectedFile && (hasServerApiKey || inlineKey.trim()) && (
                      <button
                        type="button"
                        onClick={() => void processFile(selectedFile)}
                        className="mt-2 text-xs font-bold underline"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {stage === 'parsing' && (
            <div className="py-10 px-2 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div
                    className="text-base font-bold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {parsingLabel}
                  </div>
                  {selectedFile && (
                    <div
                      className="text-xs mt-1 inline-flex items-center gap-1.5 truncate max-w-full"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <FileText size={13} className="shrink-0" />
                      <span className="truncate">{selectedFile.name}</span>
                    </div>
                  )}
                </div>
                <span
                  className="text-sm font-bold shrink-0"
                  style={{ color: 'var(--accent)' }}
                >
                  {Math.round(progress)}%
                </span>
              </div>

              {/* Continuous smooth progress bar */}
              <div
                className="h-2.5 w-full rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
                role="progressbar"
                aria-valuenow={Math.round(progress)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${progress}%`,
                    backgroundColor: 'var(--accent)',
                    transition: progress === 100 ? 'width 180ms ease-out' : 'none',
                  }}
                />
              </div>
            </div>
          )}

          {stage === 'review' && savedTest && (
            <div className="space-y-5">
              <div
                className="rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--correct-bg)',
                  borderColor: 'var(--correct-border)',
                  color: 'var(--correct)',
                }}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <CheckCircle2 size={17} />
                  <span>
                    Saved · {savedTest.questions.length} questions
                  </span>
                </div>
                {syntheticCount > 0 && (
                  <span className="text-xs font-medium opacity-90">
                    +{syntheticCount} generated choices
                  </span>
                )}
              </div>

              <div>
                <label
                  htmlFor="test-title-input"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Title
                </label>
                <input
                  id="test-title-input"
                  type="text"
                  value={editableTitle}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border text-sm font-medium"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {savedTest.questions[0] && (
                <div
                  className="rounded-xl border p-4 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div
                    className="text-sm font-medium leading-relaxed"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <MathText text={savedTest.questions[0].prompt} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {savedTest.questions[0].choices.map((c) => (
                      <span
                        key={c.id}
                        className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <strong style={{ color: 'var(--accent)' }}>{c.id}.</strong>
                        <MathText text={c.text} />
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div
                  className="inline-flex rounded-xl p-1 border"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {(['test', 'practice'] as TestMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setLaunchMode(mode)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold capitalize"
                      style={{
                        backgroundColor:
                          launchMode === mode ? 'var(--bg-surface)' : 'transparent',
                        color:
                          launchMode === mode
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                        boxShadow: launchMode === mode ? 'var(--shadow-card)' : 'none',
                      }}
                    >
                      {mode}
                    </button>
                  ))}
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
                    Save for Later
                  </button>
                  <button
                    type="button"
                    onClick={handleStartNow}
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl font-semibold text-sm text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <span>Start</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
