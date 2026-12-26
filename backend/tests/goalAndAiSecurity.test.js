import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "batch2-security-test-secret";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.GEMINI_API_KEY = "batch2-test-gemini-key";
process.env.BREVO_API_KEY = "batch2-test-brevo-key";
process.env.PYTHON_AI_API_URL = "http://python-ai.local";

const { app } = await import("../src/app.js");
const { User } = await import("../src/models/user.model.js");
const { Goal } = await import("../src/models/goal.model.js");
const { UserGoal } = await import("../src/models/userGoal.model.js");
const { LearningStep } = await import("../src/models/learningStep.model.js");
const { UserActiveStep } = await import("../src/models/userActiveStep.model.js");
const { Action } = await import("../src/models/action.model.js");

let mongod;
let server;
let baseUrl;
const origFetch = globalThis.fetch;

const createAuthedSession = async () => {
  const unique = crypto.randomBytes(4).toString("hex");
  const user = await User.create({
    fullname: "Security Tester",
    username: `sec_${unique}`,
    email: `sec_${unique}@example.com`,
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

describe("Batch 2 Security Fixes (F-04 & F-11)", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(), { dbName: "resync_test_batch2" });
    await Promise.all([
      User.syncIndexes(),
      Goal.syncIndexes(),
      UserGoal.syncIndexes(),
      LearningStep.syncIndexes(),
      UserActiveStep.syncIndexes(),
      Action.syncIndexes(),
    ]);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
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
    await Promise.all([
      Action.deleteMany({}),
      UserActiveStep.deleteMany({}),
      LearningStep.deleteMany({}),
      UserGoal.deleteMany({}),
      Goal.deleteMany({}),
      User.deleteMany({}),
    ]);
  });

  it("F-04: sanitizes unsafe video URLs from Python /recommend before persisting or returning Goal", async () => {
    const session = await createAuthedSession();

    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.startsWith("http://python-ai.local/recommend")) {
        return new Response(
          JSON.stringify({
            session_id: "py-sess-123",
            videos: [
              {
                title: "XSS Payload Video",
                url: "javascript:alert(document.cookie)",
                description: "Malicious link",
              },
              {
                title: "Data URI Video",
                url: "data:text/html,<script>alert(1)</script>",
                description: "Malicious data link",
              },
              {
                title: "Safe YouTube Video",
                url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                description: "Legit tutorial",
                channel: "CS Channel",
              },
            ],
            roadmap: [
              {
                step_number: 1,
                title: "Foundations",
                description: "Core concepts",
                video_urls: [
                  "javascript:void(0)",
                  "https://youtu.be/dQw4w9WgXcQ",
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (u.includes("generativelanguage.googleapis.com")) {
        const body = JSON.parse(opts.body);
        const promptText = JSON.stringify(body);
        if (promptText.includes("FIRST step")) {
          return new Response(
            JSON.stringify({
              candidates: [{
                content: {
                  parts: [{
                    text: JSON.stringify({
                      title: "Learn Core Concepts",
                      description: "Foundational step",
                      type: "learn",
                      timeInHours: 4,
                    }),
                  }],
                },
              }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    title: "Read docs and summarize",
                    description: "Study documentation and take notes.",
                  }),
                }],
              },
            }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return origFetch(url, opts);
    };

    const res = await fetch(`${baseUrl}/goal/create`, {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify({
        name: "Learn Node Security",
        category: "skill",
        description: "Focus on web security",
        pacePreference: "medium",
      }),
    });

    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.data.resources.length, 1);
    assert.equal(json.data.resources[0].url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

    const savedGoal = await Goal.findById(json.data.goal.goalId);
    assert.equal(savedGoal.resources.length, 1);
    assert.equal(savedGoal.resources[0].url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    assert.deepEqual(savedGoal.roadmap[0].video_urls, ["https://youtu.be/dQw4w9WgXcQ"]);
  });

  it("F-04: preserves valid /recommend videos, roadmap, and session_id without lossy caps or fake defaults", async () => {
    const session = await createAuthedSession();
    const longDescription = "Detailed YouTube video description. ".repeat(20).trim(); // >500 chars
    const realisticRecommend = {
      session_id: "sess_real_987",
      videos: [
        {
          title: "Complete System Design Course",
          url: "https://www.youtube.com/watch?v=F2FmTdLtb_4",
          description: longDescription,
          channel: "freeCodeCamp.org",
          duration: "2:15:30",
          difficulty_level: "intermediate",
          reason: "Covers load balancing, caching, and sharding end to end.",
          key_concepts: ["Load Balancing", "Caching", "Database Sharding"],
        },
        {
          title: "Clean URL Video Without Optional Metadata",
          url: "https://youtu.be/bUHFg8CZFws",
          description: "Short overview without channel/duration fields.",
        },
      ],
      roadmap: [
        { step_number: 1, title: "Step 1", description: "Intro", difficulty: "beginner", concepts: ["HTTP"], video_urls: ["https://youtu.be/1"] },
        { step_number: 2, title: "Step 2", description: "DNS & CDN", difficulty: "beginner", concepts: ["DNS"], video_urls: [] },
        { step_number: 3, title: "Step 3", description: "Caching", difficulty: "intermediate", concepts: ["Redis"], video_urls: [] },
        { step_number: 4, title: "Step 4", description: "Databases", difficulty: "intermediate", concepts: ["SQL"], video_urls: [] },
        { step_number: 5, title: "Step 5", description: "Queues", difficulty: "intermediate", concepts: ["Kafka"], video_urls: [] },
        { step_number: 6, title: "Step 6", description: "Capstone", difficulty: "advanced", concepts: ["Architecture"], video_urls: [] },
      ],
    };

    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.startsWith("http://python-ai.local/recommend")) {
        return new Response(JSON.stringify(realisticRecommend), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (u.includes("generativelanguage.googleapis.com")) {
        const promptText = JSON.stringify(JSON.parse(opts.body));
        if (promptText.includes("FIRST step")) {
          return new Response(
            JSON.stringify({
              candidates: [{
                content: {
                  parts: [{
                    text: JSON.stringify({
                      title: "Learn Core Concepts",
                      description: "Foundational step",
                      type: "learn",
                      timeInHours: 4,
                    }),
                  }],
                },
              }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    title: "Read docs and summarize",
                    description: "Study documentation and take notes.",
                  }),
                }],
              },
            }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(url, opts);
    };

    const res = await fetch(`${baseUrl}/goal/create`, {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify({
        name: "System Design Mastery",
        category: "career",
        pacePreference: "medium",
      }),
    });

    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.data.roadmapId, "sess_real_987");
    assert.equal(json.data.resources.length, 2);
    assert.equal(json.data.resources[0].description, longDescription);
    assert.equal(json.data.resources[1].channel, undefined);
    assert.equal(json.data.resources[1].duration, undefined);

    const savedGoal = await Goal.findById(json.data.goal.goalId).lean();
    assert.equal(savedGoal.roadmapId, "sess_real_987");
    assert.equal(savedGoal.roadmap.length, 6);
    assert.equal(savedGoal.roadmap[1].video_urls.length, 0);
  });

  it("F-04: enforces generous safety caps and rejects malformed /recommend entries without crashing", async () => {
    const session = await createAuthedSession();
    const hugeDescription = "X".repeat(6500);

    const oversizedVideos = Array.from({ length: 25 }, (_, idx) => ({
      title: `Video ${idx + 1}`,
      url: `https://www.youtube.com/watch?v=dQw4w9WgX${String(idx).padStart(2, "0")}`,
      description: idx === 0 ? hugeDescription : "Normal desc",
      channel: idx === 0 ? { nested: "bad-object" } : "Valid Channel",
      key_concepts: Array.from({ length: 30 }, (__, k) => `concept-${k}`),
    }));
    // Inject malformed non-object & bad-type entries before valid items
    oversizedVideos.unshift(null, { title: { bad: true }, url: "https://example.com" }, { title: "Bad URL", url: "ftp://example.com" });

    const oversizedRoadmap = Array.from({ length: 35 }, (_, idx) => ({
      step_number: idx === 0 ? "not-a-number" : idx + 1,
      title: `Step ${idx + 1}`,
      description: idx === 0 ? hugeDescription : "Step desc",
      concepts: "not-an-array",
      video_urls: ["javascript:alert(1)", "https://youtu.be/dQw4w9WgXcQ"],
    }));
    oversizedRoadmap.unshift(42, { title: "   " });

    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.startsWith("http://python-ai.local/recommend")) {
        return new Response(
          JSON.stringify({
            session_id: "   ",
            videos: oversizedVideos,
            roadmap: oversizedRoadmap,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (u.includes("generativelanguage.googleapis.com")) {
        const promptText = JSON.stringify(JSON.parse(opts.body));
        if (promptText.includes("FIRST step")) {
          return new Response(
            JSON.stringify({
              candidates: [{
                content: {
                  parts: [{
                    text: JSON.stringify({
                      title: "Step One",
                      description: "Overview",
                      type: "learn",
                      timeInHours: 3,
                    }),
                  }],
                },
              }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    title: "Daily Action",
                    description: "Practice",
                  }),
                }],
              },
            }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(url, opts);
    };

    const res = await fetch(`${baseUrl}/goal/create`, {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify({
        name: "Resilience Engineering",
        category: "skill",
        pacePreference: "medium",
      }),
    });

    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.data.roadmapId, null);
    assert.equal(json.data.resources.length, 20);
    assert.equal(json.data.resources[0].description.length, 5000);
    assert.equal(json.data.resources[0].channel, undefined);
    assert.equal(json.data.resources[0].key_concepts.length, 25);

    const savedGoal = await Goal.findById(json.data.goal.goalId).lean();
    assert.equal(savedGoal.roadmap.length, 30);
    assert.equal(savedGoal.roadmap[0].step_number, 1);
    assert.equal(savedGoal.roadmap[0].description.length, 5000);
    assert.deepEqual(savedGoal.roadmap[0].concepts, []);
    assert.deepEqual(savedGoal.roadmap[0].video_urls, ["https://youtu.be/dQw4w9WgXcQ"]);
  });

  it("F-11: sanitizes upstream Python error payloads on /api/v1/ai/* without leaking internal details", async () => {
    const session = await createAuthedSession();

    // Case 1: Upstream 500 JSON containing internal stack trace & DB info
    globalThis.fetch = async (url, opts) => {
      if (String(url).startsWith("http://python-ai.local/recommend")) {
        return new Response(
          JSON.stringify({
            detail: "psycopg2.OperationalError: password authentication failed SECRET_INTERNAL_TRACE",
            traceback: "File /app/main.py line 42",
          }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(url, opts);
    };

    const res500 = await fetch(`${baseUrl}/ai/recommend`, {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify({ goal: "Learn Security" }),
    });
    assert.equal(res500.status, 502);
    const body500 = await res500.json();
    assert.equal(body500.success, false);
    assert.equal(JSON.stringify(body500).includes("SECRET_INTERNAL_TRACE"), false);
    assert.equal(JSON.stringify(body500).includes("traceback"), false);

    // Case 2: Upstream 422 JSON containing raw validation dump
    globalThis.fetch = async (url, opts) => {
      if (String(url).startsWith("http://python-ai.local/recommend")) {
        return new Response(
          JSON.stringify({
            detail: [{ loc: ["body"], msg: "INTERNAL_SCHEMA_SECRET" }],
          }),
          { status: 422, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(url, opts);
    };

    const res422 = await fetch(`${baseUrl}/ai/recommend`, {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify({ goal: "Learn Security" }),
    });
    assert.equal(res422.status, 422);
    const body422 = await res422.json();
    assert.equal(body422.success, false);
    assert.equal(JSON.stringify(body422).includes("INTERNAL_SCHEMA_SECRET"), false);
  });

  it("F-11: createGoal keeps 60s timeout and still succeeds with Gemini fallback when /recommend fails or times out", async () => {
    const session = await createAuthedSession();
    let observedAbortTimeout = null;
    const origSetTimeout = globalThis.setTimeout;

    // Spy on setTimeout duration passed in createGoal without delaying execution
    globalThis.setTimeout = (fn, ms, ...args) => {
      if (ms === 60000) observedAbortTimeout = ms;
      return origSetTimeout(fn, ms, ...args);
    };

    try {
      // Simulate /recommend timing out (AbortError) and Gemini providing fallback
      globalThis.fetch = async (url, opts) => {
        const u = String(url);
        if (u.startsWith("http://python-ai.local/recommend")) {
          const err = new Error("The operation was aborted");
          err.name = "AbortError";
          throw err;
        }
        if (u.includes("generativelanguage.googleapis.com")) {
          const promptText = JSON.stringify(JSON.parse(opts.body));
          if (promptText.includes("FIRST step")) {
            return new Response(
              JSON.stringify({
                candidates: [{
                  content: {
                    parts: [{
                      text: JSON.stringify({
                        title: "Initial Step",
                        description: "First milestone",
                        type: "learn",
                        timeInHours: 2,
                      }),
                    }],
                  },
                }],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          if (promptText.includes("search resources")) {
            return new Response(
              JSON.stringify({
                candidates: [{
                  content: {
                    parts: [{
                      text: JSON.stringify({
                        roadmap: [{ step_number: 1, title: "Fallback Step", description: "Via Gemini" }],
                        resources: [
                          {
                            title: "Fallback Safe Resource",
                            url: "https://www.youtube.com/results?search_query=nodejs",
                          },
                          {
                            title: "Fallback Evil Resource",
                            url: "javascript:alert(1)",
                          },
                        ],
                      }),
                    }],
                  },
                }],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          return new Response(
            JSON.stringify({
              candidates: [{
                content: {
                  parts: [{
                    text: JSON.stringify({
                      title: "Action 1",
                      description: "Complete practice task",
                    }),
                  }],
                },
              }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return origFetch(url, opts);
      };

      const res = await fetch(`${baseUrl}/goal/create`, {
        method: "POST",
        headers: session.headers,
        body: JSON.stringify({
          name: "Backend Engineering",
          category: "career",
          pacePreference: "fast",
        }),
      });

      assert.equal(res.status, 201);
      assert.equal(observedAbortTimeout, 60000, "createGoal must keep the 60s timeout");
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(json.data.resources.length, 1);
      assert.equal(json.data.resources[0].url, "https://www.youtube.com/results?search_query=nodejs");
      const savedGoal = await Goal.findById(json.data.goal.goalId);
      assert.equal(savedGoal.roadmap.length, 1);
      assert.equal(savedGoal.resources.length, 1);
    } finally {
      globalThis.setTimeout = origSetTimeout;
    }
  });
});
