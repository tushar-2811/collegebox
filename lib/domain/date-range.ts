// Day-based date filters for session lists. Dates are YYYY-MM-DD in the college's timezone and both ends are inclusive.

export type DayRange = { from: string | null; to: string | null };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function validDay(value: string | null | undefined) {
  if (!value || !DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

// Reads ?from=&to= from a page's search params; swaps them if given backwards.
export function parseDayRange(from: string | string[] | undefined, to: string | string[] | undefined): DayRange {
  let start = validDay(typeof from === "string" ? from : null);
  let end = validDay(typeof to === "string" ? to : null);
  if (start && end && start > end) [start, end] = [end, start];
  return { from: start, to: end };
}

export function isFiltered(range: DayRange) {
  return Boolean(range.from || range.to);
}

// Minutes the timezone is ahead of UTC at the given instant.
function offsetMinutes(instant: Date, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(instant).map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return Math.round((asUtc - instant.getTime()) / 60_000);
}

// The instant a local day starts in the timezone.
export function startOfDay(day: string, timezone: string) {
  const guess = new Date(`${day}T00:00:00Z`);
  const first = new Date(guess.getTime() - offsetMinutes(guess, timezone) * 60_000);
  // Re-check once in case the offset differs at the real local midnight (daylight-saving zones).
  return new Date(guess.getTime() - offsetMinutes(first, timezone) * 60_000);
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// MongoDB-ready bounds for a timestamp field: [start of `from`, start of the day after `to`).
export function dayRangeBounds(range: DayRange, timezone: string) {
  const bounds: { $gte?: Date; $lt?: Date } = {};
  if (range.from) bounds.$gte = startOfDay(range.from, timezone);
  if (range.to) bounds.$lt = startOfDay(addDays(range.to, 1), timezone);
  return Object.keys(bounds).length ? bounds : null;
}

export function today(timezone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export type DayPreset = { key: string; label: string; range: DayRange };
export function dayPresets(todayValue: string): DayPreset[] {
  return [
    { key: "all", label: "All dates", range: { from: null, to: null } },
    { key: "today", label: "Today", range: { from: todayValue, to: todayValue } },
    { key: "yesterday", label: "Yesterday", range: { from: addDays(todayValue, -1), to: addDays(todayValue, -1) } },
    { key: "week", label: "Last 7 days", range: { from: addDays(todayValue, -6), to: todayValue } },
    { key: "month", label: "This month", range: { from: `${todayValue.slice(0, 8)}01`, to: todayValue } },
  ];
}

const short = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export function dayRangeLabel(range: DayRange) {
  if (range.from && range.to) return range.from === range.to ? short(range.from) : `${short(range.from)} – ${short(range.to)}`;
  if (range.from) return `From ${short(range.from)}`;
  if (range.to) return `Until ${short(range.to)}`;
  return "All dates";
}

// Months for the calendar view: YYYY-MM in the college's timezone.
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function parseMonth(value: string | string[] | undefined, todayValue: string) {
  return typeof value === "string" && MONTH.test(value) ? value : todayValue.slice(0, 7);
}

export function addMonths(month: string, months: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}

export function monthRange(month: string): DayRange {
  return { from: `${month}-01`, to: addDays(`${addMonths(month, 1)}-01`, -1) };
}

export function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

// The month as weeks starting on Monday; days outside the month are null.
export function monthWeeks(month: string): (string | null)[][] {
  const { from, to } = monthRange(month);
  const lead = (new Date(`${from}T12:00:00Z`).getUTCDay() + 6) % 7;
  const days: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = from!; day <= to!; day = addDays(day, 1)) days.push(day);
  while (days.length % 7) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}
