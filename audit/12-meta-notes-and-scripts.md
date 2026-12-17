# Audit Report — Module 12: Workspace Meta, Notes & Ad-hoc Test Scripts

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M12-01 | High | `test_cookie_requests.py:1-24`, `test_yta.py:1-27`, `scratch_test.js:1-16`, `test_api.js:1-21` | Unsafe ad-hoc scripts committed at repo root: print live session cookies, hit paid/live APIs, and fail when deps/files are absent | `test_cookie_requests.py:24` reads `backend/src/python/cookies.txt` and prints raw `Cookie` header credentials to stdout. `test_yta.py` uses those live cookies to query YouTube directly (risking IP/account blocks). `scratch_test.js` invokes `generateAI` against live Gemini API keys (failing at root unless `backend/.env` and `backend/node_modules` resolve). `test_api.js` fires live `POST` traffic at production `https://resync-zq7l.onrender.com/recommend` using uninstalled CJS `require('node-fetch')`. (Per audit rules, none of these scripts were executed.) | Remove these ad-hoc root scripts (or move sanitized mock tests under `backend/tests/`), never print `Cookie` headers or secrets in logs, and keep live paid/production endpoints out of standalone scratch scripts. | CONFIRMED |
| M12-02 | High | `information.txt:12-17, 108, 323, 348-352, 550-552`, `resource.txt:1`, `test_api.js:5`, `context.txt:101-116`, `README.md:104` | Sensitive operational notes, author/repo PII, external service spec, and references to formerly committed `.env` / `login.txt` tracked in git | `information.txt` exposes author name, GitHub repo URL, Vercel/Render URLs, and states that `.env` (MongoDB, JWT, Gemini, Cloudinary, Mailtrap, Brevo, Gmail secrets) and `frontend/login.txt` were previously committed/accessible in the repository. `resource.txt` exposes the external Python AI service URL and full unauthenticated OpenAPI surface. `context.txt` records internal security findings and uncleaned DB state. | Remove internal scratch/handoff notes (`information.txt`, `resource.txt`, `future.txt`, `context.txt`) from tracked source control (or move sanitized docs to `docs/`), verify git history with `git log` for old `.env`/`login.txt` commits, and rotate all keys if they ever entered git history. | CONFIRMED (notes tracked); SUSPECTED (prior secrets in `.git` commit history — check `git log`) |
| M12-03 | Medium | `.gitignore:1-136`, `backend/.gitignore:1-120`, `frontend/.gitignore:1-32`, `desktop/.gitignore:1-120` | Subproject `.gitignore` gaps for `.env.*`, Python `.venv`/`cookies.txt`, desktop installers, and tracked `.vscode/settings.json` | Root, `backend`, and `desktop` `.gitignore` files miss `.env.development`, `.env.staging`, and `.env.*.local`. `backend/.gitignore` omits `cookies.txt`, `transcript_*.txt`, `login.txt`, `*.pem`/`*.key`, `__pycache__/`, `*.pyc`, and `.venv/`/`venv/`. `desktop/.gitignore` omits `*.exe`, `*.msi`, `*.dmg`, `*.AppImage`, `*.blockmap`, and `release/`. Also `.vscode/settings.json` is tracked at root despite `frontend/.gitignore` ignoring `.vscode/*`. | Standardize `.env*` + `!.env.example` across root and subproject `.gitignore` files, add Python (`__pycache__/`, `*.pyc`, `.venv/`, `venv/`, `cookies.txt`, `transcript_*.txt`) and desktop build artifacts to subproject ignores, and decide whether `.vscode/settings.json` should remain shared or untracked. | CONFIRMED |
| M12-04 | Medium | `backend/README.md:1-45`, `frontend/README.md:1-16`, `README.md:34-104` | Severely outdated `backend/README.md`, untouched template `frontend/README.md`, and incomplete root `README.md` | `backend/README.md` documents nonexistent files (`ai.service.js`, `error.middleware.js`) and wrong/missing routes (`/auth/register`, `/auth/check`, `/goals`, `/steps`, `/projects`, omitting `/quiz/*`, `/transcript/*`, `/actions/*`, `/user/*`, `/goal/create`). `frontend/README.md` is still the stock Vite template README. Root `README.md` omits `desktop/`, `backend/src/python/`, Python setup (`requirements.txt`), Tailwind CSS, VideoStudy/Calendar/Desktop features, and `DESKTOP_APP_URL`. | Rewrite `backend/README.md` and `frontend/README.md` (or consolidate into root `README.md` with accurate tree, routes, `backend/requirements.txt`, `desktop/` instructions, and full env variable documentation). | CONFIRMED |
| M12-05 | Low | `module.txt:205-230`, `information.txt:26`, `.vscode/settings.json:1-3` | Stale inventory references (including removed root `package-lock.json`) and dead `.vscode` / scratch files | `module.txt` and `information.txt` still reference a root `package-lock.json` (which no longer exists on disk or in `git ls-files`), as well as deleted `backend/src/python/transcriptSource.py` and `desktop/preload.js`, and obsolete files (`mail.service.js`, `actionog.js`, `test.controller.js`, `login.txt`). `.vscode/settings.json` only suppresses `git.ignoreLimitWarning`. | Update or remove `module.txt` / `information.txt` once audits conclude, and confirm only `backend/`, `frontend/`, and `desktop/` retain `package-lock.json` files. | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- `.gitignore`
- `backend/.gitignore`
- `frontend/.gitignore`
- `desktop/.gitignore`
- `.vscode/settings.json`
- `README.md`
- `backend/README.md`
- `frontend/README.md`
- `context.txt`
- `future.txt`
- `information.txt`
- `resource.txt`
- `module.txt`
- `scratch_test.js`
- `test_api.js`
- `test_cookie_requests.py`
- `test_yta.py`

### Files Skipped / Not Present
- `package-lock.json` (repo root): Does not exist on disk or in `git ls-files` (confirmed stray root lockfile was previously removed; `backend/package-lock.json`, `frontend/package-lock.json`, and `desktop/package-lock.json` remain alongside their `package.json` files).
- `backend/.env`: Not present on disk (per `AUDIT_RULES.md` Rule 5, no secret values were accessed or printed).

---

## Commands Run & Results

1. **Git tracking and file status check (`git status -s`, `git ls-files`, `Get-ChildItem`):**
   - Verified root `package-lock.json` does not exist on disk or in git index.
   - Verified `backend/.env`, `cookies.txt`, and `frontend/login.txt` are not currently present or tracked at HEAD (only `.env.example` templates are tracked).
   - Verified `context.txt`, `future.txt`, `information.txt`, `resource.txt`, `scratch_test.js`, `test_api.js`, `test_cookie_requests.py`, and `test_yta.py` are tracked in git.
2. **Root test scripts execution:**
   - **Not run** (`scratch_test.js`, `test_api.js`, `test_cookie_requests.py`, `test_yta.py` skipped per `AUDIT_RULES.md` Rule 5 and user prompt).

---

## Problems That May Affect Other Modules

- **All Modules (Credentials & Git History Hygiene — `M12-02`):** Because `information.txt` documents that `.env` and `frontend/login.txt` were once committed/accessible, prior git commits should be checked (`git log`) and keys rotated if any credentials exist in history.
- **Modules 1, 8, 9, 11 (Documentation & Setup Accuracy — `M12-04`):** Outdated `README.md`, `backend/README.md`, and `frontend/README.md` omit Python `requirements.txt`, `DESKTOP_APP_URL`, and real Express routes, causing onboarding and deployment misconfiguration across backend, AI proxy, transcript extraction, and Electron builds.
