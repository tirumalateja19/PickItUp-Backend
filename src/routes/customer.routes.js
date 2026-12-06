import { Router } from "express";
import mongoose from "mongoose";
import userAuth from "../middleware/auth.middleware.js";
import { Job } from "../model/Job.model.js";

const customerRouter = Router();

// Customers are not stored separately: they are built from the jobs, grouped by the
// client's phone number. So the list can never drift out of date, and nothing has to
// be filled in by hand. The newest job supplies the name and address shown.
//
// Admins see every customer. A partner only sees customers from jobs assigned to them.

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const scopeFor = (user) =>
  user.role === "admin"
    ? {}
    : { assignedToId: new mongoose.Types.ObjectId(user.id) };

export const buildCustomerPipeline = ({ scope, search, skip, limit }) => {
  const pipeline = [
    { $match: scope },
    // keep only what is needed, so the sort and group stay small even with many jobs
    {
      $project: {
        clientNumber: 1,
        clientName: 1,
        clientAddress: 1,
        clientCity: 1,
        mapLink: 1,
        status: 1,
        createdAt: 1,
      },
    },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: "$clientNumber",
        name: { $first: "$clientName" },
        names: { $addToSet: "$clientName" },
        address: { $first: "$clientAddress" },
        city: { $first: "$clientCity" },
        mapLink: { $first: "$mapLink" },
        lastStatus: { $first: "$status" },
        lastJobAt: { $first: "$createdAt" },
        firstJobAt: { $last: "$createdAt" },
        // cancelled jobs keep the customer on the list but are not counted as parcels
        jobCount: {
          $sum: { $cond: [{ $eq: ["$status", "Cancelled"] }, 0, 1] },
        },
      },
    },
  ];

  if (search) {
    const rx = escapeRegex(search);
    pipeline.push({
      $match: {
        $or: [
          { _id: { $regex: rx, $options: "i" } },
          { names: { $regex: rx, $options: "i" } },
        ],
      },
    });
  }

  pipeline.push(
    { $sort: { lastJobAt: -1 } },
    {
      $facet: {
        data: [
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              phone: "$_id",
              name: 1,
              address: 1,
              city: 1,
              mapLink: 1,
              lastStatus: 1,
              lastJobAt: 1,
              firstJobAt: 1,
              jobCount: 1,
            },
          },
        ],
        total: [{ $count: "n" }],
      },
    },
  );
  return pipeline;
};

//customers list: ?search=&page=&limit=
customerRouter.get("/api/customers", userAuth, async (req, res) => {
  try {
    const search = String(req.query.search || "").trim().slice(0, 50);
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 50);

    const [result] = await Job.aggregate(
      buildCustomerPipeline({
        scope: scopeFor(req.user),
        search,
        skip: (page - 1) * limit,
        limit,
      }),
      { allowDiskUse: true },
    );

    const totalCount = result?.total?.[0]?.n || 0;
    res.status(200).json({
      message: "Fetched Successfully",
      customers: result?.data || [],
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
      currentPage: page,
    });
  } catch (err) {
    res.status(500).json({ message: "Could not load customers" });
  }
});

const sum = (packages, field) =>
  (packages || []).reduce((total, p) => total + (Number(p[field]) || 0), 0);

//one customer's parcels, newest first
customerRouter.get("/api/customers/:phone/jobs", userAuth, async (req, res) => {
  try {
    const phone = String(req.params.phone || "").trim();
    if (!/^[0-9+\-() ]{3,15}$/.test(phone)) {
      return res.status(400).json({ message: "Invalid phone number" });
    }
    const isAdmin = req.user.role === "admin";

    const jobs = await Job.find({ clientNumber: phone, ...scopeFor(req.user) })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.status(200).json({
      message: "Fetched Successfully",
      jobs: jobs.map((j) => {
        const chargeable = sum(j.packages, "weight");
        return {
          _id: j._id,
          createdAt: j.createdAt,
          status: j.status,
          clientName: j.clientName,
          boxes: (j.packages || []).length,
          weight: chargeable || null,
          approxWeight: j.approxWeight,
          networkName: j.networkName,
          isArchived: Boolean(j.isArchived),
          // money and partner details are for the admin only
          ...(isAdmin && {
            assignedTo: j.assignedTo,
            paymentStatus: j.paymentStatus,
            price: j.price,
          }),
        };
      }),
    });
  } catch (err) {
    res.status(500).json({ message: "Could not load parcels" });
  }
});

export default customerRouter;
