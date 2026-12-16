import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';

type GeminiModelId = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash';
type WorksheetBlockType =
  | 'heading'
  | 'directions'
  | 'paragraph'
  | 'question'
  | 'list'
  | 'word_bank'
  | 'visual_note';

const ALLOWED_MODELS = new Set<GeminiModelId>([
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
]);

const VALID_BLOCK_TYPES = new Set<WorksheetBlockType>([
  'heading',
  'directions',
  'paragraph',
  'question',
  'list',
  'word_bank',
  'visual_note',
]);

const INLINE_MAX_BYTES = 14 * 1024 * 1024;

const WORKSHEET_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Clean, concise title for the worksheet (e.g., "Fraction Practice Worksheet").',
    },
    subject: {
      type: Type.STRING,
      description: 'Short subject tag (e.g., "Mathematics", "Reading", "Science", "Social Studies").',
    },
    subtitle: {
      type: Type.STRING,
      description: 'Optional short subtitle such as grade level, unit, or page header.',
    },
    blocks: {
      type: Type.ARRAY,
      description: 'Ordered list of clean, accessible large-print content blocks recreating the worksheet.',
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            description:
              'Block type: "heading", "directions", "paragraph", "question", "list", "word_bank", or "visual_note".',
          },
          number: {
            type: Type.STRING,
            description: 'Optional problem/item label like "1.", "2.", "Part A", or "Problem 3".',
          },
          text: {
            type: Type.STRING,
            description:
              'Clean, legible text. Fix blurry OCR typos faithfully without changing the academic content. Wrap fractions, equations, and math symbols in inline LaTeX ($...$). Keep plain currency like "$5" outside math mode.',
          },
          choices: {
            type: Type.ARRAY,
            description: 'Optional multiple-choice options if present on the worksheet (e.g., ["A. 3/4", "B. 1/2"]).',
            items: { type: Type.STRING },
          },
          items: {
            type: Type.ARRAY,
            description: 'Optional items for a "list" or "word_bank" block.',
            items: { type: Type.STRING },
          },
          answerLines: {
            type: Type.INTEGER,
            description:
              'Suggested number of blank writing lines (0 to 5) to render below an open-ended question.',
          },
        },
        required: ['type', 'text'],
      },
    },
  },
  required: ['title', 'blocks'],
};

const CLEANER_SYSTEM_INSTRUCTION = `You reconstruct blurry, faded, or low-contrast scanned school worksheets and workbook pages into clean, crisp, large-print accessible documents.

Follow these strict rules:
1. Preserve EVERY section, direction, reading passage, word bank, list, and numbered problem in the exact order shown on the worksheet.
2. Do NOT omit questions, simplify away academic content, or invent answers. Only reconstruct what is on the worksheet cleanly and accurately.
3. For blurry or partially faded scans, use surrounding context carefully to transcribe words accurately and cleanly without gibberish or scan artifacts (ignore staple marks, copier smudges, page footers, copyright lines, or stray margin noise).
4. Math & typography formatting:
   - Wrap fractions, mixed numbers, exponents, equations, and math symbols in inline LaTeX using single dollar signs ($...$).
   - Keep plain currency like "$12" outside math mode so it is not treated as LaTeX.
   - Use \\n for intentional line breaks inside a paragraph or multi-line problem.
5. For open-ended or fill-in-the-blank questions that expect a written answer, set answerLines between 1 and 4 based on the space given on the original page (0 for multiple-choice or non-question blocks).
6. If the worksheet includes an important diagram, map, chart, or picture that cannot be represented purely as text, insert a concise "visual_note" block describing what appears there so the teacher/student can pair it with the Cleaned Scan view.`;

interface RawWorksheetResponse {
  title?: string;
  subject?: string;
  subtitle?: string;
  blocks?: Array<{
    type?: string;
    number?: string;
    text?: string;
    choices?: string[];
    items?: string[];
    answerLines?: number;
  }>;
}

function resolveMimeType(file: File): string | null {
  const lower = file.name.toLowerCase();
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) return 'application/pdf';
  if (file.type === 'image/png' || lower.endsWith('.png')) return 'image/png';
  if (file.type === 'image/jpeg' || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (file.type === 'image/webp' || lower.endsWith('.webp')) return 'image/webp';
  return null;
}

function normalizeWorksheetResult(
  raw: RawWorksheetResponse,
  fallbackFileName: string,
  modelUsed: string
) {
  const cleanFileName = fallbackFileName
    .replace(/\.(pdf|png|jpe?g|webp)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const title = (raw.title || cleanFileName || 'Cleaned Worksheet').trim();
  const subject = raw.subject?.trim() || undefined;
  const subtitle = raw.subtitle?.trim() || undefined;

  const blocks = [];
  for (let i = 0; i < (raw.blocks?.length ?? 0); i++) {
    const item = raw.blocks![i];
    const text = (item.text || '').trim();
    const items = Array.isArray(item.items)
      ? item.items.map((s) => String(s || '').trim()).filter(Boolean)
      : undefined;
    const choices = Array.isArray(item.choices)
      ? item.choices.map((s) => String(s || '').trim()).filter(Boolean)
      : undefined;

    if (!text && (!items || items.length === 0)) continue;

    const rawType = (item.type || 'paragraph').trim().toLowerCase() as WorksheetBlockType;
    const type: WorksheetBlockType = VALID_BLOCK_TYPES.has(rawType) ? rawType : 'paragraph';
    const answerLines =
      typeof item.answerLines === 'number' && Number.isFinite(item.answerLines)
        ? Math.max(0, Math.min(5, Math.round(item.answerLines)))
        : undefined;

    blocks.push({
      id: `b-${i + 1}`,
      type,
      ...(item.number?.trim() ? { number: item.number.trim() } : {}),
      text: text || (type === 'word_bank' ? 'Word Bank' : ''),
      ...(choices && choices.length > 0 ? { choices } : {}),
      ...(items && items.length > 0 ? { items } : {}),
      ...(answerLines && answerLines > 0 ? { answerLines } : {}),
    });
  }

  if (blocks.length === 0) {
    throw new Error('NO_CONTENT');
  }

  return {
    title,
    subject,
    subtitle,
    blocks,
    modelUsed,
  };
}

function isTransientError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  return /503|429|high demand|unavailable|overloaded|resource_exhausted|rate limit/i.test(raw);
}

function toFriendlyError(err: unknown): {
  status: number;
  code: string;
  error: string;
  retryable: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err || '');

  if (raw === 'NO_CONTENT') {
    return {
      status: 422,
      code: 'NO_CONTENT',
      error: "We couldn't find readable text on that page. Try the Cleaned Scan view instead.",
      retryable: false,
    };
  }

  if (/503|high demand|unavailable|overloaded/i.test(raw)) {
    return {
      status: 503,
      code: 'HIGH_DEMAND',
      error: 'The AI reader is briefly busy right now. Please try again in a moment.',
      retryable: true,
    };
  }

  if (/429|quota|rate limit|resource_exhausted/i.test(raw)) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      error: 'Too many uploads at once. Wait a few seconds and try again.',
      retryable: true,
    };
  }

  if (/504|timeout|deadline|timed out/i.test(raw)) {
    return {
      status: 504,
      code: 'TIMEOUT',
      error: 'That file took too long to read. Try again or switch to Flash-Lite.',
      retryable: true,
    };
  }

  if (/api key|permission|unauthenticated|401|403/i.test(raw)) {
    return {
      status: 500,
      code: 'CONFIG_ERROR',
      error: 'The large-print reader is temporarily unavailable.',
      retryable: false,
    };
  }

  return {
    status: 500,
    code: 'CLEAN_FAILED',
    error: "We couldn't finish rebuilding that worksheet right now. Please try again.",
    retryable: true,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      return Response.json(
        {
          error: 'Large-print retyping is not enabled in local preview without an API key.',
          code: 'MISSING_API_KEY',
          retryable: false,
        },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return Response.json(
        { error: 'Please choose a PDF or image file to upload.', code: 'NO_FILE', retryable: false },
        { status: 400 }
      );
    }

    const mimeType = resolveMimeType(file);
    if (!mimeType) {
      return Response.json(
        {
          error: 'Please upload a PDF, PNG, JPG, or WebP file.',
          code: 'INVALID_TYPE',
          retryable: false,
        },
        { status: 400 }
      );
    }

    const requestedModel = String(
      formData.get('model') || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    ).trim();
    const model: GeminiModelId = ALLOWED_MODELS.has(requestedModel as GeminiModelId)
      ? (requestedModel as GeminiModelId)
      : 'gemini-3.5-flash-lite';

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const fileName = file.name || 'worksheet.pdf';
    const ai = new GoogleGenAI({ apiKey });

    let uploadedFileName: string | undefined;
    try {
      let mediaPart:
        | { inlineData: { data: string; mimeType: string } }
        | { fileData: { fileUri: string; mimeType: string } };

      if (fileBuffer.byteLength <= INLINE_MAX_BYTES) {
        mediaPart = {
          inlineData: {
            data: fileBuffer.toString('base64'),
            mimeType,
          },
        };
      } else {
        const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
        const uploaded = await ai.files.upload({
          file: blob,
          config: { mimeType, displayName: fileName },
        });
        uploadedFileName = uploaded.name;
        if (!uploaded.uri) {
          throw new Error('File upload failed');
        }
        mediaPart = {
          fileData: {
            fileUri: uploaded.uri,
            mimeType,
          },
        };
      }

      const callGemini = () =>
        ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                mediaPart,
                {
                  text: `Reconstruct this scanned worksheet ("${fileName}") into a crisp, clean, large-print accessible document JSON. Preserve every heading, direction, passage, word bank, and numbered problem accurately, format math in inline LaTeX ($...$), and suggest writing lines for open-ended questions.`,
                },
              ],
            },
          ],
          config: {
            systemInstruction: CLEANER_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: WORKSHEET_RESPONSE_SCHEMA,
            thinkingConfig: {
              thinkingLevel:
                model === 'gemini-3.5-flash'
                  ? ThinkingLevel.LOW
                  : ThinkingLevel.MINIMAL,
            },
            temperature: 0.1,
            maxOutputTokens: 65536,
          },
        });

      let response;
      try {
        response = await callGemini();
      } catch (firstErr) {
        if (isTransientError(firstErr)) {
          await sleep(1400);
          response = await callGemini();
        } else {
          throw firstErr;
        }
      }

      const text = response.text;
      if (!text) {
        throw new Error('Empty response');
      }

      let parsed: RawWorksheetResponse;
      try {
        parsed = JSON.parse(text) as RawWorksheetResponse;
      } catch {
        const cleaned = text
          .replace(/^```json\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();
        parsed = JSON.parse(cleaned) as RawWorksheetResponse;
      }

      return Response.json(normalizeWorksheetResult(parsed, fileName, model));
    } finally {
      if (uploadedFileName) {
        ai.files.delete({ name: uploadedFileName }).catch(() => {});
      }
    }
  } catch (err) {
    const friendly = toFriendlyError(err);
    return Response.json(
      {
        error: friendly.error,
        code: friendly.code,
        retryable: friendly.retryable,
      },
      { status: friendly.status }
    );
  }
}
