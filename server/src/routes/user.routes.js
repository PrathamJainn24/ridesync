import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { updateProfileSchema } from '../validators/auth.schemas.js';
import { updateMe } from '../controllers/user.controller.js';

const router = Router();

// Every route in this file needs a logged-in user.
router.use(requireAuth);

router.patch('/me', validate({ body: updateProfileSchema }), asyncHandler(updateMe));

export default router;
