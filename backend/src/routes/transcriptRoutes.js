import express from "express";
import { extractTranscript } from "../controllers/transcriptController.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import { aiRateLimiter } from "../middlewares/rateLimit.middleware.js";

const transcriptRouter = express.Router();

transcriptRouter.post("/", authMiddleware, aiRateLimiter, extractTranscript);

transcriptRouter.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date() });
});

export default transcriptRouter;
