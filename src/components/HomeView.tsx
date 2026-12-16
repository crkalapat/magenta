import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Settings,
  Sun,
  Moon,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  ArrowUpDown,
  Tag,
  ChevronDown,
  LogOut,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AppSettings,
  AuthUser,
  CleanedWorksheetDocument,
  TestDocument,
} from '../../shared/types';
import { formatRelativeTime } from '../lib/storage';
import { BrandMark } from './BrandMark';

interface HomeViewProps {
  user: AuthUser;
  tests: TestDocument[];
  worksheets: CleanedWorksheetDocument[];
  settings: AppSettings;
  onFileSelected: (file: File) => void;
  onWorksheetFileSelected: (file: File) => void;
  onOpenTest: (testId: string) => void;
  onOpenWorksheet: (worksheetId: string) => void;
  onEditTest: (testId: string) => void;
  onDeleteWorksheet: (worksheetId: string) => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
  isModalOpen: boolean;
}

type FocusZone = 'header' | 'grid';
type SortOption = 'recent' | 'newest' | 'oldest' | 'title';
type LibraryItem =
  | { kind: 'test'; item: TestDocument }
  | { kind: 'worksheet'; item: CleanedWorksheetDocument };

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  tests,
  worksheets,
  settings,
  onFileSelected,
  onWorksheetFileSelected,
  onOpenTest,
  onOpenWorksheet,
  onEditTest,
  onDeleteWorksheet,
  onOpenSettings,
  onToggleTheme,
  onSignOut,
  isModalOpen,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');

  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const t of tests) {
      const s = t.subject?.trim();
      if (s) set.add(s);
    }
    for (const w of worksheets) {
      const s = w.subject?.trim();
      if (s) set.add(s);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tests, worksheets]);

  // Reset subject filter if the filtered subject no longer exists
  useEffect(() => {
    if (subjectFilter !== 'all' && !subjects.includes(subjectFilter)) {
      setSubjectFilter('all');
    }
  }, [subjectFilter, subjects]);

  const visibleItems = useMemo<LibraryItem[]>(() => {
    const combined: LibraryItem[] = [
      ...tests.map((item): LibraryItem => ({ kind: 'test', item })),
      ...worksheets.map((item): LibraryItem => ({ kind: 'worksheet', item })),
    ];

    const filtered =
      subjectFilter === 'all'
        ? combined
        : combined.filter((entry) => (entry.item.subject?.trim() || '') === subjectFilter);

    const sorted = [...filtered];
    if (sortBy === 'recent') {
      sorted.sort((a, b) => b.item.lastOpenedAt - a.item.lastOpenedAt);
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => b.item.createdAt - a.item.createdAt);
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => a.item.createdAt - b.item.createdAt);
    } else if (sortBy === 'title') {
      sorted.sort((a, b) => a.item.title.localeCompare(b.item.title));
    }
    return sorted;
  }, [tests, worksheets, subjectFilter, sortBy]);

  // Grid items: index 0 is "New Test", index 1 is "Clean Worksheet", indices 2..N are saved items
  const totalGridItems = visibleItems.length + 2;
  const [zone, setZone] = useState<FocusZone>('grid');
  const [headerIdx, setHeaderIdx] = useState(0); // 0 = Theme, 1 = Settings, 2 = Sign Out
  const [gridIdx, setGridIdx] = useState(0);
  const [columns, setColumns] = useState(3);
  const [isDraggingOverNew, setIsDraggingOverNew] = useState(false);
  const [isDraggingOverClean, setIsDraggingOverClean] = useState(false);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const tileRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const headerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cleanFileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerNewTest = () => {
    fileInputRef.current?.click();
  };

  const triggerCleanWorksheet = () => {
    cleanFileInputRef.current?.click();
  };

  // Clamp grid index if items are deleted
  useEffect(() => {
    if (gridIdx >= totalGridItems) {
      setGridIdx(Math.max(0, totalGridItems - 1));
    }
  }, [totalGridItems, gridIdx]);

  // Measure actual CSS grid column count for true 2D spatial navigation
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;

    const measure = () => {
      const style = window.getComputedStyle(el);
      const cols = style.gridTemplateColumns.split(' ').filter(Boolean).length;
      if (cols >= 1) setColumns(cols);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Scroll active grid tile smoothly into view
  useEffect(() => {
    if (isModalOpen) return;
    if (zone === 'grid') {
      const target = tileRefs.current[gridIdx];
      target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [zone, gridIdx, isModalOpen]);

  // 4-arrow + Enter smart-TV keyboard navigation
  useEffect(() => {
    if (isModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }

      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'Enter'
      ) {
        e.preventDefault();
      } else {
        return;
      }

      if (zone === 'header') {
        if (e.key === 'ArrowLeft') {
          setHeaderIdx((i) => Math.max(0, i - 1));
        } else if (e.key === 'ArrowRight') {
          setHeaderIdx((i) => Math.min(2, i + 1));
        } else if (e.key === 'ArrowDown') {
          setZone('grid');
        } else if (e.key === 'Enter') {
          if (headerIdx === 0) onToggleTheme();
          else if (headerIdx === 1) onOpenSettings();
          else onSignOut();
        }
        return;
      }

      // zone === 'grid'
      if (e.key === 'ArrowLeft') {
        setGridIdx((i) => (i > 0 ? i - 1 : i));
      } else if (e.key === 'ArrowRight') {
        setGridIdx((i) => (i < totalGridItems - 1 ? i + 1 : i));
      } else if (e.key === 'ArrowUp') {
        if (gridIdx - columns >= 0) {
          setGridIdx(gridIdx - columns);
        } else {
          setZone('header');
        }
      } else if (e.key === 'ArrowDown') {
        if (gridIdx + columns < totalGridItems) {
          setGridIdx(gridIdx + columns);
        } else if (Math.floor(gridIdx / columns) < Math.floor((totalGridItems - 1) / columns)) {
          // Jump to last item on final partial row
          setGridIdx(totalGridItems - 1);
        }
      } else if (e.key === 'Enter') {
        if (gridIdx === 0) {
          triggerNewTest();
        } else if (gridIdx === 1) {
          triggerCleanWorksheet();
        } else {
          const entry = visibleItems[gridIdx - 2];
          if (entry?.kind === 'test') {
            onOpenTest(entry.item.id);
          } else if (entry?.kind === 'worksheet') {
            onOpenWorksheet(entry.item.id);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isModalOpen,
    zone,
    headerIdx,
    gridIdx,
    columns,
    totalGridItems,
    visibleItems,
    onOpenTest,
    onOpenWorksheet,
    onOpenSettings,
    onToggleTheme,
    onSignOut,
  ]);

  return (
    <div className="min-h-full flex flex-col">
      {/* Calm, uncluttered header */}
      <header
        className="sticky top-0 z-20 backdrop-blur-md border-b"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 88%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <BrandMark />

          <div className="flex items-center gap-2">
            <button
              ref={(el) => {
                headerRefs.current[0] = el;
              }}
              type="button"
              data-focused={zone === 'header' && headerIdx === 0}
              onMouseEnter={() => {
                setZone('header');
                setHeaderIdx(0);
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

            <button
              ref={(el) => {
                headerRefs.current[1] = el;
              }}
              type="button"
              data-focused={zone === 'header' && headerIdx === 1}
              onMouseEnter={() => {
                setZone('header');
                setHeaderIdx(1);
              }}
              onClick={onOpenSettings}
              aria-label="Settings"
              className="tv-focusable w-10 h-10 rounded-xl border flex items-center justify-center"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Settings size={17} />
            </button>

            <button
              ref={(el) => {
                headerRefs.current[2] = el;
              }}
              type="button"
              data-focused={zone === 'header' && headerIdx === 2}
              onMouseEnter={() => {
                setZone('header');
                setHeaderIdx(2);
              }}
              onClick={onSignOut}
              aria-label={`Sign out (${user.email})`}
              title={`Sign out (${user.email})`}
              className="tv-focusable h-10 pl-1.5 pr-3 rounded-xl border inline-flex items-center gap-2 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {user.picture ? (
                <img
                  src={user.picture}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover"
                />
              ) : (
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold uppercase"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  {(user.name || user.email).slice(0, 1)}
                </span>
              )}
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-8 sm:py-11">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <h1
            className="text-2xl sm:text-3xl font-bold"
            style={{ color: 'var(--text-primary)' }}
          >
            Tests &amp; Worksheets
          </h1>

          {(tests.length > 0 || worksheets.length > 0) && (
            <div className="flex items-center gap-2.5">
              {subjects.length > 0 && (
                <div className="relative">
                  <Tag
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <select
                    aria-label="Filter by subject"
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    className="appearance-none h-9 pl-8 pr-8 rounded-xl border text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor:
                        subjectFilter !== 'all'
                          ? 'var(--accent-soft-border)'
                          : 'var(--border-subtle)',
                      color:
                        subjectFilter !== 'all'
                          ? 'var(--accent-ink)'
                          : 'var(--text-primary)',
                    }}
                  >
                    <option value="all">All subjects</option>
                    {subjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  />
                </div>
              )}

              <div className="relative">
                <ArrowUpDown
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                />
                <select
                  aria-label="Sort library"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="appearance-none h-9 pl-8 pr-8 rounded-xl border text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="recent">Most recent</option>
                  <option value="newest">Newest created</option>
                  <option value="oldest">Oldest created</option>
                  <option value="title">Title A–Z</option>
                </select>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Grid: "New Test" (slot 0), "Clean Worksheet" (slot 1), followed by saved items */}
        <div
          ref={gridRef}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
          role="grid"
          aria-label="Tests and worksheets library"
        >
          {/* Hidden file picker for instant PDF test upload */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onFileSelected(file);
              e.target.value = '';
            }}
          />

          {/* Hidden file picker for instant blurry PDF / scan cleanup */}
          <input
            ref={cleanFileInputRef}
            type="file"
            accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onWorksheetFileSelected(file);
              e.target.value = '';
            }}
          />

          {/* Slot 0: New Test Button */}
          <button
            ref={(el) => {
              tileRefs.current[0] = el;
            }}
            type="button"
            data-focused={zone === 'grid' && gridIdx === 0}
            onMouseEnter={() => {
              setZone('grid');
              setGridIdx(0);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOverNew(true);
            }}
            onDragLeave={() => setIsDraggingOverNew(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOverNew(false);
              const file = e.dataTransfer.files?.[0];
              if (file) onFileSelected(file);
            }}
            onClick={triggerNewTest}
            className="tv-focusable tv-focusable-card new-test-card group text-left rounded-2xl p-6 min-h-[196px] flex flex-col justify-between border-2"
            style={
              isDraggingOverNew
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-ring)',
                    borderStyle: 'solid',
                  }
                : undefined
            }
          >
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105"
              style={{
                backgroundColor: 'var(--accent)',
                color: '#ffffff',
              }}
            >
              <Plus size={26} strokeWidth={2.4} />
            </div>

            <div className="mt-8">
              <div
                className="text-xl font-bold"
                style={{ color: 'var(--text-primary)' }}
              >
                New Test
              </div>
              <div className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Upload PDF
              </div>
            </div>
          </button>

          {/* Slot 1: Clean Worksheet Button */}
          <button
            ref={(el) => {
              tileRefs.current[1] = el;
            }}
            type="button"
            data-focused={zone === 'grid' && gridIdx === 1}
            onMouseEnter={() => {
              setZone('grid');
              setGridIdx(1);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOverClean(true);
            }}
            onDragLeave={() => setIsDraggingOverClean(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOverClean(false);
              const file = e.dataTransfer.files?.[0];
              if (file) onWorksheetFileSelected(file);
            }}
            onClick={triggerCleanWorksheet}
            className="tv-focusable tv-focusable-card new-test-card group text-left rounded-2xl p-6 min-h-[196px] flex flex-col justify-between border-2"
            style={
              isDraggingOverClean
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-ring)',
                    borderStyle: 'solid',
                  }
                : undefined
            }
          >
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105"
              style={{
                backgroundColor: 'var(--accent)',
                color: '#ffffff',
              }}
            >
              <Sparkles size={24} strokeWidth={2.2} />
            </div>

            <div className="mt-8">
              <div
                className="text-xl font-bold"
                style={{ color: 'var(--text-primary)' }}
              >
                Clean Worksheet
              </div>
              <div className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Fix blurry PDF or scan
              </div>
            </div>
          </button>

          {/* Slots 2..N: Saved Tests & Cleaned Worksheets */}
          {visibleItems.map((entry, idx) => {
            const tileIndex = idx + 2;
            const isFocused = zone === 'grid' && gridIdx === tileIndex;
            const displayTime =
              sortBy === 'newest' || sortBy === 'oldest'
                ? entry.item.createdAt
                : entry.item.lastOpenedAt;

            if (entry.kind === 'worksheet') {
              const ws = entry.item;
              return (
                <div key={ws.id} className="relative group">
                  <button
                    ref={(el) => {
                      tileRefs.current[tileIndex] = el;
                    }}
                    type="button"
                    data-focused={isFocused}
                    onMouseEnter={() => {
                      setZone('grid');
                      setGridIdx(tileIndex);
                    }}
                    onClick={() => onOpenWorksheet(ws.id)}
                    className="tv-focusable tv-focusable-card w-full h-full text-left rounded-2xl pt-5 px-6 pb-6 min-h-[196px] flex flex-col justify-between border"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    {/* Card Top Meta */}
                    <div className="h-8 flex items-center justify-between gap-3 pr-10">
                      <span
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 h-7 rounded-lg truncate min-w-0"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-ink)',
                        }}
                      >
                        <Sparkles size={12} className="shrink-0" />
                        <span className="truncate">
                          {ws.subject || 'Clean Worksheet'}
                        </span>
                      </span>
                      <span
                        className="text-xs font-semibold shrink-0 whitespace-nowrap"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {ws.pageCount} {ws.pageCount === 1 ? 'page' : 'pages'}
                      </span>
                    </div>

                    {/* Card Title */}
                    <div className="my-5">
                      <h2
                        className="text-lg font-bold leading-snug line-clamp-2"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {ws.title}
                      </h2>
                    </div>

                    {/* Card Footer */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                        {ws.largePrint && (
                          <span style={{ color: 'var(--correct)' }}>Large Print</span>
                        )}
                        {ws.savedScanPages && ws.savedScanPages.length > 0 && (
                          <span style={{ color: 'var(--text-secondary)' }}>
                            {ws.largePrint ? '· Cleaned Scan' : 'Cleaned Scan'}
                          </span>
                        )}
                      </div>
                      <div
                        className="flex items-center gap-1.5 text-xs"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Clock size={12} />
                        <span>{formatRelativeTime(displayTime)}</span>
                      </div>
                    </div>
                  </button>

                  {/* Delete worksheet button */}
                  <button
                    type="button"
                    aria-label={`Delete ${ws.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteWorksheet(ws.id);
                    }}
                    className="absolute top-5 right-5 z-20 w-8 h-8 rounded-lg flex items-center justify-center opacity-60 hover:opacity-100 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    style={{
                      backgroundColor: 'var(--bg-surface-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            }

            const test = entry.item;
            const answeredCount = Object.keys(test.progress?.answers || {}).length;
            const totalCount = test.questions.length;
            const progressPct = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;
            const bestScore = test.progress?.bestScore;

            return (
              <div key={test.id} className="relative group">
                <button
                  ref={(el) => {
                    tileRefs.current[tileIndex] = el;
                  }}
                  type="button"
                  data-focused={isFocused}
                  onMouseEnter={() => {
                    setZone('grid');
                    setGridIdx(tileIndex);
                  }}
                  onClick={() => onOpenTest(test.id)}
                  className="tv-focusable tv-focusable-card w-full h-full text-left rounded-2xl pt-5 px-6 pb-6 min-h-[196px] flex flex-col justify-between border"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-subtle)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  {/* Card Top Meta */}
                  <div className="h-8 flex items-center justify-between gap-3 pr-10">
                    <span
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 h-7 rounded-lg truncate min-w-0"
                      style={{
                        backgroundColor: 'var(--bg-surface-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {test.isSample ? (
                        <BookOpen size={12} className="shrink-0" />
                      ) : (
                        <FileText size={12} className="shrink-0" />
                      )}
                      <span className="truncate">
                        {test.subject || (test.isSample ? 'Sample' : 'PDF')}
                      </span>
                    </span>
                    <span
                      className="text-xs font-semibold shrink-0 whitespace-nowrap"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {totalCount} {totalCount === 1 ? 'question' : 'questions'}
                    </span>
                  </div>

                  {/* Card Title */}
                  <div className="my-5">
                    <h2
                      className="text-lg font-bold leading-snug line-clamp-2"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {test.title}
                    </h2>
                  </div>

                  {/* Card Progress & Last Opened */}
                  <div className="space-y-2.5">
                    {bestScore && (
                      <div
                        className="inline-flex items-center gap-1 text-xs font-semibold"
                        style={{ color: 'var(--correct)' }}
                      >
                        <CheckCircle2 size={13} />
                        {bestScore.correct}/{bestScore.total} (
                        {Math.round((bestScore.correct / bestScore.total) * 100)}%)
                      </div>
                    )}

                    {answeredCount > 0 && (
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span
                            className="font-medium"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {answeredCount}/{totalCount}
                          </span>
                          <span
                            className="font-semibold"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {progressPct}%
                          </span>
                        </div>
                        <div
                          className="h-1.5 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${progressPct}%`,
                              backgroundColor: bestScore ? 'var(--correct)' : 'var(--accent)',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div
                      className="flex items-center gap-1.5 text-xs"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Clock size={12} />
                      <span>{formatRelativeTime(displayTime)}</span>
                    </div>
                  </div>
                </button>

                {/* Edit gear button in top-right corner */}
                <button
                  type="button"
                  aria-label={`Edit ${test.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditTest(test.id);
                  }}
                  className="absolute top-5 right-5 z-20 w-8 h-8 rounded-lg flex items-center justify-center opacity-60 hover:opacity-100 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                  style={{
                    backgroundColor: 'var(--bg-surface-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Settings size={15} />
                </button>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
};
