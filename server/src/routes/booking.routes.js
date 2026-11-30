import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { idParamSchema } from '../validators/common.js';
import { createBookingSchema, bookingListQuerySchema } from '../validators/booking.schemas.js';
import * as bookings from '../controllers/booking.controller.js';

const router = Router();

router.use(requireAuth);

router.post('/', validate({ body: createBookingSchema }), asyncHandler(bookings.createBooking));
router.get('/mine', validate({ query: bookingListQuerySchema }), asyncHandler(bookings.myBookings));
router.get('/incoming', validate({ query: bookingListQuerySchema }), asyncHandler(bookings.incomingBookings));

// Who may do what (driver vs rider) is checked inside each controller.
router.patch('/:id/accept', validate({ params: idParamSchema }), asyncHandler(bookings.acceptBooking));
router.patch('/:id/decline', validate({ params: idParamSchema }), asyncHandler(bookings.declineBooking));
router.patch('/:id/cancel', validate({ params: idParamSchema }), asyncHandler(bookings.cancelBooking));

export default router;
