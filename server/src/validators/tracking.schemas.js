import { z } from 'zod';
import { objectId, lat, lng } from './common.js';

// One location update from the driver's phone (socket event 'location:update').
// lat/lng must be inside SERVICE_AREA (same limits as everywhere else).
// heading (degrees from north) and speed (metres per second) are optional:
// browsers often don't know them, and send null.
export const locationUpdateSchema = z.object({
  rideId: objectId,
  lat,
  lng,
  heading: z.number().min(0).max(360).nullable().optional(),
  speed: z.number().min(0).max(70).nullable().optional(), // 70 m/s = 252 km/h: anything above is a bad reading
});
