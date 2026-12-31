# Sentence Analysis AI

**Every Sentence Has a Story. Discover Its Meaning.**

A full-stack luxury **Obsidian & Gold** multimodal AI SaaS platform featuring:
- **User Login & Account Isolation** (Email/Password with salted `scrypt` hashing + signed JWT, plus optional quick Guest preview)
- **3D Interactive Experience** (Three.js brushed-gold & obsidian optical prism centerpiece + subtle CSS 3D perspective tilt cards)
- **Sentence Intelligence Engine** (real TF-IDF + Multinomial Logistic Regression ML engine + optional Gemini Deep Contextual Reasoning)
- **Face Emotion Detection Studio** (live webcam capture or portrait upload -> mood, emotion breakdown, eye/brow/mouth cues, energy level)
- **Voice-to-Text Studio** (live English, Tamil, and Hindi dictation with golden Web Audio waveform + AI clip recording & audio upload transcription)
- **Full SaaS Workspace** (Overview, New Analysis, Deep Analysis, Face Emotion, Voice Studio, Bulk CSV/TXT Analysis, Compare Text, History, Favorites, Analytics, Model Insights & Live Retraining, Settings & Admin Console)

---

## Complete Frontend & Backend Folder Structure

```text
sentence-analysis-ai/
├── index.html                        # HTML entry (Obsidian & Gold dark default + Google Fonts)
├── package.json                      # Full-stack scripts (dev / build / start / lint)
├── tsconfig.json                     # TypeScript configuration
├── vite.config.ts                    # Vite 8 + Tailwind v4 build config
├── metadata.json                     # App metadata & camera/microphone permissions
├── .env.example                      # Environment variables template (no secrets)
├── .vscode/                          # Ready-made VS Code launch, tasks & settings
│   ├── launch.json
│   ├── tasks.json
│   ├── settings.json
│   └── extensions.json
│
├── shared/
│   └── types.ts                      # Shared TypeScript interfaces (Frontend + Backend)
│
├── server.ts                         # Express server entry point + Vite dev middleware (Port 3000)
├── backend/                          # Complete Backend (APIs, ML Engine, AI Vision/Voice, MySQL)
│   ├── gemini.ts                     # Server-side Gemini AI (Deep text, Face Emotion, Audio, Tone Rewrite)
│   ├── mysql.ts                      # XAMPP MySQL `sentiment` auto-schema & sync (`user_logins`, `analysis_history`)
│   ├── store.ts                      # Atomic store, salted scrypt auth, HMAC JWT, per-user isolation
│   └── ml/
│       ├── dataset.ts                # 190 labeled examples (172 curated_baseline + 18 review_queue)
│       └── engine.ts                 # TF-IDF (unigrams/bigrams) + L2 Multinomial Logistic Regression
│
├── database/
│   └── database.sql                  # Normalized MySQL 8 / MariaDB schema for `sentiment` (11 tables)
│
├── tests/
│   └── ml-and-store.test.ts          # Automated ML, auth & isolation test suite
│
└── frontend/                         # Complete React 19 + Tailwind + 3D Frontend
    ├── main.tsx                      # React root entry
    ├── index.css                     # Tailwind v4 + Obsidian/Gold & Ivory/Gold CSS tokens + emoji animations
    ├── App.tsx                       # App router (Landing / Auth / Workspace / Shared Report)
    ├── assets/images/                # Local studio images served at /frontend/assets/images/...
    ├── lib/
    │   ├── api.ts                    # Typed fetch helper (in-memory JWT Bearer auth)
    │   ├── speech.ts                 # Web Speech API helper (EN-US, EN-IN, TA-IN, HI-IN)
    │   ├── styles.ts                 # Semantic colors, mood gradients & emoji helpers
    │   └── theme.ts                  # Dark (Obsidian & Gold) / Light (Ivory & Gold) theme manager
    ├── components/
    │   ├── AmbientGoldOrbs3D.tsx     # Floating 3D golden octahedra backdrop on Auth screen
    │   ├── AppShell.tsx              # Collapsible sidebar, notifications, theme toggle & profile menu
    │   ├── AnalysisReportView.tsx    # Structured ML + Deep Contextual report viewer
    │   ├── ChartCanvas.tsx           # Chart.js wrapper
    │   ├── GoldenPrism3D.tsx         # Interactive Three.js WebGL 3D gold & obsidian sculpture
    │   ├── LiveMoodEmoji.tsx         # Real-time mood emoji orb that morphs live as you type or speak
    │   ├── Logo.tsx                  # Obsidian & champagne-gold prism SVG logo mark
    │   ├── TiltCard.tsx              # Smooth CSS 3D perspective tilt card with gold specular glare
    │   └── Toast.tsx                 # Toast notifications
    └── pages/
        ├── LandingPage.tsx           # Public marketing site, 3D hero prism, live emoji & voice analyzer
        ├── AuthPage.tsx              # Prominent User Login / Create Account + optional guest entry
        ├── SharedReportPage.tsx      # Public opt-in read-only report viewer
        └── workspace/
            ├── OverviewView.tsx      # KPI tilt cards, charts & quick actions
            ├── AnalyzeView.tsx       # Sentence editor (ML / Deep mode) + Live Mood Emoji + inline Mic
            ├── SentimentGalaxy3DView.tsx # Interactive Three.js 3D scatter map of saved analyses
            ├── RewriteToneView.tsx   # 6-tone rewrite studio live-scored by ML engine
            ├── SpeechLabView.tsx     # Read-aloud TTS, readability diagnostics & paragraph heatmap
            ├── FaceEmotionView.tsx   # Live webcam & photo upload Face Emotion Detection studio
            ├── VoiceStudioView.tsx   # Voice-to-Text Studio (live EN/TA/HI + live emoji + AI clip upload)
            ├── BulkView.tsx          # CSV / TXT batch upload (up to 100 rows) & safe CSV export
            ├── CompareView.tsx       # Side-by-side draft comparison
            ├── HistoryView.tsx       # Searchable, filterable history & favorites
            ├── AnalyticsView.tsx     # Aggregated trends, distributions & top keywords
            ├── ModelInsightsView.tsx # Hold-out metrics, 6x6 confusion matrix, dataset & live retrain
            └── SettingsView.tsx      # Account settings, theme, password & admin console
```

---

## Backend REST API Endpoints (`server.ts`)

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/public/analyze` | Public | Rate-limited live ML preview on Landing Page |
| `GET` | `/api/v1/public/model-summary` | Public | Live dataset size, vocabulary size & hold-out accuracy |
| `GET` | `/api/v1/shared/:token` | Public | Opt-in read-only shared analysis report |
| `POST` | `/api/v1/auth/register` | Public | Create new user account (salted `scrypt`) |
| `POST` | `/api/v1/auth/login` | Public | User Login -> signed in-memory JWT |
| `POST` | `/api/v1/auth/guest` | Public | Optional passwordless guest workspace entry |
| `GET` | `/api/v1/auth/me` | Bearer | Current authenticated user profile |
| `POST` | `/api/v1/analysis` | Bearer | Single sentence ML or Deep Contextual analysis |
| `POST` | `/api/v1/analysis/face-emotion` | Bearer | Multimodal webcam/photo face emotion detection |
| `POST` | `/api/v1/analysis/voice-transcribe` | Bearer | Server-side audio transcription (`gemini-3.5-transcribe`) |
| `POST` | `/api/v1/analysis/bulk` | Bearer | Batch analysis (up to 100 sentences) |
| `POST` | `/api/v1/analysis/compare` | Bearer | Side-by-side text comparison |
| `GET` | `/api/v1/history` | Bearer | Paginated, filtered history & favorites |
| `POST` | `/api/v1/history/:id/favorite` | Bearer | Toggle favorite |
| `POST` | `/api/v1/history/:id/share` | Bearer | Enable or revoke opt-in share link |
| `DELETE` | `/api/v1/history/:id` | Bearer | Delete record |
| `GET` | `/api/v1/analytics` | Bearer | Real aggregated user analytics |
| `GET` | `/api/v1/models/active` | Bearer | Active model version, confusion matrix & feature weights |
| `GET/POST/PATCH/DELETE` | `/api/v1/models/dataset` | Bearer | Manage labeled dataset & 18-row review queue |
| `POST` | `/api/v1/models/retrain` | Bearer | Retrain TF-IDF + Logistic Regression model live |

---

## Run in VS Code (3 Steps)

1. Open this folder in **VS Code** (`File -> Open Folder...`).
2. Run in the VS Code terminal (``Ctrl + ` ``):
   ```bash
   npm install
   npm run dev
   ```
   *(Or press **F5** using the included `.vscode/launch.json`.)*
3. Open **http://localhost:3000** in your browser.
   - Click **User Login** to sign in or create an account.
   - *(Optional)* Copy `.env.example` to `.env` and add `GEMINI_API_KEY` to enable server-side **Deep Contextual Analysis**, **Face Emotion Detection**, and **AI Audio Clip Transcription**. Classical ML text analysis and live browser Voice Dictation work locally without an API key.

---

## Local Setup with XAMPP MySQL (`sentiment` Database)

1. Start **Apache** and **MySQL** in XAMPP Control Panel.
2. You already have the **`sentiment`** database in phpMyAdmin (`http://localhost/phpmyadmin/`).
   - **Automatic setup (easiest):** Just copy `.env.example` to `.env` (it already has `MYSQL_DATABASE=sentiment`, `MYSQL_USER=root`, empty password) and run `npm run dev` in VS Code. The server **automatically creates all 11 tables** (including **`user_logins`** and **`analysis_history`**) and seeds the training dataset straight into **`sentiment`**!
   - **Manual import (optional):** Click `sentiment` in phpMyAdmin → **Import** tab → upload `database/database.sql` → **Import**.
3. Inside phpMyAdmin → `sentiment`, open:
   - **`user_logins`** — every registration, password sign-in, and guest login (name, email, method, timestamp — zero plaintext passwords)
   - **`analysis_history`** — every saved sentence analysis (text, mood, sentiment, emotion, intent, confidence, keywords, date)
   - Plus **`users`**, **`user_settings`**, **`saved_favorites`**, **`analysis_keywords`**, **`face_emotion_logs`**, **`voice_transcriptions`**, **`model_versions`**, **`training_examples`**, and **`usage_events`**.
4. If XAMPP MySQL is not running (e.g., inside the cloud preview), the app automatically falls back to `data/store.json` without crashing.

---

## Build, Lint & Test

```bash
npm run build
npm run lint
npx tsx --test tests/ml-and-store.test.ts
```

For production hosting:

```bash
npm run build
npm start
```
