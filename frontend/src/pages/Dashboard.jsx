import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import api from "../Api.js";
import StreakFire from "../components/StreakFire.jsx";
import Card from "../components/Card.jsx";
import Button from "../components/Button.jsx";

const Dashboard = () => {
  const outletContext = useOutletContext();
  const sharedDashboard = outletContext?.dashboard;
  const refreshShared = outletContext?.refreshDashboard;

  const [fallbackDashboard, setFallbackDashboard] = useState(null);
  const [loading, setLoading]     = useState(!sharedDashboard);
  const [error, setError]         = useState(null);

  const fetchDashboard = useCallback(async () => {
    if (refreshShared) {
      setError(null);
      await refreshShared();
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.get("/dashboard");
      if (res.data.success) {
        setFallbackDashboard(res.data.data);
      } else {
        setError(res.data.message || "Failed to load dashboard");
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [refreshShared]);

  useEffect(() => {
    if (sharedDashboard) {
      setLoading(false);
      return;
    }
    if (!outletContext) {
      fetchDashboard();
    }
  }, [sharedDashboard, outletContext, fetchDashboard]);

  const dashboard = sharedDashboard || fallbackDashboard;

  if (loading || !dashboard) {
    return (
      <Card bgColor="bg-background" className="animate-pulse">
        <p className="text-foreground/50 font-bold uppercase tracking-wider">Loading dashboard…</p>
      </Card>
    );
  }

  if (error) {
    return (
      <Card variant="danger" bgColor="bg-background">
        <p className="text-error font-bold mb-4">{error}</p>
        <Button onClick={fetchDashboard} variant="danger">
          RETRY
        </Button>
      </Card>
    );
  }

  const streakCount = dashboard.streak ?? 0;

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <div className="bg-primary text-white px-5 py-4 sm:px-6 sm:py-5 rounded-xl shadow-xs">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight break-words [overflow-wrap:anywhere]">
          Welcome back, {dashboard?.username || "User"}
        </h1>
        <p className="text-white/90 text-sm mt-1">
          Stay consistent. Execution beats motivation.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card bgColor="bg-background" className="h-full flex flex-col justify-between p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-foreground/70">
            Current Streak
          </p>
          <div className="mt-2 flex items-center gap-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-primary tabular-nums">
              {streakCount}
            </h2>
            <StreakFire streak={streakCount} compact showLabel={false} />
          </div>
        </Card>

        <Card bgColor="bg-background" className="h-full flex flex-col justify-between p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-foreground/70">
            Completed Steps
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold mt-2 text-secondary tabular-nums">
            {dashboard.completedSteps ?? 0}
          </h2>
        </Card>

        <Card bgColor="bg-background" className="h-full flex flex-col justify-between p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-foreground/70">
            Projects
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold mt-2 text-accent tabular-nums">
            {dashboard.projectCount ?? 0}
          </h2>
        </Card>

        <Card bgColor="bg-background" className="h-full flex flex-col justify-between p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-foreground/70">
            Pace
          </p>
          <h2 className="text-xl sm:text-2xl font-bold mt-2 text-foreground capitalize">
            {dashboard.pacePreference || "—"}
          </h2>
        </Card>
      </div>

      {/* Goal Section */}
      <Card bgColor="bg-background" className="p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground/70 mb-1.5">
            Active Goal
          </h2>

          {dashboard.activeGoal ? (
            <p className="text-primary font-bold text-lg sm:text-xl break-words">
              {dashboard.activeGoal}
            </p>
          ) : (
            <p className="text-foreground/70 text-sm">No active goal</p>
          )}
        </div>

        {/* Active Step */}
        {dashboard.activeStep && (
          <div className="bg-muted/60 border border-border border-l-4 border-l-secondary rounded-xl p-4">
            <h3 className="font-bold text-base sm:text-lg tracking-tight text-foreground break-words">
              {dashboard.activeStep.title}
            </h3>
            <p className="text-xs text-foreground/70 font-semibold uppercase tracking-wider mt-1.5">
              Type: {dashboard.activeStep.type || "—"}
            </p>
            {dashboard.activeStep.deadline && !isNaN(new Date(dashboard.activeStep.deadline)) && (
              <p className="text-xs text-secondary font-semibold uppercase tracking-wider mt-1">
                Deadline: {new Date(dashboard.activeStep.deadline).toLocaleDateString()}
              </p>
            )}
          </div>
        )}

        {/* Current Action */}
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/70 mb-2">
            Current Action
          </h3>

          {dashboard.currentAction ? (
            <div className="bg-primary/5 border border-primary/25 rounded-xl p-4">
              <p className="font-bold text-primary text-base break-words">
                {dashboard.currentAction.title}
              </p>
              {dashboard.currentAction.description && (
                <p className="text-sm text-foreground/80 mt-1.5 break-words">
                  {dashboard.currentAction.description}
                </p>
              )}
              <p className="text-xs text-foreground/65 mt-3 font-semibold uppercase tracking-wider">
                Step Action #{dashboard.currentAction.sequence}
              </p>
            </div>
          ) : (
            <p className="text-foreground/70 text-sm">No pending actions</p>
          )}
        </div>
      </Card>
    </div>
  );
};

export default Dashboard;