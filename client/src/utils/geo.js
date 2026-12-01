// Small geometry helpers for the browser. Points are { lat, lng } unless
// noted; route lines are GeoJSON [[lng, lat], ...] as stored on rides.

const R = 6371000; // Earth's radius in metres
const rad = (d) => (d * Math.PI) / 180;

// Straight-line distance in metres (haversine formula).
export function metresBetween(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Compass direction from a to b, in degrees (0 = north, 90 = east).
export function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// The point `metres` along a route line from its start (used by the dev
// simulator). Returns { lat, lng, done } where done = reached the end.
export function pointAlong(line, metres) {
  let walked = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const a = { lng: line[i][0], lat: line[i][1] };
    const b = { lng: line[i + 1][0], lat: line[i + 1][1] };
    const len = metresBetween(a, b);
    if (walked + len >= metres && len > 0) {
      const t = (metres - walked) / len; // fraction of this segment
      return { lat: a.lat + t * (b.lat - a.lat), lng: a.lng + t * (b.lng - a.lng), done: false };
    }
    walked += len;
  }
  const [lng, lat] = line[line.length - 1];
  return { lat, lng, done: true };
}

// A rough ETA in minutes for a straight-line distance: roads are about 1.3x
// longer than a straight line, and town traffic averages about 25 km/h.
export const roughEtaMinutes = (metres) => Math.max(1, Math.round((((metres * 1.3) / 1000) / 25) * 60));

// "850 m" or "3.4 km"
export const distanceText = (metres) => (metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`);
