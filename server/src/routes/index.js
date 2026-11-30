import { Router } from 'express';
import healthRoutes from './health.routes.js';

// Every API route is mounted here, under /api (see app.js).
const router = Router();

router.use('/health', healthRoutes);

export default router;
