import { GoogleGenAI } from "@google/genai";

const primaryAI = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

// Only initialize fallback if key exists
const fallbackAI = process.env.GEMINI_API_KEY_1 ? new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY_1,
}) : null;

export const generateAI = async (prompt, maxRetries = 3) => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let attempt = 0;
  
  // Try multiple latest models to bypass model-specific rate limits and ensure we use the absolute newest versions
  const strategies = [
    { name: "Primary Key / 2.5-Flash", ai: primaryAI, model: "gemini-2.5-flash" },
    ...(fallbackAI ? [{ name: "Fallback Key / 2.5-Flash", ai: fallbackAI, model: "gemini-2.5-flash" }] : []),
    { name: "Primary Key / 2.0-Flash", ai: primaryAI, model: "gemini-2.0-flash" },
    ...(fallbackAI ? [{ name: "Fallback Key / 2.0-Flash", ai: fallbackAI, model: "gemini-2.0-flash" }] : []),
    { name: "Primary Key / 1.5-Flash-Latest", ai: primaryAI, model: "gemini-1.5-flash-latest" },
    ...(fallbackAI ? [{ name: "Fallback Key / 1.5-Flash-Latest", ai: fallbackAI, model: "gemini-1.5-flash-latest" }] : []),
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
    
    // Attempt to parse "retry in X.XXs" from error message
    let delayMs = 15000; // default 15s wait
    const retryMatch = lastError?.message?.match(/retry in (\d+(?:\.\d+)?)s/);
    if (retryMatch && retryMatch[1]) {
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