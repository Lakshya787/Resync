import { GoogleGenAI } from "@google/genai";

let cachedPrimaryAI = null;
let cachedFallbackAI = null;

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

export const generateAI = async (prompt, maxRetries = 3) => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let attempt = 0;

  const primaryAI = getPrimaryAI();
  const fallbackAI = getFallbackAI();

  // Models ordered newest → oldest; Gemini 3 Flash is the current default.
  // gemini-2.0-flash is restricted to existing customers as of March 2026 —
  // kept as last resort but will 404 on new projects.
  const strategies = [
    { name: "Primary Key / 3-Flash",          ai: primaryAI,  model: "gemini-3-flash-preview" },
    ...(fallbackAI ? [{ name: "Fallback Key / 3-Flash",   ai: fallbackAI, model: "gemini-3-flash-preview" }] : []),
    { name: "Primary Key / 3.1-Flash-Lite",   ai: primaryAI,  model: "gemini-3.1-flash-lite-preview" },
    ...(fallbackAI ? [{ name: "Fallback Key / 3.1-Flash-Lite", ai: fallbackAI, model: "gemini-3.1-flash-lite-preview" }] : []),
    { name: "Primary Key / 2.5-Flash",        ai: primaryAI,  model: "gemini-2.5-flash" },
    ...(fallbackAI ? [{ name: "Fallback Key / 2.5-Flash", ai: fallbackAI, model: "gemini-2.5-flash" }] : []),
    { name: "Primary Key / 2.0-Flash",        ai: primaryAI,  model: "gemini-2.0-flash" },
    ...(fallbackAI ? [{ name: "Fallback Key / 2.0-Flash", ai: fallbackAI, model: "gemini-2.0-flash" }] : []),
  ];

  while (attempt < maxRetries) {
    let lastError = null;

    for (const strategy of strategies) {
      try {
        console.log(`[Attempt ${attempt + 1}] Trying AI Strategy: ${strategy.name}...`);
        const response = await strategy.ai.models.generateContent({
          model: strategy.model,
          contents: prompt,
        });
        return response.text;
      } catch (err) {
        console.warn(`Strategy ${strategy.name} failed: ${err.message}`);
        lastError = err;
      }
    }

    attempt++;
    if (attempt >= maxRetries) {
      console.error("All AI strategies and retries failed.");
      throw lastError;
    }

    let delayMs = 15000;
    const retryMatch = lastError?.message?.match(/retry in (\d+(?:\.\d+)?)s/);
    if (retryMatch?.[1]) {
      delayMs = Math.ceil(parseFloat(retryMatch[1]) * 1000) + 1000;
    } else if (lastError?.status === 429 || lastError?.message?.includes("429") || lastError?.message?.includes("Quota")) {
      delayMs = 15000 * attempt;
    } else {
      delayMs = 2000 * attempt;
    }

    console.log(`All models hit limits. Waiting ${delayMs}ms before retrying (Attempt ${attempt + 1}/${maxRetries})...`);
    await sleep(delayMs);
  }
};

export const parseGeminiJSON = (text) => {
  const clean = text.replace(/```json|```/g, "").trim();
  try {
    return JSON.parse(clean);
  } catch {
    throw new Error("Failed to parse Gemini response as JSON");
  }
};