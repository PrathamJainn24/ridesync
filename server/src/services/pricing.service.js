import { Settings } from '../models/Settings.js';
import { VEHICLES, PRICE_CAP_MULTIPLIER } from '../config/constants.js';
import { getRoute } from './osrm.service.js';

// The fare formula, as a pure function (no database, no network), so it's
// easy to test and to explain:
//
//   fuel cost      = distance (km) x fuel price (Rs/litre) / mileage (km/litre)
//   suggested fare = fuel cost / (seats offered + 1)
//
// The "+ 1" is the driver: everyone in the vehicle, driver included, pays an
// equal share, so the driver isn't making a profit, just splitting costs.
// The driver may charge up to 120% of the suggestion, never more.
export function calculateFare({ distanceKm, fuelPricePerLitre, mileageKmpl, seatsTotal }) {
  const fuelCost = distanceKm * (fuelPricePerLitre / mileageKmpl);
  const perSeat = fuelCost / (seatsTotal + 1);
  return {
    fuelCost: Math.round(fuelCost),
    suggestedPrice: Math.round(perSeat),
    maxPrice: Math.ceil(perSeat * PRICE_CAP_MULTIPLIER),
  };
}

// Everything the composer needs for a ride from origin to destination:
// the road route (from OSRM), today's fuel price, the mileage used, and the fare.
// origin/destination: { lat, lng }
export async function quoteRide({ origin, destination, vehicleType, fuelType, mileageKmpl, seatsTotal }) {
  const route = await getRoute([
    [origin.lng, origin.lat],
    [destination.lng, destination.lat],
  ]);

  const settings = await Settings.getGlobal();
  const fuelPricePerLitre = fuelType === 'diesel' ? settings.dieselPrice : settings.petrolPrice;
  // Use the driver's own mileage if they gave one, else the vehicle default.
  const mileage = mileageKmpl ?? VEHICLES[vehicleType].defaultMileage;

  const quote = {
    distanceKm: route.distanceKm,
    durationMin: route.durationMin,
    distanceSource: route.source,
    fuelPricePerLitre,
    mileageKmpl: mileage,
    seatsTotal,
    ...calculateFare({ distanceKm: route.distanceKm, fuelPricePerLitre, mileageKmpl: mileage, seatsTotal }),
  };
  return { quote, route };
}

// A rider's fare for THEIR part of the route (pure function).
//
//   1. The rider's segment is a fraction of the route's length (e.g. 40%),
//      so their road distance is that fraction of the ride's road distance.
//   2. Same formula as the ride: segment km x fuel price / mileage / (seats + 1).
//   3. The driver may have priced the ride above or below the suggestion; the
//      same ratio is applied, but never more than 120% (the cap).
//   4. Never more than the full ride's price per seat.
// So a rider going the whole way pays exactly the ride's price per seat, and
// a rider going half way pays about half.
//
// ride: { pricePerSeat, mileageKmpl, seatsTotal, pricing: { distanceKm, fuelPricePerLitre } }
// segmentFraction: 0..1 (matched segment length / route length)
export function riderFare({ ride, segmentFraction, seats = 1 }) {
  const { distanceKm, fuelPricePerLitre } = ride.pricing;
  const perKmPerSeat = fuelPricePerLitre / ride.mileageKmpl / (ride.seatsTotal + 1);

  const fullSuggested = distanceKm * perKmPerSeat; // the whole ride, unrounded
  const ratio = fullSuggested > 0 ? Math.min(ride.pricePerSeat / fullSuggested, PRICE_CAP_MULTIPLIER) : 0;

  const segmentKm = Math.round(distanceKm * segmentFraction * 10) / 10;
  const segmentSuggested = distanceKm * segmentFraction * perKmPerSeat;
  const farePerSeat = Math.min(ride.pricePerSeat, Math.round(segmentSuggested * ratio));

  return {
    segmentKm,
    suggestedPerSeat: Math.round(segmentSuggested),
    farePerSeat,
    fare: farePerSeat * seats,
  };
}
