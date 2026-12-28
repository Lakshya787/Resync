import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
import { canonicalYoutubeUrl, extractYoutubeVideoId } from "../utils/youtube.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROCESS_TIMEOUT_MS = 45000;
const SIGKILL_GRACE_MS = 2000;
const MAX_STDOUT_BYTES = 2 * 1024 * 1024;
const MAX_STDERR_BYTES = 256 * 1024;

const CODE_TO_STATUS = {
  INVALID_INPUT: 400,
  DISABLED: 404,
  UNAVAILABLE: 404,
  EMPTY_WINDOW: 404,
  NOT_FOUND: 404,
  WINDOW_UNAVAILABLE: 422,
  IP_BLOCKED: 503,
  INTERNAL_ERROR: 500,
};

const parseTimeParam = (value) => {
  if (value === undefined || value === null || value === "") {
    return { provided: false, value: null };
  }
  if (typeof value !== "number" && typeof value !== "string") {
    return { provided: true, valid: false };
  }
  const str = String(value).trim();
  if (!str || str.length > 20 || str.startsWith("-")) {
    return { provided: true, valid: false };
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) {
    return { provided: true, valid: false };
  }
  return { provided: true, valid: true, value: num };
};

export const extractTranscript = async (req, res) => {
  try {
    const { url, startTime, endTime } = req.body || {};

    if (typeof url !== "string" || !url.trim()) {
      return res.status(400).json({ success: false, message: "Valid YouTube URL is required" });
    }

    const videoId = extractYoutubeVideoId(url);
    if (!videoId) {
      return res.status(400).json({ success: false, message: "Invalid YouTube URL or video ID" });
    }

    const parsedStart = parseTimeParam(startTime);
    if (parsedStart.provided && !parsedStart.valid) {
      return res.status(400).json({ success: false, message: "startTime must be a finite non-negative number" });
    }

    const parsedEnd = parseTimeParam(endTime);
    if (parsedEnd.provided && !parsedEnd.valid) {
      return res.status(400).json({ success: false, message: "endTime must be a finite non-negative number" });
    }

    const startVal = parsedStart.provided ? parsedStart.value : null;
    const endVal = parsedEnd.provided ? parsedEnd.value : null;
    if (endVal !== null && endVal <= (startVal ?? 0)) {
      return res.status(400).json({ success: false, message: "endTime must be greater than startTime" });
    }

    const canonicalUrl = canonicalYoutubeUrl(videoId);
    const scriptPath = path.join(__dirname, "../python/transcriptDynamic.py");
    const pythonCmd = process.platform === "win32" ? "python" : "python3";

    const args = [scriptPath, "--json"];
    if (startVal !== null) {
      args.push("--start-time", String(startVal));
    }
    if (endVal !== null) {
      args.push("--end-time", String(endVal));
    }
    args.push("--", canonicalUrl);

    const python = spawn(pythonCmd, args, {
      env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
      windowsHide: true,
    });

    let stdoutBytes = 0;
    let stderrBytes = 0;
    const stdoutChunks = [];
    const stderrChunks = [];
    let isFinished = false;
    let killEscalationTimer = null;

    const killWithEscalation = () => {
      try {
        python.kill("SIGTERM");
      } catch {
        return;
      }
      killEscalationTimer = setTimeout(() => {
        try {
          if (!python.killed) {
            python.kill("SIGKILL");
          }
        } catch {
          // ignore already-exited process
        }
      }, SIGKILL_GRACE_MS);
      if (killEscalationTimer.unref) {
        killEscalationTimer.unref();
      }
    };

    const timeoutId = setTimeout(() => {
      if (!isFinished) {
        isFinished = true;
        killWithEscalation();
        return res.status(504).json({
          success: false,
          message: "Request timed out after 45 seconds",
        });
      }
    }, PROCESS_TIMEOUT_MS);

    python.stdout.on("data", (chunk) => {
      if (isFinished) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      stdoutBytes += buf.length;
      if (stdoutBytes > MAX_STDOUT_BYTES) {
        isFinished = true;
        clearTimeout(timeoutId);
        killWithEscalation();
        return res.status(413).json({
          success: false,
          message: "Transcript exceeds maximum supported size",
        });
      }
      stdoutChunks.push(buf);
    });

    python.stderr.on("data", (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (stderrBytes < MAX_STDERR_BYTES) {
        const remaining = MAX_STDERR_BYTES - stderrBytes;
        stderrChunks.push(buf.subarray(0, remaining));
        stderrBytes += Math.min(buf.length, remaining);
      }
    });

    python.on("error", (error) => {
      if (!isFinished) {
        isFinished = true;
        clearTimeout(timeoutId);
        if (killEscalationTimer) clearTimeout(killEscalationTimer);
        console.error("[transcriptController] Spawn error:", error.message);
        return res.status(500).json({
          success: false,
          message: "Failed to start transcript process",
        });
      }
    });

    python.on("close", (code) => {
      if (killEscalationTimer) clearTimeout(killEscalationTimer);
      if (isFinished) return;
      isFinished = true;
      clearTimeout(timeoutId);

      const stderrText = Buffer.concat(stderrChunks).toString("utf8").trim();
      if (stderrText) {
        console.log("[transcriptDynamic.py]", stderrText);
      }

      const stdoutText = Buffer.concat(stdoutChunks).toString("utf8").trim();
      if (!stdoutText) {
        console.error(`[transcriptController] Empty stdout (exit code ${code})`);
        return res.status(500).json({
          success: false,
          message: "Failed to fetch transcript",
        });
      }

      // Use last non-empty line in case a dependency wrote a warning line to stdout
      const lines = stdoutText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const lastLine = lines[lines.length - 1];

      let result;
      try {
        result = JSON.parse(lastLine);
      } catch {
        console.error(`[transcriptController] Non-JSON stdout (exit code ${code})`);
        return res.status(500).json({
          success: false,
          message: "Failed to parse transcript response",
        });
      }

      if (result.error) {
        const httpStatus = CODE_TO_STATUS[result.code] || 404;
        const clientMessage =
          httpStatus >= 500 && result.code !== "IP_BLOCKED"
            ? "Failed to extract transcript"
            : result.error;
        return res.status(httpStatus).json({
          success: false,
          code: result.code || undefined,
          message: clientMessage,
        });
      }

      if (code !== 0 || typeof result.transcript !== "string" || !result.transcript.trim()) {
        return res.status(404).json({
          success: false,
          message: "Transcript is empty",
        });
      }

      const responsePayload = {
        success: true,
        transcript: result.transcript,
        videoId: result.videoId || videoId,
        wordCount: result.wordCount,
        source: result.source,
      };

      if (result.startTime !== undefined) responsePayload.startTime = result.startTime;
      if (result.endTime !== undefined) responsePayload.endTime = result.endTime;

      return res.status(200).json(responsePayload);
    });
  } catch (error) {
    console.error("[transcriptController] Unexpected error:", error.message);
    return res.status(500).json({ success: false, message: "Server error — failed to extract transcript" });
  }
};
