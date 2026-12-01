import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { idParamSchema } from '../validators/common.js';
import {
  quoteSchema,
  createRideSchema,
  myRidesQuerySchema,
  feedQuerySchema,
  searchQuerySchema,
  matchBodySchema,
} from '../validators/ride.schemas.js';
import * as rides from '../controllers/ride.controller.js';

const router = Router();

router.use(requireAuth); // every ride route needs a logged-in, verified user

router.post('/quote', validate({ body: quoteSchema }), asyncHandler(rides.quote));
router.post('/', validate({ body: createRideSchema }), asyncHandler(rides.createRide));

// Fixed paths must come before '/:id', or "feed" would be read as an id.
router.get('/feed', validate({ query: feedQuerySchema }), asyncHandler(rides.feed));
router.get('/search', validate({ query: searchQuerySchema }), asyncHandler(rides.search));
router.get('/mine', validate({ query: myRidesQuerySchema }), asyncHandler(rides.myRides));

router.get('/:id', validate({ params: idParamSchema }), asyncHandler(rides.getRide));
router.post('/:id/match', validate({ params: idParamSchema, body: matchBodySchema }), asyncHandler(rides.checkTrip));
router.patch('/:id/cancel', validate({ params: idParamSchema }), asyncHandler(rides.cancelRide));
// Ride lifecycle (the owner): scheduled -> active -> completed.
router.patch('/:id/start', validate({ params: idParamSchema }), asyncHandler(rides.startRide));
router.patch('/:id/end', validate({ params: idParamSchema }), asyncHandler(rides.endRide));
router.get('/:id/summary', validate({ params: idParamSchema }), asyncHandler(rides.rideSummary));
// Admin only: take down any post.
router.delete('/:id', requireRole('admin'), validate({ params: idParamSchema }), asyncHandler(rides.removeRide));

export default router;
