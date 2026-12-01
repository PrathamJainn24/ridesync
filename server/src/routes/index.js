import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import stopRoutes from './stop.routes.js';
import rideRoutes from './ride.routes.js';
import settingsRoutes from './settings.routes.js';
import geocodeRoutes from './geocode.routes.js';
import bookingRoutes from './booking.routes.js';
import notificationRoutes from './notification.routes.js';
import ratingRoutes from './rating.routes.js';
import recurringRoutes from './recurring.routes.js';

// Every API route is mounted here, under /api (see app.js).
const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/stops', stopRoutes);
router.use('/rides', rideRoutes);
router.use('/settings', settingsRoutes);
router.use('/geocode', geocodeRoutes);
router.use('/bookings', bookingRoutes);
router.use('/notifications', notificationRoutes);
router.use('/ratings', ratingRoutes);
router.use('/recurring', recurringRoutes);

export default router;
