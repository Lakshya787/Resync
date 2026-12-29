import { GoogleGenAI } from "@google/genai";
import mongoose from "mongoose";
import { AIResultLog } from "../models/aiResultLog.model.js";

const DEFAULT_REQUEST_TIMEOUT_MS = 25000;
const MAX_BACKOFF_MS = 10000;

const ACTIVE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
];

// Estimated USD per 1M tokens (input / output) for observability cost tracking
export const MODEL_PRICING_PER_1M_USD = {
  "gemini-3.8-flash": { input: 0.1, output: 0.4 },
  "gemini-3.5-flash-lite": { input: 0.075, output: 0.3 },
  "gemini-3-flash-preview": { input: 0.15, output: 0.6 },
};
const DEFAULT_PRICING = { input: 0.1, output: 0.4 };

const VALID_LOG_TYPES = new Set([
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
]);

let cachedPrimaryAI = null;
let cachedFallbackAI = null;

export const estimateCallCostUsd = (model, promptTokens = 0, outputTokens = 0) => {
  const pricing = MODEL_PRICING_PER_1M_USD[model] || DEFAULT_PRICING;
  const safeIn = Number.isFinite(Number(promptTokens)) ? Math.max(0, Number(promptTokens)) : 0;
  const safeOut = Number.isFinite(Number(outputTokens)) ? Math.max(0, Number(outputTokens)) : 0;
  const cost = (safeIn * pricing.input + safeOut * pricing.output) / 1_000_000;
  return Number(cost.toFixed(8));
};

const extractUsageTokens = (response) => {
  const meta = response?.usageMetadata || {};
  const promptTokens = Number(meta.promptTokenCount) || 0;
  const outputTokens =
    Number(meta.candidatesTokenCount) || Number(meta.responseTokenCount) || 0;
  const totalTokens = Number(meta.totalTokenCount) || promptTokens + outputTokens;
  return { promptTokens, outputTokens, totalTokens };
};

const persistAILog = async ({
  userId,
  operation = "general",
  promptChars = 0,
  model = "none",
  keyTier = "none",
  usedFallback = false,
  attemptCount = 1,
  strategyAttempts = 0,
  latencyMs = 0,
  promptTokens = 0,
  outputTokens = 0,
  totalTokens = 0,
  estimatedCostUsd = 0,
  status = "success",
  errorCode = "",
  errorMessage = "",
}) => {
  if (mongoose.connection?.readyState !== 1) return;
  const safeOperation = typeof operation === "string" && operation.trim() ? operation.trim().slice(0, 60) : "general";
  const logType = VALID_LOG_TYPES.has(safeOperation) ? safeOperation : "general";

  try {
    await AIResultLog.create({
      ...(userId && mongoose.Types.ObjectId.isValid(String(userId)) ? { user: userId } : {}),
      operation: safeOperation,
      type: logType,
      inputContext: { promptChars },
      output: { status },
      model,
      keyTier,
      usedFallback,
      attemptCount,
      strategyAttempts,
      latencyMs: Math.max(0, Math.round(latencyMs)),
      promptTokens,
      outputTokens,
      totalTokens,
      estimatedCostUsd,
      status,
      errorCode: String(errorCode || "").slice(0, 60),
      errorMessage: String(errorMessage || "").slice(0, 300),
    });
  } catch (err) {
    console.warn("Failed to persist AIResultLog:", err?.message || err);
  }
};

const getPrimaryAI = () => {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY environment variable is not set.");
  }
  if (!cachedPrimaryAI) {
    cachedPrimaryAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return cachedPrimaryAI;
};

const getFallbackAI = () => {
  if (!process.env.GEMINI_API_KEY_1) return null;
  if (!cachedFallbackAI) {
    cachedFallbackAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY_1 });
  }
  return cachedFallbackAI;
};

const getErrorStatus = (err) => {
  if (typeof err?.status === "number") return err.status;
  if (typeof err?.statusCode === "number") return err.statusCode;
  if (typeof err?.code === "number") return err.code;
  const msg = String(err?.message || "");
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
};

const isRetryableError = (err) => {
  const status = getErrorStatus(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return false;
  }
  const msg = String(err?.message || "").toLowerCase();
  if (err?.name === "AbortError" || err?.name === "TimeoutError" || msg.includes("timeout")) {
    return true;
  }
  if (msg.includes("quota") || msg.includes("rate limit") || msg.includes("unavailable") || msg.includes("network") || msg.includes("fetch failed")) {
    return true;
  }
  return false;
};

export const sanitizePromptInput = (value, maxLength = 500) => {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
};

const executeAI = async (prompt, optionsOrRetries = 3) => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const opts =
    typeof optionsOrRetries === "number"
      ? { maxRetries: optionsOrRetries }
      : optionsOrRetries || {};

  const maxRetries = Math.max(1, Number(opts.maxRetries) || 3);
  const timeoutMs = Math.max(1000, Number(opts.timeoutMs) || DEFAULT_REQUEST_TIMEOUT_MS);
  const systemInstruction =
    typeof opts.systemInstruction === "string" && opts.systemInstruction.trim()
      ? opts.systemInstruction.trim()
      : undefined;
  const responseSchema = opts.responseSchema || undefined;
  const responseMimeType =
    typeof opts.responseMimeType === "string" && opts.responseMimeType.trim()
      ? opts.responseMimeType.trim()
      : responseSchema
        ? "application/json"
        : undefined;
  const operation = typeof opts.operation === "string" ? opts.operation : "general";
  const userId = opts.userId || null;
  const promptChars = typeof prompt === "string" ? prompt.length : 0;

  const startedAt = Date.now();
  let attempt = 0;
  let strategyAttempts = 0;
  let lastAttemptedModel = ACTIVE_MODELS[0];
  let lastAttemptedTier = "primary";

  const primaryAI = getPrimaryAI();
  const fallbackAI = getFallbackAI();

  const strategies = ACTIVE_MODELS.flatMap((model) => [
    { name: `Primary Key / ${model}`, ai: primaryAI, model, keyTier: "primary" },
    ...(fallbackAI
      ? [{ name: `Fallback Key / ${model}`, ai: fallbackAI, model, keyTier: "fallback" }]
      : []),
  ]);

  const throwTrackedError = async (err) => {
    const latencyMs = Date.now() - startedAt;
    await persistAILog({
      userId,
      operation,
      promptChars,
      model: lastAttemptedModel,
      keyTier: lastAttemptedTier,
      usedFallback:
        lastAttemptedModel !== ACTIVE_MODELS[0] || lastAttemptedTier !== "primary",
      attemptCount: Math.max(1, attempt + 1),
      strategyAttempts,
      latencyMs,
      status: "error",
      errorCode: "UPSTREAM_ERROR",
      errorMessage: err?.message || "AI request failed",
    });
    throw err;
  };

  while (attempt < maxRetries) {
    let lastError = null;
    let lastRetryableError = null;
    const invalidClients = new Set();

    for (const strategy of strategies) {
      if (invalidClients.has(strategy.ai)) {
        continue;
      }

      strategyAttempts += 1;
      lastAttemptedModel = strategy.model;
      lastAttemptedTier = strategy.keyTier;

      try {
        console.log(`[Attempt ${attempt + 1}] Trying AI Strategy: ${strategy.name}...`);
        const config = {
          abortSignal: AbortSignal.timeout(timeoutMs),
          ...(systemInstruction ? { systemInstruction } : {}),
          ...(responseMimeType ? { responseMimeType } : {}),
          ...(responseSchema ? { responseSchema } : {}),
        };

        const response = await strategy.ai.models.generateContent({
          model: strategy.model,
          contents: prompt,
          config,
        });

        const latencyMs = Date.now() - startedAt;
        const { promptTokens, outputTokens, totalTokens } = extractUsageTokens(response);
        const estimatedCostUsd = estimateCallCostUsd(strategy.model, promptTokens, outputTokens);

        return {
          text: response.text,
          telemetry: {
            userId,
            operation,
            promptChars,
            model: strategy.model,
            keyTier: strategy.keyTier,
            usedFallback:
              strategy.model !== ACTIVE_MODELS[0] || strategy.keyTier !== "primary",
            attemptCount: attempt + 1,
            strategyAttempts,
            latencyMs,
            promptTokens,
            outputTokens,
            totalTokens,
            estimatedCostUsd,
          },
        };
      } catch (err) {
        const status = getErrorStatus(err);
        console.warn(`Strategy ${strategy.name} failed (${status ?? err.name ?? "error"}): ${err.message}`);
        lastError = err;

        // 400 Bad Request is payload/prompt-level — fail fast without retrying all models
        if (status === 400) {
          await throwTrackedError(err);
        }

        // 401/403 Auth/Permission failure applies to the key; skip remaining models on this key
        if (status === 401 || status === 403) {
          invalidClients.add(strategy.ai);
          continue;
        }

        if (isRetryableError(err)) {
          lastRetryableError = err;
        }
      }
    }

    const totalClients = fallbackAI ? 2 : 1;
    if (invalidClients.size >= totalClients && !lastRetryableError) {
      await throwTrackedError(lastError || new Error("Gemini authentication failed."));
    }

    if (!lastRetryableError) {
      await throwTrackedError(lastError || new Error("All AI strategies failed."));
    }

    attempt++;
    if (attempt >= maxRetries) {
      console.error("All AI strategies and retries failed.");
      await throwTrackedError(lastRetryableError);
    }

    let delayMs = 2000 * attempt;
    const retryMatch = lastRetryableError?.message?.match(/retry in (\d+(?:\.\d+)?)s/i);
    if (retryMatch?.[1]) {
      delayMs = Math.min(MAX_BACKOFF_MS, Math.ceil(parseFloat(retryMatch[1]) * 1000) + 500);
    } else if (
      getErrorStatus(lastRetryableError) === 429 ||
      String(lastRetryableError?.message || "").includes("429") ||
      String(lastRetryableError?.message || "").toLowerCase().includes("quota")
    ) {
      delayMs = Math.min(MAX_BACKOFF_MS, 5000 * attempt);
    }

    console.log(`AI strategies hit retryable limit. Waiting ${delayMs}ms before retrying (Attempt ${attempt + 1}/${maxRetries})...`);
    await sleep(delayMs);
  }
};

export const generateAI = async (prompt, optionsOrRetries = 3) => {
  const { text, telemetry } = await executeAI(prompt, optionsOrRetries);
  await persistAILog({ ...telemetry, status: "success" });
  return text;
};

const isStructuredJsonValue = (val) => {
  if (val === null || typeof val !== "object") return false;
  if (!Array.isArray(val)) return true;
  return val.length === 0 || val.some((item) => item !== null && typeof item === "object");
};

const tryParseBalancedJson = (input) => {
  let attempts = 0;
  for (let startIdx = 0; startIdx < input.length && attempts < 20; startIdx++) {
    const openChar = input[startIdx];
    if (openChar !== "{" && openChar !== "[") continue;
    attempts++;

    const closeChar = openChar === "{" ? "}" : "]";
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = startIdx; i < input.length; i++) {
      const ch = input[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\" && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;

      if (ch === openChar) depth++;
      else if (ch === closeChar) {
        depth--;
        if (depth === 0) {
          try {
            const candidate = JSON.parse(input.slice(startIdx, i + 1));
            if (isStructuredJsonValue(candidate)) {
              return { ok: true, value: candidate };
            }
            break;
          } catch {
            break;
          }
        }
      }
    }
  }
  return { ok: false, value: null };
};

export const parseGeminiJSON = (text) => {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Failed to parse Gemini response as JSON");
  }

  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    const fenced = fenceMatch[1].trim();
    try {
      return JSON.parse(fenced);
    } catch {
      const parsedFenced = tryParseBalancedJson(fenced);
      if (parsedFenced.ok) {
        return parsedFenced.value;
      }
    }
  }

  const clean = text.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
  try {
    return JSON.parse(clean);
  } catch {
    const parsed = tryParseBalancedJson(clean);
    if (parsed.ok) {
      return parsed.value;
    }
    throw new Error("Failed to parse Gemini response as JSON");
  }
};

export class AIOutputError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AIOutputError";
    this.code = code;
  }
}

export const generateStructuredAI = async (
  prompt,
  {
    systemInstruction,
    responseSchema,
    zodSchema,
    maxRetries,
    timeoutMs,
    userId,
    operation,
  } = {}
) => {
  const { text: raw, telemetry } = await executeAI(prompt, {
    systemInstruction,
    responseMimeType: "application/json",
    ...(responseSchema ? { responseSchema } : {}),
    ...(maxRetries !== undefined ? { maxRetries } : {}),
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    ...(userId !== undefined ? { userId } : {}),
    ...(operation !== undefined ? { operation } : {}),
  });

  if (typeof raw !== "string" || !raw.trim()) {
    await persistAILog({
      ...telemetry,
      status: "json_error",
      errorCode: "AI_INVALID_JSON",
      errorMessage: "AI returned empty response",
    });
    throw new AIOutputError("AI_INVALID_JSON", "AI returned empty response");
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    await persistAILog({
      ...telemetry,
      status: "json_error",
      errorCode: "AI_INVALID_JSON",
      errorMessage: "AI returned invalid JSON",
    });
    throw new AIOutputError("AI_INVALID_JSON", "AI returned invalid JSON");
  }

  if (!zodSchema) {
    await persistAILog({ ...telemetry, status: "success" });
    return parsed;
  }

  const result = zodSchema.safeParse(parsed);
  if (!result.success) {
    const issueSummary = result.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    console.warn(`[AI Schema Validation] Failed: ${issueSummary}`);
    await persistAILog({
      ...telemetry,
      status: "schema_error",
      errorCode: "AI_SCHEMA_VALIDATION",
      errorMessage: issueSummary,
    });
    throw new AIOutputError("AI_SCHEMA_VALIDATION", "AI output failed schema validation");
  }

  await persistAILog({ ...telemetry, status: "success" });
  return result.data;
};