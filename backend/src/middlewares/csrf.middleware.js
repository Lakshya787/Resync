import crypto from "crypto";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const CSRF_EXEMPT_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/signup",
  "/api/v1/auth/verify-email",
  "/api/v1/auth/resend-verification",
  "/api/v1/auth/forgot-password",
  "/api/v1/auth/reset-password"
]);

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "https://resync-liard.vercel.app"
];

export const csrfProtection = (allowedOrigins = DEFAULT_ALLOWED_ORIGINS) => {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    if (CSRF_EXEMPT_PATHS.has(req.path)) {
      return next();
    }

    // Only enforce CSRF when cookie-based auth is present
    if (!req.cookies?.token) {
      return next();
    }

    const origin = req.get("origin");
    const referer = req.get("referer");
    const host = req.get("host");
    const sameHostOrigins = host ? [`http://${host}`, `https://${host}`] : [];
    const validOrigins = new Set([...allowedOrigins, ...sameHostOrigins]);

    if (origin) {
      if (!validOrigins.has(origin)) {
        return res.status(403).json({
          success: false,
          message: "CSRF origin check failed"
        });
      }
    } else if (referer) {
      try {
        const refererOrigin = new URL(referer).origin;
        if (!validOrigins.has(refererOrigin)) {
          return res.status(403).json({
            success: false,
            message: "CSRF referer check failed"
          });
        }
      } catch {
        return res.status(403).json({
          success: false,
          message: "CSRF referer check failed"
        });
      }
    }

    const cookieToken = req.cookies?.csrfToken;
    const headerToken = req.get("x-csrf-token");

    if (
      typeof cookieToken !== "string" ||
      typeof headerToken !== "string" ||
      cookieToken.length === 0 ||
      headerToken.length === 0
    ) {
      return res.status(403).json({
        success: false,
        message: "CSRF token missing"
      });
    }

    const cookieBuf = Buffer.from(cookieToken);
    const headerBuf = Buffer.from(headerToken);

    if (
      cookieBuf.length !== headerBuf.length ||
      !crypto.timingSafeEqual(cookieBuf, headerBuf)
    ) {
      return res.status(403).json({
        success: false,
        message: "Invalid CSRF token"
      });
    }

    next();
  };
};
