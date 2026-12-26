import mongoose from "mongoose";

const projectSubmissionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    step: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LearningStep",
      required: true,
    },
    repoLink: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
      validate: {
        validator: (value) => {
          try {
            const parsed = new URL(value);
            return parsed.protocol === "http:" || parsed.protocol === "https:";
          } catch {
            return false;
          }
        },
        message: "Repository link must be a valid http or https URL",
      },
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    approved: {
      type: Boolean,
      default: true, // MVP: self-approved
    },
  },
  { timestamps: true }
);

projectSubmissionSchema.index({ user: 1, step: 1 }, { unique: true });
projectSubmissionSchema.index({ user: 1, createdAt: -1 });

export const ProjectSubmission = mongoose.model(
  "ProjectSubmission",
  projectSubmissionSchema
);
