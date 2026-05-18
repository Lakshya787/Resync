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

export const recommendRoadmap = async (req, res) => {
  // Pass the user ID from the auth token if available
  if (req.user && req.user._id && !req.body.user_id) {
    req.body.user_id = req.user._id.toString();
  }
  await proxyToPython(req, res, "/recommend", "POST");
};

export const getNextStep = async (req, res) => {
  if (req.user && req.user._id && !req.body.user_id) {
    req.body.user_id = req.user._id.toString();
  }
  await proxyToPython(req, res, "/next-step", "POST");
};

export const getRoadmap = async (req, res) => {
  const { session_id } = req.params;
  await proxyToPython(req, res, `/roadmap/${session_id}`, "GET");
};

export const completeRoadmapStep = async (req, res) => {
  const { session_id } = req.params;
  await proxyToPython(req, res, `/roadmap/${session_id}/complete`, "POST");
};

export const getRoadmapProgress = async (req, res) => {
  const { session_id } = req.params;
  await proxyToPython(req, res, `/roadmap/${session_id}/progress`, "GET");
};

export const regenerateRoadmap = async (req, res) => {
  await proxyToPython(req, res, "/roadmap/regenerate", "POST");
};
