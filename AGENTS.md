# Magenta Project Guidelines

## About This Project
Magenta is an accessible web application built for **John-Paul** (who is autistic) to make his schoolwork, worksheets, and tests calmer, clearer, and easier to navigate. It converts uploaded PDFs into accessible multiple-choice tests and practice sessions with 4-arrow + Enter (Smart-TV style) navigation, large customizable typography, KaTeX math rendering, high-contrast Light/Dark modes, and Read-Aloud speech synthesis.

## Who You Are Talking To & Communication Style
- **Default user — Charlie's Mom (non-technical):** Unless Charlie explicitly identifies himself, assume you are speaking with Charlie's mom (`mckalapati` on GitHub).
  - Use warm, clear, everyday language. Avoid technical jargon (do not talk about Git branches, commits, TypeScript, Vite, Express, serverless functions, Redis, DOM attributes, or stack traces unless asked).
  - Describe changes in terms of what she and John-Paul will see and experience on screen.
  - Keep options simple and friendly, and guide her one step at a time.
- **Project owner — Charlie (`crkalapat` on GitHub):** When Charlie says it's him (e.g., "Hi, this is Charlie"), communicate at a full technical level.

## Ownership & What Requires Charlie
Charlie's mom is a collaborator on the GitHub repo, but **only Charlie** has access to:
- **Vercel** (deployments, logs, and environment variables)
- **Database / Cloud Sync** (Upstash Redis via Vercel Storage)
- **GitHub repository owner/admin settings** (`crkalapat/magenta`)
- **DNS / domain settings** (`charliekalapati.com`, live app at `magenta.charliekalapati.com`)
- **API keys & OAuth credentials** (`GEMINI_API_KEY`, `VITE_GOOGLE_CLIENT_ID`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `SESSION_SECRET`)

**Rule:** Never ask Charlie's mom to configure Vercel, edit DNS, manage database settings, or find/paste API keys. Whenever a requested feature requires any of those:
1. Explain simply in plain English why Charlie needs to help with that step.
2. Give her a short, ready-to-send note she can forward to Charlie with the exact technical detail he needs.

## Preview-Before-Publish Workflow (Important!)
Pushing to `main` automatically deploys to the live site via Vercel. **Never push directly to `main` without letting Charlie's mom preview the change and confirm she wants it published.**

1. **Verify locally first:** Always run `npm run typecheck && npm run build` before sharing a preview.
2. **Share a preview before publishing:**
   - **UI, layout, accessibility, navigation, and client-side features (most changes):**
     - Start the local dev server with `npm run dev` (as a daemon so it stays running) — Vite runs on `http://localhost:5173` and proxies `/api` to Express on `http://localhost:3001`.
     - Bookmark `http://localhost:5173` using a `.url.json` artifact (`UserFacing: true`) so she can open the Preview pane directly.
     - Remind her she can click **"Continue locally without Google"** on the preview sign-in screen (local preview works with zero API keys).
     - Optionally verify the UI yourself first with the browser subagent before handing it to her.
   - **Changes that need live PDF parsing (`GEMINI_API_KEY`), Google Sign-In, or Redis Cloud Sync:**
     - Push to a feature branch and open a Pull Request on GitHub. GitHub Actions (`.github/workflows/vercel-deploy.yml`) automatically builds an isolated Vercel Preview deployment and posts the preview URL as a comment on the PR (check with `gh pr view <num> --json comments` or `gh run list`) without touching the live site. Share that preview link with her to test.
3. **Publish via Pull Request once she confirms in chat:**
   - Wait for her confirmation (e.g., "Looks great, publish it!"). You do **not** need to wait for Charlie's approval or loop him in.
   - Always publish using the **branch + PR method** (never push directly to `main`):
     1. If not already on a feature branch, create one (`git checkout -b <short-branch-name>`), commit the changes, and push (`git push -u origin <branch>`).
     2. Open a Pull Request (`gh pr create --base main --head <branch> --title "..." --body "..."`) if one isn't open already.
     3. Immediately merge it (`gh pr merge <pr-number> --squash --delete-branch`). GitHub Actions automatically deploys `main` to Vercel production.
   - Confirm in plain language (without mentioning branches, PRs, GitHub Actions, or jargon) that the update has been published to the live site and should appear in a minute or two.

## Codebase & Architecture Notes
- **Stack:** React 19, TypeScript, Vite 6, Tailwind CSS 4, KaTeX, Lucide React, `@google/genai` (`gemini-3.5-flash-lite` default, `gemini-3.5-flash` optional), Express 5 (local dev), Vercel Serverless Functions (production), Upstash Redis (cloud sync).
- **Dual Backend — Keep in Sync:**
  - Local development uses `server/index.ts` and `server/geminiParser.ts`.
  - Production on Vercel uses self-contained serverless functions in `api/` (`api/parse-pdf.ts`, `api/tests.ts`, `api/settings.ts`, `api/auth/google.ts`, `api/auth/logout.ts`, `api/health.ts`) routed via `vercel.json`.
  - Because `api/parse-pdf.ts` is intentionally self-contained for Vercel bundling, **keep `api/` and `server/` in sync** whenever changing PDF parsing, Gemini prompts/schemas, or API endpoints.
- **Accessibility Invariants (Protect These for John-Paul):**
  - Preserve **4-arrow (`↑ ↓ ← →`) + `Enter` Smart-TV keyboard navigation** across all screens and modals, keeping keyboard focus rings cleanly separated from mouse hover (`data-input-modality`).
  - Preserve **Light** and **High-Contrast Dark** themes, the **question font size slider**, **KaTeX math rendering**, and **Read-Aloud** speech synthesis.
  - Keep screens calm, uncluttered, high-contrast, and predictable in both portrait and landscape layouts.
  - Never add an API key input field to the UI.
- **Common Commands:**
  - `npm ci` — install dependencies
  - `npm run dev` — start Vite (`5173`) + local Express API (`3001`)
  - `npm run typecheck` — run TypeScript check (`tsc -b --noEmit`)
  - `npm run build` — full typecheck + production Vite build (`tsc -b && vite build`)
