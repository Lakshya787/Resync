import express from "express";
import {
  generateQuiz,
  checkQuizAnswer,
  saveResult,
  getHistory,
  analyzeWeaknesses,
  deleteQuizRecord
} from "../controllers/quizController.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import { aiRateLimiter } from "../middlewares/rateLimit.middleware.js";

const quizRouter = express.Router();

quizRouter.post("/generate", authMiddleware, aiRateLimiter, generateQuiz);
quizRouter.post("/check-answer", authMiddleware, checkQuizAnswer);
quizRouter.post("/result", authMiddleware, saveResult);
quizRouter.get("/history", authMiddleware, getHistory);
quizRouter.delete("/history/:id", authMiddleware, deleteQuizRecord);
quizRouter.get("/weaknesses", authMiddleware, aiRateLimiter, analyzeWeaknesses);

quizRouter.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date() });
});

export default quizRouter;
