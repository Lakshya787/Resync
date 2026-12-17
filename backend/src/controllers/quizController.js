import crypto from "crypto";
import mongoose from "mongoose";
import { generateAI, parseGeminiJSON, sanitizePromptInput } from "../services/gemini.service.js";
import {
  generateQuizPrompt,
  weaknessAnalysisPrompt,
  QUIZ_SYSTEM_INSTRUCTION,
  WEAKNESS_SYSTEM_INSTRUCTION
} from "../prompts/quizPrompts.js";
import { QuizResult } from "../models/QuizResult.js";
import {
  canonicalYoutubeUrl,
  extractYoutubeVideoId,
  YOUTUBE_VIDEO_ID_REGEX
} from "../utils/youtube.js";

const DIFFICULTY_MAP = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

const QUIZ_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;

const getQuizCipherKey = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is required for quiz session sealing");
  }
  return crypto.createHash("sha256").update(secret).digest();
};

const sealQuizSession = (payload) => {
  const key = getQuizCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
};

const unsealQuizSession = (token) => {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const encrypted = Buffer.from(dataB64, "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv("aes-256-gcm", getQuizCipherKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(decrypted);
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.exp !== "number" || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
};

const validateQuizQuestions = (raw) => {
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const validated = [];
  for (let i = 0; i < raw.length && validated.length < 10; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;

    const question = typeof item.question === "string" ? item.question.trim() : "";
    const options = Array.isArray(item.options)
      ? item.options.filter((opt) => typeof opt === "string" && opt.trim()).map((opt) => opt.trim())
      : [];
    const answer = typeof item.answer === "string" ? item.answer.trim() : "";
    if (!question || options.length < 2 || !options.includes(answer)) {
      continue;
    }

    validated.push({
      id: typeof item.id === "string" || typeof item.id === "number" ? String(item.id) : String(i + 1),
      question,
      options,
      answer,
      topic: typeof item.topic === "string" && item.topic.trim() ? item.topic.trim().slice(0, 60) : "General",
      explanation: typeof item.explanation === "string" ? item.explanation.trim() : "",
    });
  }

  return validated.length > 0 ? validated : null;
};

export const generateQuiz = async (req, res) => {
  try {
    const { transcript, difficulty = "Medium" } = req.body || {};

    if (typeof transcript !== "string" || !transcript.trim()) {
      return res.status(400).json({ success: false, message: "Transcript must be a non-empty string" });
    }

    if (typeof difficulty !== "string") {
      return res.status(400).json({ success: false, message: "Difficulty must be Easy, Medium, or Hard" });
    }

    const normalizedDifficulty = DIFFICULTY_MAP[difficulty.trim().toLowerCase()];
    if (!normalizedDifficulty) {
      return res.status(400).json({ success: false, message: "Difficulty must be Easy, Medium, or Hard" });
    }

    const prompt = generateQuizPrompt(transcript, normalizedDifficulty);
    const aiResponseText = await generateAI(prompt, {
      systemInstruction: QUIZ_SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
    });

    let parsedQuestions;
    try {
      parsedQuestions = parseGeminiJSON(aiResponseText);
    } catch {
      return res.status(502).json({ success: false, message: "AI returned invalid quiz JSON" });
    }

    const fullQuestions = validateQuizQuestions(parsedQuestions);
    if (!fullQuestions) {
      return res.status(502).json({ success: false, message: "AI returned malformed quiz format" });
    }

    const quizToken = sealQuizSession({
      quizSessionId: crypto.randomUUID(),
      userId: req.user._id.toString(),
      difficulty: normalizedDifficulty,
      exp: Date.now() + QUIZ_TOKEN_TTL_MS,
      questions: fullQuestions,
    });

    const publicQuestions = fullQuestions.map(({ id, question, options, topic }) => ({
      id,
      question,
      options,
      topic,
    }));

    return res.status(200).json({ success: true, questions: publicQuestions, quizToken });
  } catch (error) {
    console.error("Quiz Generation Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to generate quiz" });
  }
};

export const checkQuizAnswer = async (req, res) => {
  try {
    const { quizToken, questionIndex, selectedOption } = req.body || {};

    const session = unsealQuizSession(quizToken);
    if (!session || session.userId !== req.user._id.toString() || !Array.isArray(session.questions)) {
      return res.status(400).json({ success: false, message: "Invalid or expired quiz session" });
    }

    if (
      !Number.isInteger(questionIndex) ||
      questionIndex < 0 ||
      questionIndex >= session.questions.length
    ) {
      return res.status(400).json({ success: false, message: "Invalid question index" });
    }

    if (typeof selectedOption !== "string" || !selectedOption.trim()) {
      return res.status(400).json({ success: false, message: "selectedOption is required" });
    }

    const q = session.questions[questionIndex];
    const isCorrect = selectedOption.trim() === q.answer;

    return res.status(200).json({
      success: true,
      isCorrect,
      answer: q.answer,
      explanation: q.explanation || "",
      topic: q.topic || "General",
    });
  } catch (error) {
    console.error("Check Quiz Answer Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to evaluate answer" });
  }
};

export const saveResult = async (req, res) => {
  try {
    const { quizToken, answers, videoId, videoUrl, quizName, date, watchedTill, isCompleted } = req.body || {};
    const userId = req.user._id.toString();

    const session = unsealQuizSession(quizToken);
    if (!session || session.userId !== userId || !Array.isArray(session.questions) || session.questions.length === 0) {
      return res.status(400).json({ success: false, message: "Invalid or expired quiz session" });
    }

    if (!Array.isArray(answers)) {
      return res.status(400).json({ success: false, message: "answers array is required" });
    }

    const resolvedVideoId =
      typeof videoId === "string" && YOUTUBE_VIDEO_ID_REGEX.test(videoId.trim())
        ? videoId.trim()
        : extractYoutubeVideoId(videoUrl);

    if (!resolvedVideoId) {
      return res.status(400).json({ success: false, message: "Valid YouTube video ID or URL is required" });
    }

    if (videoUrl !== undefined && videoUrl !== null && videoUrl !== "") {
      const urlVid = extractYoutubeVideoId(videoUrl);
      if (!urlVid || urlVid !== resolvedVideoId) {
        return res.status(400).json({ success: false, message: "Invalid YouTube video URL" });
      }
    }

    const normalizedWatchedTill =
      watchedTill === undefined || watchedTill === null
        ? 0
        : Number(watchedTill);
    if (!Number.isFinite(normalizedWatchedTill) || normalizedWatchedTill < 0) {
      return res.status(400).json({ success: false, message: "watchedTill must be a non-negative number" });
    }

    const existing = await QuizResult.findOne({ userId, quizSessionId: session.quizSessionId });
    if (existing) {
      return res.status(409).json({ success: false, message: "Quiz result has already been submitted" });
    }

    // Server-side grading from sealed quiz session
    let computedScore = 0;
    const wrongTopicsSet = new Set();
    const detailedResults = session.questions.map((q, idx) => {
      const rawChoice = answers[idx];
      const userAnswer =
        typeof rawChoice === "string"
          ? rawChoice.trim()
          : rawChoice && typeof rawChoice.userAnswer === "string"
          ? rawChoice.userAnswer.trim()
          : "";
      const isCorrect = userAnswer === q.answer;
      if (isCorrect) {
        computedScore += 1;
      } else {
        const cleanTopic = sanitizePromptInput(q.topic || "General", 100);
        if (cleanTopic) wrongTopicsSet.add(cleanTopic);
      }

      return {
        question: q.question,
        options: q.options,
        answer: q.answer,
        userAnswer,
        isCorrect,
        explanation: q.explanation || "",
        topic: q.topic || "General",
      };
    });

    const parsedDate = date ? new Date(date) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    const newResult = new QuizResult({
      userId,
      quizSessionId: session.quizSessionId,
      videoId: resolvedVideoId,
      videoUrl: canonicalYoutubeUrl(resolvedVideoId),
      quizName: typeof quizName === "string" && quizName.trim() ? quizName.trim().slice(0, 150) : "Video Quiz",
      detailedResults,
      score: computedScore,
      total: session.questions.length,
      wrongTopics: Array.from(wrongTopicsSet).slice(0, 50),
      difficulty: session.difficulty || "Medium",
      watchedTill: normalizedWatchedTill,
      isCompleted: Boolean(isCompleted),
      date: safeDate,
    });

    try {
      await newResult.save();
    } catch (saveErr) {
      if (saveErr?.code === 11000) {
        return res.status(409).json({ success: false, message: "Quiz result has already been submitted" });
      }
      throw saveErr;
    }

    return res.status(201).json({ success: true, result: newResult });
  } catch (error) {
    console.error("Save Quiz Result Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to save quiz result" });
  }
};

export const getHistory = async (req, res) => {
  try {
    const userId = req.user._id.toString();
    const page = Math.max(1, parseInt(req.query?.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query?.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const [history, total] = await Promise.all([
      QuizResult.find({ userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      QuizResult.countDocuments({ userId }),
    ]);

    return res.status(200).json({
      success: true,
      history,
      pagination: {
        page,
        limit,
        total,
        hasMore: skip + history.length < total,
      },
    });
  } catch (error) {
    console.error("Get Quiz History Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to get quiz history" });
  }
};

export const analyzeWeaknesses = async (req, res) => {
  try {
    const lastQuizzes = await QuizResult.find({ userId: req.user._id.toString() })
      .sort({ createdAt: -1 })
      .limit(10);

    if (!lastQuizzes || lastQuizzes.length === 0) {
      return res.status(200).json({
        success: true,
        analysis: "You haven't taken any quizzes yet. Generate one from a video to get started!",
        weakTopics: [],
        totalQuizzes: 0,
        averageScore: 0
      });
    }

    let totalScore = 0;
    let totalQuestions = 0;
    let allWrongTopics = [];
    let summaryLines = [];

    lastQuizzes.forEach((quiz, index) => {
      totalScore += quiz.score;
      totalQuestions += quiz.total;

      const safeTopics = Array.isArray(quiz.wrongTopics)
        ? quiz.wrongTopics
            .map((t) => sanitizePromptInput(t, 100))
            .filter(Boolean)
        : [];

      if (safeTopics.length > 0) {
        allWrongTopics.push(...safeTopics);
        summaryLines.push(`Quiz ${index + 1}: Scored ${quiz.score}/${quiz.total}. Weak topics: ${safeTopics.join(", ")}`);
      } else {
        summaryLines.push(`Quiz ${index + 1}: Perfect score! ${quiz.score}/${quiz.total}.`);
      }
    });

    const averageScore = totalQuestions > 0 ? Math.round((totalScore / totalQuestions) * 100) : 0;
    const weakTopics = [...new Set(allWrongTopics)]; // Flat deduplicated array
    const summaryText = summaryLines.join("\n");

    let analysis = "";
    if (weakTopics.length > 0) {
      const prompt = weaknessAnalysisPrompt(summaryText);
      analysis = await generateAI(prompt, {
        systemInstruction: WEAKNESS_SYSTEM_INSTRUCTION,
      });
    } else {
      analysis = "Great job! You've aced your recent quizzes and don't seem to have any persistent weak topics. Keep up the consistent learning!";
    }

    return res.status(200).json({
      success: true,
      analysis,
      weakTopics,
      totalQuizzes: lastQuizzes.length,
      averageScore
    });

  } catch (error) {
    console.error("Analyze Weaknesses Error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to analyze weaknesses" });
  }
};

export const deleteQuizRecord = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid quiz record ID" });
    }

    const deletedRecord = await QuizResult.findOneAndDelete({
      _id: id,
      userId: req.user._id.toString()
    });

    if (!deletedRecord) {
      return res.status(404).json({ success: false, message: "Quiz record not found or not authorized to delete" });
    }

    return res.status(200).json({ success: true, message: "Quiz record deleted successfully" });
  } catch (error) {
    console.error("Delete Quiz Record Error:", error);
    return res.status(500).json({ success: false, message: "Failed to delete quiz record" });
  }
};

