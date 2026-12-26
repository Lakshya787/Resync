import mongoose from "mongoose";
import { Action } from "../models/action.model.js";
import { UserActiveStep } from "../models/userActiveStep.model.js";
import { UserGoal } from "../models/userGoal.model.js";
import { generateNextAction } from "../services/action.service.js";
import { grantExp } from "../services/exp.service.js";

const getScopedActiveStep = async (userId, { populateStep = false } = {}) => {
  const activeGoal = await UserGoal.findOne({
    user: userId,
    status: "active"
  });

  if (!activeGoal) {
    return { activeGoal: null, activeStep: null };
  }

  let query = UserActiveStep.findOne({
    user: userId,
    goal: activeGoal.goal,
    status: "active"
  });

  if (populateStep) {
    query = query.populate("step");
  }

  const activeStep = await query;
  return { activeGoal, activeStep };
};

const serializeAction = (action) => {
  if (!action) return null;
  const plain = typeof action.toObject === "function" ? action.toObject() : { ...action };
  return {
    ...plain,
    activeSessionStartedAt:
      plain.status === "in-progress" ? plain.lastSessionStart || null : null
  };
};

/* ======================================================
GET CURRENT ACTIVE ACTION
====================================================== */

export const getActiveAction = async (req, res) => {
  try {
    const userId = req.user._id;
    const { activeStep } = await getScopedActiveStep(userId);

    if (!activeStep) {
      return res.status(200).json({
        success: true,
        data: null
      });
    }

    const action = await Action.findOne({
      user: userId,
      userActiveStep: activeStep._id,
      status: { $in: ["pending", "in-progress"] }
    }).sort({ sequence: 1 });

    return res.status(200).json({
      success: true,
      data: serializeAction(action)
    });

  } catch (error) {
    console.error("Action controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};



/* ======================================================
START SESSION
====================================================== */

export const startSession = async (req, res) => {
  try {
    const userId = req.user._id;
    const { actionId } = req.body || {};

    if (actionId !== undefined && !mongoose.Types.ObjectId.isValid(actionId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid action ID"
      });
    }

    const { activeStep } = await getScopedActiveStep(userId);

    if (!activeStep) {
      return res.status(400).json({
        success: false,
        message: "No active step"
      });
    }

    const action = await Action.findOne({
      user: userId,
      userActiveStep: activeStep._id,
      ...(actionId ? { _id: actionId } : {}),
      status: { $in: ["pending", "in-progress"] }
    }).sort({ sequence: 1 });

    if (!action) {
      return res.status(400).json({
        success: false,
        message: "No active action"
      });
    }

    if (action.status === "in-progress") {
      return res.status(409).json({
        success: false,
        message: "Session is already running",
        activeSessionStartedAt: action.lastSessionStart || null
      });
    }

    const now = new Date();
    const startedAction = await Action.findOneAndUpdate(
      { _id: action._id, user: userId, status: "pending" },
      {
        $set: {
          status: "in-progress",
          lastSessionStart: now,
          ...(action.startedAt ? {} : { startedAt: now })
        }
      },
      { new: true }
    );

    if (!startedAction) {
      return res.status(409).json({
        success: false,
        message: "Session is already running"
      });
    }

    return res.json({
      success: true,
      message: "Session started",
      data: {
        activeSessionStartedAt: startedAction.lastSessionStart
      }
    });

  } catch (error) {
    console.error("Action controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};



/* ======================================================
STOP SESSION
====================================================== */

export const stopSession = async (req, res) => {
  try {
    const userId = req.user._id;
    const { actionId } = req.body || {};

    if (actionId !== undefined && !mongoose.Types.ObjectId.isValid(actionId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid action ID"
      });
    }

    const { activeStep } = await getScopedActiveStep(userId);

    if (!activeStep) {
      return res.status(400).json({
        success: false,
        message: "No active step"
      });
    }

    const action = await Action.findOne({
      user: userId,
      userActiveStep: activeStep._id,
      ...(actionId ? { _id: actionId } : {}),
      status: "in-progress"
    }).sort({ sequence: 1 });

    if (!action) {
      return res.status(400).json({
        success: false,
        message: "No active session"
      });
    }

    const elapsedMs = action.lastSessionStart
      ? Math.max(0, Date.now() - new Date(action.lastSessionStart).getTime())
      : 0;
    const elapsedMinutes = Math.floor(elapsedMs / 60000);

    const stoppedAction = await Action.findOneAndUpdate(
      { _id: action._id, user: userId, status: "in-progress" },
      {
        $set: {
          status: "pending",
          lastSessionStart: null
        },
        $inc: {
          totalTrackedMinutes: elapsedMinutes
        }
      },
      { new: true }
    );

    if (!stoppedAction) {
      return res.status(409).json({
        success: false,
        message: "Session was already stopped"
      });
    }

    return res.status(200).json({
      success: true,
      message: "Session stopped",
      data: {
        totalTrackedMinutes: stoppedAction.totalTrackedMinutes
      }
    });

  } catch (error) {
    console.error("Action controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};



/* ======================================================
COMPLETE ACTION
====================================================== */

export const completeAction = async (req, res) => {
  try {
    const userId = req.user._id;
    const { actionId } = req.body || {};

    if (actionId !== undefined && !mongoose.Types.ObjectId.isValid(actionId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid action ID"
      });
    }

    const { activeStep } = await getScopedActiveStep(userId, { populateStep: true });

    if (!activeStep || !activeStep.step) {
      return res.status(400).json({
        success: false,
        message: "No active step"
      });
    }

    const action = await Action.findOne({
      user: userId,
      userActiveStep: activeStep._id,
      ...(actionId ? { _id: actionId } : {}),
      status: { $in: ["pending", "in-progress"] }
    }).sort({ sequence: 1 });

    if (!action) {
      return res.status(404).json({
        success: false,
        message: "No active action"
      });
    }

    const runningMinutes =
      action.status === "in-progress" && action.lastSessionStart
        ? Math.max(0, Math.floor((Date.now() - new Date(action.lastSessionStart).getTime()) / 60000))
        : 0;
    const effectiveTrackedMinutes = (action.totalTrackedMinutes || 0) + runningMinutes;

    if (effectiveTrackedMinutes < action.minRequiredMinutes) {
      return res.status(400).json({
        success: false,
        message: `Track at least ${action.minRequiredMinutes} minutes before completing this action`
      });
    }

    const completedAt = new Date();
    const completedAction = await Action.findOneAndUpdate(
      { _id: action._id, user: userId, status: { $in: ["pending", "in-progress"] } },
      {
        $set: {
          status: "completed",
          completedAt,
          lastSessionStart: null,
          totalTrackedMinutes: effectiveTrackedMinutes
        }
      },
      { new: true }
    );

    if (!completedAction) {
      return res.status(409).json({
        success: false,
        message: "Action was already completed"
      });
    }

    const completedActions = await Action.countDocuments({
      userActiveStep: activeStep._id,
      status: "completed"
    });

    const maxActions = activeStep.step.estimatedDays;

    if (completedActions < maxActions) {
      await generateNextAction(activeStep._id);
    }

    await grantExp(completedAction.user, 25, true);

    return res.status(200).json({
      success: true,
      message: "Action completed. Next action unlocked."
    });

  } catch (error) {
    console.error("Action controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};
/* ======================================================
GET ACTION HISTORY
====================================================== */

export const getActionHistory = async (req, res) => {
  try {

    const userId = req.user._id;
    const filter = {
      user: userId,
      status: "completed"
    };

    const { month, from, to } = req.query || {};
    if (typeof month === "string" && /^\d{4}-\d{2}$/.test(month.trim())) {
      const [yStr, mStr] = month.trim().split("-");
      const y = Number(yStr);
      const m = Number(mStr);
      if (m >= 1 && m <= 12) {
        // Widen range by 1 day on each edge so client timezones (e.g. IST) don't miss boundary days
        const start = new Date(Date.UTC(y, m - 1, 1));
        start.setUTCDate(start.getUTCDate() - 1);
        const end = new Date(Date.UTC(y, m, 1));
        end.setUTCDate(end.getUTCDate() + 1);
        filter.$or = [
          { completedAt: { $gte: start, $lt: end } },
          { completedAt: null, updatedAt: { $gte: start, $lt: end } }
        ];
      }
    } else if (from || to) {
      const range = {};
      if (from) {
        const fromDate = new Date(from);
        if (Number.isNaN(fromDate.getTime())) {
          return res.status(400).json({ success: false, message: "Invalid 'from' date" });
        }
        range.$gte = fromDate;
      }
      if (to) {
        const toDate = new Date(to);
        if (Number.isNaN(toDate.getTime())) {
          return res.status(400).json({ success: false, message: "Invalid 'to' date" });
        }
        range.$lte = toDate;
      }
      if (Object.keys(range).length > 0) {
        filter.completedAt = range;
      }
    }

    const page = Math.max(1, parseInt(req.query?.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query?.limit, 10) || 200));
    const skip = (page - 1) * limit;

    const [history, total] = await Promise.all([
      Action.find(filter)
        .sort({ completedAt: -1 })
        .skip(skip)
        .limit(limit)
        .select("title description sequence completedAt"),
      Action.countDocuments(filter)
    ]);

    return res.status(200).json({
      success: true,
      count: history.length,
      total,
      pagination: {
        page,
        limit,
        total,
        hasMore: skip + history.length < total
      },
      data: history
    });

  } catch (error) {
    console.error("Action controller error:", error?.message || error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};