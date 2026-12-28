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

const { app } = await import("../src/app.js");
const { User } = await import("../src/models/user.model.js");
const { Goal } = await import("../src/models/goal.model.js");
const { UserGoal } = await import("../src/models/userGoal.model.js");
const { LearningStep } = await import("../src/models/learningStep.model.js");
const { UserActiveStep } = await import("../src/models/userActiveStep.model.js");
const { Action } = await import("../src/models/action.model.js");
const { ProjectSubmission } = await import("../src/models/projectSubmission.model.js");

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

describe("Goal Gemini Resource Sanitization & Cleanup", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(), { dbName: "resync_test_goal_cleanup" });
    await Promise.all([
      User.syncIndexes(),
      Goal.syncIndexes(),
      UserGoal.syncIndexes(),
      LearningStep.syncIndexes(),
      UserActiveStep.syncIndexes(),
      Action.syncIndexes(),
      ProjectSubmission.syncIndexes(),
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
      ProjectSubmission.deleteMany({}),
      Action.deleteMany({}),
      UserActiveStep.deleteMany({}),
      LearningStep.deleteMany({}),
      UserGoal.deleteMany({}),
      Goal.deleteMany({}),
      User.deleteMany({}),
    ]);
  });

  it("uses Gemini directly (never external /recommend) and strips unsafe URLs from resources and roadmap", async () => {
    const session = await createAuthedSession();
    let externalFetchCalled = false;

    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.includes("/recommend")) {
        externalFetchCalled = true;
        throw new Error("Should not call external /recommend");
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
        if (promptText.includes("search recommendations")) {
          return new Response(
            JSON.stringify({
              candidates: [{
                content: {
                  parts: [{
                    text: JSON.stringify({
                      roadmap: [
                        {
                          step_number: 1,
                          title: "Foundations",
                          description: "Core concepts",
                          difficulty: "beginner",
                          concepts: ["HTTP", "TLS"],
                          video_urls: [
                            "javascript:void(0)",
                            "https://youtu.be/dQw4w9WgXcQ",
                          ],
                        },
                        { title: "   " },
                        null,
                      ],
                      resources: [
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
                          title: "Hallucinated Watch URL",
                          url: "https://www.youtube.com/watch?v=INVENTED123",
                          description: "Invented video URL",
                        },
                        {
                          title: "Safe YouTube Search",
                          search_query: "node security express cookies",
                          description: "Legit tutorial search",
                          channel: "Invented Channel",
                          duration: "45:00",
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
    assert.equal(externalFetchCalled, false);
    const json = await res.json();
    assert.equal(json.data.resources.length, 2);
    assert.equal(
      json.data.resources[0].url,
      "https://www.youtube.com/results?search_query=Hallucinated+Watch+URL"
    );
    assert.equal(
      json.data.resources[1].url,
      "https://www.youtube.com/results?search_query=node+security+express+cookies"
    );
    assert.equal(json.data.resources[0].channel, undefined);
    assert.equal(json.data.resources[0].duration, undefined);
    assert.equal(json.data.resources[1].channel, undefined);
    assert.equal(json.data.resources[1].duration, undefined);

    const savedGoal = await Goal.findById(json.data.goal.goalId);
    assert.equal(savedGoal.resources.length, 2);
    assert.equal(savedGoal.resources[1].channel, undefined);
    assert.equal(savedGoal.resources[1].duration, undefined);
    assert.equal(savedGoal.roadmap.length, 1);
    assert.deepEqual(savedGoal.roadmap[0].video_urls, []);
  });

  it("createGoal still succeeds with empty roadmap/resources if Gemini roadmap generation fails", async () => {
    const session = await createAuthedSession();

    globalThis.fetch = async (url, opts) => {
      const u = String(url);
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
        if (promptText.includes("search recommendations")) {
          return new Response(JSON.stringify({ error: { message: "Upstream error" } }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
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
    const json = await res.json();
    assert.equal(json.success, true);
    assert.deepEqual(json.data.resources, []);

    const savedGoal = await Goal.findById(json.data.goal.goalId);
    assert.deepEqual(savedGoal.roadmap, []);
    assert.deepEqual(savedGoal.resources, []);
  });

  it("removed /api/v1/ai routes return 404", async () => {
    const session = await createAuthedSession();

    const [getRes, postRes] = await Promise.all([
      fetch(`${baseUrl}/ai/mentor`, { headers: session.headers }),
      fetch(`${baseUrl}/ai/recommend`, {
        method: "POST",
        headers: session.headers,
        body: JSON.stringify({ goal: "Test" }),
      }),
    ]);

    assert.equal(getRes.status, 404);
    assert.equal(postRes.status, 404);
  });

  it("omits removed ProjectSubmission.approved and LearningStep/Action.skill fields", async () => {
    const session = await createAuthedSession();
    const goal = await Goal.create({
      name: "Ship Portfolio",
      category: "skill",
      createdBy: session.user._id,
    });
    const userGoal = await UserGoal.create({
      user: session.user._id,
      goal: goal._id,
      pacePreference: "medium",
      status: "active",
    });
    const step = await LearningStep.create({
      goal: goal._id,
      sequence: 1,
      title: "Build Demo App",
      type: "project",
      estimatedDays: 3,
    });
    await UserActiveStep.create({
      user: session.user._id,
      goal: goal._id,
      step: step._id,
      status: "active",
      deadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    });

    assert.equal("skill" in LearningStep.schema.paths, false);
    assert.equal("skill" in Action.schema.paths, false);
    assert.equal("approved" in ProjectSubmission.schema.paths, false);

    const submitRes = await fetch(`${baseUrl}/project/submit`, {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify({
        repoLink: "https://github.com/example/demo-app",
        description: "Built and deployed demo app",
      }),
    });
    assert.equal(submitRes.status, 201);

    const historyRes = await fetch(`${baseUrl}/project/history`, {
      headers: session.headers,
    });
    assert.equal(historyRes.status, 200);
    const historyJson = await historyRes.json();
    assert.equal(historyJson.data.length, 1);
    assert.equal("approved" in historyJson.data[0], false);
  });
});
