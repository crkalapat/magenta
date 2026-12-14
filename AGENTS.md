# Magenta Development Guidelines

## Public Repository Privacy Rule
This repository is **public**. Never commit personal information, real names, family details, private emails, student worksheets/PDFs, secrets, or `.env` files into source files, comments, commit messages, or Pull Request titles/descriptions.

## Architecture Notes
- **Stack:** React 19, TypeScript, Vite 6, Tailwind CSS 4, KaTeX, Lucide React, `@google/genai` (`gemini-3.5-flash-lite` default, `gemini-3.5-flash` optional), Express 5 (local dev), Vercel Serverless Functions (production), Upstash Redis (cloud sync).
- **Dual Backend — Keep in Sync:**
  - Local development uses `server/index.ts` and `server/geminiParser.ts` (proxied at `/api` by `vite.config.ts`).
  - Production on Vercel uses self-contained serverless functions in `api/` (`api/parse-pdf.ts`, `api/tests.ts`, `api/settings.ts`, `api/auth/google.ts`, `api/auth/logout.ts`, `api/health.ts`) routed via `vercel.json`.
  - Because `api/parse-pdf.ts` is intentionally self-contained for Vercel bundling, keep `api/` and `server/` in sync whenever changing PDF parsing, Gemini prompts/schemas, or API endpoints.
- **Accessibility Invariants:**
  - Preserve **4-arrow (`↑ ↓ ← →`) + `Enter` Smart-TV keyboard navigation** across all screens and modals, keeping keyboard focus rings cleanly separated from mouse hover (`data-input-modality`).
  - Preserve **Light** and **High-Contrast Dark** themes, the **question font size slider**, **KaTeX math rendering**, and **Read-Aloud** speech synthesis.
  - Keep screens calm, uncluttered, high-contrast, and predictable in both portrait and landscape orientations.
  - Never add an API key input field to the UI.

## Common Commands
- `npm ci` — install dependencies
- `npm run dev` — start Vite (`5173`) + local Express API (`3001`)
- `npm run typecheck` — run TypeScript check (`tsc -b --noEmit`)
- `npm run build` — full typecheck + production Vite build (`tsc -b && vite build`)
