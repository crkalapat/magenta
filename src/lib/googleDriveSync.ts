import type { LessonSessionRecord, VisualPromptLevel } from '../../shared/types';
import { loadGisScript } from './googleAuth';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const PROGRESS_FOLDER_NAME = 'Magenta Progress';
const PROGRESS_SHEET_NAME = 'Magenta Lesson Progress';

let cachedDriveToken: { token: string; expiresAt: number } | null = null;

export function formatPromptLevelLabel(level: VisualPromptLevel): string {
  switch (level) {
    case 'full':
      return 'Full Glow';
    case 'medium':
      return 'Medium Ring';
    case 'subtle':
      return 'Subtle Row';
    case 'off':
    default:
      return 'Off (Independent)';
  }
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildProgressCsv(records: LessonSessionRecord[]): string {
  const headers = [
    'Date',
    'Time',
    'Lesson',
    'Subject',
    'Type',
    'Questions Correct',
    'Total Questions',
    'Mis-Pokes',
    'Accurate Letters',
    'Letter Accuracy %',
    'Starting Visual Prompt',
    'Ending Visual Prompt',
    'Prompted Letters',
    'Hints Used',
    'Voice Used',
    'Question Breakdown',
  ];

  const sorted = [...records].sort((a, b) => a.completedAt - b.completedAt);
  const rows = sorted.map((r) => {
    const dt = new Date(r.completedAt);
    const dateStr = dt.toLocaleDateString('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const timeStr = dt.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const breakdown = r.perQuestion
      .map(
        (q, i) =>
          `Q${i + 1} (${q.targetAnswer}): ${q.misPokes} mis-pokes, ${formatPromptLevelLabel(
            q.promptLevel
          )}`
      )
      .join(' | ');

    return [
      dateStr,
      timeStr,
      r.lessonTitle,
      r.subject,
      r.lessonType,
      r.questionsCorrect,
      r.questionsTotal,
      r.totalMisPokes,
      r.totalAccuratePokes,
      `${r.letterAccuracyPct}%`,
      formatPromptLevelLabel(r.startingPromptLevel),
      formatPromptLevelLabel(r.endingPromptLevel),
      r.totalPromptedPokes,
      r.totalHintsUsed,
      r.voiceLabel || 'Human · Warm',
      breakdown,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function downloadProgressCsv(records: LessonSessionRecord[]): void {
  const csv = buildProgressCsv(records);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `magenta-lesson-progress-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function requestDriveAccessToken(
  clientId: string,
  interactive: boolean
): Promise<string> {
  if (cachedDriveToken && Date.now() < cachedDriveToken.expiresAt - 60_000) {
    return cachedDriveToken.token;
  }

  await loadGisScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Drive connection is not available in this browser.');
  }

  const token = await new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(
            new Error(
              response.error_description ||
                response.error ||
                'Google Drive permission was not granted.'
            )
          );
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed') {
          reject(new Error('Google Drive permission window was closed.'));
        } else {
          reject(
            new Error(err.message || 'Could not open Google Drive permission window.')
          );
        }
      },
    });

    tokenClient.requestAccessToken({ prompt: interactive ? '' : 'none' });
  });

  cachedDriveToken = {
    token,
    expiresAt: Date.now() + 50 * 60 * 1000,
  };
  return token;
}

export function clearDriveTokenCache(): void {
  cachedDriveToken = null;
}

async function findOrCreateProgressFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `name='${PROGRESS_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!searchRes.ok) {
    const body = await searchRes.text().catch(() => '');
    if (searchRes.status === 403 && /Drive API|has not been used|disabled/i.test(body)) {
      throw new Error('DRIVE_API_NOT_ENABLED');
    }
    throw new Error(`Could not check Google Drive folder (${searchRes.status}).`);
  }

  const searchData = (await searchRes.json()) as {
    files?: Array<{ id: string; name: string }>;
  };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: PROGRESS_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Could not create "${PROGRESS_FOLDER_NAME}" folder in Google Drive.`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

async function findExistingProgressSheet(
  accessToken: string,
  folderId: string
): Promise<string | null> {
  const query = encodeURIComponent(
    `name='${PROGRESS_SHEET_NAME}' and '${folderId}' in parents and trashed=false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    files?: Array<{ id: string; webViewLink?: string }>;
  };
  return data.files?.[0]?.id ?? null;
}

export interface DriveSyncResult {
  ok: boolean;
  fileId?: string;
  webViewLink?: string;
  folderName: string;
  sheetName: string;
  needsAdminSetup?: boolean;
  error?: string;
}

export async function saveProgressToGoogleDrive(options: {
  clientId: string;
  records: LessonSessionRecord[];
  interactive?: boolean;
}): Promise<DriveSyncResult> {
  const { clientId, records, interactive = true } = options;
  if (!clientId) {
    return {
      ok: false,
      folderName: PROGRESS_FOLDER_NAME,
      sheetName: PROGRESS_SHEET_NAME,
      needsAdminSetup: true,
      error:
        'Google Drive saving is ready to go once Google Sign-In is configured on the live site.',
    };
  }

  try {
    const accessToken = await requestDriveAccessToken(clientId, interactive);
    const folderId = await findOrCreateProgressFolder(accessToken);
    const existingId = await findExistingProgressSheet(accessToken, folderId);
    const csvContent = buildProgressCsv(records);

    const boundary = `magenta_boundary_${Date.now()}`;
    const metadata = existingId
      ? {
          name: PROGRESS_SHEET_NAME,
          mimeType: 'application/vnd.google-apps.spreadsheet',
        }
      : {
          name: PROGRESS_SHEET_NAME,
          mimeType: 'application/vnd.google-apps.spreadsheet',
          parents: [folderId],
        };

    const multipartBody = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: text/csv; charset=UTF-8',
      '',
      csvContent,
      `--${boundary}--`,
    ].join('\r\n');

    const uploadUrl = existingId
      ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart&fields=id,webViewLink`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink';

    const uploadRes = await fetch(uploadUrl, {
      method: existingId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    });

    if (!uploadRes.ok) {
      const errBody = await uploadRes.text().catch(() => '');
      if (uploadRes.status === 401) {
        cachedDriveToken = null;
      }
      if (uploadRes.status === 403 && /Drive API|has not been used|disabled/i.test(errBody)) {
        throw new Error('DRIVE_API_NOT_ENABLED');
      }
      throw new Error(`Could not save spreadsheet to Google Drive (${uploadRes.status}).`);
    }

    const saved = (await uploadRes.json()) as { id?: string; webViewLink?: string };
    return {
      ok: true,
      fileId: saved.id,
      webViewLink: saved.webViewLink,
      folderName: PROGRESS_FOLDER_NAME,
      sheetName: PROGRESS_SHEET_NAME,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    if (msg === 'DRIVE_API_NOT_ENABLED') {
      return {
        ok: false,
        folderName: PROGRESS_FOLDER_NAME,
        sheetName: PROGRESS_SHEET_NAME,
        needsAdminSetup: true,
        error:
          'Google Drive needs to be turned on once in the site admin settings before automatic saving works. You can still download your spreadsheet anytime!',
      };
    }
    return {
      ok: false,
      folderName: PROGRESS_FOLDER_NAME,
      sheetName: PROGRESS_SHEET_NAME,
      error: msg || 'Could not save progress to Google Drive right now.',
    };
  }
}
