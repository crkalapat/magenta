import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';

type ChoiceId = 'A' | 'B' | 'C' | 'D';
type GeminiModelId = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash';

const VALID_CHOICE_IDS: ChoiceId[] = ['A', 'B', 'C', 'D'];
const ALLOWED_MODELS = new Set<GeminiModelId>([
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
]);
const INLINE_MAX_BYTES = 14 * 1024 * 1024;

const TEST_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Clean, concise title for the test (e.g., "7th Grade ELA Practice Test").',
    },
    subject: {
      type: Type.STRING,
      description: 'Short subject tag (e.g., "Mathematics", "English Language Arts", "Biology").',
    },
    questions: {
      type: Type.ARRAY,
      description: 'Ordered list of all test questions extracted from the PDF.',
      items: {
        type: Type.OBJECT,
        properties: {
          label: {
            type: Type.STRING,
            description: 'Optional short section/problem label such as "Problem 1 · Step 1" or "Question 1".',
          },
          prompt: {
            type: Type.STRING,
            description:
              'Complete question text. Preserve line breaks with \\n. Wrap fractions, equations, and mathematical expressions cleanly in inline LaTeX ($...$).',
          },
          choices: {
            type: Type.ARRAY,
            description:
              'Between 2 and 3 answer choices (maximum 3: A, B, C). If the PDF has 4 or more choices, keep the correct answer plus the 2 strongest distractors. Generate plausible synthetic wrong choices only if a question is open-ended or missing choices.',
            items: {
              type: Type.OBJECT,
              properties: {
                id: {
                  type: Type.STRING,
                  description: 'Single uppercase letter: A, B, or C.',
                },
                text: {
                  type: Type.STRING,
                  description: 'Answer choice text. Wrap math expressions/fractions in $...$ LaTeX.',
                },
                isSynthetic: {
                  type: Type.BOOLEAN,
                  description: 'True only if this choice was synthesized by AI.',
                },
              },
              required: ['id', 'text'],
            },
          },
          correctChoiceId: {
            type: Type.STRING,
            description:
              'The uppercase letter (A, B, or C) of the correct answer. Match any Answer Key pages if present; otherwise solve accurately.',
          },
          explanation: {
            type: Type.STRING,
            description: 'Brief, clear one-sentence explanation of why the correct choice is right.',
          },
        },
        required: ['prompt', 'choices', 'correctChoiceId'],
      },
    },
  },
  required: ['title', 'questions'],
};

const PARSER_SYSTEM_INSTRUCTION = `You convert uploaded PDF tests, quizzes, and worksheets into a clean, accessible multiple-choice test JSON format for Magenta.

Follow these strict rules:
1. Extract EVERY question in document order. Do NOT turn Answer Key pages, cover sheets, or instruction-only headers into questions.
2. If the PDF contains an Answer Key (e.g. at the end of the document), carefully match every question to its official correct answer from the key.
3. Answer choice count policy (MAXIMUM 3 choices — A, B, or C):
   - NEVER output more than 3 answer choices per question.
   - If a question already has 2 or 3 multiple-choice options in the PDF, PRESERVE those exact options (relabelled A–C).
   - If a question has 4 or more options in the PDF, keep the EXACT correct option plus the 2 strongest distractors (3 total, relabeled A–C).
   - If a question is open-ended, fill-in-the-blank, or short-answer with no choices, solve it accurately, create 2 plausible wrong distractors + 1 correct answer (3 total), shuffle the correct answer position naturally across A–C, and mark the AI-generated choices with isSynthetic: true.
4. Math & typography formatting:
   - Wrap fractions, mixed numbers, algebraic expressions, and math symbols in inline LaTeX using single dollar signs ($...$).
   - Keep plain currency like "$280" outside math mode so it is not treated as LaTeX.
5. Keep prompts concise, clean, and faithful to the original wording. Use \\n to separate distinct lines/sentences in multi-line prompts.
6. Ensure every question has a valid correctChoiceId matching one of its choice IDs (A, B, or C).`;

interface RawParsedResponse {
  title?: string;
  subject?: string;
  questions?: Array<{
    label?: string;
    prompt?: string;
    choices?: Array<{
      id?: string;
      text?: string;
      isSynthetic?: boolean;
    }>;
    correctChoiceId?: string;
    explanation?: string;
  }>;
}

function normalizeParsedResult(
  raw: RawParsedResponse,
  fallbackFileName: string,
  modelUsed: string
) {
  const cleanFileName = fallbackFileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const title = (raw.title || cleanFileName || 'Untitled Test').trim();
  const subject = raw.subject?.trim() || undefined;

  let syntheticChoiceCount = 0;
  const questions = [];

  for (let i = 0; i < (raw.questions?.length ?? 0); i++) {
    const item = raw.questions![i];
    const prompt = (item.prompt || '').trim();
    if (!prompt) continue;

    const allValidChoices = (item.choices || []).filter(
      (c) => typeof c?.text === 'string' && c.text.trim().length > 0
    );

    if (allValidChoices.length < 2) continue;

    const rawCorrect = (item.correctChoiceId || '').trim().toUpperCase().replace(/[^A-D]/g, '');
    const correctIdxInAll = allValidChoices.findIndex(
      (c) => (c.id || '').trim().toUpperCase().replace(/[^A-D]/g, '') === rawCorrect
    );
    const resolvedCorrectIdx = correctIdxInAll >= 0 ? correctIdxInAll : 0;

    // Enforce maximum of 3 choices (A–C) while ALWAYS preserving the correct choice
    let trimmedRaw = allValidChoices;
    if (allValidChoices.length > 3) {
      const correctItem = allValidChoices[resolvedCorrectIdx];
      const distractors = allValidChoices.filter((_, idx) => idx !== resolvedCorrectIdx).slice(0, 2);
      const keepSet = new Set([correctItem, ...distractors]);
      trimmedRaw = allValidChoices.filter((c) => keepSet.has(c)).slice(0, 3);
    }

    const correctItemRef = allValidChoices[resolvedCorrectIdx];
    const choices = trimmedRaw.map((choice, idx) => {
      const newId = VALID_CHOICE_IDS[idx];
      const isSynthetic = Boolean(choice.isSynthetic);
      if (isSynthetic) syntheticChoiceCount++;
      return {
        id: newId,
        text: choice.text!.trim(),
        ...(isSynthetic ? { isSynthetic: true } : {}),
      };
    });

    const newCorrectIdx = Math.max(0, trimmedRaw.indexOf(correctItemRef));
    const mappedCorrect = VALID_CHOICE_IDS[newCorrectIdx] ?? choices[0].id;

    questions.push({
      id: `q-${i + 1}`,
      label: item.label?.trim() || `Question ${i + 1}`,
      prompt,
      choices,
      correctChoiceId: mappedCorrect,
      explanation: item.explanation?.trim() || undefined,
    });
  }

  if (questions.length === 0) {
    throw new Error('NO_QUESTIONS');
  }

  return {
    title,
    subject,
    questions,
    modelUsed,
    stats: {
      questionCount: questions.length,
      syntheticChoiceCount,
    },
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

  if (raw === 'NO_QUESTIONS') {
    return {
      status: 422,
      code: 'NO_QUESTIONS',
      error: "We couldn't find any readable test questions in that PDF.",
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
      error: 'That PDF took too long to process. Try again or use Gemini 3.5 Flash-Lite.',
      retryable: true,
    };
  }

  if (/api key|permission|unauthenticated|401|403/i.test(raw)) {
    return {
      status: 500,
      code: 'CONFIG_ERROR',
      error: 'The PDF reader is temporarily unavailable. Please try again later.',
      retryable: false,
    };
  }

  return {
    status: 500,
    code: 'PARSE_FAILED',
    error: "We couldn't finish reading that PDF. Please try again.",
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
          error: 'The PDF reader is temporarily unavailable.',
          code: 'CONFIG_ERROR',
          retryable: false,
        },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return Response.json(
        { error: 'Please choose a PDF file to upload.', code: 'NO_FILE', retryable: false },
        { status: 400 }
      );
    }

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      return Response.json(
        { error: 'Only PDF files are supported.', code: 'INVALID_TYPE', retryable: false },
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
    const fileName = file.name || 'uploaded-test.pdf';
    const ai = new GoogleGenAI({ apiKey });

    let uploadedFileName: string | undefined;
    try {
      let pdfPart:
        | { inlineData: { data: string; mimeType: string } }
        | { fileData: { fileUri: string; mimeType: string } };

      if (pdfBuffer.byteLength <= INLINE_MAX_BYTES) {
        pdfPart = {
          inlineData: {
            data: pdfBuffer.toString('base64'),
            mimeType: 'application/pdf',
          },
        };
      } else {
        const blob = new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' });
        const uploaded = await ai.files.upload({
          file: blob,
          config: { mimeType: 'application/pdf', displayName: fileName },
        });
        uploadedFileName = uploaded.name;
        if (!uploaded.uri) {
          throw new Error('File upload failed');
        }
        pdfPart = {
          fileData: {
            fileUri: uploaded.uri,
            mimeType: 'application/pdf',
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
                pdfPart,
                {
                  text: `Convert this PDF ("${fileName}") into the Magenta test JSON format. Extract every question cleanly, limit every multiple-choice question to at most 3 choices (2–3 options labeled A–C, always keeping the correct answer), synthesize plausible wrong answers only where choices are missing, and match any Answer Key pages accurately.`,
                },
              ],
            },
          ],
          config: {
            systemInstruction: PARSER_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: TEST_RESPONSE_SCHEMA,
            thinkingConfig: {
              thinkingLevel:
                model === 'gemini-3.5-flash'
                  ? ThinkingLevel.LOW
                  : ThinkingLevel.MINIMAL,
            },
            temperature: 0.15,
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

      let parsed: RawParsedResponse;
      try {
        parsed = JSON.parse(text) as RawParsedResponse;
      } catch {
        const cleaned = text
          .replace(/^```json\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();
        parsed = JSON.parse(cleaned) as RawParsedResponse;
      }

      return Response.json(normalizeParsedResult(parsed, fileName, model));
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
