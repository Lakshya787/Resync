# Audit Report — Module 11: Desktop Application (Electron)

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M11-01 | Critical | `desktop/main.js:11-15`, `desktop/preload.js:1-8`, `desktop/package.json:5` | Broken preload path on Windows (`/C:/...`) and ESM `import` incompatible with Electron's default sandboxed preload | `desktop/main.js:13` passes `new URL('./preload.js', import.meta.url).pathname` instead of `fileURLToPath(...)`, producing `/C:/Users/.../desktop/preload.js` on Windows. Additionally, `desktop/package.json:5` sets `"type": "module"`, so `desktop/preload.js` uses ESM `import`, while `desktop/main.js` omits `sandbox` (Electron 20+ defaults `sandbox: true`), where sandboxed preloads require CommonJS (`preload.cjs` with `require("electron")`) and fail to parse ESM `import`. | Use `fileURLToPath(new URL("./preload.cjs", import.meta.url))` in `desktop/main.js`, explicitly set `sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true`, and convert `preload.js` to CommonJS `preload.cjs` (`const { contextBridge, ipcRenderer } = require("electron")`). | CONFIRMED |
| M11-02 | High | `desktop/main.js:5-19, 31` | No `will-navigate`, `setWindowOpenHandler`, or `setPermissionRequestHandler` restrictions on hosted web window | `BrowserWindow` loads `https://resync-liard.vercel.app/?platform=desktop` without blocking `will-navigate` to untrusted origins or setting `setWindowOpenHandler`. Clicking external links (e.g., `VideoViewer`'s `Open in YouTube`) navigates the app window or spawns new unrestricted `BrowserWindow` instances with `electronAPI` exposed. Media/geolocation/notification permissions are also left at default Electron session handling. | Intercept `will-navigate` to allow only the configured app origin; set `webContents.setWindowOpenHandler` to deny in-app popups and open strictly allowlisted `https:` external URLs via `shell.openExternal`; deny unwanted permissions via `session.defaultSession.setPermissionRequestHandler`. | CONFIRMED |
| M11-03 | High | `desktop/main.js:9-10, 22-28`, `desktop/preload.js:4-8`, `frontend/src` | Frameless window removes OS titlebar/drag controls while the web frontend never calls `window.electronAPI` | `desktop/main.js:9-10` sets `frame: false, titleBarStyle: "hidden"`, removing native minimize/maximize/close buttons and window dragging. A search across `frontend/src` confirms zero references to `window.electronAPI` or `platform=desktop`, trapping desktop users in a frameless window with no close/minimize/maximize or drag bar (`Sidebar.jsx:126` also redirects via `window.location.href = "/login"`, dropping `?platform=desktop`). | Either restore `frame: true` (standard native OS chrome) or implement a desktop custom titlebar (`-webkit-app-region: drag`) in the frontend gated on `Boolean(window.electronAPI)` rather than query params. | CONFIRMED |
| M11-04 | High | `desktop/main.js:17-19` | No `did-fail-load`, offline fallback UI, or `render-process-gone` recovery | `win.loadURL("https://resync-liard.vercel.app/?platform=desktop")` attaches no error or crash listeners. When offline, DNS fails, or Vercel/network errors occur, the frameless window renders a blank white/empty screen with no offline message or retry button. Also hardcodes `https://resync-liard.vercel.app` instead of supporting env/config override. | Listen to `did-fail-load` (ignoring `-3` `ERR_ABORTED` subresource cancellations) and `render-process-gone` to display a clean local HTML offline/error screen with a Retry button; allow `DESKTOP_APP_URL` override validated to `https:` (or `http://localhost` in dev). | CONFIRMED |
| M11-05 | High | `desktop/main.js:22-28` | Unchecked `win` null/destroyed state and missing IPC sender validation (`event.senderFrame`) | `ipcMain.on("minimize" | "maximize" | "close")` directly calls `win.minimize()` / `win.maximize()` / `win.close()` without validating `event.senderFrame` origin or checking `win && !win.isDestroyed()` (crashing the main process if invoked on a destroyed/null window or triggered from a navigated third-party frame). | Guard all IPC handlers with origin verification (`new URL(event.senderFrame?.url).origin === ALLOWED_ORIGIN`), confirm `BrowserWindow.fromWebContents(event.sender) === win`, and check `!win.isDestroyed()`. | CONFIRMED |
| M11-06 | Medium | `desktop/main.js:3, 5-19, 31` | Missing lifecycle handlers (`window-all-closed`, `activate`, `closed` cleanup, single-instance lock) and unused `Icon.png` | `win` is never reset to `null` on `win.on("closed")`, no `app.requestSingleInstanceLock()` prevents duplicate app instances, `window-all-closed` / `activate` are omitted (breaking standard macOS reopen/quit conventions), `app.setAppUserModelId("com.resync.desktop")` is missing on Windows, and `desktop/assets/Icon.png` is unused (`BrowserWindow` omits `icon: ...`). | Add `app.requestSingleInstanceLock()`, `app.setAppUserModelId("com.resync.desktop")`, `win.on("closed", () => { win = null; })`, `window-all-closed` / `activate` handlers, and pass `icon` to `BrowserWindow`. | CONFIRMED |
| M11-07 | Medium | `desktop/main.js:17`, `frontend/vercel.json:4-5`, `backend/src/utils/generateTokenAndSetCookie.js:4-27` | Desktop login cookie persistence depends on un-updated `vercel.json` proxy rewrite and lacks explicit session cookie/TLS checks | `desktop/main.js` loads `https://resync-liard.vercel.app`, where `vercel.json:5` still points `/api/:path*` to placeholder `https://resync-backend.onrender.com`. Unless `vercel.json` points to the live backend (keeping auth cookies first-party in Electron's persistent `Session`), cross-site `SameSite=None` cookies are subject to Chromium third-party cookie restrictions and `window.location.href = "/login"` in `Sidebar.jsx:126` drops `?platform=desktop`. | Update `frontend/vercel.json` `/api/:path*` destination to the live backend so cookies remain first-party inside Electron's persistent session, and detect Electron via `preload` (`window.electronAPI`) instead of URL query strings. | CONFIRMED (vercel.json mismatch); SUSPECTED (live Render deployment URL) |
| M11-08 | Medium | `desktop/package.json:1-26`, `desktop/.gitignore` | Missing `electron-builder` `"files"` filter, missing macOS/Linux targets, missing `desktop/node_modules`, and incomplete `.gitignore` for build outputs | `desktop/package.json` omits `build.files` (packaging extraneous dev/meta files into ASAR), omits `mac`/`linux` targets (`desktop/assets/Icon.png` unused), and `desktop/node_modules` is not installed locally (`electron` / `electron-builder` unavailable to run/package). Also `desktop/.gitignore` misses `*.exe`, `*.dmg`, `*.AppImage`, and `release/` build artifacts if built locally. | Add `"files": ["main.js", "preload.cjs", "assets/**"]` and explicit `directories.output` in `desktop/package.json`, add `release/` / `*.exe` / `*.blockmap` to `desktop/.gitignore`, and install dependencies (`npm install` in `desktop/`) before packaging. | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- `desktop/.gitignore`
- `desktop/package.json`
- `desktop/main.js`
- `desktop/preload.js`
- `desktop/assets/icon.ico` & `desktop/assets/Icon.png` (verified presence, sizes, and PNG/ICO magic bytes via Node)
- **External files related to Module 11:**
  - `backend/src/utils/generateTokenAndSetCookie.js`
  - `frontend/vercel.json`

### Files Skipped
- `desktop/package-lock.json` (`4,896` lines; read lines `1-30` to verify `lockfileVersion: 3`, `electron: ^41.1.0`, and `electron-builder: ^26.8.1`; remainder skipped as generated npm lockfile).

---

## Commands Run & Results

1. **Desktop file inventory & `node_modules` check:**
   - Verified `desktop/node_modules` does not exist (`False`); verified all 7 tracked/asset files in `desktop/`.
2. **Frontend `electronAPI` / `platform=desktop` search (`Select-String` across `backend/src`, `frontend/src`):**
   - Result: **0 matches** (`frontend` has zero integration with `window.electronAPI` or `platform=desktop`).
3. **Syntax & Windows preload path checks (`node --check`, `node -e`):**
   - `node --check desktop/main.js`: **Passed** (exit code `0`)
   - `node --check desktop/preload.js`: **Passed** (exit code `0`)
   - `new URL('./desktop/preload.js', pathToFileURL(...)).pathname`: outputted `/C:/Users/LENOVO/OneDrive/Desktop/updates/Resync/Resync/desktop/preload.js` (confirms leading slash Windows path defect).
4. **`desktop/package.json` JSON parse & icon asset header verification (`node -e`):**
   - `desktop/package.json`: Valid JSON (`resync-desktop`, `1.0.0`, `type: module`, `build.appId: com.resync.desktop`).
   - `desktop/assets/Icon.png` (`PNG magic valid: true`) and `desktop/assets/icon.ico` (`ICO magic valid: true`).

---

## Problems That May Affect Other Modules

- **Module 1 (`frontend/vercel.json`):** Placeholder `/api/:path*` rewrite target (`https://resync-backend.onrender.com`) directly affects Electron login cookie persistence (`M11-07`).
- **Module 2 (`Sidebar.jsx:126` & auth redirects):** Full-page `window.location.href = "/login"` strips `?platform=desktop`, reinforcing why desktop detection must use `preload` (`window.electronAPI`) rather than URL query parameters (`M11-03`, `M11-07`).
- **Module 9 (`VideoViewer.jsx:48` `target="_blank"` external links) & Module 10 (`Footer.jsx`):** Any external link or popup opened in Electron bypasses OS browser delegation unless `will-navigate` and `setWindowOpenHandler` are enforced (`M11-02`).
