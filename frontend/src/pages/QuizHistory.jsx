import { useCallback, useEffect, useState } from "react";
import Api from "../Api.js";
import { Link } from "react-router-dom";
import { Brain, Trophy, AlertCircle, Calendar, ChevronDown, ChevronUp, PlayCircle, Trash2, Clock, RotateCcw, FastForward } from "lucide-react";

const PAGE_SIZE = 20;

export default function QuizHistory() {
  const [history, setHistory] = useState([]);
  const [completedHistory, setCompletedHistory] = useState([]);
  const [incompleteHistory, setIncompleteHistory] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [fetchError, setFetchError] = useState("");
  const [expandedId, setExpandedId] = useState(null);

  const fmtTime = (secs) => {
    if (!secs) return "Full Video";
    const s = Math.floor(secs);
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    if (h > 0) return `${h}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    return `${m}:${String(s % 60).padStart(2, "0")}`;
  };

  const syncBuckets = (items) => {
    setHistory(items);
    setCompletedHistory(items.filter((q) => Boolean(q.isCompleted)));
    setIncompleteHistory(items.filter((q) => !q.isCompleted));
  };

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setFetchError("");
      const [historyRes, analysisRes] = await Promise.all([
        Api.get(`/quiz/history?page=1&limit=${PAGE_SIZE}`),
        Api.get("/quiz/weaknesses"),
      ]);

      if (historyRes.data.success) {
        const h = historyRes.data.history || [];
        syncBuckets(h);
        setPage(1);
        setHasMore(Boolean(historyRes.data.pagination?.hasMore));
      }
      if (analysisRes.data.success) {
        setAnalysis(analysisRes.data);
      }
    } catch (error) {
      console.error("Failed to fetch quiz data", error);
      setFetchError(error.response?.data?.message || "Failed to load quiz history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    const nextPage = page + 1;
    try {
      setLoadingMore(true);
      const res = await Api.get(`/quiz/history?page=${nextPage}&limit=${PAGE_SIZE}`);
      if (res.data.success) {
        const merged = [...history, ...(res.data.history || [])];
        syncBuckets(merged);
        setPage(nextPage);
        setHasMore(Boolean(res.data.pagination?.hasMore));
      }
    } catch (error) {
      console.error("Failed to load more quiz history", error);
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleExpand = (id) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const deleteQuiz = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this quiz record?")) return;

    try {
      const res = await Api.delete(`/quiz/history/${id}`);
      if (res.data.success) {
        const remaining = history.filter((q) => q._id !== id);
        syncBuckets(remaining);
        if (remaining.length === 0) {
          setAnalysis(null);
        }
      }
    } catch (error) {
      console.error("Failed to delete quiz", error);
      alert("Failed to delete quiz record.");
    }
  };

  const renderQuizCard = (quiz) => (
    <div key={quiz._id} className="border border-border rounded-md bg-background overflow-hidden transition-all duration-200 hover:border-primary/50">
      <div 
        className="p-4 flex flex-col md:flex-row md:items-center justify-between cursor-pointer hover:bg-muted/50"
        onClick={() => toggleExpand(quiz._id)}
      >
        <div className="flex-1">
          <h3 className="text-lg font-bold text-foreground line-clamp-1">{quiz.quizName || "Video Quiz"}</h3>
          <div className="flex items-center gap-4 text-sm font-semibold text-foreground/60 mt-1 flex-wrap">
            <span className="flex items-center gap-1"><Calendar size={14} /> {new Date(quiz.date).toLocaleDateString()}</span>
            {quiz.watchedTill !== undefined && quiz.watchedTill > 0 && (
                <span className="flex items-center gap-1"><Clock size={14} /> Watched: {fmtTime(quiz.watchedTill)}</span>
            )}
            {quiz.videoUrl && (
              <Link 
                to={`/viewer?url=${encodeURIComponent(quiz.videoUrl)}`} 
                className="flex items-center gap-1 text-primary hover:underline" 
                onClick={(e) => e.stopPropagation()}
              >
                <PlayCircle size={14} /> Source Video
              </Link>
            )}
            {quiz.videoUrl && (
              <Link 
                to={`/video-study?url=${encodeURIComponent(quiz.videoUrl)}`} 
                className="flex items-center gap-1 text-secondary hover:underline ml-2" 
                onClick={(e) => e.stopPropagation()}
              >
                <RotateCcw size={14} /> Reattempt Quiz
              </Link>
            )}
            {quiz.videoUrl && !quiz.isCompleted && quiz.watchedTill > 0 && (
              <Link 
                to={`/video-study?url=${encodeURIComponent(quiz.videoUrl)}&start=${Math.floor(quiz.watchedTill) + 1}`} 
                className="flex items-center gap-1 text-warning hover:underline ml-2" 
                onClick={(e) => e.stopPropagation()}
              >
                <FastForward size={14} /> Continue Watching
              </Link>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-6 mt-4 md:mt-0">
          <div className="text-right">
            <div className="text-sm font-bold text-foreground/60 uppercase">Score</div>
            <div className={`text-2xl font-black ${(quiz.total > 0 ? quiz.score / quiz.total : 0) >= 0.7 ? 'text-success' : (quiz.total > 0 ? quiz.score / quiz.total : 0) >= 0.4 ? 'text-warning' : 'text-error'}`}>
              {quiz.score}/{quiz.total}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <button 
              onClick={(e) => deleteQuiz(quiz._id, e)}
              className="p-2 text-error/70 hover:text-error hover:bg-error/10 rounded-md transition-colors"
              title="Delete Record"
            >
              <Trash2 size={18} />
            </button>
            <button className="p-2 text-foreground/50 hover:text-foreground">
              {expandedId === quiz._id ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* Expanded Details */}
      {expandedId === quiz._id && quiz.detailedResults?.length > 0 && (
        <div className="p-4 border-t border-border bg-muted/30">
          <h4 className="font-bold text-foreground uppercase text-sm mb-3 tracking-widest">Question Breakdown</h4>
          <div className="space-y-3">
            {quiz.detailedResults.map((q, idx) => (
              <div key={idx} className="p-3 border border-border rounded-md bg-background shadow-sm">
                <p className="font-semibold text-foreground mb-2">Q{idx + 1}: {q.question}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                  <div className="flex flex-col">
                    <span className="text-foreground/60 font-bold text-xs uppercase">Your Answer</span>
                    <span className={`font-semibold ${q.isCorrect ? 'text-success' : 'text-error'}`}>
                      {q.userAnswer || "Skipped/Unanswered"}
                    </span>
                  </div>
                  {!q.isCorrect && (
                    <div className="flex flex-col">
                      <span className="text-foreground/60 font-bold text-xs uppercase">Correct Answer</span>
                      <span className="font-semibold text-success">{q.answer || q.correctAnswer || "Unavailable"}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="p-8 flex justify-center items-center h-full">
        <div className="animate-pulse text-foreground/50 font-bold uppercase tracking-widest">Loading Records...</div>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center space-y-4">
        <p className="text-error font-bold">{fetchError}</p>
        <button
          onClick={fetchData}
          className="px-4 py-2 rounded-md bg-primary text-white font-bold uppercase text-sm"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8 animate-fade-in">
      <header className="mb-8">
        <h1 className="text-4xl font-black text-foreground uppercase tracking-tighter mb-2">
          Watch History & Quizzes
        </h1>
        <p className="text-foreground/70 font-semibold">
          Review your past watch sessions, performances, and AI-driven weakness analysis.
        </p>
      </header>

      {/* Analysis Section */}
      {analysis && analysis.totalQuizzes > 0 && (
        <section className="bg-muted p-6 border-2 border-border rounded-md shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Brain className="text-primary" size={24} />
            <h2 className="text-xl font-bold uppercase tracking-widest text-foreground">
              AI Performance Analysis
            </h2>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div className="bg-background border border-border p-4 rounded-md">
              <div className="text-sm font-bold text-foreground/60 uppercase">Quizzes Taken</div>
              <div className="text-3xl font-black text-primary">{analysis.totalQuizzes}</div>
            </div>
            <div className="bg-background border border-border p-4 rounded-md">
              <div className="text-sm font-bold text-foreground/60 uppercase">Average Score</div>
              <div className="text-3xl font-black text-primary">{analysis.averageScore}%</div>
            </div>
            <div className="bg-background border border-border p-4 rounded-md">
              <div className="text-sm font-bold text-foreground/60 uppercase">Weak Topics</div>
              <div className="text-lg font-bold text-error leading-tight mt-1">
                {analysis.weakTopics?.length > 0 ? analysis.weakTopics.join(", ") : "None detected!"}
              </div>
            </div>
          </div>

          <div className="bg-background border border-border p-4 rounded-md">
            <h3 className="font-bold text-foreground mb-2 flex items-center gap-2">
              <AlertCircle size={18} />
              Feedback
            </h3>
            <p className="text-foreground/80 leading-relaxed font-medium">
              {analysis.analysis}
            </p>
          </div>
        </section>
      )}

      {/* History Lists */}
      <div className="space-y-12">
        {incompleteHistory.length > 0 && (
          <section>
            <h2 className="text-2xl font-black text-foreground uppercase tracking-widest mb-6 flex items-center gap-2">
              <Clock className="text-warning" />
              Incomplete Watch History
            </h2>
            <div className="space-y-4">
              {incompleteHistory.map(renderQuizCard)}
            </div>
          </section>
        )}

        <section>
          <h2 className="text-2xl font-black text-foreground uppercase tracking-widest mb-6 flex items-center gap-2">
            <Trophy className="text-secondary" />
            Completed Watch History
          </h2>
          {completedHistory.length === 0 ? (
            <div className="text-center p-12 border-2 border-border border-dashed rounded-md text-foreground/50 font-bold">
              No completed history found. Go study a video!
            </div>
          ) : (
            <div className="space-y-4">
              {completedHistory.map(renderQuizCard)}
            </div>
          )}
        </section>

        {hasMore && (
          <div className="flex justify-center pt-4">
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="px-6 py-2 rounded-md border-2 border-border font-bold uppercase text-sm hover:border-primary transition-colors disabled:opacity-50"
            >
              {loadingMore ? "Loading..." : "Load More"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
