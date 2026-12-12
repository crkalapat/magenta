import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import type { ChoiceId, GeminiModelId, ParsePdfResponse, Question } from '../shared/types.ts';

const VALID_CHOICE_IDS: ChoiceId[] = ['A', 'B', 'C', 'D'];
const INLINE_MAX_BYTES = 14 * 1024 * 1024; // 14 MB inline, Files API above that

const TEST_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Clean, concise title for the test (e.g., "7th Grade Math Midterm Review").',
    },
    subject: {
      type: Type.STRING,
      description: 'Short subject tag (e.g., "Mathematics", "Biology", "History").',
    },
    questions: {
      type: Type.ARRAY,
      description: 'Ordered list of all test questions extracted from the PDF.',
      items: {
        type: Type.OBJECT,
        properties: {
          label: {
            type: Type.STRING,
            description:
              'Optional short section/problem label such as "Problem 1 · Step 1" or "Question 1".',
          },
          prompt: {
            type: Type.STRING,
            description:
              'Complete question text. Preserve line breaks with \\n. Wrap fractions, equations, and mathematical expressions cleanly in inline LaTeX ($...$), e.g. "Express $6\\frac{5}{8}$ as a decimal."',
          },
          choices: {
            type: Type.ARRAY,
            description:
              'Between 2 and 4 answer choices. Keep the PDF original choices when present (up to 4). Generate plausible synthetic wrong choices only if a question is open-ended or missing choices.',
            items: {
              type: Type.OBJECT,
              properties: {
                id: {
                  type: Type.STRING,
                  description: 'Single uppercase letter: A, B, C, or D.',
                },
                text: {
                  type: Type.STRING,
                  description:
                    'Answer choice text. Wrap math expressions/fractions in $...$ LaTeX, e.g. "$\\frac{3}{4}$" or "$5 \\div 8$".',
                },
                isSynthetic: {
                  type: Type.BOOLEAN,
                  description:
                    'True only if this choice was synthesized by AI (not originally printed in the PDF).',
                },
              },
              required: ['id', 'text'],
            },
          },
          correctChoiceId: {
            type: Type.STRING,
            description:
              'The uppercase letter (A, B, C, or D) of the correct answer. Use any Answer Key pages in the PDF if present; otherwise solve accurately.',
          },
          explanation: {
            type: Type.STRING,
            description:
              'Brief, clear one-sentence explanation of why the correct choice is right.',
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
3. Answer choice count policy:
   - If a question already has 2, 3, or 4 multiple-choice options in the PDF, PRESERVE those exact options (do NOT add extra synthetic options unless an option is missing or corrupted).
   - If a question has more than 4 options, keep the correct option plus the 3 strongest distractors (4 total, relabeled A–D).
   - If a question is open-ended, fill-in-the-blank, or short-answer with no choices, solve it accurately, create 3 plausible wrong distractors + 1 correct answer (4 total), shuffle the correct answer position naturally across A–D, and mark the AI-generated choices with isSynthetic: true.
4. Math & typography formatting:
   - Wrap fractions, mixed numbers, algebraic expressions, and math symbols in inline LaTeX using single dollar signs ($...$).
   - Examples: "$6\\frac{5}{8}$", "$\\frac{3}{12} + \\frac{1}{12} = ?$", "$5 \\div 8$", "$-12 \\times (-3)$", "$\\frac{x}{42} = \\frac{3}{7}$", "$7x = 126$".
   - For literal currency like "$280" or "$40 per hour", NEVER wrap plain currency in LaTeX dollar delimiters — keep "$280" as plain text or write "\\$280" only if inside math. Specifically, outside $...$, plain "$280" followed by a number is safe when there is no closing "$", or simply write "USD" only if ambiguous. Best practice: keep currency outside math mode like "Calculate the unit rate for $280 earned in 7 hours." with no second "$" in that text, or only use $...$ around actual math expressions.
5. Keep prompts concise, clean, and faithful to the original wording. Use \\n to separate distinct lines/sentences in multi-line prompts.
6. Ensure every question has a valid correctChoiceId matching one of its choice IDs.`;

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
): ParsePdfResponse {
  const cleanFileName = fallbackFileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const title = (raw.title || cleanFileName || 'Untitled Test').trim();
  const subject = raw.subject?.trim() || undefined;

  let syntheticChoiceCount = 0;
  const questions: Question[] = [];

  for (let i = 0; i < (raw.questions?.length ?? 0); i++) {
    const item = raw.questions![i];
    const prompt = (item.prompt || '').trim();
    if (!prompt) continue;

    const rawChoices = (item.choices || [])
      .filter((c) => typeof c?.text === 'string' && c.text.trim().length > 0)
      .slice(0, 4);

    if (rawChoices.length < 2) continue;

    // Map choices cleanly to A, B, C, D and preserve mapping for correctChoiceId
    const oldIdToNewId = new Map<string, ChoiceId>();
    const choices = rawChoices.map((choice, idx) => {
      const newId = VALID_CHOICE_IDS[idx];
      const oldId = (choice.id || '').trim().toUpperCase().replace(/[^A-D]/g, '');
      if (oldId) oldIdToNewId.set(oldId, newId);
      const isSynthetic = Boolean(choice.isSynthetic);
      if (isSynthetic) syntheticChoiceCount++;
      return {
        id: newId,
        text: choice.text!.trim(),
        ...(isSynthetic ? { isSynthetic: true } : {}),
      };
    });

    const rawCorrect = (item.correctChoiceId || '').trim().toUpperCase().replace(/[^A-D]/g, '');
    const mappedCorrect =
      oldIdToNewId.get(rawCorrect) ??
      (choices.some((c) => c.id === rawCorrect) ? (rawCorrect as ChoiceId) : choices[0].id);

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
    throw new Error(
      'No questions could be extracted from this PDF. Make sure the PDF contains readable test or worksheet questions.'
    );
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

export async function parsePdfWithGemini(params: {
  pdfBuffer: Buffer;
  fileName: string;
  apiKey: string;
  model?: GeminiModelId;
}): Promise<ParsePdfResponse> {
  const { pdfBuffer, fileName, apiKey } = params;
  const model: GeminiModelId = params.model || 'gemini-3.5-flash-lite';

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
        throw new Error('Gemini file upload did not return a file URI.');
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
                text: `Convert this PDF ("${fileName}") into the Magenta test JSON format. Extract every question cleanly, preserve existing multiple-choice answers (2–4 options), synthesize plausible wrong answers only where choices are missing, and match any Answer Key pages accurately.`,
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
      const msg = firstErr instanceof Error ? firstErr.message : String(firstErr || '');
      if (/503|429|high demand|unavailable|overloaded|resource_exhausted/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 1400));
        response = await callGemini();
      } else {
        throw firstErr;
      }
    }

    const text = response.text;
    if (!text) {
      throw new Error('Gemini returned an empty response while parsing the PDF.');
    }

    let parsed: RawParsedResponse;
    try {
      parsed = JSON.parse(text) as RawParsedResponse;
    } catch {
      // Attempt to salvage JSON wrapped in markdown fences if any
      const cleaned = text
        .replace(/^```json\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
      parsed = JSON.parse(cleaned) as RawParsedResponse;
    }

    return normalizeParsedResult(parsed, fileName, model);
  } finally {
    if (uploadedFileName) {
      ai.files.delete({ name: uploadedFileName }).catch(() => {
        // Best-effort cleanup
      });
    }
  }
}
