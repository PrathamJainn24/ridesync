import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AUTH_COOKIE, verifyJwt } from '../utils/tokens.js';

// Turns the login cookie's token into a verified user, or throws a 401.
// Used by requireAuth (HTTP) AND by the Socket.io handshake, so both check
// logins in exactly the same way.
export async function userFromToken(token) {
  if (!token) throw new ApiError(401, 'Please log in');

  let payload;
  try {
    payload = verifyJwt(token); // checks the signature and expiry
  } catch {
    throw new ApiError(401, 'Your session has expired, please log in again');
  }

  // Look the user up every time instead of trusting the token alone, so a
  // deleted user, or a role change, takes effect on the very next request.
  const user = await User.findById(payload.sub);
  if (!user || !user.verified) throw new ApiError(401, 'Please log in');
  return user;
}

// Protects a route: only logged-in, verified users get through.
// On success, req.user is the full user document from the database.
export const requireAuth = asyncHandler(async (req, res, next) => {
  req.user = await userFromToken(req.cookies?.[AUTH_COOKIE]);
  next();
});

// Use after requireAuth, e.g. router.post('/stops', requireAuth, requireRole('admin'), ...)
// 401 = "we don't know who you are"; 403 = "we know, but you're not allowed".
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return next(new ApiError(403, 'You do not have permission to do this'));
    }
    next();
  };
