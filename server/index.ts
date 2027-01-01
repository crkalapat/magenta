import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parsePdfWithGemini } from './geminiParser.ts';
import { cleanWorksheetWithGemini } from './worksheetCleaner.ts';
import { generateLessonWithGemini } from './lessonGenerator.ts';
import { varyTestWithGemini } from './testVariator.ts';
import type { GeminiModelId, LessonType, Question } from '../shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const PORT = Number(process.env.PORT || 3001);
const DEFAULT_MODEL = (process.env.GEMINI_MODEL as GeminiModelId) || 'gemini-3.5-flash-lite';
const ALLOWED_MODELS = new Set<GeminiModelId>(['gemini-3.5-flash-lite', 'gemini-3.5-flash']);

const app = express();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 35 * 1024 * 1024, // 35 MB max PDF
  },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files (.pdf) are supported.'));
    }
  },
});

const uploadWorksheet = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 35 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    const ok =
      file.mimetype === 'application/pdf' ||
      lower.endsWith('.pdf') ||
      file.mimetype === 'image/png' ||
      lower.endsWith('.png') ||
      file.mimetype === 'image/jpeg' ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      file.mimetype === 'image/webp' ||
      lower.endsWith('.webp');
    if (ok) {
      cb(null, true);
    } else {
      cb(new Error('Please upload a PDF, PNG, JPG, or WebP file.'));
    }
  },
});

app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasServerApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    defaultModel: DEFAULT_MODEL,
    googleClientId:
      process.env.GOOGLE_CLIENT_ID?.trim() ||
      process.env.VITE_GOOGLE_CLIENT_ID?.trim() ||
      '',
  });
});

app.post('/api/auth/google', async (req, res) => {
  try {
    const accessToken =
      typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    if (!accessToken) {
      res.status(400).json({ error: 'Missing Google access token.' });
      return;
    }

    const userinfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!userinfoRes.ok) {
      res.status(401).json({ error: 'Google token verification failed.' });
      return;
    }

    const profile = (await userinfoRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email) {
      res.status(401).json({ error: 'Incomplete Google profile returned.' });
      return;
    }

    res.json({
      user: {
        id: profile.sub,
        email: profile.email,
        name: profile.name || profile.email,
        picture: profile.picture,
      },
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Google authentication failed.',
    });
  }
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/tests', (_req, res) => {
  res.json({ cloudEnabled: false, hasCloudState: false, tests: [] });
});

app.put('/api/tests', (_req, res) => {
  res.json({ cloudEnabled: false, saved: false });
});

app.get('/api/worksheets', (_req, res) => {
  res.json({ cloudEnabled: false, hasCloudState: false, worksheets: [] });
});

app.put('/api/worksheets', (_req, res) => {
  res.json({ cloudEnabled: false, saved: false });
});

app.get('/api/lessons', (_req, res) => {
  res.json({ cloudEnabled: false, hasCloudState: false, lessons: [] });
});

app.put('/api/lessons', (_req, res) => {
  res.json({ cloudEnabled: false, saved: false });
});

app.get('/api/progress', (_req, res) => {
  res.json({ cloudEnabled: false, hasCloudState: false, records: [] });
});

app.put('/api/progress', (_req, res) => {
  res.json({ cloudEnabled: false, saved: false });
});

app.get('/api/settings', (_req, res) => {
  res.json({ cloudEnabled: false, hasCloudSettings: false, settings: null });
});

app.put('/api/settings', (_req, res) => {
  res.json({ cloudEnabled: false, saved: false });
});

app.post('/api/generate-lesson', uploadWorksheet.array('files', 10), async (req, res) => {
  try {
    const uploaded = Array.isArray(req.files) ? req.files : [];
    if (uploaded.length === 0) {
      res.status(400).json({ error: 'Please upload at least one PDF or image file.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      res.status(500).json({
        error: 'Server is missing GEMINI_API_KEY configuration.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'General';
    const rawType = typeof req.body?.lessonType === 'string' ? req.body.lessonType.trim().toLowerCase() : 'wonder';
    const allowedTypes = new Set<LessonType>([
      'wonder',
      'guided',
      'reading',
      'vocabulary',
      'concept',
      'review',
    ]);
    const lessonType: LessonType = allowedTypes.has(rawType as LessonType)
      ? (rawType as LessonType)
      : 'wonder';

    const preparedFiles = uploaded.map((file) => {
      const lower = file.originalname.toLowerCase();
      const mimeType =
        file.mimetype === 'application/pdf' || lower.endsWith('.pdf')
          ? 'application/pdf'
          : file.mimetype === 'image/png' || lower.endsWith('.png')
            ? 'image/png'
            : file.mimetype === 'image/webp' || lower.endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg';
      return {
        buffer: file.buffer,
        fileName: file.originalname || 'study-material',
        mimeType,
      };
    });

    const result = await generateLessonWithGemini({
      files: preparedFiles,
      title,
      subject: subject || 'General',
      lessonType,
      apiKey,
    });

    res.json(result);
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (raw === 'NO_LESSON_CONTENT') {
      res.status(422).json({
        error: "We couldn't extract enough readable study material from those files.",
        code: 'NO_LESSON_CONTENT',
      });
      return;
    }
    if (/503|high demand|unavailable|overloaded/i.test(raw)) {
      res.status(503).json({
        error: 'The AI lesson builder is briefly busy right now. Please try again in a moment.',
        code: 'HIGH_DEMAND',
      });
      return;
    }
    if (/429|quota|rate limit|resource_exhausted/i.test(raw)) {
      res.status(429).json({
        error: 'Too many requests at once. Wait a few seconds and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    res.status(500).json({
      error: "We couldn't finish building that lesson right now. Please try again.",
      code: 'LESSON_FAILED',
    });
  }
});

app.post('/api/clean-worksheet', uploadWorksheet.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a PDF or image file to upload.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      res.status(500).json({
        error: 'Large-print retyping is not enabled in local preview without an API key.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const requestedModel =
      typeof req.body?.model === 'string' ? req.body.model.trim() : DEFAULT_MODEL;
    const model: GeminiModelId = ALLOWED_MODELS.has(requestedModel as GeminiModelId)
      ? (requestedModel as GeminiModelId)
      : 'gemini-3.5-flash-lite';

    const lower = req.file.originalname.toLowerCase();
    const mimeType =
      req.file.mimetype === 'application/pdf' || lower.endsWith('.pdf')
        ? 'application/pdf'
        : req.file.mimetype === 'image/png' || lower.endsWith('.png')
          ? 'image/png'
          : req.file.mimetype === 'image/webp' || lower.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';

    const result = await cleanWorksheetWithGemini({
      fileBuffer: req.file.buffer,
      fileName: req.file.originalname || 'worksheet.pdf',
      mimeType,
      apiKey,
      model,
    });

    res.json(result);
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (raw === 'NO_CONTENT') {
      res.status(422).json({
        error: "We couldn't find readable text on that page. Try the Cleaned Scan view instead.",
        code: 'NO_CONTENT',
      });
      return;
    }
    if (/503|high demand|unavailable|overloaded/i.test(raw)) {
      res.status(503).json({
        error: 'The AI reader is briefly busy right now. Please try again in a moment.',
        code: 'HIGH_DEMAND',
      });
      return;
    }
    if (/429|quota|rate limit|resource_exhausted/i.test(raw)) {
      res.status(429).json({
        error: 'Too many uploads at once. Wait a few seconds and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    res.status(500).json({
      error: "We couldn't finish rebuilding that worksheet right now. Please try again.",
      code: 'CLEAN_FAILED',
    });
  }
});

app.post('/api/parse-pdf', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a PDF file to upload.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';

    if (!apiKey) {
      res.status(500).json({
        error: 'Server is missing GEMINI_API_KEY configuration.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const requestedModel =
      typeof req.body?.model === 'string' ? req.body.model.trim() : DEFAULT_MODEL;
    const model: GeminiModelId = ALLOWED_MODELS.has(requestedModel as GeminiModelId)
      ? (requestedModel as GeminiModelId)
      : 'gemini-3.5-flash-lite';

    const result = await parsePdfWithGemini({
      pdfBuffer: req.file.buffer,
      fileName: req.file.originalname || 'uploaded-test.pdf',
      apiKey,
      model,
    });

    res.json(result);
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (/503|high demand|unavailable|overloaded/i.test(raw)) {
      res.status(503).json({
        error: 'The AI reader is briefly busy right now. Please try again in a moment.',
        code: 'HIGH_DEMAND',
      });
      return;
    }
    if (/429|quota|rate limit|resource_exhausted/i.test(raw)) {
      res.status(429).json({
        error: 'Too many uploads at once. Wait a few seconds and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    if (/504|timeout|deadline/i.test(raw)) {
      res.status(504).json({
        error: 'That PDF took too long to process. Try again or use Gemini 3.5 Flash-Lite.',
        code: 'TIMEOUT',
      });
      return;
    }
    res.status(500).json({
      error: "We couldn't finish reading that PDF. Please try again.",
      code: 'PARSE_FAILED',
    });
  }
});

app.post('/api/vary-test', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      res.status(500).json({
        error: 'Number variation is not enabled in local preview without an API key.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const body = req.body as {
      title?: string;
      subject?: string;
      questions?: Question[];
      previousPrompts?: Array<{ id: string; prompt: string }>;
      model?: GeminiModelId;
    };

    if (!body || !Array.isArray(body.questions) || body.questions.length === 0) {
      res.status(400).json({ error: 'Please include test questions to vary.' });
      return;
    }

    const result = await varyTestWithGemini({
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Practice Test',
      subject: typeof body.subject === 'string' ? body.subject.trim() : undefined,
      questions: body.questions.slice(0, 60),
      previousPrompts: Array.isArray(body.previousPrompts)
        ? body.previousPrompts.slice(0, 60)
        : [],
      apiKey,
      preferredModel: ALLOWED_MODELS.has(body.model as GeminiModelId)
        ? body.model
        : undefined,
    });

    res.json(result);
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (/503|high demand|unavailable|overloaded/i.test(raw)) {
      res.status(503).json({
        error: 'The AI helper is briefly busy right now. Please try again in a moment.',
        code: 'HIGH_DEMAND',
      });
      return;
    }
    if (/429|quota|rate limit|resource_exhausted/i.test(raw)) {
      res.status(429).json({
        error: 'Too many requests at once. Wait a few seconds and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    res.status(500).json({
      error: "We couldn't generate new numbers right now. Please try again.",
      code: 'VARY_FAILED',
    });
  }
});

// Handle multer file-size/type errors gracefully
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'PDF file is too large (maximum size is 35 MB).' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error) {
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  }
);

// Serve built frontend in production
if (process.env.NODE_ENV === 'production' && fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Magenta API listening on http://localhost:${PORT}`);
});
