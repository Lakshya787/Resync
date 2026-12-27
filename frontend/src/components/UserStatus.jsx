import { useEffect, useState } from "react";
import api from "../Api";

/* =========================
   XP Progress Bar
========================= */
function XPBar({ current = 0, max = 1 }) {
  const percentage = Math.min(Math.max(current / Math.max(max, 1), 0), 1);

  return (
    <div className="w-full h-2 bg-muted rounded-full overflow-hidden mt-2.5">
      <div
        className="h-full bg-secondary rounded-full transition-all duration-500"
        style={{ width: `${percentage * 100}%` }}
      />
    </div>
  );
}

/* =========================
   User Status Card
========================= */
export default function UserStatus({ user: propUser }) {
  const [fetchedUser, setFetchedUser] = useState(null);
  const [loading, setLoading] = useState(propUser === undefined);

  useEffect(() => {
    if (propUser !== undefined) return;
    let active = true;
    api.get("/dashboard")
      .then((res) => {
        if (active) setFetchedUser(res.data?.data || null);
      })
      .catch((err) => {
        console.error(err.response?.data?.message || "Failed to load dashboard");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [propUser]);

  const user = propUser !== undefined ? propUser : fetchedUser;

  if (loading || !user) {
    return (
      <div className="w-full sm:w-64 shrink-0 px-4 py-3 bg-background rounded-xl border border-border text-foreground/60 font-semibold text-xs uppercase tracking-wider animate-pulse">
        Loading…
      </div>
    );
  }

  return (
    <div className="w-full sm:w-64 shrink-0 px-4 py-3 bg-background rounded-xl border border-border shadow-xs">
      {/* User Row */}
      <div className="flex items-center gap-3 min-w-0">
        <div
          aria-hidden="true"
          className="w-9 h-9 rounded-full bg-primary/10 border border-primary/25 text-primary flex items-center justify-center font-bold text-sm shrink-0"
        >
          {(user.username?.[0] || "?").toUpperCase()}
        </div>

        <div className="min-w-0 flex-1">
          <p
            className="text-sm font-bold text-foreground truncate"
            title={user.username}
          >
            {user.username}
          </p>
          <p className="text-xs font-medium text-foreground/70">
            Level {user.level}
          </p>
        </div>
      </div>

      {/* XP */}
      <XPBar current={user.exp} max={user.nextLevelExp} />

      <p className="text-xs font-medium text-foreground/70 mt-1.5 text-right tabular-nums">
        {user.exp} / {user.nextLevelExp} XP
      </p>
    </div>
  );
}