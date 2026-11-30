import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';

// Runs when no route matched the request.
export const notFound = (req, res, next) => {
  next(new ApiError(404, `Not found: ${req.method} ${req.originalUrl}`));
};

// The central error handler. Express treats a middleware with 4 arguments as an
// error handler. Every error in the app ends up here, so responses always
// have the same shape: { ok: false, message, details? }
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  let statusCode = 500;
  let message = 'Something went wrong';
  let details;

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    details = err.details;
  } else if (err instanceof mongoose.Error.CastError) {
    // e.g. /rides/not-a-valid-id
    statusCode = 400;
    message = `Invalid ${err.path}`;
  } else if (err.code === 11000) {
    // MongoDB duplicate key: a unique index (e.g. User.email) was violated.
    // Happens if two sign-ups for the same email arrive at the same moment.
    statusCode = 409;
    message = `${Object.keys(err.keyValue || {}).join(', ') || 'Value'} already in use`;
  } else if (err instanceof SyntaxError && 'body' in err) {
    // Malformed JSON in the request body
    statusCode = 400;
    message = 'Malformed JSON';
  }

  // Log real crashes. Expected 4xx errors aren't worth logging.
  if (statusCode >= 500) console.error(err);

  res.status(statusCode).json({
    ok: false,
    message,
    ...(details && { details }),
    // Only show the stack trace in development, never to real users.
    ...(env.NODE_ENV === 'development' && statusCode >= 500 && { stack: err.stack }),
  });
};
