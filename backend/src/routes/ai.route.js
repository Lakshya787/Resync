import express from "express";
import { 
  mentorAI, 
  recommendRoadmap, 
  getNextStep, 
  getRoadmap, 
  completeRoadmapStep, 
  getRoadmapProgress, 
  regenerateRoadmap 
} from "../controllers/ai.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";

const aiRouter = express.Router();

aiRouter.post("/mentor", authMiddleware, mentorAI);

// --- Python Addons (AI Engine) Routes ---
// It is recommended to keep authMiddleware to ensure only logged-in users hit the heavy AI endpoints
aiRouter.post("/recommend", authMiddleware, recommendRoadmap);
aiRouter.post("/next-step", authMiddleware, getNextStep);
aiRouter.get("/roadmap/:session_id", authMiddleware, getRoadmap);
aiRouter.post("/roadmap/:session_id/complete", authMiddleware, completeRoadmapStep);
aiRouter.get("/roadmap/:session_id/progress", authMiddleware, getRoadmapProgress);
aiRouter.post("/roadmap/regenerate", authMiddleware, regenerateRoadmap);

export default aiRouter;
