import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  const [hasServerApiKey, setHasServerApiKey] = useState(false);
  const [serverGoogleClientId, setServerGoogleClientId] = useState('');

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

  // Check backend health & config (GEMINI_API_KEY + GOOGLE_CLIENT_ID)
  useEffect(() => {
    let active = true;
    fetch(apiUrl('/api/health'))
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: { hasServerApiKey?: boolean; googleClientId?: string } | null
        ) => {
          if (active && data) {
            setHasServerApiKey(Boolean(data.hasServerApiKey));
            if (typeof data.googleClientId === 'string') {
              setServerGoogleClientId(data.googleClientId);
            }
          }
        }
      )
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
      setTests((prev) => touchTestOpened(user.id, prev, testId));
      setLaunchModeOverride(null);
      setActiveTestId(testId);
    },
    [user]
  );

  const handleDeleteTest = useCallback(
    (testId: string) => {
      if (!user) return;
      setTests((prev) => {
        const next = prev.filter((t) => t.id !== testId);
        saveTests(user.id, next);
        return next;
      });
    },
    [user]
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
        return sorted;
      });
    },
    [user]
  );

  const handleLaunchSavedTest = useCallback(
    (testId: string, launchMode: TestMode) => {
      if (!user) return;
      setTests((prev) => touchTestOpened(user.id, prev, testId));
      setShowUpload(false);
      setPendingUploadFile(null);
      setLaunchModeOverride(launchMode);
      setActiveTestId(testId);
    },
    [user]
  );

  const handleUpdateProgress = useCallback(
    (progress: TestProgress) => {
      if (!user || !activeTestId) return;
      setTests((prev) => updateTestProgress(user.id, prev, activeTestId, progress));
    },
    [user, activeTestId]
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
        hasServerApiKey={hasServerApiKey}
        onFileSelected={(file) => {
          setPendingUploadFile(file);
          setShowUpload(true);
        }}
        onOpenUploadFallback={() => {
          setPendingUploadFile(null);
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
        hasServerApiKey={hasServerApiKey}
        onSaveApiKey={(apiKey) =>
          handleUpdateSettings({ ...settings, geminiApiKey: apiKey })
        }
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
        hasServerApiKey={hasServerApiKey}
        onUpdateSettings={handleUpdateSettings}
        onClose={() => setShowSettings(false)}
      />
    </>
  );
};

export default App;
