import { env } from '../config/env.js';
import { haversineKm, simplifyLine } from '../utils/geo.js';
import { createRateGate, createCache } from '../utils/rateGate.js';

// OSRM is an open-source routing engine built on OpenStreetMap roads.
// We use the free public demo server, which asks for at most 1 request per
// second, so requests go through a gate and results are cached. OSRM_URL in
// .env can point to another server later.

const round1 = (n) => Math.round(n * 10) / 10;
const waitForSlot = createRateGate({ gapMs: 1000, busyMessage: 'Route service is busy. Try again in a few seconds.' });
const cache = createCache({ ttlMs: 24 * 60 * 60 * 1000, max: 500 }); // roads don't change often

// points: [[lng, lat], ...] (at least 2), in travel order.
// Returns {
//   coordinates: [[lng, lat], ...]  simplified road geometry (a LineString)
//   distanceKm, durationMin
//   source: 'osrm' (real roads) or 'estimate' (OSRM unreachable)
// }
export async function getRoute(points) {
  // 5 decimals is about 1 m, so pins a few centimetres apart share a cache entry.
  const key = points.map(([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';');
  const cached = cache.get(key);
  if (cached) return cached;

  let result = null;
  try {
    await waitForSlot();
    // overview=full: the whole road geometry; geometries=geojson: as [lng, lat] pairs.
    const res = await fetch(`${env.OSRM_URL}/route/v1/driving/${key}?overview=full&geometries=geojson`, {
      headers: { 'User-Agent': 'RideSync/0.1 (campus carpool student project)' },
      signal: AbortSignal.timeout(6000), // don't make the user wait forever
    });
    const data = await res.json();
    if (data.code === 'Ok') {
      const route = data.routes[0];
      result = {
        coordinates: simplifyLine(route.geometry.coordinates, 15),
        distanceKm: round1(route.distance / 1000),
        durationMin: Math.round(route.duration / 60),
        source: 'osrm',
      };
    } else {
      console.warn('OSRM could not route:', data.code, data.message);
    }
  } catch (err) {
    console.warn('OSRM request failed:', err.message);
  }

  if (!result) {
    // Fallback: straight lines between the points, with the distance times
    // 1.3 (roads are rarely straight) and an average speed of 35 km/h.
    // Not cached, so the real route is tried again next time.
    let km = 0;
    for (let i = 1; i < points.length; i++) km += haversineKm(points[i - 1], points[i]);
    const distanceKm = round1(km * 1.3);
    return { coordinates: points, distanceKm, durationMin: Math.round((distanceKm / 35) * 60), source: 'estimate' };
  }

  cache.set(key, result);
  return result;
}
