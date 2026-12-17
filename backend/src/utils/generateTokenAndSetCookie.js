import jwt from "jsonwebtoken";
import crypto from "crypto";

export const getAuthCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === "production";
  const envSameSite = process.env.COOKIE_SAME_SITE?.trim().toLowerCase();
  const sameSite = ["lax", "strict", "none"].includes(envSameSite)
    ? envSameSite
    : isProduction
      ? "none"
      : "lax";

  const envSecure = process.env.COOKIE_SECURE?.trim().toLowerCase();
  const secure =
    envSecure === "true"
      ? true
      : envSecure === "false"
        ? false
        : sameSite === "none" || isProduction;

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
  };
};

export const getCsrfCookieOptions = () => {
  const { secure, sameSite, path } = getAuthCookieOptions();
  return {
    httpOnly: false,
    secure,
    sameSite,
    path,
  };
};

export const issueCsrfToken = (res, existingToken) => {
  const csrfToken =
    typeof existingToken === "string" && existingToken.length >= 32
      ? existingToken
      : crypto.randomBytes(32).toString("hex");

  res.cookie("csrfToken", csrfToken, {
    ...getCsrfCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return csrfToken;
};

export const clearAuthCookies = (res) => {
  res.clearCookie("token", getAuthCookieOptions());
  res.clearCookie("csrfToken", getCsrfCookieOptions());
};

export const generateTokenAndSetCookie = (res, userId, tokenVersion = 0) => {
  const token = jwt.sign(
    { userId, tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.cookie("token", token, {
    ...getAuthCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return token;
};