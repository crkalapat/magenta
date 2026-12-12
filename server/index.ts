import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parsePdfWithGemini } from './geminiParser.ts';
import type { GeminiModelId } from '../shared/types.ts';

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

app.post('/api/parse-pdf', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a PDF file to upload.' });
      return;
    }

    const headerKey =
      typeof req.headers['x-gemini-api-key'] === 'string'
        ? req.headers['x-gemini-api-key'].trim()
        : '';
    const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim() || '';

    if (!apiKey) {
      res.status(401).json({
        error:
          'No Gemini API key configured. Add your Gemini API key in Settings (or set GEMINI_API_KEY in .env) to enable PDF Magic Upload.',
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
    const message =
      err instanceof Error ? err.message : 'Failed to parse PDF. Please try again.';
    const status = /api key|permission|unauthenticated|401|403/i.test(message) ? 401 : 500;
    res.status(status).json({ error: message });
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
