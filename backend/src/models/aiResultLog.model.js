import mongoose, { Schema } from "mongoose";

const aiResultLogSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    operation: {
      type: String,
      trim: true,
      default: "general",
    },
    type: {
      type: String,
      enum: [
        "next_step",
        "goal_first_step",
        "goal_roadmap",
        "first_action",
        "next_action",
        "quiz_generate",
        "weakness_analysis",
        "evaluation",
        "specialization",
        "general",
      ],
      default: "general",
      required: true,
    },
    inputContext: {
      type: Schema.Types.Mixed,
    },
    output: {
      type: Schema.Types.Mixed,
    },
    model: {
      type: String,
      default: "gemini-3-flash-preview",
    },
    keyTier: {
      type: String,
      enum: ["primary", "fallback", "none"],
      default: "primary",
    },
    usedFallback: {
      type: Boolean,
      default: false,
    },
    attemptCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    strategyAttempts: {
      type: Number,
      default: 1,
      min: 0,
    },
    latencyMs: {
      type: Number,
      default: 0,
      min: 0,
    },
    promptTokens: {
      type: Number,
      default: 0,
      min: 0,
    },
    outputTokens: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalTokens: {
      type: Number,
      default: 0,
      min: 0,
    },
    estimatedCostUsd: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ["success", "json_error", "schema_error", "error"],
      default: "success",
    },
    errorCode: {
      type: String,
      default: "",
    },
    errorMessage: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

aiResultLogSchema.index({ user: 1, createdAt: -1 });
aiResultLogSchema.index({ createdAt: -1 });

export const AIResultLog = mongoose.model("AIResultLog", aiResultLogSchema);
