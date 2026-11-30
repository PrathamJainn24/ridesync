// Matching a rider's trip to a ride's route. Pure functions only (no
// database, no network), so they can be tested directly with exact numbers.
//
// The idea, in plain words:
//   1. Find the point on the ride's route line closest to the rider's pickup.
//      If it's farther than the radius, no match.
//   2. Same for the drop.
//   3. "Along" = how far from the start of the route that closest point is.
//      The pickup must come before the drop (smaller "along"), otherwise the
//      driver is going the other way.
//   4. The matched segment is the stretch of route between the two, and its
//      length is what the rider's fare is based on.
//
// All points are GeoJSON [lng, lat]. Distances are in metres.
import { projector, pointToSegment, haversineKm } from '../utils/geo.js';

// One projection for the whole line, so "along" distances for the pickup and
// the drop are measured on exactly the same scale and can be compared.
function projectLine(line) {
  const midLat = (Math.min(...line.map((c) => c[1])) + Math.max(...line.map((c) => c[1]))) / 2;
  const project = projector(midLat);
  return { project, pts: line.map(project) };
}

// Where is `point` relative to `line`?
// Returns { distanceM, alongM, lengthM }:
//   distanceM  how far the point is from the closest point on the line
//   alongM     how far along the line (from its start) that closest point is
//   lengthM    the line's total length
// If the line passes close to the point more than once (a loop), the closest
// pass wins.
export function locateOnLine(line, point, projected = projectLine(line)) {
  const { project, pts } = projected;
  const p = project(point);
  let best = { distanceM: Infinity, alongM: 0 };
  let walked = 0; // length of the segments before the current one
  for (let i = 0; i < pts.length - 1; i++) {
    const { distance, t, length } = pointToSegment(p, pts[i], pts[i + 1]);
    if (distance < best.distanceM) best = { distanceM: distance, alongM: walked + t * length };
    walked += length;
  }
  return { ...best, lengthM: walked };
}

// Does a rider going from `pickup` to `drop` fit this route?
// Returns { matched: true, pickupDistanceM, dropDistanceM, pickupAlongM,
//           dropAlongM, segmentM, lengthM }
//      or { matched: false, reason, ... } with reason one of
//           'pickup_too_far', 'drop_too_far', 'wrong_direction'.
// "Within the radius" includes exactly at the radius.
export function matchRoute(line, pickup, drop, radiusM) {
  const projected = projectLine(line);
  const p = locateOnLine(line, pickup, projected);
  const d = locateOnLine(line, drop, projected);
  const info = {
    pickupDistanceM: Math.round(p.distanceM),
    dropDistanceM: Math.round(d.distanceM),
    pickupAlongM: p.alongM,
    dropAlongM: d.alongM,
    lengthM: p.lengthM,
  };
  if (p.distanceM > radiusM) return { matched: false, reason: 'pickup_too_far', ...info };
  if (d.distanceM > radiusM) return { matched: false, reason: 'drop_too_far', ...info };
  // Equal counts as wrong too: pickup and drop at the same spot isn't a trip.
  if (d.alongM <= p.alongM) return { matched: false, reason: 'wrong_direction', ...info };
  return { matched: true, segmentM: d.alongM - p.alongM, ...info };
}

// Messages for the reasons above, for API responses.
export const MATCH_REASONS = {
  pickup_too_far: 'Your pickup is too far from this ride’s route',
  drop_too_far: 'Your drop is too far from this ride’s route',
  wrong_direction: 'This ride goes the other way (it reaches your drop before your pickup)',
};

// The part of `line` between alongM = fromM and alongM = toM, as coordinates
// (for drawing the matched segment on the map).
export function sliceLine(line, fromM, toM) {
  const { pts } = projectLine(line);
  const out = [];
  let walked = 0;
  // Point at fraction t between line[i] and line[i + 1].
  const lerp = (i, t) => [line[i][0] + t * (line[i + 1][0] - line[i][0]), line[i][1] + t * (line[i + 1][1] - line[i][1])];
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    const start = walked;
    const end = walked + len;
    if (end >= fromM && start <= toM && len > 0) {
      if (out.length === 0) out.push(lerp(i, Math.max(0, (fromM - start) / len)));
      out.push(lerp(i, Math.min(1, (toM - start) / len)));
    }
    walked = end;
  }
  return out;
}

// For the MongoDB prefilter: a ride whose route box (expanded by the radius)
// doesn't contain the point can't possibly be within the radius of it.
// Returns the query conditions for one point.
export function bboxConditions({ lat, lng }, radiusM) {
  const padLat = radiusM / 111195; // metres -> degrees of latitude
  const padLng = padLat / Math.cos((lat * Math.PI) / 180); // degrees of longitude are shorter
  return {
    'bbox.minLat': { $lte: lat + padLat },
    'bbox.maxLat': { $gte: lat - padLat },
    'bbox.minLng': { $lte: lng + padLng },
    'bbox.maxLng': { $gte: lng - padLng },
  };
}

// Straight-line metres between two {lat, lng} points (used for "is the
// pickup the same as the drop?" checks).
export const metresBetween = (a, b) => haversineKm([a.lng, a.lat], [b.lng, b.lat]) * 1000;
