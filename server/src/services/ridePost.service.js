// Turning a validated "post a ride" body into the fields stored on a Ride
// (or on a repeating template, which stores the same fields). Shared, so
// both apply exactly the same server-side rules.
import { Stop, toGeoPoint } from '../models/Stop.js';
import { ApiError } from '../utils/ApiError.js';
import { boundingBox, haversineKm } from '../utils/geo.js';
import { quoteRide } from './pricing.service.js';
import { classifyDestination, canSeeWomenOnly } from './feed.service.js';
import { CLASSIFY_MAX_DISTANCE_M } from '../config/constants.js';

const toPlace = ({ lat, lng, label }) => ({ label, location: toGeoPoint({ lat, lng }) });

// Area and type of the saved stop nearest to the destination (see feed.service.js).
async function classify({ lat, lng }) {
  const point = { type: 'Point', coordinates: [lng, lat] };
  const [nearest] = await Stop.find({
    approved: true,
    location: { $near: { $geometry: point, $maxDistance: CLASSIFY_MAX_DISTANCE_M } },
  }).limit(1);
  const distanceM = nearest ? haversineKm(point.coordinates, nearest.location.coordinates) * 1000 : null;
  return classifyDestination(nearest ? { stop: nearest, distanceM } : null);
}

// Checks the women-only and price rules, gets the road route (OSRM) and the
// fare, and returns everything to store. Throws ApiError if a rule fails.
export async function buildRideFields(user, body) {
  const { origin, destination, seatsTotal, pricePerSeat, womenOnly, vehicleType, fuelType, mileageKmpl, note } = body;

  // Women-only rides: enforced here on the server, not just hidden in the UI.
  if (womenOnly && !canSeeWomenOnly(user)) {
    throw new ApiError(403, 'Only female users can post women-only rides');
  }

  // Recalculate the route and fare on the server. Never trust a price or
  // distance sent by the client, or a modified client could bypass the cap.
  const { quote: q, route } = await quoteRide({ origin, destination, vehicleType, fuelType, mileageKmpl, seatsTotal });
  if (pricePerSeat > q.maxPrice) {
    throw new ApiError(400, `Price per seat can be at most Rs ${q.maxPrice} for this route`, [
      { location: 'body', path: 'pricePerSeat', message: `At most Rs ${q.maxPrice}` },
    ]);
  }

  return {
    driver: user._id,
    origin: toPlace(origin),
    destination: toPlace(destination),
    path: { type: 'LineString', coordinates: route.coordinates },
    bbox: boundingBox(route.coordinates),
    ...(await classify(destination)),
    note,
    seatsTotal,
    pricePerSeat,
    womenOnly,
    vehicleType,
    fuelType,
    mileageKmpl: q.mileageKmpl,
    pricing: {
      distanceKm: q.distanceKm,
      durationMin: q.durationMin,
      distanceSource: q.distanceSource,
      fuelPricePerLitre: q.fuelPricePerLitre,
      suggestedPrice: q.suggestedPrice,
      maxPrice: q.maxPrice,
    },
  };
}
