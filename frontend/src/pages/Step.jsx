import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import api from "../Api";
import Card from "../components/Card";
import Button from "../components/Button";
 
const formatDate = (dateStr) => {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return isNaN(d) ? "—" : d.toDateString();
};
 
export default function Step() {
  const outletContext = useOutletContext();
  const refreshDashboard = outletContext?.refreshDashboard;
  const [activeStep, setActiveStep]       = useState(null);
  const [history, setHistory]             = useState([]);
  const [loading, setLoading]             = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError]                 = useState(null);
  const actionLockRef                     = useRef(false);
 
  const fetchData = useCallback(async () => {
    setError(null);
    try {
      const [activeRes, historyRes] = await Promise.all([
        api.get("/step/active"),
        api.get("/step/history"),
      ]);
      setActiveStep(activeRes.data.data ?? null);
      setHistory(historyRes.data.data ?? []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load steps");
    } finally {
      setLoading(false);
    }
  }, []);
 
  useEffect(() => {
    fetchData();
  }, [fetchData]);
 
  const completeStep = async () => {
    if (actionLockRef.current || actionLoading) return;
    actionLockRef.current = true;
    setError(null);
    try {
      setActionLoading(true);
      await api.post("/step/complete");
      await fetchData();
      await refreshDashboard?.();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to complete step");
    } finally {
      actionLockRef.current = false;
      setActionLoading(false);
    }
  };
 
  const generateNextStep = async () => {
    if (actionLockRef.current || actionLoading) return;
    actionLockRef.current = true;
    setError(null);
    try {
      setActionLoading(true);
      await api.post("/step/create");
      await fetchData();
      await refreshDashboard?.();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to generate next step");
    } finally {
      actionLockRef.current = false;
      setActionLoading(false);
    }
  };
 
  const completedSteps = history.filter((s) => s.status === "completed");

  if (loading) {
    return <div className="text-foreground/50 font-bold uppercase tracking-widest animate-pulse">Loading steps…</div>;
  }
 
  return (
    <div className="space-y-8">
 
      {error && (
        <div className="rounded-md bg-error text-white font-bold px-4 py-4 uppercase tracking-wide text-sm flex justify-between items-center">
          <span>{error}</span>
          <button
            onClick={fetchData}
            className="ml-4 underline text-white hover:text-white/80"
          >
            RETRY
          </button>
        </div>
      )}
 
      {/* ACTIVE STEP */}
      <Card bgColor="bg-background">
        <h2 className="text-xl font-extrabold mb-6 uppercase tracking-tight text-primary">Active Step</h2>
 
        {activeStep ? (
          <>
            <div className="mb-3">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-widest bg-primary/15 text-primary">
                Type: {activeStep.type || "study"}
              </span>
            </div>

            <h3 className="text-3xl font-extrabold mb-4 text-foreground">{activeStep.title}</h3>
 
            {activeStep.description && (
              <p className="text-lg text-foreground/80 font-medium mb-6">
                {activeStep.description}
              </p>
            )}
 
            <p className="text-sm text-secondary font-bold uppercase tracking-widest mb-6">
              Deadline: {formatDate(activeStep.deadline)}
            </p>

            {activeStep.type === "project" && (
              <div className="mb-6 rounded-lg border-2 border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <p className="text-sm font-bold text-foreground/80">
                  This is a project step. Submit your project repository before completing this step to earn 200 EXP.
                </p>
                <Link
                  to="/project"
                  className="inline-flex items-center justify-center rounded-md px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider bg-primary text-white hover:bg-primary/90 transition-colors shrink-0"
                >
                  Submit Project
                </Link>
              </div>
            )}
 
            <Button
              onClick={completeStep}
              disabled={actionLoading}
              variant="secondary"
              className="bg-secondary text-white hover:bg-green-600 w-full md:w-auto"
            >
              {actionLoading ? "COMPLETING…" : "MARK AS COMPLETED"}
            </Button>
          </>
        ) : (
          <>
            <p className="text-foreground/60 font-medium mb-6">No active step right now</p>
 
            <Button
              onClick={generateNextStep}
              disabled={actionLoading}
              variant="primary"
            >
              {actionLoading ? "GENERATING…" : "GENERATE NEXT STEP"}
            </Button>
          </>
        )}
      </Card>
 
      {/* STEP HISTORY */}
      <Card bgColor="bg-background">
        <h2 className="text-xl font-extrabold mb-6 uppercase tracking-tight">Completed Steps</h2>
 
        {completedSteps.length === 0 ? (
          <p className="text-foreground/60 font-medium">No steps completed yet</p>
        ) : (
          <div className="space-y-4">
            {completedSteps.map((s) => (
              <div
                key={s.stepId ?? s._id ?? s.title}
                className="bg-muted p-6 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4 border-l-4 border-secondary"
              >
                <h3 className="font-extrabold text-xl">{s.title}</h3>
                <p className="text-sm font-bold text-foreground/50 uppercase tracking-widest">
                  Completed {formatDate(s.completedAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
 
    </div>
  );
}