import cloudinary from "../config/cloudinary.js";
import { Job } from "../model/Job.model.js";
import { JobPhoto } from "../model/JobPhoto.model.js";
import { PodSlip } from "../model/PodSlip.model.js";
import createAuditLog from "./createAuditLog.js";

// A job's photos are deleted from Cloudinary some days after dispatch. The POD slip
// PDF already contains every photo, so it is kept. The wait leaves time to fix or
// regenerate the slip, or to sort out a dispute. Change it with PHOTO_RETENTION_DAYS.
export const retentionDays = () => {
  const days = Number(process.env.PHOTO_RETENTION_DAYS);
  return Number.isFinite(days) && days >= 0 ? days : 7;
};

export const PURGE_JOB_NAME = "purge-dispatched-photos";

// Even with PHOTO_RETENTION_DAYS=0 the cleanup waits a little, so the slip that is
// refreshed at dispatch (tracking details) has finished using the photos first.
const MIN_DELAY_MS = 10 * 60 * 1000;

// Queued when a job is dispatched. BullMQ keeps delayed jobs in Redis, so the purge
// still runs after a restart. Never blocks the dispatch if the queue is down.
export const schedulePhotoPurge = async (queue, jobId) => {
  try {
    await queue.add(
      PURGE_JOB_NAME,
      { jobId: String(jobId) },
      {
        delay: Math.max(
          Math.round(retentionDays() * 24 * 60 * 60 * 1000),
          MIN_DELAY_MS,
        ),
        jobId: `purge-photos-${jobId}`,
        removeOnComplete: true,
        removeOnFail: 50,
      },
    );
    return true;
  } catch (err) {
    console.error(`Could not schedule photo cleanup for job ${jobId}:`, err.message);
    return false;
  }
};

// Deletes the job's photos from Cloudinary and from the database.
// Only runs for a dispatched job whose POD slip exists, so nothing is lost that the
// PDF does not already hold. Safe to run twice.
export const purgeJobPhotos = async (jobId) => {
  const job = await Job.findById(jobId);
  if (!job) return { skipped: "job not found" };
  if (job.photosPurgedAt) return { skipped: "already purged" };
  if (job.status !== "Dispatched") return { skipped: "job is not dispatched" };
  if (job.podSlipStatus === "pending") {
    throw new Error("The POD slip is still being generated, try again later");
  }

  const podSlip = await PodSlip.findOne({ jobId });
  if (!podSlip?.pdfUrl) return { skipped: "no POD slip to keep" };

  const photos = await JobPhoto.find({ jobId });
  let failed = 0;
  for (const photo of photos) {
    try {
      const res = await cloudinary.uploader.destroy(photo.publicId, {
        invalidate: true,
      });
      // "not found" means it is already gone, which is the goal
      if (res.result === "ok" || res.result === "not found") {
        await JobPhoto.deleteOne({ _id: photo._id });
      } else {
        failed++;
      }
    } catch (err) {
      console.error(`Could not delete photo ${photo._id}:`, err.message);
      failed++;
    }
  }

  // leave the job unmarked so a later run retries the photos that are left
  if (failed > 0) {
    throw new Error(`${failed} of ${photos.length} photos could not be deleted`);
  }

  await Job.findByIdAndUpdate(jobId, { photosPurgedAt: new Date() });
  createAuditLog({
    jobId,
    actorRole: "system",
    actorName: "photo cleanup",
    action: "photosPurged",
  });
  return { purged: photos.length };
};
