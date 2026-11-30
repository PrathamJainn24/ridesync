import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  resendVerificationSchema,
} from '../validators/auth.schemas.js';
import * as auth from '../controllers/auth.controller.js';

const router = Router();

// Each route runs left to right: rate limit, then validate input, then the handler.
router.post('/register', authLimiter, validate({ body: registerSchema }), asyncHandler(auth.register));
router.post('/login', authLimiter, validate({ body: loginSchema }), asyncHandler(auth.login));
router.post('/verify-email', authLimiter, validate({ body: verifyEmailSchema }), asyncHandler(auth.verifyEmail));
router.post(
  '/resend-verification',
  authLimiter,
  validate({ body: resendVerificationSchema }),
  asyncHandler(auth.resendVerification)
);

// No input to validate on these two.
router.post('/logout', auth.logout);
router.get('/me', requireAuth, auth.me);

export default router;
