# Audit Report — Module 5: Daily Actions & Calendar

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M5-01 | Critical | `backend/src/controllers/action.controller.js:54-89, 108-149`, `frontend/src/pages/Action.jsx:46-51` | Server timer tracking is non-functional: `lastSessionStart`, `totalTrackedMinutes`, and `activeSessionStartedAt` are never set, accumulated, or returned | `startSession` only sets `action.status = "in-progress"` without recording `lastSessionStart` / `startedAt`. `stopSession` calls `await action.save()` without computing elapsed duration, updating `totalTrackedMinutes`, clearing `lastSessionStart`, or resetting `status` to `"pending"`. `Action.jsx:46` checks `data?.activeSessionStartedAt` to restore the timer across refresh, closed tabs, or a second device, which `getActiveAction` never returns — so the timer always resets to `00:00` and `totalTrackedMinutes` stays `0`. | On `startSession`, set `lastSessionStart = new Date()` (and `startedAt` if unset). On `stopSession`, compute `Math.max(0, Math.floor((Date.now() - action.lastSessionStart) / 60000))` (or seconds), add to `totalTrackedMinutes`, clear `lastSessionStart`, and set `status = "pending"`. Return `activeSessionStartedAt: action.status === "in-progress" ? action.lastSessionStart : null` from `getActiveAction`. | CONFIRMED |
| M5-02 | Critical | `backend/src/controllers/action.controller.js:160-225` | `completeAction` allows instant completion with `0` tracked minutes and double-completes / awards double EXP on concurrent requests | `completeAction` never checks `totalTrackedMinutes >= minRequiredMinutes` (users can complete immediately at `00:00`), does not sort by `sequence: 1` (`line 177`), and does not atomically transition `status` before calling `generateNextAction` (`line 210`) and `grantExp(action.user, 25, true)` (`line 213`). Two concurrent `POST /actions/complete` requests both succeed, creating duplicate next actions and awarding `50` EXP instead of `25`. | Enforce `totalTrackedMinutes >= minRequiredMinutes` (accounting for any currently running session or requiring `stopSession` first), atomically transition `Action.findOneAndUpdate({ _id: action._id, status: { $in: ["pending", "in-progress"] } }, { $set: { status: "completed", completedAt: new Date() } })` *before* calling `generateNextAction` and `grantExp`. | CONFIRMED |
| M5-03 | Critical | `backend/src/controllers/action.controller.js:190-198`, `backend/src/services/exp.service.js:36-64` | Midnight IST timezone bug shifts `completedAt` calendar dates and corrupts daily streaks | `action.controller.js:191-195` constructs `new Date(now.getFullYear(), now.getMonth(), now.getDate())` using server-local time (UTC in production). At `00:30 IST` on Dec 18 (`19:00 UTC` Dec 17), `completedDate` is saved as `2026-12-17T00:00:00Z`; browsers in IST or PST render it on Dec 17 or Dec 16 instead of Dec 18. Similarly, `exp.service.js:36-44` uses server-local `setHours(0,0,0,0)` on `today` and `lastActionDate`, breaking streaks for IST users completing actions around `00:00–05:30 IST` vs `05:30–23:59 IST`. | Store the true UTC timestamp `completedAt: new Date()` in `completeAction` (so browsers convert to user-local calendar date accurately), and compute streak day boundaries in the user's timezone (or explicit IST offset `Asia/Kolkata` if single-region) using UTC/timezone-aware day keys instead of server-local `setHours(0,0,0,0)`. | CONFIRMED |
| M5-04 | High | `backend/src/controllers/action.controller.js:54-89, 108-149`, `frontend/src/pages/Action.jsx:63-110` | Double start succeeds silently, `stopSession` leaves DB stuck `"in-progress"`, and frontend ignores `actionId` mismatch | `startSession` queries `status: { $in: ["pending", "in-progress"] }` (`line 72`), so calling `start-session` twice (e.g. from two tabs or after refresh) returns `200` without error or resetting/rejecting. `stopSession` never changes `"in-progress"` back to `"pending"`. Also `Action.jsx` sends `{ actionId: action._id }`, which the backend completely ignores, and `Action.jsx` lacks `useRef` locks against rapid double clicks before re-render. | Reject `startSession` (`409`) if already `"in-progress"` (or return active session start), validate `req.body.actionId` on backend (`ObjectId.isValid` + match `action._id`), reset `"in-progress"` -> `"pending"` on `stopSession`, and add `useRef` action locks in `Action.jsx`. | CONFIRMED |
| M5-05 | High | `backend/src/controllers/action.controller.js:16, 58, 113, 165, 207` | Action handlers do not verify active `UserGoal` and crash if `activeStep.step` is `null` | All four handlers query `UserActiveStep.findOne({ user: userId, status: "active" })` without checking that `UserGoal` (`status: "active"`) matches `activeStep.goal`. Also `completeAction:207` reads `activeStep.step.estimatedDays` without null-checking `activeStep.step`, throwing `TypeError` (`500`) if the `LearningStep` ref is missing. | Check active `UserGoal` (`status: "active"`) and filter `UserActiveStep` by `goal: activeGoal.goal`, and null-check `activeStep.step` before reading `estimatedDays`. | CONFIRMED |
| M5-06 | High | `backend/src/services/action.service.js:203` | `generateNextAction` hardcodes `minRequiredMinutes: 60` instead of scaling with `pacePreference` | `generateFirstAction` (`line 80`) sets `minRequiredMinutes: Math.floor(estimatedMinutes * 0.8)` (`48` / `72` / `96` min for `slow` / `medium` / `fast`), whereas `generateNextAction` (`line 202-203`) uses `previousActions[0]?.estimatedMinutes || 90` and hardcodes `minRequiredMinutes: 60` (`100%` for `slow` pace, `50%` for `fast` pace). | Compute `minRequiredMinutes: Math.floor(estimatedMinutes * 0.8)` consistently in `generateNextAction` (and pass `pacePreference` from `UserGoal` if `previousActions` is empty). | CONFIRMED |
| M5-07 | High | `frontend/src/pages/Action.jsx:22-37, 46-51` | Timer drifts when tab is backgrounded and does not sync if another device stops the session | `startTimer` increments `seconds` via `setInterval(() => setSeconds(prev => prev + 1), 1000)`, which drifts when browsers throttle inactive tabs. Also `fetchAction` only calls `startTimer` when `activeSessionStartedAt` is truthy — if another device pauses the session while this tab stays open and refreshes/refetches, `stopTimer()` is never called to clear the running state. | Store the server start timestamp in a ref (`sessionStartMsRef`) and compute elapsed seconds from `Math.floor((Date.now() - sessionStartMsRef.current) / 1000)` on each tick (plus `visibilitychange` listener), and call `stopTimer()` in `fetchAction` when `activeSessionStartedAt` is falsy. | CONFIRMED |
| M5-08 | Medium | `frontend/src/pages/ActionCalendar.jsx:22-45, 59-80` | `ActionCalendar.jsx` has no loading or error/retry state, fails to guard invalid dates, and omits pagination/limit | `fetchHistory` catches errors with `console.error` only, showing a blank calendar with no loading spinner or error/retry message. Line 30-33 does not check `!isNaN(d.getTime())` (producing `"NaN-NaN-NaN"` keys on invalid dates). Also `getActionHistory` (`action.controller.js:238`) returns all completed actions unbounded. | Add `loading` and `error`+Retry UI in `ActionCalendar.jsx`, skip actions with invalid dates, and bound/filter `/actions/history` by month or limit. | CONFIRMED |
| M5-09 | Medium | `frontend/src/components/ActionTooltip.jsx:10-20`, `frontend/src/components/CalendarDay.jsx:13-21` | Calendar tooltip overflows viewport on right/bottom edges and is inaccessible on touch/keyboard | `ActionTooltip` positions blindly at `top: y + 16, left: x + 16` with `w-64` (`256px`), clipping off-screen on Saturday/rightmost columns and bottom calendar rows (`29–31`). `CalendarDay` uses `<div>` with `onMouseEnter`/`onMouseLeave` only, making it unreachable via keyboard `Tab` or mobile tap. | Clamp tooltip coordinates within `window.innerWidth`/`window.innerHeight`, make `CalendarDay` a focusable `<button type="button">` supporting `onFocus`/`onBlur`/`onClick`, and clamp or anchor tooltips cleanly. | CONFIRMED |
| M5-10 | Medium | `backend/src/services/action.service.js:61, 184` | `generateFirstAction` and `generateNextAction` use raw `JSON.parse(aiRaw)` instead of `parseGeminiJSON` | Both functions call `JSON.parse(aiRaw)` directly instead of `parseGeminiJSON(aiRaw)` from `gemini.service.js:67`, failing with `"Invalid AI JSON"` whenever Gemini wraps JSON in ```` ```json ... ``` ```` markdown fences. | Replace `JSON.parse(aiRaw)` with `parseGeminiJSON(aiRaw)` in both functions. | CONFIRMED |
| M5-11 | Low | `backend/src/prompts/actions.js` | Empty dead file (`0` bytes) | `backend/src/prompts/actions.js` is completely empty while action prompts are embedded in `backend/src/services/action.service.js`. | Either move the action prompt templates into `prompts/actions.js` or remove the empty file. | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- **Module 5 (Backend):**
  - `backend/src/models/action.model.js`
  - `backend/src/controllers/action.controller.js`
  - `backend/src/routes/action.route.js`
  - `backend/src/services/action.service.js`
  - `backend/src/prompts/actions.js` (empty, 0 bytes)
- **Module 5 (Frontend):**
  - `frontend/src/pages/Action.jsx`
  - `frontend/src/pages/ActionCalendar.jsx`
  - `frontend/src/components/ActionTooltip.jsx`
  - `frontend/src/components/CalendarDay.jsx`
- **External files imported, called, or called by Module 5:**
  - `backend/src/models/userActiveStep.model.js`
  - `backend/src/models/QuizResult.js`
  - `backend/src/services/exp.service.js`
  - `backend/src/services/gemini.service.js`
  - `backend/src/controllers/dashboard.controller.js`
  - `backend/src/controllers/step.controller.js`
  - `backend/src/controllers/goal.controller.js`

### Files Skipped
- None in Module 5.

---

## Commands Run & Results

1. **Backend Module 5 syntax checks (`node --check`):**
   - Files: `action.model.js`, `action.controller.js`, `action.route.js`, `action.service.js`, `prompts/actions.js`
   - Result: **Passed** (exit code `0`)
2. **Frontend ESLint (`npm run lint` in `frontend/`):**
   - Result: **Passed** (`0` errors, `0` warnings)
3. **Frontend production build (`npm run build` in `frontend/`):**
   - Result: **Passed** (`vite build` succeeded in `3.36s`, `Action` chunk `3.83 kB`, `ActionCalendar` chunk `3.34 kB`)

---

## Problems Affecting Other Modules
* **M5-02 (`completeAction` double completion & missing `minRequiredMinutes` check):** Directly affects **Module 4 (Steps)** (`generateNextAction` creates duplicate actions with the same `sequence`, or skips timer requirements before `completeStep`) and **Module 7 (Gamification & EXP)** (double `25` EXP and streak updates).
* **M5-03 (IST midnight truncation in `action.controller.js` & `exp.service.js`):** Directly affects **Module 7 (Gamification & Streaks)** — IST users completing actions between `00:00` and `05:30 IST` can get double-incremented or erroneously reset streaks.
* **M5-05 (unscoped `UserActiveStep` queries in `action.controller.js`):** Interacts with **Module 3 (Goals)** and **Module 4 (Steps)** if a `UserActiveStep` is ever out of sync with the active `UserGoal`.
* **M5-10 (`JSON.parse` without markdown stripping in `action.service.js`):** Affects **Module 3 (`createGoal`)**, **Module 4 (`createStep`)**, and **Module 7 (`getDashboard`)** whenever Gemini returns fenced JSON for the first or next action.
