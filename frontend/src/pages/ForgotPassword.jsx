import { useState } from "react";
import { Link } from "react-router-dom";
import ResyncLogo from "../components/ResyncLogo";
import api from "../Api.js";
import Button from "../components/Button";
import Input from "../components/Input";
import Card from "../components/Card";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }

    try {
      setLoading(true);
      const res = await api.post("/auth/forgot-password", { email });
      setSuccessMsg(
        res.data?.message ||
          "If an account with that email exists, a password reset link has been sent."
      );
    } catch (err) {
      setError(
        err.response?.data?.message || "Failed to process request. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted flex flex-col items-center justify-center px-4 py-12 relative overflow-hidden">
      <div className="mb-8 relative z-10 hover:scale-105 transition-transform">
        <Link to="/">
          <ResyncLogo size="lg" />
        </Link>
      </div>

      <div className="w-full max-w-md relative z-10">
        <Card bgColor="bg-background">
          <div className="mb-8 text-center">
            <h2 className="text-3xl font-extrabold uppercase tracking-tighter text-foreground">
              Forgot Password
            </h2>
            <p className="text-foreground/70 mt-2 font-medium">
              Enter your email to receive a password reset link
            </p>
          </div>

          {successMsg && (
            <div className="mb-6 bg-secondary text-white font-bold px-4 py-4 rounded-md uppercase tracking-wide text-sm text-center">
              {successMsg}
            </div>
          )}

          {error && (
            <div className="mb-6 bg-error text-white font-bold px-4 py-4 rounded-md uppercase tracking-wide text-sm text-center">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            <div>
              <label className="block text-sm font-bold text-foreground mb-2 uppercase tracking-wide">
                Email
              </label>
              <Input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full mt-4"
              variant="primary"
            >
              {loading ? "SENDING…" : "SEND RESET LINK"}
            </Button>
          </form>

          <p className="mt-8 text-center font-bold text-sm text-foreground/70 uppercase tracking-widest">
            Remembered your password?{" "}
            <Link to="/login" className="text-primary hover:text-blue-600 transition-colors">
              Back to Login
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
