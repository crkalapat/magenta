import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import type {
  CleanWorksheetResponse,
  GeminiModelId,
  WorksheetBlock,
  WorksheetBlockType,
} from '../shared/types.ts';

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
      description: 'Clean, concise title for the worksheet.',
    },
    subject: {
      type: Type.STRING,
      description: 'Short subject tag (e.g., "Mathematics", "Reading", "Science").',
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
              'Clean, legible text. Wrap fractions, equations, and math symbols in inline LaTeX ($...$). Keep plain currency outside math mode.',
          },
          choices: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          items: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          answerLines: {
            type: Type.INTEGER,
            description: 'Suggested number of blank writing lines (0 to 5) below open-ended questions.',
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

export async function cleanWorksheetWithGemini(params: {
  fileBuffer: Buffer;
  fileName: string;
  mimeType: string;
  apiKey: string;
  model: GeminiModelId;
}): Promise<CleanWorksheetResponse> {
  const { fileBuffer, fileName, mimeType, apiKey, model } = params;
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

    const response = await ai.models.generateContent({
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

    const cleanFileName = fileName
      .replace(/\.(pdf|png|jpe?g|webp)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim();

    const blocks: WorksheetBlock[] = [];
    for (let i = 0; i < (parsed.blocks?.length ?? 0); i++) {
      const item = parsed.blocks![i];
      const blockText = (item.text || '').trim();
      const items = Array.isArray(item.items)
        ? item.items.map((s) => String(s || '').trim()).filter(Boolean)
        : undefined;
      const choices = Array.isArray(item.choices)
        ? item.choices.map((s) => String(s || '').trim()).filter(Boolean)
        : undefined;

      if (!blockText && (!items || items.length === 0)) continue;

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
        text: blockText || (type === 'word_bank' ? 'Word Bank' : ''),
        ...(choices && choices.length > 0 ? { choices } : {}),
        ...(items && items.length > 0 ? { items } : {}),
        ...(answerLines && answerLines > 0 ? { answerLines } : {}),
      });
    }

    if (blocks.length === 0) {
      throw new Error('NO_CONTENT');
    }

    return {
      title: (parsed.title || cleanFileName || 'Cleaned Worksheet').trim(),
      subject: parsed.subject?.trim() || undefined,
      subtitle: parsed.subtitle?.trim() || undefined,
      blocks,
      modelUsed: model,
    };
  } finally {
    if (uploadedFileName) {
      ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
}
