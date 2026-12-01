import { z } from 'zod';
import { objectId } from './common.js';
import { RATING_COMMENT_MAX } from '../models/Rating.js';

// POST /api/ratings
export const createRatingSchema = z.object({
  ride: objectId,
  rated: objectId,
  score: z.number().int('Use a whole number of stars').min(1, 'At least 1 star').max(5, 'At most 5 stars'),
  // Plain text; trimmed first, so spaces alone count as no comment.
  comment: z.string().trim().max(RATING_COMMENT_MAX, `Keep comments under ${RATING_COMMENT_MAX} characters`).default(''),
});
