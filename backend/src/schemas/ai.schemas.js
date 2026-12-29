import { Type } from "@google/genai";
import { z } from "zod";

const positiveFiniteNumber = z
  .union([
    z.number(),
    z
      .string()
      .trim()
      .min(1)
      .transform((s) => Number(s)),
  ])
  .pipe(z.number().finite().positive().max(1000));

const clampedOptionalString = (maxLen, fallback = "") =>
  z
    .unknown()
    .optional()
    .transform((val) => {
      if (typeof val !== "string") return fallback;
      const trimmed = val.trim();
      return trimmed ? trimmed.slice(0, maxLen) : fallback;
    });

const clampedStringArray = (itemMaxLen, maxItems) =>
  z
    .unknown()
    .optional()
    .transform((val) => {
      if (!Array.isArray(val)) return [];
      return val
        .filter((item) => typeof item === "string" && item.trim())
        .map((item) => item.trim().slice(0, itemMaxLen))
        .slice(0, maxItems);
    });

/* ======================================================
LEARNING STEP (FIRST STEP & NEXT STEP)
====================================================== */

export const LearningStepResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    type: {
      type: Type.STRING,
      enum: ["learn", "project", "revision", "specialization"],
    },
    timeInHours: { type: Type.NUMBER },
  },
  required: ["title", "description", "type", "timeInHours"],
};

export const LearningStepZodSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().min(1).max(3000),
  type: z.enum(["learn", "project", "revision", "specialization"]),
  timeInHours: positiveFiniteNumber,
});

/* ======================================================
GOAL ROADMAP & RESOURCES
====================================================== */

export const GoalRoadmapAndResourcesResponseSchema = {
  type: Type.OBJECT,
  properties: {
    roadmap: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          step_number: { type: Type.INTEGER },
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          difficulty: { type: Type.STRING },
          concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["step_number", "title", "description", "difficulty", "concepts"],
      },
    },
    resources: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          search_query: { type: Type.STRING },
          description: { type: Type.STRING },
          difficulty_level: { type: Type.STRING },
          reason: { type: Type.STRING },
          key_concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          "title",
          "search_query",
          "description",
          "difficulty_level",
          "reason",
          "key_concepts",
        ],
      },
    },
  },
  required: ["roadmap", "resources"],
};

export const GoalRoadmapAndResourcesZodSchema = z.object({
  roadmap: z.array(z.unknown()).optional().default([]),
  resources: z.array(z.unknown()).optional().default([]),
});

export const RoadmapStepItemZodSchema = z.object({
  step_number: z.unknown().optional(),
  title: z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, 200)),
  description: clampedOptionalString(1000, ""),
  difficulty: clampedOptionalString(50, "beginner"),
  concepts: clampedStringArray(100, 10),
});

export const GoalResourceItemZodSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, 200)),
  search_query: z.unknown().optional(),
  url: z.unknown().optional(),
  description: clampedOptionalString(500, ""),
  difficulty_level: clampedOptionalString(50, "beginner"),
  reason: clampedOptionalString(300, ""),
  key_concepts: clampedStringArray(100, 10),
});

/* ======================================================
DAILY ACTIONS (FIRST ACTION & NEXT ACTION)
====================================================== */

export const DailyActionResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
  },
  required: ["title", "description"],
};

export const DailyActionZodSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z
    .string()
    .trim()
    .transform((s) => s.slice(0, 3000))
    .optional()
    .default(""),
});

/* ======================================================
QUIZ QUESTIONS
====================================================== */

export const QuizQuestionsResponseSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      id: { type: Type.STRING },
      question: { type: Type.STRING },
      options: { type: Type.ARRAY, items: { type: Type.STRING } },
      answer: { type: Type.STRING },
      topic: { type: Type.STRING },
      explanation: { type: Type.STRING },
    },
    required: ["id", "question", "options", "answer", "topic", "explanation"],
  },
};

export const QuizQuestionZodSchema = z
  .object({
    id: z
      .union([z.string().trim().min(1), z.number().finite().transform(String)])
      .optional(),
    question: z.string().trim().min(1),
    options: z.array(z.string().trim().min(1)).min(2).max(8),
    answer: z.string().trim().min(1),
    topic: clampedOptionalString(60, "General"),
    explanation: clampedOptionalString(1000, ""),
  })
  .refine((q) => q.options.includes(q.answer), {
    message: "Quiz question answer must exactly match one of the options",
  });

export const QuizQuestionsZodSchema = z
  .array(QuizQuestionZodSchema)
  .min(1)
  .max(10)
  .transform((questions) =>
    questions.map((q, idx) => ({
      ...q,
      id: q.id ?? String(idx + 1),
    }))
  );

/* ======================================================
QUIZ EVAL LLM JUDGE
====================================================== */

export const QuizEvalJudgeResponseSchema = {
  type: Type.OBJECT,
  properties: {
    overallScore: { type: Type.INTEGER },
    groundedInTranscript: { type: Type.BOOLEAN },
    clearQuestions: { type: Type.BOOLEAN },
    accurateAnswers: { type: Type.BOOLEAN },
    pass: { type: Type.BOOLEAN },
    feedback: { type: Type.STRING },
  },
  required: [
    "overallScore",
    "groundedInTranscript",
    "clearQuestions",
    "accurateAnswers",
    "pass",
    "feedback",
  ],
};

export const QuizEvalJudgeZodSchema = z.object({
  overallScore: z.number().int().min(1).max(5),
  groundedInTranscript: z.boolean(),
  clearQuestions: z.boolean(),
  accurateAnswers: z.boolean(),
  pass: z.boolean(),
  feedback: z.string().trim().min(1).max(500),
});
