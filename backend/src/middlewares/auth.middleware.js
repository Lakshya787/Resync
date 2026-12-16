import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";

export const authMiddleware = async (req, res, next) => {
  try {
    const token = req.cookies?.token;

    // 1️⃣ If no HttpOnly cookie token → Unauthorized
    if (!token || typeof token !== "string") {
      return res.status(401).json({
        success: false,
        message: "Not authorized, no token"
      });
    }

    // 2️⃣ Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // 3️⃣ Get user (excluding sensitive auth fields)
    const user = await User.findById(decoded.userId).select(
      "-password -verificationToken -verificationTokenExpiresAt -resetPasswordToken -resetPasswordExpiresAt"
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found"
      });
    }

    // 4️⃣ Check tokenVersion for server-side session invalidation
    if (
      typeof decoded.tokenVersion !== "number" ||
      decoded.tokenVersion !== (user.tokenVersion ?? 0)
    ) {
      return res.status(401).json({
        success: false,
        message: "Not authorized, session invalidated"
      });
    }

    // 5️⃣ Block unverified users
    if (!user.isVerified) {
      return res.status(403).json({
        success: false,
        message: "Email not verified"
      });
    }

    // 6️⃣ Attach user to request
    req.user = user;

    next();

  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Not authorized, token failed"
    });
  }
};
