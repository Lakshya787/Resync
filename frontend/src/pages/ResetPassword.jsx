import { useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import ResyncLogo from "../components/ResyncLogo";
import api from "../Api.js";
import Button from "../components/Button";
import Input from "../components/Input";
import Card from "../components/Card";

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const token = searchParams.get("token");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(token ? null : "Missing reset token.");
  const [successMsg, setSuccessMsg] = useState(null);
  const redirectTimeoutRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimeoutRef.current) {
        clearTimeout(redirectTimeoutRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("Missing reset token.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      const res = await api.post("/auth/reset-password", {
        token,
        newPassword,
        confirmPassword,
      });
      setSuccessMsg(res.data?.message || "Password reset successful.");
      redirectTimeoutRef.current = setTimeout(() => navigate("/login"), 2500);
    } catch (err) {
      setError(err.response?.data?.message || "Invalid or expired reset token.");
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
              Reset Password
            </h2>
            <p className="text-foreground/70 mt-2 font-medium">
              Choose a new password for your account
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

          {!successMsg && token && (
            <form onSubmit={handleSubmit} className="space-y-6" noValidate>
              <div>
                <label className="block text-sm font-bold text-foreground mb-2 uppercase tracking-wide">
                  New Password
                </label>
                <Input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-foreground mb-2 uppercase tracking-wide">
                  Confirm New Password
                </label>
                <Input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full mt-4"
                variant="primary"
              >
                {loading ? "RESETTING…" : "RESET PASSWORD"}
              </Button>
            </form>
          )}

          <p className="mt-8 text-center font-bold text-sm text-foreground/70 uppercase tracking-widest">
            <Link to="/login" className="text-primary hover:text-blue-600 transition-colors">
              Back to Login
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
