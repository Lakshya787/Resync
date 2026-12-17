# Resync Audit Prompts for Antigravity

For Gemini 4 Hydrogen, one module at a time

## How to use

1. Save your module breakdown as `MODULES.md` in the project root.
2. Save the rules below as `AUDIT_RULES.md` in the project root.
3. Start a **new chat** for each module, pick Gemini 4 Hydrogen with High or Extra thinking, and paste that module’s prompt.
4. Review the report before asking for any fixes.

Commit your code first, so you can undo any change.

## AUDIT\_RULES.md

```text
You are auditing the Resync project (React + Vite frontend, Node/Express + MongoDB backend, Python transcript scripts, Electron desktop). MODULES.md lists the files in each module.

RULES
1. Audit only. Do not edit source code. The only file you may create is the report.
2. Read every file in the module completely. Also open any file outside the module that it imports, calls, or is called by.
3. Trace each feature end to end: UI -> API call -> route -> middleware -> controller -> service -> model -> response -> UI.
4. Check: syntax and import errors, wrong names or paths, missing await, unhandled errors, null/undefined cases, frontend/backend mismatches (URL, method, body, response fields), validation, authorization, security, race conditions, date/timezone bugs, React hook and state bugs, loading and error states, dead code.
5. Run safe checks (install, lint, build, syntax check). Do not touch a real database, send real email, call paid APIs, or run the root test scripts without asking me. Never print secret values from .env or any file.
6. Report only problems you can point to in code. Label each CONFIRMED (you traced or reproduced it) or SUSPECTED (say how to verify it). Do not invent issues to fill the report.

REPORT: save to audit/<module-number>-<name>.md
- Table: ID, severity (Critical/High/Medium/Low), file:line, problem, how it happens, suggested fix, CONFIRMED/SUSPECTED
- Files fully read, files skipped and why
- Commands run and their results
- Problems that may affect other modules
```

## Module prompts

### 1. Core Platform and Server

```text
Follow @AUDIT_RULES.md. Audit Module 1 in @MODULES.md.
Focus: startup order (env, DB, server), middleware order, CORS and cookie settings, global error handler, upload limits, env variables used but undocumented, frontend API base URL, router setup, vercel.json rewrites, dependency and build errors.
```

### 2. Authentication and Accounts

```text
Follow @AUDIT_RULES.md. Audit Module 2 in @MODULES.md.
Focus: signup, verify, resend, login, logout, forgot and reset password, settings. Check token expiry and reuse, password hashing, JWT and cookie flags, CSRF coverage on every state-changing route, rate limits, account enumeration, sensitive fields in responses, route guards and redirect loops.
```

### 3. Goals and Onboarding

```text
Follow @AUDIT_RULES.md. Audit Module 3 in @MODULES.md.
Focus: create, select, pause and delete goals. Check that users can only change their own goals, duplicate submits, orphaned steps or actions after delete, more than one active goal, and onboarding for new versus returning users.
```

### 4. Learning Steps and Roadmaps

```text
Follow @AUDIT_RULES.md. Audit Module 4 in @MODULES.md.
Focus: step generation, handling of bad or empty AI output, duplicate generation, active step state, completing a step twice or out of order, ownership checks, roadmap rendering with missing data.
```

### 5. Daily Actions and Calendar

```text
Follow @AUDIT_RULES.md. Audit Module 5 in @MODULES.md.
Focus: timer start/stop (double start, refresh, closed tab, two devices), negative or fake durations, completing twice, timezone handling (test IST around midnight), calendar month edges, interval cleanup in React.
```

### 6. Projects and Submissions

```text
Follow @AUDIT_RULES.md. Audit Module 6 in @MODULES.md.
Focus: input and URL validation, XSS from submitted content, ownership checks, duplicate submissions, history ordering and pagination.
```

### 7. Dashboard, Gamification and Skills

```text
Follow @AUDIT_RULES.md. Audit Module 7 in @MODULES.md.
Focus: EXP and level math at boundaries, EXP awarded twice, concurrent updates, streak reset and timezone logic, dashboard queries for new users with no data, slow or repeated queries.
```

### 8. AI Engine and Gemini Proxy

```text
Follow @AUDIT_RULES.md. Audit Module 8 in @MODULES.md.
Focus: API key exposure, routes usable without login, rate limits and cost abuse, prompt injection, timeouts and retries, invalid JSON from the model, external Python service being down, sensitive data in AI logs. Check that the configured model names are still supported.
```

### 9. Video Transcripts and Quizzes

```text
Follow @AUDIT_RULES.md. Audit Module 9 in @MODULES.md.
Focus: command injection when Node starts Python, video ID validation, missing or disabled transcripts, long videos, process timeouts, stdout/JSON parsing, watched-window boundaries, quiz answers visible to the client, fake scores, history ownership.
```

### 10. Public Pages and Shared UI

```text
Follow @AUDIT_RULES.md. Audit Module 10 in @MODULES.md.
Focus: broken links and asset paths, missing or wrong props, mobile layout, keyboard and screen reader access, Lottie loading failures, unused assets.
```

### 11. Desktop (Electron)

```text
Follow @AUDIT_RULES.md. Audit Module 11 in @MODULES.md.
Focus: contextIsolation, nodeIntegration, sandbox, what preload exposes, IPC validation, navigation and new-window limits, offline and load failure screens, window controls, login cookies, packaging config.
```

### 12. Meta, Notes and Test Scripts

```text
Follow @AUDIT_RULES.md. Audit Module 12 in @MODULES.md.
Focus: secrets or personal data in notes and scripts (report location only), .gitignore gaps, stray package-lock.json, outdated README, scripts that are unsafe to run. Do not run them.
```

## After all modules

### Cross-module check

```text
Follow @AUDIT_RULES.md. Read all reports in audit/. Check the full journey: register -> verify -> login -> onboarding -> goal -> steps -> actions -> project -> quiz -> dashboard. Find bugs between modules, remove duplicates, recheck SUSPECTED items, and save audit/FINAL.md sorted by severity.
```

### Fix prompt

```text
From audit/FINAL.md, fix only issue [ID]. Show me the plan first. Make the smallest change, do not refactor unrelated code, then run lint and build and tell me how to test it.
```

Suggested order: 2, 1, 8, 9, then the rest. No AI review finds every error, so also test the main flows yourself.
