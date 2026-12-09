import mongoose from "mongoose";

// A partner raises a question on a job, the admin replies, and the partner can ask
// again; it stays one thread until it is resolved. A resolved thread is kept as
// history, and a new question can then be raised on the same job.
//
//   open      -> the partner asked, waiting for the admin
//   answered  -> the admin replied, the partner can ask again
//   resolved  -> closed
const messageSchema = new mongoose.Schema(
  {
    by: { type: String, enum: ["partner", "admin"], required: true },
    byName: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

export const MAX_MESSAGES = 200;

const questionSchema = new mongoose.Schema(
  {
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true },
    clientName: { type: String, trim: true }, // shown in lists without loading the job
    partnerId: { type: mongoose.Schema.Types.ObjectId, ref: "Partner", required: true },
    partnerName: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["open", "answered", "resolved"],
      default: "open",
    },
    // false once resolved; lets the database allow only one unresolved thread per job
    isOpen: { type: Boolean, default: true },
    messages: { type: [messageSchema], default: [] },
    messageCount: { type: Number, default: 0 },
    lastMessageAt: { type: Date, default: Date.now },
    resolvedByRole: { type: String, enum: ["partner", "admin"] },
    resolvedByName: { type: String },
    resolvedAt: Date,
  },
  { timestamps: true },
);

questionSchema.index(
  { jobId: 1 },
  { unique: true, partialFilterExpression: { isOpen: true } },
);
questionSchema.index({ status: 1, lastMessageAt: -1 });
questionSchema.index({ partnerId: 1, status: 1, lastMessageAt: -1 });

export const Question =
  mongoose.models.Question || mongoose.model("Question", questionSchema);
