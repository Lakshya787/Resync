import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { QUIZ_EVAL_FIXTURES } from "./fixtures/quizEvalTranscripts.js";
import {
  evaluateQuizByRules,
  judgeQuizWithLLM,
} from "../src/services/quizEval.service.js";
import {
  generateStructuredAI,
} from "../src/services/gemini.service.js";
import {
  QuizQuestionsResponseSchema,
  QuizQuestionsZodSchema,
} from "../src/schemas/ai.schemas.js";
import {
  generateQuizPrompt,
  QUIZ_SYSTEM_INSTRUCTION,
} from "../src/prompts/quizPrompts.js";

const origFetch = globalThis.fetch;
const origPrimaryKey = process.env.GEMINI_API_KEY;

afterEach(() => {
  globalThis.fetch = origFetch;
  if (origPrimaryKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = origPrimaryKey;
});

describe("Quiz LLM Evals (Rule Checks + LLM Judge)", () => {
  it("passes rule checks (4 options, valid answerIndex, topic tags) and LLM judge across all fixed golden transcripts", async () => {
    process.env.GEMINI_API_KEY = "eval-test-key";

    for (const fixture of QUIZ_EVAL_FIXTURES) {
      globalThis.fetch = async (url, opts = {}) => {
        const body = JSON.parse(opts.body);
        const isJudge = JSON.stringify(body).includes("Evaluate the generated quiz");
        return new Response(
          JSON.stringify({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify(
                    isJudge
                      ? {
                          overallScore: 5,
                          groundedInTranscript: true,
                          clearQuestions: true,
                          accurateAnswers: true,
                          pass: true,
                          feedback: `All 5 questions for ${fixture.id} match the transcript cleanly.`,
                        }
                      : fixture.sampleQuiz
                  ),
                }],
              },
            }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      };

      const prompt = generateQuizPrompt(fixture.transcript, fixture.difficulty);
      const questions = await generateStructuredAI(prompt, {
        systemInstruction: QUIZ_SYSTEM_INSTRUCTION,
        responseSchema: QuizQuestionsResponseSchema,
        zodSchema: QuizQuestionsZodSchema,
        operation: "quiz_generate",
        maxRetries: 1,
      });

      const ruleReport = evaluateQuizByRules(questions, {
        minQuestions: 5,
        maxQuestions: 5,
        exactOptionsCount: 4,
      });

      assert.equal(
        ruleReport.passed,
        true,
        `${fixture.id} failed rule evals: ${ruleReport.failures.join("; ")}`
      );
      assert.equal(ruleReport.score, 1);
      assert.equal(ruleReport.answerIndices.length, 5);
      assert.equal(ruleReport.answerIndices.every((idx) => idx >= 0 && idx < 4), true);

      const judgeReport = await judgeQuizWithLLM({
        transcript: fixture.transcript,
        difficulty: fixture.difficulty,
        questions,
      });

      assert.equal(judgeReport.pass, true);
      assert.equal(judgeReport.overallScore >= 4, true);
      assert.equal(judgeReport.groundedInTranscript, true);
      assert.equal(judgeReport.accurateAnswers, true);
    }
  });

  it("rule evaluator rejects missing options, duplicate options, invalid answerIndex, and generic topics", () => {
    const badQuiz = [
      {
        question: "What is React?",
        options: ["Library", "Library", "Framework", "Compiler"],
        answer: "NotAnOption",
        topic: "General",
        explanation: "",
      },
      {
        question: "Second question with 3 options?",
        options: ["A", "B", "C"],
        answer: "A",
        topic: "Valid Topic",
        explanation: "Has explanation.",
      },
    ];

    const report = evaluateQuizByRules(badQuiz, {
      minQuestions: 2,
      maxQuestions: 5,
      exactOptionsCount: 4,
    });

    assert.equal(report.passed, false);
    assert.equal(report.answerIndices[0], -1);
    assert.equal(report.failures.some((f) => f.includes("duplicates")), true);
    assert.equal(report.failures.some((f) => f.includes("answerIndex=-1")), true);
    assert.equal(report.failures.some((f) => f.includes("topic tag")), true);
    assert.equal(report.failures.some((f) => f.includes("expected 4 options")), true);
  });

  it(
    "live Gemini quiz evals (set RUN_LIVE_EVALS=1 with real GEMINI_API_KEY to execute)",
    { skip: process.env.RUN_LIVE_EVALS !== "1" },
    async () => {
      for (const fixture of QUIZ_EVAL_FIXTURES) {
        const prompt = generateQuizPrompt(fixture.transcript, fixture.difficulty);
        const questions = await generateStructuredAI(prompt, {
          systemInstruction: QUIZ_SYSTEM_INSTRUCTION,
          responseSchema: QuizQuestionsResponseSchema,
          zodSchema: QuizQuestionsZodSchema,
          operation: "quiz_generate",
        });

        const ruleReport = evaluateQuizByRules(questions, {
          minQuestions: 5,
          maxQuestions: 5,
          exactOptionsCount: 4,
        });
        assert.equal(ruleReport.passed, true, ruleReport.failures.join("; "));

        const judgeReport = await judgeQuizWithLLM({
          transcript: fixture.transcript,
          difficulty: fixture.difficulty,
          questions,
        });
        assert.equal(judgeReport.pass, true, judgeReport.feedback);
      }
    }
  );
});
