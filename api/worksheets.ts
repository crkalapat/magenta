import crypto from 'node:crypto';

interface SessionUser {
  id: string;
  email: string;
  name: string;
  picture?: string;
}

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    'magenta-local-dev-secret'
  );
}

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function getSessionUser(request: Request): SessionUser | null {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies.magenta_session;
  if (!token) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx === -1) return null;

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionUser;
    return parsed?.id ? parsed : null;
  } catch {
    return null;
  }
}

function getRedisConfig(): { url: string; token: string } | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ''
  )
    .trim()
    .replace(/\/$/, '');
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ''
  ).trim();

  if (!url || !token) return null;
  return { url, token };
}

async function redisCommand(
  cfg: { url: string; token: string },
  command: unknown[]
): Promise<{ result?: unknown; error?: string }> {
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  if (!res.ok) {
    throw new Error(`Redis error (${res.status})`);
  }
  return (await res.json()) as { result?: unknown; error?: string };
}

export async function GET(request: Request): Promise<Response> {
  const redis = getRedisConfig();
  if (!redis) {
    return Response.json({ cloudEnabled: false, hasCloudState: false, worksheets: [] });
  }

  const user = getSessionUser(request);
  if (!user) {
    return Response.json(
      { cloudEnabled: true, hasCloudState: false, needsReauth: true, worksheets: [] },
      { status: 401 }
    );
  }

  try {
    const key = `magenta:worksheets:v1:${user.id}`;
    const data = await redisCommand(redis, ['GET', key]);
    if (data.result == null) {
      return Response.json({ cloudEnabled: true, hasCloudState: false, worksheets: [] });
    }

    const parsed =
      typeof data.result === 'string' ? JSON.parse(data.result) : data.result;
    const worksheets = Array.isArray(parsed) ? parsed : [];
    return Response.json({ cloudEnabled: true, hasCloudState: true, worksheets });
  } catch (err) {
    return Response.json(
      {
        cloudEnabled: true,
        error: err instanceof Error ? err.message : 'Failed to load worksheets.',
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request): Promise<Response> {
  const redis = getRedisConfig();
  if (!redis) {
    return Response.json({ cloudEnabled: false, saved: false });
  }

  const user = getSessionUser(request);
  if (!user) {
    return Response.json(
      { cloudEnabled: true, needsReauth: true, saved: false },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json()) as { worksheets?: unknown };
    if (!Array.isArray(body?.worksheets)) {
      return Response.json({ error: 'Invalid worksheets payload.' }, { status: 400 });
    }

    // Strip heavy base64 scan page snapshots before persisting to Redis
    const sanitized = body.worksheets.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const copy = { ...(item as Record<string, unknown>) };
      delete copy.savedScanPages;
      return copy;
    });

    const key = `magenta:worksheets:v1:${user.id}`;
    await redisCommand(redis, ['SET', key, JSON.stringify(sanitized)]);
    return Response.json({ cloudEnabled: true, saved: true });
  } catch (err) {
    return Response.json(
      {
        cloudEnabled: true,
        saved: false,
        error: err instanceof Error ? err.message : 'Failed to save worksheets.',
      },
      { status: 500 }
    );
  }
}
