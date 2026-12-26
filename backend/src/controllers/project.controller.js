import { ProjectSubmission } from "../models/projectSubmission.model.js";
import { UserActiveStep } from "../models/userActiveStep.model.js";
import { UserGoal } from "../models/userGoal.model.js";

export const submitProject = async (req, res) => {
  try {
    const userId = req.user._id;
    const { repoLink, description } = req.body;

    if (typeof repoLink !== "string" || !repoLink.trim()) {
      return res.status(400).json({
        success: false,
        message: "Repository link is required"
      });
    }

    if (description !== undefined && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "Description must be a string"
      });
    }

    const trimmedRepoLink = repoLink.trim();
    if (trimmedRepoLink.length > 500) {
      return res.status(400).json({
        success: false,
        message: "Repository link must be 500 characters or fewer"
      });
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(trimmedRepoLink);
    } catch {
      parsedUrl = null;
    }

    if (!parsedUrl || !["http:", "https:"].includes(parsedUrl.protocol)) {
      return res.status(400).json({
        success: false,
        message: "Repository link must be a valid http or https URL"
      });
    }

    const trimmedDescription = typeof description === "string" ? description.trim() : "";
    if (trimmedDescription.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Description must be 2000 characters or fewer"
      });
    }

    // 1️⃣ Ensure active goal exists
    const activeGoal = await UserGoal.findOne({
      user: userId,
      status: "active"
    });

    if (!activeGoal) {
      return res.status(400).json({
        success: false,
        message: "No active goal found"
      });
    }

    // 2️⃣ Ensure active step exists
    const activeStep = await UserActiveStep.findOne({
      user: userId,
      goal: activeGoal.goal,
      status: "active"
    }).populate("step");

    if (!activeStep || !activeStep.step) {
      return res.status(400).json({
        success: false,
        message: "No active step found"
      });
    }

    // 3️⃣ Ensure step type is project
    if (activeStep.step.type !== "project") {
      return res.status(400).json({
        success: false,
        message: "Current active step is not a project step"
      });
    }

    // 4️⃣ Prevent duplicate submission
    const existingSubmission = await ProjectSubmission.findOne({
      user: userId,
      step: activeStep.step._id
    });

    if (existingSubmission) {
      return res.status(409).json({
        success: false,
        message: "Project already submitted for this step"
      });
    }

    // 5️⃣ Create submission
    const submission = await ProjectSubmission.create({
      user: userId,
      step: activeStep.step._id,
      repoLink: trimmedRepoLink,
      description: trimmedDescription,
      approved: true
    });

    return res.status(201).json({
      success: true,
      message: "Project submitted successfully",
      data: submission
    });

  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Project already submitted for this step"
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }
    console.error("Project controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};
export const getProjectHistory = async (req, res) => {
  try {
    const userId = req.user._id;
    const page = Math.max(1, parseInt(req.query?.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query?.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const [submissions, total] = await Promise.all([
      ProjectSubmission.find({ user: userId })
        .populate("step")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ProjectSubmission.countDocuments({ user: userId })
    ]);

    return res.status(200).json({
      success: true,
      message: "Project history fetched successfully",
      pagination: {
        page,
        limit,
        total,
        hasMore: skip + submissions.length < total
      },
      data: submissions.map(p => ({
        projectId: p._id,
        stepName: p.step?.title || "Untitled Project",
        stepType: p.step?.type || "project",
        repoLink: p.repoLink,
        description: p.description,
        approved: p.approved,
        submittedAt: p.createdAt
      }))
    });

  } catch (error) {
    console.error("Project controller error:", error?.message || error);
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};