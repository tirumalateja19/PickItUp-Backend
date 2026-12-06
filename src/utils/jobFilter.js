// The filter used by the dashboard job list, shared with the CSV export so both
// read the same query. Reads: status, assignedToId, fromDate, toDate, clientName,
// payment ("pending" = payment not recorded yet).
// The dashboard list hides archived jobs; the CSV export asks for them too
// (includeArchived) so the date range covers every job created in it.
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const buildJobFilter = (query = {}, { includeArchived = false } = {}) => {
  const { status, assignedToId, fromDate, toDate, clientName, payment } = query;

  const filter = includeArchived ? {} : { isArchived: { $ne: true } };

  if (status === "Open") {
    filter.status = { $in: ["Created", "Assigned", "PickedUp", "AtOffice"] };
  } else if (status === "Completed") {
    filter.status = { $in: ["Dispatched"] };
  } else if (status) {
    filter.status = status;
  }

  if (assignedToId) filter.assignedToId = assignedToId;

  if (payment === "pending") filter.paymentStatus = { $ne: "paid" };

  if (clientName) {
    filter.clientName = { $regex: escapeRegex(clientName), $options: "i" };
  }

  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = new Date(fromDate);
    if (toDate) {
      // include the whole "to" day, not just its first millisecond
      const end = new Date(toDate);
      end.setUTCHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  return filter;
};
