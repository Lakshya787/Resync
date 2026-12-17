# Audit Report — Module 7: Dashboard, Gamification & Skills

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M7-01 | High | `backend/src/controllers/dashboard.controller.js:69-83` | `GET /dashboard` calls `generateNextAction` on `project` steps, after step completion threshold, and concurrently | `getDashboard` invokes `generateNextAction(activeStep._id)` whenever `currentAction` is `null` without checking `activeStep.step?.type !== "project"` or `completedActions < activeStep.step.estimatedDays`. On a `project` step or a completed-actions step, every `GET /dashboard` call generates unwanted actions via Gemini AI. Also concurrent `GET /dashboard` calls (see M7-02) see `currentAction === null` simultaneously and create duplicate actions with the same `sequence`. | Do not auto-generate actions for `project` steps or when `completedActions >= estimatedDays`; use a per-`activeStep` lock or atomic/dedicated action generation endpoint instead of mutating inside `GET /dashboard`. | CONFIRMED |
| M7-02 | High | `frontend/src/layouts/DashboardLayout.jsx:26, 101-103`, `frontend/src/components/UserStatus.jsx:23-40`, `frontend/src/pages/Dashboard.jsx:16-31`, `frontend/src/components/MascotWidget.jsx:10-42` | Visiting `/home` fires `GET /api/v1/dashboard` 3 times on initial load (and 2x on every route change) + triggers Gemini via `MascotWidget` | `DashboardLayout` fetches `/dashboard` and passes `user={dashboard}` to `<UserStatus />`, but `UserStatus` ignores the `user` prop and runs its own `api.get("/dashboard")` in `useEffect`. `Dashboard.jsx` then fires a third `/dashboard` request. `MascotWidget` also fires `/quiz/weaknesses` (Gemini) on every `dashboard` object reference change. | Have `UserStatus` use the `user` prop passed from `DashboardLayout`, pass `dashboard` down via React Router `<Outlet context={{ dashboard, refreshDashboard }} />` to `Dashboard.jsx`, and memoize/debounce `MascotWidget` weakness fetches. | CONFIRMED |
| M7-03 | High | `backend/src/services/exp.service.js:43-105` | Non-atomic read-modify-write in `grantExp` loses EXP, level-ups, and streak updates under concurrency | `grantExp` reads `User.findById(userId)`, computes `exp`, `totalExp`, `level`, `currentStreak`, and `lastActionDate` in memory, and calls `await user.save()`. Two concurrent EXP grants read the same starting values and the second `save()` overwrites the first's EXP/level/streak. | Serialize per-user `grantExp` updates (e.g. optimistic version check / retry loop or per-user queue/atomic `$inc` for `totalExp` + atomic level/streak transition). | CONFIRMED |
| M7-04 | High | `backend/src/controllers/dashboard.controller.js:110`, `backend/src/services/exp.service.js:55-78` | Stale streak displayed on Dashboard after missed days; `diffDays < 0` overwrites `lastActionDate` | `getDashboard` returns `user.currentStreak` directly without checking `user.lastActionDate`. If a user had a `10`-day streak and was inactive for 5 days, `/dashboard` still shows `10 Day Streak` until they complete a new action. In `exp.service.js:63-72`, if `diffDays < 0` (future `lastActionDate`), `diffDays !== 0` is true without hitting `=== 1` or `> 1`, overwriting `lastActionDate` while keeping the old streak. | Compute effective display streak in `getDashboard` (`0` if `diffDays > 1` in user's timezone) and handle `diffDays <= 0` as no-op in `grantExp`. | CONFIRMED |
| M7-05 | High | `backend/src/services/exp.service.js:39-41, 87-103` | `grantExp` fails to reject `NaN`/non-numeric `baseExp` and lets `exp` grow unbounded past `level === 100` | `if (baseExp <= 0)` evaluates to `false` when `baseExp` is `NaN`, `undefined`, or non-numeric, corrupting `exp`/`totalExp`. At `level === 100` (schema `max: 100`), `while (user.level < 100 && user.exp >= required)` stops incrementing `level` while `user.exp` keeps accumulating past `nextLevelExp` (`expRequired(100)`). | Validate `typeof baseExp === "number" && Number.isFinite(baseExp) && baseExp > 0`, and cap `user.exp` at `expRequired(100)` (or `0`) once `user.level === 100`. | CONFIRMED |
| M7-06 | Medium | `backend/src/controllers/dashboard.controller.js:20-99` | `getDashboard` runs 7–9 sequential DB queries and lacks null check on `user` | `User.findById`, `UserGoal.findOne`, `UserActiveStep.findOne`, `Goal.countDocuments`, `Action.findOne`, `UserActiveStep.countDocuments`, and `ProjectSubmission.countDocuments` run sequentially (`await` one after another). Also line 21 accesses `user.level` without checking `if (!user)`. | Check `if (!user)` (`404`), and run independent queries (`Goal.countDocuments`, `UserActiveStep.countDocuments`, `ProjectSubmission.countDocuments`, `UserGoal.findOne`) concurrently with `Promise.all`. | CONFIRMED |
| M7-07 | Medium | `frontend/src/components/UserStatus.jsx:58`, `frontend/src/components/StreakFire.jsx:4-30`, `frontend/src/pages/Dashboard.jsx:68-87` | Missing null/fallback guards in `UserStatus`, `StreakFire`, and `Dashboard` | `UserStatus.jsx:58` calls `user.username.charAt(0)` without optional chaining. `StreakFire.jsx:7-29` renders the fire Lottie even when `streak === 0` (`streak <= 1` -> size `60`) and renders `" Day Streak"` if `streak` is null/undefined. `Dashboard.jsx` reads `dashboard.streak` directly without `?? 0` fallback. | Guard with `(user.username?.[0] || "?").toUpperCase()`, default `streak = 0` in `StreakFire` (and dim/hide flame at `0`), and use `dashboard?.streak ?? 0`. | CONFIRMED |
| M7-08 | Low | `backend/src/models/skill.model.js:10-14`, `backend/src/models/userSkill.model.js` | `Skill` and `UserSkill` are unused by Dashboard/UI and `Skill.category` enum mismatches `Goal.category` | `skillSchema.category` allows `["programming", "exam", "math", "design"]` whereas `goalSchema.category` uses `["skill", "exam", "career"]`. Neither `dashboard.controller.js` nor any frontend page queries or displays skills. | Align `Skill.category` if skills will be surfaced on Dashboard, or remove unused skill models if deprecated. | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- **Module 7 (Backend):**
  - `backend/src/models/skill.model.js`
  - `backend/src/models/userSkill.model.js`
  - `backend/src/controllers/dashboard.controller.js`
  - `backend/src/routes/dashboard.route.js`
  - `backend/src/services/exp.service.js`
- **Module 7 (Frontend):**
  - `frontend/src/pages/Dashboard.jsx`
  - `frontend/src/components/UserStatus.jsx`
  - `frontend/src/components/StreakFire.jsx`
  - `frontend/src/components/MascotWidget.jsx`
- **External files imported, called, or called by Module 7:**
  - `backend/src/models/user.model.js`
  - `backend/src/models/goal.model.js`
  - `backend/src/models/userGoal.model.js`
  - `backend/src/models/userActiveStep.model.js`
  - `backend/src/models/action.model.js`
  - `backend/src/models/projectSubmission.model.js`
  - `backend/src/services/action.service.js`
  - `backend/src/services/step.service.js`
  - `backend/src/controllers/action.controller.js`
  - `backend/src/controllers/step.controller.js`
  - `frontend/src/layouts/DashboardLayout.jsx`

### Files Skipped
- None in Module 7.

---

## Commands Run & Results

1. **Backend Module 7 syntax checks (`node --check`):**
   - Files: `skill.model.js`, `userSkill.model.js`, `dashboard.controller.js`, `dashboard.route.js`, `exp.service.js`
   - Result: **Passed** (exit code `0`)
2. **Frontend ESLint (`npm run lint` in `frontend/`):**
   - Result: **Passed** (`0` errors, `0` warnings)
3. **Frontend production build (`npm run build` in `frontend/`):**
   - Result: **Passed** (`vite build` succeeded in `3.34s`, `Dashboard` chunk `4.60 kB`)

---

## Problems Affecting Other Modules
* **M7-01 (`GET /dashboard` calling `generateNextAction`):** Directly affects **Module 4 (Steps)** and **Module 5 (Actions)** — triggers Gemini AI and creates duplicate or invalid actions on `project` steps or completed-action steps.
* **M7-02 (3x `/dashboard` + `MascotWidget` calling `/quiz/weaknesses`):** Affects **Module 1/8/9 (AI rate limits & Gemini quota)** — every page load or route navigation fires repeated `/dashboard` and `/quiz/weaknesses` AI calls.
* **M7-03 (`grantExp` non-atomic read-modify-write):** Affects **Module 4 (`completeStep`)** and **Module 5 (`completeAction`)** whenever EXP is awarded concurrently.
