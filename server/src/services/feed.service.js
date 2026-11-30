// Feed sections and destination classification. Pure functions, so the
// rules can be tested without a database.
import { FEED_SECTIONS, CLASSIFY_MAX_DISTANCE_M } from '../config/constants.js';

// ---------- destination classification ----------
// At posting time, the destination is labelled with the area and type of the
// nearest saved stop, e.g. a pin at the airport terminal -> area "Mangaluru",
// type "transport_hub". That lets the feed filter on plain stored fields.
// nearest: { stop: { area, type }, distanceM } or null if no stop was found.
export function classifyDestination(nearest) {
  if (!nearest || nearest.distanceM > CLASSIFY_MAX_DISTANCE_M) {
    return { destinationArea: 'Other', destinationType: 'other' };
  }
  return { destinationArea: nearest.stop.area, destinationType: nearest.stop.type };
}

// ---------- "today" and "tomorrow" in India time ----------
// The server may run in UTC (e.g. on Render), but "today" means the
// calendar day in India. India is always UTC+5:30 (no daylight saving).
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// The UTC instant when the India calendar day containing `now` began,
// plus `addDays` days.
export function startOfIndiaDay(now, addDays = 0) {
  const indiaTime = now.getTime() + IST_OFFSET_MS; // shift so UTC fields read as India time
  const midnight = Math.floor(indiaTime / DAY_MS) * DAY_MS; // round down to that day's midnight
  return new Date(midnight - IST_OFFSET_MS + addDays * DAY_MS); // shift back to a real instant
}

// ---------- section filters ----------
// The MongoDB conditions for one feed tab, on top of the base feed filter
// (scheduled, in the future, seats left, visible to this user).
export function sectionFilter(section, now = new Date()) {
  const def = FEED_SECTIONS[section];
  if (!def) throw new Error(`Unknown section ${section}`);
  if (section === 'today') {
    return { departureTime: { $gte: startOfIndiaDay(now), $lt: startOfIndiaDay(now, 1) } };
  }
  if (section === 'tomorrow') {
    return { departureTime: { $gte: startOfIndiaDay(now, 1), $lt: startOfIndiaDay(now, 2) } };
  }
  const filter = {};
  if (def.destinationTypes) filter.destinationType = { $in: def.destinationTypes };
  if (def.destinationAreas) filter.destinationArea = { $in: def.destinationAreas };
  if (def.womenOnly) filter.womenOnly = true;
  return filter;
}

// ---------- women-only visibility ----------
// Women-only rides are invisible to anyone who isn't female: they never
// appear in the feed, search or detail page for them, and they can't book.
export const canSeeWomenOnly = (user) => user.gender === 'female';

// Extra condition for any ride listing shown to `user`.
export const visibilityFilter = (user) => (canSeeWomenOnly(user) ? {} : { womenOnly: false });
