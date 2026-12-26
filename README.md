# Resync

**Turn a learning goal into a roadmap, daily actions, and quizzes that adapt to what you got wrong.**

Resync is an AI learning platform built on Gemini. You set a goal, and it generates a roadmap of learning steps, breaks each step into daily actions, and tracks your progress with EXP, levels and streaks. Its VideoStudy feature builds a quiz from **only the part of a YouTube video you actually watched**, grades it on the server, and feeds your weak topics back into the actions it plans next.

<!-- Add once the deployment is fixed:
**Live app:** https://resync-liard.vercel.app
**Demo video (90 s):** link
![Resync dashboard](docs/screenshot-dashboard.png)
-->

---

## Highlights

- **Model fallback across Gemini models and API keys.** Every AI call tries several Gemini models on a primary key, then on a backup key. Rate limits and outages trigger retries with backoff (respecting the API's own "retry in N seconds" hint). An auth failure skips the rest of that key, and a bad request fails fast instead of burning through every model.
- **Quizzes from what you actually watched.** A Python service pulls the YouTube transcript for only the window you watched (start and end time), so questions match what you saw, not the whole video.
- **A learning loop, not separate features.** Every wrong answer is tagged with its topic. Every fifth daily action Resync generates is a revision action aimed at your recent weak topics.
- **Tamper-proof quizzes.** Answers never reach the browser. Each quiz travels as an AES-256-GCM sealed token, is graded on the server, and can't be replayed.
- **Prompt-injection guards.** User text is sanitized before it reaches a prompt, and prompts tell the model to treat goal titles, step descriptions and weak-topic names as data, not instructions.

---

## Features

| Area | What it does |
| --- | --- |
| Goals and onboarding | Set a goal and pace; one active goal at a time, others can be paused |
| AI roadmap | Gemini generates learning steps one at a time, with project steps mixed in |
| Daily actions | Each step is broken into actions with a session timer that survives reloads |
| Action calendar | Heatmap of completed actions over time |
| Projects | Submit work for project steps and earn bonus EXP |
| VideoStudy | Watch a YouTube video, get a quiz on the watched part, review history |
| Weak-topic tracking | Wrong answers are grouped by topic; a mascot widget shows your current weak spots |
| Gamification | EXP with a streak multiplier (up to 2×), levels on a growing curve, daily streaks |
| Accounts | Email verification, password reset, settings |
| Desktop app | Electron wrapper around the web app |

---

## How it works

```mermaid
flowchart LR
    U[React app<br/>Vercel] -->|/api/v1| B[Express API]
    D[Electron<br/>desktop app] --> U
    B --> M[(MongoDB)]
    B --> G[Gemini<br/>model + key fallback]
    B --> P[Python transcript<br/>extractor]
    P --> Y[YouTube transcripts]
    P --> M
    B --> R[Python recommendation<br/>service]
```

### The VideoStudy loop

```mermaid
flowchart TD
    W[Watch a YouTube video] --> T[Transcript for the<br/>watched window only]
    T --> Q[Gemini writes questions<br/>tagged by topic]
    Q --> S[Quiz sent as a sealed token<br/>answers stay on the server]
    S --> A[Server grades answers]
    A --> K[Wrong topics saved]
    K --> N[Every 5th daily action<br/>revises weak topics]
    N --> W
```

---

## Security

- Passwords hashed with bcrypt; email verification required before login
- JWT in an `HttpOnly` cookie, with a token version that revokes every session on logout
- CSRF token on state-changing requests
- Separate rate limits for AI routes and the dashboard
- Quiz answers sealed with AES-256-GCM and graded server-side
- Strict YouTube URL and ID validation before any transcript request

---

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS 4, React Router, dotLottie |
| Backend | Node.js, Express 5, Mongoose, express-rate-limit, JWT, bcrypt |
| AI | Google Gemini via `@google/genai`, JSON-mode responses, model and key fallback |
| Transcripts | Python, `youtube-transcript-api`, MongoDB cache |
| Email | Brevo |
| Database | MongoDB |
| Desktop | Electron, electron-builder |
| Hosting | Vercel (frontend) |

---

## Project structure

```text
resync/
├── frontend/            # React app
│   └── src/
│       ├── pages/       # Dashboard, Goal, Roadmap, Step, Action, VideoStudy, QuizHistory, ...
│       ├── components/  # Sidebar, CalendarDay, MascotWidget, StreakFire, ...
│       └── layouts/
├── backend/             # Express API
│   └── src/
│       ├── controllers/ # auth, goal, step, action, project, quiz, transcript, dashboard
│       ├── services/    # gemini (fallback), exp, step, action, email
│       ├── prompts/     # quiz and weakness prompts
│       ├── middlewares/ # auth, CSRF, rate limiting
│       ├── models/      # Mongoose schemas
│       └── python/      # transcript extractor
└── desktop/             # Electron wrapper
```

---

## Getting started

**Requirements:** Node.js 20+, Python 3.10+, MongoDB, a Gemini API key, a Brevo API key.

### Backend

```bash
cd backend
npm install
pip install -r requirements.txt
cp .env.example .env    # then fill in the values
npm run dev
```

Key variables in `backend/.env`:

```env
PORT=8000
MONGODB_URI=your_mongo_connection
JWT_SECRET=your_jwt_secret
FRONTEND_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173
BREVO_API_KEY=your_brevo_api_key
GEMINI_API_KEY=your_gemini_api_key
GEMINI_API_KEY_1=optional_backup_gemini_key
YOUTUBE_API_KEY=optional_youtube_api_key
COOKIE_SAME_SITE=lax
COOKIE_SECURE=false
```

See `backend/.env.example` for the full list.

### Frontend

```bash
cd frontend
npm install
cp .env.example .env    # VITE_PROXY_TARGET=http://localhost:8000
npm run dev
```

Open `http://localhost:5173`.

### Desktop (optional)

```bash
cd desktop
npm install
npm start
```

---

## Roadmap

| Feature | State |
| --- | --- |
| Gemini fallback across models and keys | ✅ Done |
| Watched-window transcript quizzes with weak-topic tracking | ✅ Done |
| Weak-topic revision actions | ✅ Done |
| Sealed, server-graded quizzes | ✅ Done |
| Schema-validated AI output (Gemini `responseSchema` + Zod) | ⬜ Planned |
| Transcript fallback: paste a transcript or upload a captions file | ⬜ Planned |
| LLM evals and an observability dashboard (latency, tokens, cost, fallback model used) | ⬜ Planned |
| RAG across studied videos with timestamp citations (MongoDB Atlas Vector Search) | ⬜ Planned |
| Adaptive re-planning when weak topics pile up | ⬜ Planned |
| Multi-agent roadmap planner (planner, researcher, critic) with visible traces | ⬜ Planned |
| Telegram or WhatsApp bot for daily actions, with BullMQ job queue | ⬜ Planned |
| Backend migration to TypeScript | ⬜ Planned |

Legend: ✅ done · 🟡 in progress · ⬜ planned
s