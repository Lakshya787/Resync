import { useCallback, useEffect, useRef, useState } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import Footer from "../components/Footer";
import UserStatus from "../components/UserStatus";
import MascotWidget from "../components/MascotWidget";
import Button from "../components/Button";
import api from "../Api";

export default function DashboardLayout() {
  const [dashboard, setDashboard] = useState(null);
  const [guardStatus, setGuardStatus] = useState("loading"); // loading | ready | error
  const [guardError, setGuardError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const navigateRef = useRef(navigate);
  const locationPathRef = useRef(location.pathname);

  useEffect(() => {
    navigateRef.current = navigate;
    locationPathRef.current = location.pathname;
  }, [navigate, location.pathname]);

  const refreshDashboard = useCallback(async () => {
    try {
      const res = await api.get("/dashboard");
      if (res.data.success) {
        setDashboard(res.data.data);
      }
    } catch (err) {
      console.error("Failed to refresh dashboard:", err);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const verifyAndLoad = async () => {
      try {
        await api.get("/auth/me");
        if (!active) return;

        const res = await api.get("/dashboard");
        if (!active) return;

        if (res.data.success) {
          setDashboard(res.data.data);
        }
        setGuardStatus("ready");
      } catch (err) {
        if (!active) return;
        if (err.response?.status === 401 || err.response?.status === 403) {
          navigateRef.current("/login", {
            replace: true,
            state: { from: locationPathRef.current },
          });
        } else {
          setGuardError(
            err.response?.data?.message || "Unable to verify your session. Please try again."
          );
          setGuardStatus("error");
        }
      }
    };

    verifyAndLoad();
    return () => {
      active = false;
    };
  }, [retryKey]);

  useEffect(() => {
    if (guardStatus !== "ready" || !dashboard) return;

    const isOnboarded =
      Boolean(dashboard.hasCompletedOnboarding) || dashboard.totalGoals > 0;

    if (!isOnboarded && location.pathname !== "/onboarding") {
      navigate("/onboarding", { replace: true });
    } else if (isOnboarded && location.pathname === "/onboarding") {
      navigate("/home", { replace: true });
    }
  }, [guardStatus, dashboard, location.pathname, navigate]);

  if (guardStatus === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground font-bold uppercase tracking-widest text-sm">
        Checking session…
      </div>
    );
  }

  if (guardStatus === "error") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground px-4">
        <div className="max-w-md w-full border-2 border-border rounded-lg p-8 text-center space-y-4">
          <h2 className="text-xl font-extrabold uppercase tracking-tight text-error">
            Connection Error
          </h2>
          <p className="text-sm font-medium text-foreground/70">{guardError}</p>
          <Button
            onClick={() => {
              setGuardStatus("loading");
              setRetryKey((k) => k + 1);
            }}
            variant="primary"
          >
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row h-screen bg-background text-foreground">
      <Sidebar />

      <div className="flex flex-col flex-1 overflow-hidden min-w-0">
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 space-y-6 md:space-y-8 bg-muted/50 md:rounded-tl-3xl border-t-2 md:border-l-2 border-border">
          {/* Global User Status & Mascot */}
          <div className="flex flex-col sm:flex-row justify-between items-start gap-4 w-full">
            {dashboard ? <MascotWidget dashboard={dashboard} /> : <div />}
            {dashboard && <UserStatus user={dashboard} />}
          </div>

          {/* Page Content */}
          <Outlet context={{ dashboard, refreshDashboard }} />

        </main>

        <Footer />
      </div>
    </div>
  );
}