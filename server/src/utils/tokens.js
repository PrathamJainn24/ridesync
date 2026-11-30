import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// ---------- Email verification tokens ----------

const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // links work for 24 hours

// SHA-256 is fine here (unlike for passwords) because the token is 32 random
// bytes: there is nothing to guess, so slow hashing isn't needed.
export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Returns the raw token (goes in the email link) and its hash (goes in the DB).
// If the database leaks, the hashes alone can't be used to verify anyone.
export function createVerificationToken() {
  const token = crypto.randomBytes(32).toString('hex'); // 64 hex characters
  return {
    token,
    tokenHash: hashToken(token),
    expires: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
  };
}

// ---------- Login session (JWT in an httpOnly cookie) ----------

export const AUTH_COOKIE = 'token';
const SESSION_DAYS = 7;

const cookieOptions = {
  httpOnly: true, // JavaScript in the page can't read it, so XSS can't steal it
  secure: env.NODE_ENV === 'production', // HTTPS-only in production
  // 'lax' means the cookie isn't sent on requests started by other websites
  // (e.g. a hidden form posting to our API), which blocks basic CSRF.
  // Works in dev because the Vite proxy makes client and API the same origin.
  sameSite: 'lax',
  path: '/',
};

export function setAuthCookie(res, userId) {
  // The token only holds the user id ("sub" = subject). Role and verified
  // status are re-read from the DB on every request (see middleware/auth.js),
  // so changes take effect immediately.
  const token = jwt.sign({ sub: userId.toString() }, env.JWT_SECRET, {
    expiresIn: `${SESSION_DAYS}d`,
  });
  res.cookie(AUTH_COOKIE, token, {
    ...cookieOptions,
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookie(res) {
  // Must use the same options as when it was set (minus maxAge), or the
  // browser treats it as a different cookie and keeps the old one.
  res.clearCookie(AUTH_COOKIE, cookieOptions);
}

// Throws if the token was tampered with or has expired.
export const verifyJwt = (token) => jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
