import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "observability-test-secret";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.GEMINI_API_KEY = "obs-primary-key";
process.env.GEMINI_API_KEY_1 = "obs-fallback-key";

const { app } = await import("../src/app.js");
const { User } = await import("../src/models/user.model.js");
const { AIResultLog } = await import("../src/models/aiResultLog.model.js");
const { generateStructuredAI, estimateCallCostUsd } = await import(
  "../src/services/gemini.service.js"
);
const {
  DailyActionResponseSchema,
  DailyActionZodSchema,
} = await import("../src/schemas/ai.schemas.js");

let mongod;
let server;
let baseUrl;
const origFetch = globalThis.fetch;

const createAuthedUser = async (prefix = "obs") => {
  const unique = crypto.randomBytes(4).toString("hex");
  const user = await User.create({
    fullname: "Observability User",
    username: `${prefix}_${unique}`,
    email: `${prefix}_${unique}@example.com`,
    password: "Password123!",
    isVerified: true,
    tokenVersion: 0,
  });

  const jwtToken = jwt.sign(
    { userId: user._id.toString(), tokenVersion: 0 },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
  const csrfToken = crypto.randomBytes(32).toString("hex");

  return {
    user,
    headers: {
      "Content-Type": "application/json",
      Cookie: `token=${jwtToken}; csrfToken=${csrfToken}`,
      "X-CSRF-Token": csrfToken,
    },
  };
};

describe("AI Observability Logging & Dashboard API", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(), { dbName: "resync_test_observability" });
    await Promise.all([User.syncIndexes(), AIResultLog.syncIndexes()]);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  });

  after(async () => {
    globalThis.fetch = origFetch;
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(async () => {
    globalThis.fetch = origFetch;
    await Promise.all([AIResultLog.deleteMany({}), User.deleteMany({})]);
  });

  it("records latency, tokens, cost, and fallback model/key in AIResultLog and aggregates via /observability", async () => {
    const userA = await createAuthedUser("obsA");
    const userB = await createAuthedUser("obsB");

    // 1. Primary strategy returns 503 so Fallback Key / gemini-3.8-flash handles it
    let callIdx = 0;
    globalThis.fetch = async (url, opts = {}) => {
      callIdx += 1;
      const apiKey = opts.headers?.["x-goog-api-key"] || opts.headers?.get?.("x-goog-api-key") || "";
      if (callIdx === 1 && apiKey === process.env.GEMINI_API_KEY) {
        return new Response(
          JSON.stringify({ error: { code: 503, message: "Primary busy", status: "UNAVAILABLE" } }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  title: "Build test fixture",
                  description: "Write deterministic unit tests.",
                }),
              }],
            },
          }],
          usageMetadata: {
            promptTokenCount: 1200,
            candidatesTokenCount: 300,
            totalTokenCount: 1500,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    await generateStructuredAI("action prompt A", {
      responseSchema: DailyActionResponseSchema,
      zodSchema: DailyActionZodSchema,
      userId: userA.user._id,
      operation: "first_action",
      maxRetries: 1,
    });

    // 2. Second call fails Zod schema check on userA
    globalThis.fetch = async (url, opts) => {
      if (!String(url).includes("generativelanguage.googleapis.com")) {
        return origFetch(url, opts);
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ title: "" }) }] } }],
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10, totalTokenCount: 110 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    await assert.rejects(() =>
      generateStructuredAI("bad action prompt A", {
        responseSchema: DailyActionResponseSchema,
        zodSchema: DailyActionZodSchema,
        userId: userA.user._id,
        operation: "next_action",
        maxRetries: 1,
      })
    );

    // 3. Call belonging to userB must stay isolated from userA
    globalThis.fetch = async (url, opts) => {
      if (!String(url).includes("generativelanguage.googleapis.com")) {
        return origFetch(url, opts);
      }
      return new Response(
        JSON.stringify({
          candidates: [{
            content: { parts: [{ text: JSON.stringify({ title: "User B task", description: "Private" }) }] },
          }],
          usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 100, totalTokenCount: 600 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    await generateStructuredAI("action prompt B", {
      responseSchema: DailyActionResponseSchema,
      zodSchema: DailyActionZodSchema,
      userId: userB.user._id,
      operation: "first_action",
      maxRetries: 1,
    });

    globalThis.fetch = origFetch;

    const unauthRes = await fetch(`${baseUrl}/observability`);
    assert.equal(unauthRes.status, 401);

    const resA = await fetch(`${baseUrl}/observability?days=30`, { headers: userA.headers });
    assert.equal(resA.status, 200);
    const jsonA = await resA.json();
    assert.equal(jsonA.success, true);

    const { summary, byModel, byOperation, recentLogs } = jsonA.data;
    assert.equal(summary.totalCalls, 2);
    assert.equal(summary.successCount, 1);
    assert.equal(summary.schemaFailureCount, 1);
    assert.equal(summary.fallbackCalls, 1);
    assert.equal(summary.totalPromptTokens, 1300);
    assert.equal(summary.totalOutputTokens, 310);
    assert.equal(summary.totalTokens, 1610);

    const expectedCost =
      estimateCallCostUsd("gemini-3.8-flash", 1200, 300) +
      estimateCallCostUsd("gemini-3.8-flash", 100, 10);
    assert.equal(Math.abs(summary.totalEstimatedCostUsd - expectedCost) < 1e-6, true);
    assert.equal(byModel.length, 1);
    assert.equal(byModel[0].fallbackCalls, 1);
    assert.equal(byOperation.length, 2);
    assert.equal(recentLogs.length, 2);
    assert.equal(recentLogs[0].status, "schema_error");
    assert.equal(recentLogs[1].usedFallback, true);
    assert.equal(recentLogs[1].keyTier, "fallback");

    // Verify userB sees only their own single call
    const resB = await fetch(`${baseUrl}/observability`, { headers: userB.headers });
    assert.equal(resB.status, 200);
    const jsonB = await resB.json();
    assert.equal(jsonB.data.summary.totalCalls, 1);
    assert.equal(jsonB.data.summary.totalTokens, 600);
  });
});
