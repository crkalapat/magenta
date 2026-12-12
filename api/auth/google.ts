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
        { error: 'Google token verification failed.' },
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
        { error: 'Incomplete Google profile returned.' },
        { status: 401 }
      );
    }

    return Response.json({
      user: {
        id: profile.sub,
        email: profile.email,
        name: profile.name || profile.email,
        picture: profile.picture,
      },
    });
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : 'Google authentication failed.',
      },
      { status: 500 }
    );
  }
}
