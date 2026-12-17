import type {
  AppSettings,
  CleanedWorksheetDocument,
  LessonDocument,
  LessonSessionRecord,
  TestDocument,
} from '../../shared/types';
import { apiUrl } from './googleAuth';
import {
  normalizeSettings,
  sortLessonsByRecent,
  sortProgressByRecent,
  sortTestsByRecent,
  sortWorksheetsByRecent,
} from './storage';

export interface CloudFetchResult {
  cloudEnabled: boolean;
  hasCloudState: boolean;
  needsReauth?: boolean;
  tests: TestDocument[];
}

export interface CloudWorksheetsResult {
  cloudEnabled: boolean;
  hasCloudState: boolean;
  needsReauth?: boolean;
  worksheets: CleanedWorksheetDocument[];
}

export interface CloudLessonsResult {
  cloudEnabled: boolean;
  hasCloudState: boolean;
  needsReauth?: boolean;
  lessons: LessonDocument[];
}

export interface CloudProgressResult {
  cloudEnabled: boolean;
  hasCloudState: boolean;
  needsReauth?: boolean;
  records: LessonSessionRecord[];
}

export interface CloudSettingsResult {
  cloudEnabled: boolean;
  hasCloudSettings: boolean;
  needsReauth?: boolean;
  settings: AppSettings | null;
}

export async function fetchCloudTests(): Promise<CloudFetchResult | null> {
  try {
    const res = await fetch(apiUrl('/api/tests'), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const text = await res.text();
    const data = JSON.parse(text) as Partial<CloudFetchResult>;
    return {
      cloudEnabled: Boolean(data.cloudEnabled),
      hasCloudState: Boolean(data.hasCloudState),
      needsReauth: Boolean(data.needsReauth) || res.status === 401,
      tests: Array.isArray(data.tests)
        ? sortTestsByRecent(data.tests as TestDocument[])
        : [],
    };
  } catch {
    return null;
  }
}

export async function saveCloudTests(tests: TestDocument[]): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/api/tests'), {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tests }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCloudWorksheets(): Promise<CloudWorksheetsResult | null> {
  try {
    const res = await fetch(apiUrl('/api/worksheets'), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const text = await res.text();
    const data = JSON.parse(text) as Partial<CloudWorksheetsResult>;
    return {
      cloudEnabled: Boolean(data.cloudEnabled),
      hasCloudState: Boolean(data.hasCloudState),
      needsReauth: Boolean(data.needsReauth) || res.status === 401,
      worksheets: Array.isArray(data.worksheets)
        ? sortWorksheetsByRecent(data.worksheets as CleanedWorksheetDocument[])
        : [],
    };
  } catch {
    return null;
  }
}

export async function saveCloudWorksheets(
  worksheets: CleanedWorksheetDocument[]
): Promise<boolean> {
  try {
    // Strip heavy base64 page thumbnails before sending to cloud storage
    const lightweight = worksheets.map(({ savedScanPages: _pages, ...rest }) => rest);
    const res = await fetch(apiUrl('/api/worksheets'), {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ worksheets: lightweight }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCloudLessons(): Promise<CloudLessonsResult | null> {
  try {
    const res = await fetch(apiUrl('/api/lessons'), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const text = await res.text();
    const data = JSON.parse(text) as Partial<CloudLessonsResult>;
    return {
      cloudEnabled: Boolean(data.cloudEnabled),
      hasCloudState: Boolean(data.hasCloudState),
      needsReauth: Boolean(data.needsReauth) || res.status === 401,
      lessons: Array.isArray(data.lessons)
        ? sortLessonsByRecent(data.lessons as LessonDocument[])
        : [],
    };
  } catch {
    return null;
  }
}

export async function saveCloudLessons(lessons: LessonDocument[]): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/api/lessons'), {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lessons }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCloudProgress(): Promise<CloudProgressResult | null> {
  try {
    const res = await fetch(apiUrl('/api/progress'), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const text = await res.text();
    const data = JSON.parse(text) as Partial<CloudProgressResult>;
    return {
      cloudEnabled: Boolean(data.cloudEnabled),
      hasCloudState: Boolean(data.hasCloudState),
      needsReauth: Boolean(data.needsReauth) || res.status === 401,
      records: Array.isArray(data.records)
        ? sortProgressByRecent(data.records as LessonSessionRecord[])
        : [],
    };
  } catch {
    return null;
  }
}

export async function saveCloudProgress(
  records: LessonSessionRecord[]
): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/api/progress'), {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ records }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCloudSettings(): Promise<CloudSettingsResult | null> {
  try {
    const res = await fetch(apiUrl('/api/settings'), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const text = await res.text();
    const data = JSON.parse(text) as {
      cloudEnabled?: boolean;
      hasCloudSettings?: boolean;
      needsReauth?: boolean;
      settings?: Partial<AppSettings> | null;
    };
    return {
      cloudEnabled: Boolean(data.cloudEnabled),
      hasCloudSettings: Boolean(data.hasCloudSettings),
      needsReauth: Boolean(data.needsReauth) || res.status === 401,
      settings: data.settings ? normalizeSettings(data.settings) : null,
    };
  } catch {
    return null;
  }
}

export async function saveCloudSettings(settings: AppSettings): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/api/settings'), {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function clearCloudSession(): Promise<void> {
  try {
    await fetch(apiUrl('/api/auth/logout'), {
      method: 'POST',
      credentials: 'same-origin',
    });
  } catch {
    // Best-effort cookie clear
  }
}
