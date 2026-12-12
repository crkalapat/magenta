import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  AuthUser,
  TestDocument,
  TestMode,
  TestProgress,
} from '../shared/types';
import {
  loadSettings,
  loadTests,
  loadUser,
  saveSettings,
  saveTests,
  saveUser,
  sortTestsByRecent,
  touchTestOpened,
  updateTestProgress,
} from './lib/storage';
import {
  clearCloudSession,
  fetchCloudTests,
  mergeTests,
  saveCloudTests,
} from './lib/cloudSync';
import { apiUrl, getGoogleClientId } from './lib/googleAuth';
import { SignInView } from './components/SignInView';
import { HomeView } from './components/HomeView';
import { TestModeView } from './components/TestModeView';
import { UploadModal } from './components/UploadModal';
import { SettingsModal } from './components/SettingsModal';
import { TestEditorModal } from './components/TestEditorModal';

export const App: React.FC = () => {
  const [user, setUser] = useState<AuthUser | null>(() => loadUser());
  const [tests, setTests] = useState<TestDocument[]>(() => {
    const initialUser = loadUser();
    return initialUser ? loadTests(initialUser.id) : [];
  });
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTestId, setActiveTestId] = useState<string | null>(null);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [launchModeOverride, setLaunchModeOverride] = useState<TestMode | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [serverGoogleClientId, setServerGoogleClientId] = useState('');
  const cloudSyncReadyRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);

  const scheduleCloudSync = useCallback((nextTests: TestDocument[]) => {
    if (!cloudSyncReadyRef.current) return;
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      void saveCloudTests(nextTests);
    }, 350);
  }, []);

  // Load & merge cloud tests whenever signed in
  useEffect(() => {
    if (!user || user.isLocalDev) {
      cloudSyncReadyRef.current = false;
      return;
    }

    let active = true;
    void fetchCloudTests().then((result) => {
      if (!active || !result || !result.cloudEnabled || result.needsReauth) {
        cloudSyncReadyRef.current = false;
        return;
      }

      cloudSyncReadyRef.current = true;
      setTests((prev) => {
        const merged = mergeTests(prev, result.tests);
        saveTests(user.id, merged);
        // Push local-only items up to cloud if any differed
        if (JSON.stringify(merged) !== JSON.stringify(result.tests)) {
          void saveCloudTests(merged);
        }
        return merged;
      });
    });

    return () => {
      active = false;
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
      if (lastX !== -1 && (Math.abs(e.clientX - lastX) > 4 || Math.abs(e.clientY - lastY) > 4)) {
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
      .catch(() => {
        // Ignore if API server isn't reachable yet
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSignedIn = useCallback((signedInUser: AuthUser) => {
    saveUser(signedInUser);
    setUser(signedInUser);
    setTests(loadTests(signedInUser.id));
    setActiveTestId(null);
    setEditingTestId(null);
  }, []);

  const handleSignOut = useCallback(() => {
    cloudSyncReadyRef.current = false;
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    void clearCloudSession();
    saveUser(null);
    setUser(null);
    setTests([]);
    setActiveTestId(null);
    setEditingTestId(null);
    setShowUpload(false);
    setPendingUploadFile(null);
    setShowSettings(false);
  }, []);

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        theme: prev.theme === 'dark' ? 'light' : 'dark',
      };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleOpenTest = useCallback(
    (testId: string) => {
      if (!user) return;
      setTests((prev) => {
        const next = touchTestOpened(user.id, prev, testId);
        scheduleCloudSync(next);
        return next;
      });
      setLaunchModeOverride(null);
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
        scheduleCloudSync(next);
        return next;
      });
    },
    [user, scheduleCloudSync]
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
        scheduleCloudSync(sorted);
        return sorted;
      });
    },
    [user, scheduleCloudSync]
  );

  const handleLaunchSavedTest = useCallback(
    (testId: string, launchMode: TestMode) => {
      if (!user) return;
      setTests((prev) => {
        const next = touchTestOpened(user.id, prev, testId);
        scheduleCloudSync(next);
        return next;
      });
      setShowUpload(false);
      setPendingUploadFile(null);
      setLaunchModeOverride(launchMode);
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

  const activeTest = useMemo(
    () => tests.find((t) => t.id === activeTestId) ?? null,
    [tests, activeTestId]
  );

  const editingTest = useMemo(
    () => tests.find((t) => t.id === editingTestId) ?? null,
    [tests, editingTestId]
  );

  const googleClientId = getGoogleClientId(serverGoogleClientId);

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
        settings={settings}
        onUpdateProgress={handleUpdateProgress}
        onToggleTheme={handleToggleTheme}
        onExitHome={() => {
          setActiveTestId(null);
          setLaunchModeOverride(null);
        }}
      />
    );
  }

  return (
    <>
      <HomeView
        user={user}
        tests={tests}
        settings={settings}
        onFileSelected={(file) => {
          setPendingUploadFile(file);
          setShowUpload(true);
        }}
        onOpenTest={handleOpenTest}
        onEditTest={(id) => setEditingTestId(id)}
        onOpenSettings={() => setShowSettings(true)}
        onToggleTheme={handleToggleTheme}
        onSignOut={handleSignOut}
        isModalOpen={showUpload || showSettings || Boolean(editingTestId)}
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
