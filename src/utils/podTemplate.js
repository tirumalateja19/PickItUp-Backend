// Small pieces of the POD slip HTML, kept apart from the worker so they can be tested.

// Bump when the look of the slip changes, so an old job gets a fresh slip (instead of
// "no changes") the next time it is regenerated.
export const TEMPLATE_VERSION = 2;

const escapeHtml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// The network and tracking ID, once the job is dispatched. Empty before that.
export const trackingLines = (shipment) => {
  if (!shipment?.trackingId) return { trackingHeader: "", trackingPod: "" };
  const network = escapeHtml(shipment.networkName || "");
  const id = escapeHtml(shipment.trackingId);
  return {
    trackingHeader: `<div style="font-size:12px; color:#cbd5e1; margin-top:2px;">${network ? `${network} &nbsp;|&nbsp; ` : ""}Tracking ID: <b>${id}</b></div>`,
    trackingPod: `<div style="margin:0 0 12px; font-size:13px;">${network ? `<b>Network:</b> ${network} &nbsp;|&nbsp; ` : ""}<b>Tracking ID:</b> ${id}</div>`,
  };
};

// One photo per sheet, no caption (the slip gets printed).
export const photoPagesHtml = (photos) =>
  photos
    .map(
      (photo) => `
    <div class="pod-page photo-page">
      <img src="${escapeHtml(photo.fileUrl)}" />
    </div>
  `,
    )
    .join("");
