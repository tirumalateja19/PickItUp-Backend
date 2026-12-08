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
      res
        .status(201)
        .json({ message: "Shipment recorded, job dispatched", shipment });
    } catch (error) {
      res
        .status(400)
        .json({ message: "Something went wrong", error: error.message });
    }
  },
);

export default shipmentRouter;
