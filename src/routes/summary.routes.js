import { Router } from "express";
import mongoose from "mongoose";
import userAuth from "../middleware/auth.middleware.js";
import { Job } from "../model/Job.model.js";
import { Question } from "../model/Question.model.js";
import { startOfDayInTz, dateInTz } from "../utils/businessTime.js";

const summaryRouter = Router();

const OPEN_STATUSES = ["Created", "Assigned", "PickedUp", "AtOffice"];

// The numbers on the landing dashboard. Admins see every job; a partner only sees
// jobs assigned to them. Archived jobs are left out, like in the job lists.
summaryRouter.get("/api/summary", userAuth, async (req, res) => {
  try {
    const isAdmin = req.user.role === "admin";
    const base = {
      isArchived: { $ne: true },
      ...(isAdmin
        ? {}
        : { assignedToId: new mongoose.Types.ObjectId(req.user.id) }),
    };
    const tz = process.env.BUSINESS_TZ || "UTC";

    const [statusRows, createdToday, awaitingPayment, recent, questions] =
      await Promise.all([
        Job.aggregate([
          { $match: base },
          { $group: { _id: "$status", n: { $sum: 1 } } },
        ]),
        Job.countDocuments({
          ...base,
          createdAt: { $gte: startOfDayInTz(tz) },
        }),
        // open jobs whose payment is not recorded yet (they cannot be dispatched)
        isAdmin
          ? Job.countDocuments({
              ...base,
              status: { $in: OPEN_STATUSES },
              paymentStatus: { $ne: "paid" },
            })
          : null,
        Job.find(base)
          .sort({ createdAt: -1 })
          .limit(5)
          .select("clientName clientCity status createdAt assignedTo")
          .lean(),
        // admin: questions waiting for a reply; partner: replies waiting for them
        Question.countDocuments(
          isAdmin
            ? { status: "open" }
            : {
                partnerId: new mongoose.Types.ObjectId(req.user.id),
                status: "answered",
              },
        ),
      ]);

    const byStatus = {
      Created: 0,
      Assigned: 0,
      PickedUp: 0,
      AtOffice: 0,
      Dispatched: 0,
      Cancelled: 0,
    };
    for (const row of statusRows) {
      if (row._id in byStatus) byStatus[row._id] = row.n;
    }

    res.status(200).json({
      message: "Fetched Successfully",
      today: dateInTz(tz),
      createdToday,
      byStatus,
      open: OPEN_STATUSES.reduce((total, s) => total + byStatus[s], 0),
      awaitingPayment,
      questions,
      recent: recent.map((j) => ({
        _id: j._id,
        clientName: j.clientName,
        clientCity: j.clientCity,
        status: j.status,
        createdAt: j.createdAt,
        ...(isAdmin && { assignedTo: j.assignedTo }),
      })),
    });
  } catch (err) {
    res.status(500).json({ message: "Could not load the summary" });
  }
});

export default summaryRouter;
