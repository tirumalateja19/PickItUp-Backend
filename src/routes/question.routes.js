import { Router } from "express";
import mongoose from "mongoose";
import userAuth from "../middleware/auth.middleware.js";
import { Job } from "../model/Job.model.js";
import { Question, MAX_MESSAGES } from "../model/Question.model.js";
import createAuditLog from "../utils/createAuditLog.js";

const questionRouter = Router();

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const cleanText = (value) =>
  typeof value === "string" ? value.trim() : "";

const validateText = (text) => {
  if (!text) return "Write your message first";
  if (text.length > 1000) return "Keep the message under 1000 characters";
  return null;
};

// Admins see everything. A partner only sees their own questions.
const scopeFor = (user) =>
  user.role === "admin"
    ? {}
    : { partnerId: new mongoose.Types.ObjectId(user.id) };

const canUse = (user, question) =>
  user.role === "admin" || String(question.partnerId) === user.id;

const audit = (req, jobId, action) =>
  createAuditLog({
    jobId,
    actorId: req.user.id,
    actorRole: req.user.role,
    actorName: req.user.userName,
    action,
  });

//raise a question on a job (partner)
questionRouter.post("/api/jobs/:id/questions", userAuth, async (req, res) => {
  try {
    if (req.user.role !== "partner") {
      return res.status(403).json({ message: "Only partners can raise a question" });
    }
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid job id" });
    }
    const text = cleanText(req.body.text);
    const problem = validateText(text);
    if (problem) return res.status(400).json({ message: problem });

    const job = await Job.findById(id).select("assignedToId clientName");
    if (!job || String(job.assignedToId) !== req.user.id) {
      return res.status(404).json({ message: "Job not found" });
    }

    const existing = await Question.exists({ jobId: id, isOpen: true });
    if (existing) {
      return res.status(409).json({
        message: "This job already has an open question. Add your message to it.",
      });
    }

    const question = new Question({
      jobId: id,
      clientName: job.clientName,
      partnerId: req.user.id,
      partnerName: req.user.userName,
      status: "open",
      messages: [{ by: "partner", byName: req.user.userName, text }],
      messageCount: 1,
    });
    await question.save();

    audit(req, id, "questionRaised");
    res.status(201).json({ message: "Question sent", question });
  } catch (err) {
    // two questions raised at the same moment: the database allows only one
    if (err?.code === 11000) {
      return res.status(409).json({
        message: "This job already has an open question. Add your message to it.",
      });
    }
    res.status(500).json({ message: "Could not send the question" });
  }
});

//reply (admin) or ask again (partner) in an existing question
questionRouter.post("/api/questions/:qid/messages", userAuth, async (req, res) => {
  try {
    const { qid } = req.params;
    if (!isValidId(qid)) {
      return res.status(400).json({ message: "Invalid question id" });
    }
    const text = cleanText(req.body.text);
    const problem = validateText(text);
    if (problem) return res.status(400).json({ message: problem });

    const question = await Question.findById(qid);
    if (!question || !canUse(req.user, question)) {
      return res.status(404).json({ message: "Question not found" });
    }
    if (question.status === "resolved") {
      return res.status(409).json({
        message: "This question is resolved. Raise a new one if you need to.",
      });
    }
    if (question.messages.length >= MAX_MESSAGES) {
      return res.status(409).json({
        message: "This conversation is too long. Resolve it and raise a new question.",
      });
    }

    const isAdmin = req.user.role === "admin";
    question.messages.push({
      by: isAdmin ? "admin" : "partner",
      byName: req.user.userName,
      text,
    });
    question.messageCount = question.messages.length;
    question.lastMessageAt = new Date();
    // an admin reply waits on the partner; a partner message waits on the admin
    question.status = isAdmin ? "answered" : "open";
    await question.save();

    audit(req, question.jobId, isAdmin ? "questionReplied" : "questionFollowUp");
    res.status(200).json({ message: "Message sent", question });
  } catch (err) {
    res.status(500).json({ message: "Could not send the message" });
  }
});

//resolve (admin, or the partner who raised it)
questionRouter.patch("/api/questions/:qid/resolve", userAuth, async (req, res) => {
  try {
    const { qid } = req.params;
    if (!isValidId(qid)) {
      return res.status(400).json({ message: "Invalid question id" });
    }
    const question = await Question.findById(qid);
    if (!question || !canUse(req.user, question)) {
      return res.status(404).json({ message: "Question not found" });
    }
    if (question.status === "resolved") {
      return res.status(200).json({ message: "Already resolved", question });
    }

    question.status = "resolved";
    question.isOpen = false;
    question.resolvedByRole = req.user.role;
    question.resolvedByName = req.user.userName;
    question.resolvedAt = new Date();
    await question.save();

    audit(req, question.jobId, "questionResolved");
    res.status(200).json({ message: "Question resolved", question });
  } catch (err) {
    res.status(500).json({ message: "Could not resolve the question" });
  }
});

//list: ?status=active|open|answered|resolved&page=&limit=
questionRouter.get("/api/questions", userAuth, async (req, res) => {
  try {
    const { status } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 50);

    const filter = { ...scopeFor(req.user) };
    if (status === "active") filter.status = { $in: ["open", "answered"] };
    else if (["open", "answered", "resolved"].includes(status)) filter.status = status;

    const [questions, totalCount] = await Promise.all([
      Question.find(filter)
        .sort({ lastMessageAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select({ messages: { $slice: -1 } }) // only the latest message, for the preview
        .lean(),
      Question.countDocuments(filter),
    ]);

    res.status(200).json({
      message: "Fetched Successfully",
      questions,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
      currentPage: page,
    });
  } catch (err) {
    res.status(500).json({ message: "Could not load the questions" });
  }
});

//all the questions of one job, newest first
questionRouter.get("/api/jobs/:id/questions", userAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ message: "Invalid job id" });
    }
    const questions = await Question.find({ jobId: id, ...scopeFor(req.user) })
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ message: "Fetched Successfully", questions });
  } catch (err) {
    res.status(500).json({ message: "Could not load the questions" });
  }
});

export default questionRouter;
