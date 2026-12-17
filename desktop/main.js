import { app, BrowserWindow, Menu, ipcMain, session, shell } from "electron";
import { fileURLToPath } from "node:url";

const DEFAULT_APP_URL = "https://resync-liard.vercel.app/?platform=desktop";

const isLocalDevHost = (hostname) =>
  hostname === "localhost" || hostname === "127.0.0.1";

export const resolveAppUrl = (rawUrl) => {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return DEFAULT_APP_URL;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    if (parsed.protocol === "http:" && isLocalDevHost(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {
    // Fall back to default hosted URL
  }
  return DEFAULT_APP_URL;
};

export const isSafeExternalUrl = (rawUrl) => {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const buildOfflinePageUrl = (appUrl, errorDescription = "Unable to connect") => {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Resync - Connection Error</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #111827; color: #f9fafb; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 420px; width: 100%; border: 2px solid #374151; border-radius: 12px; padding: 32px; text-align: center; background: #1f2937; }
    h1 { font-size: 20px; margin: 0 0 12px; text-transform: uppercase; letter-spacing: 0.04em; color: #f87171; }
    p { font-size: 14px; color: #d1d5db; margin: 0 0 24px; line-height: 1.5; }
    button { background: #3b82f6; color: #ffffff; border: 0; border-radius: 8px; padding: 12px 24px; font-weight: 700; font-size: 14px; text-transform: uppercase; cursor: pointer; }
    button:hover { background: #2563eb; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Connection Unavailable</h1>
    <p>Resync could not reach the server (${escapeHtml(errorDescription)}). Check your internet connection and try again.</p>
    <button id="retry-btn" type="button">Retry</button>
  </div>
  <script>
    document.getElementById("retry-btn").addEventListener("click", function () {
      window.location.replace(${JSON.stringify(appUrl).replace(/</g, "\\u003c")});
    });
  </script>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
};

const APP_URL = resolveAppUrl(process.env.DESKTOP_APP_URL);
const ALLOWED_APP_ORIGIN = new URL(APP_URL).origin;
const PRELOAD_PATH = fileURLToPath(new URL("./preload.cjs", import.meta.url));
const ICON_PATH = fileURLToPath(new URL("./assets/Icon.png", import.meta.url));

let win = null;

export const isAuthorizedIpcSender = (event, targetWindow, allowedOrigin = ALLOWED_APP_ORIGIN) => {
  if (!targetWindow || targetWindow.isDestroyed()) return false;
  if (!event || !event.sender) return false;
  if (BrowserWindow.fromWebContents(event.sender) !== targetWindow) return false;

  const senderUrl = event.senderFrame?.url || event.sender.getURL?.() || "";
  try {
    return new URL(senderUrl).origin === allowedOrigin;
  } catch {
    return false;
  }
};

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    frame: true,
    icon: ICON_PATH,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      preload: PRELOAD_PATH,
    },
  });

  win.on("closed", () => {
    win = null;
  });

  win.webContents.on("will-navigate", (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.origin === ALLOWED_APP_ORIGIN) {
        return;
      }
      event.preventDefault();
      if (parsed.protocol === "https:") {
        shell.openExternal(parsed.toString()).catch(() => {});
      }
    } catch {
      event.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: "deny" };
  });

  win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || !win || win.isDestroyed()) return;
    win.loadURL(buildOfflinePageUrl(APP_URL, errorDescription || `Error ${errorCode}`)).catch(() => {});
  });

  win.webContents.on("render-process-gone", (_event, details) => {
    if (!win || win.isDestroyed()) return;
    win.loadURL(buildOfflinePageUrl(APP_URL, details?.reason || "Renderer exited")).catch(() => {});
  });

  win.loadURL(APP_URL).catch(() => {});
  Menu.setApplicationMenu(null);
}

ipcMain.on("minimize", (event) => {
  if (!isAuthorizedIpcSender(event, win)) return;
  win.minimize();
});

ipcMain.on("maximize", (event) => {
  if (!isAuthorizedIpcSender(event, win)) return;
  win.isMaximized() ? win.unmaximize() : win.maximize();
});

ipcMain.on("close", (event) => {
  if (!isAuthorizedIpcSender(event, win)) return;
  win.close();
});

app.whenReady().then(() => {
  if (session?.defaultSession) {
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });
    session.defaultSession.setPermissionCheckHandler(() => false);
  }
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});