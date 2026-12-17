import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Button from "../components/Button";
import api from "../Api";

export default function PublicLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState("loading"); // loading | public | error
  const [errorMsg, setErrorMsg] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;

    api.get("/auth/me")
      .then((res) => {
        if (!active) return;
        if (res.data?.success) {
          navigate("/home", { replace: true });
        } else {
          setStatus("public");
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err.response?.status === 401 || err.response?.status === 403) {
          setStatus("public");
        } else {
          setErrorMsg(
            err.response?.data?.message || "Unable to reach the server. Please try again."
          );
          setStatus("error");
        }
      });

    return () => {
      active = false;
    };
  }, [navigate, retryKey]);

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground font-bold uppercase tracking-widest text-sm">
        Loading…
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground px-4">
        <div className="max-w-md w-full border-2 border-border rounded-lg p-8 text-center space-y-4">
          <h2 className="text-xl font-extrabold uppercase tracking-tight text-error">
            Connection Error
          </h2>
          <p className="text-sm font-medium text-foreground/70">{errorMsg}</p>
          <Button
            onClick={() => {
              setStatus("loading");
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
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {location.pathname === "/about" && <Navbar />}

      <main className="flex-1">
        <Outlet />
      </main>

      <Footer />
    </div>
  );
}