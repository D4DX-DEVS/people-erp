// Campaign helpers shared by the /donate page's components.

const DAY_MS = 24 * 60 * 60 * 1000;

export const formatINR = (n: number) => `₹ ${Math.round(n).toLocaleString("en-IN")}`;
/** Rupees with paise when there are any — for admin figures that must match the books. */
export const formatINRExact = (n: number) => {
  const paise = Math.round(n * 100) % 100 !== 0;
  return `₹ ${n.toLocaleString("en-IN", { minimumFractionDigits: paise ? 2 : 0, maximumFractionDigits: 2 })}`;
};

/** A stored date as the yyyy-mm-dd a date input shows, in local time. */
export const toLocalDateInput = (value?: string | Date | null) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** Local midnight of a yyyy-mm-dd, as ISO — the API counts the end date in full. */
export const fromLocalDateInput = (value: string) => (value ? new Date(`${value}T00:00:00`).toISOString() : null);

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const dateLabel = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
/** Whole days between two local midnights; rounding absorbs DST hour shifts. */
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY_MS);

export type CampaignPhase = "upcoming" | "live" | "ended" | "open";

/** Where today sits in the campaign's dates. The end date counts in full. */
export function campaignSchedule(startDate: string | null, endDate: string | null, now = new Date()) {
  const today = startOfDay(now);
  const start = startDate ? startOfDay(new Date(startDate)) : null;
  const end = endDate ? startOfDay(new Date(endDate)) : null;
  const totalDays = start && end ? daysBetween(start, end) + 1 : null;

  let phase: CampaignPhase = "open";
  if (start && today < start) phase = "upcoming";
  else if (end && today > end) phase = "ended";
  else if (start || end) phase = "live";

  // Day N of the campaign (1-based), capped to its length once it has ended.
  const dayNumber = start && phase !== "upcoming"
    ? Math.min(daysBetween(start, today) + 1, totalDays ?? Infinity)
    : null;
  // Days still to go, today included — 1 on the final day.
  const daysLeft = end && phase === "live" ? daysBetween(today, end) + 1 : null;
  const startsIn = start && phase === "upcoming" ? daysBetween(today, start) : null;

  return { start, end, totalDays, phase, dayNumber, daysLeft, startsIn };
}

