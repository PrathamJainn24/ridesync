import rateLimit from 'express-rate-limit';
import { ApiError } from '../utils/ApiError.js';

// Limits each IP address to 20 auth requests per 15 minutes. That's plenty for
// a real person but stops password guessing and email-spamming scripts.
// (When deployed behind a proxy like Render, Phase 9 must set
// app.set('trust proxy', 1) so the real client IP is used.)
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7', // tells the client how long to wait
  legacyHeaders: false,
  // Send it through our error handler so the JSON shape matches other errors.
  handler: (req, res, next) =>
    next(new ApiError(429, 'Too many attempts. Please wait 15 minutes and try again.')),
});

// Place search: 20 searches a minute per logged-in user. Runs after
// requireAuth, so req.user is set and we can count per user, not per IP.
export const geocodeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
  handler: (req, res, next) => next(new ApiError(429, 'Too many searches. Wait a minute and try again.')),
});

// Chat: 30 messages a minute per user, across all their chats. Plenty for a
// real conversation; stops a script from spamming someone.
export const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
  handler: (req, res, next) => next(new ApiError(429, "You're sending messages too fast. Wait a moment.")),
});

// Reverse geocoding and road routes: these fire as you move pins around,
// so allow more (60 a minute per user). The real protection for the outside
// services is the 1-per-second gate and the cache in the services.
export const mapLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
  handler: (req, res, next) => next(new ApiError(429, 'Too many map requests. Wait a minute and try again.')),
});
