// Place search and reverse geocoding using OpenStreetMap's Nominatim service.
//
// The browser never calls Nominatim itself; it calls our /api/geocode/*
// endpoints, which call this. That lets us follow Nominatim's usage policy
// (https://operations.osmfoundation.org/policies/nominatim/):
//   - an identifying User-Agent on every request
//   - at most 1 request per second, for the whole server, not per user
//   - cache results instead of asking the same thing again
import { env } from '../config/env.js';
import { SERVICE_AREA, MANIPAL_CENTRE, NEARBY_STOP_RADIUS_M } from '../config/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { haversineKm } from '../utils/geo.js';
import { createRateGate, createCache } from '../utils/rateGate.js';
import { Stop } from '../models/Stop.js';

const USER_AGENT = 'RideSync/0.1 (campus carpool student project)';
const DAY_MS = 24 * 60 * 60 * 1000;

// Search and reverse share one gate: Nominatim's limit is per app, not per endpoint.
const waitForSlot = createRateGate({ gapMs: 1000, busyMessage: 'Place search is busy. Try again in a few seconds.' });
const searchCache = createCache({ ttlMs: DAY_MS, max: 200 });
const reverseCache = createCache({ ttlMs: DAY_MS, max: 500 });

async function callNominatim(path, params) {
  await waitForSlot();
  let response;
  try {
    response = await fetch(`${env.NOMINATIM_URL}/${path}?${new URLSearchParams(params)}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ApiError(502, 'Place search is not reachable right now. Click the map instead.');
  }
  if (!response.ok) throw new ApiError(502, 'Place search failed. Click the map instead.');
  return response.json();
}

// Straight-line distance in km from Tiger Circle, used to sort results.
const fromManipalKm = (lat, lng) => haversineKm([lng, lat], [MANIPAL_CENTRE.lng, MANIPAL_CENTRE.lat]);

// Returns up to 5 places inside the service area, nearest Manipal first:
// [{ name, displayName, lat, lng, osm: "way/123" }]
export async function searchPlaces(query) {
  const key = query.trim().toLowerCase();
  const cached = searchCache.get(key);
  if (cached) return cached;

  const { minLat, maxLat, minLng, maxLng } = SERVICE_AREA;
  const data = await callNominatim('search', {
    q: query,
    format: 'jsonv2',
    limit: '8',
    countrycodes: 'in',
    // viewbox is left,top,right,bottom. bounded=1 means "only inside this
    // box": the same SERVICE_AREA the validators use, so search can't
    // suggest a place the server would reject.
    viewbox: `${minLng},${maxLat},${maxLng},${minLat}`,
    bounded: '1',
    'accept-language': 'en',
  });

  const results = data
    .map((r) => ({
      name: r.name || r.display_name.split(',')[0],
      displayName: r.display_name,
      lat: Number(Number(r.lat).toFixed(5)),
      lng: Number(Number(r.lon).toFixed(5)),
      osm: `${r.osm_type}/${r.osm_id}`,
    }))
    // Lean towards Manipal: Nominatim ranks by importance, so a famous place in
    // Mangaluru could come first; sort by distance from Tiger Circle instead.
    .sort((a, b) => fromManipalKm(a.lat, a.lng) - fromManipalKm(b.lat, b.lng))
    .slice(0, 5);

  searchCache.set(key, results);
  return results;
}

// A short, human label for a map point, e.g. "Tiger Circle" or
// "Madhav Nagar Road, Manipal". Returns { label, source }.
//   1. If a saved stop is within 75 m, use its name: our names are the ones
//      students know, and it saves a Nominatim call.
//   2. Otherwise ask Nominatim (cached by position rounded to ~11 m).
export async function reverseGeocode(lat, lng) {
  const [nearest] = await Stop.find({
    approved: true,
    location: { $near: { $geometry: { type: 'Point', coordinates: [lng, lat] }, $maxDistance: NEARBY_STOP_RADIUS_M } },
  }).limit(1);
  if (nearest) return { label: nearest.name, source: 'stop' };

  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = reverseCache.get(key);
  if (cached) return cached;

  const r = await callNominatim('reverse', {
    lat: String(lat),
    lon: String(lng),
    format: 'jsonv2',
    zoom: '18', // street/building level
    'accept-language': 'en',
  });

  // Build "place, locality" from the parts Nominatim gives back.
  const a = r.address ?? {};
  const place = r.name || a.road || a.neighbourhood || a.suburb;
  const locality = a.suburb || a.village || a.town || a.city || a.county;
  const parts = [place, locality].filter((p, i, list) => p && list.indexOf(p) === i);
  const label = (parts.join(', ') || r.display_name?.split(',').slice(0, 2).join(',') || 'Dropped pin').slice(0, 120);

  const result = { label, source: 'nominatim' };
  reverseCache.set(key, result);
  return result;
}
