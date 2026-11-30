import { z } from 'zod';
import { SERVICE_AREA } from '../config/constants.js';

// A MongoDB ObjectId: 24 hex characters.
export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

// For routes like /rides/:id
export const idParamSchema = z.object({ id: objectId });

// Rejects an empty body on PATCH routes.
export const notEmpty = (data) => Object.keys(data).length > 0;

// ---------- map points ----------
const { minLat, maxLat, minLng, maxLng } = SERVICE_AREA;
const outside = 'is outside the RideSync area (Udupi and Dakshina Kannada)';

export const lat = z.number('Latitude must be a number').min(minLat, `Latitude ${outside}`).max(maxLat, `Latitude ${outside}`);
export const lng = z.number('Longitude must be a number').min(minLng, `Longitude ${outside}`).max(maxLng, `Longitude ${outside}`);

// { lat, lng, label } in a JSON body, e.g. a ride's origin or a rider's pickup.
export const placeSchema = z.object({
  lat,
  lng,
  label: z.string().trim().min(1, 'Give this place a name').max(120, 'Name is too long'),
});

// "13.35241,74.78725" in a query string -> { lat, lng }.
export const latLngString = z
  .string()
  .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, 'Use "lat,lng"')
  .transform((s) => {
    const [a, b] = s.split(',').map(Number);
    return { lat: a, lng: b };
  })
  .pipe(z.object({ lat, lng }));
