# Audit Report — Module 8: AI Engine & Gemini Proxy

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M8-01 | High | `backend/src/controllers/ai.controller.js:3, 23, 46-54, 64-70, 80-86` | Missing fetch timeout, unvalidated proxy bodies, and roadmap ownership/spoofing gaps on `/api/v1/ai/*` | `proxyToPython` calls `fetch(...)` with no `AbortController` timeout, hanging sockets indefinitely if Python stalls. `PYTHON_API_URL` does not strip trailing slashes (producing `//endpoint` if set with `/`). `recommendRoadmap` and `getNextStep` do not validate `req.body` or verify `Goal` ownership of any `session_id`/`goal_id` sent in `req.body` (allowing cross-user probing or bypassing the 2-goal limit in Python). `regenerateRoadmap` skips `verifyRoadmapOwnership` when `req.body.session_id` is omitted or empty, and `completeRoadmapStep` forwards `req.body` without overwriting `user_id: req.user._id.toString()`. Also `{ ...req.body }` spreads arrays if `req.body` is not a plain object. | Add an `AbortController` timeout (e.g. 15–20s), normalize `PYTHON_API_URL.replace(/\/+$/, "")`, validate plain-object/allowlisted body fields per endpoint, require and verify `session_id` ownership in `regenerateRoadmap` and `getNextStep`, and inject `user_id: req.user._id.toString()` inside `completeRoadmapStep` (and tie `/recommend` to owned `Goal` creation or disable unused proxy routes). | CONFIRMED (proxy gaps in Node; impact inside remote Python service SUSPECTED) |
| M8-02 | High | `backend/src/services/gemini.service.js:34-43, 45-80`, `backend/src/models/aiResultLog.model.js:22` | Retired/shut-down fallback Gemini models, no per-call timeout, non-retryable retries, and `429` `lastError` masking | `strategies` configures `gemini-3.1-flash-lite-preview` (shut down May 25, 2026), `gemini-2.0-flash` (shut down June 1, 2026), and `gemini-2.5-flash` (deprecated/retired late 2026), leaving only preview `gemini-3-flash-preview` active (also defaulted in `AIResultLog`). `generateContent` has no timeout/abort signal. All caught errors retry all 8 strategies × 3 attempts (24 sequential calls, even on `400`/`401`/`403`), and later `404` errors from dead models overwrite earlier `429` errors in `lastError`, breaking `retryMatch`/`429` backoff and holding requests open for 15s–30s+ per cycle. | Remove retired models (`2.0-flash`, `2.5-flash`, `3.1-flash-lite-preview`), configure current supported GA/preview Flash models, add a per-request timeout via `AbortSignal.timeout(...)`, bail out immediately on non-retryable `400`/`401`/`403`/`404` client errors, and preserve the primary retryable (`429`/`503`) `Retry-After` hint with bounded max backoff. | CONFIRMED |
| M8-03 | High | `backend/src/routes/action.route.js:48-52`, `backend/src/routes/dashboard.route.js:7`, `backend/src/middlewares/rateLimit.middleware.js:14-23`, `backend/src/controllers/quizController.js:8-15`, `backend/src/prompts/quizPrompts.js:8-10` | AI routes missing `aiRateLimiter`, IP-only rate limiting, and `Array.slice` 4,000-char prompt limit bypass | `POST /api/v1/actions/complete` (`action.controller.js:331` -> `generateNextAction`) and `GET /api/v1/dashboard` (`dashboard.controller.js:56, 97` -> `createNextStepForUser`/`generateNextAction`) call `generateAI` without `aiRateLimiter`. `aiRateLimiter` keys solely by client IP in an in-memory `MemoryStore` rather than `req.user._id` (causing shared-NAT collisions and multi-IP/multi-instance bypass). Additionally, `quizController.js:10` only checks `if (!transcript)`: sending an array of large strings (up to Express's `1mb` body limit) causes `transcript.slice(0, 4000)` in `quizPrompts.js:10` to invoke `Array.prototype.slice` and interpolate up to ~1 MB into the Gemini prompt. | Apply user-keyed rate limiting (e.g., `keyGenerator: (req) => req.user?._id?.toString() || ipKeyGenerator(req)` backed by shared store in prod) to all AI-triggering routes (`/actions/complete`, `/dashboard`, `/ai/*`, `/goal/create`, `/step/*`, `/quiz/*`), and enforce `typeof transcript === "string"` + max byte/char limit in `quizController.generateQuiz`. | CONFIRMED |
| M8-04 | High | `backend/src/prompts/quizPrompts.js:8-34, 42-54`, `backend/src/controllers/quizController.js:8-46, 93, 105`, `backend/src/controllers/goal.controller.js:349-407, 476-508`, `backend/src/services/step.service.js:65-123`, `backend/src/services/action.service.js:35-55, 135-178` | Direct and stored (second-order) prompt injection across all Gemini prompt templates | User-supplied `transcript` and unvalidated `difficulty` (`generateQuiz`), unvalidated stored `wrongTopics` (`saveResult` -> `analyzeWeaknesses`), and `goal.name`/`goal.description`/`user.education` (`createGoal`) are interpolated raw into prompts without structural delimiters, escaping, or allowlist checks. Generated `LearningStep.title`/`description` and `Action.title` are saved and interpolated raw into subsequent step/action prompts. | Validate `difficulty` against `["Easy", "Medium", "Hard"]` and `wrongTopics` lengths/types, isolate untrusted data inside clear delimited blocks/JSON payloads with explicit system/user instruction separation (`systemInstruction` + structured user data), and use Gemini `responseSchema` / strict output validation. | CONFIRMED |
| M8-05 | High | `backend/src/services/action.service.js:4, 61-71, 184-194`, `backend/src/services/gemini.service.js:83-90`, `backend/src/controllers/quizController.js:15-18`, `backend/src/controllers/goal.controller.js:509-515` | Invalid/fenced AI JSON failures (`action.service.js` skips `parseGeminiJSON`; missing null & schema checks) | `generateFirstAction` and `generateNextAction` (`action.service.js:62, 185`) call raw `JSON.parse(aiRaw)` instead of `parseGeminiJSON(aiRaw)` — failing whenever Gemini includes `` ```json `` markdown fences — and only check `if (!title)`. `parseGeminiJSON` (`gemini.service.js:83-90`) lacks a `typeof text === "string"` guard (throwing `TypeError` when `response.text` is `undefined` on safety blocks/empty outputs) and fails on uppercase `` ```JSON `` or conversational prose outside fences. `quizController.generateQuiz` and `goal.controller.createGoal` fallback pass parsed AI JSON to clients/Mongoose without verifying array/object schemas. | Guard `typeof text === "string"` and extract JSON safely (and configure `responseMimeType: "application/json"` / `responseSchema`), switch `action.service.js` to `parseGeminiJSON` with strict string validation for `title`/`description`, and validate shapes of `questions` (`Array` of MCQs) and fallback `roadmap`/`resources` before returning or persisting. | CONFIRMED |
| M8-06 | Medium | `backend/src/controllers/ai.controller.js:3, 24-34`, `backend/src/controllers/goal.controller.js:409-436, 470-474` | Non-JSON upstream Python responses throw `SyntaxError`/leak raw errors; `createGoal` blocks 60s when Python hangs | When `PYTHON_AI_API_URL` (`https://resync-zq7l.onrender.com`) returns an HTML 502/503/504 page (e.g. Render sleeping/bad gateway), `ai.controller.js:24` (`await response.json()`) throws `SyntaxError`; when it returns JSON errors, line 27 forwards raw upstream JSON to clients. In `goal.controller.js:409-436`, a stalled Python `/recommend` request blocks `createGoal` for 60s before falling back to Gemini, `clearTimeout` fires before `response.json()` finishes, and line 471–473 stores `videos`/`roadmap` without validating element types. Neither controller sends a service auth header/secret to Python, and both default to a hardcoded Render URL. | Check `content-type` / parse `response.text()` safely in `proxyToPython` and sanitize upstream error messages, shorten Python `/recommend` timeout in `createGoal` (e.g. 12–15s) keeping timeout active through `.json()`, validate Python `videos`/`roadmap` fields, and require `PYTHON_AI_API_URL` + shared service secret if Python proxy remains enabled. | CONFIRMED |
| M8-07 | Medium | `backend/src/models/aiResultLog.model.js:1-31`, `backend/src/services/gemini.service.js:50, 57, 64, 78`, `backend/src/controllers/ai.controller.js:32`, `backend/src/controllers/quizController.js:20, 120`, `backend/src/controllers/goal.controller.js:646` | Dead `AIResultLog` schema with unredacted `Mixed` payloads & raw `error` logging across AI paths | `AIResultLog` is never imported or written to anywhere in the codebase, yet defines unvalidated `Schema.Types.Mixed` `inputContext`/`output` fields with no redaction or TTL index and defaults `model` to `"gemini-3-flash-preview"`. Meanwhile, `ai.controller.js:32`, `quizController.js:20, 120`, `goal.controller.js:646`, `step.controller.js:296`, `action.controller.js:342`, and `dashboard.controller.js:58, 99` log full `error` objects (`console.error(..., error)`), which can leak HTTP request configs, user context, or upstream payloads into logs. | Remove `aiResultLog.model.js` if unused (or enforce redacted fields + TTL index + current model name), and log only sanitized `error.message` / HTTP status codes rather than full SDK/fetch `error` objects. | CONFIRMED |
| M8-08 | Low | `backend/src/routes/ai.route.js:16-24`, `backend/src/controllers/ai.controller.js:5-7` | Unused AI proxy & legacy `/mentor` endpoints exposed with inconsistent contract and brittle route ordering | Search across `frontend/src` shows zero callers for `/api/v1/ai/*`. Leaving 7 proxy routes plus legacy `POST /api/v1/ai/mentor` (returning `{ message: "Legacy mentor route" }` with no `success` field) mounted expands attack surface unnecessarily. Also static `POST /roadmap/regenerate` (`ai.route.js:24`) is registered after parameterized `/roadmap/:session_id` routes (`21-23`). | Remove dead `/mentor` and unused `/api/v1/ai/*` routes (or restrict with feature flag/admin guard, standardize JSON `{ success, message }`, and place static routes before `:session_id` params). | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- **Module 8 (Backend):**
  - `backend/src/models/aiResultLog.model.js`
  - `backend/src/controllers/ai.controller.js`
  - `backend/src/routes/ai.route.js`
  - `backend/src/services/gemini.service.js`
- **External files imported, called, or called by Module 8:**
  - `backend/package.json`
  - `backend/.env.example`
  - `backend/.gitignore`
  - `.gitignore`
  - `README.md`
  - `backend/src/index.js`
  - `backend/src/app.js`
  - `backend/src/middlewares/auth.middleware.js`
  - `backend/src/middlewares/csrf.middleware.js`
  - `backend/src/middlewares/rateLimit.middleware.js`
  - `backend/src/utils/origins.js`
  - `backend/src/models/goal.model.js`
  - `backend/src/models/user.model.js`
  - `backend/src/models/QuizResult.js`
  - `backend/src/prompts/quizPrompts.js`
  - `backend/src/prompts/actions.js` (empty)
  - `backend/src/prompts/steps.js` (empty)
  - `backend/src/routes/goal.route.js`
  - `backend/src/routes/step.route.js`
  - `backend/src/routes/action.route.js`
  - `backend/src/routes/dashboard.route.js`
  - `backend/src/routes/quizRoutes.js`
  - `backend/src/routes/transcriptRoutes.js`
  - `backend/src/routes/user.route.js`
  - `backend/src/controllers/goal.controller.js`
  - `backend/src/controllers/step.controller.js`
  - `backend/src/controllers/action.controller.js`
  - `backend/src/controllers/dashboard.controller.js`
  - `backend/src/controllers/quizController.js`
  - `backend/src/controllers/transcriptController.js`
  - `backend/src/controllers/user.controller.js`
  - `backend/src/services/action.service.js`
  - `backend/src/services/step.service.js`
  - `frontend/src/Api.js`
  - `frontend/src/pages/Roadmap.jsx`
  - `frontend/src/pages/VideoStudy.jsx`

### Files Skipped
- None in Module 8. (The external Python AI service hosted at `PYTHON_AI_API_URL` / `https://resync-zq7l.onrender.com` is outside this repository and was not accessible locally.)

---

## Commands Run & Results

1. **Repo-wide search for Module 8 references, API keys, and AI endpoints (`Select-String` across `backend/src`, `frontend/src`, `desktop`, and root files):**
   - Verified zero references to `GEMINI_API_KEY`, `GEMINI_API_KEY_1`, `PYTHON_AI_API_URL`, or `/api/v1/ai` in `frontend/src` or root docs/scripts (aside from `backend/.env.example`, `backend/src/index.js`, and `gemini.service.js`).
   - Confirmed `AIResultLog` (`backend/src/models/aiResultLog.model.js`) has zero callers.
2. **Backend Module 8 syntax checks (`node --check`):**
   - Files: `backend/src/models/aiResultLog.model.js`, `backend/src/controllers/ai.controller.js`, `backend/src/routes/ai.route.js`, `backend/src/services/gemini.service.js`
   - Result: **Passed** (exit code `0`)
3. **Gemini API model support check (`search_web` against `ai.google.dev`):**
   - `gemini-3-flash-preview`: Active (Preview; subject to deprecation with ≥2 weeks' notice).
   - `gemini-3.1-flash-lite-preview`: Deprecated and shut down (May 25, 2026).
   - `gemini-2.0-flash`: Deprecated and shut down (June 1, 2026).
   - `gemini-2.5-flash`: Deprecated / retired (late Oct–Nov 2026).

---

## Problems That May Affect Other Modules

- **Module 3 (`backend/src/controllers/goal.controller.js`):** Calls `generateAI` without timeouts, uses dead fallback models on retry, injects raw user goal/education fields into prompts, blocks up to 60s on hung Python `/recommend`, and persists unvalidated fallback/Python roadmap and resource items.
- **Module 4 (`backend/src/services/step.service.js`, `backend/src/controllers/step.controller.js`):** Inherits `generateAI` timeout/retry/dead-model risks and propagates stored prompt injection from `Goal.name` / previous `LearningStep` titles.
- **Module 5 (`backend/src/services/action.service.js`, `backend/src/controllers/action.controller.js`):** `generateFirstAction` and `generateNextAction` break whenever Gemini wraps JSON in markdown fences because they call `JSON.parse` instead of `parseGeminiJSON`; `POST /api/v1/actions/complete` triggers Gemini without `aiRateLimiter`.
- **Module 7 (`backend/src/controllers/dashboard.controller.js`, `backend/src/routes/dashboard.route.js`):** `GET /api/v1/dashboard` invokes `createNextStepForUser` and `generateNextAction` (`generateAI`) without `aiRateLimiter`.
- **Module 9 (`backend/src/controllers/quizController.js`, `backend/src/prompts/quizPrompts.js`, `frontend/src/pages/VideoStudy.jsx`):** `transcript` `Array.slice` bypasses the 4,000-char prompt bound, unvalidated `difficulty` and `wrongTopics` enable direct/stored prompt injection, and unvalidated `parseGeminiJSON` output is forwarded straight to `VideoStudy.jsx`.
