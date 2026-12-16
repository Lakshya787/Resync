import { Router } from "express";
import { updateProfile, changePassword } from "../controllers/user.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import { authRateLimiter } from "../middlewares/rateLimit.middleware.js";

const userRouter = Router();

userRouter.patch("/update-profile", authMiddleware, updateProfile);
userRouter.patch("/change-password", authRateLimiter, authMiddleware, changePassword);

export default userRouter;