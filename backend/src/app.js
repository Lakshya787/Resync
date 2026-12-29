import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { csrfProtection } from "./middlewares/csrf.middleware.js";
import { getAllowedOrigins } from "./utils/origins.js";
import { ApiError } from "./utils/ApiError.js";

const app = express();

// Trust first reverse proxy (Render / Vercel) for accurate IP rate limiting and protocol detection
app.set("trust proxy", 1);

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || getAllowedOrigins().includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("CORS not allowed"));
  },
  credentials: true
}));

// Middlewares
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());
app.use(csrfProtection());

// Routes
import authRouter from "./routes/auth.route.js";
import goalRouter from "./routes/goal.route.js";
import stepRouter from "./routes/step.route.js";
import projectRouter from "./routes/project.route.js";
import dashboardRouter from "./routes/dashboard.route.js";
import actionRouter from "./routes/action.route.js";
import userRouter from "./routes/user.route.js";
import transcriptRouter from "./routes/transcriptRoutes.js";
import quizRouter from "./routes/quizRoutes.js";
import observabilityRouter from "./routes/observability.route.js";

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/goal", goalRouter);
app.use("/api/v1/step", stepRouter);
app.use("/api/v1/project", projectRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/actions", actionRouter);
app.use("/api/v1/user", userRouter);
app.use("/api/v1/transcript", transcriptRouter);
app.use("/api/v1/quiz", quizRouter);
app.use("/api/v1/observability", observabilityRouter);

app.use((req, res) => {
  return res.status(404).json({ success: false, message: "Route not found" });
});

app.use((err, req, res, next) => {
  if (err?.message === "CORS not allowed") {
    return res.status(403).json({ success: false, message: "CORS not allowed" });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Invalid JSON payload" });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Request payload too large" });
  }
  if (err?.name === "MulterError") {
    return res.status(400).json({ success: false, message: err.message });
  }
  if (err instanceof ApiError || (typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 500)) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message || "Request failed",
      ...(Array.isArray(err.errors) && err.errors.length > 0 ? { errors: err.errors } : {}),
    });
  }
  console.error("Unhandled Express error:", err);
  return res.status(500).json({ success: false, message: "Internal server error" });
});

export { app };