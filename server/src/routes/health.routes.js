import { Router } from 'express';
import mongoose from 'mongoose';

const router = Router();

// GET /api/health: quick check that the server is up and the DB is connected.
// No input, so nothing to validate here.
router.get('/', (req, res) => {
  // readyState 1 means "connected" in Mongoose.
  const dbConnected = mongoose.connection.readyState === 1;
  res.status(dbConnected ? 200 : 503).json({
    ok: dbConnected,
    db: dbConnected ? 'connected' : 'disconnected',
  });
});

export default router;
