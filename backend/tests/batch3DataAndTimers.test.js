import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "batch3-data-timer-test-secret";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.GEMINI_API_KEY = "batch3-test-gemini-key";
process.env.BREVO_API_KEY = "batch3-test-brevo-key";

const { app } = await import("../src/app.js");
const { generateNextAction } = await import("../src/services/action.service.js");
const { createNextStepForUser } = await import("../src/services/step.service.js");
const { User } = await import("../src/models/user.model.js");
const { Goal } = await import("../src/models/goal.model.js");
const { UserGoal } = await import("../src/models/userGoal.model.js");
const { LearningStep } = await import("../src/models/learningStep.model.js");
const { UserActiveStep } = await import("../src/models/userActiveStep.model.js");
const { Action } = await import("../src/models/action.model.js");
const { ProjectSubmission } = await import("../src/models/projectSubmission.model.js");
const { QuizResult } = await import("../src/models/QuizResult.js");

let mongod;
let server;
let baseUrl;
const origFetch = globalThis.fetch;

const createAuthedSession = async () => {
  const unique = crypto.randomBytes(4).toString("hex");
  const user = await User.create({
    fullname: "Batch Three",
    username: `b3_${unique}`,
    email: `b3_${unique}@example.com`,
    password: "Password123!",
    isVerified: true,
    hasCompletedOnboarding: true,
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

describe("Batch 3 Data & Timer Fixes (F-05 to F-10)", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(), { dbName: "resync_test_batch3" });
    await Promise.all([
      User.syncIndexes(),
      Goal.syncIndexes(),
      UserGoal.syncIndexes(),
      LearningStep.syncIndexes(),
      UserActiveStep.syncIndexes(),
      Action.syncIndexes(),
      ProjectSubmission.syncIndexes(),
      QuizResult.syncIndexes(),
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
      QuizResult.deleteMany({}),
      ProjectSubmission.deleteMany({}),
      Action.deleteMany({}),
      UserActiveStep.deleteMany({}),
      LearningStep.deleteMany({}),
      UserGoal.deleteMany({}),
      Goal.deleteMany({}),
      User.deleteMany({}),
    ]);
  });

  it("F-10: generateNextAction revises weak topics from only the newest 10 quizzes, replacing older topics", async () => {
    const { user } = await createAuthedSession();
    const goal = await Goal.create({
      name: "React Mastery",
      category: "skill",
      createdBy: user._id,
    });
    const step = await LearningStep.create({
      goal: goal._id,
      title: "React Rendering",
      description: "State and effects",
      type: "learn",
      estimatedDays: 6,
      sequence: 1,
    });
    const activeStep = await UserActiveStep.create({
      user: user._id,
      goal: goal._id,
      step: step._id,
      deadline: new Date(Date.now() + 86400000),
      status: "active",
    });

    // Seed 4 completed actions so nextSequence === 5 (triggers revisionFocus)
    for (let seq = 1; seq <= 4; seq++) {
      await Action.create({
        user: user._id,
        userActiveStep: activeStep._id,
        step: step._id,
        title: `Previous Action ${seq}`,
        sequence: seq,
        estimatedMinutes: 60,
        minRequiredMinutes: 48,
        status: "completed",
      });
    }

    // Seed 2 old quizzes (outside newest 10) with older wrong topics
    const now = Date.now();
    await QuizResult.create([
      {
        userId: user._id.toString(),
        quizSessionId: `old-sess-1-${crypto.randomUUID()}`,
        videoId: "oldVid00001",
        score: 1,
        total: 5,
        wrongTopics: ["OldLegacyLoops", "OldLegacyVariables"],
        createdAt: new Date(now - 30 * 86400000),
      },
      {
        userId: user._id.toString(),
        quizSessionId: `old-sess-2-${crypto.randomUUID()}`,
        videoId: "oldVid00002",
        score: 1,
        total: 5,
        wrongTopics: ["OldLegacyScope"],
        createdAt: new Date(now - 25 * 86400000),
      },
    ]);

    // Seed 10 newer quizzes with fresh wrong topics (and some clean scores)
    const newerQuizzes = Array.from({ length: 10 }, (_, idx) => ({
      userId: user._id.toString(),
      quizSessionId: `new-sess-${idx}-${crypto.randomUUID()}`,
      videoId: `newVid0000${idx}`,
      score: idx === 9 ? 2 : 5,
      total: 5,
      wrongTopics: idx === 9 ? ["RecentHooks", "RecentContextAPI"] : [],
      createdAt: new Date(now - (10 - idx) * 3600000),
    }));
    await QuizResult.create(newerQuizzes);

    let capturedPrompt = "";
    globalThis.fetch = async (url, opts) => {
      if (String(url).includes("generativelanguage.googleapis.com")) {
        capturedPrompt = JSON.stringify(JSON.parse(opts.body));
        return new Response(
          JSON.stringify({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    title: "Revise RecentHooks & Context",
                    description: "Practice custom hooks and Context API.",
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

    const action = await generateNextAction(activeStep._id);
    assert.equal(action.sequence, 5);
    assert.equal(capturedPrompt.includes("RecentHooks"), true);
    assert.equal(capturedPrompt.includes("RecentContextAPI"), true);
    assert.equal(capturedPrompt.includes("OldLegacyLoops"), false);
    assert.equal(capturedPrompt.includes("OldLegacyVariables"), false);
    assert.equal(capturedPrompt.includes("OldLegacyScope"), false);
  });

  it("F-05: getGoals returns saved pacePreference and pauseGoal saves elapsed tracked minutes while clearing lastSessionStart", async () => {
    const session = await createAuthedSession();
    const goal = await Goal.create({
      name: "System Programming",
      category: "skill",
      createdBy: session.user._id,
    });
    await UserGoal.create({
      user: session.user._id,
      goal: goal._id,
      pacePreference: "slow",
      status: "active",
    });
    const step = await LearningStep.create({
      goal: goal._id,
      title: "Memory Layout",
      description: "Stack vs heap",
      type: "learn",
      estimatedDays: 3,
      sequence: 1,
    });
    const activeStep = await UserActiveStep.create({
      user: session.user._id,
      goal: goal._id,
      step: step._id,
      deadline: new Date(Date.now() + 86400000),
      status: "active",
    });

    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
    const runningAction = await Action.create({
      user: session.user._id,
      userActiveStep: activeStep._id,
      step: step._id,
      title: "Read heap allocator notes",
      sequence: 1,
      estimatedMinutes: 60,
      minRequiredMinutes: 48,
      status: "in-progress",
      startedAt: fifteenMinutesAgo,
      lastSessionStart: fifteenMinutesAgo,
      totalTrackedMinutes: 5,
    });

    // 1. Check GET /goal returns saved pacePreference
    const goalsRes = await fetch(`${baseUrl}/goal`, { headers: session.headers });
    assert.equal(goalsRes.status, 200);
    const goalsJson = await goalsRes.json();
    assert.equal(goalsJson.data.length, 1);
    assert.equal(goalsJson.data[0].pacePreference, "slow");

    // 2. Pause goal -> action must reset to pending, clear lastSessionStart, and save elapsed minutes (5 + 15 = 20)
    const pauseRes = await fetch(`${baseUrl}/goal/pause`, {
      method: "PATCH",
      headers: session.headers,
    });
    assert.equal(pauseRes.status, 200);

    const updatedAction = await Action.findById(runningAction._id);
    assert.equal(updatedAction.status, "pending");
    assert.equal(updatedAction.lastSessionStart, null);
    assert.ok(updatedAction.totalTrackedMinutes >= 20, `Expected >= 20 mins, got ${updatedAction.totalTrackedMinutes}`);
  });

  it("F-06: createNextStepForUser sorts completedSteps chronologically and avoids sequence collisions with paused steps", async () => {
    const { user } = await createAuthedSession();
    const goal = await Goal.create({ name: "Algorithms", category: "skill", createdBy: user._id });
    await UserGoal.create({ user: user._id, goal: goal._id, pacePreference: "medium", status: "active" });

    const step1 = await LearningStep.create({ goal: goal._id, title: "Arrays", description: "s1", type: "learn", estimatedDays: 2, sequence: 1 });
    const step2 = await LearningStep.create({ goal: goal._id, title: "Paused LinkedList", description: "s2", type: "learn", estimatedDays: 2, sequence: 2 });

    const completed1 = await UserActiveStep.create({
      user: user._id,
      goal: goal._id,
      step: step1._id,
      deadline: new Date(),
      status: "completed",
      completedAt: new Date(),
    });
    await UserActiveStep.create({
      user: user._id,
      goal: goal._id,
      step: step2._id,
      deadline: new Date(),
      status: "paused",
    });

    await Action.create({
      user: user._id,
      userActiveStep: completed1._id,
      step: step1._id,
      title: "Solved Array Two-Sum",
      sequence: 1,
      estimatedMinutes: 60,
      minRequiredMinutes: 48,
      status: "completed",
    });

    globalThis.fetch = async (url, opts) => {
      if (String(url).includes("generativelanguage.googleapis.com")) {
        const promptText = JSON.stringify(JSON.parse(opts.body));
        if (promptText.includes("NEXT learning step")) {
          return new Response(
            JSON.stringify({
              candidates: [{
                content: {
                  parts: [{
                    text: JSON.stringify({
                      title: "Stacks and Queues",
                      description: "LIFO and FIFO structures",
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
                  text: JSON.stringify({ title: "Implement Stack", description: "Build array stack" }),
                }],
              },
            }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(url, opts);
    };

    const created = await createNextStepForUser(user._id);
    const savedStep = await LearningStep.findById(created.stepId);
    assert.equal(savedStep.sequence, 3, "Sequence must advance past paused step (2) to 3");
  });

  it("F-07, F-08 & F-09: filters action history by month, paginates project history with fallbacks, and computes concurrent dashboard stats", async () => {
    const session = await createAuthedSession();
    const userId = session.user._id;

    // Update user with stale streak (>2 days old) to verify F-09 effective streak = 0
    await User.findByIdAndUpdate(userId, {
      currentStreak: 9,
      lastActionDate: new Date(Date.now() - 4 * 86400000),
      level: 3,
      exp: 120,
    });

    const goal = await Goal.create({ name: "Web Perf", category: "skill", createdBy: userId });
    await UserGoal.create({ user: userId, goal: goal._id, pacePreference: "fast", status: "active" });

    const step1 = await LearningStep.create({ goal: goal._id, title: "Core Vitals", description: "d", type: "project", estimatedDays: 2, sequence: 1 });
    const step2 = await LearningStep.create({ goal: goal._id, title: "Bundling", description: "d", type: "project", estimatedDays: 2, sequence: 2 });
    const activeStep = await UserActiveStep.create({
      user: userId,
      goal: goal._id,
      step: step1._id,
      deadline: new Date(Date.now() + 86400000),
      status: "active",
    });

    await Action.create([
      {
        user: userId,
        userActiveStep: activeStep._id,
        step: step1._id,
        title: "December Task",
        sequence: 1,
        estimatedMinutes: 60,
        minRequiredMinutes: 48,
        status: "completed",
        completedAt: new Date("2026-12-10T10:00:00.000Z"),
      },
      {
        user: userId,
        userActiveStep: activeStep._id,
        step: step1._id,
        title: "Legacy December Task",
        sequence: 2,
        estimatedMinutes: 60,
        minRequiredMinutes: 48,
        status: "completed",
        completedAt: null,
        updatedAt: new Date("2026-12-12T10:00:00.000Z"),
      },
      {
        user: userId,
        userActiveStep: activeStep._id,
        step: step1._id,
        title: "October Task",
        sequence: 3,
        estimatedMinutes: 60,
        minRequiredMinutes: 48,
        status: "completed",
        completedAt: new Date("2026-10-15T10:00:00.000Z"),
      },
    ]);

    const missingStepId = new mongoose.Types.ObjectId();
    await ProjectSubmission.create([
      { user: userId, step: step1._id, repoLink: "https://github.com/u/p1", description: "p1" },
      { user: userId, step: step2._id, repoLink: "https://github.com/u/p2", description: "p2" },
      { user: userId, step: missingStepId, repoLink: "https://github.com/u/p3", description: "p3" },
    ]);

    // F-07: monthly filter returns December tasks (including legacy completedAt: null) and excludes October
    const actRes = await fetch(`${baseUrl}/actions/history?month=2026-12`, { headers: session.headers });
    assert.equal(actRes.status, 200);
    const actJson = await actRes.json();
    assert.equal(actJson.data.length, 2);
    const actTitles = actJson.data.map((a) => a.title);
    assert.equal(actTitles.includes("December Task"), true);
    assert.equal(actTitles.includes("Legacy December Task"), true);
    assert.equal(actTitles.includes("October Task"), false);

    // F-08: paginated project history & missing step fallback
    const projRes = await fetch(`${baseUrl}/project/history?page=1&limit=2`, { headers: session.headers });
    assert.equal(projRes.status, 200);
    const projJson = await projRes.json();
    assert.equal(projJson.data.length, 2);
    assert.equal(projJson.pagination.total, 3);
    assert.equal(projJson.pagination.hasMore, true);

    const page2Res = await fetch(`${baseUrl}/project/history?page=2&limit=2`, { headers: session.headers });
    const page2Json = await page2Res.json();
    assert.equal(page2Json.data.length, 1);
    assert.equal(page2Json.pagination.hasMore, false);

    // Confirm missing step returns fallback rather than undefined
    const allProj = [...projJson.data, ...page2Json.data];
    const orphanEntry = allProj.find((p) => p.repoLink === "https://github.com/u/p3");
    assert.equal(orphanEntry.stepName, "Untitled Project");
    assert.equal(orphanEntry.stepType, "project");

    // F-09: concurrent dashboard counts & stale streak reset to 0
    const dashRes = await fetch(`${baseUrl}/dashboard`, { headers: session.headers });
    assert.equal(dashRes.status, 200);
    const dashJson = await dashRes.json();
    assert.equal(dashJson.data.totalGoals, 1);
    assert.equal(dashJson.data.projectCount, 3);
    assert.equal(dashJson.data.streak, 0);
  });
});
