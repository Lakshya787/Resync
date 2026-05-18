import { useEffect, useState } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import Footer from "../components/Footer";
import UserStatus from "../components/UserStatus";
import MascotWidget from "../components/MascotWidget";
import api from "../Api";

export default function DashboardLayout() {
  const [dashboard, setDashboard] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // If no token at all, kick to login immediately
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login", { replace: true, state: { from: location.pathname } });
      return;
    }

    const fetchDashboard = async () => {
      try {
        const res = await api.get("/dashboard");
        if (res.data.success) {
          const dashData = res.data.data;
          setDashboard(dashData);
          
          if (dashData.totalGoals === 0 && location.pathname !== "/onboarding") {
            navigate("/onboarding", { replace: true });
          } else if (dashData.totalGoals > 0 && location.pathname === "/onboarding") {
            navigate("/home", { replace: true });
          }
        }
      } catch (err) {
        // 401 = token expired or invalid → clear it and redirect
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem("token");
          navigate("/login", { replace: true, state: { from: location.pathname } });
        } else {
          console.error(err);
        }
      }
    };

    fetchDashboard();
  }, []);

  return (
    <div className="flex h-screen bg-background text-foreground">
      <Sidebar />

      <div className="flex flex-col flex-1 overflow-hidden">
        <main className="flex-1 overflow-y-auto p-8 space-y-8 bg-muted/50 rounded-tl-3xl border-t-2 border-l-2 border-border">
          {/* Global User Status & Mascot */}
          <div className="flex justify-between items-start w-full">
            {dashboard ? <MascotWidget dashboard={dashboard} /> : <div />}
            {dashboard && <UserStatus user={dashboard} />}
          </div>

          {/* Page Content */}
          <Outlet />

        </main>

        <Footer />
      </div>
    </div>
  );
}