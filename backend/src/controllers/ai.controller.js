import { Goal } from "../models/goal.model.js";

const PYTHON_PROXY_TIMEOUT_MS = 15000;

const getPythonApiUrl = () =>
  (process.env.PYTHON_AI_API_URL || "https://resync-zq7l.onrender.com")
    .trim()
    .replace(/\/+$/, "");

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const mentorAI = async (req, res) => {
  res.status(200).json({ message: "Legacy mentor route" });
};

// Helper function to proxy requests to Python backend
const proxyToPython = async (req, res, endpoint, method = "GET", bodyPayload = undefined) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PYTHON_PROXY_TIMEOUT_MS);

  try {
    const options = {
      method,
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
    };

    if (method !== "GET" && bodyPayload !== undefined) {
      options.body = JSON.stringify(bodyPayload);
    }

    const response = await fetch(`${getPythonApiUrl()}${endpoint}`, options);
    const rawText = await response.text();

    let data = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      console.error(`[AI Proxy] Upstream HTTP ${response.status} at ${endpoint}`);
      if (response.status >= 400 && response.status < 500) {
        const safeMessage =
          response.status === 429
            ? "AI Engine rate limit exceeded. Please try again later."
            : response.status === 404
              ? "Requested AI resource was not found."
              : "AI Engine could not process this request.";
        return res.status(response.status).json({
          success: false,
          message: safeMessage,
        });
      }
      return res.status(502).json({
        success: false,
        message: "AI Engine is currently unavailable.",
      });
    }

    if (!data || typeof data !== "object") {
      return res.status(502).json({
        success: false,
        message: "AI Engine returned an invalid response.",
      });
    }

    return res.status(200).json(data);
  } catch (error) {
    if (error?.name === "AbortError") {
      console.error(`[AI Proxy] Timeout connecting to Python backend at ${endpoint}`);
      return res.status(504).json({
        success: false,
        message: "AI Engine request timed out.",
      });
    }
    console.error(`[AI Proxy] Error connecting to Python backend at ${endpoint}:`, error.message);
    return res.status(502).json({ success: false, message: "AI Engine is currently unavailable." });
  } finally {
    clearTimeout(timeoutId);
  }
};

const verifyRoadmapOwnership = async (userId, sessionId) => {
  if (!sessionId || typeof sessionId !== "string" || !sessionId.trim()) return false;
  const ownedGoal = await Goal.findOne({
    createdBy: userId,
    roadmapId: sessionId.trim()
  }).select("_id");
  return Boolean(ownedGoal);
};

export const recommendRoadmap = async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ success: false, message: "Request body must be a JSON object" });
  }

  const rawGoal = req.body.goal;
  if (typeof rawGoal !== "string" || rawGoal.trim().length < 2 || rawGoal.trim().length > 200) {
    return res.status(400).json({
      success: false,
      message: "Goal must be between 2 and 200 characters",
    });
  }

  const payload = {
    goal: rawGoal.trim(),
    user_id: req.user._id.toString(),
  };

  if (req.body.max_videos !== undefined) {
    const parsedMax = Number(req.body.max_videos);
    if (!Number.isInteger(parsedMax) || parsedMax < 1 || parsedMax > 10) {
      return res.status(400).json({
        success: false,
        message: "max_videos must be an integer between 1 and 10",
      });
    }
    payload.max_videos = parsedMax;
  }

  await proxyToPython(req, res, "/recommend", "POST", payload);
};

export const getNextStep = async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ success: false, message: "Request body must be a JSON object" });
  }

  const { session_id, ...rest } = req.body;
  if (typeof session_id !== "string" || !session_id.trim()) {
    return res.status(400).json({ success: false, message: "session_id is required" });
  }

  const trimmedSessionId = session_id.trim();
  if (!(await verifyRoadmapOwnership(req.user._id, trimmedSessionId))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }

  const payload = {
    ...rest,
    session_id: trimmedSessionId,
    user_id: req.user._id.toString(),
  };

  await proxyToPython(req, res, "/next-step", "POST", payload);
};

export const getRoadmap = async (req, res) => {
  const { session_id } = req.params;
  if (!(await verifyRoadmapOwnership(req.user._id, session_id))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }
  await proxyToPython(req, res, `/roadmap/${encodeURIComponent(session_id.trim())}`, "GET");
};

export const completeRoadmapStep = async (req, res) => {
  const { session_id } = req.params;
  if (!(await verifyRoadmapOwnership(req.user._id, session_id))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }
  if (req.body !== undefined && !isPlainObject(req.body)) {
    return res.status(400).json({ success: false, message: "Request body must be a JSON object" });
  }

  const payload = {
    ...(isPlainObject(req.body) ? req.body : {}),
    user_id: req.user._id.toString(),
  };

  await proxyToPython(req, res, `/roadmap/${encodeURIComponent(session_id.trim())}/complete`, "POST", payload);
};

export const getRoadmapProgress = async (req, res) => {
  const { session_id } = req.params;
  if (!(await verifyRoadmapOwnership(req.user._id, session_id))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }
  await proxyToPython(req, res, `/roadmap/${encodeURIComponent(session_id.trim())}/progress`, "GET");
};

export const regenerateRoadmap = async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ success: false, message: "Request body must be a JSON object" });
  }

  const { session_id, ...rest } = req.body;
  if (typeof session_id !== "string" || !session_id.trim()) {
    return res.status(400).json({ success: false, message: "session_id is required" });
  }

  const trimmedSessionId = session_id.trim();
  if (!(await verifyRoadmapOwnership(req.user._id, trimmedSessionId))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }

  const payload = {
    ...rest,
    session_id: trimmedSessionId,
    user_id: req.user._id.toString(),
  };

  await proxyToPython(req, res, "/roadmap/regenerate", "POST", payload);
};
