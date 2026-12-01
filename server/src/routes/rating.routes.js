import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { idParamSchema } from '../validators/common.js';
import { createRatingSchema } from '../validators/rating.schemas.js';
import * as ratings from '../controllers/rating.controller.js';

const router = Router();
router.use(requireAuth);

router.post('/', validate({ body: createRatingSchema }), asyncHandler(ratings.createRating));
router.get('/received', asyncHandler(ratings.receivedRatings));
router.get('/ride/:id', validate({ params: idParamSchema }), asyncHandler(ratings.ratingFormInfo));

export default router;
