import { z } from 'zod';
import { objectId, placeSchema } from './common.js';
import { BOOKING_STATUSES } from '../config/constants.js';

// POST /api/bookings
export const createBookingSchema = z.object({
  ride: objectId,
  pickup: placeSchema,
  drop: placeSchema,
  seats: z.number().int().min(1, 'Book at least 1 seat').max(6, 'At most 6 seats'),
});

// GET /api/bookings/mine?status=pending  and  /incoming?status=pending
export const bookingListQuerySchema = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
});
