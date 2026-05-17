import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import Footer from "../components/Footer";

export default function PublicLayout() {
  const navigate = useNavigate();

  useEffect(() => {
    // Already logged in? Skip public pages and go straight to the app
    const token = localStorage.getItem("token");
    if (token) {
      navigate("/home", { replace: true });
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">

      <main className="flex-1">
        <Outlet />
      </main>

      <Footer />
    </div>
  );
}