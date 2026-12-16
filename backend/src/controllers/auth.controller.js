import { User } from "../models/user.model.js";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import {
  clearAuthCookies,
  generateTokenAndSetCookie,
  issueCsrfToken
} from "../utils/generateTokenAndSetCookie.js";
import { sendEmail } from "../services/email.service.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]+$/;

const escapeHtml = (str) =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/* =================================
SIGNUP
================================= */

export const signup = async (req, res) => {
  try {
    const { email, password, fullname, username } = req.body;

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      typeof fullname !== "string" ||
      typeof username !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "All fields are required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedUsername = username.trim();
    const trimmedFullname = fullname.trim();

    if (!normalizedEmail || !normalizedUsername || !trimmedFullname || !password) {
      return res.status(400).json({
        success: false,
        message: "All fields are required"
      });
    }

    if (trimmedFullname.length < 2 || trimmedFullname.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Full name must be between 2 and 100 characters"
      });
    }

    if (
      normalizedUsername.length < 3 ||
      normalizedUsername.length > 30 ||
      !USERNAME_REGEX.test(normalizedUsername)
    ) {
      return res.status(400).json({
        success: false,
        message: "Username must be 3-30 characters and contain only letters, numbers, '.', '_' or '-'"
      });
    }

    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address"
      });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 128 characters"
      });
    }

    const existingEmail = await User.findOne({ email: normalizedEmail });
    if (existingEmail) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists"
      });
    }

    const existingUsername = await User.findOne({ username: normalizedUsername });
    if (existingUsername) {
      return res.status(409).json({
        success: false,
        message: "This username is already taken"
      });
    }

    const verificationToken = crypto.randomBytes(32).toString("hex");

    const user = new User({
      email: normalizedEmail,
      password,
      fullname: trimmedFullname,
      username: normalizedUsername,
      verificationToken,
      verificationTokenExpiresAt: Date.now() + 24 * 60 * 60 * 1000
    });

    await user.save();

    const frontendUrl = (process.env.FRONTEND_URL || "").replace(/\/+$/, "");
    const verificationURL = `${frontendUrl}/verify-email?token=${verificationToken}`;

    try {
      await sendEmail({
        to: user.email,
        subject: "Verify Your Email",
        html: `
          <h2>Email Verification</h2>
          <p>Hello ${escapeHtml(trimmedFullname)},</p>
          <p>Click the link below to verify your email:</p>
          <a href="${verificationURL}">Verify Email</a>
          <p>This link expires in 24 hours.</p>
        `,
        text: `Verify your email: ${verificationURL}`
      });
    } catch (emailErr) {
      console.error("Email failed:", emailErr.response?.data || emailErr.message);
      return res.status(201).json({
        success: true,
        emailSent: false,
        message: "Account created, but the verification email could not be sent."
      });
    }

    return res.status(201).json({
      success: true,
      emailSent: true,
      message: "User created successfully. Please verify your email."
    });
  } catch (error) {
    if (error?.code === 11000) {
      const duplicateField = error.keyPattern?.username
        ? "This username is already taken"
        : error.keyPattern?.email
          ? "An account with this email already exists"
          : "User with this email or username already exists";
      return res.status(409).json({
        success: false,
        message: duplicateField
      });
    }

    console.error("Signup Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

/* =================================
LOGIN
================================= */

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid credentials"
      });
    }

    const isPasswordCorrect = await user.comparePassword(password);

    if (!isPasswordCorrect) {
      return res.status(400).json({
        success: false,
        message: "Invalid credentials"
      });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        success: false,
        message: "Please verify your email first"
      });
    }

    user.lastLogin = new Date();
    await user.save();

    generateTokenAndSetCookie(res, user._id, user.tokenVersion ?? 0);
    const csrfToken = issueCsrfToken(res);

    return res.status(200).json({
      success: true,
      message: "Login successful",
      csrfToken,
      user: {
        _id: user._id,
        email: user.email,
        fullname: user.fullname,
        username: user.username
      }
    });

  } catch (error) {
    console.error("Login Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

/* =================================
LOGOUT
================================= */

export const logout = async (req, res) => {
  try {
    const token = req.cookies?.token;
    if (token && typeof token === "string") {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded?.userId) {
          await User.findByIdAndUpdate(decoded.userId, {
            $inc: { tokenVersion: 1 }
          });
        }
      } catch {
        // Token already invalid/expired; still clear cookies below
      }
    }

    clearAuthCookies(res);

    return res.status(200).json({
      success: true,
      message: "Logged out successfully"
    });

  } catch (error) {
    console.error("Logout Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

/* =================================
GET CURRENT USER
================================= */

export const getMe = async (req, res) => {
  try {
    const csrfToken = issueCsrfToken(res, req.cookies?.csrfToken);

    return res.status(200).json({
      success: true,
      csrfToken,
      user: req.user
    });
  } catch (error) {
    console.error("GetMe Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

/* =================================
VERIFY EMAIL
================================= */
export const verifyEmail = async (req, res) => {
  try {
    const token = req.body?.token;

    if (!token || typeof token !== "string") {
      return res.status(400).json({
        success: false,
        message: "Verification token is missing"
      });
    }

    const user = await User.findOne({
      verificationToken: token,
      verificationTokenExpiresAt: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired verification token"
      });
    }

    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpiresAt = undefined;

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Email verified successfully"
    });

  } catch (error) {
    console.error("Verify Email Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

/* =================================
RESEND VERIFICATION
================================= */
export const resendVerification = async (req, res) => {
  try {
    const { email } = req.body;

    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        success: false,
        message: "Email is required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address"
      });
    }

    const user = await User.findOne({ email: normalizedEmail });

    if (!user || user.isVerified) {
      return res.status(200).json({
        success: true,
        message: "If an unverified account exists for that email, a verification link has been sent."
      });
    }

    const verificationToken = crypto.randomBytes(32).toString("hex");
    user.verificationToken = verificationToken;
    user.verificationTokenExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
    await user.save();

    const frontendUrl = (process.env.FRONTEND_URL || "").replace(/\/+$/, "");
    const verificationURL = `${frontendUrl}/verify-email?token=${verificationToken}`;

    try {
      await sendEmail({
        to: user.email,
        subject: "Verify Your Email",
        html: `
          <h2>Email Verification</h2>
          <p>Hello ${escapeHtml(user.fullname)},</p>
          <p>Click the link below to verify your email:</p>
          <a href="${verificationURL}">Verify Email</a>
          <p>This link expires in 24 hours.</p>
        `,
        text: `Verify your email: ${verificationURL}`
      });
    } catch (emailErr) {
      console.error("Resend verification email failed:", emailErr.response?.data || emailErr.message);
      return res.status(500).json({
        success: false,
        message: "Verification email could not be sent. Please try again later."
      });
    }

    return res.status(200).json({
      success: true,
      message: "If an unverified account exists for that email, a verification link has been sent."
    });
  } catch (error) {
    console.error("Resend Verification Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

/* =================================
FORGOT PASSWORD
================================= */
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        success: false,
        message: "Email is required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address"
      });
    }

    const user = await User.findOne({ email: normalizedEmail });

    if (user) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      const hashedToken = crypto.createHash("sha256").update(rawToken).digest("hex");

      user.resetPasswordToken = hashedToken;
      user.resetPasswordExpiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
      await user.save();

      const frontendUrl = (process.env.FRONTEND_URL || "").replace(/\/+$/, "");
      const resetURL = `${frontendUrl}/reset-password?token=${rawToken}`;

      try {
        await sendEmail({
          to: user.email,
          subject: "Reset Your Password",
          html: `
            <h2>Password Reset</h2>
            <p>Hello ${escapeHtml(user.fullname)},</p>
            <p>Click the link below to reset your password:</p>
            <a href="${resetURL}">Reset Password</a>
            <p>This link expires in 1 hour.</p>
          `,
          text: `Reset your password: ${resetURL}`
        });
      } catch (emailErr) {
        console.error("Forgot password email failed:", emailErr.response?.data || emailErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      message: "If an account with that email exists, a password reset link has been sent."
    });
  } catch (error) {
    console.error("Forgot Password Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

/* =================================
RESET PASSWORD
================================= */
export const resetPassword = async (req, res) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;

    if (typeof token !== "string" || !token.trim()) {
      return res.status(400).json({
        success: false,
        message: "Reset token is missing"
      });
    }

    if (typeof newPassword !== "string" || typeof confirmPassword !== "string" || !newPassword || !confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "New password and confirmation are required"
      });
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 128 characters"
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Passwords do not match"
      });
    }

    const hashedToken = crypto.createHash("sha256").update(token.trim()).digest("hex");

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpiresAt: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset token"
      });
    }

    user.password = newPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpiresAt = undefined;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;

    await user.save();
    clearAuthCookies(res);

    return res.status(200).json({
      success: true,
      message: "Password reset successful. Please log in with your new password."
    });
  } catch (error) {
    console.error("Reset Password Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};