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
import { aiRateLimiter } from "../middlewares/rateLimit.middleware.js";

const aiRouter = express.Router();

aiRouter.post("/mentor", authMiddleware, aiRateLimiter, mentorAI);

// --- Python Addons (AI Engine) Routes ---
aiRouter.post("/recommend", authMiddleware, aiRateLimiter, recommendRoadmap);
aiRouter.post("/next-step", authMiddleware, aiRateLimiter, getNextStep);
aiRouter.get("/roadmap/:session_id", authMiddleware, aiRateLimiter, getRoadmap);
aiRouter.post("/roadmap/:session_id/complete", authMiddleware, aiRateLimiter, completeRoadmapStep);
aiRouter.get("/roadmap/:session_id/progress", authMiddleware, aiRateLimiter, getRoadmapProgress);
aiRouter.post("/roadmap/regenerate", authMiddleware, aiRateLimiter, regenerateRoadmap);

export default aiRouter;
