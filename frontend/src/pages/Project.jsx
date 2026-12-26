import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import api from "../Api";
import Card from "../components/Card";
import Button from "../components/Button";
import Input from "../components/Input";

const isValidHttpUrl = (value) => {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

export default function Project() {
  const outletContext = useOutletContext();
  const refreshDashboard = outletContext?.refreshDashboard;
  const [repoLink, setRepoLink] = useState("");
  const [description, setDescription] = useState("");
  const [history, setHistory] = useState([]);
  const [activeStep, setActiveStep] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const submitLockRef = useRef(false);

  const isProjectStep = activeStep?.type === "project";
 
  const fetchData = useCallback(async () => {
    setLoadError(null);
    try {
      const [historyRes, stepRes] = await Promise.all([
        api.get("/project/history?page=1&limit=20"),
        api.get("/step/active").catch(() => ({ data: { data: null } })),
      ]);
      setHistory(historyRes.data.data ?? []);
      setPage(1);
      setHasMore(Boolean(historyRes.data.pagination?.hasMore));
      setActiveStep(stepRes.data.data ?? null);
    } catch (err) {
      setLoadError(err.response?.data?.message || "Failed to load project history");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMoreHistory = async () => {
    if (loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    setError(null);
    try {
      const res = await api.get(`/project/history?page=${nextPage}&limit=20`);
      const nextItems = res.data.data ?? [];
      setHistory((prev) => {
        const seen = new Set(prev.map((item) => item.projectId));
        const uniqueNew = nextItems.filter((item) => !seen.has(item.projectId));
        return [...prev, ...uniqueNew];
      });
      setPage(nextPage);
      setHasMore(Boolean(res.data.pagination?.hasMore));
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load more projects");
    } finally {
      setLoadingMore(false);
    }
  };
 
  useEffect(() => {
    fetchData();
  }, [fetchData]);
 
  const submitProject = async () => {
    if (!isProjectStep || submitLockRef.current || submitting) return;
    setError(null);
    setSubmittedSuccess(false);
    const trimmedLink = repoLink.trim();
    if (!trimmedLink) {
      setError("Repository link is required");
      return;
    }
    if (!isValidHttpUrl(trimmedLink)) {
      setError("Repository link must be a valid http:// or https:// URL");
      return;
    }

    submitLockRef.current = true;
    try {
      setSubmitting(true);
      await api.post("/project/submit", {
        repoLink: trimmedLink,
        description: description.trim(),
      });

      setRepoLink("");
      setDescription("");
      setSubmittedSuccess(true);
      await fetchData();
      await refreshDashboard?.();
    } catch (err) {
      setError(err.response?.data?.message || "Submission failed");
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };
 
  return (
    <div className="space-y-8">

      {error && (
        <div className="rounded-md bg-error text-white font-bold px-4 py-4 uppercase tracking-wide text-sm">
          {error}
        </div>
      )}

      {submittedSuccess && (
        <div className="rounded-md border-2 border-secondary bg-secondary/10 px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <p className="text-sm font-bold text-foreground">
            Project submitted! Go to your Steps page and mark the step completed to claim +200 EXP.
          </p>
          <Link
            to="/step"
            className="inline-flex items-center justify-center rounded-md px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider bg-secondary text-white hover:bg-green-600 transition-colors shrink-0"
          >
            Complete Step (+200 EXP)
          </Link>
        </div>
      )}
 
      {/* SUBMIT PROJECT */}
      <Card bgColor="bg-background">
        <h2 className="text-xl font-extrabold mb-6 uppercase tracking-tight">
          Submit Project
        </h2>

        {loading ? (
          <p className="text-foreground/50 font-bold uppercase tracking-widest animate-pulse">
            Checking active step…
          </p>
        ) : !isProjectStep ? (
          <div className="space-y-4">
            <p className="text-base font-medium text-foreground/80">
              {activeStep
                ? `Your active step ("${activeStep.title}") is a ${activeStep.type || "study"} step. Complete your actions on the current step until a project step is unlocked.`
                : "No active project step found. Start or complete steps on your active goal to reach a project step."}
            </p>
            <div className="flex flex-wrap gap-3">
              {activeStep ? (
                <Link
                  to="/action"
                  className="inline-flex items-center justify-center rounded-md px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider bg-primary text-white hover:bg-primary/90 transition-colors"
                >
                  Go to Daily Action
                </Link>
              ) : null}
              <Link
                to="/step"
                className="inline-flex items-center justify-center rounded-md px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider bg-muted text-foreground hover:bg-muted/80 transition-colors"
              >
                View Steps
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-md bg-muted px-4 py-3 text-sm font-bold text-foreground/80">
              Active Project Step: {activeStep.title}
            </div>

            <div>
              <label className="block text-sm font-bold text-foreground mb-2 uppercase tracking-wide">Repository Link</label>
              <Input
                value={repoLink}
                onChange={(e) => setRepoLink(e.target.value)}
                placeholder="https://github.com/..."
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-foreground mb-2 uppercase tracking-wide">Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What did you build?"
                className="w-full p-4 rounded-md bg-muted text-foreground focus:border-2 focus:border-primary outline-none h-32 resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Button
                onClick={submitProject}
                disabled={submitting}
                variant="primary"
              >
                {submitting ? "SUBMITTING…" : "SUBMIT PROJECT"}
              </Button>
              <Link
                to="/step"
                className="text-xs font-extrabold uppercase tracking-wider text-secondary hover:underline"
              >
                Already submitted? Complete Step on Steps →
              </Link>
            </div>
          </div>
        )}
      </Card>
 
      {/* PROJECT HISTORY */}
      <Card bgColor="bg-background">
        <h2 className="text-xl font-extrabold mb-6 uppercase tracking-tight">
          Project History
        </h2>
 
        {loading && (
          <p className="text-foreground/50 font-bold uppercase tracking-widest animate-pulse">Loading…</p>
        )}

        {!loading && loadError && (
          <div className="rounded-md bg-error/10 border-2 border-error px-4 py-4 flex items-center justify-between gap-4">
            <p className="text-error font-bold text-sm">{loadError}</p>
            <Button onClick={fetchData} variant="danger">
              RETRY
            </Button>
          </div>
        )}
 
        {!loading && !loadError && history.length === 0 && (
          <p className="text-foreground/60 font-medium">
            No projects submitted yet
          </p>
        )}
 
        <div className="space-y-4">
          {history.map((p) => (
            <div
              key={p.projectId}
              className="bg-muted p-6 rounded-lg transition-transform hover:scale-[1.01]"
            >
              <h3 className="font-extrabold text-xl">
                {p.stepName}
              </h3>
 
              <p className="text-sm font-bold text-foreground/50 uppercase tracking-widest mt-2">
                Type: {p.stepType}
              </p>
 
              {isValidHttpUrl(p.repoLink) ? (
                <a
                  href={p.repoLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary font-bold text-sm block mt-4 hover:underline"
                >
                  {p.repoLink}
                </a>
              ) : (
                <span className="text-foreground/60 font-bold text-sm block mt-4">
                  {p.repoLink}
                </span>
              )}
 
              {p.description && (
                <p className="text-base text-foreground/80 mt-4 font-medium bg-white p-4 rounded-md border-l-4 border-secondary">
                  {p.description}
                </p>
              )}
 
              <p className="text-xs text-foreground/40 mt-4 font-bold uppercase tracking-widest">
                Submitted{" "}
                {p.submittedAt && !Number.isNaN(new Date(p.submittedAt).getTime())
                  ? new Date(p.submittedAt).toLocaleDateString()
                  : "—"}
              </p>
            </div>
          ))}
        </div>

        {!loading && !loadError && hasMore && (
          <div className="mt-6 flex justify-center">
            <Button
              onClick={loadMoreHistory}
              disabled={loadingMore}
              variant="outline"
            >
              {loadingMore ? "LOADING…" : "LOAD MORE"}
            </Button>
          </div>
        )}
      </Card>
 
    </div>
  );
}