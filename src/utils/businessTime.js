// "Today" must follow the business timezone (set BUSINESS_TZ, e.g. Asia/Kolkata),
// not the server's, or the counts reset at the wrong hour. Falls back to UTC.
const partsIn = (timeZone, date) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );

const safeParts = (timeZone, date) => {
  try {
    return partsIn(timeZone, date);
  } catch {
    return partsIn("UTC", date);
  }
};

// The moment today began in the given timezone, as a Date.
export const startOfDayInTz = (
  timeZone = process.env.BUSINESS_TZ || "UTC",
  now = new Date(),
) => {
  const p = safeParts(timeZone, now);
  const localAsUtc = Date.UTC(
    +p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second,
  );
  const offset = localAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day) - offset);
};

// Today's date in the given timezone, as YYYY-MM-DD.
export const dateInTz = (
  timeZone = process.env.BUSINESS_TZ || "UTC",
  now = new Date(),
) => {
  const p = safeParts(timeZone, now);
  return `${p.year}-${p.month}-${p.day}`;
};
