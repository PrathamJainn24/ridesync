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

// POST /api/bookings/:id/messages. Plain text; trim() first, so spaces alone
// count as empty and spaces at the ends don't count towards 500.
export const messageSchema = z.object({
  text: z.string('Type a message').trim().min(1, 'Type a message').max(500, 'Keep messages under 500 characters'),
});

// GET /api/bookings/mine?status=pending  and  /incoming?status=pending
export const bookingListQuerySchema = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
});
