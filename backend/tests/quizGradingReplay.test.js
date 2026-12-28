import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";

// Set required test env vars before importing app
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "batch1-test-jwt-secret-only";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.GEMINI_API_KEY = "batch1-test-gemini-key";
process.env.BREVO_API_KEY = "batch1-test-brevo-key";

const { app } = await import("../src/app.js");
const { User } = await import("../src/models/user.model.js");
const { QuizResult } = await import("../src/models/QuizResult.js");

const SAMPLE_QUESTIONS = [
  {
    id: "q1",
    question: "What does Node test runner provide?",
    options: ["A) Mocking", "B) Assertions", "C) Both", "D) None"],
    answer: "C) Both",
    topic: "Node Testing",
    explanation: "Node's built-in test runner pairs with assert.",
  },
  {
    id: "q2",
    question: "What seals quiz answers on the server?",
    options: ["A) Base64", "B) AES-256-GCM", "C) Plaintext", "D) ROT13"],
    answer: "B) AES-256-GCM",
    topic: "Quiz Security",
    explanation: "quizController uses AES-256-GCM.",
  },
  {
    id: "q3",
    question: "Which status prevents quiz replay?",
    options: ["A) 200", "B) 201", "C) 409", "D) 500"],
    answer: "C) 409",
    topic: "HTTP Status",
    explanation: "Duplicate quizSessionId returns 409 Conflict.",
  },
];

let mongod;
let server;
let baseUrl;
const origFetch = globalThis.fetch;

const makeAuthCookies = async ({ emailPrefix = "quizuser", usernamePrefix = "quizuser" } = {}) => {
  const unique = crypto.randomBytes(4).toString("hex");
  const user = await User.create({
    fullname: "Quiz Tester",
    username: `${usernamePrefix}_${unique}`,
    email: `${emailPrefix}_${unique}@example.com`,
    password: "Password123!",
    isVerified: true,
    tokenVersion: 0,
  });

  const jwtToken = jwt.sign(
    { userId: user._id.toString(), tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
  const csrfToken = crypto.randomBytes(32).toString("hex");

  return {
    user,
    csrfToken,
    cookieHeader: `token=${jwtToken}; csrfToken=${csrfToken}`,
  };
};

describe("Quiz generation, server-side grading, and replay prevention (MongoMemoryServer)", () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(), { dbName: "resync_test" });
    await User.syncIndexes();
    await QuizResult.syncIndexes();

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
    await QuizResult.deleteMany({});
    await User.deleteMany({});

    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(SAMPLE_QUESTIONS) }] } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(url, opts);
    };
  });

  it("strips answers & explanations from /quiz/generate and evaluates single answers via /quiz/check-answer", async () => {
    const auth = await makeAuthCookies();

    const genRes = await fetch(`${baseUrl}/quiz/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookieHeader,
        "X-CSRF-Token": auth.csrfToken,
      },
      body: JSON.stringify({
        transcript: "This transcript explains Node testing, AES-256-GCM sealing, and HTTP 409 conflict codes.",
        difficulty: "Medium",
      }),
    });
    assert.equal(genRes.status, 200);
    const genData = await genRes.json();

    assert.equal(genData.success, true);
    assert.ok(typeof genData.quizToken === "string" && genData.quizToken.split(".").length === 3);
    assert.equal(genData.questions.length, 3);
    for (const q of genData.questions) {
      assert.equal("answer" in q, false, "answer must not be exposed on /quiz/generate");
      assert.equal("explanation" in q, false, "explanation must not be exposed on /quiz/generate");
    }

    const checkWrong = await fetch(`${baseUrl}/quiz/check-answer`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookieHeader,
        "X-CSRF-Token": auth.csrfToken,
      },
      body: JSON.stringify({
        quizToken: genData.quizToken,
        questionIndex: 0,
        selectedOption: "A) Mocking",
      }),
    });
    assert.equal(checkWrong.status, 200);
    const wrongBody = await checkWrong.json();
    assert.equal(wrongBody.isCorrect, false);
    assert.equal(wrongBody.answer, "C) Both");

    const checkRight = await fetch(`${baseUrl}/quiz/check-answer`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookieHeader,
        "X-CSRF-Token": auth.csrfToken,
      },
      body: JSON.stringify({
        quizToken: genData.quizToken,
        questionIndex: 1,
        selectedOption: "B) AES-256-GCM",
      }),
    });
    assert.equal(checkRight.status, 200);
    const rightBody = await checkRight.json();
    assert.equal(rightBody.isCorrect, true);
  });

  it("grades answers strictly on the server (ignoring fake client scores/topics) and canonicalizes videoUrl", async () => {
    const auth = await makeAuthCookies();

    const genRes = await fetch(`${baseUrl}/quiz/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookieHeader,
        "X-CSRF-Token": auth.csrfToken,
      },
      body: JSON.stringify({
        transcript: "Transcript content for grading test.",
        difficulty: "Easy",
      }),
    });
    const { quizToken } = await genRes.json();

    // Send 1 right, 2 wrong, while attempting to spoof score: 3, wrongTopics: []
    const saveRes = await fetch(`${baseUrl}/quiz/result`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookieHeader,
        "X-CSRF-Token": auth.csrfToken,
      },
      body: JSON.stringify({
        quizToken,
        videoId: "dQw4w9WgXcQ",
        videoUrl: "https://youtu.be/dQw4w9WgXcQ",
        answers: ["C) Both", "A) Base64", "A) 200"],
        score: 3,
        total: 10,
        wrongTopics: [],
        watchedTill: 120,
        isCompleted: true,
      }),
    });

    assert.equal(saveRes.status, 201);
    const saved = await saveRes.json();
    assert.equal(saved.result.score, 1);
    assert.equal(saved.result.total, 3);
    assert.deepEqual(saved.result.wrongTopics, ["Quiz Security", "HTTP Status"]);
    assert.equal(saved.result.videoUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

    // Cross-user submission of User A's quizToken must fail
    const otherUser = await makeAuthCookies({ emailPrefix: "other", usernamePrefix: "other" });
    const hijackRes = await fetch(`${baseUrl}/quiz/result`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: otherUser.cookieHeader,
        "X-CSRF-Token": otherUser.csrfToken,
      },
      body: JSON.stringify({
        quizToken,
        videoId: "dQw4w9WgXcQ",
        answers: ["C) Both", "B) AES-256-GCM", "C) 409"],
      }),
    });
    assert.equal(hijackRes.status, 400);
  });

  it("allows only one success when two simultaneous /quiz/result submissions replay the same quizToken", async () => {
    const auth = await makeAuthCookies();

    const genRes = await fetch(`${baseUrl}/quiz/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookieHeader,
        "X-CSRF-Token": auth.csrfToken,
      },
      body: JSON.stringify({
        transcript: "Transcript content for simultaneous replay race test.",
        difficulty: "Hard",
      }),
    });
    const { quizToken } = await genRes.json();

    const submitOnce = () =>
      fetch(`${baseUrl}/quiz/result`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: auth.cookieHeader,
          "X-CSRF-Token": auth.csrfToken,
        },
        body: JSON.stringify({
          quizToken,
          videoId: "dQw4w9WgXcQ",
          answers: ["C) Both", "B) AES-256-GCM", "C) 409"],
        }),
      });

    const [res1, res2] = await Promise.all([submitOnce(), submitOnce()]);
    const statuses = [res1.status, res2.status].sort((a, b) => a - b);

    assert.deepEqual(statuses, [201, 409], `Expected [201, 409], got ${JSON.stringify(statuses)}`);

    const storedCount = await QuizResult.countDocuments({ userId: auth.user._id.toString() });
    assert.equal(storedCount, 1);
  });

  it("sends responseSchema to Gemini on /quiz/generate and returns 502 when Zod validation rejects malformed quiz output", async () => {
    const auth = await makeAuthCookies();
    let capturedGenerationConfig = null;

    globalThis.fetch = async (url, opts) => {
      if (String(url).includes("generativelanguage.googleapis.com")) {
        capturedGenerationConfig = JSON.parse(opts.body).generationConfig;
        return new Response(
          JSON.stringify({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify([
                    {
                      id: "q1",
                      question: "Valid question?",
                      options: ["A", "B", "C", "D"],
                      answer: "NOT_IN_OPTIONS",
                      topic: "Testing",
                      explanation: "Mismatch should fail Zod refine.",
                    },
                  ]),
                }],
              },
            }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return origFetch(url, opts);
    };

    const res = await fetch(`${baseUrl}/quiz/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookieHeader,
        "X-CSRF-Token": auth.csrfToken,
      },
      body: JSON.stringify({
        transcript: "Transcript content verifying Gemini responseSchema and Zod check.",
        difficulty: "Medium",
      }),
    });

    assert.equal(capturedGenerationConfig?.responseMimeType, "application/json");
    assert.equal(capturedGenerationConfig?.responseSchema?.type, "ARRAY");
    assert.equal(res.status, 502);
    const json = await res.json();
    assert.equal(json.message, "AI returned malformed quiz format");
  });
});
