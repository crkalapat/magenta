# Magenta

An accessible, responsive PDF-to-test web app controlled effortlessly with 4 arrow keys + Enter (Smart TV remote style), powered by Google Gemini (`gemini-3.5-flash-lite`) for fast, low-cost PDF upload.

## Features

- **Sign in with Google**: Clean Google Sign-In landing screen with isolated per-account libraries.
- **Home Screen Recents Grid**: **New Test** button sits first on the left (opens the file picker directly or accepts drag-and-drop), followed by saved tests with subject filter, sort options, and an inline Test Editor.
- **PDF Magic Upload (`gemini-3.5-flash-lite`)**: Upload any test or worksheet PDF. Gemini reads pages natively (including fractions, equations, and answer keys), preserves existing multiple-choice options (2–4 choices), and generates synthetic choices when questions are open-ended or missing options.
- **Responsive Test Mode**:
  - **Portrait**: Question on top, large vertically stacked answer choices below, navigation bar directly underneath.
  - **Landscape**: Question and navigation on the left, large vertically stacked answer choices filling the right.
- **Smart-TV 4-Arrow + Enter Navigation**: Navigate the entire app using only `↑`, `↓`, `←`, `→`, and `Enter`, with mouse hover cleanly separated from keyboard focus rings.
- **Test & Practice Modes**: Switch anytime between **Test** (scored at the end) and **Practice** (instant feedback + explanations).
- **Accessible by Default**: Pure white Light mode and High-Contrast Dark mode, KaTeX math fraction rendering, dynamic large choice typography, and Read-Aloud speech synthesis.

## Running Locally

```bash
npm install
cp .env.example .env   # add GEMINI_API_KEY and VITE_GOOGLE_CLIENT_ID
npm run dev
```

Open `http://localhost:5173`.

## Production Build & Vercel

Includes Vercel serverless API routes (`api/parse-pdf.ts`, `api/auth/google.ts`, `api/health.ts`) and `vercel.json`.

```bash
npm run build
npm start
```
