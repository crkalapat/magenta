import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';

type ChoiceId = 'A' | 'B' | 'C' | 'D';
type LessonType = 'wonder' | 'guided' | 'reading' | 'vocabulary' | 'concept' | 'review';
type LessonQuestionCategory = 'spell' | 'known' | 'semi_open' | 'prior_knowledge' | 'open';

const VALID_CHOICE_IDS: ChoiceId[] = ['A', 'B', 'C', 'D'];
const VALID_LESSON_TYPES = new Set<LessonType>([
  'wonder',
  'guided',
  'reading',
  'vocabulary',
  'concept',
  'review',
]);
const VALID_CATEGORIES = new Set<LessonQuestionCategory>([
  'spell',
  'known',
  'semi_open',
  'prior_knowledge',
  'open',
]);

const INLINE_TOTAL_MAX_BYTES = 14 * 1024 * 1024;
const MAX_FILES = 10;

const LESSON_MODEL_CANDIDATES = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash',
];

const LESSON_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Clean, engaging lesson title.',
    },
    wonderQuestion: {
      type: Type.STRING,
      description:
        'A Wonderopolis-style curiosity question hook that frames the entire lesson (e.g., "Ever wonder how plants turn sunlight into food?").',
    },
    subject: {
      type: Type.STRING,
      description: 'Short subject tag such as "Science", "History", "English", or "Mathematics".',
    },
    lessonType: {
      type: Type.STRING,
      description: 'One of: "wonder", "guided", "reading", "vocabulary", "concept", or "review".',
    },
    summary: {
      type: Type.STRING,
      description: 'One engaging sentence summarizing what the learner will discover.',
    },
    sections: {
      type: Type.ARRAY,
      description:
        'Ordered sequence of 4 to 7 Wonderopolis + Spellers Method reading sections, each followed by scaffolded Spellboard & comprehension questions.',
      items: {
        type: Type.OBJECT,
        properties: {
          heading: {
            type: Type.STRING,
            description: 'Short, curious section heading (2 to 6 words).',
          },
          passage: {
            type: Type.STRING,
            description:
              'Lively, Wonderopolis-style educational paragraph (3 to 5 crisp sentences, ~50 to 90 words). Presumes competence, sparks curiosity, and teaches real concepts clearly. Wrap math expressions in inline LaTeX ($...$).',
          },
          didYouKnow: {
            type: Type.STRING,
            description:
              'Optional short 1-sentence "Did You Know?" fun fact or curiosity note tied to this section.',
          },
          keyWords: {
            type: Type.ARRAY,
            description:
              '2 to 4 Wonder Words (key vocabulary, proper nouns, or core concepts) that appear verbatim inside this section passage.',
            items: { type: Type.STRING },
          },
          questions: {
            type: Type.ARRAY,
            description:
              '2 to 3 Spellers Method questions immediately following this passage: typically 1 "spell" warm-up word, 1 "known" recall question, and 1 "semi_open", "prior_knowledge", or "open" question.',
            items: {
              type: Type.OBJECT,
              properties: {
                category: {
                  type: Type.STRING,
                  description:
                    'Question tier: "spell", "known", "semi_open", "prior_knowledge", or "open".',
                },
                prompt: {
                  type: Type.STRING,
                  description:
                    'Clear, respectful question prompt. Wrap math expressions in inline LaTeX ($...$).',
                },
                spellAnswer: {
                  type: Type.STRING,
                  description:
                    'Concise target answer to spell on the letterboard (1 to 2 words or a number).',
                },
                acceptedAnswers: {
                  type: Type.ARRAY,
                  description: 'Other acceptable spelled answers, synonyms, or variants.',
                  items: { type: Type.STRING },
                },
                isOpenEnded: {
                  type: Type.BOOLEAN,
                  description: 'True ONLY for "open" opinion/curiosity questions.',
                },
                choices: {
                  type: Type.ARRAY,
                  description: '2 or 3 concise multiple-choice options labeled A–C (maximum 3).',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: {
                        type: Type.STRING,
                        description: 'Uppercase letter: A, B, C, or D.',
                      },
                      text: {
                        type: Type.STRING,
                        description: 'Answer choice text. Wrap math expressions in $...$ LaTeX.',
                      },
                    },
                    required: ['id', 'text'],
                  },
                },
                correctChoiceId: {
                  type: Type.STRING,
                  description: 'Uppercase letter (A, B, C, or D) of the correct choice.',
                },
                explanation: {
                  type: Type.STRING,
                  description:
                    'Warm, encouraging one-sentence immediate feedback reinforcing the concept.',
                },
              },
              required: [
                'category',
                'prompt',
                'spellAnswer',
                'choices',
                'correctChoiceId',
                'explanation',
              ],
            },
          },
        },
        required: ['heading', 'passage', 'keyWords', 'questions'],
      },
    },
  },
  required: ['title', 'wonderQuestion', 'subject', 'lessonType', 'sections'],
};

const LESSON_SYSTEM_INSTRUCTION = `You are an expert curriculum writer creating interactive lessons modeled directly on the Wonderopolis lesson booklets and the Spellers Method for Magenta.

You will receive one or more uploaded study files (PDFs, textbook pages, slides, notes, or photos) along with a requested lesson name, subject, and lesson style. Piece ALL uploaded files together into one cohesive, curiosity-driven, logically sequenced lesson — synthesize across pages cleanly, remove duplicate noise/headers/page numbers, and preserve every core academic concept.

Follow the Wonderopolis Lesson Book + Spellers Method structure faithfully:
1. Wonderopolis Style & Tone (Presume Competence):
   - Frame the lesson around an inviting, curiosity-sparking Wonder Question (e.g., "Ever wonder why...?", "Have you ever wondered how...?").
   - Write lively, conversational, intellectually rich, age-appropriate prose that sparks genuine curiosity and treats the learner with full respect. Never oversimplify or talk down.
   - Keep sentences vivid, concrete, and rhythmic so they sound great both on screen and read aloud.
   - Optionally include a brief, fascinating "Did You Know?" one-liner on sections where an extra fun fact or real-world detail shines.
2. Calm, Focused Reading Chunks:
   - Break the combined content into 4 to 7 cohesive sections (minimum 3 if the upload is a single short page).
   - Each section's passage should be 3 to 5 clear sentences (~50 to 90 words) centered on one distinct idea.
3. Wonder Words (Key Words) in Every Section:
   - Choose 2 to 4 target Wonder Words (important vocabulary, proper nouns, or anchor concepts) per section.
   - Every key word MUST appear verbatim inside that section's passage (exact spelling, case-insensitive match) so the UI can highlight it right in context and present it in the Wonder Words bar.
4. Spellers Method Question Progression After Each Section (for the Interactive Spellboard AND Choices mode):
   - Generate 3 questions per section (or 2 for short sections) following the classic Spellers Method ladder:
     a) **Spell Word ("spell")** warm-up (on most sections): Ask the learner to spell one standout Wonder Word from the passage just read, e.g. prompt: "Spell the Wonder Word: PHOTOSYNTHESIS" (with spellAnswer: "PHOTOSYNTHESIS", and 4 choices where the correct choice is that word or its meaning). Keep target words crisp and fun to spell (1 word, 4–14 letters).
     b) **Known ("known")**: A direct factual comprehension question whose exact 1-to-2-word answer is right in the passage just read! Make sure spellAnswer is a clean single word or very short 2-word answer/number so it is comfortable to spell on a letterboard (include singular/plural/synonym variants in acceptedAnswers).
     c) **Semi-Open ("semi_open")** or **Prior Knowledge ("prior_knowledge")**: Connects the passage to an example, category, number/math tie-in, or real-world knowledge. Keep spellAnswer crisp (1–2 words) and list multiple valid short answers in acceptedAnswers!
     d) On the **final section**, finish with an **Open ("open")** "Keep Wondering!" reflection question (isOpenEnded: true) inviting the learner's own opinion, prediction, or curiosity, while still providing 4 thoughtful multiple-choice options for Choices mode.
5. Choice Quality & Immediate Feedback:
   - Every question must also have 4 clear, distinct multiple-choice options (A–D) with correctChoiceId distributed naturally across A–D (never always A), so learners can seamlessly switch between Spellboard and Choices at any time.
   - Every question must include a warm, encouraging 1-sentence explanation for immediate feedback.
6. Math & Formatting:
   - Wrap fractions, equations, and math symbols in inline LaTeX ($...$). Keep plain currency like "$25" outside math mode.`;

interface RawLessonResponse {
  title?: string;
  wonderQuestion?: string;
  subject?: string;
  lessonType?: string;
  summary?: string;
  sections?: Array<{
    heading?: string;
    passage?: string;
    didYouKnow?: string;
    keyWords?: string[];
    questions?: Array<{
      category?: string;
      prompt?: string;
      spellAnswer?: string;
      acceptedAnswers?: string[];
      isOpenEnded?: boolean;
      choices?: Array<{ id?: string; text?: string }>;
      correctChoiceId?: string;
      explanation?: string;
    }>;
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

function normalizeLessonResult(
  raw: RawLessonResponse,
  defaults: { title: string; subject: string; lessonType: LessonType },
  modelUsed: string
) {
  const title = (defaults.title.trim() || raw.title?.trim() || 'Untitled Lesson').trim();
  const wonderQuestion = raw.wonderQuestion?.trim() || undefined;
  const subject = (defaults.subject.trim() || raw.subject?.trim() || 'General').trim();
  const rawType = (raw.lessonType || '').trim().toLowerCase() as LessonType;
  const lessonType: LessonType = VALID_LESSON_TYPES.has(defaults.lessonType)
    ? defaults.lessonType
    : VALID_LESSON_TYPES.has(rawType)
      ? rawType
      : 'wonder';

  const sections: Array<{
    id: string;
    heading: string;
    passage: string;
    didYouKnow?: string;
    keyWords: string[];
    questions: Array<{
      id: string;
      label: string;
      category: LessonQuestionCategory;
      prompt: string;
      spellAnswer: string;
      acceptedAnswers: string[];
      isOpenEnded: boolean;
      choices: Array<{ id: ChoiceId; text: string }>;
      correctChoiceId: ChoiceId;
      explanation?: string;
    }>;
  }> = [];
  let totalQuestions = 0;
  let totalKeyWords = 0;

  for (let sIdx = 0; sIdx < (raw.sections?.length ?? 0); sIdx++) {
    const rawSec = raw.sections![sIdx];
    const passage = (rawSec?.passage || '').trim();
    if (!passage) continue;

    const heading: string = (rawSec?.heading || `Part ${sections.length + 1}`).trim();
    const didYouKnow = rawSec?.didYouKnow?.trim() || undefined;

    const seenWords = new Set<string>();
    const keyWords: string[] = [];
    for (const w of rawSec?.keyWords || []) {
      const cleaned = typeof w === 'string' ? w.trim() : '';
      const lower = cleaned.toLowerCase();
      if (cleaned && !seenWords.has(lower)) {
        seenWords.add(lower);
        keyWords.push(cleaned);
      }
      if (keyWords.length >= 5) break;
    }

    const questions = [];
    for (let qIdx = 0; qIdx < (rawSec?.questions?.length ?? 0); qIdx++) {
      const rawQ = rawSec.questions![qIdx];
      const prompt = (rawQ?.prompt || '').trim();
      if (!prompt) continue;

      const allValidChoices = (rawQ?.choices || []).filter(
        (c) => typeof c?.text === 'string' && c.text.trim().length > 0
      );
      if (allValidChoices.length < 2) continue;

      const rawCorrect = (rawQ?.correctChoiceId || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-D]/g, '');
      const correctIdxInAll = allValidChoices.findIndex(
        (c) => (c.id || '').trim().toUpperCase().replace(/[^A-D]/g, '') === rawCorrect
      );
      const resolvedCorrectIdx = correctIdxInAll >= 0 ? correctIdxInAll : 0;
      const correctItemRef = allValidChoices[resolvedCorrectIdx];

      let trimmedRaw = allValidChoices;
      if (allValidChoices.length > 3) {
        const distractors = allValidChoices
          .filter((_, idx) => idx !== resolvedCorrectIdx)
          .slice(0, 2);
        const keepSet = new Set([correctItemRef, ...distractors]);
        trimmedRaw = allValidChoices.filter((c) => keepSet.has(c)).slice(0, 3);
      }

      const choices = trimmedRaw.map((choice, idx) => ({
        id: VALID_CHOICE_IDS[idx],
        text: choice.text!.trim(),
      }));

      const newCorrectIdx = Math.max(0, trimmedRaw.indexOf(correctItemRef));
      const mappedCorrect = VALID_CHOICE_IDS[newCorrectIdx] ?? choices[0].id;

      const rawCat = (rawQ?.category || '').trim().toLowerCase() as LessonQuestionCategory;
      const category: LessonQuestionCategory = VALID_CATEGORIES.has(rawCat)
        ? rawCat
        : qIdx === 0
          ? 'known'
          : 'semi_open';

      const correctChoiceText =
        choices.find((c) => c.id === mappedCorrect)?.text || choices[0].text;
      const spellAnswer = (rawQ?.spellAnswer || correctChoiceText || '').trim();
      const acceptedAnswers = Array.from(
        new Set(
          [
            spellAnswer,
            ...(Array.isArray(rawQ?.acceptedAnswers) ? rawQ.acceptedAnswers : []),
          ]
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim())
        )
      );

      totalQuestions++;
      questions.push({
        id: `ls-${sections.length + 1}-q-${questions.length + 1}`,
        label: `Part ${sections.length + 1} · Question ${questions.length + 1}`,
        category,
        prompt,
        spellAnswer,
        acceptedAnswers,
        isOpenEnded: Boolean(rawQ?.isOpenEnded) || category === 'open',
        choices,
        correctChoiceId: mappedCorrect,
        explanation: rawQ?.explanation?.trim() || undefined,
      });
    }

    totalKeyWords += keyWords.length;
    sections.push({
      id: `sec-${sections.length + 1}`,
      heading,
      passage,
      didYouKnow,
      keyWords,
      questions,
    });
  }

  if (sections.length === 0) {
    throw new Error('NO_LESSON_CONTENT');
  }

  return {
    title,
    wonderQuestion,
    subject,
    lessonType,
    summary: raw.summary?.trim() || undefined,
    sections,
    modelUsed,
    stats: {
      sectionCount: sections.length,
      questionCount: totalQuestions,
      keyWordCount: totalKeyWords,
    },
  };
}

function isModelUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /404|not found|unsupported|permission|403|not available/i.test(msg);
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /503|429|high demand|unavailable|overloaded|resource_exhausted|rate limit/i.test(msg);
}

function toFriendlyError(err: unknown): {
  status: number;
  code: string;
  error: string;
  retryable: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err || '');

  if (raw === 'NO_LESSON_CONTENT') {
    return {
      status: 422,
      code: 'NO_LESSON_CONTENT',
      error: "We couldn't extract enough readable study material from those files.",
      retryable: false,
    };
  }
  if (/503|high demand|unavailable|overloaded/i.test(raw)) {
    return {
      status: 503,
      code: 'HIGH_DEMAND',
      error: 'The AI lesson builder is briefly busy right now. Please try again in a moment.',
      retryable: true,
    };
  }
  if (/429|quota|rate limit|resource_exhausted/i.test(raw)) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      error: 'Too many requests at once. Wait a few seconds and try again.',
      retryable: true,
    };
  }
  if (/504|timeout|deadline|timed out/i.test(raw)) {
    return {
      status: 504,
      code: 'TIMEOUT',
      error: 'Building that lesson took too long. Try uploading fewer files at once.',
      retryable: true,
    };
  }

  return {
    status: 500,
    code: 'LESSON_FAILED',
    error: "We couldn't finish building that lesson right now. Please try again.",
    retryable: true,
  };
}

export async function POST(request: Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      return Response.json(
        {
          error: 'Lesson generation is temporarily unavailable.',
          code: 'CONFIG_ERROR',
          retryable: false,
        },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const rawFiles: File[] = [];
    for (const entry of formData.getAll('files')) {
      if (typeof entry !== 'string') {
        rawFiles.push(entry as unknown as File);
      }
    }
    const singleFile = formData.get('file');
    if (rawFiles.length === 0 && singleFile && typeof singleFile !== 'string') {
      rawFiles.push(singleFile as unknown as File);
    }

    if (rawFiles.length === 0) {
      return Response.json(
        { error: 'Please upload at least one PDF or image.', code: 'NO_FILES', retryable: false },
        { status: 400 }
      );
    }

    if (rawFiles.length > MAX_FILES) {
      return Response.json(
        {
          error: `Please upload up to ${MAX_FILES} files per lesson.`,
          code: 'TOO_MANY_FILES',
          retryable: false,
        },
        { status: 400 }
      );
    }

    const title = String(formData.get('title') || '').trim();
    const subject = String(formData.get('subject') || 'General').trim() || 'General';
    const rawLessonType = String(formData.get('lessonType') || 'wonder')
      .trim()
      .toLowerCase() as LessonType;
    const lessonType: LessonType = VALID_LESSON_TYPES.has(rawLessonType)
      ? rawLessonType
      : 'wonder';

    const preparedFiles: Array<{ buffer: Buffer; fileName: string; mimeType: string }> = [];
    for (const file of rawFiles) {
      const mimeType = resolveMimeType(file);
      if (!mimeType) {
        return Response.json(
          {
            error: `Unsupported file "${file.name}". Please upload PDF, PNG, JPG, or WebP files.`,
            code: 'INVALID_TYPE',
            retryable: false,
          },
          { status: 400 }
        );
      }
      preparedFiles.push({
        buffer: Buffer.from(await file.arrayBuffer()),
        fileName: file.name || 'study-material',
        mimeType,
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const uploadedNames: string[] = [];
    const totalBytes = preparedFiles.reduce((sum, f) => sum + f.buffer.byteLength, 0);
    const useFilesApi = totalBytes > INLINE_TOTAL_MAX_BYTES;

    try {
      const fileParts: Array<
        | { inlineData: { data: string; mimeType: string } }
        | { fileData: { fileUri: string; mimeType: string } }
        | { text: string }
      > = [];

      for (let i = 0; i < preparedFiles.length; i++) {
        const f = preparedFiles[i];
        fileParts.push({
          text: `Source file ${i + 1} of ${preparedFiles.length}: "${f.fileName}"`,
        });

        if (!useFilesApi) {
          fileParts.push({
            inlineData: {
              data: f.buffer.toString('base64'),
              mimeType: f.mimeType,
            },
          });
        } else {
          const blob = new Blob([new Uint8Array(f.buffer)], { type: f.mimeType });
          const uploaded = await ai.files.upload({
            file: blob,
            config: { mimeType: f.mimeType, displayName: f.fileName },
          });
          if (uploaded.name) uploadedNames.push(uploaded.name);
          if (!uploaded.uri) {
            throw new Error(`File upload failed for ${f.fileName}`);
          }
          fileParts.push({
            fileData: {
              fileUri: uploaded.uri,
              mimeType: f.mimeType,
            },
          });
        }
      }

      const userPrompt = [
        `Create a complete, engaging Wonderopolis-style Spellers Method lesson from the ${preparedFiles.length} attached source ${preparedFiles.length === 1 ? 'file' : 'files'}.`,
        title ? `Requested lesson title: "${title}"` : 'Generate a clear, concise lesson title.',
        `Subject: "${subject}"`,
        `Lesson style: "${lessonType}"`,
        `Piece together all pages and images into flowing curiosity-driven reading sections with Wonder Words, optional "Did You Know?" facts, and Spellboard-friendly scaffolded questions (Spell Word -> Known -> Semi-Open/Prior Knowledge -> final Keep Wondering open question), each with concise spellAnswer values and 4 multiple-choice options.`,
      ].join('\n');

      const candidateModels: string[] = [];
      const envOverride = process.env.GEMINI_LESSON_MODEL?.trim();
      if (envOverride) candidateModels.push(envOverride);
      for (const m of LESSON_MODEL_CANDIDATES) {
        if (!candidateModels.includes(m)) candidateModels.push(m);
      }

      let responseText = '';
      let modelUsed = candidateModels[0];
      let lastError: unknown = null;

      for (const model of candidateModels) {
        modelUsed = model;
        const runCall = () =>
          ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [...fileParts, { text: userPrompt }],
              },
            ],
            config: {
              systemInstruction: LESSON_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
              responseSchema: LESSON_RESPONSE_SCHEMA,
              thinkingConfig: {
                thinkingLevel:
                  model === 'gemini-3.5-flash' ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
              },
              maxOutputTokens: 65536,
            },
          });

        try {
          let res;
          try {
            res = await runCall();
          } catch (firstErr) {
            if (isTransientError(firstErr)) {
              await new Promise((r) => setTimeout(r, 1400));
              res = await runCall();
            } else {
              throw firstErr;
            }
          }
          if (res.text) {
            responseText = res.text;
            break;
          }
          throw new Error('Empty response');
        } catch (err) {
          lastError = err;
          if (isModelUnavailableError(err) || isTransientError(err)) {
            continue;
          }
          throw err;
        }
      }

      if (!responseText) {
        throw lastError ?? new Error('Failed to generate lesson.');
      }

      let parsed: RawLessonResponse;
      try {
        parsed = JSON.parse(responseText) as RawLessonResponse;
      } catch {
        const cleaned = responseText
          .replace(/^```json\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();
        parsed = JSON.parse(cleaned) as RawLessonResponse;
      }

      return Response.json(
        normalizeLessonResult(parsed, { title, subject, lessonType }, modelUsed)
      );
    } finally {
      for (const name of uploadedNames) {
        ai.files.delete({ name }).catch(() => {});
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
