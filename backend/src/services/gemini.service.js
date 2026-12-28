import { GoogleGenAI } from "@google/genai";

let cachedPrimaryAI = null;
let cachedFallbackAI = null;

const DEFAULT_REQUEST_TIMEOUT_MS = 25000;
const MAX_BACKOFF_MS = 10000;

const ACTIVE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
];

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

export const generateAI = async (prompt, optionsOrRetries = 3) => {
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

  let attempt = 0;

  const primaryAI = getPrimaryAI();
  const fallbackAI = getFallbackAI();

  const strategies = ACTIVE_MODELS.flatMap((model) => [
    { name: `Primary Key / ${model}`, ai: primaryAI, model },
    ...(fallbackAI ? [{ name: `Fallback Key / ${model}`, ai: fallbackAI, model }] : []),
  ]);

  while (attempt < maxRetries) {
    let lastError = null;
    let lastRetryableError = null;
    const invalidClients = new Set();

    for (const strategy of strategies) {
      if (invalidClients.has(strategy.ai)) {
        continue;
      }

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
        return response.text;
      } catch (err) {
        const status = getErrorStatus(err);
        console.warn(`Strategy ${strategy.name} failed (${status ?? err.name ?? "error"}): ${err.message}`);
        lastError = err;

        // 400 Bad Request is payload/prompt-level — fail fast without retrying all models
        if (status === 400) {
          throw err;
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
      throw lastError || new Error("Gemini authentication failed.");
    }

    if (!lastRetryableError) {
      throw lastError || new Error("All AI strategies failed.");
    }

    attempt++;
    if (attempt >= maxRetries) {
      console.error("All AI strategies and retries failed.");
      throw lastRetryableError;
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
  { systemInstruction, responseSchema, zodSchema, maxRetries, timeoutMs } = {}
) => {
  const raw = await generateAI(prompt, {
    systemInstruction,
    responseMimeType: "application/json",
    ...(responseSchema ? { responseSchema } : {}),
    ...(maxRetries !== undefined ? { maxRetries } : {}),
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  });

  if (typeof raw !== "string" || !raw.trim()) {
    throw new AIOutputError("AI_INVALID_JSON", "AI returned empty response");
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    throw new AIOutputError("AI_INVALID_JSON", "AI returned invalid JSON");
  }

  if (!zodSchema) {
    return parsed;
  }

  const result = zodSchema.safeParse(parsed);
  if (!result.success) {
    const issueSummary = result.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    console.warn(`[AI Schema Validation] Failed: ${issueSummary}`);
    throw new AIOutputError("AI_SCHEMA_VALIDATION", "AI output failed schema validation");
  }

  return result.data;
};