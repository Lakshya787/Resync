import { UserActiveStep } from "../models/userActiveStep.model.js";
import { UserGoal } from "../models/userGoal.model.js";
import { LearningStep } from "../models/learningStep.model.js";
import { UserSkill } from "../models/userSkill.model.js";
import { Action } from "../models/action.model.js";

import { generateAI } from "../services/gemini.service.js";
import { generateFirstAction } from "../services/action.service.js";
import { grantExp } from "../services/exp.service.js";
import { createNextStepForUser } from "../services/step.service.js";
import { ApiError } from "../utils/ApiError.js";



/* ======================================================
GET ACTIVE STEP
====================================================== */

export const getActiveStep = async (req, res) => {
  try {

    const userId = req.user._id;

    const activeGoal = await UserGoal.findOne({
      user: userId,
      status: "active"
    });

    if (!activeGoal) {
      return res.status(400).json({
        success: false,
        message: "No active goal"
      });
    }

    const activeStep = await UserActiveStep
      .findOne({
        user: userId,
        goal: activeGoal.goal,
        status: "active"
      })
      .populate("step");

    if (!activeStep) {
      return res.status(200).json({
        success: true,
        data: null
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        stepId: activeStep._id,
        title: activeStep.step?.title,
        description: activeStep.step?.description,
        type: activeStep.step?.type,
        deadline: activeStep.deadline
      }
    });

  } catch (error) {
    console.error("Step controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};



/* ======================================================
COMPLETE STEP
====================================================== */

export const completeStep = async (req, res) => {

  try {

    const userId = req.user._id;

    const activeGoal = await UserGoal.findOne({
      user: userId,
      status: "active"
    });

    if (!activeGoal) {
      return res.status(400).json({
        success: false,
        message: "No active goal"
      });
    }

    const activeStep = await UserActiveStep
      .findOne({
        user: userId,
        goal: activeGoal.goal,
        status: "active"
      })
      .populate("step");

    if (!activeStep) {
      return res.status(400).json({
        success: false,
        message: "No active step"
      });
    }


    /* ensure all actions finished */

    if (activeStep.step.type !== "project") {

      const remaining = await Action.countDocuments({
        userActiveStep: activeStep._id,
        status: { $ne: "completed" }
      });

      if (remaining > 0) {

        return res.status(400).json({
          success: false,
          message: "Finish all actions first"
        });

      }
      await grantExp(userId, 200);
    }


    activeStep.status = "completed";
    activeStep.completedAt = new Date();

    await activeStep.save();


    /* skill update */

    if (activeStep.step?.skill) {

      await UserSkill.findOneAndUpdate(
        { user: userId, skill: activeStep.step.skill },
        { $inc: { level: 1 } },
        { upsert: true }
      );

    }


    return res.status(200).json({
      success: true,
      message: "Step completed"
    });

  } catch (error) {
    console.error("Step controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }

};



/* ======================================================
STEP HISTORY
====================================================== */

export const getStepHistory = async (req, res) => {
  try {

    const userId = req.user._id;

    const activeGoal = await UserGoal.findOne({
      user: userId,
      status: "active"
    });

    if (!activeGoal) {
      return res.status(400).json({
        success: false,
        message: "No active goal"
      });
    }

    // roadmap steps
    const roadmapSteps = await LearningStep.find({
      goal: activeGoal.goal
    }).sort({ sequence: 1 });

    // user progress
    const userSteps = await UserActiveStep.find({
      user: userId,
      goal: activeGoal.goal
    });

    const stepMap = {};
    userSteps.forEach(step => {
      stepMap[step.step.toString()] = step;
    });

    const roadmap = roadmapSteps.map(step => {

      const progress = stepMap[step._id.toString()];

      return {
        stepId: step._id,
        title: step.title,
        type: step.type,
        description: step.description,
        sequence: step.sequence,
        status: progress ? progress.status : "locked",
        completedAt: progress?.completedAt || null
      };

    });

    return res.status(200).json({
      success: true,
      data: roadmap
    });

  } catch (error) {
    console.error("Step controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};
/* ======================================================
CREATE STEP
====================================================== */

export const createStep = async (req, res) => {
  try {
    const created = await createNextStepForUser(req.user._id);

    return res.status(201).json({
      success: true,
      message: "Step created",
      data: {
        stepId: created.stepId,
        title: created.title,
        description: created.description,
        type: created.type
      }
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }
    console.error("Step controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};