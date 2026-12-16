import { Goal } from "../models/goal.model.js";

const PYTHON_API_URL = process.env.PYTHON_AI_API_URL || "https://resync-zq7l.onrender.com";

export const mentorAI = async (req, res) => {
  res.status(200).json({ message: "Legacy mentor route" });
};

// Helper function to proxy requests to Python backend
const proxyToPython = async (req, res, endpoint, method = "GET") => {
  try {
    const options = {
      method,
      headers: {
        "Content-Type": "application/json",
      },
    };

    if (method !== "GET" && req.body) {
      options.body = JSON.stringify(req.body);
    }

    const response = await fetch(`${PYTHON_API_URL}${endpoint}`, options);
    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json(data);
    }

    return res.status(200).json(data);
  } catch (error) {
    console.error(`[AI Proxy] Error connecting to Python backend at ${endpoint}:`, error);
    return res.status(502).json({ success: false, message: "AI Engine is currently unavailable." });
  }
};

const verifyRoadmapOwnership = async (userId, sessionId) => {
  if (!sessionId || typeof sessionId !== "string") return false;
  const ownedGoal = await Goal.findOne({
    createdBy: userId,
    roadmapId: sessionId
  }).select("_id");
  return Boolean(ownedGoal);
};

export const recommendRoadmap = async (req, res) => {
  req.body = { ...req.body, user_id: req.user._id.toString() };
  await proxyToPython(req, res, "/recommend", "POST");
};

export const getNextStep = async (req, res) => {
  req.body = { ...req.body, user_id: req.user._id.toString() };
  await proxyToPython(req, res, "/next-step", "POST");
};

export const getRoadmap = async (req, res) => {
  const { session_id } = req.params;
  if (!(await verifyRoadmapOwnership(req.user._id, session_id))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }
  await proxyToPython(req, res, `/roadmap/${encodeURIComponent(session_id)}`, "GET");
};

export const completeRoadmapStep = async (req, res) => {
  const { session_id } = req.params;
  if (!(await verifyRoadmapOwnership(req.user._id, session_id))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }
  await proxyToPython(req, res, `/roadmap/${encodeURIComponent(session_id)}/complete`, "POST");
};

export const getRoadmapProgress = async (req, res) => {
  const { session_id } = req.params;
  if (!(await verifyRoadmapOwnership(req.user._id, session_id))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }
  await proxyToPython(req, res, `/roadmap/${encodeURIComponent(session_id)}/progress`, "GET");
};

export const regenerateRoadmap = async (req, res) => {
  if (req.body?.session_id && !(await verifyRoadmapOwnership(req.user._id, req.body.session_id))) {
    return res.status(404).json({ success: false, message: "Roadmap not found" });
  }
  req.body = { ...req.body, user_id: req.user._id.toString() };
  await proxyToPython(req, res, "/roadmap/regenerate", "POST");
};
