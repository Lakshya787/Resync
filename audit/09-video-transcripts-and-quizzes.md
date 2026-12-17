# Audit Report — Module 9: Video Transcripts & Quizzes

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M9-01 | Critical | `backend/src/python/transcriptDynamic.py:611-622, 889-890` | `0.0 or e.get(...)` truthiness bug crashes YouTube transcript parsing on `FetchedTranscriptSnippet` objects | `youtube-transcript-api==1.2.4` returns `FetchedTranscriptSnippet` dataclass objects (no `.get()` method). Lines 613–615 evaluate `getattr(e, "start", None) or e.get("start", 0.0)` (and `duration`/`text`). Whenever `start == 0.0` (almost every video's first caption), `duration == 0.0`, or `text == ""`, `getattr` is falsy so Python executes `e.get(...)` and raises an uncaught `AttributeError`, breaking official transcript extraction and leaking the raw Python error via line 890. | Replace `or e.get(...)` with `if val is None` checks (`start = getattr(e, "start", None); if start is None and isinstance(e, dict): start = e.get("start", 0.0)`), wrap snippet normalization cleanly, and return sanitized error codes instead of raw `str(exc)`. | CONFIRMED |
| M9-02 | Critical | `frontend/src/pages/VideoViewer.jsx:9-10, 47-51, 65`, `backend/src/controllers/quizController.js:96-123` | Stored/Reflected XSS in `VideoViewer` via unvalidated `videoUrl`, plus unvalidated `videoId` in embed `<iframe>` | `quizController.saveResult` saves arbitrary `req.body.videoUrl` and `videoId` strings. `QuizHistory.jsx:93` links `quiz.videoUrl` into `/viewer?url=...`, and `VideoViewer.jsx:48` renders `<a href={videoUrl}>` from `?url=` directly — allowing `javascript:`/`data:` URIs to execute script when clicked. Also `VideoViewer.jsx:10, 65` injects unvalidated `?v=` into `<iframe src="https://www.youtube.com/embed/${videoId}?autoplay=1">`. | Validate `videoId` strictly with `/^[A-Za-z0-9_-]{11}$/` and `videoUrl` protocol/host (`https:` + `youtube.com`/`youtu.be`) in both `quizController.saveResult` and `VideoViewer.jsx` before storing or rendering `<a href>` / `<iframe>`. | CONFIRMED |
| M9-03 | High | `backend/src/controllers/quizController.js:68-123`, `frontend/src/pages/VideoStudy.jsx:245-301` | Quiz answers & explanations sent to client before answering; fake scores and arbitrary `wrongTopics` accepted by `POST /quiz/result` | `generateQuiz` returns `answer` and `explanation` upfront so `VideoStudy.jsx:268` can grade locally, letting anyone inspect answers via DevTools. `saveResult` persists `score`, `total`, `detailedResults`, `wrongTopics`, `watchedTill`, and `isCompleted` directly from `req.body` without bounds checking or server-side grading (allowing `score: 100, total: 5`, negative values, or polluted `wrongTopics` used in Module 5 & `/quiz/weaknesses`). | Store generated quiz sessions server-side (or signed quiz payload without `answer`/`explanation`), grade submitted user answers in a server endpoint (`POST /quiz/submit` or inside `saveResult`), and strictly validate `score`/`total`/`watchedTill` bounds. | CONFIRMED |
| M9-04 | High | `backend/src/controllers/transcriptController.js:10-51`, `backend/src/python/transcriptDynamic.py:263-288, 838-853, 877-878` | Weak YouTube hostname/ID validation and unvalidated `startTime`/`endTime` CLI flags allow argument injection & `ValueError` 500s | `hostname.includes("youtube.com")` / `"youtu.be"` in Node (`transcriptController.js:19, 27`), Python (`transcriptDynamic.py:275, 282`), and React (`VideoStudy.jsx:18, 23`, `VideoViewer.jsx:15, 21`) matches spoofed domains (`youtube.com.evil.com`), and extracted `videoId` is never checked against `/^[A-Za-z0-9_-]{11}$/`. Furthermore, `transcriptController.js:46-51` passes raw `String(startTime)`/`String(endTime)` to Python without finite/non-negative numeric validation; negative values or invalid strings (`"-5"`, `"--help"`, `"abc"`) trigger `argparse` flag issues or an unhandled `ValueError` in `_parse_time_arg` before the `try/except` at line 887 (`500`). | Enforce `typeof url === "string"`, exact YouTube hostname allowlist (`www.youtube.com`, `youtube.com`, `m.youtube.com`, `youtu.be`), `/^[A-Za-z0-9_-]{11}$/` videoId regex, and `Number.isFinite` / `>= 0` (`endTime > startTime`) checks in Node (plus `--` separator / `try..except` around `_parse_time_arg` in Python). | CONFIRMED |
| M9-05 | High | `backend/src/python/transcriptDynamic.py:756-794`, `backend/src/controllers/transcriptController.js:131-135`, `frontend/src/pages/VideoStudy.jsx:117-127, 198-237` | Watched-window `<= 10`-word bug falls back to full unwindowed Supadata transcript; frontend timing tracks skipped jumps and races `sessionStartRef` | In `transcriptDynamic.py:760`, if a cached video's watched slice has `<= MIN_WORDS` (10 words), cache lookup returns false, re-fetches YouTube, or falls back to Supadata (`787-793`), which silently returns the **full video transcript** ignoring `start_time`/`end_time` while Node still echoes `startTime`/`endTime`. In `VideoStudy.jsx`, skipping forward counts un-watched middle time (`endTime - startTime`), backward seeks swap `[endTime, startTime]`, and `sessionStartRef` updates *after* `await api.post("/transcript")`. | Return an explicit `"windowed": false` / `422` error when timestamps are unavailable (never silently spoil full video from Supadata for a watched-window query), don't re-fetch cache hits whose slice simply had `<= 10` words, capture `endTime` before awaiting `/transcript`, and track continuous watched playback rather than endpoint deltas. | CONFIRMED |
| M9-06 | High | `frontend/src/pages/QuizHistory.jsx:158-163` | Wrong `correctAnswer` field renders blank Correct Answer in Quiz History | `VideoStudy.jsx:271` saves `answer: currentQ.answer` matching `QuizResult.js:24` (`answer: String`), whereas `QuizHistory.jsx:161` renders `{q.correctAnswer}` (`undefined`), leaving "Correct Answer" empty for all missed questions. | Render `{q.answer \|\| q.correctAnswer \|\| "Unavailable"}` in `QuizHistory.jsx:161`. | CONFIRMED |
| M9-07 | High | `frontend/src/pages/VideoStudy.jsx:389-399, 642` | "Try Again" after a Full Video transcript failure blanks the Quiz panel | `VideoStudy.jsx:395` sets `transcriptStatus` to `"default"` (`studyMode === "partial" ? "default" : "default"`). When `studyMode === "full"`, no branch in `renderPanel()` handles `transcriptStatus === "default"`, falling through to `return null` at line 642 and hiding the panel. | Reset `studyMode` to `null` (or re-trigger `handleSelectFull()`) when clicking "Try Again" in `"full"` mode. | CONFIRMED |
| M9-08 | Medium | `backend/src/controllers/transcriptController.js:57-75, 113-143`, `backend/src/python/transcriptDynamic.py:538-608, 650-655, 889-890`, `frontend/src/pages/VideoStudy.jsx:245` | Long-video timeouts/stdout OOM, paid Supadata called on disabled transcripts, missing `SIGKILL` fallback, `404` on all Python errors, and `>1MB` quiz `413` failure | `_fetch_segments_via_official_api` sequentially fetches every caption track when searching for English, `_fetch_enriched_metadata` has no timeout, and Node accumulates unbounded `stdoutData`/`stderrData` before timing out at 45s with `SIGTERM` only. `TranscriptsDisabled`/`VideoUnavailable` are collapsed into `"failed"`, triggering paid Supadata anyway. `transcriptController.js:113-117` ignores exit `code`, crashes on non-JSON stdout warnings, maps all Python `result.error` exceptions to HTTP `404`, and sends full multi-hour transcripts to `VideoStudy.jsx:245` which fails `/quiz/generate`'s `1mb` JSON limit (`413`). | Cap language scans and Python stdout buffer (`MAX_STDOUT_BYTES`), add `SIGKILL` escalation after timeout, return distinct error codes (`TRANSCRIPTS_DISABLED`, `IP_BLOCKED`, `INTERNAL_ERROR`) instead of calling Supadata on disabled captions or returning `404` for crashes, sanitize Python errors, and cap/slice transcript sent to `/quiz/generate` (e.g. `transcriptData.text.slice(0, 12000)`). | CONFIRMED |
| M9-09 | Medium | `frontend/src/pages/QuizHistory.jsx:30-49, 66-75, 124`, `frontend/src/pages/VideoStudy.jsx:135-140, 175, 220, 294-300`, `backend/src/controllers/quizController.js:125-136`, `backend/src/models/QuizResult.js:5-8` | Missing error UI, delete triggers AI re-analysis, `total === 0` `NaN` score, partial `watchedTill === 0` misclassified, uncleaned timers, and missing pagination | `QuizHistory.jsx` displays empty state on fetch error, re-runs AI `/quiz/weaknesses` on every delete, treats `watchedTill === 0` partial quizzes as Completed (`line 38`), and risks `NaN` in `quiz.score / quiz.total` when `total === 0`. `VideoStudy.jsx` does not clear `wakeTimer` on unmount, ignores `/quiz/result` save errors, and overwrites `window.onYouTubeIframeAPIReady` globally. `QuizResult.js` still defaults `userId` to `null` (`String`) instead of required `ObjectId`, and `getHistory` hardcodes `.limit(20)` without pagination. | Add error/retry UI in `QuizHistory`, handle `total > 0` safely, check `!q.isCompleted` accurately, clear `wakeTimer` on unmount and notify user if saving quiz result fails in `VideoStudy`, enforce `required: true` on `QuizResult.userId`, and add pagination to `getHistory`. | CONFIRMED |
| M9-10 | Low | `backend/src/python/transcriptSource.py:1-842`, `backend/src/python/transcriptDynamic.py:1-47, 99` | Dead duplicate Python script (`transcriptSource.py`) and unused imports/stale header comments | `transcriptSource.py` (842 lines) is not referenced by Node or any script and duplicates `transcriptDynamic.py` (whose header still references `transcriptSource.py`), while both files import unused `http.cookiejar`. | Remove `transcriptSource.py` (or extract shared utilities if standalone CLI is needed) and clean up unused imports/docstrings in `transcriptDynamic.py`. | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- **Module 9 (Backend):**
  - `backend/src/models/QuizResult.js`
  - `backend/src/controllers/quizController.js`
  - `backend/src/controllers/transcriptController.js`
  - `backend/src/routes/quizRoutes.js`
  - `backend/src/routes/transcriptRoutes.js`
  - `backend/src/prompts/quizPrompts.js`
  - `backend/src/python/transcriptDynamic.py`
  - `backend/src/python/transcriptSource.py`
- **Module 9 (Frontend):**
  - `frontend/src/pages/VideoStudy.jsx`
  - `frontend/src/pages/QuizHistory.jsx`
  - `frontend/src/pages/VideoViewer.jsx`
- **External files imported, called, or called by Module 9:**
  - `backend/requirements.txt`
  - `backend/src/app.js`
  - `backend/src/middlewares/auth.middleware.js`
  - `backend/src/middlewares/rateLimit.middleware.js`
  - `backend/src/services/gemini.service.js`
  - `backend/src/services/action.service.js`
  - `frontend/src/Api.js`
  - `frontend/src/main.jsx`
  - `frontend/src/components/MascotWidget.jsx`

### Files Skipped
- None in Module 9.

---

## Commands Run & Results

1. **Module 9 backend Node syntax checks (`node --check`):**
   - Files: `QuizResult.js`, `quizController.js`, `transcriptController.js`, `quizRoutes.js`, `transcriptRoutes.js`, `quizPrompts.js`
   - Result: **Passed** (exit code `0`)
2. **Module 9 Python bytecode syntax checks (`python -m py_compile`):**
   - Files: `backend/src/python/transcriptDynamic.py`, `backend/src/python/transcriptSource.py`
   - Result: **Passed** (exit code `0`)
3. **Local `youtube_transcript_api` snippet type inspection (`python -c ...` on local package, no network call):**
   - Inspected `FetchedTranscriptSnippet(text='hi', start=0.0, duration=1.5)`
   - Output: `has get: False start: 0.0` (confirms `AttributeError` in `transcriptDynamic.py:613-615`)
4. **Frontend ESLint & production build (`npm run lint` and `npm run build` in `frontend/`):**
   - Result: **Passed** (`0` errors, `0` warnings; `vite build` succeeded in `3.38s`)

---

## Problems That May Affect Other Modules

- **Module 5 (`backend/src/services/action.service.js:142-155`):** `generateNextAction` reads `QuizResult.wrongTopics` on every 5th action; unvalidated `wrongTopics` accepted by `POST /api/v1/quiz/result` (`M9-03`) degrade revision prompt quality and waste tokens.
- **Module 7 (`frontend/src/components/MascotWidget.jsx:21`, `backend/src/controllers/quizController.js:138-203`):** `MascotWidget` queries `/quiz/weaknesses` (shared `aiRateLimiter`), so polluted `wrongTopics` from `saveResult` (`M9-03`) also surface directly in the Dashboard mascot dialogue.
- **Module 8 (`backend/src/prompts/quizPrompts.js`, `backend/src/controllers/quizController.js`):** Long transcripts returned by `/transcript` exceed `1mb` JSON body limits when echoed back to `/quiz/generate` (`M9-08`), even though `generateQuizPrompt` slices transcripts to 4,000 characters.
