# Audit Report — Module 6: Projects & Submissions

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M6-01 | Critical | `backend/src/controllers/project.controller.js:10-15, 66-72`, `backend/src/models/projectSubmission.model.js:15-21`, `frontend/src/pages/Project.jsx:32-35, 129-136` | Missing URL and protocol validation on `repoLink` enables Stored XSS (`javascript:` / `data:` URLs) and arbitrary non-URL inputs | `submitProject` only checks `if (!repoLink)` (allowing `"   "`, `"not-a-url"`, or `"javascript:alert(1)"`), `projectSubmissionSchema` has no `trim`/`maxlength`/URL validator, and `Project.jsx:129-136` renders `<a href={p.repoLink} target="_blank" rel="noreferrer">` directly without checking `http:`/`https:`. Clicking a stored `javascript:` URI executes JavaScript in the app origin. | Validate `repoLink` on both backend and frontend with `new URL(...)`, requiring `protocol === "https:" || protocol === "http:"` (and max length, e.g. 500 chars; `description` max length e.g. 2000 chars), and guard `<a href>` rendering in `Project.jsx` with `noopener noreferrer` only for valid `http:`/`https:` URLs. | CONFIRMED |
| M6-02 | High | `backend/src/controllers/project.controller.js:53-72`, `backend/src/models/projectSubmission.model.js:3-33`, `frontend/src/pages/Project.jsx:30-52` | Duplicate submission race condition creates multiple `ProjectSubmission` records for the same `(user, step)` | `submitProject` checks `ProjectSubmission.findOne({ user: userId, step: activeStep.step._id })` and then calls `ProjectSubmission.create(...)`, while `projectSubmissionSchema` has **no unique compound index** on `{ user: 1, step: 1 }`. Concurrent `POST /project/submit` calls (or double-clicks before React updates `submitting` in `Project.jsx`) both pass `findOne === null`, creating duplicate submissions and inflating `dashboard.projectCount`. | Add `projectSubmissionSchema.index({ user: 1, step: 1 }, { unique: true })`, handle `E11000` cleanly as `409`/`400` in `submitProject`, and add a `useRef` submit lock in `Project.jsx`. | CONFIRMED |
| M6-03 | High | `backend/src/controllers/project.controller.js:8, 45, 66-72` | `submitProject` crashes (`500`) if `activeStep.step` is `null` or `repoLink`/`description` are non-strings | Line 45 accesses `activeStep.step.type` without checking `if (!activeStep.step)`, throwing `TypeError` (`500`) on a dangling `LearningStep` ref. Also line 8 does not check `typeof repoLink === "string"` or `typeof description === "string"` — passing an object/array triggers a Mongoose `CastError` (`500`) instead of `400`. | Null-check `activeStep.step` (`400`) and validate `typeof repoLink === "string"` and `description === undefined || typeof description === "string"` (`400`). | CONFIRMED |
| M6-04 | Medium | `backend/src/controllers/project.controller.js:88-109`, `backend/src/models/projectSubmission.model.js:3-30`, `frontend/src/pages/Project.jsx:18, 121-127` | `getProjectHistory` lacks pagination/limits and DB index, and returns `undefined` `stepName`/`stepType` on missing `step` | `ProjectSubmission.find({ user: userId }).populate("step").sort({ createdAt: -1 })` loads all records without `.limit()`/`skip()` pagination and has no `{ user: 1, createdAt: -1 }` index. If a referenced `LearningStep` is missing, `p.step?.title` / `p.step?.type` return `undefined`, leaving `Project.jsx:121-127` with a blank heading and `"Type: "`. Also `Project.jsx:18` lacks `?? []` fallback. | Add `{ user: 1, createdAt: -1 }` index on `projectSubmissionSchema`, add bounded pagination (`limit`/`page`) to `getProjectHistory`, provide fallback strings (`"Untitled Project"` / `"project"`), and use `res.data.data ?? []` in `Project.jsx`. | CONFIRMED |
| M6-05 | Medium | `frontend/src/pages/Project.jsx:15-24, 46, 57-61, 139, 145` | `Project.jsx` doesn't `await fetchHistory()`, lacks Retry on error, uses hardcoded `bg-white` in dark mode, and shows submit form even when active step is not a project | `submitProject:46` calls `fetchHistory()` without `await` (finishing `submitting` early). Line 57 shows no Retry button on load failure. Line 139 uses `bg-white` with `text-foreground/80`, making submitted descriptions unreadable (white text on white background) in dark mode. Line 145 lacks `!isNaN` date guard, and the submission form always renders even when the user has no active `project` step. | `await fetchHistory()`, add a Retry button on fetch failure, replace `bg-white` with `bg-background`, validate `submittedAt` dates, and fetch `/step/active` to disable/inform users when their current step is not a `project` step. | CONFIRMED |
| M6-06 | Low | `backend/src/services/project.service.js`, `backend/src/models/projectSubmission.model.js:22-25` | Empty dead file `project.service.js` and unused `approved` stub field | `backend/src/services/project.service.js` is `0` bytes while logic lives in `project.controller.js`. `approved: { type: Boolean, default: true }` is returned by `getProjectHistory` (`line 106`) but never rendered or mutated anywhere. | Remove or populate `project.service.js`, and either display/remove `approved`. | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- **Module 6 (Backend):**
  - `backend/src/models/projectSubmission.model.js`
  - `backend/src/controllers/project.controller.js`
  - `backend/src/routes/project.route.js`
  - `backend/src/services/project.service.js` (empty, 0 bytes)
- **Module 6 (Frontend):**
  - `frontend/src/pages/Project.jsx`
- **External files imported, called, or called by Module 6:**
  - `backend/src/models/userActiveStep.model.js`
  - `backend/src/models/userGoal.model.js`
  - `backend/src/models/learningStep.model.js`
  - `backend/src/controllers/step.controller.js`
  - `backend/src/controllers/goal.controller.js`
  - `backend/src/controllers/dashboard.controller.js`

### Files Skipped
- None in Module 6.

---

## Commands Run & Results

1. **Backend Module 6 syntax checks (`node --check`):**
   - Files: `projectSubmission.model.js`, `project.controller.js`, `project.route.js`, `project.service.js`
   - Result: **Passed** (exit code `0`)
2. **Frontend ESLint (`npm run lint` in `frontend/`):**
   - Result: **Passed** (`0` errors, `0` warnings)
3. **Frontend production build (`npm run build` in `frontend/`):**
   - Result: **Passed** (`vite build` succeeded in `7.18s`, `Project` chunk `3.13 kB`)

---

## Problems Affecting Other Modules
* **M6-02 (duplicate `ProjectSubmission` records):** Directly inflates `projectCount` in **Module 7 (Dashboard)** (`dashboard.controller.js:88-90` counts `ProjectSubmission.countDocuments({ user: userId })`).
* **M6-05 (`Project.jsx` not clarifying `/step` completion):** Users who submit a project on `/project` are not informed that they must still mark the `project` step completed on `/step` (**Module 4**) to unlock the next step and earn `200` EXP.
