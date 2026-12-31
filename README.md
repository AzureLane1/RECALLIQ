# RecallIQ — Smart Study Studio, Admin Console & Diagnostic Analytics

**RecallIQ** is a full-stack (**Web PWA + Android Capacitor + Node.js/Express/SQLite Backend**) platform where students upload their study files to get automatic **topic breakdowns**, **7 interactive study activities**, and **weak-spot diagnostic analytics** — paired with a complete **Admin Console** for managing accounts, content, and platform-wide insights.

## Features

### Student Portal
- **Multi-Format File Upload & Local Analysis**: `.pdf`, `.docx`, `.pptx`, `.txt`, `.md`, `.csv`, `.json`, and direct note pasting (parsed locally with `pdfjs-dist`, `mammoth`, and `jszip`).
- **Automatic Topic & Concept Analysis**: Detects headings/sections (or clusters plain prose), coverage weights, reading time, difficulty, TF-IDF keywords, definitions, and key facts.
- **7 Interactive Study Activities**:
  1. **Multiple Choice Quiz** (smart distractors, hints, read-aloud, keyboard `1–4`/`Enter`, optional timer)
  2. **Spaced Repetition Flashcards** (3D flip, Leitner `Again / Hard / Good / Easy` scheduling)
  3. **True / False Rapid Fire** (definition-swap detection + instant corrections)
  4. **Fill in the Blank (Cloze)** (hints + fuzzy typo tolerance)
  5. **Matching Pairs Challenge** (term ↔ definition grid with streak & mistake tracking)
  6. **Short Answer Rubric** (keyword evaluation + manual self-grade override)
  7. **Smart Study Guide** (cheat sheet with reviewed checklist & 1-click topic quiz)
- **Real Exam Question Bank (1,424 Open-Licensed Human-Written Questions)**:
  - **Elementary (417)**: 318 authentic Philippine DepEd periodical exam items (*Araling Panlipunan*, *Filipino*, *EsP / Values*) + 99 *AI2 ARC-Easy* Science items.
  - **Junior High School (312)**: *AI2 ARC-Challenge* + *MMLU High School* Biology, Chemistry, Physics, Math, and World History.
  - **College / Board Exam (377)**: 60 Philippine LTO Professional Exam items + *MMLU College* Biology, Chemistry, Computer Science, Mathematics, Physics, Economics, and Anatomy.
  - **Medical School / PLE-Style (318)**: 198 real *MedMCQA* Asian medical board items (AIIMS/NEET-PG with explanations) + 120 real *MedQA* clinical case vignettes.
  - Regenerate anytime via `node scripts/fetch_exam_bank.mjs`. Works both online (`/api/exam-bank/*`) and offline (`public/data/exam_bank.json`).
- **End-of-Activity Diagnostics & Persistent Analytics**: Every created activity and completed attempt is saved both **locally (IndexedDB)** and to the **SQLite backend** when signed in. Shows **Where You're Lacking** vs **Strong Topics**, score deltas, answer review filters, **Drill Weak Topics**, **Flashcards from Missed**, CSV export, and JSON backup/restore.
- **Optional AI Enhancement**: Works 100% free locally without API keys; optionally add your own Gemini or OpenAI key in Settings (kept strictly on your device — never stored on the server).

### Admin Console (Role-Based Access Control)
- **Platform Overview**: Total students, admins, active today, uploaded files, saved activities, completed runs, average platform accuracy, accuracy trend, format usage, and **weakest topics across all students**.
- **User Management**: Search/filter Student & Admin accounts, create accounts, promote/demote roles, enable/disable accounts, reset passwords, delete users, and **Inspect Student** drill-down reports.
- **Content & Activity Moderation**: Browse and remove uploaded study files and created activities across accounts.
- **All Completed Runs**: Inspect every attempt across all students and export platform CSV reports.

### Backend (`server/`)
- Built with **Node.js 22+ (`node:sqlite`)**, **Express**, and **CORS** — zero external database server required.
- Salted **`scrypt`** password hashing (`crypto.scryptSync` + `timingSafeEqual`) and **HMAC-SHA256 JWT** auth.
- Strict server-side `requireAuth` and `requireAdmin` RBAC middleware; public signup always creates `student` accounts.
- Serves the built React app (`dist/`) in production from a single `npm start`.

## Default Seeded Demo Accounts (Local Dev)

On first run when the database is empty, RecallIQ seeds:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@recalliq.local` | `Admin123!` |
| **Student** | `student@recalliq.local` | `Student123!` |

> **Security:** Always override `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DEMO_STUDENT_PASSWORD`, and `JWT_SECRET` using environment variables (see `.env.example`) when deploying publicly.

## Quick Start (Web + Backend)

```bash
npm install

# Run BOTH backend API (:3001) and Vite frontend (:5173) together:
npm run dev:full
```

Production single-server build:

```bash
npm run build
npm start
# Serves API + React app at http://localhost:3001
```

## Android App

### Option A — Instant PWA Install
Open the hosted HTTPS URL in **Chrome on Android** and tap **Settings → Install App** (or Chrome menu → **Install app**).

### Option B — Native Android APK via Capacitor
The native Android project is already configured inside `android/`.

```bash
npm run build
npx cap sync android
npx cap open android
```

In Android Studio (JDK 17+ & Android SDK), run **Build → Build Bundle(s) / APK(s) → Build APK(s)**. In the mobile app's **Settings → Backend API Server URL**, point to your deployed HTTPS backend URL (e.g., `https://your-recalliq.onrender.com`).

## UI & Modern Web Standards
Built with guidance from `GoogleChrome/modern-web-guidance`: `@layer` CSS architecture, `color-scheme: light dark` with `light-dark()` tokens, logical properties, `dvh` + `env(safe-area-inset-*)`, container queries, `scrollbar-gutter: stable`, native `<dialog>`, `text-wrap: balance/pretty`, `prefers-reduced-motion`, and `@media (forced-colors: active)`.
