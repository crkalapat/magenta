import type { AppSettings, AuthUser, TestDocument, TestProgress } from '../../shared/types';

const TESTS_STORAGE_PREFIX = 'magenta:tests:v2:';
const SETTINGS_STORAGE_KEY = 'magenta:settings:v1';
const USER_STORAGE_KEY = 'magenta:user:v1';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  defaultMode: 'test',
  readAloud: false,
};

export function loadUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (!parsed.id || !parsed.email) return null;
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name || parsed.email,
      picture: parsed.picture,
      isLocalDev: Boolean(parsed.isLocalDev),
    };
  } catch {
    return null;
  }
}

export function saveUser(user: AuthUser | null): void {
  try {
    if (!user) {
      localStorage.removeItem(USER_STORAGE_KEY);
    } else {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : '',
      geminiModel:
        parsed.geminiModel === 'gemini-3.5-flash'
          ? 'gemini-3.5-flash'
          : 'gemini-3.5-flash-lite',
      defaultMode: parsed.defaultMode === 'practice' ? 'practice' : 'test',
      readAloud: Boolean(parsed.readAloud),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function sortTestsByRecent(tests: TestDocument[]): TestDocument[] {
  return [...tests].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

function testsKey(userId: string): string {
  return `${TESTS_STORAGE_PREFIX}${userId}`;
}

export function loadTests(userId: string): TestDocument[] {
  try {
    const raw = localStorage.getItem(testsKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortTestsByRecent(parsed as TestDocument[]);
  } catch {
    return [];
  }
}

export function saveTests(userId: string, tests: TestDocument[]): void {
  try {
    localStorage.setItem(testsKey(userId), JSON.stringify(sortTestsByRecent(tests)));
  } catch {
    // Ignore storage quota errors
  }
}

export function touchTestOpened(
  userId: string,
  tests: TestDocument[],
  testId: string
): TestDocument[] {
  const now = Date.now();
  const updated = tests.map((t) =>
    t.id === testId ? { ...t, lastOpenedAt: now } : t
  );
  const sorted = sortTestsByRecent(updated);
  saveTests(userId, sorted);
  return sorted;
}

export function updateTestProgress(
  userId: string,
  tests: TestDocument[],
  testId: string,
  progress: TestProgress
): TestDocument[] {
  const updated = tests.map((t) =>
    t.id === testId
      ? {
          ...t,
          lastOpenedAt: Date.now(),
          progress,
        }
      : t
  );
  const sorted = sortTestsByRecent(updated);
  saveTests(userId, sorted);
  return sorted;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}
