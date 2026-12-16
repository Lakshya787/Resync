import jwt from "jsonwebtoken";
import crypto from "crypto";

export const getAuthCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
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