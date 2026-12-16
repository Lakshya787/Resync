import { User } from "../models/user.model.js";
import {
  generateTokenAndSetCookie,
  issueCsrfToken
} from "../utils/generateTokenAndSetCookie.js";

export const updateProfile = async (req, res) => {
  try {
    const userId = req.user._id;
    const { fullname, education } = req.body;

    const updates = {};
    if (fullname !== undefined) {
      if (typeof fullname !== "string" || fullname.trim().length < 2 || fullname.trim().length > 100) {
        return res.status(400).json({
          success: false,
          message: "Full name must be between 2 and 100 characters"
        });
      }
      updates.fullname = fullname.trim();
    }

    if (education !== undefined) {
      if (typeof education !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid education value"
        });
      }
      updates.education = education.trim();
    }

    const user = await User.findByIdAndUpdate(
      userId,
      updates,
      { new: true, runValidators: true }
    ).select(
      "-password -verificationToken -verificationTokenExpiresAt -resetPasswordToken -resetPasswordExpiresAt"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }

    return res.status(200).json({
      success: true,
      user
    });

  } catch (error) {
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    console.error("Update Profile Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};

export const changePassword = async (req, res) => {
  try {
    const userId = req.user._id;
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string" ||
      typeof confirmPassword !== "string" ||
      !currentPassword ||
      !newPassword ||
      !confirmPassword
    ) {
      return res.status(400).json({
        success: false,
        message: "All fields are required"
      });
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({
        success: false,
        message: "New password must be between 8 and 128 characters"
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Passwords do not match"
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }

    const isPasswordCorrect = await user.comparePassword(currentPassword);

    if (!isPasswordCorrect) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect"
      });
    }

    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;

    await user.save(); // triggers pre("save") hook

    // Issue fresh session cookies to the current session while invalidating all others
    generateTokenAndSetCookie(res, user._id, user.tokenVersion);
    const csrfToken = issueCsrfToken(res);

    return res.status(200).json({
      success: true,
      csrfToken,
      message: "Password updated successfully"
    });

  } catch (error) {
    console.error("Change Password Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};