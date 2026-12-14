import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileImage,
  FileText,
  Loader2,
  Minus,
  Moon,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AppSettings,
  CleanedWorksheetDocument,
  CleanWorksheetResponse,
  ScanPreset,
  WorksheetBlock,
  WorksheetLineSpacing,
  WorksheetPaperStyle,
  WorksheetViewPrefs,
} from '../../shared/types';
import {
  createCompactStoragePages,
  DEFAULT_WORKSHEET_VIEW_PREFS,
  enhanceScannedPage,
  exportLargePrintToPdf,
  exportScanPagesToPdf,
  isSupportedWorksheetFile,
  loadWorksheetSourcePages,
  type ScannedSourcePage,
} from '../lib/scanEnhancer';
import { apiUrl } from '../lib/googleAuth';
import { MathText } from './MathText';

interface WorksheetCleanerViewProps {
  initialFile: File | null;
  initialWorksheet: CleanedWorksheetDocument | null;
  settings: AppSettings;
  onSaveWorksheet: (worksheet: CleanedWorksheetDocument) => void;
  onDeleteWorksheet: (worksheetId: string) => void;
  onToggleTheme: () => void;
  onExitHome: () => void;
}

type ActiveTab = 'scan' | 'large-print';

const SAMPLE_LARGE_PRINT: {
  title: string;
  subject: string;
  subtitle: string;
  blocks: WorksheetBlock[];
} = {
  title: 'Fractions & Everyday Math Practice',
  subject: 'Mathematics',
  subtitle: 'Sample Large-Print Preview',
  blocks: [
    {
      id: 'sample-1',
      type: 'directions',
      text: 'Read each problem carefully. Show your work on the lines below or circle the best answer.',
    },
    {
      id: 'sample-2',
      type: 'question',
      number: '1.',
      text: 'What is the sum of $\\frac{1}{4} + \\frac{2}{4}$?',
      choices: ['A. $\\frac{2}{4}$', 'B. $\\frac{3}{4}$', 'C. $\\frac{3}{8}$', 'D. $1$'],
    },
    {
      id: 'sample-3',
      type: 'question',
      number: '2.',
      text: 'A recipe uses $\\frac{2}{3}$ cup of oats for one batch. How many cups of oats are needed for $3$ batches?',
      answerLines: 2,
    },
    {
      id: 'sample-4',
      type: 'word_bank',
      text: 'Helpful Math Words',
      items: ['Numerator', 'Denominator', 'Equivalent', 'Simplify'],
    },
    {
      id: 'sample-5',
      type: 'question',
      number: '3.',
      text: 'Use one word from the box above to explain what the bottom number in $\\frac{5}{8}$ tells you.',
      answerLines: 2,
    },
  ],
};

function createFileTitle(fileName: string): string {
  const cleaned = fileName
    .replace(/\.(pdf|png|jpe?g|webp|bmp|gif)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return cleaned || 'Cleaned Worksheet';
}

export const WorksheetCleanerView: React.FC<WorksheetCleanerViewProps> = ({
  initialFile,
  initialWorksheet,
  settings,
  onSaveWorksheet,
  onDeleteWorksheet,
  onToggleTheme,
  onExitHome,
}) => {
  const [worksheet, setWorksheet] = useState<CleanedWorksheetDocument | null>(
    initialWorksheet
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (initialWorksheet && (!initialWorksheet.savedScanPages || initialWorksheet.savedScanPages.length === 0)) {
      return 'large-print';
    }
    return 'scan';
  });

  const [prefs, setPrefs] = useState<WorksheetViewPrefs>(
    () => initialWorksheet?.viewPrefs ?? DEFAULT_WORKSHEET_VIEW_PREFS
  );

  // Scan cleanup state
  const [sourcePages, setSourcePages] = useState<ScannedSourcePage[]>([]);
  const [enhancedPages, setEnhancedPages] = useState<string[]>(
    () => initialWorksheet?.savedScanPages ?? []
  );
  const [scanLoading, setScanLoading] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanError, setScanError] = useState('');
  const [showOriginal, setShowOriginal] = useState(false);
  const [scanZoom, setScanZoom] = useState(100);

  // Large-print rebuild state
  const [lpLoading, setLpLoading] = useState(false);
  const [lpError, setLpError] = useState('');
  const [lpMissingKey, setLpMissingKey] = useState(false);
  const [activeSourceFile, setActiveSourceFile] = useState<File | null>(initialFile);

  // Editing, reading, exporting, deleting
  const [isEditingText, setIsEditingText] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const startedFileRef = useRef<File | null>(null);
  const worksheetRef = useRef<CleanedWorksheetDocument | null>(worksheet);
  worksheetRef.current = worksheet;

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => stopSpeaking();
  }, [stopSpeaking]);

  // Persist view preference changes back onto saved worksheet
  const persistWorksheet = useCallback(
    (nextDoc: CleanedWorksheetDocument) => {
      setWorksheet(nextDoc);
      onSaveWorksheet(nextDoc);
    },
    [onSaveWorksheet]
  );

  const updatePrefs = useCallback(
    (patch: Partial<WorksheetViewPrefs>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (worksheetRef.current) {
          const updated: CleanedWorksheetDocument = {
            ...worksheetRef.current,
            viewPrefs: next,
          };
          setWorksheet(updated);
          onSaveWorksheet(updated);
        }
        return next;
      });
    },
    [onSaveWorksheet]
  );

  // Re-run pixel-level enhancement whenever scan preset / darkness / sharpness changes
  useEffect(() => {
    if (sourcePages.length === 0) return;
    const timer = window.setTimeout(() => {
      const nextEnhanced = sourcePages.map((page) =>
        enhanceScannedPage(page, {
          preset: prefs.scanPreset,
          darkness: prefs.scanDarkness,
          sharpness: prefs.scanSharpness,
        })
      );
      setEnhancedPages(nextEnhanced);

      // Update compact saved preview thumbnails in background
      void createCompactStoragePages(nextEnhanced).then((compact) => {
        if (worksheetRef.current) {
          const updated: CleanedWorksheetDocument = {
            ...worksheetRef.current,
            savedScanPages: compact,
            viewPrefs: prefs,
          };
          setWorksheet(updated);
          onSaveWorksheet(updated);
        }
      });
    }, 120);

    return () => window.clearTimeout(timer);
  }, [sourcePages, prefs.scanPreset, prefs.scanDarkness, prefs.scanSharpness, onSaveWorksheet]);

  const runLargePrintRebuild = useCallback(
    async (file: File, targetDocId: string) => {
      setLpLoading(true);
      setLpError('');
      setLpMissingKey(false);

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('model', settings.geminiModel);

        const res = await fetch(apiUrl('/api/clean-worksheet'), {
          method: 'POST',
          body: formData,
        });

        const rawText = await res.text();
        let payload: (CleanWorksheetResponse & { error?: string; code?: string }) | null = null;
        try {
          payload = JSON.parse(rawText) as CleanWorksheetResponse & {
            error?: string;
            code?: string;
          };
        } catch {
          setLpError("We couldn't finish retyping that page right now. Please try again.");
          return;
        }

        if (!res.ok || !payload || !Array.isArray(payload.blocks)) {
          if (payload?.code === 'MISSING_API_KEY') {
            setLpMissingKey(true);
            setLpError(
              'Large-Print retyping is ready on the online preview and live site. You can still test the Cleaned Scan view right here or try a sample Large-Print worksheet below.'
            );
          } else {
            setLpError(
              payload?.error ||
                "We couldn't finish retyping that page right now. You can still use the Cleaned Scan view!"
            );
          }
          return;
        }

        const current = worksheetRef.current;
        if (current && current.id !== targetDocId) return;

        const now = Date.now();
        const nextDoc: CleanedWorksheetDocument = {
          ...(current ?? {
            id: targetDocId,
            title: payload.title,
            sourceFileName: file.name,
            createdAt: now,
            lastOpenedAt: now,
            pageCount: Math.max(1, sourcePages.length),
            viewPrefs: prefs,
          }),
          title: payload.title || current?.title || createFileTitle(file.name),
          subject: payload.subject || current?.subject,
          lastOpenedAt: now,
          largePrint: {
            subtitle: payload.subtitle,
            blocks: payload.blocks,
            modelUsed: payload.modelUsed,
          },
        };

        persistWorksheet(nextDoc);
      } catch {
        setLpError(
          "We couldn't reach the Large-Print reader right now. Your Cleaned Scan is ready to use!"
        );
      } finally {
        setLpLoading(false);
      }
    },
    [settings.geminiModel, persistWorksheet, prefs, sourcePages.length]
  );

  const processWorksheetFile = useCallback(
    async (file: File) => {
      if (!isSupportedWorksheetFile(file)) {
        setScanError('Please pick a PDF or image file (PNG, JPG, or WebP).');
        return;
      }

      stopSpeaking();
      setActiveSourceFile(file);
      setScanError('');
      setLpError('');
      setLpMissingKey(false);
      setShowOriginal(false);
      setIsEditingText(false);
      setConfirmDelete(false);
      setActiveTab('scan');
      setScanLoading(true);
      setScanProgress(10);

      const now = Date.now();
      const docId = `ws-${now}-${Math.random().toString(36).slice(2, 7)}`;
      const baseDoc: CleanedWorksheetDocument = {
        id: docId,
        title: createFileTitle(file.name),
        sourceFileName: file.name,
        createdAt: now,
        lastOpenedAt: now,
        pageCount: 1,
        viewPrefs: prefs,
      };
      setWorksheet(baseDoc);

      // Start Large-Print rebuild in parallel so both modes are ready quickly
      void runLargePrintRebuild(file, docId);

      try {
        const pages = await loadWorksheetSourcePages(file, (pct) => {
          setScanProgress(Math.max(15, Math.round(pct * 0.75)));
        });
        setSourcePages(pages);

        const cleaned = pages.map((page) =>
          enhanceScannedPage(page, {
            preset: prefs.scanPreset,
            darkness: prefs.scanDarkness,
            sharpness: prefs.scanSharpness,
          })
        );
        setEnhancedPages(cleaned);
        setScanProgress(100);

        const compact = await createCompactStoragePages(cleaned);
        const latest = worksheetRef.current;
        const savedDoc: CleanedWorksheetDocument = {
          ...(latest && latest.id === docId ? latest : baseDoc),
          pageCount: pages.length,
          savedScanPages: compact,
          viewPrefs: prefs,
        };
        persistWorksheet(savedDoc);
      } catch (err) {
        setScanError(
          err instanceof Error
            ? err.message
            : "We couldn't open that file. Please try another PDF or image."
        );
      } finally {
        setScanLoading(false);
      }
    },
    [prefs, persistWorksheet, runLargePrintRebuild, stopSpeaking]
  );

  // Auto-process initialFile when opened from Home screen
  useEffect(() => {
    if (initialFile && startedFileRef.current !== initialFile) {
      startedFileRef.current = initialFile;
      void processWorksheetFile(initialFile);
    }
  }, [initialFile, processWorksheetFile]);

  // Escape returns home when not typing inside an input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        stopSpeaking();
        onExitHome();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExitHome, stopSpeaking]);

  const handleLoadSampleLargePrint = () => {
    const now = Date.now();
    const base = worksheet ?? {
      id: `ws-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: SAMPLE_LARGE_PRINT.title,
      subject: SAMPLE_LARGE_PRINT.subject,
      createdAt: now,
      lastOpenedAt: now,
      pageCount: Math.max(1, enhancedPages.length),
      viewPrefs: prefs,
    };
    const nextDoc: CleanedWorksheetDocument = {
      ...base,
      title: base.sourceFileName ? base.title : SAMPLE_LARGE_PRINT.title,
      subject: base.subject || SAMPLE_LARGE_PRINT.subject,
      largePrint: {
        subtitle: SAMPLE_LARGE_PRINT.subtitle,
        blocks: SAMPLE_LARGE_PRINT.blocks,
        modelUsed: 'sample',
      },
    };
    setLpError('');
    setLpMissingKey(false);
    persistWorksheet(nextDoc);
    setActiveTab('large-print');
  };

  const handleToggleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isSpeaking) {
      stopSpeaking();
      return;
    }

    const blocks = worksheet?.largePrint?.blocks ?? [];
    if (blocks.length === 0) return;

    const spokenParts = [
      worksheet?.title || '',
      ...blocks.map((b) => {
        const clean = (s: string) => s.replace(/\$/g, '').replace(/\\[a-zA-Z]+/g, ' ');
        const parts = [
          b.number ? `${b.number}` : '',
          clean(b.text),
          ...(b.choices ? b.choices.map(clean) : []),
          ...(b.items ? b.items.map(clean) : []),
        ];
        return parts.filter(Boolean).join('. ');
      }),
    ].filter(Boolean);

    const utterance = new SpeechSynthesisUtterance(spokenParts.join('. '));
    utterance.rate = 0.92;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.cancel();
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleDownloadPdf = async () => {
    if (!worksheet) return;
    setIsExportingPdf(true);
    try {
      if (activeTab === 'large-print' && worksheet.largePrint?.blocks.length) {
        exportLargePrintToPdf({ ...worksheet, viewPrefs: prefs });
      } else {
        const pagesToExport =
          showOriginal && sourcePages.length > 0
            ? sourcePages.map((p) => p.originalDataUrl)
            : enhancedPages;
        if (pagesToExport.length > 0) {
          await exportScanPagesToPdf(pagesToExport, worksheet.title);
        }
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleUpdateBlockText = (blockId: string, nextText: string) => {
    if (!worksheet?.largePrint) return;
    const nextBlocks = worksheet.largePrint.blocks.map((b) =>
      b.id === blockId ? { ...b, text: nextText } : b
    );
    persistWorksheet({
      ...worksheet,
      largePrint: {
        ...worksheet.largePrint,
        blocks: nextBlocks,
      },
    });
  };

  const handleTitleChange = (nextTitle: string) => {
    if (!worksheet) return;
    const updated = { ...worksheet, title: nextTitle };
    setWorksheet(updated);
    if (nextTitle.trim()) {
      onSaveWorksheet({ ...updated, title: nextTitle.trim() });
    }
  };

  const paperStyles = useMemo(() => {
    if (prefs.paperStyle === 'cream') {
      return {
        bg: '#fffdf4',
        text: '#111111',
        muted: '#423f36',
        border: '#2c2922',
        boxBg: '#faf5e4',
      };
    }
    if (prefs.paperStyle === 'dark') {
      return {
        bg: '#121118',
        text: '#ffffff',
        muted: '#d2cde0',
        border: '#c7c1d6',
        boxBg: '#1e1b29',
      };
    }
    return {
      bg: '#ffffff',
      text: '#000000',
      muted: '#333338',
      border: '#141418',
      boxBg: '#f6f6f9',
    };
  }, [prefs.paperStyle]);

  const spacingClass =
    prefs.lineSpacing === 'extra'
      ? 'space-y-9 leading-[1.85]'
      : prefs.lineSpacing === 'roomy'
        ? 'space-y-7 leading-[1.68]'
        : 'space-y-5 leading-[1.52]';

  const displayedScanUrls =
    showOriginal && sourcePages.length > 0
      ? sourcePages.map((p) => p.originalDataUrl)
      : enhancedPages;

  const canExportOrPrint =
    (activeTab === 'scan' && displayedScanUrls.length > 0) ||
    (activeTab === 'large-print' && Boolean(worksheet?.largePrint?.blocks.length));

  return (
    <div className="min-h-full flex flex-col">
      {/* Hidden file picker for replacing/uploading another scan */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void processWorksheetFile(file);
          e.target.value = '';
        }}
      />

      {/* Top Navigation & Primary Actions Bar */}
      <header
        className="no-print sticky top-0 z-30 backdrop-blur-md border-b"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 92%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Back + Editable Title */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onExitHome();
              }}
              aria-label="Back to Home"
              className="tv-focusable h-10 px-3 rounded-xl border inline-flex items-center gap-2 text-sm font-semibold shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <ArrowLeft size={16} />
              <span className="hidden sm:inline">Home</span>
            </button>

            {worksheet ? (
              <div className="min-w-0 flex-1 max-w-md flex items-center gap-2">
                <input
                  type="text"
                  aria-label="Worksheet title"
                  value={worksheet.title}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border text-sm sm:text-base font-bold truncate"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <span
                  className="hidden md:inline-flex items-center gap-1 text-xs font-semibold px-2.5 h-7 rounded-lg shrink-0"
                  style={{
                    backgroundColor: 'var(--correct-bg)',
                    color: 'var(--correct)',
                  }}
                >
                  <CheckCircle2 size={13} />
                  Saved
                </span>
              </div>
            ) : (
              <div
                className="text-base font-bold truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                Clean Worksheet
              </div>
            )}
          </div>

          {/* Right: Upload Another, Print, Download PDF, Theme, Delete */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="tv-focusable h-10 px-3.5 rounded-xl border inline-flex items-center gap-2 text-sm font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Upload size={15} />
              <span className="hidden sm:inline">New Scan</span>
            </button>

            {canExportOrPrint && (
              <>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="tv-focusable h-10 px-3.5 rounded-xl border inline-flex items-center gap-2 text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Printer size={15} />
                  <span>Print</span>
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="tv-focusable tv-focusable-primary h-10 px-4 rounded-xl inline-flex items-center gap-2 text-sm font-semibold text-white disabled:opacity-60"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {isExportingPdf ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Download size={15} />
                  )}
                  <span>Download PDF</span>
                </button>
              </>
            )}

            <button
              type="button"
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
              {settings.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {worksheet && !confirmDelete && (
              <button
                type="button"
                aria-label="Delete worksheet"
                onClick={() => setConfirmDelete(true)}
                className="tv-focusable w-10 h-10 rounded-xl border flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <Trash2 size={16} />
              </button>
            )}

            {worksheet && confirmDelete && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking();
                    onDeleteWorksheet(worksheet.id);
                    onExitHome();
                  }}
                  className="h-10 px-3 rounded-xl text-xs font-bold text-white"
                  style={{ backgroundColor: 'var(--wrong)' }}
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-10 px-3 rounded-xl border text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Mode Switcher Bar (Cleaned Scan vs Large-Print View) */}
        {worksheet && (
          <div
            className="border-t"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
              {/* Two Big Clear Mode Tabs */}
              <div
                className="inline-flex rounded-xl p-1 border"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
                role="tablist"
                aria-label="Worksheet view mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'scan'}
                  onClick={() => setActiveTab('scan')}
                  className="h-10 px-4 rounded-lg inline-flex items-center gap-2 text-sm font-bold transition-colors"
                  style={{
                    backgroundColor:
                      activeTab === 'scan' ? 'var(--accent)' : 'transparent',
                    color: activeTab === 'scan' ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  <FileImage size={16} />
                  <span>Cleaned Scan</span>
                  {displayedScanUrls.length > 0 && (
                    <span
                      className="text-xs px-1.5 py-0.5 rounded-md"
                      style={{
                        backgroundColor:
                          activeTab === 'scan'
                            ? 'rgba(255,255,255,0.22)'
                            : 'var(--bg-surface-subtle)',
                      }}
                    >
                      {displayedScanUrls.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'large-print'}
                  onClick={() => setActiveTab('large-print')}
                  className="h-10 px-4 rounded-lg inline-flex items-center gap-2 text-sm font-bold transition-colors"
                  style={{
                    backgroundColor:
                      activeTab === 'large-print' ? 'var(--accent)' : 'transparent',
                    color:
                      activeTab === 'large-print' ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  <Type size={16} />
                  <span>Large-Print View</span>
                  {lpLoading && <Loader2 size={14} className="animate-spin" />}
                  {!lpLoading && worksheet.largePrint && (
                    <Check size={15} strokeWidth={2.8} />
                  )}
                </button>
              </div>

              {/* Contextual Controls for Active Mode */}
              {activeTab === 'scan' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  {sourcePages.length > 0 && (
                    <>
                      <div
                        className="inline-flex rounded-xl p-1 border"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {(
                          [
                            { id: 'crisp', label: 'Crisp B&W' },
                            { id: 'bold', label: 'Extra Bold' },
                            { id: 'smooth', label: 'Smooth Diagrams' },
                          ] as Array<{ id: ScanPreset; label: string }>
                        ).map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => updatePrefs({ scanPreset: preset.id })}
                            className="h-8 px-3 rounded-lg text-xs font-semibold transition-colors"
                            style={{
                              backgroundColor:
                                prefs.scanPreset === preset.id
                                  ? 'var(--accent-soft)'
                                  : 'transparent',
                              color:
                                prefs.scanPreset === preset.id
                                  ? 'var(--accent-ink)'
                                  : 'var(--text-secondary)',
                            }}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowOriginal((v) => !v)}
                        className="h-9 px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: showOriginal
                            ? 'var(--accent-soft)'
                            : 'var(--bg-canvas)',
                          borderColor: showOriginal
                            ? 'var(--accent-soft-border)'
                            : 'var(--border-subtle)',
                          color: showOriginal
                            ? 'var(--accent-ink)'
                            : 'var(--text-primary)',
                        }}
                      >
                        <Eye size={14} />
                        <span>{showOriginal ? 'Showing Original' : 'Compare Original'}</span>
                      </button>
                    </>
                  )}

                  {displayedScanUrls.length > 0 && (
                    <div
                      className="inline-flex items-center gap-1 rounded-xl border px-1.5 h-9"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <button
                        type="button"
                        aria-label="Zoom out"
                        onClick={() => setScanZoom((z) => Math.max(70, z - 15))}
                        className="w-7 h-7 rounded-lg flex items-center justify-center"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <ZoomOut size={14} />
                      </button>
                      <span
                        className="text-xs font-bold w-11 text-center"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {scanZoom}%
                      </span>
                      <button
                        type="button"
                        aria-label="Zoom in"
                        onClick={() => setScanZoom((z) => Math.min(200, z + 15))}
                        className="w-7 h-7 rounded-lg flex items-center justify-center"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <ZoomIn size={14} />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'large-print' && worksheet.largePrint && (
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Text Size Quick Controls */}
                  <div
                    className="inline-flex items-center gap-1.5 rounded-xl border px-2 h-9"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      aria-label="Smaller text"
                      onClick={() =>
                        updatePrefs({
                          fontSizePx: Math.max(18, prefs.fontSizePx - 2),
                        })
                      }
                      className="w-7 h-7 rounded-lg flex items-center justify-center"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Minus size={14} />
                    </button>
                    <span
                      className="text-xs font-bold min-w-[54px] text-center"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {prefs.fontSizePx}px
                    </span>
                    <button
                      type="button"
                      aria-label="Larger text"
                      onClick={() =>
                        updatePrefs({
                          fontSizePx: Math.min(38, prefs.fontSizePx + 2),
                        })
                      }
                      className="w-7 h-7 rounded-lg flex items-center justify-center"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  {/* Spacing Selector */}
                  <div
                    className="inline-flex rounded-xl p-1 border"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {(
                      [
                        { id: 'comfortable', label: 'Standard' },
                        { id: 'roomy', label: 'Roomy' },
                        { id: 'extra', label: 'Extra Roomy' },
                      ] as Array<{ id: WorksheetLineSpacing; label: string }>
                    ).map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => updatePrefs({ lineSpacing: sp.id })}
                        className="h-7 px-2.5 rounded-lg text-xs font-semibold"
                        style={{
                          backgroundColor:
                            prefs.lineSpacing === sp.id
                              ? 'var(--accent-soft)'
                              : 'transparent',
                          color:
                            prefs.lineSpacing === sp.id
                              ? 'var(--accent-ink)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>

                  {/* Paper Contrast Selector */}
                  <div
                    className="inline-flex rounded-xl p-1 border"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {(
                      [
                        { id: 'white', label: 'White' },
                        { id: 'cream', label: 'Cream' },
                        { id: 'dark', label: 'Dark' },
                      ] as Array<{ id: WorksheetPaperStyle; label: string }>
                    ).map((paper) => (
                      <button
                        key={paper.id}
                        type="button"
                        onClick={() => updatePrefs({ paperStyle: paper.id })}
                        className="h-7 px-2.5 rounded-lg text-xs font-semibold"
                        style={{
                          backgroundColor:
                            prefs.paperStyle === paper.id
                              ? 'var(--accent-soft)'
                              : 'transparent',
                          color:
                            prefs.paperStyle === paper.id
                              ? 'var(--accent-ink)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {paper.label}
                      </button>
                    ))}
                  </div>

                  {/* Read Aloud */}
                  <button
                    type="button"
                    onClick={handleToggleReadAloud}
                    className="h-9 px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-semibold"
                    style={{
                      backgroundColor: isSpeaking
                        ? 'var(--accent-soft)'
                        : 'var(--bg-canvas)',
                      borderColor: isSpeaking
                        ? 'var(--accent-soft-border)'
                        : 'var(--border-subtle)',
                      color: isSpeaking ? 'var(--accent-ink)' : 'var(--text-primary)',
                    }}
                  >
                    {isSpeaking ? <VolumeX size={14} /> : <Volume2 size={14} />}
                    <span>{isSpeaking ? 'Stop Reading' : 'Read Aloud'}</span>
                  </button>

                  {/* Edit Text */}
                  <button
                    type="button"
                    onClick={() => setIsEditingText((v) => !v)}
                    className="h-9 px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-semibold"
                    style={{
                      backgroundColor: isEditingText
                        ? 'var(--accent-soft)'
                        : 'var(--bg-canvas)',
                      borderColor: isEditingText
                        ? 'var(--accent-soft-border)'
                        : 'var(--border-subtle)',
                      color: isEditingText ? 'var(--accent-ink)' : 'var(--text-primary)',
                    }}
                  >
                    {isEditingText ? <Check size={14} /> : <Pencil size={14} />}
                    <span>{isEditingText ? 'Done Editing' : 'Fix Text'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Fine-tune sliders for Scan mode when live source pages are loaded */}
            {activeTab === 'scan' && sourcePages.length > 0 && !showOriginal && (
              <div
                className="border-t"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="max-w-6xl mx-auto px-4 sm:px-8 py-2 flex flex-wrap items-center gap-6 text-xs">
                  <label className="inline-flex items-center gap-3 font-semibold">
                    <span style={{ color: 'var(--text-secondary)' }}>Ink Darkness</span>
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      step={1}
                      value={prefs.scanDarkness}
                      onChange={(e) =>
                        updatePrefs({ scanDarkness: Number(e.target.value) })
                      }
                      className="w-32 accent-[var(--accent)] cursor-pointer"
                    />
                  </label>

                  <label className="inline-flex items-center gap-3 font-semibold">
                    <span style={{ color: 'var(--text-secondary)' }}>Line Sharpness</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={prefs.scanSharpness}
                      onChange={(e) =>
                        updatePrefs({ scanSharpness: Number(e.target.value) })
                      }
                      className="w-32 accent-[var(--accent)] cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Main Workspace Area */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-8">
        {/* Empty Dropzone State (if opened directly without a file yet) */}
        {!worksheet && !scanLoading && (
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
              if (file) void processWorksheetFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="no-print max-w-xl mx-auto mt-8 rounded-3xl border-2 border-dashed p-12 text-center cursor-pointer transition-colors"
            style={{
              borderColor: isDragging ? 'var(--accent-ring)' : 'var(--border-strong)',
              backgroundColor: isDragging ? 'var(--accent-soft)' : 'var(--bg-surface)',
            }}
          >
            <div
              className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-5"
              style={{
                backgroundColor: 'var(--accent)',
                color: '#ffffff',
              }}
            >
              <Sparkles size={30} />
            </div>
            <h1
              className="text-2xl font-bold mb-2"
              style={{ color: 'var(--text-primary)' }}
            >
              Clean a Blurry or Faded Worksheet
            </h1>
            <p
              className="text-base leading-relaxed max-w-md mx-auto mb-6"
              style={{ color: 'var(--text-secondary)' }}
            >
              Drop a scanned PDF or photo here. Magenta sharpens the scan into clean
              high-contrast lines and also creates an extra-large, easy-to-read version.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <span
                className="inline-flex items-center gap-2 h-11 px-6 rounded-xl font-semibold text-sm text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Upload size={16} />
                <span>Choose PDF or Image</span>
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLoadSampleLargePrint();
                }}
                className="inline-flex items-center gap-2 h-11 px-5 rounded-xl border text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <FileText size={16} />
                <span>Try a Sample Page</span>
              </button>
            </div>
            {scanError && (
              <p
                className="mt-5 text-sm font-semibold"
                style={{ color: 'var(--wrong)' }}
              >
                {scanError}
              </p>
            )}
          </div>
        )}

        {/* CLEANED SCAN TAB */}
        {worksheet && activeTab === 'scan' && (
          <div className="space-y-6">
            {scanLoading && (
              <div
                className="no-print max-w-md mx-auto my-12 rounded-2xl border p-8 text-center space-y-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Loader2
                  size={32}
                  className="animate-spin mx-auto"
                  style={{ color: 'var(--accent)' }}
                />
                <div
                  className="text-lg font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Sharpening & cleaning your scan…
                </div>
                <div
                  className="h-2.5 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${scanProgress}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
              </div>
            )}

            {!scanLoading && scanError && (
              <div
                className="no-print max-w-lg mx-auto rounded-2xl border p-8 text-center space-y-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--wrong-border)',
                }}
              >
                <div className="text-lg font-bold" style={{ color: 'var(--wrong)' }}>
                  Couldn’t clean that file
                </div>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {scanError}
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-10 px-5 rounded-xl font-semibold text-sm text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  Choose Another File
                </button>
              </div>
            )}

            {!scanLoading && !scanError && displayedScanUrls.length === 0 && (
              <div
                className="no-print max-w-lg mx-auto rounded-2xl border p-8 text-center space-y-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="text-lg font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Original scan preview isn’t saved on this device
                </div>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Your Large-Print version is ready in the next tab, or you can re-upload the
                  original PDF/image to sharpen the scan again.
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  {worksheet.largePrint && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('large-print')}
                      className="h-10 px-5 rounded-xl font-semibold text-sm text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      Open Large-Print View
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-10 px-5 rounded-xl border font-semibold text-sm"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Upload Scan Again
                  </button>
                </div>
              </div>
            )}

            {!scanLoading && displayedScanUrls.length > 0 && (
              <div className="space-y-8 print-pages">
                {displayedScanUrls.map((url, idx) => (
                  <figure
                    key={idx}
                    className="mx-auto print-page-break"
                    style={{
                      width: `${Math.min(100, scanZoom)}%`,
                      maxWidth: scanZoom > 100 ? `${scanZoom}%` : '900px',
                    }}
                  >
                    <div className="no-print flex items-center justify-between mb-2 px-1">
                      <span
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Page {idx + 1} of {displayedScanUrls.length}
                        {showOriginal ? ' · Original Scan' : ' · Cleaned & Sharpened'}
                      </span>
                    </div>
                    <div
                      className="rounded-2xl overflow-hidden border bg-white print-sheet"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        boxShadow: 'var(--shadow-modal)',
                      }}
                    >
                      <img
                        src={url}
                        alt={`${worksheet.title} - Page ${idx + 1}`}
                        className="w-full h-auto block"
                      />
                    </div>
                  </figure>
                ))}
              </div>
            )}
          </div>
        )}

        {/* LARGE-PRINT REBUILT TAB */}
        {worksheet && activeTab === 'large-print' && (
          <div>
            {lpLoading && (
              <div
                className="no-print max-w-md mx-auto my-12 rounded-2xl border p-8 text-center space-y-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Loader2
                  size={32}
                  className="animate-spin mx-auto"
                  style={{ color: 'var(--accent)' }}
                />
                <div
                  className="text-lg font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Building your extra-large, easy-to-read worksheet…
                </div>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Reading every line and rebuilding it with clean, crisp fonts and wide
                  spacing. You can also check the Cleaned Scan tab right away!
                </p>
              </div>
            )}

            {!lpLoading && !worksheet.largePrint && (
              <div
                className="no-print max-w-lg mx-auto my-10 rounded-2xl border p-8 text-center space-y-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  <Type size={24} />
                </div>
                <div
                  className="text-lg font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {lpMissingKey
                    ? 'Large-Print retyping is live on the online site'
                    : 'Large-Print version isn’t ready yet'}
                </div>
                <p
                  className="text-sm leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {lpError ||
                    'Upload a PDF or image to rebuild it into crisp, extra-large print.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  {activeSourceFile && !lpMissingKey && (
                    <button
                      type="button"
                      onClick={() =>
                        void runLargePrintRebuild(activeSourceFile, worksheet.id)
                      }
                      className="inline-flex items-center gap-2 h-10 px-5 rounded-xl font-semibold text-sm text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <RotateCcw size={15} />
                      <span>Try Again</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleLoadSampleLargePrint}
                    className="inline-flex items-center gap-2 h-10 px-5 rounded-xl font-semibold text-sm text-white"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Sparkles size={15} />
                    <span>Preview Sample Large-Print Page</span>
                  </button>
                </div>
              </div>
            )}

            {!lpLoading && worksheet.largePrint && (
              <article
                className="mx-auto rounded-2xl border p-6 sm:p-12 print-sheet print-large-print"
                style={{
                  backgroundColor: paperStyles.bg,
                  color: paperStyles.text,
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-modal)',
                  fontSize: `${prefs.fontSizePx}px`,
                }}
              >
                {/* Worksheet Title Header */}
                <header
                  className="pb-6 mb-8 border-b-2"
                  style={{ borderColor: paperStyles.border }}
                >
                  <h1
                    className="font-extrabold tracking-tight leading-tight"
                    style={{ fontSize: `${Math.round(prefs.fontSizePx * 1.38)}px` }}
                  >
                    {worksheet.title}
                  </h1>
                  {(worksheet.subject || worksheet.largePrint.subtitle) && (
                    <p
                      className="mt-2 font-semibold"
                      style={{
                        color: paperStyles.muted,
                        fontSize: `${Math.max(16, Math.round(prefs.fontSizePx * 0.78))}px`,
                      }}
                    >
                      {[worksheet.subject, worksheet.largePrint.subtitle]
                        .filter(Boolean)
                        .join('  •  ')}
                    </p>
                  )}
                </header>

                {/* Rebuilt Accessible Content Blocks */}
                <div className={spacingClass}>
                  {worksheet.largePrint.blocks.map((block) => (
                    <section key={block.id} className="print-avoid-break">
                      {block.type === 'heading' && (
                        <h2
                          className="font-extrabold pt-2"
                          style={{
                            fontSize: `${Math.round(prefs.fontSizePx * 1.18)}px`,
                          }}
                        >
                          {isEditingText ? (
                            <input
                              type="text"
                              value={block.text}
                              onChange={(e) =>
                                handleUpdateBlockText(block.id, e.target.value)
                              }
                              className="w-full px-3 py-2 rounded-lg border-2"
                              style={{
                                backgroundColor: paperStyles.boxBg,
                                borderColor: paperStyles.border,
                                color: paperStyles.text,
                              }}
                            />
                          ) : (
                            <MathText text={block.text} />
                          )}
                        </h2>
                      )}

                      {block.type === 'directions' && (
                        <div
                          className="rounded-2xl border-2 px-5 py-4 font-semibold"
                          style={{
                            backgroundColor: paperStyles.boxBg,
                            borderColor: paperStyles.border,
                          }}
                        >
                          <div
                            className="uppercase tracking-wider font-extrabold mb-1"
                            style={{
                              fontSize: `${Math.max(14, Math.round(prefs.fontSizePx * 0.65))}px`,
                              color: paperStyles.muted,
                            }}
                          >
                            Directions
                          </div>
                          {isEditingText ? (
                            <textarea
                              rows={2}
                              value={block.text}
                              onChange={(e) =>
                                handleUpdateBlockText(block.id, e.target.value)
                              }
                              className="w-full px-3 py-2 rounded-lg border"
                              style={{
                                backgroundColor: paperStyles.bg,
                                borderColor: paperStyles.border,
                                color: paperStyles.text,
                              }}
                            />
                          ) : (
                            <MathText text={block.text} />
                          )}
                        </div>
                      )}

                      {block.type === 'word_bank' && (
                        <div
                          className="rounded-2xl border-2 px-5 py-4"
                          style={{
                            backgroundColor: paperStyles.boxBg,
                            borderColor: paperStyles.border,
                          }}
                        >
                          <div
                            className="uppercase tracking-wider font-extrabold mb-3"
                            style={{
                              fontSize: `${Math.max(14, Math.round(prefs.fontSizePx * 0.65))}px`,
                              color: paperStyles.muted,
                            }}
                          >
                            {block.text || 'Word Bank'}
                          </div>
                          {block.items && (
                            <div className="flex flex-wrap gap-3">
                              {block.items.map((word, idx) => (
                                <span
                                  key={idx}
                                  className="px-4 py-1.5 rounded-xl border-2 font-bold"
                                  style={{
                                    backgroundColor: paperStyles.bg,
                                    borderColor: paperStyles.border,
                                  }}
                                >
                                  <MathText text={word} />
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {block.type === 'visual_note' && (
                        <div
                          className="rounded-2xl border-2 border-dashed px-5 py-4 font-medium"
                          style={{
                            backgroundColor: paperStyles.boxBg,
                            borderColor: paperStyles.muted,
                          }}
                        >
                          <div
                            className="uppercase tracking-wider font-extrabold mb-1"
                            style={{
                              fontSize: `${Math.max(14, Math.round(prefs.fontSizePx * 0.65))}px`,
                              color: paperStyles.muted,
                            }}
                          >
                            Picture / Diagram on Original Page
                          </div>
                          <MathText text={block.text} />
                        </div>
                      )}

                      {(block.type === 'question' ||
                        block.type === 'paragraph' ||
                        block.type === 'list') && (
                        <div className="space-y-3">
                          <div
                            className={
                              block.type === 'question'
                                ? 'font-bold flex items-start gap-3'
                                : 'font-normal'
                            }
                          >
                            {block.number && (
                              <span
                                className="inline-flex items-center justify-center rounded-xl px-3 py-0.5 border-2 font-extrabold shrink-0"
                                style={{
                                  borderColor: paperStyles.border,
                                  backgroundColor: paperStyles.boxBg,
                                }}
                              >
                                {block.number}
                              </span>
                            )}
                            <div className="flex-1 min-w-0">
                              {isEditingText ? (
                                <textarea
                                  rows={2}
                                  value={block.text}
                                  onChange={(e) =>
                                    handleUpdateBlockText(block.id, e.target.value)
                                  }
                                  className="w-full px-3 py-2 rounded-lg border-2 font-medium"
                                  style={{
                                    backgroundColor: paperStyles.boxBg,
                                    borderColor: paperStyles.border,
                                    color: paperStyles.text,
                                  }}
                                />
                              ) : (
                                <MathText text={block.text} />
                              )}
                            </div>
                          </div>

                          {block.choices && block.choices.length > 0 && (
                            <ul className="pl-4 sm:pl-10 space-y-2.5">
                              {block.choices.map((choice, cIdx) => (
                                <li
                                  key={cIdx}
                                  className="rounded-xl border-2 px-4 py-2.5 font-semibold"
                                  style={{
                                    borderColor: paperStyles.border,
                                    backgroundColor: paperStyles.bg,
                                  }}
                                >
                                  <MathText text={choice} />
                                </li>
                              ))}
                            </ul>
                          )}

                          {block.items && block.items.length > 0 && (
                            <ul className="pl-6 space-y-2 list-disc">
                              {block.items.map((item, iIdx) => (
                                <li key={iIdx}>
                                  <MathText text={item} />
                                </li>
                              ))}
                            </ul>
                          )}

                          {block.answerLines && block.answerLines > 0 && (
                            <div className="pt-2 space-y-8 pl-2 sm:pl-10">
                              {Array.from({ length: block.answerLines }).map((_, ln) => (
                                <div
                                  key={ln}
                                  className="border-b-2 h-6"
                                  style={{ borderColor: paperStyles.border }}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  ))}
                </div>
              </article>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
