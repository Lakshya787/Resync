import express from "express";
import { getObservability } from "../controllers/observability.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";

const observabilityRouter = express.Router();

observabilityRouter.get("/", authMiddleware, getObservability);

export default observabilityRouter;
