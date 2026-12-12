export async function POST(request: Request): Promise<Response> {
  const isSecure = new URL(request.url).protocol === 'https:';
  const parts = [
    'magenta_session=',
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecure) parts.push('Secure');

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': parts.join('; '),
    },
  });
}
