import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { messageLimiter } from '../middleware/rateLimit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { idParamSchema } from '../validators/common.js';
import { createBookingSchema, bookingListQuerySchema, messageSchema } from '../validators/booking.schemas.js';
import * as bookings from '../controllers/booking.controller.js';
import * as chat from '../controllers/chat.controller.js';

const router = Router();

router.use(requireAuth);

router.post('/', validate({ body: createBookingSchema }), asyncHandler(bookings.createBooking));
// Fixed paths before '/:id/...'.
router.get('/mine', validate({ query: bookingListQuerySchema }), asyncHandler(bookings.myBookings));
router.get('/incoming', validate({ query: bookingListQuerySchema }), asyncHandler(bookings.incomingBookings));
router.get('/unread', asyncHandler(chat.unreadCounts));

// Who may do what (driver vs rider) is checked inside each controller.
router.patch('/:id/accept', validate({ params: idParamSchema }), asyncHandler(bookings.acceptBooking));
router.patch('/:id/decline', validate({ params: idParamSchema }), asyncHandler(bookings.declineBooking));
router.patch('/:id/cancel', validate({ params: idParamSchema }), asyncHandler(bookings.cancelBooking));

// Chat: only the booking's rider and driver (checked in the controller).
router.get('/:id/messages', validate({ params: idParamSchema }), asyncHandler(chat.getMessages));
router.post(
  '/:id/messages',
  messageLimiter, // 30 messages a minute per user
  validate({ params: idParamSchema, body: messageSchema }),
  asyncHandler(chat.sendMessage)
);
router.get('/:id/live', validate({ params: idParamSchema }), asyncHandler(bookings.liveBooking));
router.patch('/:id/messages/read', validate({ params: idParamSchema }), asyncHandler(chat.markRead));

export default router;
