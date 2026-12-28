import { useState, useEffect, useRef } from "react";
import Card from "../components/Card.jsx";
import Button from "../components/Button.jsx";
import api from "../Api.js";
import { canonicalYoutubeUrl, extractYoutubeVideoId } from "../utils/youtube.js";
import {
  countWords,
  isSupportedCaptionFile,
  MAX_CAPTION_FILE_BYTES,
  MIN_TRANSCRIPT_WORDS,
  parseCaptionText,
} from "../utils/captions.js";

// ── Utility ──────────────────────────────────────────────────────────────────
const fmtTime = (secs) => {
  const s = Math.floor(secs);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return `${m}:${String(s % 60).padStart(2, "0")}`;
};

const MAX_QUIZ_TRANSCRIPT_CHARS = 12000;

// ── Main Component ────────────────────────────────────────────────────────────
const VideoStudy = () => {
  // URL / video
  const [urlInput, setUrlInput]     = useState("");
  const [videoId, setVideoId]       = useState(null);
  const [videoUrl, setVideoUrl]     = useState("");
  const [inputError, setInputError] = useState("");

  // Mode: "full" | "partial" | "manual" | null
  const [studyMode, setStudyMode] = useState(null);

  // Transcript
  const [transcriptStatus, setTranscriptStatus] = useState("default"); // default | loading | success | error | manual
  const [transcriptData, setTranscriptData]     = useState(null);
  const [transcriptError, setTranscriptError]   = useState("");
  const [isWakingUp, setIsWakingUp]             = useState(false);
  const [manualText, setManualText]             = useState("");
  const [manualFileName, setManualFileName]     = useState("");
  const [manualError, setManualError]           = useState("");
  const fileInputRef                            = useRef(null);

  // Quiz
  const [quizName, setQuizName]                           = useState("");
  const [quizState, setQuizState]                         = useState("not_started");
  const [difficulty, setDifficulty]                       = useState("Medium");
  const [questions, setQuestions]                         = useState([]);
  const [quizToken, setQuizToken]                         = useState("");
  const [currentQuestionIndex, setCurrentQuestionIndex]   = useState(0);
  const [selectedOption, setSelectedOption]               = useState(null);
  const [currentFeedback, setCurrentFeedback]             = useState(null);
  const [checkingAnswer, setCheckingAnswer]               = useState(false);
  const [score, setScore]                                 = useState(0);
  const [wrongTopics, setWrongTopics]                     = useState([]);
  const [quizError, setQuizError]                         = useState("");
  const [saveError, setSaveError]                         = useState("");
  const [savingResult, setSavingResult]                   = useState(false);
  const [userAnswers, setUserAnswers]                     = useState([]);
  const [selectedAnswers, setSelectedAnswers]             = useState([]);

  // YouTube player (partial mode only)
  const wrapperRef        = useRef(null);
  const playerRef         = useRef(null);
  const intervalRef       = useRef(null);
  const wakeTimerRef      = useRef(null);
  const sessionStartRef   = useRef(0);
  const currentTimeRef    = useRef(0);
  const lastTickTimeRef   = useRef(0);
  const watchedSecondsRef = useRef(0);
  const [watchedSeconds, setWatchedSeconds] = useState(0);
  const [startAt, setStartAt] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qUrl = params.get("url");
    const qStart = params.get("start");
    if (qUrl) {
      const id = extractYoutubeVideoId(qUrl);
      if (id) {
        const canonical = canonicalYoutubeUrl(id);
        setUrlInput(canonical);
        setVideoId(id);
        setVideoUrl(canonical);
      }
    }
    if (qStart) {
      setStartAt(Math.max(0, parseInt(qStart, 10) || 0));
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(wakeTimerRef.current);
    };
  }, []);

  // ── Load YouTube IFrame API script once ──────────────────────────────────
  useEffect(() => {
    if (window.YT && window.YT.Player) return;
    if (document.querySelector('script[src*="youtube.com/iframe_api"]')) return;
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.body.appendChild(tag);
  }, []);

  // ── Init / destroy YT.Player when videoId or studyMode changes ───────────
  useEffect(() => {
    clearInterval(intervalRef.current);
    if (playerRef.current?.destroy) {
      try {
        playerRef.current.destroy();
      } catch { /* ignore player destroy error */ }
      playerRef.current = null;
    }
    setWatchedSeconds(0);
    sessionStartRef.current   = 0;
    currentTimeRef.current    = 0;
    lastTickTimeRef.current   = 0;
    watchedSecondsRef.current = 0;

    if (!videoId || studyMode !== "partial") return;

    let restoredReadyHandler = null;
    let active = true;

    const initPlayer = () => {
      if (!active) return;
      if (wrapperRef.current) {
        wrapperRef.current.innerHTML = '<div id="yt-player"></div>';
      }

      playerRef.current = new window.YT.Player("yt-player", {
        videoId,
        playerVars: { autoplay: 0, modestbranding: 1, rel: 0, start: startAt },
        events: {
          onReady: (e) => {
            const initial = Math.max(0, e.target.getCurrentTime() || 0);
            sessionStartRef.current   = initial;
            currentTimeRef.current    = initial;
            lastTickTimeRef.current   = initial;
            watchedSecondsRef.current = 0;

            intervalRef.current = setInterval(() => {
              if (!playerRef.current?.getCurrentTime) return;
              const t = Math.max(0, playerRef.current.getCurrentTime() || 0);
              const playerState = playerRef.current.getPlayerState?.();
              const prevT = lastTickTimeRef.current;
              const delta = t - prevT;

              // Reset continuous watch window if user seeked/jumped instead of watching continuously
              if (delta < -1 || delta > 4) {
                sessionStartRef.current   = t;
                watchedSecondsRef.current = 0;
                setWatchedSeconds(0);
              } else if (playerState === 1 && delta > 0) {
                watchedSecondsRef.current += delta;
                setWatchedSeconds(Math.floor(watchedSecondsRef.current));
              }

              lastTickTimeRef.current = t;
              currentTimeRef.current  = t;
            }, 1000);
          },
        },
      });
    };

    if (window.YT?.Player) {
      initPlayer();
    } else {
      const prev = window.onYouTubeIframeAPIReady;
      restoredReadyHandler = () => { prev?.(); };
      window.onYouTubeIframeAPIReady = () => { prev?.(); initPlayer(); };
    }

    return () => {
      active = false;
      clearInterval(intervalRef.current);
      if (restoredReadyHandler && window.onYouTubeIframeAPIReady !== restoredReadyHandler) {
        window.onYouTubeIframeAPIReady = restoredReadyHandler;
      }
      if (playerRef.current?.destroy) {
        try {
          playerRef.current.destroy();
        } catch { /* ignore player destroy error */ }
        playerRef.current = null;
      }
    };
  }, [videoId, studyMode, startAt]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  const resetQuiz = () => {
    setQuizState("not_started");
    setQuestions([]);
    setQuizToken("");
    setCurrentQuestionIndex(0);
    setSelectedOption(null);
    setCurrentFeedback(null);
    setCheckingAnswer(false);
    setScore(0);
    setWrongTopics([]);
    setQuizError("");
    setSaveError("");
    setSavingResult(false);
    setUserAnswers([]);
    setSelectedAnswers([]);
    setQuizName("");
    setTranscriptData(null);
    setManualText("");
    setManualFileName("");
    setManualError("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // ── Step 1: Load video ────────────────────────────────────────────────────
  const handleLoadVideo = () => {
    setInputError("");
    const id = extractYoutubeVideoId(urlInput);
    if (!id) { setInputError("Please enter a valid YouTube URL"); return; }
    const canonical = canonicalYoutubeUrl(id);
    setVideoId(id);
    setVideoUrl(canonical);
    setUrlInput(canonical);
    setStudyMode(null);
    setTranscriptStatus("default");
    setTranscriptError("");
    setIsWakingUp(false);
    resetQuiz();
  };

  // ── Step 2a: Full mode — fetch entire transcript ──────────────────────────
  const handleSelectFull = async () => {
    setStudyMode("full");
    setTranscriptStatus("loading");
    setTranscriptError("");
    clearTimeout(wakeTimerRef.current);
    wakeTimerRef.current = setTimeout(() => setIsWakingUp(true), 5000);
    try {
      const res = await api.post("/transcript", { url: videoUrl });
      clearTimeout(wakeTimerRef.current);
      setIsWakingUp(false);
      const text = res.data.transcript || "";
      setTranscriptData({ text, wordCount: text.trim().split(/\s+/).length });
      setTranscriptStatus("success");
    } catch (err) {
      clearTimeout(wakeTimerRef.current);
      setIsWakingUp(false);
      setTranscriptError(err.response?.data?.message || err.message || "Failed to fetch transcript");
      setTranscriptStatus("error");
    }
  };

  // ── Step 2b: Partial mode — just set mode, player inits via useEffect ─────
  const handleSelectPartial = () => {
    setStudyMode("partial");
    setTranscriptStatus("default");
  };

  // ── Step 2c / Fallback: Paste transcript or upload captions file ──────────
  const handleOpenManualTranscript = () => {
    if (!studyMode) {
      setStudyMode("manual");
    }
    setManualError("");
    setTranscriptStatus("manual");
  };

  const handleUploadCaptionFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!isSupportedCaptionFile(file.name)) {
      setManualError("Unsupported file type. Please upload a .txt, .srt, .vtt, or .sbv file.");
      return;
    }

    if (file.size > MAX_CAPTION_FILE_BYTES) {
      setManualError("Captions file must be 2 MB or smaller.");
      return;
    }

    try {
      const raw = await file.text();
      const cleaned = parseCaptionText(raw);
      if (!cleaned) {
        setManualError("No readable captions were found in this file.");
        return;
      }
      setManualFileName(file.name);
      setManualText(cleaned);
      setManualError("");
    } catch {
      setManualError("Failed to read captions file.");
    }
  };

  const handleUseManualTranscript = () => {
    const cleaned = parseCaptionText(manualText);
    const wordCount = countWords(cleaned);
    if (wordCount < MIN_TRANSCRIPT_WORDS) {
      setManualError(`Please provide at least ${MIN_TRANSCRIPT_WORDS} words of transcript text.`);
      return;
    }
    setManualError("");
    setTranscriptError("");
    setTranscriptData({ text: cleaned, wordCount });
    setTranscriptStatus("success");
  };

  // ── Step 3 (partial): fetch only the watched window ───────────────────────
  const handleFetchWatchedTranscript = async () => {
    if (playerRef.current && playerRef.current.pauseVideo) {
      playerRef.current.pauseVideo();
    }

    const startTime = Math.max(0, sessionStartRef.current);
    const endTime   = Math.max(startTime, currentTimeRef.current);

    if (watchedSecondsRef.current < 10 || endTime - startTime < 10) {
      setQuizError("Watch at least 10 seconds continuously before taking the quiz.");
      return;
    }

    setTranscriptStatus("loading");
    setTranscriptError("");
    setQuizError("");
    clearTimeout(wakeTimerRef.current);
    wakeTimerRef.current = setTimeout(() => setIsWakingUp(true), 5000);
    try {
      const res = await api.post("/transcript", { url: videoUrl, startTime, endTime });
      clearTimeout(wakeTimerRef.current);
      setIsWakingUp(false);
      const text = res.data.transcript || "";
      setTranscriptData({ text, wordCount: text.trim().split(/\s+/).length });
      setTranscriptStatus("success");
      sessionStartRef.current   = endTime;
      lastTickTimeRef.current   = endTime;
      watchedSecondsRef.current = 0;
      setWatchedSeconds(0);
    } catch (err) {
      clearTimeout(wakeTimerRef.current);
      setIsWakingUp(false);
      setTranscriptError(err.response?.data?.message || err.message || "Failed to fetch transcript");
      setTranscriptStatus("error");
    }
  };

  // ── Quiz generation ───────────────────────────────────────────────────────
  const handleGenerateQuiz = async () => {
    if (!transcriptData?.text) return;
    setQuizState("generating");
    setQuizError("");
    try {
      const res = await api.post("/quiz/generate", {
        transcript: transcriptData.text.slice(0, MAX_QUIZ_TRANSCRIPT_CHARS),
        difficulty,
      });
      if (res.data.success && res.data.questions?.length > 0 && res.data.quizToken) {
        setQuestions(res.data.questions);
        setQuizToken(res.data.quizToken);
        setCurrentQuestionIndex(0);
        setSelectedOption(null);
        setCurrentFeedback(null);
        setCheckingAnswer(false);
        setScore(0);
        setWrongTopics([]);
        setUserAnswers([]);
        setSelectedAnswers([]);
        setSaveError("");
        setQuizState("active");
      } else {
        throw new Error("Invalid response from generator.");
      }
    } catch (err) {
      setQuizError(err.response?.data?.message || err.message || "Failed to generate quiz");
      setQuizState("not_started");
    }
  };

  // ── Quiz interaction ──────────────────────────────────────────────────────
  const handleOptionSelect = async (option) => {
    if (selectedOption !== null || checkingAnswer) return;
    setCheckingAnswer(true);
    setQuizError("");
    try {
      const res = await api.post("/quiz/check-answer", {
        quizToken,
        questionIndex: currentQuestionIndex,
        selectedOption: option,
      });
      const { isCorrect, answer, explanation, topic } = res.data;
      const currentQ = questions[currentQuestionIndex];
      setSelectedOption(option);
      setCurrentFeedback({ isCorrect, answer, explanation });
      setSelectedAnswers((prev) => [...prev, option]);
      setUserAnswers((prev) => [
        ...prev,
        {
          question: currentQ.question,
          options: currentQ.options,
          answer,
          userAnswer: option,
          isCorrect,
          explanation,
          topic: topic || currentQ.topic,
        },
      ]);
      if (isCorrect) {
        setScore((prev) => prev + 1);
      } else {
        const wrongTopic = topic || currentQ.topic;
        if (wrongTopic && !wrongTopics.includes(wrongTopic)) {
          setWrongTopics((prev) => [...prev, wrongTopic]);
        }
      }
    } catch (err) {
      setQuizError(err.response?.data?.message || "Failed to check answer. Please try again.");
    } finally {
      setCheckingAnswer(false);
    }
  };

  const persistQuizResult = async (finalAnswers, completedFlag, watchedPos) => {
    setSavingResult(true);
    setSaveError("");
    try {
      const res = await api.post("/quiz/result", {
        quizToken,
        answers: finalAnswers,
        videoId,
        videoUrl,
        quizName: quizName.trim() || `Video Quiz - ${videoId}`,
        date: new Date(),
        watchedTill: watchedPos,
        isCompleted: completedFlag,
      });
      if (res.data?.result && typeof res.data.result.score === "number") {
        setScore(res.data.result.score);
      }
    } catch (err) {
      setSaveError(err.response?.data?.message || "Failed to save quiz result.");
    } finally {
      setSavingResult(false);
    }
  };

  const handleNextQuestion = async () => {
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
      setSelectedOption(null);
      setCurrentFeedback(null);
      setQuizError("");
    } else {
      setQuizState("results");

      let completed = true;
      if (studyMode === "partial" && playerRef.current && playerRef.current.getDuration) {
        const duration = playerRef.current.getDuration() || 0;
        if (duration > 0 && currentTimeRef.current < duration * 0.95) {
          completed = false;
        }
      }

      await persistQuizResult(selectedAnswers, completed, Math.max(0, currentTimeRef.current || 0));
    }
  };

  const handleLoadNewVideo = () => {
    setUrlInput(""); setVideoId(null); setVideoUrl("");
    setStudyMode(null); setTranscriptStatus("default");
    resetQuiz();
  };

  // ── Render: right panel ───────────────────────────────────────────────────
  const renderPanel = () => {

    // No video yet
    if (!videoId) return (
      <div className="flex-1 flex items-center justify-center text-center p-4">
        <p className="text-foreground/50 font-bold uppercase tracking-widest text-sm">
          Load a video to get started
        </p>
      </div>
    );

    // Mode picker
    if (!studyMode) return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-4 space-y-4">
        <p className="text-foreground font-extrabold uppercase tracking-widest text-base mb-2">
          Choose Study Mode
        </p>

        {/* Full Video */}
        <button
          onClick={handleSelectFull}
          className="w-full max-w-sm p-5 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left group"
        >
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-white transition-all">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}
                  d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}
                  d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="font-extrabold uppercase tracking-wide text-foreground text-sm">Full Video</p>
              <p className="text-foreground/50 text-xs mt-1 font-medium">
                Watch the entire video, then get quizzed on everything.
              </p>
            </div>
          </div>
        </button>

        {/* Watched Part */}
        <button
          onClick={handleSelectPartial}
          className="w-full max-w-sm p-5 rounded-xl border-2 border-border hover:border-secondary hover:bg-secondary/5 transition-all text-left group"
        >
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-full bg-secondary/10 text-secondary flex items-center justify-center shrink-0 group-hover:bg-secondary group-hover:text-white transition-all">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="font-extrabold uppercase tracking-wide text-foreground text-sm">Watched Part</p>
              <p className="text-foreground/50 text-xs mt-1 font-medium">
                Watch any portion, press a button — quiz covers only what you watched.
              </p>
            </div>
          </div>
        </button>

        {/* Manual / Upload Fallback */}
        <button
          onClick={handleOpenManualTranscript}
          className="w-full max-w-sm p-5 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left group"
        >
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-full bg-muted text-foreground/80 flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-white transition-all">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div>
              <p className="font-extrabold uppercase tracking-wide text-foreground text-sm">Paste / Upload Captions</p>
              <p className="text-foreground/50 text-xs mt-1 font-medium">
                Paste a transcript or upload a .vtt, .srt, .sbv, or .txt file.
              </p>
            </div>
          </div>
        </button>
      </div>
    );

    // Loading transcript
    if (transcriptStatus === "loading") return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-4 space-y-4">
        <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        <p className="text-primary font-bold tracking-widest uppercase text-sm">Extracting transcript...</p>
        {isWakingUp && (
          <p className="text-accent font-bold text-xs uppercase tracking-wider animate-pulse">
            Server is waking up, please wait...
          </p>
        )}
      </div>
    );

    // Transcript error
    if (transcriptStatus === "error") return (
      <div className="flex-1 flex flex-col items-center justify-center p-4 space-y-4">
        <div className="bg-danger/10 p-4 rounded-lg w-full border border-danger/20 text-center">
          <p className="text-error font-bold uppercase tracking-widest text-sm mb-2">Transcript Failed</p>
          <p className="text-foreground/80 font-medium text-sm">{transcriptError}</p>
        </div>
        <Button onClick={handleOpenManualTranscript} className="w-full">
          Paste Transcript or Upload Captions
        </Button>
        <Button
          onClick={() => {
            if (studyMode === "full") {
              setStudyMode(null);
            }
            setTranscriptStatus("default");
          }}
          className="w-full"
          variant="outline"
        >
          Try Again
        </Button>
      </div>
    );

    // Manual paste or captions upload
    if (transcriptStatus === "manual") {
      const parsedPreview = parseCaptionText(manualText);
      const previewWords = countWords(parsedPreview);
      return (
        <div className="flex-1 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <p className="text-sm font-medium text-foreground/70">
              Paste transcript text or upload a <span className="font-bold">.vtt</span>, <span className="font-bold">.srt</span>, <span className="font-bold">.sbv</span>, or <span className="font-bold">.txt</span> captions file.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.srt,.vtt,.sbv,text/plain,text/vtt"
                onChange={handleUploadCaptionFile}
                className="sr-only"
                aria-label="Upload captions file"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs px-3 py-2 h-auto"
              >
                Upload Captions File
              </Button>
              {manualFileName && (
                <span className="text-xs font-semibold text-foreground/70 truncate max-w-[180px]">
                  {manualFileName}
                </span>
              )}
              {manualText && (
                <button
                  type="button"
                  onClick={() => {
                    setManualText("");
                    setManualFileName("");
                    setManualError("");
                  }}
                  className="text-xs font-bold text-foreground/50 hover:text-foreground ml-auto"
                >
                  Clear
                </button>
              )}
            </div>

            <textarea
              value={manualText}
              onChange={(e) => {
                setManualText(e.target.value);
                if (manualError) setManualError("");
              }}
              rows={7}
              placeholder="Paste transcript or .srt / .vtt captions here..."
              aria-label="Transcript text"
              className="w-full bg-background text-foreground border-2 border-border rounded-lg p-3 text-sm focus:outline-none focus:border-primary resize-y"
            />

            <div className="flex items-center justify-between text-xs text-foreground/60 font-medium">
              <span>{previewWords} {previewWords === 1 ? "word" : "words"} detected</span>
              {parsedPreview.length > MAX_QUIZ_TRANSCRIPT_CHARS && (
                <span>First {MAX_QUIZ_TRANSCRIPT_CHARS.toLocaleString()} chars will be used</span>
              )}
            </div>

            {manualError && <p className="text-error text-sm font-medium">{manualError}</p>}
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setManualError("");
                if (transcriptError) {
                  setTranscriptStatus("error");
                } else if (studyMode === "manual") {
                  setStudyMode(null);
                  setTranscriptStatus("default");
                } else {
                  setTranscriptStatus("default");
                }
              }}
              className="flex-1"
            >
              Back
            </Button>
            <Button
              type="button"
              onClick={handleUseManualTranscript}
              className="flex-1"
              disabled={!manualText.trim()}
            >
              Use Transcript
            </Button>
          </div>
        </div>
      );
    }

    // Partial mode — user is watching, show live timer + button
    if (studyMode === "partial" && transcriptStatus === "default") return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-4 space-y-6">
        <div className="flex flex-col items-center space-y-1">
          <p className="text-xs font-bold uppercase tracking-widest text-foreground/40">You've watched</p>
          <p className="text-5xl font-extrabold text-secondary tabular-nums">{fmtTime(watchedSeconds)}</p>
          <p className="text-xs font-bold uppercase tracking-widest text-foreground/40">this session</p>
        </div>

        <p className="text-foreground/50 text-sm font-medium max-w-xs">
          Watch as much as you want. When you're ready, press the button — the quiz will cover only what you watched.
        </p>

        {quizError && <p className="text-error text-sm font-medium">{quizError}</p>}

        <Button
          onClick={handleFetchWatchedTranscript}
          className="w-full max-w-sm"
          disabled={watchedSeconds < 10}
        >
          {watchedSeconds < 10 ? "Watch a bit more..." : "Take Quiz on Watched Part"}
        </Button>
      </div>
    );

    // Transcript ready — quiz setup
    if (transcriptStatus === "success" && quizState === "not_started") return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-4 space-y-6 w-full">
        <div className="w-16 h-16 bg-secondary/20 text-secondary rounded-full flex items-center justify-center">
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <p className="text-secondary font-bold tracking-widest uppercase text-lg">Transcript ready!</p>

        {/* Difficulty */}
        <div className="w-full max-w-sm">
          <p className="text-sm font-bold uppercase tracking-widest text-foreground/50 mb-3">Select Difficulty</p>
          <div className="flex space-x-2 bg-muted p-1 rounded-lg w-full">
            {["Easy", "Medium", "Hard"].map(level => (
              <button
                key={level}
                onClick={() => setDifficulty(level)}
                className={`flex-1 py-2 text-sm font-bold rounded-md transition-all ${
                  difficulty === level ? "bg-background shadow-sm text-primary" : "text-foreground/60 hover:text-foreground"
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>

        {/* Quiz name */}
        <div className="w-full max-w-sm">
          <p className="text-sm font-bold uppercase tracking-widest text-foreground/50 mb-3">Quiz Name (Optional)</p>
          <input
            type="text"
            className="w-full bg-background text-foreground border-2 border-border rounded-lg px-4 py-2 focus:outline-none focus:border-primary"
            placeholder="E.g. Biology Ch 1"
            value={quizName}
            onChange={(e) => setQuizName(e.target.value)}
          />
        </div>

        {quizError && <p className="text-error text-sm font-medium">{quizError}</p>}
        <Button onClick={handleGenerateQuiz} className="w-full max-w-sm mt-4">Generate Quiz</Button>
      </div>
    );

    // Generating
    if (quizState === "generating") return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-4 space-y-4">
        <div className="w-10 h-10 border-4 border-secondary border-t-transparent rounded-full animate-spin" />
        <p className="text-secondary font-bold tracking-widest uppercase text-sm">Generating quiz...</p>
      </div>
    );

    // Active quiz
    if (quizState === "active") {
      const currentQ = questions[currentQuestionIndex];
      const isLast   = currentQuestionIndex === questions.length - 1;
      return (
        <div className="flex flex-col w-full h-full">
          <div className="mb-6">
            <div className="flex justify-between items-center mb-2">
              <p className="text-sm font-bold uppercase tracking-widest text-foreground/50">
                Question {currentQuestionIndex + 1} of {questions.length}
              </p>
              {currentQ.topic && (
                <span className="text-xs bg-muted px-2 py-1 rounded-full text-foreground/60 font-bold uppercase">
                  {currentQ.topic}
                </span>
              )}
            </div>
            <div className="w-full bg-muted rounded-full h-2">
              <div
                className="bg-primary h-2 rounded-full transition-all duration-300"
                style={{ width: `${(currentQuestionIndex / questions.length) * 100}%` }}
              />
            </div>
          </div>

          <h3 className="text-lg font-bold mb-6 text-foreground">{currentQ.question}</h3>

          <div className="flex flex-col space-y-3 mb-6">
            {currentQ.options.map((opt, idx) => {
              const isSelected      = selectedOption === opt;
              const isCorrectAnswer = currentFeedback ? opt === currentFeedback.answer : false;
              let cls = "text-left px-4 py-3 rounded-lg border-2 text-sm font-medium transition-all ";
              if (selectedOption === null) cls += "border-border hover:border-primary/50 hover:bg-muted";
              else if (isCorrectAnswer)    cls += "border-green-500 bg-green-500/10 text-green-700 dark:text-green-400";
              else if (isSelected)         cls += "border-red-500 bg-red-500/10 text-red-700 dark:text-red-400";
              else                         cls += "border-border opacity-50";
              return (
                <button
                  key={idx}
                  onClick={() => handleOptionSelect(opt)}
                  disabled={selectedOption !== null || checkingAnswer}
                  className={cls}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {quizError && <p className="text-error text-sm font-medium mb-4">{quizError}</p>}

          {selectedOption !== null && currentFeedback && (
            <div className="mt-auto flex flex-col space-y-4 animate-in fade-in slide-in-from-bottom-4">
              <div className={`p-4 rounded-lg border-l-4 ${currentFeedback.isCorrect
                ? "bg-green-500/10 border-green-500 text-green-800 dark:text-green-300"
                : "bg-red-500/10 border-red-500 text-red-800 dark:text-red-300"}`}>
                <p className="font-bold text-sm uppercase tracking-wide mb-1">
                  {currentFeedback.isCorrect ? "Correct!" : "Incorrect"}
                </p>
                <p className="text-sm font-medium opacity-90">{currentFeedback.explanation}</p>
              </div>
              <Button onClick={handleNextQuestion} className="w-full" disabled={savingResult}>
                {isLast ? "See Results" : "Next Question"}
              </Button>
            </div>
          )}
        </div>
      );
    }

    // Results
    if (quizState === "results") {
      const percentage       = Math.round((score / questions.length) * 100);
      const message          = percentage === 100 ? "Perfect score!" : percentage >= 80 ? "Great job!" : "Keep learning!";
      const correctAnswers   = userAnswers.filter(a => a.isCorrect);
      const incorrectAnswers = userAnswers.filter(a => !a.isCorrect);

      return (
        <div className="flex-1 flex flex-col items-center justify-start text-center p-4 w-full overflow-y-auto" style={{ maxHeight: "calc(100vh - 200px)" }}>
          <div className="w-24 h-24 rounded-full flex items-center justify-center mb-6 bg-primary/10 border-4 border-primary text-primary shrink-0 mt-4">
            <h2 className="text-3xl font-extrabold">{score}/{questions.length}</h2>
          </div>
          <h3 className="text-2xl font-extrabold mb-2 text-foreground">{message}</h3>
          <p className="text-foreground/60 font-bold uppercase tracking-widest text-sm mb-8">{percentage}% Correct</p>

          {saveError && (
            <div className="w-full mb-6 p-3 rounded-lg border border-error/30 bg-error/10 text-error text-sm font-semibold flex items-center justify-between gap-2">
              <span>{saveError}</span>
              <button
                onClick={() => persistQuizResult(selectedAnswers, studyMode !== "partial", Math.max(0, currentTimeRef.current || 0))}
                disabled={savingResult}
                className="underline font-bold shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {wrongTopics.length > 0 && (
            <div className="w-full mb-8">
              <p className="text-xs font-bold uppercase tracking-widest text-foreground/50 mb-3 text-left">Topics to Review</p>
              <div className="flex flex-wrap gap-2">
                {wrongTopics.map((t, i) => (
                  <span key={i} className="bg-danger/10 text-error px-3 py-1 rounded-full text-xs font-bold uppercase">{t}</span>
                ))}
              </div>
            </div>
          )}

          <div className="w-full text-left mt-2 space-y-6">
            <h4 className="text-xl font-bold border-b border-border pb-2">Detailed Results</h4>
            {incorrectAnswers.length > 0 && (
              <div className="space-y-4">
                <h5 className="text-lg font-bold text-red-500 dark:text-red-400">Incorrect ({incorrectAnswers.length})</h5>
                {incorrectAnswers.map((ans, idx) => (
                  <div key={idx} className="p-4 rounded-lg bg-red-500/5 border border-red-500/20">
                    <p className="font-bold text-foreground mb-2">Q: {ans.question}</p>
                    <p className="text-sm text-foreground/80 mb-1"><span className="font-semibold text-red-500 dark:text-red-400">Your Answer:</span> {ans.userAnswer}</p>
                    <p className="text-sm text-foreground/80 mb-2"><span className="font-semibold text-green-500 dark:text-green-400">Correct Answer:</span> {ans.answer}</p>
                    <div className="text-xs bg-background p-2 rounded border border-border">
                      <span className="font-bold opacity-70">Explanation:</span> {ans.explanation}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {correctAnswers.length > 0 && (
              <div className="space-y-4">
                <h5 className="text-lg font-bold text-green-500 dark:text-green-400">Correct ({correctAnswers.length})</h5>
                {correctAnswers.map((ans, idx) => (
                  <div key={idx} className="p-4 rounded-lg bg-green-500/5 border border-green-500/20">
                    <p className="font-bold text-foreground mb-2">Q: {ans.question}</p>
                    <p className="text-sm text-foreground/80 mb-2"><span className="font-semibold text-green-500 dark:text-green-400">Answer:</span> {ans.answer}</p>
                    <div className="text-xs bg-background p-2 rounded border border-border">
                      <span className="font-bold opacity-70">Explanation:</span> {ans.explanation}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col space-y-3 w-full mt-8 shrink-0 mb-4">
            {/* Partial: continue watching and quiz the next section */}
            {studyMode === "partial" && (
              <Button
                onClick={() => {
                  resetQuiz();
                  setTranscriptStatus("default");
                  sessionStartRef.current = currentTimeRef.current;
                  setWatchedSeconds(0);
                }}
                className="w-full"
              >
                Continue Watching & Quiz Again
              </Button>
            )}
            <Button
              onClick={() => {
                setQuizState("not_started");
                setQuestions([]);
                setQuizToken("");
                setCurrentQuestionIndex(0);
                setSelectedOption(null);
                setCurrentFeedback(null);
                setCheckingAnswer(false);
                setScore(0);
                setWrongTopics([]);
                setQuizError("");
                setSaveError("");
                setUserAnswers([]);
                setSelectedAnswers([]);
                // Keep transcriptData so they can re-generate without re-fetching
                setTranscriptStatus("success");
              }}
              variant="outline"
              className="w-full bg-transparent border-2 border-border text-foreground hover:bg-muted"
            >
              Try Again (Same Transcript)
            </Button>
            <Button onClick={handleLoadNewVideo} variant="outline" className="w-full bg-transparent border-2 border-border text-foreground hover:bg-muted">
              Load New Video
            </Button>
          </div>
        </div>
      );
    }

    return null;
  };

  // ── Render: video area ────────────────────────────────────────────────────
  const renderVideoArea = () => {
    if (!videoId) return (
      <p className="text-white/50 font-bold tracking-widest uppercase text-sm">
        Paste a YouTube URL to begin
      </p>
    );

    if (studyMode === "partial") {
      // Wrapper div that React owns. We manually inject yt-player inside it via useEffect.
      return <div ref={wrapperRef} className="absolute top-0 left-0 w-full h-full bg-black" />;
    }

    // Full mode or no mode chosen yet — plain iframe (no time tracking needed)
    return (
      <iframe
        className="absolute top-0 left-0 w-full h-full border-0"
        src={`https://www.youtube.com/embed/${videoId}${startAt > 0 ? `?start=${startAt}` : ""}`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        title="YouTube Video"
      />
    );
  };

  // ── Top-level render ──────────────────────────────────────────────────────
  return (
    <div className="space-y-8 h-full min-h-[calc(100vh-8rem)]">
      {/* Header */}
      <div className="bg-primary text-white p-8 rounded-lg">
        <h1 className="text-4xl font-extrabold uppercase tracking-tight mb-2">Video Study</h1>
        <p className="text-white/80 font-medium text-lg">Master any topic directly from a YouTube video.</p>
      </div>

      <div className="flex flex-col md:flex-row gap-8">
        {/* Left — video */}
        <div className="w-full md:w-[60%] flex flex-col space-y-4">
          <div>
            <div className="flex gap-2">
              <input
                type="text"
                className="flex-1 bg-background text-foreground border-2 border-border rounded-lg px-4 py-2 focus:outline-none focus:border-primary"
                placeholder="Paste YouTube URL..."
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleLoadVideo()}
                disabled={transcriptStatus === "loading"}
              />
              <Button onClick={handleLoadVideo} disabled={transcriptStatus === "loading"}>
                Load Video
              </Button>
            </div>
            {inputError && <p className="text-error font-bold mt-2 text-sm uppercase tracking-wide">{inputError}</p>}
          </div>

          <div className="aspect-video bg-black rounded-xl flex items-center justify-center border-4 border-muted overflow-hidden relative">
            {renderVideoArea()}
          </div>

          {/* Mode badge */}
          {studyMode && (
            <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-widest px-3 py-1 rounded-full w-fit ${
              studyMode === "partial" ? "bg-secondary/10 text-secondary" : "bg-primary/10 text-primary"
            }`}>
              <span className={`w-2 h-2 rounded-full ${studyMode === "partial" ? "bg-secondary" : "bg-primary"}`} />
              {studyMode === "partial"
                ? "Watched Part Mode"
                : studyMode === "manual"
                ? "Manual Transcript Mode"
                : "Full Video Mode"}
            </div>
          )}
        </div>

        {/* Right — quiz panel */}
        <div className="w-full md:w-[40%] flex flex-col">
          <Card bgColor="bg-background" className="flex flex-col h-full min-h-[400px] border-2 border-border p-6">
            <h2 className="text-xl font-extrabold uppercase tracking-tight border-b-2 border-border pb-4 mb-6 shrink-0">
              Quiz
            </h2>
            <div className="flex-1 flex flex-col">{renderPanel()}</div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default VideoStudy;