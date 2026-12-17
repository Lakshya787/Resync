import { UserGoal } from "../models/userGoal.model.js";
import { UserActiveStep } from "../models/userActiveStep.model.js";
import { ProjectSubmission } from "../models/projectSubmission.model.js";
import { Action } from "../models/action.model.js";
import { User } from "../models/user.model.js";
import { Goal } from "../models/goal.model.js";

import { expRequired } from "../services/exp.service.js";
import { generateNextAction } from "../services/action.service.js";

import { createNextStepForUser } from "../services/step.service.js";

export const getDashboard = async (req, res) => {
  try {

    const userId = req.user._id;

    /* USER */

    const user = await User.findById(userId);
    const nextLevelExp = expRequired(user.level);

    /* ACTIVE GOAL */

    const activeGoal = await UserGoal
      .findOne({
        user: userId,
        status: "active"
      })
      .populate("goal");

    /* ACTIVE STEP */

    let activeStep = activeGoal?.goal
      ? await UserActiveStep
          .findOne({
            user: userId,
            goal: activeGoal.goal._id,
            status: "active"
          })
          .populate("step")
      : null;

    /* CREATE STEP IF NONE */

    if (!activeStep && activeGoal?.goal) {
      try {
        await createNextStepForUser(userId);
      } catch (stepErr) {
        console.error("Auto-create step in dashboard failed:", stepErr);
      }

      activeStep = await UserActiveStep
        .findOne({
          user: userId,
          goal: activeGoal.goal._id,
          status: "active"
        })
        .populate("step");
    }

    const totalGoals = await Goal.countDocuments({ createdBy: userId });


    /* CURRENT ACTION */

    let currentAction = null;

    if (activeStep) {

      currentAction = await Action.findOne({
        userActiveStep: activeStep._id,
        status: { $in: ["pending", "in-progress"] }
      }).sort({ sequence: 1 });


      /* GENERATE NEXT ACTION */

      if (!currentAction) {
        currentAction = await generateNextAction(activeStep._id);
      }

    }


    /* COMPLETED STEPS */

    const completedStepsCount = await UserActiveStep.countDocuments({
      user: userId,
      status: "completed"
    });


    /* PROJECT COUNT */

    const projectCount = await ProjectSubmission.countDocuments({
      user: userId
    });


    return res.status(200).json({
      success: true,
      message: "Dashboard fetched successfully",
      data: {

        username: user.username,
        level: user.level,
        exp: user.exp,
        nextLevelExp,
        streak: user.currentStreak,
        education: user.education,

        activeGoal: activeGoal?.goal?.name || null,
        pacePreference: activeGoal?.pacePreference || null,
        totalGoals,
        hasCompletedOnboarding: Boolean(user.hasCompletedOnboarding) || totalGoals > 0,

        activeStep: activeStep
          ? {
              title: activeStep.step?.title,
              type: activeStep.step?.type,
              deadline: activeStep.deadline
            }
          : null,

        currentAction: currentAction
          ? {
              title: currentAction.title,
              description: currentAction.description,
              sequence: currentAction.sequence,
              status: currentAction.status
            }
          : null,

        completedSteps: completedStepsCount,
        projectCount

      }
    });

  } catch (error) {
    console.error("Get Dashboard Error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });

  }
};