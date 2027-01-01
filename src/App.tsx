import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  AppTabId,
  AuthUser,
  CleanedWorksheetDocument,
  LessonDocument,
  LessonProgress,
  LessonSessionRecord,
  TestDocument,
  TestMode,
  TestProgress,
} from '../shared/types';
import {
  appendProgressRecord,
  loadLessons,
  loadProgressRecords,
  loadSettings,
  loadTests,
  loadUser,
  loadWorksheets,
  saveLessons,
  saveProgressRecords,
  saveSettings,
  saveTests,
  saveUser,
  saveWorksheets,
  sortLessonsByRecent,
  sortTestsByRecent,
  sortWorksheetsByRecent,
  touchLessonOpened,
  touchTestOpened,
  touchWorksheetOpened,
  updateLessonProgress,
  updateTestProgress,
} from './lib/storage';
import {
  clearCloudSession,
  fetchCloudLessons,
  fetchCloudProgress,
  fetchCloudSettings,
  fetchCloudTests,
  fetchCloudWorksheets,
  saveCloudLessons,
  saveCloudProgress,
  saveCloudSettings,
  saveCloudTests,
  saveCloudWorksheets,
} from './lib/cloudSync';
import { apiUrl, getGoogleClientId } from './lib/googleAuth';
import {
  clearDriveTokenCache,
  downloadProgressCsv,
  saveProgressToGoogleDrive,
  type DriveSyncResult,
} from './lib/googleDriveSync';
import { createSampleWonderLesson } from './lib/sampleLesson';
import { SignInView } from './components/SignInView';
import { HomeView } from './components/HomeView';
import { TestModeView } from './components/TestModeView';
import { WorksheetCleanerView } from './components/WorksheetCleanerView';
import { LessonModeView } from './components/LessonModeView';
import { UploadModal } from './components/UploadModal';
import { NewLessonModal } from './components/NewLessonModal';
import { SettingsModal } from './components/SettingsModal';
import { TestEditorModal } from './components/TestEditorModal';

export const App: React.FC = () => {
  const [user, setUser] = useState<AuthUser | null>(() => loadUser());
  const [activeTab, setActiveTab] = useState<AppTabId>('home');
  const [tests, setTests] = useState<TestDocument[]>(() => {
    const initialUser = loadUser();
    return initialUser ? loadTests(initialUser.id) : [];
  });
  const [worksheets, setWorksheets] = useState<CleanedWorksheetDocument[]>(() => {
    const initialUser = loadUser();
    return initialUser ? loadWorksheets(initialUser.id) : [];
  });
  const [lessons, setLessons] = useState<LessonDocument[]>(() => {
    const initialUser = loadUser();
    return initialUser ? loadLessons(initialUser.id) : [];
  });
  const [progressRecords, setProgressRecords] = useState<LessonSessionRecord[]>(() => {
    const initialUser = loadUser();
    return initialUser ? loadProgressRecords(initialUser.id) : [];
  });
  const [settings, setSettings] = useState<AppSettings>(() => {
    const initialUser = loadUser();
    return loadSettings(initialUser?.id);
  });
  const [driveSyncStatus, setDriveSyncStatus] = useState<{
    state: 'idle' | 'saving' | 'saved' | 'error';
    message?: string;
    webViewLink?: string;
  }>({ state: 'idle' });

  const [activeTestId, setActiveTestId] = useState<string | null>(null);
  const [activeWorksheetId, setActiveWorksheetId] = useState<string | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [pendingWorksheetFile, setPendingWorksheetFile] = useState<File | null>(null);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [launchModeOverride, setLaunchModeOverride] = useState<TestMode | null>(null);
  const [launchVaryNumbers, setLaunchVaryNumbers] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [showNewLesson, setShowNewLesson] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [serverGoogleClientId, setServerGoogleClientId] = useState('');

  const cloudSyncReadyRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const worksheetSyncTimerRef = useRef<number | null>(null);
  const lessonSyncTimerRef = useRef<number | null>(null);
  const settingsSyncTimerRef = useRef<number | null>(null);

  const syncCloudNow = useCallback((nextTests: TestDocument[]) => {
    if (!cloudSyncReadyRef.current) return;
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    void saveCloudTests(nextTests);
  }, []);

  const scheduleCloudSync = useCallback((nextTests: TestDocument[]) => {
    if (!cloudSyncReadyRef.current) return;
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void saveCloudTests(nextTests);
    }, 250);
  }, []);

  const syncWorksheetsCloudNow = useCallback((nextWorksheets: CleanedWorksheetDocument[]) => {
    if (!cloudSyncReadyRef.current) return;
    if (worksheetSyncTimerRef.current) {
      window.clearTimeout(worksheetSyncTimerRef.current);
      worksheetSyncTimerRef.current = null;
    }
    void saveCloudWorksheets(nextWorksheets);
  }, []);

  const scheduleWorksheetsCloudSync = useCallback(
    (nextWorksheets: CleanedWorksheetDocument[]) => {
      if (!cloudSyncReadyRef.current) return;
      if (worksheetSyncTimerRef.current) {
        window.clearTimeout(worksheetSyncTimerRef.current);
      }
      worksheetSyncTimerRef.current = window.setTimeout(() => {
        worksheetSyncTimerRef.current = null;
        void saveCloudWorksheets(nextWorksheets);
      }, 300);
    },
    []
  );

  const syncLessonsCloudNow = useCallback((nextLessons: LessonDocument[]) => {
    if (!cloudSyncReadyRef.current) return;
    if (lessonSyncTimerRef.current) {
      window.clearTimeout(lessonSyncTimerRef.current);
      lessonSyncTimerRef.current = null;
    }
    void saveCloudLessons(nextLessons);
  }, []);

  const scheduleLessonsCloudSync = useCallback((nextLessons: LessonDocument[]) => {
    if (!cloudSyncReadyRef.current) return;
    if (lessonSyncTimerRef.current) {
      window.clearTimeout(lessonSyncTimerRef.current);
    }
    lessonSyncTimerRef.current = window.setTimeout(() => {
      lessonSyncTimerRef.current = null;
      void saveCloudLessons(nextLessons);
    }, 300);
  }, []);

  const scheduleSettingsCloudSync = useCallback((nextSettings: AppSettings) => {
    if (!cloudSyncReadyRef.current) return;
    if (settingsSyncTimerRef.current) {
      window.clearTimeout(settingsSyncTimerRef.current);
    }
    settingsSyncTimerRef.current = window.setTimeout(() => {
      settingsSyncTimerRef.current = null;
      void saveCloudSettings(nextSettings);
    }, 250);
  }, []);

  // Load cloud tests, worksheets, lessons & settings whenever signed in
  useEffect(() => {
    if (!user || user.isLocalDev) {
      cloudSyncReadyRef.current = false;
      return;
    }

    let active = true;
    const pullFromCloud = () => {
      void Promise.all([
        fetchCloudTests(),
        fetchCloudSettings(),
        fetchCloudWorksheets(),
        fetchCloudLessons(),
        fetchCloudProgress(),
      ]).then(
        ([testsResult, settingsResult, worksheetsResult, lessonsResult, progressResult]) => {
          if (
            !active ||
            !testsResult ||
            !testsResult.cloudEnabled ||
            testsResult.needsReauth
          ) {
            cloudSyncReadyRef.current = false;
            return;
          }

          cloudSyncReadyRef.current = true;

          if (testsResult.hasCloudState) {
            saveTests(user.id, testsResult.tests);
            setTests(testsResult.tests);
          } else {
            setTests((prev) => {
              if (prev.length > 0) void saveCloudTests(prev);
              return prev;
            });
          }

          if (
            worksheetsResult &&
            worksheetsResult.cloudEnabled &&
            !worksheetsResult.needsReauth
          ) {
            if (worksheetsResult.hasCloudState) {
              setWorksheets((prev) => {
                const localThumbMap = new Map(prev.map((w) => [w.id, w.savedScanPages]));
                const merged = worksheetsResult.worksheets.map((w) => ({
                  ...w,
                  savedScanPages: w.savedScanPages ?? localThumbMap.get(w.id),
                }));
                saveWorksheets(user.id, merged);
                return merged;
              });
            } else {
              setWorksheets((prev) => {
                if (prev.length > 0) void saveCloudWorksheets(prev);
                return prev;
              });
            }
          }

          if (lessonsResult && lessonsResult.cloudEnabled && !lessonsResult.needsReauth) {
            if (lessonsResult.hasCloudState) {
              saveLessons(user.id, lessonsResult.lessons);
              setLessons(lessonsResult.lessons);
            } else {
              setLessons((prev) => {
                if (prev.length > 0) void saveCloudLessons(prev);
                return prev;
              });
            }
          }

          if (
            progressResult &&
            progressResult.cloudEnabled &&
            !progressResult.needsReauth
          ) {
            if (progressResult.hasCloudState) {
              saveProgressRecords(user.id, progressResult.records);
              setProgressRecords(progressResult.records);
            } else {
              setProgressRecords((prev) => {
                if (prev.length > 0) void saveCloudProgress(prev);
                return prev;
              });
            }
          }

          if (settingsResult && settingsResult.cloudEnabled && !settingsResult.needsReauth) {
            if (settingsResult.hasCloudSettings && settingsResult.settings) {
              saveSettings(settingsResult.settings, user.id);
              setSettings(settingsResult.settings);
            } else {
              setSettings((prev) => {
                void saveCloudSettings(prev);
                return prev;
              });
            }
          }
        }
      );
    };

    pullFromCloud();

    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        !syncTimerRef.current &&
        !worksheetSyncTimerRef.current &&
        !lessonSyncTimerRef.current &&
        !settingsSyncTimerRef.current
      ) {
        pullFromCloud();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user]);

  // Sync theme to root HTML attribute
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  // Track keyboard (arrow/remote) vs mouse/touch modality so pink focus rings only appear for keyboard navigation
  useEffect(() => {
    document.documentElement.dataset.inputModality = 'pointer';
    let lastX = -1;
    let lastY = -1;

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'Tab'
      ) {
        document.documentElement.dataset.inputModality = 'keyboard';
      }
    };

    const onPointerDown = () => {
      document.documentElement.dataset.inputModality = 'pointer';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (
        lastX !== -1 &&
        (Math.abs(e.clientX - lastX) > 4 || Math.abs(e.clientY - lastY) > 4)
      ) {
        document.documentElement.dataset.inputModality = 'pointer';
      }
      lastX = e.clientX;
      lastY = e.clientY;
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  // Check backend config (GOOGLE_CLIENT_ID)
  useEffect(() => {
    let active = true;
    fetch(apiUrl('/api/health'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { googleClientId?: string } | null) => {
        if (active && data && typeof data.googleClientId === 'string') {
          setServerGoogleClientId(data.googleClientId);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSignedIn = useCallback((signedInUser: AuthUser) => {
    saveUser(signedInUser);
    setUser(signedInUser);
    setTests(loadTests(signedInUser.id));
    setWorksheets(loadWorksheets(signedInUser.id));
    setLessons(loadLessons(signedInUser.id));
    setProgressRecords(loadProgressRecords(signedInUser.id));
    setSettings(loadSettings(signedInUser.id));
    setDriveSyncStatus({ state: 'idle' });
    setActiveTab('home');
    setActiveTestId(null);
    setActiveWorksheetId(null);
    setActiveLessonId(null);
    setPendingWorksheetFile(null);
    setEditingTestId(null);
  }, []);

  const handleSignOut = useCallback(() => {
    cloudSyncReadyRef.current = false;
    clearDriveTokenCache();
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (worksheetSyncTimerRef.current) {
      window.clearTimeout(worksheetSyncTimerRef.current);
      worksheetSyncTimerRef.current = null;
    }
    if (lessonSyncTimerRef.current) {
      window.clearTimeout(lessonSyncTimerRef.current);
      lessonSyncTimerRef.current = null;
    }
    if (settingsSyncTimerRef.current) {
      window.clearTimeout(settingsSyncTimerRef.current);
      settingsSyncTimerRef.current = null;
    }
    void clearCloudSession();
    saveUser(null);
    setUser(null);
    setTests([]);
    setWorksheets([]);
    setLessons([]);
    setProgressRecords([]);
    setDriveSyncStatus({ state: 'idle' });
    setActiveTab('home');
    setActiveTestId(null);
    setActiveWorksheetId(null);
    setActiveLessonId(null);
    setPendingWorksheetFile(null);
    setEditingTestId(null);
    setShowUpload(false);
    setPendingUploadFile(null);
    setShowNewLesson(false);
    setShowSettings(false);
  }, []);

  const handleUpdateSettings = useCallback(
    (next: AppSettings) => {
      setSettings(next);
      saveSettings(next, user?.id);
      scheduleSettingsCloudSync(next);
    },
    [user, scheduleSettingsCloudSync]
  );

  const handlePatchSettings = useCallback(
    (partial: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next: AppSettings = { ...prev, ...partial };
        saveSettings(next, user?.id);
        scheduleSettingsCloudSync(next);
        return next;
      });
    },
    [user, scheduleSettingsCloudSync]
  );

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        theme: prev.theme === 'dark' ? 'light' : 'dark',
      };
      saveSettings(next, user?.id);
      scheduleSettingsCloudSync(next);
      return next;
    });
  }, [user, scheduleSettingsCloudSync]);

  // Tests handlers
  const handleOpenTest = useCallback(
    (testId: string) => {
      if (!user) return;
      setTests((prev) => {
        const next = touchTestOpened(user.id, prev, testId);
        scheduleCloudSync(next);
        return next;
      });
      setLaunchModeOverride(null);
      setLaunchVaryNumbers(false);
      setActiveTestId(testId);
    },
    [user, scheduleCloudSync]
  );

  const handleDeleteTest = useCallback(
    (testId: string) => {
      if (!user) return;
      setTests((prev) => {
        const next = prev.filter((t) => t.id !== testId);
        saveTests(user.id, next);
        syncCloudNow(next);
        return next;
      });
    },
    [user, syncCloudNow]
  );

  const handleTestSaved = useCallback(
    (savedTest: TestDocument) => {
      if (!user) return;
      setTests((prev) => {
        const exists = prev.some((t) => t.id === savedTest.id);
        const next = exists
          ? prev.map((t) => (t.id === savedTest.id ? savedTest : t))
          : [savedTest, ...prev];
        const sorted = sortTestsByRecent(next);
        saveTests(user.id, sorted);
        syncCloudNow(sorted);
        return sorted;
      });
    },
    [user, syncCloudNow]
  );

  const handleLaunchSavedTest = useCallback(
    (testId: string, launchMode: TestMode, varyNumbers = false) => {
      if (!user) return;
      setTests((prev) => {
        const next = touchTestOpened(user.id, prev, testId);
        scheduleCloudSync(next);
        return next;
      });
      setShowUpload(false);
      setPendingUploadFile(null);
      setLaunchModeOverride(launchMode);
      setLaunchVaryNumbers(Boolean(varyNumbers && launchMode === 'practice'));
      setActiveTestId(testId);
    },
    [user, scheduleCloudSync]
  );

  const handleUpdateProgress = useCallback(
    (progress: TestProgress) => {
      if (!user || !activeTestId) return;
      setTests((prev) => {
        const next = updateTestProgress(user.id, prev, activeTestId, progress);
        scheduleCloudSync(next);
        return next;
      });
    },
    [user, activeTestId, scheduleCloudSync]
  );

  // Worksheets handlers
  const handleOpenWorksheet = useCallback(
    (worksheetId: string) => {
      if (!user) return;
      setWorksheets((prev) => {
        const next = touchWorksheetOpened(user.id, prev, worksheetId);
        scheduleWorksheetsCloudSync(next);
        return next;
      });
      setPendingWorksheetFile(null);
      setActiveWorksheetId(worksheetId);
    },
    [user, scheduleWorksheetsCloudSync]
  );

  const handleWorksheetSaved = useCallback(
    (savedWorksheet: CleanedWorksheetDocument) => {
      if (!user) return;
      setWorksheets((prev) => {
        const exists = prev.some((w) => w.id === savedWorksheet.id);
        const next = exists
          ? prev.map((w) => (w.id === savedWorksheet.id ? savedWorksheet : w))
          : [savedWorksheet, ...prev];
        const sorted = sortWorksheetsByRecent(next);
        saveWorksheets(user.id, sorted);
        scheduleWorksheetsCloudSync(sorted);
        return sorted;
      });
      setActiveWorksheetId(savedWorksheet.id);
    },
    [user, scheduleWorksheetsCloudSync]
  );

  const handleDeleteWorksheet = useCallback(
    (worksheetId: string) => {
      if (!user) return;
      setWorksheets((prev) => {
        const next = prev.filter((w) => w.id !== worksheetId);
        saveWorksheets(user.id, next);
        syncWorksheetsCloudNow(next);
        return next;
      });
      setActiveWorksheetId((curr) => (curr === worksheetId ? null : curr));
    },
    [user, syncWorksheetsCloudNow]
  );

  // Lessons handlers
  const handleOpenLesson = useCallback(
    (lessonId: string) => {
      if (!user) return;
      setLessons((prev) => {
        const next = touchLessonOpened(user.id, prev, lessonId);
        scheduleLessonsCloudSync(next);
        return next;
      });
      setShowNewLesson(false);
      setActiveLessonId(lessonId);
    },
    [user, scheduleLessonsCloudSync]
  );

  const handleLessonSaved = useCallback(
    (savedLesson: LessonDocument) => {
      if (!user) return;
      setLessons((prev) => {
        const exists = prev.some((l) => l.id === savedLesson.id);
        const next = exists
          ? prev.map((l) => (l.id === savedLesson.id ? savedLesson : l))
          : [savedLesson, ...prev];
        const sorted = sortLessonsByRecent(next);
        saveLessons(user.id, sorted);
        syncLessonsCloudNow(sorted);
        return sorted;
      });
    },
    [user, syncLessonsCloudNow]
  );

  const handleDeleteLesson = useCallback(
    (lessonId: string) => {
      if (!user) return;
      setLessons((prev) => {
        const next = prev.filter((l) => l.id !== lessonId);
        saveLessons(user.id, next);
        syncLessonsCloudNow(next);
        return next;
      });
      setActiveLessonId((curr) => (curr === lessonId ? null : curr));
    },
    [user, syncLessonsCloudNow]
  );

  const handleUpdateLessonProgress = useCallback(
    (progress: LessonProgress) => {
      if (!user || !activeLessonId) return;
      setLessons((prev) => {
        const next = updateLessonProgress(user.id, prev, activeLessonId, progress);
        scheduleLessonsCloudSync(next);
        return next;
      });
    },
    [user, activeLessonId, scheduleLessonsCloudSync]
  );

  const googleClientId = getGoogleClientId(serverGoogleClientId);

  const handleSyncProgressToDrive = useCallback(
    async (
      recordsOverride?: LessonSessionRecord[],
      interactive = true
    ): Promise<DriveSyncResult> => {
      const targetRecords = recordsOverride ?? progressRecords;
      if (targetRecords.length === 0) {
        return {
          ok: false,
          folderName: 'Magenta Progress',
          sheetName: 'Magenta Lesson Progress',
          error: 'Complete a lesson first before saving to Google Drive.',
        };
      }
      setDriveSyncStatus({
        state: 'saving',
        message: 'Saving progress spreadsheet to Google Drive…',
      });
      const result = await saveProgressToGoogleDrive({
        clientId: googleClientId,
        records: targetRecords,
        interactive,
      });

      if (result.ok) {
        const now = Date.now();
        setDriveSyncStatus({
          state: 'saved',
          message: `Saved "${result.sheetName}" inside "${result.folderName}" in Google Drive.`,
          webViewLink: result.webViewLink,
        });
        if (user) {
          setProgressRecords((prev) => {
            const stamped = prev.map((r) => ({ ...r, syncedToDriveAt: now }));
            saveProgressRecords(user.id, stamped);
            if (cloudSyncReadyRef.current) void saveCloudProgress(stamped);
            return stamped;
          });
        }
      } else {
        setDriveSyncStatus({
          state: 'error',
          message: result.error,
        });
      }
      return result;
    },
    [googleClientId, progressRecords, user]
  );

  const handleDownloadProgressCsv = useCallback(() => {
    if (progressRecords.length === 0) return;
    downloadProgressCsv(progressRecords);
  }, [progressRecords]);

  const handleSessionCompleted = useCallback(
    (record: LessonSessionRecord) => {
      if (!user) return;
      const updated = appendProgressRecord(user.id, progressRecords, record);
      setProgressRecords(updated);
      if (cloudSyncReadyRef.current) {
        void saveCloudProgress(updated);
      }
      if (settings.autoSaveDriveProgress) {
        void handleSyncProgressToDrive(updated, true);
      } else {
        setDriveSyncStatus({ state: 'idle' });
      }
    },
    [user, progressRecords, settings.autoSaveDriveProgress, handleSyncProgressToDrive]
  );

  const activeTest = useMemo(
    () => tests.find((t) => t.id === activeTestId) ?? null,
    [tests, activeTestId]
  );

  const activeWorksheet = useMemo(
    () => worksheets.find((w) => w.id === activeWorksheetId) ?? null,
    [worksheets, activeWorksheetId]
  );

  const activeLesson = useMemo(
    () => lessons.find((l) => l.id === activeLessonId) ?? null,
    [lessons, activeLessonId]
  );

  const editingTest = useMemo(
    () => tests.find((t) => t.id === editingTestId) ?? null,
    [tests, editingTestId]
  );

  if (!user) {
    return (
      <SignInView
        theme={settings.theme}
        googleClientId={googleClientId}
        onToggleTheme={handleToggleTheme}
        onSignedIn={handleSignedIn}
      />
    );
  }

  if (activeTest) {
    return (
      <TestModeView
        key={activeTest.id}
        test={activeTest}
        initialMode={launchModeOverride ?? settings.defaultMode}
        forceInitialMode={Boolean(launchModeOverride)}
        initialVaryNumbers={launchVaryNumbers}
        settings={settings}
        onUpdateProgress={handleUpdateProgress}
        onToggleTheme={handleToggleTheme}
        onExitHome={() => {
          setActiveTestId(null);
          setLaunchModeOverride(null);
          setLaunchVaryNumbers(false);
        }}
      />
    );
  }

  if (activeLesson) {
    return (
      <LessonModeView
        key={activeLesson.id}
        lesson={activeLesson}
        settings={settings}
        onUpdateProgress={handleUpdateLessonProgress}
        onUpdateSettings={handlePatchSettings}
        onSessionCompleted={handleSessionCompleted}
        onSyncProgressToDrive={() => handleSyncProgressToDrive()}
        onDownloadProgressCsv={handleDownloadProgressCsv}
        driveSyncStatus={driveSyncStatus}
        onToggleTheme={handleToggleTheme}
        onExitHome={() => {
          setActiveLessonId(null);
          setActiveTab('lessons');
        }}
      />
    );
  }

  if (pendingWorksheetFile || activeWorksheet) {
    return (
      <WorksheetCleanerView
        key={
          pendingWorksheetFile
            ? `file-${pendingWorksheetFile.name}-${pendingWorksheetFile.lastModified}`
            : activeWorksheet?.id
        }
        initialFile={pendingWorksheetFile}
        initialWorksheet={pendingWorksheetFile ? null : activeWorksheet}
        settings={settings}
        onSaveWorksheet={handleWorksheetSaved}
        onDeleteWorksheet={handleDeleteWorksheet}
        onToggleTheme={handleToggleTheme}
        onExitHome={() => {
          setPendingWorksheetFile(null);
          setActiveWorksheetId(null);
        }}
      />
    );
  }

  return (
    <>
      <HomeView
        user={user}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        tests={tests}
        worksheets={worksheets}
        lessons={lessons}
        progressRecords={progressRecords}
        settings={settings}
        driveSyncStatus={driveSyncStatus}
        onUpdateSettings={handlePatchSettings}
        onSyncProgressToDrive={() => handleSyncProgressToDrive()}
        onDownloadProgressCsv={handleDownloadProgressCsv}
        onFileSelected={(file) => {
          setPendingUploadFile(file);
          setShowUpload(true);
        }}
        onWorksheetFileSelected={(file) => {
          setActiveWorksheetId(null);
          setPendingWorksheetFile(file);
        }}
        onOpenNewLesson={() => setShowNewLesson(true)}
        onLoadSampleLesson={() => {
          const sample = createSampleWonderLesson();
          handleLessonSaved(sample);
        }}
        onOpenTest={handleOpenTest}
        onOpenWorksheet={handleOpenWorksheet}
        onOpenLesson={handleOpenLesson}
        onEditTest={(id) => setEditingTestId(id)}
        onDeleteWorksheet={handleDeleteWorksheet}
        onDeleteLesson={handleDeleteLesson}
        onOpenSettings={() => setShowSettings(true)}
        onToggleTheme={handleToggleTheme}
        onSignOut={handleSignOut}
        isModalOpen={
          showUpload || showNewLesson || showSettings || Boolean(editingTestId)
        }
      />

      <TestEditorModal
        test={editingTest}
        onSave={handleTestSaved}
        onDelete={handleDeleteTest}
        onClose={() => setEditingTestId(null)}
      />

      <UploadModal
        isOpen={showUpload}
        initialFile={pendingUploadFile}
        settings={settings}
        onClose={() => {
          setShowUpload(false);
          setPendingUploadFile(null);
        }}
        onTestSaved={handleTestSaved}
        onLaunchTest={handleLaunchSavedTest}
      />

      <NewLessonModal
        isOpen={showNewLesson}
        onClose={() => setShowNewLesson(false)}
        onLessonSaved={handleLessonSaved}
        onLaunchLesson={handleOpenLesson}
      />

      <SettingsModal
        isOpen={showSettings}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onClose={() => setShowSettings(false)}
      />
    </>
  );
};

export default App;
