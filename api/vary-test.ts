import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';

type ChoiceId = 'A' | 'B' | 'C' | 'D';
type GeminiModelId = 'gemini-3.5-flash-lite' | 'gemini-3.5-flash';

interface InputQuestion {
  id: string;
  label?: string;
  prompt: string;
  choices: Array<{ id: ChoiceId; text: string; isSynthetic?: boolean }>;
  correctChoiceId: ChoiceId;
  explanation?: string;
}

const VALID_CHOICE_IDS: ChoiceId[] = ['A', 'B', 'C', 'D'];

const VARY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      description:
        'Same number of questions in the same order as the input, with fresh numbers and newly calculated answer choices for every numeric/math question.',
      items: {
        type: Type.OBJECT,
        properties: {
          id: {
            type: Type.STRING,
            description: 'Exact original question id.',
          },
          label: {
            type: Type.STRING,
            description: 'Keep the original short label (e.g. "Question 1").',
          },
          numbersChanged: {
            type: Type.BOOLEAN,
            description: 'True if the numbers/values in this question were changed.',
          },
          prompt: {
            type: Type.STRING,
            description:
              'Question text with fresh numbers (for numeric/math questions) or faithful original wording (for purely non-numeric questions). Preserve line breaks with \\n and wrap math expressions in inline LaTeX ($...$). Keep plain currency like "$24" outside math mode.',
          },
          choices: {
            type: Type.ARRAY,
            description:
              'Between 2 and 3 answer choices (MAXIMUM 3: A, B, or C): 1 exact correct answer for the NEW numbers plus up to 2 plausible, varied wrong distractors based on realistic mistakes for the NEW numbers. All choices must be unique.',
            items: {
              type: Type.OBJECT,
              properties: {
                id: {
                  type: Type.STRING,
                  description: 'Single uppercase letter: A, B, or C.',
                },
                text: {
                  type: Type.STRING,
                  description:
                    'Answer choice text matching the formatting style of the original choices (wrap math/fractions in $...$).',
                },
              },
              required: ['id', 'text'],
            },
          },
          correctChoiceId: {
            type: Type.STRING,
            description:
              'The uppercase letter (A, B, or C) of the exact verified correct answer.',
          },
          explanation: {
            type: Type.STRING,
            description:
              'Brief, clear one-sentence explanation showing the solution using the NEW numbers.',
          },
        },
        required: ['id', 'prompt', 'choices', 'correctChoiceId', 'numbersChanged'],
      },
    },
  },
  required: ['questions'],
};

const VARIATOR_SYSTEM_INSTRUCTION = `You create fresh Practice Mode variations of existing school test questions for Magenta.

Follow these strict rules:
1. Return the EXACT same number of questions in the EXACT same order, preserving every question's id and label.
2. MAXIMUM 3 ANSWER CHOICES (A, B, or C) per question:
   - NEVER output more than 3 answer choices.
   - If the original question had 2 choices, output 2 choices (A–B). If it had 3 or 4 choices, output exactly 3 choices (A–C: 1 exact correct answer + 2 plausible wrong distractors).
3. For EVERY question that involves numbers, arithmetic, fractions, decimals, ratios, percentages, algebra, geometry, measurements, time, money, data, or numeric word problems:
   - Keep the exact same concept, skill, and grade-level difficulty.
   - Change the numbers to fresh, clean, realistic values that are DIFFERENT from both the original question AND any previous practice version shown to you.
   - Choose numbers that work out cleanly (no messy repeating decimals unless the original problem used decimals).
   - Solve the new problem carefully step-by-step and double-check your arithmetic so the correct answer is 100% mathematically accurate.
   - Generate fresh, varied, plausible wrong answer choices (distractors reflecting common mistakes for the NEW numbers). Never copy old numeric wrong answers from the original question. Ensure all choices are completely distinct.
   - Update the one-sentence explanation so it matches the NEW numbers and answer.
   - Set numbersChanged: true.
4. For purely non-numeric questions (e.g. vocabulary, reading comprehension, history concepts with no meaningful numbers to vary):
   - Keep the prompt and correct answer faithful to the original question, keep at most 3 distinct choices (A–C), and set numbersChanged: false.
5. Math & formatting:
   - Wrap fractions, equations, and mathematical expressions cleanly in inline LaTeX ($...$).
   - Keep plain currency like "$280" outside math mode so it is not treated as LaTeX.
6. Vary which letter (A, B, or C) holds the correct answer across questions rather than putting answers in the same spot.`;

interface RawVariedResponse {
  questions?: Array<{
    id?: string;
    label?: string;
    numbersChanged?: boolean;
    prompt?: string;
    choices?: Array<{
      id?: string;
      text?: string;
    }>;
    correctChoiceId?: string;
    explanation?: string;
  }>;
}

function isTransientError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  return /503|429|high demand|unavailable|overloaded|resource_exhausted|rate limit/i.test(raw);
}

function isModelUnavailableError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  return /404|not found|unsupported|not available|model.*invalid/i.test(raw);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeVariedQuestions(
  raw: RawVariedResponse,
  originals: InputQuestion[],
  modelUsed: string
) {
  const rawList = Array.isArray(raw.questions) ? raw.questions : [];
  const byId = new Map<string, NonNullable<RawVariedResponse['questions']>[number]>();
  for (const item of rawList) {
    if (item?.id) byId.set(item.id, item);
  }

  let changedCount = 0;
  const normalized: InputQuestion[] = originals.map((orig, idx) => {
    const candidate = byId.get(orig.id) ?? rawList[idx];
    if (!candidate || typeof candidate.prompt !== 'string' || !candidate.prompt.trim()) {
      return orig;
    }

    const rawChoices = (candidate.choices ?? []).filter(
      (c) => typeof c?.text === 'string' && c.text.trim().length > 0
    );

    const seenTexts = new Set<string>();
    const deduped: Array<{ oldId: string; text: string }> = [];
    for (const c of rawChoices) {
      const text = c.text!.trim();
      const norm = text.toLowerCase().replace(/\s+/g, ' ');
      if (seenTexts.has(norm)) continue;
      seenTexts.add(norm);
      deduped.push({
        oldId: (c.id || '').trim().toUpperCase().replace(/[^A-D]/g, ''),
        text,
      });
    }

    if (deduped.length < 2) {
      return orig;
    }

    const rawCorrect = (candidate.correctChoiceId || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-D]/g, '');
    const correctIdxInAll = deduped.findIndex((entry) => entry.oldId === rawCorrect);
    if (correctIdxInAll < 0) {
      return orig;
    }

    // Enforce maximum 3 choices (A–C) while always preserving the correct choice
    const correctRef = deduped[correctIdxInAll];
    let trimmed = deduped;
    if (deduped.length > 3) {
      const distractors = deduped.filter((_, i) => i !== correctIdxInAll).slice(0, 2);
      const keepSet = new Set([correctRef, ...distractors]);
      trimmed = deduped.filter((entry) => keepSet.has(entry)).slice(0, 3);
    }

    const choices = trimmed.map((entry, cIdx) => ({
      id: VALID_CHOICE_IDS[cIdx],
      text: entry.text,
    }));

    const newCorrectIdx = Math.max(0, trimmed.indexOf(correctRef));
    const mappedCorrect = VALID_CHOICE_IDS[newCorrectIdx];

    const prompt = candidate.prompt.trim();
    const actuallyChanged =
      Boolean(candidate.numbersChanged) ||
      prompt.toLowerCase() !== orig.prompt.trim().toLowerCase();
    if (actuallyChanged) changedCount++;

    return {
      id: orig.id,
      label: candidate.label?.trim() || orig.label,
      prompt,
      choices,
      correctChoiceId: mappedCorrect,
      explanation: candidate.explanation?.trim() || orig.explanation,
    };
  });

  return {
    questions: normalized,
    changedCount,
    totalCount: normalized.length,
    modelUsed,
  };
}

export async function POST(request: Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      return Response.json(
        {
          error: 'Number variation is temporarily unavailable.',
          code: 'CONFIG_ERROR',
          retryable: false,
        },
        { status: 500 }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      title?: string;
      subject?: string;
      questions?: InputQuestion[];
      previousPrompts?: Array<{ id: string; prompt: string }>;
      model?: GeminiModelId;
    } | null;

    if (!body || !Array.isArray(body.questions) || body.questions.length === 0) {
      return Response.json(
        { error: 'Please include test questions to vary.', code: 'NO_QUESTIONS', retryable: false },
        { status: 400 }
      );
    }

    const questions = body.questions.slice(0, 60);
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Practice Test';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : undefined;
    const previousPrompts = Array.isArray(body.previousPrompts)
      ? body.previousPrompts.slice(0, 60)
      : [];

    const ai = new GoogleGenAI({ apiKey });
    const candidates: GeminiModelId[] = ['gemini-3.5-flash', 'gemini-3.5-flash-lite'];

    const compactQuestions = questions.map((q) => ({
      id: q.id,
      label: q.label,
      prompt: q.prompt,
      choices: q.choices.map((c) => ({ id: c.id, text: c.text })),
      correctChoiceId: q.correctChoiceId,
      explanation: q.explanation,
    }));

    const prevBlock =
      previousPrompts.length > 0
        ? `\n\nPrevious practice version prompts (do NOT reuse these exact numbers either):\n${JSON.stringify(previousPrompts)}`
        : '';

    const userPrompt = `Create a fresh practice version of this test ("${title}"${subject ? `, Subject: ${subject}` : ''}) with brand-new numbers for every numeric/math question, accurately re-solved answers, and fresh varied wrong choices.\n\nOriginal questions:\n${JSON.stringify(compactQuestions)}${prevBlock}`;

    let lastError: unknown = null;

    for (const model of candidates) {
      const callModel = () =>
        ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          config: {
            systemInstruction: VARIATOR_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: VARY_RESPONSE_SCHEMA,
            thinkingConfig: {
              thinkingLevel:
                model === 'gemini-3.5-flash' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
            },
            temperature: 0.7,
            maxOutputTokens: 32768,
          },
        });

      try {
        let response;
        try {
          response = await callModel();
        } catch (firstErr) {
          if (isTransientError(firstErr)) {
            await sleep(1200);
            response = await callModel();
          } else {
            throw firstErr;
          }
        }

        const text = response.text;
        if (!text) throw new Error('Empty response');

        let parsed: RawVariedResponse;
        try {
          parsed = JSON.parse(text) as RawVariedResponse;
        } catch {
          const cleaned = text
            .replace(/^```json\s*/i, '')
            .replace(/```\s*$/i, '')
            .trim();
          parsed = JSON.parse(cleaned) as RawVariedResponse;
        }

        return Response.json(normalizeVariedQuestions(parsed, questions, model));
      } catch (err) {
        lastError = err;
        if (isModelUnavailableError(err) || isTransientError(err)) {
          continue;
        }
        throw err;
      }
    }

    throw lastError ?? new Error('Unable to generate new practice numbers.');
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err || '');
    const status = /503|high demand|unavailable|overloaded/i.test(raw)
      ? 503
      : /429|quota|rate limit|resource_exhausted/i.test(raw)
        ? 429
        : 500;
    return Response.json(
      {
        error: "We couldn't generate new numbers right now. Please try again in a moment.",
        code: status === 503 ? 'HIGH_DEMAND' : status === 429 ? 'RATE_LIMITED' : 'VARY_FAILED',
        retryable: true,
      },
      { status }
    );
  }
}
