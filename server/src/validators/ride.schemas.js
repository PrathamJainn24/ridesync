import { z } from 'zod';
import { VEHICLES, VEHICLE_TYPES, FUEL_TYPES, RIDE_STATUSES, NOTE_MAX_LENGTH, MAX_DAYS_AHEAD, FEED_SECTIONS } from '../config/constants.js';
import { placeSchema, latLngString } from './common.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Fields needed to work out a fare. Shared by the quote and create schemas.
const fareFields = {
  origin: placeSchema,
  destination: placeSchema,
  vehicleType: z.enum(VEHICLE_TYPES, 'Choose a vehicle type'),
  fuelType: z.enum(FUEL_TYPES, 'Choose petrol or diesel'),
  // Optional: if missing, the vehicle's default mileage is used.
  mileageKmpl: z.number().min(5, 'Mileage seems too low').max(100, 'Mileage seems too high').optional(),
  seatsTotal: z.number().int().min(1, 'Offer at least 1 seat'),
};

// Rules that depend on more than one field.
function rideRules(data, ctx) {
  const vehicle = VEHICLES[data.vehicleType];
  if (vehicle && data.seatsTotal > vehicle.maxSeats) {
    ctx.addIssue({
      code: 'custom',
      path: ['seatsTotal'],
      message: `A ${vehicle.label.toLowerCase()} can offer at most ${vehicle.maxSeats} seat${vehicle.maxSeats > 1 ? 's' : ''}`,
    });
  }
  if (data.vehicleType === 'bike' && data.fuelType === 'diesel') {
    ctx.addIssue({ code: 'custom', path: ['fuelType'], message: 'Bikes run on petrol' });
  }
  // Pickup and drop at the same spot (within ~200 m) isn't a ride.
  const { origin: a, destination: b } = data;
  if (a && b && Math.abs(a.lat - b.lat) < 0.002 && Math.abs(a.lng - b.lng) < 0.002) {
    ctx.addIssue({ code: 'custom', path: ['destination'], message: 'Pickup and drop are too close together' });
  }
}

// POST /api/rides/quote: "what would this ride cost?"
export const quoteSchema = z.object(fareFields).superRefine(rideRules);

// POST /api/rides
export const createRideSchema = z
  .object({
    ...fareFields,
    // The client sends an ISO string in UTC (e.g. "2026-12-01T03:00:00.000Z");
    // coerce turns it into a Date.
    departureTime: z.coerce
      .date('Choose a departure time')
      .refine((d) => d.getTime() > Date.now(), 'Departure time must be in the future')
      .refine((d) => d.getTime() < Date.now() + MAX_DAYS_AHEAD * DAY_MS, `You can post rides up to ${MAX_DAYS_AHEAD} days ahead`),
    pricePerSeat: z.number().int('Price must be in whole rupees').min(0, 'Price cannot be negative'),
    womenOnly: z.boolean().default(false),
    // Plain text. trim() first, so spaces at the ends don't count towards 280.
    note: z.string().trim().max(NOTE_MAX_LENGTH, `Keep the note under ${NOTE_MAX_LENGTH} characters`).default(''),
  })
  .superRefine(rideRules);

// GET /api/rides/mine?status=scheduled
export const myRidesQuerySchema = z.object({
  status: z.enum(RIDE_STATUSES).optional(),
});

// GET /api/rides/feed?section=today&cursor=...
// cursor = "<departureTime ISO>_<ride id>" of the last post already shown.
export const feedQuerySchema = z.object({
  section: z.enum(Object.keys(FEED_SECTIONS)).default('all'),
  cursor: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z_[a-f0-9]{24}$/i, 'Invalid cursor')
    .transform((c) => {
      const [time, id] = c.split('_');
      return { time: new Date(time), id };
    })
    .optional(),
});

// GET /api/rides/search?pickup=lat,lng&drop=lat,lng&from=ISO&to=ISO&seats=1
export const searchQuerySchema = z
  .object({
    pickup: latLngString,
    drop: latLngString,
    from: z.coerce.date('Choose the earliest time'),
    to: z.coerce.date('Choose the latest time'),
    // Query strings are text: coerce "2" into 2.
    seats: z.coerce.number().int().min(1).max(6).default(1),
  })
  .refine((q) => q.to > q.from, { message: 'The latest time must be after the earliest', path: ['to'] })
  .refine((q) => q.to - q.from <= 7 * DAY_MS, { message: 'Search up to 7 days at a time', path: ['to'] });

// POST /api/rides/:id/match: "would this pickup and drop work on this ride?"
export const matchBodySchema = z.object({
  pickup: placeSchema,
  drop: placeSchema,
  seats: z.number().int().min(1).max(6).default(1),
});
