// One-off cleanup for jobs dispatched before the automatic photo cleanup existed.
//
//   node src/scripts/purgeDispatchedPhotos.js                 -> dry run, lists the jobs
//   node src/scripts/purgeDispatchedPhotos.js --delete        -> deletes their photos
//   node src/scripts/purgeDispatchedPhotos.js --min-days=14   -> only jobs dispatched 14+ days ago
//                                                                (default: PHOTO_RETENTION_DAYS, or 7)
//
// Only touches dispatched jobs that have a POD slip (the PDF keeps the photos).
import "dotenv/config";
import mongoose from "mongoose";
import { Job } from "../model/Job.model.js";
import { JobPhoto } from "../model/JobPhoto.model.js";
import { Shipment } from "../model/Shipment.model.js";
import { purgeJobPhotos, retentionDays } from "../utils/photoRetention.js";

const args = process.argv.slice(2);
const DO_DELETE = args.includes("--delete");
const minDaysArg = args.find((a) => a.startsWith("--min-days="));
const MIN_DAYS = minDaysArg ? Number(minDaysArg.split("=")[1]) : retentionDays();
const CUTOFF = new Date(Date.now() - MIN_DAYS * 24 * 60 * 60 * 1000);

const run = async () => {
  const uri = process.env.DB_URL || process.env.MONGO_URI;
  if (!uri) throw new Error("Set DB_URL (or MONGO_URI) in your .env");
  await mongoose.connect(uri);

  // the shipment is created at dispatch, so its date is the dispatch date
  const dispatchedIds = await Shipment.find({ createdAt: { $lte: CUTOFF } }).distinct("jobId");
  const jobs = await Job.find({
    _id: { $in: dispatchedIds },
    status: "Dispatched",
    photosPurgedAt: null,
  }).select("_id clientName");

  let photoCount = 0;
  for (const job of jobs) photoCount += await JobPhoto.countDocuments({ jobId: job._id });
  console.log(
    `${jobs.length} dispatched job(s) dispatched ${MIN_DAYS}+ days ago, ${photoCount} photo(s) to delete.`,
  );
  if (!DO_DELETE) {
    console.log("Dry run. Add --delete to actually delete (cannot be undone).");
    return;
  }

  for (const job of jobs) {
    try {
      const result = await purgeJobPhotos(job._id);
      console.log(job._id.toString(), result);
    } catch (err) {
      console.error(job._id.toString(), "failed:", err.message);
    }
  }
};

run()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
