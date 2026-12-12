export async function GET(): Promise<Response> {
  const defaultModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const googleClientId =
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    process.env.VITE_GOOGLE_CLIENT_ID?.trim() ||
    '';

  return Response.json({
    ok: true,
    hasServerApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    defaultModel,
    googleClientId,
  });
}
