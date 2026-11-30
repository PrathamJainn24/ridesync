// Small geography helpers. Points are GeoJSON order: [lng, lat].

const EARTH_RADIUS_M = 6371000;
const toRad = (d) => (d * Math.PI) / 180;

// Straight-line distance between two points on Earth (haversine formula), in km.
export function haversineKm([lng1, lat1], [lng2, lat2]) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * (EARTH_RADIUS_M / 1000) * Math.asin(Math.sqrt(a));
}

// Flat-map projection to metres around a reference latitude
// ("equirectangular"). Over a few hundred km the error is tiny, and it lets
// us use ordinary school geometry (Pythagoras, dot products) on map points.
export function projector(refLat) {
  const metresPerDegLat = (Math.PI / 180) * EARTH_RADIUS_M; // about 111,195 m
  const metresPerDegLng = metresPerDegLat * Math.cos(toRad(refLat)); // shrinks away from the equator
  return ([lng, lat]) => [lng * metresPerDegLng, lat * metresPerDegLat];
}

// Box around a list of points.
export function boundingBox(coords) {
  const lngs = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  return { minLat: Math.min(...lats), maxLat: Math.max(...lats), minLng: Math.min(...lngs), maxLng: Math.max(...lngs) };
}

// Distance in metres from point p to the segment a-b, all already projected
// to metres. Also returns t (0 = at a, 1 = at b) for where the closest point is.
export function pointToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  // t = how far along a->b the closest point is, kept within the segment.
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const closest = [a[0] + t * dx, a[1] + t * dy];
  return { distance: Math.hypot(p[0] - closest[0], p[1] - closest[1]), t, length: Math.sqrt(len2) };
}

// Ramer-Douglas-Peucker simplification: drops points that are within
// toleranceM of the straight line between their neighbours. An OSRM road
// route has thousands of points; this keeps the shape with far fewer.
// The tolerance is much smaller than the matching radius, so it doesn't
// change who matches.
export function simplifyLine(coords, toleranceM = 15) {
  if (coords.length <= 2) return coords;
  const project = projector(coords[0][1]);
  const pts = coords.map(project);
  const keep = new Array(coords.length).fill(false);
  keep[0] = keep[coords.length - 1] = true;

  // Use a stack instead of recursion so very long routes can't overflow.
  const stack = [[0, coords.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = pointToSegment(pts[i], pts[first], pts[last]).distance;
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    // The farthest point is too far off the straight line: keep it, and
    // simplify each half separately.
    if (maxDist > toleranceM) {
      keep[index] = true;
      stack.push([first, index], [index, last]);
    }
  }

  // Also drop repeated identical points (a zero-length segment adds nothing).
  const out = [];
  coords.forEach((c, i) => {
    const prev = out[out.length - 1];
    if (keep[i] && !(prev && prev[0] === c[0] && prev[1] === c[1])) out.push(c);
  });
  return out.length >= 2 ? out : [coords[0], coords[coords.length - 1]];
}
