import mongoose from "mongoose";

const auditLogSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      required: false,
      immutable: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      required: false,
      immutable: true,
    },
    actorName: {
      type: String,
      required: false,
      immutable: true,
    },
    actorRole: {
      type: String,
      enum: {
        values: ["admin", "partner", "system"],
        message: "{VALUE} is not a valid role",
      },
      required: true,
      immutable: true,
    },
    action: {
      type: String,
      enum: {
        values: [
          "jobCreated",
          "jobAssigned",
          "statusUpdated",
          "podSlipGenerated",
          "jobCancelled",
          "jobAutoLocked",
          "jobLocked",
          "jobUnlocked",
          "jobArchived",
          "jobUnarchived",
          "itemsEdited",
          "jobDispatched",
          "partnerDeactivated",
          "partnerActivated",
          "partnerCreated",
          "partnerPasswordReset",
          "partnerDeleted",
          "networkChanged",
          "photosPurged",
          "questionRaised",
          "questionReplied",
          "questionFollowUp",
          "questionResolved",
        ],
        message: "{VALUE} is not a valid action",
      },
      required: true,
      immutable: true,
    },
    previousStatus: {
      type: String,
      immutable: true,
    },
    newStatus: {
      type: String,
      immutable: true,
    },
  },
  { timestamps: true },
);

const AuditLog = mongoose.model("AuditLog", auditLogSchema);
export default AuditLog;
