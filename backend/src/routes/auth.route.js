import { Router } from "express";
import {
  forgotPassword,
  getMe,
  login,
  logout,
  resendVerification,
  resetPassword,
  signup,
  verifyEmail
} from "../controllers/auth.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import { authRateLimiter } from "../middlewares/rateLimit.middleware.js";

const authRouter = Router();

authRouter.post("/signup", authRateLimiter, signup);
authRouter.post("/login", authRateLimiter, login);
authRouter.post("/logout", logout);
authRouter.post("/verify-email", authRateLimiter, verifyEmail);
authRouter.post("/resend-verification", authRateLimiter, resendVerification);
authRouter.post("/forgot-password", authRateLimiter, forgotPassword);
authRouter.post("/reset-password", authRateLimiter, resetPassword);
authRouter.get("/me", authMiddleware, getMe);

export default authRouter;

