export async function GET(): Promise<Response> {
  const defaultModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const googleClientId =
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    process.env.VITE_GOOGLE_CLIENT_ID?.trim() ||
    '';
  const cloudSyncEnabled = Boolean(
    (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) &&
      (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)
  );

  return Response.json({
    ok: true,
    hasServerApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    defaultModel,
    googleClientId,
    cloudSyncEnabled,
  });
}
