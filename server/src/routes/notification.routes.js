import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { idParamSchema } from '../validators/common.js';
import * as notifications from '../controllers/notification.controller.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(notifications.listNotifications));
router.patch('/read-all', asyncHandler(notifications.markAllRead));
router.patch('/:id/read', validate({ params: idParamSchema }), asyncHandler(notifications.markOneRead));

export default router;
