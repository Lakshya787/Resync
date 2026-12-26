import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  generateAI,
  parseGeminiJSON,
  sanitizePromptInput,
} from "../src/services/gemini.service.js";

const origFetch = globalThis.fetch;
const origPrimaryKey = process.env.GEMINI_API_KEY;
const origFallbackKey = process.env.GEMINI_API_KEY_1;

afterEach(() => {
  globalThis.fetch = origFetch;
  if (origPrimaryKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = origPrimaryKey;
  if (origFallbackKey === undefined) delete process.env.GEMINI_API_KEY_1;
  else process.env.GEMINI_API_KEY_1 = origFallbackKey;
});

describe("gemini.service", () => {
  it("sanitizePromptInput handles non-strings, strips control chars, trims, and caps length", () => {
    assert.equal(sanitizePromptInput(null), "");
    assert.equal(sanitizePromptInput(12345), "");
    assert.equal(sanitizePromptInput("  hello\u0000world\u0007  ", 20), "helloworld");
    assert.equal(sanitizePromptInput("abcdefghij", 4), "abcd");
  });

  it("parseGeminiJSON parses clean JSON, case-insensitive markdown fences, and prose-wrapped JSON", () => {
    assert.deepEqual(parseGeminiJSON('{"a": 1}'), { a: 1 });
    assert.deepEqual(parseGeminiJSON('```json\n{"steps": ["one"]}\n```'), { steps: ["one"] });
    assert.deepEqual(parseGeminiJSON('```JSON\n[{"id": 1}]\n```'), [{ id: 1 }]);
    assert.deepEqual(
      parseGeminiJSON('Here is the result:\n{"title":"Learn Node","durationMinutes":45}\nDone!'),
      { title: "Learn Node", durationMinutes: 45 }
    );

    for (const bad of [undefined, null, "", "   ", "plain text with no json"]) {
      assert.throws(() => parseGeminiJSON(bad), /Failed to parse Gemini response as JSON/);
    }
  });

  it("generateAI fails fast on 400 Bad Request without cycling models or keys", async () => {
    process.env.GEMINI_API_KEY = "primary-key-test";
    process.env.GEMINI_API_KEY_1 = "fallback-key-test";

    let callCount = 0;
    globalThis.fetch = async (url, opts = {}) => {
      callCount += 1;
      assert.ok(opts.signal instanceof AbortSignal, "Expected AbortSignal timeout on fetch");
      return new Response(
        JSON.stringify({
          error: { code: 400, message: "Bad request payload", status: "INVALID_ARGUMENT" },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    };

    await assert.rejects(() => generateAI("test prompt", { maxRetries: 3 }), /Bad request payload/);
    assert.equal(callCount, 1);
  });

  it("generateAI skips remaining models for an invalid key (401/403) and falls back cleanly", async () => {
    process.env.GEMINI_API_KEY = "primary-key-test";
    process.env.GEMINI_API_KEY_1 = "fallback-key-test";

    const calls = [];
    globalThis.fetch = async (url, opts = {}) => {
      const u = String(url);
      const apiKey = opts.headers?.["x-goog-api-key"] || opts.headers?.get?.("x-goog-api-key") || "";
      const modelMatch = u.match(/models\/([^:]+)/);
      const model = modelMatch ? modelMatch[1] : "unknown";
      calls.push({ model, apiKey });

      // Primary key rejects with 401 -> remaining models on primary key must be skipped
      if (apiKey === "primary-key-test") {
        return new Response(
          JSON.stringify({ error: { code: 401, message: "API key invalid", status: "UNAUTHENTICATED" } }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        );
      }

      // First model on fallback key returns 503, second model returns success
      if (model === "gemini-3.8-flash") {
        return new Response(
          JSON.stringify({ error: { code: 503, message: "Service unavailable", status: "UNAVAILABLE" } }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const result = await generateAI("prompt", { maxRetries: 2 });
    assert.equal(result, '{"ok":true}');

    // Primary key was called once on first model, then skipped for subsequent models
    const primaryCalls = calls.filter((c) => c.apiKey === "primary-key-test");
    assert.equal(primaryCalls.length, 1);
  });

  it("generateAI retries on 429 using Retry hint and returns on subsequent attempt", async () => {
    process.env.GEMINI_API_KEY = "primary-key-test";
    delete process.env.GEMINI_API_KEY_1;

    let attempts = 0;
    globalThis.fetch = async () => {
      attempts += 1;
      if (attempts <= 3) {
        // Reject all 3 models on Attempt 1 with 429
        return new Response(
          JSON.stringify({
            error: {
              code: 429,
              message: "Quota exceeded. Please retry in 0.05s",
              status: "RESOURCE_EXHAUSTED",
            },
          }),
          { status: 429, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "recovered" }] } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const result = await generateAI("retry prompt", { maxRetries: 2 });
    assert.equal(result, "recovered");
    assert.equal(attempts, 4);
  });
});
