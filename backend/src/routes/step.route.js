import express from "express";
import {
  getActiveStep,
  completeStep,
  getStepHistory,
  createStep
} from "../controllers/step.controller.js";

import { authMiddleware } from "../middlewares/auth.middleware.js";
import { aiRateLimiter } from "../middlewares/rateLimit.middleware.js";

const stepRouter = express.Router();

stepRouter.get("/active", authMiddleware, getActiveStep);
stepRouter.post("/create", authMiddleware, aiRateLimiter, createStep);
stepRouter.post("/complete", authMiddleware, aiRateLimiter, completeStep);
stepRouter.get("/history", authMiddleware, getStepHistory);

export default stepRouter;