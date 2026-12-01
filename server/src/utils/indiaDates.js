// Calendar dates and times in India (Asia/Kolkata), whatever time zone the
// server runs in. India is always UTC+5:30 (no daylight saving), so a fixed
// offset is exact. Dates are "YYYY-MM-DD" strings; times are "HH:MM".

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Shifting an instant by +5:30 makes its UTC fields read as India time.
const asIndia = (date) => new Date(new Date(date).getTime() + IST_OFFSET_MS);

// The India calendar date of an instant: "2026-12-02".
export const indiaDate = (date = new Date()) => asIndia(date).toISOString().slice(0, 10);

// The India clock time of an instant: "08:30".
export const indiaTimeOfDay = (date) => asIndia(date).toISOString().slice(11, 16);

// "2026-12-02" plus n days -> "2026-12-04" (works across months and years).
export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return new Date(d.getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

// Day of the week of an India date: 0 = Sunday ... 6 = Saturday.
export const weekday = (dateStr) => new Date(`${dateStr}T00:00:00Z`).getUTCDay();

// The real instant for an India date and time, e.g. ("2026-12-02", "08:30")
// -> 2026-12-02T03:00:00.000Z.
export const indiaDateTime = (dateStr, hhmm) => new Date(new Date(`${dateStr}T${hhmm}:00Z`).getTime() - IST_OFFSET_MS);
