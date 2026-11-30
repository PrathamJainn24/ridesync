import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { updateSettingsSchema } from '../validators/settings.schemas.js';
import * as settings from '../controllers/settings.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(settings.getSettings));
router.patch('/', requireRole('admin'), validate({ body: updateSettingsSchema }), asyncHandler(settings.updateSettings));

export default router;
