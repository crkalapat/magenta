import type { TestDocument } from '../../shared/types';
import { apiUrl } from './googleAuth';
import { sortTestsByRecent } from './storage';

export interface CloudFetchResult {
  cloudEnabled: boolean;
  needsReauth?: boolean;
  tests: TestDocument[];
}

export async function fetchCloudTests(): Promise<CloudFetchResult | null> {
  try {
    const res = await fetch(apiUrl('/api/tests'), {
      method: 'GET',
      credentials: 'same-origin',
    });
    const text = await res.text();
    const data = JSON.parse(text) as Partial<CloudFetchResult>;
    return {
      cloudEnabled: Boolean(data.cloudEnabled),
      needsReauth: Boolean(data.needsReauth) || res.status === 401,
      tests: Array.isArray(data.tests) ? (data.tests as TestDocument[]) : [],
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tests }),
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

/**
 * Merges cloud and local test lists by id, keeping the most recently updated copy of each test.
 */
export function mergeTests(
  localTests: TestDocument[],
  cloudTests: TestDocument[]
): TestDocument[] {
  const map = new Map<string, TestDocument>();

  for (const t of cloudTests) {
    map.set(t.id, t);
  }

  for (const t of localTests) {
    const existing = map.get(t.id);
    if (!existing || t.lastOpenedAt > existing.lastOpenedAt) {
      map.set(t.id, t);
    }
  }

  return sortTestsByRecent(Array.from(map.values()));
}
