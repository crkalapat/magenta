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
  Home,
  ArrowRight,
  Filter,
  Keyboard,
  BarChart3,
  CloudUpload,
  Download,
} from 'lucide-react';
import type {
  AppSettings,
  AppTabId,
  AuthUser,
  CleanedWorksheetDocument,
  LessonDocument,
  LessonSessionRecord,
  LessonType,
  TestDocument,
} from '../../shared/types';
import {
  FEATURE_TABS,
  HOME_ACTIONS,
  LESSON_TYPE_OPTIONS,
  getLessonTypeLabel,
} from '../lib/features';
import {
  formatPromptLevelLabel,
  type DriveSyncResult,
} from '../lib/googleDriveSync';
import { formatRelativeTime } from '../lib/storage';
import { BrandMark } from './BrandMark';

interface HomeViewProps {
  user: AuthUser;
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  tests: TestDocument[];
  worksheets: CleanedWorksheetDocument[];
  lessons: LessonDocument[];
  progressRecords: LessonSessionRecord[];
  settings: AppSettings;
  driveSyncStatus?: {
    state: 'idle' | 'saving' | 'saved' | 'error';
    message?: string;
    webViewLink?: string;
  };
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onSyncProgressToDrive: () => Promise<DriveSyncResult>;
  onDownloadProgressCsv: () => void;
  onFileSelected: (file: File) => void;
  onWorksheetFileSelected: (file: File) => void;
  onOpenNewLesson: () => void;
  onLoadSampleLesson: () => void;
  onOpenTest: (testId: string) => void;
  onOpenWorksheet: (worksheetId: string) => void;
  onOpenLesson: (lessonId: string) => void;
  onEditTest: (testId: string) => void;
  onDeleteWorksheet: (worksheetId: string) => void;
  onDeleteLesson: (lessonId: string) => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
  isModalOpen: boolean;
}

type FocusZone = 'header' | 'grid';
type SortOption = 'recent' | 'newest' | 'oldest' | 'title';
type RecentEntry =
  | { kind: 'lesson'; item: LessonDocument }
  | { kind: 'test'; item: TestDocument }
  | { kind: 'worksheet'; item: CleanedWorksheetDocument };

function TabIcon({ id, size = 15 }: { id: AppTabId; size?: number }) {
  if (id === 'home') return <Home size={size} />;
  if (id === 'tests') return <FileText size={size} />;
  if (id === 'worksheets') return <Sparkles size={size} />;
  return <BookOpen size={size} />;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  activeTab,
  onSelectTab,
  tests,
  worksheets,
  lessons,
  progressRecords,
  settings,
  driveSyncStatus,
  onUpdateSettings,
  onSyncProgressToDrive,
  onDownloadProgressCsv,
  onFileSelected,
  onWorksheetFileSelected,
  onOpenNewLesson,
  onLoadSampleLesson,
  onOpenTest,
  onOpenWorksheet,
  onOpenLesson,
  onEditTest,
  onDeleteWorksheet,
  onDeleteLesson,
  onOpenSettings,
  onToggleTheme,
  onSignOut,
  isModalOpen,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [lessonTypeFilter, setLessonTypeFilter] = useState<LessonType | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [showProgressPanel, setShowProgressPanel] = useState(false);

  // Reset filters cleanly when switching tabs
  useEffect(() => {
    setSubjectFilter('all');
    setLessonTypeFilter('all');
    if (activeTab !== 'lessons') {
      setShowProgressPanel(false);
    }
  }, [activeTab]);

  const activeTabSubjects = useMemo(() => {
    const set = new Set<string>();
    const list =
      activeTab === 'tests'
        ? tests
        : activeTab === 'worksheets'
          ? worksheets
          : activeTab === 'lessons'
            ? lessons
            : [];
    for (const item of list) {
      const s = item.subject?.trim();
      if (s) set.add(s);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeTab, tests, worksheets, lessons]);

  useEffect(() => {
    if (subjectFilter !== 'all' && !activeTabSubjects.includes(subjectFilter)) {
      setSubjectFilter('all');
    }
  }, [subjectFilter, activeTabSubjects]);

  const sortItems = <T extends { createdAt: number; lastOpenedAt: number; title: string }>(
    items: T[]
  ): T[] => {
    const sorted = [...items];
    if (sortBy === 'recent') {
      sorted.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => b.createdAt - a.createdAt);
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => a.createdAt - b.createdAt);
    } else {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    }
    return sorted;
  };

  const visibleTests = useMemo(() => {
    const filtered =
      subjectFilter === 'all'
        ? tests
        : tests.filter((t) => (t.subject?.trim() || '') === subjectFilter);
    return sortItems(filtered);
  }, [tests, subjectFilter, sortBy]);

  const visibleWorksheets = useMemo(() => {
    const filtered =
      subjectFilter === 'all'
        ? worksheets
        : worksheets.filter((w) => (w.subject?.trim() || '') === subjectFilter);
    return sortItems(filtered);
  }, [worksheets, subjectFilter, sortBy]);

  const visibleLessons = useMemo(() => {
    const byType =
      lessonTypeFilter === 'all'
        ? lessons
        : lessons.filter((l) => l.lessonType === lessonTypeFilter);
    const bySubject =
      subjectFilter === 'all'
        ? byType
        : byType.filter((l) => (l.subject?.trim() || '') === subjectFilter);
    return sortItems(bySubject);
  }, [lessons, lessonTypeFilter, subjectFilter, sortBy]);

  const lessonTypeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: lessons.length };
    for (const opt of LESSON_TYPE_OPTIONS) counts[opt.id] = 0;
    for (const l of lessons) {
      counts[l.lessonType] = (counts[l.lessonType] || 0) + 1;
    }
    return counts;
  }, [lessons]);

  const homeRecents = useMemo<RecentEntry[]>(() => {
    const combined: RecentEntry[] = [
      ...lessons.map((item): RecentEntry => ({ kind: 'lesson', item })),
      ...tests.map((item): RecentEntry => ({ kind: 'test', item })),
      ...worksheets.map((item): RecentEntry => ({ kind: 'worksheet', item })),
    ];
    combined.sort((a, b) => b.item.lastOpenedAt - a.item.lastOpenedAt);
    return combined.slice(0, 6);
  }, [lessons, tests, worksheets]);

  // Smart-TV 2D focus management
  // Header indices: 0..(FEATURE_TABS.length - 1) = Nav Tabs, followed by Theme, Settings, Sign Out
  const headerItemCount = FEATURE_TABS.length + 3;
  const totalGridItems =
    activeTab === 'home'
      ? HOME_ACTIONS.length + homeRecents.length
      : activeTab === 'tests'
        ? 1 + visibleTests.length
        : activeTab === 'worksheets'
          ? 1 + visibleWorksheets.length
          : 1 + (lessons.length === 0 ? 1 : visibleLessons.length);

  const [zone, setZone] = useState<FocusZone>('grid');
  const [headerIdx, setHeaderIdx] = useState(0);
  const [gridIdx, setGridIdx] = useState(0);
  const [columns, setColumns] = useState(3);
  const [isDraggingOverNew, setIsDraggingOverNew] = useState(false);
  const [isDraggingOverClean, setIsDraggingOverClean] = useState(false);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const tileRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cleanFileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerNewTest = () => fileInputRef.current?.click();
  const triggerCleanWorksheet = () => cleanFileInputRef.current?.click();

  // Clamp gridIdx on tab/item count changes
  useEffect(() => {
    setGridIdx((prev) => Math.min(prev, Math.max(0, totalGridItems - 1)));
  }, [totalGridItems, activeTab]);

  // Measure actual CSS grid column count for 2D spatial navigation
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
  }, [activeTab]);

  useEffect(() => {
    if (isModalOpen) return;
    if (zone === 'grid') {
      tileRefs.current[gridIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [zone, gridIdx, isModalOpen]);

  // 4-arrow + Enter Smart-TV keyboard navigation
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
          setHeaderIdx((i) => Math.min(headerItemCount - 1, i + 1));
        } else if (e.key === 'ArrowDown') {
          setZone('grid');
          setGridIdx(0);
        } else if (e.key === 'Enter') {
          if (headerIdx < FEATURE_TABS.length) {
            onSelectTab(FEATURE_TABS[headerIdx].id);
          } else if (headerIdx === FEATURE_TABS.length) {
            onToggleTheme();
          } else if (headerIdx === FEATURE_TABS.length + 1) {
            onOpenSettings();
          } else {
            onSignOut();
          }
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
          const tabIdx = FEATURE_TABS.findIndex((t) => t.id === activeTab);
          setHeaderIdx(tabIdx >= 0 ? tabIdx : 0);
        }
      } else if (e.key === 'ArrowDown') {
        if (gridIdx + columns < totalGridItems) {
          setGridIdx(gridIdx + columns);
        } else if (Math.floor(gridIdx / columns) < Math.floor((totalGridItems - 1) / columns)) {
          setGridIdx(totalGridItems - 1);
        }
      } else if (e.key === 'Enter') {
        if (activeTab === 'home') {
          if (gridIdx < HOME_ACTIONS.length) {
            const action = HOME_ACTIONS[gridIdx];
            if (action.id === 'new-lesson') onOpenNewLesson();
            else if (action.id === 'new-test') triggerNewTest();
            else if (action.id === 'clean-worksheet') triggerCleanWorksheet();
          } else {
            const entry = homeRecents[gridIdx - HOME_ACTIONS.length];
            if (entry?.kind === 'lesson') onOpenLesson(entry.item.id);
            else if (entry?.kind === 'test') onOpenTest(entry.item.id);
            else if (entry?.kind === 'worksheet') onOpenWorksheet(entry.item.id);
          }
        } else if (activeTab === 'tests') {
          if (gridIdx === 0) triggerNewTest();
          else {
            const t = visibleTests[gridIdx - 1];
            if (t) onOpenTest(t.id);
          }
        } else if (activeTab === 'worksheets') {
          if (gridIdx === 0) triggerCleanWorksheet();
          else {
            const ws = visibleWorksheets[gridIdx - 1];
            if (ws) onOpenWorksheet(ws.id);
          }
        } else if (activeTab === 'lessons') {
          if (gridIdx === 0) onOpenNewLesson();
          else if (lessons.length === 0 && gridIdx === 1) onLoadSampleLesson();
          else {
            const l = visibleLessons[gridIdx - 1];
            if (l) onOpenLesson(l.id);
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
    headerItemCount,
    gridIdx,
    columns,
    totalGridItems,
    activeTab,
    homeRecents,
    visibleTests,
    visibleWorksheets,
    visibleLessons,
    onSelectTab,
    onOpenNewLesson,
    onOpenTest,
    onOpenWorksheet,
    onOpenLesson,
    onOpenSettings,
    onToggleTheme,
    onSignOut,
  ]);

  const renderLessonCard = (lesson: LessonDocument, tileIndex: number, showKindTag?: boolean) => {
    const isFocused = zone === 'grid' && gridIdx === tileIndex;
    const totalQuestions = lesson.sections.reduce((acc, s) => acc + s.questions.length, 0);
    const answeredIds = new Set([
      ...Object.keys(lesson.progress?.answers || {}),
      ...Object.keys(lesson.progress?.spelledCorrect || {}),
    ]);
    const answeredCount = answeredIds.size;
    const progressPct =
      totalQuestions > 0 ? Math.min(100, Math.round((answeredCount / totalQuestions) * 100)) : 0;
    const bestScore = lesson.progress?.bestScore;
    const displayTime =
      sortBy === 'newest' || sortBy === 'oldest' ? lesson.createdAt : lesson.lastOpenedAt;

    return (
      <div key={lesson.id} className="relative group">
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
          onClick={() => onOpenLesson(lesson.id)}
          className="tv-focusable tv-focusable-card w-full h-full text-left rounded-2xl pt-5 px-6 pb-6 min-h-[204px] flex flex-col justify-between border"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          {/* Card Top Meta */}
          <div className="h-8 flex items-center justify-between gap-2 pr-10">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 h-7 rounded-lg truncate min-w-0"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-ink)',
                }}
              >
                <BookOpen size={12} className="shrink-0" />
                <span className="truncate">
                  {showKindTag ? `Lesson · ${lesson.subject}` : lesson.subject}
                </span>
              </span>
            </div>
            <span
              className="text-xs font-semibold shrink-0 whitespace-nowrap"
              style={{ color: 'var(--text-muted)' }}
            >
              {lesson.sections.length} {lesson.sections.length === 1 ? 'part' : 'parts'}
            </span>
          </div>

          {/* Card Title & Wonder Hook */}
          <div className="my-4 space-y-1.5">
            <h2
              className="text-lg font-bold leading-snug line-clamp-2"
              style={{ color: 'var(--text-primary)' }}
            >
              {lesson.title}
            </h2>
            {lesson.wonderQuestion && (
              <p
                className="text-xs line-clamp-1"
                style={{ color: 'var(--text-secondary)' }}
              >
                {lesson.wonderQuestion}
              </p>
            )}
          </div>

          {/* Card Footer */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <span
                className="inline-flex items-center gap-1"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Keyboard size={12} style={{ color: 'var(--accent)' }} />
                <span>{getLessonTypeLabel(lesson.lessonType)}</span>
              </span>
              {bestScore && (
                <span
                  className="inline-flex items-center gap-1"
                  style={{ color: 'var(--correct)' }}
                >
                  <CheckCircle2 size={13} />
                  {Math.round((bestScore.correct / Math.max(1, bestScore.total)) * 100)}%
                </span>
              )}
            </div>

            {answeredCount > 0 && (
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
            )}

            <div
              className="flex items-center justify-between gap-2 text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Clock size={12} />
                <span>{formatRelativeTime(displayTime)}</span>
              </span>
              <span>{totalQuestions} checks</span>
            </div>
          </div>
        </button>

        {/* Delete Lesson Button */}
        <button
          type="button"
          aria-label={`Delete ${lesson.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onDeleteLesson(lesson.id);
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
  };

  const renderWorksheetCard = (
    ws: CleanedWorksheetDocument,
    tileIndex: number,
    showKindTag?: boolean
  ) => {
    const isFocused = zone === 'grid' && gridIdx === tileIndex;
    const displayTime =
      sortBy === 'newest' || sortBy === 'oldest' ? ws.createdAt : ws.lastOpenedAt;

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
          className="tv-focusable tv-focusable-card w-full h-full text-left rounded-2xl pt-5 px-6 pb-6 min-h-[204px] flex flex-col justify-between border"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="h-8 flex items-center justify-between gap-3 pr-10">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 h-7 rounded-lg truncate min-w-0"
              style={{
                backgroundColor: 'var(--bg-surface-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Sparkles size={12} className="shrink-0" style={{ color: 'var(--accent)' }} />
              <span className="truncate">
                {showKindTag
                  ? `Worksheet · ${ws.subject || 'Clean'}`
                  : ws.subject || 'Clean Worksheet'}
              </span>
            </span>
            <span
              className="text-xs font-semibold shrink-0 whitespace-nowrap"
              style={{ color: 'var(--text-muted)' }}
            >
              {ws.pageCount} {ws.pageCount === 1 ? 'page' : 'pages'}
            </span>
          </div>

          <div className="my-5">
            <h2
              className="text-lg font-bold leading-snug line-clamp-2"
              style={{ color: 'var(--text-primary)' }}
            >
              {ws.title}
            </h2>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              {ws.largePrint && <span style={{ color: 'var(--correct)' }}>Large Print</span>}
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
  };

  const renderTestCard = (test: TestDocument, tileIndex: number, showKindTag?: boolean) => {
    const isFocused = zone === 'grid' && gridIdx === tileIndex;
    const answeredCount =
      test.progress?.mode === 'practice' && test.progress.practiceSession
        ? Object.keys(test.progress.practiceSession.answers || {}).length
        : Object.keys(test.progress?.answers || {}).length;
    const totalCount = test.questions.length;
    const progressPct = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;
    const bestScore = test.progress?.bestScore;
    const displayTime =
      sortBy === 'newest' || sortBy === 'oldest' ? test.createdAt : test.lastOpenedAt;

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
          className="tv-focusable tv-focusable-card w-full h-full text-left rounded-2xl pt-5 px-6 pb-6 min-h-[204px] flex flex-col justify-between border"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="h-8 flex items-center justify-between gap-3 pr-10">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 h-7 rounded-lg truncate min-w-0"
              style={{
                backgroundColor: 'var(--bg-surface-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <FileText size={12} className="shrink-0" />
              <span className="truncate">
                {showKindTag
                  ? `Test · ${test.subject || 'PDF'}`
                  : test.subject || (test.isSample ? 'Sample' : 'PDF')}
              </span>
            </span>
            <span
              className="text-xs font-semibold shrink-0 whitespace-nowrap"
              style={{ color: 'var(--text-muted)' }}
            >
              {totalCount} {totalCount === 1 ? 'question' : 'questions'}
            </span>
          </div>

          <div className="my-5">
            <h2
              className="text-lg font-bold leading-snug line-clamp-2"
              style={{ color: 'var(--text-primary)' }}
            >
              {test.title}
            </h2>
          </div>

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
                  <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {answeredCount}/{totalCount}
                  </span>
                  <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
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
  };

  const renderFilterAndSortControls = (hasItems: boolean) => {
    if (!hasItems) return null;
    return (
      <div className="flex items-center gap-2.5">
        {activeTabSubjects.length > 0 && (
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
                  subjectFilter !== 'all' ? 'var(--accent-ink)' : 'var(--text-primary)',
              }}
            >
              <option value="all">All subjects</option>
              {activeTabSubjects.map((subj) => (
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
            aria-label="Sort items"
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
    );
  };

  const tabCounts: Record<AppTabId, number> = {
    home: 0,
    tests: tests.length,
    worksheets: worksheets.length,
    lessons: lessons.length,
  };

  return (
    <div className="min-h-full flex flex-col">
      {/* Hidden file pickers for instant Test & Worksheet creation */}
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

      {/* Calm, Extensible Top Menu Bar */}
      <header
        className="sticky top-0 z-20 backdrop-blur-md border-b"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 90%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          {/* Brand Logo -> Home */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="shrink-0 rounded-lg focus:outline-none"
            aria-label="Go to Magenta Home"
          >
            <BrandMark />
          </button>

          {/* Desktop Center Feature Navigation Tabs */}
          <nav
            aria-label="Primary features"
            className="hidden md:flex items-center gap-1 p-1 rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {FEATURE_TABS.map((tab, idx) => {
              const isActive = activeTab === tab.id;
              const isFocused = zone === 'header' && headerIdx === idx;
              const count = tabCounts[tab.id];

              return (
                <button
                  key={tab.id}
                  type="button"
                  data-focused={isFocused}
                  data-tinted={isActive || undefined}
                  aria-current={isActive ? 'page' : undefined}
                  onMouseEnter={() => {
                    setZone('header');
                    setHeaderIdx(idx);
                  }}
                  onClick={() => onSelectTab(tab.id)}
                  className="tv-focusable h-9 px-3.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 border border-transparent"
                  style={{
                    backgroundColor: isActive ? 'var(--bg-card)' : 'transparent',
                    borderColor: isActive ? 'var(--border-subtle)' : 'transparent',
                    color: isActive ? 'var(--accent-ink)' : 'var(--text-secondary)',
                    boxShadow: isActive ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  <TabIcon id={tab.id} size={15} />
                  <span>{tab.label}</span>
                  {tab.id !== 'home' && count > 0 && (
                    <span
                      className="text-[11px] font-bold px-1.5 py-0.5 rounded-md leading-none"
                      style={{
                        backgroundColor: isActive
                          ? 'var(--accent-soft)'
                          : 'var(--bg-surface-subtle)',
                        color: isActive ? 'var(--accent-ink)' : 'var(--text-muted)',
                      }}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-focused={zone === 'header' && headerIdx === FEATURE_TABS.length}
              onMouseEnter={() => {
                setZone('header');
                setHeaderIdx(FEATURE_TABS.length);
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
              type="button"
              data-focused={zone === 'header' && headerIdx === FEATURE_TABS.length + 1}
              onMouseEnter={() => {
                setZone('header');
                setHeaderIdx(FEATURE_TABS.length + 1);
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
              type="button"
              data-focused={zone === 'header' && headerIdx === FEATURE_TABS.length + 2}
              onMouseEnter={() => {
                setZone('header');
                setHeaderIdx(FEATURE_TABS.length + 2);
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

        {/* Mobile Feature Tab Strip */}
        <div
          className="md:hidden border-t px-4 py-2 overflow-x-auto"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <nav aria-label="Primary features" className="flex items-center gap-1.5 min-w-max">
            {FEATURE_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectTab(tab.id)}
                  className="h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border"
                  style={{
                    backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    borderColor: isActive
                      ? 'var(--accent-soft-border)'
                      : 'var(--border-subtle)',
                    color: isActive ? 'var(--accent-ink)' : 'var(--text-secondary)',
                  }}
                >
                  <TabIcon id={tab.id} size={14} />
                  <span>{tab.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-8 sm:py-10">
        {activeTab === 'home' && (
          <div className="space-y-10">
            {/* Clean Home Action Hub */}
            <section>
              <div className="mb-5">
                <h1
                  className="text-2xl sm:text-3xl font-bold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  What would you like to do?
                </h1>
                <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Choose a tool to get started, or jump into a section from the top menu.
                </p>
              </div>

              <div
                ref={gridRef}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
                role="grid"
                aria-label="Home quick actions and recent activity"
              >
                {HOME_ACTIONS.map((action, idx) => {
                  const isFocused = zone === 'grid' && gridIdx === idx;
                  const isTestAction = action.id === 'new-test';
                  const isWorksheetAction = action.id === 'clean-worksheet';
                  const isLessonAction = action.id === 'new-lesson';
                  const isDragging =
                    (isTestAction && isDraggingOverNew) ||
                    (isWorksheetAction && isDraggingOverClean);

                  return (
                    <button
                      key={action.id}
                      ref={(el) => {
                        tileRefs.current[idx] = el;
                      }}
                      type="button"
                      data-focused={isFocused}
                      onMouseEnter={() => {
                        setZone('grid');
                        setGridIdx(idx);
                      }}
                      onDragOver={
                        action.acceptsDrop
                          ? (e) => {
                              e.preventDefault();
                              if (isTestAction) setIsDraggingOverNew(true);
                              if (isWorksheetAction) setIsDraggingOverClean(true);
                            }
                          : undefined
                      }
                      onDragLeave={
                        action.acceptsDrop
                          ? () => {
                              if (isTestAction) setIsDraggingOverNew(false);
                              if (isWorksheetAction) setIsDraggingOverClean(false);
                            }
                          : undefined
                      }
                      onDrop={
                        action.acceptsDrop
                          ? (e) => {
                              e.preventDefault();
                              setIsDraggingOverNew(false);
                              setIsDraggingOverClean(false);
                              const file = e.dataTransfer.files?.[0];
                              if (!file) return;
                              if (isTestAction) onFileSelected(file);
                              if (isWorksheetAction) onWorksheetFileSelected(file);
                            }
                          : undefined
                      }
                      onClick={() => {
                        if (isLessonAction) onOpenNewLesson();
                        else if (isTestAction) triggerNewTest();
                        else if (isWorksheetAction) triggerCleanWorksheet();
                      }}
                      className="tv-focusable tv-focusable-card new-test-card group text-left rounded-2xl p-6 min-h-[204px] flex flex-col justify-between border-2"
                      style={
                        isDragging
                          ? {
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent-ring)',
                              borderStyle: 'solid',
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div
                          className="w-12 h-12 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105"
                          style={{
                            backgroundColor: 'var(--accent)',
                            color: '#ffffff',
                          }}
                        >
                          {isLessonAction ? (
                            <BookOpen size={24} strokeWidth={2.2} />
                          ) : isTestAction ? (
                            <Plus size={26} strokeWidth={2.4} />
                          ) : (
                            <Sparkles size={24} strokeWidth={2.2} />
                          )}
                        </div>

                        <span
                          className="text-xs font-bold px-2.5 py-1 rounded-lg"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-ink)',
                          }}
                        >
                          {action.badge}
                        </span>
                      </div>

                      <div className="mt-7">
                        <div
                          className="text-xl font-bold flex items-center justify-between gap-2"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          <span>{action.title}</span>
                          <ArrowRight
                            size={18}
                            className="opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                            style={{ color: 'var(--accent)' }}
                          />
                        </div>
                        <div
                          className="text-sm mt-1 leading-snug"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {action.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Clean Recent Activity Preview */}
            {homeRecents.length > 0 && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2
                    className="text-lg font-bold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Jump Back In
                  </h2>
                  <div className="flex items-center gap-2">
                    {lessons.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectTab('lessons')}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        All Lessons ({lessons.length})
                      </button>
                    )}
                    {tests.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectTab('tests')}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        All Tests ({tests.length})
                      </button>
                    )}
                    {worksheets.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectTab('worksheets')}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        All Worksheets ({worksheets.length})
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {homeRecents.map((entry, idx) => {
                    const tileIdx = HOME_ACTIONS.length + idx;
                    if (entry.kind === 'lesson') {
                      return renderLessonCard(entry.item, tileIdx, true);
                    }
                    if (entry.kind === 'worksheet') {
                      return renderWorksheetCard(entry.item, tileIdx, true);
                    }
                    return renderTestCard(entry.item, tileIdx, true);
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* DEDICATED TESTS TAB */}
        {activeTab === 'tests' && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <h1
                  className="text-2xl sm:text-3xl font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Tests
                </h1>
                <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Upload a PDF test or pick up a recent practice session.
                </p>
              </div>
              {renderFilterAndSortControls(tests.length > 0)}
            </div>

            <div
              ref={gridRef}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              role="grid"
              aria-label="Tests library"
            >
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
                className="tv-focusable tv-focusable-card new-test-card group text-left rounded-2xl p-6 min-h-[204px] flex flex-col justify-between border-2"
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
                  style={{ backgroundColor: 'var(--accent)', color: '#ffffff' }}
                >
                  <Plus size={26} strokeWidth={2.4} />
                </div>
                <div className="mt-8">
                  <div className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                    New Test
                  </div>
                  <div className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Upload PDF or drop file here
                  </div>
                </div>
              </button>

              {visibleTests.map((t, idx) => renderTestCard(t, idx + 1))}
            </div>
          </div>
        )}

        {/* DEDICATED WORKSHEETS TAB */}
        {activeTab === 'worksheets' && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <h1
                  className="text-2xl sm:text-3xl font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Worksheets
                </h1>
                <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Sharpen blurry scans and rebuild clean large-print sheets.
                </p>
              </div>
              {renderFilterAndSortControls(worksheets.length > 0)}
            </div>

            <div
              ref={gridRef}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              role="grid"
              aria-label="Worksheets library"
            >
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
                className="tv-focusable tv-focusable-card new-test-card group text-left rounded-2xl p-6 min-h-[204px] flex flex-col justify-between border-2"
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
                  style={{ backgroundColor: 'var(--accent)', color: '#ffffff' }}
                >
                  <Sparkles size={24} strokeWidth={2.2} />
                </div>
                <div className="mt-8">
                  <div className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                    Clean Worksheet
                  </div>
                  <div className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Fix blurry PDF or photo scan
                  </div>
                </div>
              </button>

              {visibleWorksheets.map((ws, idx) => renderWorksheetCard(ws, idx + 1))}
            </div>
          </div>
        )}

        {/* DEDICATED LESSONS TAB WITH LESSON TYPE FILTER & PROGRESS HISTORY */}
        {activeTab === 'lessons' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1
                  className="text-2xl sm:text-3xl font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Lessons
                </h1>
                <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Wonderopolis-style Spellers Method lessons with interactive talking letterboard.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowProgressPanel((v) => !v)}
                  className="h-9 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  style={{
                    backgroundColor: showProgressPanel
                      ? 'var(--accent)'
                      : 'var(--bg-surface)',
                    borderColor: showProgressPanel
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                    color: showProgressPanel ? '#ffffff' : 'var(--text-primary)',
                  }}
                >
                  <BarChart3 size={14} />
                  <span>Progress History</span>
                  {progressRecords.length > 0 && (
                    <span
                      className="px-1.5 py-0.2 rounded text-[11px] font-extrabold"
                      style={{
                        backgroundColor: showProgressPanel
                          ? 'rgba(255,255,255,0.22)'
                          : 'var(--accent-soft)',
                        color: showProgressPanel ? '#ffffff' : 'var(--accent-ink)',
                      }}
                    >
                      {progressRecords.length}
                    </span>
                  )}
                </button>
                {!showProgressPanel && renderFilterAndSortControls(lessons.length > 0)}
              </div>
            </div>

            {showProgressPanel ? (
              <section className="space-y-5" aria-label="Lesson progress history">
                {/* Summary Stats Row */}
                {(() => {
                  const totalSessions = progressRecords.length;
                  const avgMisPokes =
                    totalSessions > 0
                      ? (
                          progressRecords.reduce((s, r) => s + r.totalMisPokes, 0) /
                          totalSessions
                        ).toFixed(1)
                      : '0';
                  const avgAccuracy =
                    totalSessions > 0
                      ? Math.round(
                          progressRecords.reduce((s, r) => s + r.letterAccuracyPct, 0) /
                            totalSessions
                        )
                      : 0;
                  const currentPrompt = settings.visualPromptLevel ?? 'medium';

                  return (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <div
                        className="rounded-2xl border p-5"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-subtle)',
                          boxShadow: 'var(--shadow-card)',
                        }}
                      >
                        <div
                          className="text-xs font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Completed Sessions
                        </div>
                        <div
                          className="text-3xl font-extrabold mt-1.5"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {totalSessions}
                        </div>
                      </div>

                      <div
                        className="rounded-2xl border p-5"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-subtle)',
                          boxShadow: 'var(--shadow-card)',
                        }}
                      >
                        <div
                          className="text-xs font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Avg Mis-Pokes / Lesson
                        </div>
                        <div
                          className="text-3xl font-extrabold mt-1.5"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {avgMisPokes}
                        </div>
                      </div>

                      <div
                        className="rounded-2xl border p-5"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-subtle)',
                          boxShadow: 'var(--shadow-card)',
                        }}
                      >
                        <div
                          className="text-xs font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Avg Letter Accuracy
                        </div>
                        <div
                          className="text-3xl font-extrabold mt-1.5"
                          style={{
                            color: totalSessions > 0 ? 'var(--correct)' : 'var(--text-muted)',
                          }}
                        >
                          {totalSessions > 0 ? `${avgAccuracy}%` : '—'}
                        </div>
                      </div>

                      <div
                        className="rounded-2xl border p-5"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-subtle)',
                          boxShadow: 'var(--shadow-card)',
                        }}
                      >
                        <div
                          className="text-xs font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Current Visual Prompt
                        </div>
                        <div
                          className="text-lg font-extrabold mt-2"
                          style={{ color: '#b45309' }}
                        >
                          {formatPromptLevelLabel(currentPrompt)}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Google Drive Auto-Save & Spreadsheet Export Controls */}
                <div
                  className="rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="space-y-1">
                    <div
                      className="text-sm font-bold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      Save Progress Over Time
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {driveSyncStatus?.state === 'saving'
                        ? 'Updating your "Magenta Lesson Progress" sheet in Google Drive…'
                        : driveSyncStatus?.state === 'saved'
                          ? driveSyncStatus.message ||
                            'Updated "Magenta Lesson Progress" in your Google Drive.'
                          : driveSyncStatus?.state === 'error'
                            ? driveSyncStatus.message
                            : 'Every finished lesson is saved automatically here. Turn on Auto-Save to keep a running Google Sheet in your "Magenta Progress" Drive folder, or download a spreadsheet anytime.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <label
                      className="inline-flex items-center gap-2 h-10 px-3 rounded-xl border text-xs font-bold cursor-pointer select-none"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(settings.autoSaveDriveProgress)}
                        onChange={(e) =>
                          onUpdateSettings({
                            autoSaveDriveProgress: e.target.checked,
                          })
                        }
                        className="w-4 h-4 rounded"
                        style={{ accentColor: 'var(--accent)' }}
                      />
                      <span>Auto-Save to Google Drive</span>
                    </label>

                    <button
                      type="button"
                      disabled={
                        progressRecords.length === 0 ||
                        driveSyncStatus?.state === 'saving'
                      }
                      onClick={() => void onSyncProgressToDrive()}
                      className="h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-soft-border)',
                        color: 'var(--accent-ink)',
                      }}
                    >
                      <CloudUpload size={15} />
                      <span>
                        {driveSyncStatus?.state === 'saving'
                          ? 'Saving…'
                          : 'Save to Google Drive Now'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={progressRecords.length === 0}
                      onClick={onDownloadProgressCsv}
                      className="h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Download size={15} />
                      <span>Download Spreadsheet</span>
                    </button>
                  </div>
                </div>

                {/* Session Log List */}
                {progressRecords.length === 0 ? (
                  <div
                    className="rounded-2xl border p-10 text-center space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div
                      className="text-base font-bold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      No completed sessions yet
                    </div>
                    <p
                      className="text-sm max-w-md mx-auto"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Finish a lesson on the letterboard and your mis-pokes, letter accuracy, and visual prompt progress will appear here automatically.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowProgressPanel(false)}
                      className="h-10 px-4 rounded-xl text-xs font-bold text-white"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      Back to Lessons
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {progressRecords.map((rec) => {
                      const dt = new Date(rec.completedAt);
                      const dateLabel = dt.toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      });
                      const timeLabel = dt.toLocaleTimeString(undefined, {
                        hour: 'numeric',
                        minute: '2-digit',
                      });
                      const promptJourney =
                        rec.startingPromptLevel === rec.endingPromptLevel
                          ? formatPromptLevelLabel(rec.endingPromptLevel)
                          : `${formatPromptLevelLabel(rec.startingPromptLevel)} → ${formatPromptLevelLabel(
                              rec.endingPromptLevel
                            )}`;

                      return (
                        <div
                          key={rec.id}
                          className="rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: 'var(--border-subtle)',
                            boxShadow: 'var(--shadow-card)',
                          }}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="text-xs font-bold px-2 py-0.5 rounded-md"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-ink)',
                                }}
                              >
                                {rec.subject}
                              </span>
                              <span
                                className="text-xs font-semibold"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {dateLabel} · {timeLabel}
                              </span>
                              {rec.syncedToDriveAt && (
                                <span
                                  className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                                  style={{
                                    backgroundColor: 'var(--correct-bg)',
                                    color: 'var(--correct)',
                                  }}
                                >
                                  Saved to Drive
                                </span>
                              )}
                            </div>
                            <div
                              className="text-base font-bold truncate"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {rec.lessonTitle}
                            </div>
                            <div
                              className="text-xs"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              Visual Prompts: <strong>{promptJourney}</strong> · Voice:{' '}
                              <strong>{rec.voiceLabel || 'Human · Warm'}</strong> · Hints:{' '}
                              <strong>{rec.totalHintsUsed}</strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 sm:gap-6 shrink-0">
                            <div className="text-left sm:text-right">
                              <div
                                className="text-[11px] font-bold uppercase tracking-wider"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Mis-Pokes
                              </div>
                              <div
                                className="text-xl font-extrabold"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {rec.totalMisPokes}
                              </div>
                            </div>

                            <div className="text-left sm:text-right">
                              <div
                                className="text-[11px] font-bold uppercase tracking-wider"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Letter Accuracy
                              </div>
                              <div
                                className="text-xl font-extrabold"
                                style={{
                                  color:
                                    rec.letterAccuracyPct >= 80
                                      ? 'var(--correct)'
                                      : 'var(--accent)',
                                }}
                              >
                                {rec.letterAccuracyPct}%
                              </div>
                            </div>

                            <div className="text-left sm:text-right">
                              <div
                                className="text-[11px] font-bold uppercase tracking-wider"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Checks
                              </div>
                              <div
                                className="text-xl font-extrabold"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {rec.questionsCorrect}/{rec.questionsTotal}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <>
                {/* Filter by Lesson Type Section */}
                <section
                  aria-label="Filter lessons by type"
                  className="rounded-2xl border p-3.5 sm:p-4 flex flex-wrap items-center gap-2"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-2 mr-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Filter size={13} />
                    <span>Type</span>
                  </span>

                  <button
                    type="button"
                    onClick={() => setLessonTypeFilter('all')}
                    className="px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    style={{
                      backgroundColor:
                        lessonTypeFilter === 'all' ? 'var(--accent)' : 'var(--bg-card)',
                      borderColor:
                        lessonTypeFilter === 'all' ? 'var(--accent)' : 'var(--border-subtle)',
                      color: lessonTypeFilter === 'all' ? '#ffffff' : 'var(--text-primary)',
                    }}
                  >
                    <span>All Lessons</span>
                    <span className="opacity-80">({lessonTypeCounts.all || 0})</span>
                  </button>

                  {LESSON_TYPE_OPTIONS.map((opt) => {
                    const active = lessonTypeFilter === opt.id;
                    const count = lessonTypeCounts[opt.id] || 0;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLessonTypeFilter(opt.id)}
                        className="px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-card)',
                          borderColor: active ? 'var(--accent-ring)' : 'var(--border-subtle)',
                          color: active ? 'var(--accent-ink)' : 'var(--text-primary)',
                        }}
                      >
                        <span>{opt.label}</span>
                        {count > 0 && (
                          <span
                            className="text-[11px] font-bold px-1.5 py-0.2 rounded"
                            style={{
                              backgroundColor: active
                                ? 'var(--bg-card)'
                                : 'var(--bg-surface-subtle)',
                              color: active ? 'var(--accent-ink)' : 'var(--text-muted)',
                            }}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </section>

                {/* Lessons Grid: Slot 0 = New Lesson, Slots 1..N = Filtered Lessons */}
                <div
                  ref={gridRef}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
                  role="grid"
                  aria-label="Lessons library"
                >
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
                    onClick={onOpenNewLesson}
                    className="tv-focusable tv-focusable-card new-test-card group text-left rounded-2xl p-6 min-h-[204px] flex flex-col justify-between border-2"
                  >
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105"
                      style={{ backgroundColor: 'var(--accent)', color: '#ffffff' }}
                    >
                      <Plus size={26} strokeWidth={2.4} />
                    </div>
                    <div className="mt-8">
                      <div className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                        New Lesson
                      </div>
                      <div className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                        Combine PDFs or photos with AI
                      </div>
                    </div>
                  </button>

                  {lessons.length === 0 && (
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
                      onClick={onLoadSampleLesson}
                      className="tv-focusable tv-focusable-card group text-left rounded-2xl p-6 min-h-[204px] flex flex-col justify-between border"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--accent-soft-border)',
                        boxShadow: 'var(--shadow-card)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 h-7 rounded-lg"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-ink)',
                          }}
                        >
                          <Sparkles size={12} />
                          <span>Sample Wonder Lesson</span>
                        </span>
                        <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                          Science
                        </span>
                      </div>

                      <div className="my-4">
                        <div
                          className="text-lg font-bold leading-snug"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          Why Do Leaves Change Color?
                        </div>
                        <div
                          className="text-xs mt-1 leading-relaxed"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Try a Wonderopolis-style Spellers Method lesson with the interactive talking letterboard.
                        </div>
                      </div>

                      <div
                        className="inline-flex items-center gap-1.5 text-xs font-bold"
                        style={{ color: 'var(--accent)' }}
                      >
                        <span>Load Sample Lesson</span>
                        <ArrowRight size={14} />
                      </div>
                    </button>
                  )}

                  {visibleLessons.map((lesson, idx) => renderLessonCard(lesson, idx + 1))}
                </div>

                {lessons.length > 0 && visibleLessons.length === 0 && (
                  <div
                    className="rounded-2xl border p-8 text-center space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      No lessons match the current filter.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setLessonTypeFilter('all');
                        setSubjectFilter('all');
                      }}
                      className="h-9 px-4 rounded-xl border text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--accent-ink)',
                      }}
                    >
                      Show all lessons
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
