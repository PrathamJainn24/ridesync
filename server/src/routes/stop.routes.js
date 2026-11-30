import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { idParamSchema } from '../validators/common.js';
import { createStopSchema, updateStopSchema } from '../validators/stop.schemas.js';
import * as stops from '../controllers/stop.controller.js';

const router = Router();
const adminOnly = requireRole('admin');

router.use(requireAuth); // every stop route needs a logged-in user

// Any student: list visible stops, and add a new one (usable immediately).
router.get('/', asyncHandler(stops.listStops));
router.post('/', validate({ body: createStopSchema }), asyncHandler(stops.createStop));

// Admin cleanup only. requireRole runs on the server, so hiding the admin
// page in the UI is not what protects these.
router.get('/all', adminOnly, asyncHandler(stops.listAllStops));
router.patch('/:id', adminOnly, validate({ params: idParamSchema, body: updateStopSchema }), asyncHandler(stops.updateStop));
router.delete('/:id', adminOnly, validate({ params: idParamSchema }), asyncHandler(stops.deleteStop));

export default router;
