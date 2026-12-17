# Audit Report — Module 4: Learning Steps & Roadmaps

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M4-01 | Critical | `frontend/src/pages/Step.jsx:129-148`, `backend/src/controllers/step.controller.js:207-225` | `Step.jsx` "Completed Steps" renders blank titles (`s.stepName` is `undefined`) and displays `active`/`paused`/`locked` steps as completed | `getStepHistory` returns all `LearningStep` records for the active goal with `{ stepId, title, type, description, sequence, status, completedAt }`. `Step.jsx` renders every item in `history` under `"Completed Steps"` without filtering `s.status === "completed"`, and reads `s.stepName` (which does not exist — the field is `title`), rendering empty `<h3>` headings and `"Completed —"`. | Filter `history.filter((s) => s.status === "completed")` (or render status badges for all steps) and display `s.title` instead of `s.stepName`. | CONFIRMED |
| M4-02 | Critical | `backend/src/controllers/step.controller.js:114-137` | `completeStep` lets users complete a `project` step without submitting a project, and awards 0 EXP for project steps | When `activeStep.step.type === "project"`, the `if (activeStep.step.type !== "project")` block is skipped, so `completeStep` never verifies that a `ProjectSubmission` exists for `{ user: userId, step: activeStep.step._id }`, and never calls `grantExp(...)` (nor does `project.controller.js:66`). | Require an existing `ProjectSubmission` (`400 "Submit your project first"`) when `type === "project"`, and grant EXP once for completing a project step. | CONFIRMED |
| M4-03 | Critical | `backend/src/controllers/step.controller.js:114-130` | `completeStep` allows completing a non-project step with `0` completed actions | `completeStep` only checks `Action.countDocuments({ userActiveStep: activeStep._id, status: { $ne: "completed" } }) > 0`. If `generateFirstAction` failed or no actions exist (or only 1 action was completed when `generateNextAction` failed), `remaining` is `0`, allowing instant step completion and `200` EXP farming with zero completed actions. Also `activeStep.step.type` throws `TypeError` (`500`) if `activeStep.step` is `null`. | Null-check `activeStep.step`, verify `completedActions >= Math.max(1, activeStep.step.estimatedDays)` (or at least `completedActions > 0` and `remaining === 0`). | CONFIRMED |
| M4-04 | High | `backend/src/controllers/step.controller.js:129-136` | `completeStep` double-award / race condition on concurrent requests and EXP granted before saving status | `await grantExp(userId, 200)` runs *before* `activeStep.status = "completed"; await activeStep.save();`. Two concurrent `POST /step/complete` requests both see `status: "active"`, both grant `200` EXP (`400` total), and if `activeStep.save()` fails, EXP is granted while the step remains `"active"` (repeatable EXP farming). | Atomically transition `UserActiveStep.findOneAndUpdate({ _id: activeStep._id, status: "active" }, { $set: { status: "completed", completedAt: new Date() } }, { new: true })` *before* calling `grantExp` or updating `UserSkill` (plus add a `useRef` guard on `Step.jsx`). | CONFIRMED |
| M4-05 | High | `backend/src/services/step.service.js:24-31, 131-162`, `frontend/src/pages/Step.jsx:53-65` | Concurrent `POST /step/create` calls duplicate Gemini calls and leak `500` on `E11000` | `createNextStepForUser` has no per-user in-progress lock: two concurrent `POST /step/create` requests both pass `UserActiveStep.findOne({ status: "active" }) === null`, both invoke Gemini AI, and the second hits `E11000` on `UserActiveStep`'s unique active index, returning `500 Internal server error` instead of `409`/`400`. `Step.jsx:53` also relies only on async `actionLoading` state instead of a `useRef` lock. | Add a per-user `creatingStepUsers` Set lock (`409` if already running), map `E11000` cleanly to `409`, and add a `useRef` lock in `Step.jsx`. | CONFIRMED |
| M4-06 | High | `backend/src/models/userSkill.model.js:15-22` | `UserSkill` schema defines `level` twice, silently wiping `min: 0, max: 5` constraints | Lines 15-20 define `level: { type: Number, min: 0, max: 5, default: 0 }`, and line 22 redefines `level: { type: Number, default: 1 }`, overwriting the first property in the JS object literal. `step.controller.js:143-147` (`$inc: { level: 1 }`) can therefore increment skill `level` without bound. | Consolidate to one `level` field definition with the intended bounds/default and cap increments accordingly. | CONFIRMED |
| M4-07 | High | `backend/src/controllers/step.controller.js:29-34, 184-189, 203-205`, `frontend/src/pages/Step.jsx:22-25` | `getActiveStep` and `getStepHistory` return `400` when goal is paused, and `getStepHistory` crashes if a step ref is `null` | When no goal is active (e.g., user paused their goal), both `/step/active` and `/step/history` return `400 "No active goal"`, so `Step.jsx` shows an error banner instead of an empty state and `Roadmap.jsx` silently shows `"No steps found."`. Additionally, `getStepHistory:204` calls `step.step.toString()` without checking `if (step.step)` — a missing `LearningStep` ref causes a `TypeError` (`500`). | Return `200` with `null` / `[]` when there is no active goal (or handle `"No active goal"` gracefully), and guard `if (step.step)` in `getStepHistory`. | CONFIRMED |
| M4-08 | Medium | `backend/src/services/step.service.js:34-46, 125` | `createNextStepForUser` does not sort `completedSteps` and `sequence` can collide | `UserActiveStep.find(...).populate("step")` has no `.sort({ createdAt: 1 })`, so `completedSteps[completedSteps.length - 1]` is not guaranteed to be the most recently completed step (`previousActions` context for AI). Also `sequence = completedSteps.length + 1` can collide if any `LearningStep` exists with that sequence without a `completed` `UserActiveStep` (e.g. a `paused` step on the same goal). | Sort `completedSteps` by `createdAt` (or `step.sequence`) and compute `sequence` from the max `LearningStep.sequence` for that goal (`maxSequence + 1`). | CONFIRMED |
| M4-09 | Medium | `frontend/src/pages/Roadmap.jsx:10-32, 70, 101-118, 139-171` | `Roadmap.jsx` swallows API errors without loading/retry UI, renders `"Type: "` blank on missing fields, and formats `completedAt` in `UTC` | Lines 14-15 `.catch(() => ...)` silently mask `500`/network errors as `"No steps found."` with no loading indicator or Retry button. Missing `step.type` / `step.difficulty` / `step.description` render blank labels (`Type: `). Line 117 forces `{ timeZone: "UTC" }` on `completedAt` without `isNaN` validation (off-by-one day for IST users after 18:30 UTC / 00:00 IST). | Add loading and error/retry states in `Roadmap.jsx`, provide fallback text (`"—"`) for missing fields, validate dates, and render `completedAt` in local timezone. | CONFIRMED |
| M4-10 | Medium | `frontend/src/pages/Roadmap.jsx:45, 73-124, 186-217` | `Roadmap.jsx` timeline layout cramps/overlaps on narrow mobile screens and uses array index keys | `renderTimeline` uses `w-5/12` cards with a `left-1/2` vertical bar and `w-8 h-8` center dot on all breakpoints (`< md` too), causing text cramping and overlap on small screens. Also uses array `index` as React `key` and omits `type="button"` on tab buttons. | Use stacked single-column timeline layout on `< md` (`md:w-5/12`, `left-4 md:left-1/2`), use stable IDs as keys, and add `type="button"`. | CONFIRMED |
| M4-11 | Low | `backend/src/prompts/steps.js`, `backend/src/controllers/step.controller.js:7-8` | Empty dead file `prompts/steps.js` and unused imports in `step.controller.js` | `backend/src/prompts/steps.js` is `0` bytes while the step prompt lives inside `step.service.js`. After extracting `createNextStepForUser`, `step.controller.js:7-8` still has unused imports `generateAI` and `generateFirstAction`. | Either move the step prompt template into `prompts/steps.js` (and import it in `step.service.js`) or remove the empty file, and remove unused imports from `step.controller.js`. | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- **Module 4 (Backend):**
  - `backend/src/models/learningStep.model.js`
  - `backend/src/models/userActiveStep.model.js`
  - `backend/src/controllers/step.controller.js`
  - `backend/src/routes/step.route.js`
  - `backend/src/services/step.service.js`
  - `backend/src/prompts/steps.js` (empty, 0 bytes)
- **Module 4 (Frontend):**
  - `frontend/src/pages/Step.jsx`
  - `frontend/src/pages/Roadmap.jsx`
- **External files imported, called, or called by Module 4:**
  - `backend/src/models/userGoal.model.js`
  - `backend/src/models/action.model.js`
  - `backend/src/models/projectSubmission.model.js`
  - `backend/src/models/skill.model.js`
  - `backend/src/models/userSkill.model.js`
  - `backend/src/services/action.service.js`
  - `backend/src/services/exp.service.js`
  - `backend/src/services/gemini.service.js`
  - `backend/src/controllers/action.controller.js`
  - `backend/src/controllers/project.controller.js`
  - `backend/src/controllers/dashboard.controller.js`
  - `backend/src/controllers/ai.controller.js`

### Files Skipped
- None in Module 4.

---

## Commands Run & Results

1. **Backend Module 4 syntax checks (`node --check`):**
   - Files: `learningStep.model.js`, `userActiveStep.model.js`, `step.controller.js`, `step.route.js`, `step.service.js`, `prompts/steps.js`
   - Result: **Passed** (exit code `0`)
2. **Frontend ESLint (`npm run lint` in `frontend/`):**
   - Result: **Passed** (`0` errors, `0` warnings)
3. **Frontend production build (`npm run build` in `frontend/`):**
   - Result: **Passed** (`vite build` succeeded in `3.62s`, `Step` chunk `3.12 kB`, `Roadmap` chunk `6.32 kB`)

---

## Problems Affecting Other Modules
* **M4-02 (`completeStep` skipping `ProjectSubmission` check and `grantExp`):** Directly affects **Module 6 (Projects & Submissions)** and **Module 7 (Gamification & EXP)** — users can complete a `project` step without ever submitting a repository on `/project`, or submit a project and receive `0` EXP upon completion.
* **M4-03 (completing step with 0 actions) & M4-04 (EXP awarded before atomic status update):** Directly affect **Module 5 (Actions)** and **Module 7 (Gamification & EXP)** — allows farming `200` EXP per concurrent request or when actions fail to generate.
* **M4-06 (`UserSkill` duplicate `level` key):** Affects **Module 7 (Skills)** — `min: 0, max: 5` limits are silently dropped.
* **M4-07 (`/step/active` & `/step/history` returning `400` when goal is paused):** Affects **Module 3 (Goals)** and **Module 4 (`Roadmap.jsx`)** — pausing a goal makes `Step.jsx` show an error and `Roadmap.jsx` show an empty roadmap.
