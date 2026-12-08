import { JobPhoto } from "../model/JobPhoto.model.js";

// The receiver form is optional: a job has receiver details when all the typed fields
// are filled in, OR when a photo of the receiver details has been uploaded.
export const hasTypedReceiver = (job) =>
  Boolean(
    job.receiverName &&
      job.receiverAddress &&
      job.receiverNumber &&
      job.receiverCity &&
      job.receiverZipCode,
  );

export const hasReceiverDetails = async (job) =>
  hasTypedReceiver(job) ||
  Boolean(await JobPhoto.exists({ jobId: job._id, label: "receiver_details" }));

// What the POD slip shows for the receiver. When the form was skipped and a photo was
// uploaded instead, the slip points to the photo page rather than showing blanks.
export const receiverForSlip = (job, hasReceiverPhoto) => {
  const usePhoto = !hasTypedReceiver(job) && hasReceiverPhoto;
  const orDash = (value) => value || (usePhoto ? "—" : "");
  return {
    receiverName:
      job.receiverName ||
      (usePhoto ? "As per the attached Receiver Details page" : ""),
    receiverAddress: orDash(job.receiverAddress),
    receiverCity: orDash(job.receiverCity),
    receiverZipCode: orDash(job.receiverZipCode),
    receiverPhone: orDash(job.receiverNumber),
  };
};

export const RECEIVER_REQUIRED_MESSAGE =
  "Add the receiver details, or upload them as a photo, before proceeding";
