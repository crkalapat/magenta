import { parsePdfWithGemini } from '../server/geminiParser.ts';
import type { GeminiModelId } from '../shared/types.ts';

const ALLOWED_MODELS = new Set<GeminiModelId>([
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
]);

export async function POST(request: Request): Promise<Response> {
  try {
    const headerKey = (request.headers.get('x-gemini-api-key') || '').trim();
    const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim() || '';

    if (!apiKey) {
      return Response.json(
        {
          error:
            'No Gemini API key configured. Add GEMINI_API_KEY in Vercel Environment Variables or Settings.',
          code: 'MISSING_API_KEY',
        },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return Response.json({ error: 'Please select a PDF file.' }, { status: 400 });
    }

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      return Response.json(
        { error: 'Only PDF files (.pdf) are supported.' },
        { status: 400 }
      );
    }

    const requestedModel = String(
      formData.get('model') || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    ).trim();
    const model: GeminiModelId = ALLOWED_MODELS.has(requestedModel as GeminiModelId)
      ? (requestedModel as GeminiModelId)
      : 'gemini-3.5-flash-lite';

    const pdfBuffer = Buffer.from(await file.arrayBuffer());
    const result = await parsePdfWithGemini({
      pdfBuffer,
      fileName: file.name || 'uploaded-test.pdf',
      apiKey,
      model,
    });

    return Response.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to parse PDF. Please try again.';
    const status = /api key|permission|unauthenticated|401|403/i.test(message)
      ? 401
      : 500;
    return Response.json({ error: message }, { status });
  }
}
