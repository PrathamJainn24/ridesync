import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { idParamSchema } from '../validators/common.js';
import { createTemplateSchema } from '../validators/ride.schemas.js';
import * as recurring from '../controllers/recurring.controller.js';

// Repeating rides. Only the owner can see or change a template; anyone
// else gets 404 (checked in the controller's queries).
const router = Router();
router.use(requireAuth);

router.post('/', validate({ body: createTemplateSchema }), asyncHandler(recurring.createTemplate));
router.get('/', asyncHandler(recurring.listTemplates));
router.get('/:id', validate({ params: idParamSchema }), asyncHandler(recurring.getTemplate));
router.patch('/:id/pause', validate({ params: idParamSchema }), asyncHandler(recurring.pauseTemplate));
router.patch('/:id/resume', validate({ params: idParamSchema }), asyncHandler(recurring.resumeTemplate));
router.patch('/:id/stop', validate({ params: idParamSchema }), asyncHandler(recurring.stopTemplate));

export default router;
