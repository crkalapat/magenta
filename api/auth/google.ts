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

function signSession(user: SessionUser): string {
  const payload = Buffer.from(JSON.stringify(user), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function buildSessionCookie(token: string, request: Request): string {
  const isSecure = new URL(request.url).protocol === 'https:';
  const parts = [
    `magenta_session=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=2592000', // 30 days
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json()) as { accessToken?: string };
    const accessToken =
      typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';

    if (!accessToken) {
      return Response.json({ error: 'Missing Google access token.' }, { status: 400 });
    }

    const userinfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!userinfoRes.ok) {
      return Response.json(
        { error: 'Could not verify your Google account. Please try again.' },
        { status: 401 }
      );
    }

    const profile = (await userinfoRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email) {
      return Response.json(
        { error: 'Could not read your Google profile. Please try again.' },
        { status: 401 }
      );
    }

    const user: SessionUser = {
      id: profile.sub,
      email: profile.email,
      name: profile.name || profile.email,
      picture: profile.picture,
    };

    const cookie = buildSessionCookie(signSession(user), request);

    return new Response(JSON.stringify({ user }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': cookie,
      },
    });
  } catch {
    return Response.json(
      { error: 'Sign-in failed right now. Please try again.' },
      { status: 500 }
    );
  }
}
