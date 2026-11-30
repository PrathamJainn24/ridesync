// "Does this rider's trip fit this ride, and what would it cost?"
// Used by the ride detail page's check, by search, and again by the server
// when a booking is requested (never trusting an earlier answer).
import { Settings } from '../models/Settings.js';
import { matchRoute, sliceLine, MATCH_REASONS } from './matching.service.js';
import { riderFare } from './pricing.service.js';

// ride: a Ride document (with path); pickup/drop: { lat, lng }
// radiusM: pass it in when checking many rides, to read Settings only once.
export async function evaluateTrip(ride, pickup, drop, seats = 1, radiusM) {
  const radius = radiusM ?? (await Settings.getGlobal()).matchRadiusM;
  const line = ride.path.coordinates;
  const m = matchRoute(line, [pickup.lng, pickup.lat], [drop.lng, drop.lat], radius);

  const base = { radiusM: radius, pickupDistanceM: m.pickupDistanceM, dropDistanceM: m.dropDistanceM };
  if (!m.matched) return { matched: false, reason: m.reason, message: MATCH_REASONS[m.reason], ...base };

  const fare = riderFare({ ride, segmentFraction: m.segmentM / m.lengthM, seats });
  return {
    matched: true,
    ...base,
    segmentKm: fare.segmentKm,
    segment: sliceLine(line, m.pickupAlongM, m.dropAlongM), // to highlight on the map
    fare,
  };
}
