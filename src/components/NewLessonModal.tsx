import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  RotateCcw,
  ArrowRight,
  Sparkles,
  Plus,
  Trash2,
  BookOpen,
} from 'lucide-react';
import type {
  GenerateLessonResponse,
  LessonDocument,
  LessonType,
} from '../../shared/types';
import {
  LESSON_SUBJECT_PRESETS,
  LESSON_TYPE_OPTIONS,
  getLessonTypeLabel,
} from '../lib/features';
import { apiUrl } from '../lib/googleAuth';

interface NewLessonModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLessonSaved: (lesson: LessonDocument) => void;
  onLaunchLesson: (lessonId: string) => void;
}

type ModalStage = 'setup' | 'generating' | 'review' | 'error';

interface AttachedFileItem {
  id: string;
  file: File;
  previewUrl?: string;
}

const MAX_FILES = 10;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isSupportedLessonFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type === 'application/pdf' ||
    lower.endsWith('.pdf') ||
    file.type === 'image/png' ||
    lower.endsWith('.png') ||
    file.type === 'image/jpeg' ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    file.type === 'image/webp' ||
    lower.endsWith('.webp')
  );
}

/**
 * Downscales large phone/tablet photos before upload so multi-image lessons
 * fit cleanly within serverless body size limits while staying crystal clear.
 */
async function optimizeImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 550 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1800;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, '');
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

function sanitizeLessonError(raw: string, status?: number): string {
  const lower = raw.toLowerCase();
  if (status === 413 || lower.includes('too large') || lower.includes('entity too large')) {
    return 'Those files are larger than the upload limit when combined. Try uploading fewer files or smaller PDFs.';
  }
  if (status === 503 || lower.includes('high demand') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return 'The AI lesson builder is briefly busy right now. Give it a few seconds and try again.';
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('quota')) {
    return 'Too many requests at once. Wait a few seconds and try again.';
  }
  if (status === 504 || lower.includes('timeout') || lower.includes('timed out')) {
    return 'Building that lesson took too long. Try again or upload fewer pages at once.';
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('<') || lower.includes('failed to fetch')) {
    return "We couldn't finish creating that lesson right now. Please try again.";
  }
  return trimmed;
}

export const NewLessonModal: React.FC<NewLessonModalProps> = ({
  isOpen,
  onClose,
  onLessonSaved,
  onLaunchLesson,
}) => {
  const [stage, setStage] = useState<ModalStage>('setup');
  const [lessonName, setLessonName] = useState('');
  const [subject, setSubject] = useState('Science');
  const [customSubjectMode, setCustomSubjectMode] = useState(false);
  const [customSubject, setCustomSubject] = useState('');
  const [lessonType, setLessonType] = useState<LessonType>('wonder');
  const [files, setFiles] = useState<AttachedFileItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedLesson, setSavedLesson] = useState<LessonDocument | null>(null);
  const [editableTitle, setEditableTitle] = useState('');
  const [stats, setStats] = useState<GenerateLessonResponse['stats'] | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset modal when opened/closed
  useEffect(() => {
    if (!isOpen) {
      files.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      return;
    }
    setStage('setup');
    setLessonName('');
    setSubject('Science');
    setCustomSubjectMode(false);
    setCustomSubject('');
    setLessonType('wonder');
    setFiles([]);
    setErrorMsg('');
    setSavedLesson(null);
    setStats(null);
    setProgress(0);
  }, [isOpen]);

  // Smooth progress curve while generating
  useEffect(() => {
    if (stage !== 'generating') return;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsedSec = (now - startTime) / 1000;
      const nextPct = Math.min(93, 93 * (1 - Math.exp(-elapsedSec / 9.5)));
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
      if (e.key === 'Escape' && stage !== 'generating') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, stage, onClose]);

  if (!isOpen) return null;

  const activeSubject = customSubjectMode
    ? customSubject.trim() || 'General'
    : subject;

  const addFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    const valid = arr.filter(isSupportedLessonFile);
    if (valid.length === 0) {
      setErrorMsg('Please choose PDF, PNG, JPG, or WebP files.');
      return;
    }
    setErrorMsg('');
    setFiles((prev) => {
      const remainingSlots = Math.max(0, MAX_FILES - prev.length);
      const toAdd = valid.slice(0, remainingSlots).map((file) => ({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
      }));
      return [...prev, ...toAdd];
    });
  };

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleGenerate = async () => {
    if (files.length === 0) {
      setErrorMsg('Please add at least one PDF or photo first.');
      return;
    }

    setErrorMsg('');
    setProgress(4);
    setStage('generating');

    try {
      const formData = new FormData();
      formData.append('title', lessonName.trim());
      formData.append('subject', activeSubject);
      formData.append('lessonType', lessonType);

      for (const item of files) {
        const prepared = await optimizeImageIfNeeded(item.file);
        formData.append('files', prepared);
      }

      const response = await fetch(apiUrl('/api/generate-lesson'), {
        method: 'POST',
        body: formData,
      });

      const rawText = await response.text();
      let payload: (GenerateLessonResponse & { error?: string }) | null = null;
      try {
        payload = JSON.parse(rawText) as GenerateLessonResponse & { error?: string };
      } catch {
        setErrorMsg(sanitizeLessonError(rawText, response.status));
        setStage('error');
        return;
      }

      if (!response.ok || !payload || !Array.isArray(payload.sections)) {
        setErrorMsg(sanitizeLessonError(payload?.error || '', response.status));
        setStage('error');
        return;
      }

      const now = Date.now();
      const doc: LessonDocument = {
        id: `lesson-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title: lessonName.trim() || payload.title,
        wonderQuestion: payload.wonderQuestion,
        subject: activeSubject || payload.subject,
        lessonType: payload.lessonType || lessonType,
        summary: payload.summary,
        sourceFileNames: files.map((f) => f.file.name),
        modelUsed: payload.modelUsed,
        createdAt: now,
        lastOpenedAt: now,
        sections: payload.sections,
      };

      onLessonSaved(doc);
      setSavedLesson(doc);
      setEditableTitle(doc.title);
      setStats(payload.stats);
      setProgress(100);

      window.setTimeout(() => {
        setStage('review');
      }, 220);
    } catch (err) {
      setErrorMsg(sanitizeLessonError(err instanceof Error ? err.message : ''));
      setStage('error');
    }
  };

  const handleTitleEdit = (nextTitle: string) => {
    setEditableTitle(nextTitle);
    if (savedLesson && nextTitle.trim()) {
      const updated = { ...savedLesson, title: nextTitle.trim() };
      setSavedLesson(updated);
      onLessonSaved(updated);
    }
  };

  const handleStartNow = () => {
    if (!savedLesson) return;
    const finalTitle = editableTitle.trim() || savedLesson.title;
    if (finalTitle !== savedLesson.title) {
      onLessonSaved({ ...savedLesson, title: finalTitle });
    }
    onLaunchLesson(savedLesson.id);
  };

  const generatingLabel =
    progress < 22
      ? 'Preparing your files…'
      : progress < 58
        ? 'Reading pages & images…'
        : progress < 94
          ? 'Building your Wonderopolis Spellers lesson…'
          : 'Saved';

  const selectedTypeMeta = LESSON_TYPE_OPTIONS.find((opt) => opt.id === lessonType);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      style={{ backgroundColor: 'rgba(15, 14, 19, 0.56)', backdropFilter: 'blur(4px)' }}
      onClick={() => {
        if (stage !== 'generating') onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-lesson-modal-title"
        className="w-full max-w-2xl max-h-[90vh] rounded-2xl border flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-modal)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              <BookOpen size={16} />
            </span>
            <h2
              id="new-lesson-modal-title"
              className="text-base font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              New Lesson
            </h2>
          </div>

          {stage !== 'generating' && (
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

        {/* Hidden multi-file picker */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              addFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {stage === 'setup' && (
            <div className="space-y-5">
              {/* Lesson Name */}
              <div>
                <label
                  htmlFor="new-lesson-name"
                  className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Lesson Name
                </label>
                <input
                  id="new-lesson-name"
                  type="text"
                  value={lessonName}
                  onChange={(e) => setLessonName(e.target.value)}
                  placeholder="e.g., How Photosynthesis Works (optional — AI can name it)"
                  className="w-full h-11 px-3.5 rounded-xl border text-sm font-medium"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Subject Picker */}
              <div>
                <div
                  className="text-xs font-semibold uppercase tracking-wider mb-2"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Subject
                </div>
                <div className="flex flex-wrap gap-2">
                  {LESSON_SUBJECT_PRESETS.map((subj) => {
                    const active = !customSubjectMode && subject === subj;
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => {
                          setCustomSubjectMode(false);
                          setSubject(subj);
                        }}
                        className="px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          borderColor: active ? 'var(--accent-ring)' : 'var(--border-subtle)',
                          color: active ? 'var(--accent-ink)' : 'var(--text-primary)',
                        }}
                      >
                        {subj}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setCustomSubjectMode(true)}
                    className="px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                    style={{
                      backgroundColor: customSubjectMode ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      borderColor: customSubjectMode ? 'var(--accent-ring)' : 'var(--border-subtle)',
                      color: customSubjectMode ? 'var(--accent-ink)' : 'var(--text-secondary)',
                    }}
                  >
                    <Plus size={12} />
                    <span>Custom</span>
                  </button>
                </div>

                {customSubjectMode && (
                  <input
                    type="text"
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    placeholder="Type a custom subject…"
                    autoFocus
                    className="mt-2.5 w-full h-10 px-3 rounded-xl border text-sm font-medium"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--accent-soft-border)',
                      color: 'var(--text-primary)',
                    }}
                  />
                )}
              </div>

              {/* Lesson Type / Style */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className="text-xs font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Lesson Type
                  </span>
                  {selectedTypeMeta && (
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {selectedTypeMeta.description}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {LESSON_TYPE_OPTIONS.map((opt) => {
                    const active = lessonType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLessonType(opt.id)}
                        className="px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          borderColor: active ? 'var(--accent-ring)' : 'var(--border-subtle)',
                          color: active ? 'var(--accent-ink)' : 'var(--text-primary)',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Multi-File Upload Zone */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span
                    className="text-xs font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Study Materials ({files.length}/{MAX_FILES})
                  </span>
                  {files.length > 0 && files.length < MAX_FILES && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-semibold inline-flex items-center gap-1"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Plus size={13} />
                      <span>Add more files</span>
                    </button>
                  )}
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files?.length) {
                      addFiles(e.dataTransfer.files);
                    }
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-xl border-2 border-dashed ${
                    files.length === 0 ? 'py-8' : 'py-4'
                  } px-5 text-center cursor-pointer transition-colors`}
                  style={{
                    borderColor: isDragging ? 'var(--accent-ring)' : 'var(--border-strong)',
                    backgroundColor: isDragging
                      ? 'var(--accent-soft)'
                      : 'var(--bg-surface-subtle)',
                  }}
                >
                  <div className="flex items-center justify-center gap-2.5">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--accent)',
                        boxShadow: 'var(--shadow-card)',
                      }}
                    >
                      <Upload size={19} />
                    </span>
                    <div className="text-left">
                      <div
                        className="text-sm font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        Drop PDFs or photos here, or click to browse
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        Select multiple pages, slides, or images — AI weaves them into one lesson
                      </div>
                    </div>
                  </div>
                </div>

                {/* Attached Files List */}
                {files.length > 0 && (
                  <div className="mt-3 space-y-2 max-h-40 overflow-y-auto pr-1">
                    {files.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 px-3 py-2 rounded-xl border"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt=""
                            className="w-9 h-9 rounded-lg object-cover shrink-0 border"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                        ) : (
                          <span
                            className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent)',
                            }}
                          >
                            {item.file.type.startsWith('image/') ? (
                              <ImageIcon size={16} />
                            ) : (
                              <FileText size={16} />
                            )}
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <div
                            className="text-xs font-semibold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {idx + 1}. {item.file.name}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {formatFileSize(item.file.size)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFile(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center"
                          style={{
                            backgroundColor: 'var(--bg-surface-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {errorMsg && (
                  <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--wrong)' }}>
                    {errorMsg}
                  </p>
                )}
              </div>

              {/* Footer Action */}
              <div
                className="pt-4 border-t flex items-center justify-between gap-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Wonderopolis + Spellers Method · Spellboard ready
                </span>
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
                    disabled={files.length === 0}
                    onClick={() => void handleGenerate()}
                    className="inline-flex items-center gap-2 h-10 px-5 rounded-xl font-semibold text-sm text-white disabled:opacity-45 disabled:cursor-not-allowed"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Sparkles size={15} />
                    <span>Build Lesson</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {stage === 'generating' && (
            <div className="py-10 px-2 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div
                    className="text-base font-bold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {generatingLabel}
                  </div>
                  <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                    Combining {files.length} {files.length === 1 ? 'file' : 'files'} · {activeSubject} · {getLessonTypeLabel(lessonType)}
                  </div>
                </div>
                <span
                  className="text-sm font-bold shrink-0"
                  style={{ color: 'var(--accent)' }}
                >
                  {Math.round(progress)}%
                </span>
              </div>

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

          {stage === 'error' && (
            <div className="py-6 space-y-5 text-center">
              <div className="space-y-2 px-2">
                <div
                  className="text-base font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Couldn’t finish building that lesson
                </div>
                <p
                  className="text-sm leading-relaxed max-w-sm mx-auto"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {errorMsg}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-sm font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <RotateCcw size={15} />
                  <span>Try Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStage('setup')}
                  className="h-10 px-4 rounded-xl border text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Edit Files
                </button>
              </div>
            </div>
          )}

          {stage === 'review' && savedLesson && (
            <div className="space-y-5">
              <div
                className="rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                style={{
                  backgroundColor: 'var(--correct-bg)',
                  borderColor: 'var(--correct-border)',
                  color: 'var(--correct)',
                }}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <CheckCircle2 size={17} />
                  <span>
                    Lesson Ready · {stats?.sectionCount ?? savedLesson.sections.length} parts ·{' '}
                    {stats?.questionCount ??
                      savedLesson.sections.reduce((s, sec) => s + sec.questions.length, 0)}{' '}
                    Spellboard checks
                  </span>
                </div>
                <span className="text-xs font-semibold opacity-90">
                  {savedLesson.subject}
                </span>
              </div>

              <div>
                <label
                  htmlFor="saved-lesson-title"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Lesson Title
                </label>
                <input
                  id="saved-lesson-title"
                  type="text"
                  value={editableTitle}
                  onChange={(e) => handleTitleEdit(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border text-sm font-medium"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Preview Card */}
              <div
                className="rounded-xl border p-4 space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {savedLesson.wonderQuestion && (
                  <div
                    className="text-sm font-bold"
                    style={{ color: 'var(--accent)' }}
                  >
                    {savedLesson.wonderQuestion}
                  </div>
                )}
                {savedLesson.sections[0] && (
                  <p
                    className="text-sm leading-relaxed line-clamp-3"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {savedLesson.sections[0].passage}
                  </p>
                )}
                {savedLesson.sections[0]?.keyWords.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {savedLesson.sections[0].keyWords.map((word) => (
                      <span
                        key={word}
                        className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-ink)',
                        }}
                      >
                        {word}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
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
                  className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl font-semibold text-sm text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <span>Start Lesson</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
