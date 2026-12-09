import { Router } from "express";
import userAuth from "../middleware/auth.middleware.js";
import isAdmin from "../middleware/isAdmin.middleware.js";
import { Job } from "../model/Job.model.js";
import mongoose from "mongoose";
import { Shipment } from "../model/Shipment.model.js";
import createAuditLog from "../utils/createAuditLog.js";
import pdfQueue from "../queues/pdfQueue.js";
import { schedulePhotoPurge } from "../utils/photoRetention.js";
import {
  hasReceiverDetails,
  RECEIVER_REQUIRED_MESSAGE,
} from "../utils/receiver.js";
const shipmentRouter = Router();

//shipment
shipmentRouter.post(
  "/api/jobs/:id/shipment",
  userAuth,
  isAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { trackingId, networkName: bodyNetworkName } = req.body;

      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).send("Invalid job id");
      }

      const jobData = await Job.findById(id);
      if (!jobData) {
        return res.status(404).json({ message: "Job not found" });
      }
      if (jobData.paymentStatus !== "paid") {
        return res.status(400).json({
          message:
            "Payment is pending. Record the payment (unlock the job first if it is locked) before dispatching",
        });
      }
      if (!(await hasReceiverDetails(jobData))) {
        return res.status(400).json({ message: RECEIVER_REQUIRED_MESSAGE });
      }
      // The network chosen when the job was created is used, unless the admin picks a
      // different one at the last moment (the "Change" button next to the shipment).
      const requestedNetwork =
        typeof bodyNetworkName === "string" ? bodyNetworkName.trim() : "";
      if (requestedNetwork.length > 30) {
        return res.status(400).json({ message: "Network name is too long" });
      }
      const chosenNetwork = requestedNetwork || jobData.networkName;

      if (!chosenNetwork) {
        return res.status(400).json({ message: "Network name is required" });
      }
      if (!trackingId || !String(trackingId).trim()) {
        return res.status(400).json({ message: "Tracking ID is required" });
      }
      const networkName = chosenNetwork.toUpperCase();
      const networkChanged =
        Boolean(jobData.networkName) &&
        Boolean(requestedNetwork) &&
        requestedNetwork.toUpperCase() !== jobData.networkName.toUpperCase();

      const shipment = await Shipment.create({
        jobId: id,
        networkName,
        trackingId: String(trackingId).trim(),
      });

      await Job.findByIdAndUpdate(id, {
        status: "Dispatched",
        dispatchedAt: new Date(),
        // keep the job in step with the shipment
        ...(requestedNetwork && { networkName: requestedNetwork }),
      });
      // The POD slip is rebuilt to include the network and tracking ID. The admin is
      // recorded as the one who last generated it, while the pickup person printed on
      // the slip stays the assigned partner.
      let podRefreshQueued = false;
      if (jobData.podSlipGenerated && !jobData.photosPurgedAt) {
        try {
          await Job.findByIdAndUpdate(id, { podSlipStatus: "pending" });
          await pdfQueue.add(
            "generate-pod-slip",
            {
              jobId: id,
              generatedById: req.user.id,
              generatedByUsername: req.user.userName,
              actorRole: req.user.role,
              pickupName: jobData.assignedTo || req.user.userName,
              pickupId: jobData.assignedToId || req.user.id,
            },
            {
              jobId: `pod-slip-${id}`,
              removeOnComplete: true,
              removeOnFail: true,
            },
          );
          podRefreshQueued = true;
        } catch (err) {
          console.error(`Could not queue the POD refresh for job ${id}:`, err.message);
        }
      }

      // the photos are deleted from Cloudinary a few days from now (the POD keeps them)
      schedulePhotoPurge(pdfQueue, id);
      if (networkChanged) {
        createAuditLog({
          jobId: id,
          actorId: req.user.id,
          actorRole: req.user.role,
          actorName: req.user.userName,
          action: "networkChanged",
          previousStatus: jobData.networkName,
          newStatus: requestedNetwork,
        });
      }
      createAuditLog({
        jobId: id,
        actorId: req.user.id,
        actorRole: req.user.role,
        actorName: req.user.userName,
        action: "jobDispatched",
        previousStatus: jobData.status,
        newStatus: "dispatched",
      });
      res.status(201).json({
        message: "Shipment recorded, job dispatched",
        shipment,
        podRefreshQueued,
      });
    } catch (error) {
      res
        .status(400)
        .json({ message: "Something went wrong", error: error.message });
    }
  },
);

//the shipment (network and tracking ID) of a dispatched job
shipmentRouter.get(
  "/api/jobs/:id/shipment",
  userAuth,
  isAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ message: "Invalid job id" });
      }
      const shipment = await Shipment.findOne({ jobId: id }).sort({
        createdAt: -1,
      });
      res.status(200).json({
        message: "Fetched Successfully",
        shipment: shipment
          ? {
              networkName: shipment.networkName,
              trackingId: shipment.trackingId,
              createdAt: shipment.createdAt,
            }
          : null,
      });
    } catch (error) {
      res.status(500).json({ message: "Could not load the shipment" });
    }
  },
);

export default shipmentRouter;
