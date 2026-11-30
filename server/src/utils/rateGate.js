import { ApiError } from './ApiError.js';

// Makes calls to a shared outside service wait their turn, at most one per
// `gapMs`, for the whole server (not per user). Public OpenStreetMap services
// (Nominatim, the OSRM demo) ask for at most 1 request per second.
//
// How it works: nextFreeSlot is the earliest time the next request may go.
// Each caller takes the next slot and sleeps until then, so calls line up
// one gap apart even if several users ask at the same moment. If the queue
// is already longer than maxWaitMs, we answer "busy" instead of waiting.
export function createRateGate({ gapMs = 1000, maxWaitMs = 5000, busyMessage = 'Busy. Try again in a few seconds.' } = {}) {
  let nextFreeSlot = 0;
  return async function waitForSlot() {
    const now = Date.now();
    const slot = Math.max(now, nextFreeSlot);
    if (slot - now > maxWaitMs) throw new ApiError(503, busyMessage);
    nextFreeSlot = slot + gapMs;
    if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
  };
}

// A small in-memory cache with an expiry time and a size limit.
// A Map remembers insertion order, so the first key is always the oldest.
export function createCache({ ttlMs, max }) {
  const map = new Map(); // key -> { value, expires }
  return {
    get(key) {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (hit.expires < Date.now()) {
        map.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
      if (map.size >= max) map.delete(map.keys().next().value); // drop the oldest
      map.set(key, { value, expires: Date.now() + ttlMs });
    },
  };
}
