import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { createVerificationToken, hashToken, setAuthCookie, clearAuthCookie } from '../utils/tokens.js';
import { sendVerificationEmail } from '../services/email.service.js';

// bcrypt is deliberately slow (2^12 rounds) so stolen hashes take a very
// long time to crack. It also adds a random salt, so two users with the same
// password get different hashes.
const BCRYPT_ROUNDS = 12;

// POST /api/auth/register
// Creates an unverified account and emails a verification link.
// It does NOT log the user in: that only happens after verification.
export async function register(req, res) {
  const { name, email, password, gender } = req.body; // already validated by Zod

  if (await User.exists({ email })) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const { token, tokenHash, expires } = createVerificationToken();

  const user = await User.create({
    name,
    email,
    passwordHash,
    gender,
    verificationTokenHash: tokenHash,
    verificationTokenExpires: expires,
  });

  try {
    await sendVerificationEmail({ to: email, name, token });
  } catch (err) {
    // If the email can't be sent, remove the account so the student can
    // simply register again instead of being stuck with "email already exists".
    console.error('Verification email failed:', err.message);
    await User.deleteOne({ _id: user._id });
    throw new ApiError(502, "We couldn't send the verification email. Please try again.");
  }

  res.status(201).json({
    ok: true,
    message: `Account created. Check ${email} for a verification link.`,
  });
}

// POST /api/auth/verify-email   body: { token }
export async function verifyEmail(req, res) {
  // A single atomic find-and-update: the token must match AND not be expired.
  // $unset removes the token, so each link works only once.
  const user = await User.findOneAndUpdate(
    {
      verificationTokenHash: hashToken(req.body.token),
      verificationTokenExpires: { $gt: new Date() },
    },
    {
      $set: { verified: true },
      $unset: { verificationTokenHash: 1, verificationTokenExpires: 1 },
    },
    { new: true }
  );

  if (!user) {
    throw new ApiError(400, 'This link is invalid or has expired. If you already verified, just log in.');
  }

  res.json({ ok: true, message: 'Email verified. You can now log in.' });
}

// POST /api/auth/resend-verification   body: { email }
// Always gives the same answer, so it can't be used to discover which
// emails have accounts.
export async function resendVerification(req, res) {
  const user = await User.findOne({ email: req.body.email, verified: false });

  if (user) {
    const { token, tokenHash, expires } = createVerificationToken();
    user.verificationTokenHash = tokenHash; // replaces the old link
    user.verificationTokenExpires = expires;
    await user.save();
    try {
      await sendVerificationEmail({ to: user.email, name: user.name, token });
    } catch (err) {
      console.error('Verification email failed:', err.message);
    }
  }

  res.json({
    ok: true,
    message: 'If that account exists and is not verified yet, a new link has been sent.',
  });
}

// POST /api/auth/login
export async function login(req, res) {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash');

  // Same message whether the email or the password is wrong, so attackers
  // can't use the login form to find out which emails are registered.
  const passwordOk = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!passwordOk) throw new ApiError(401, 'Invalid email or password');

  // Only checked after the password is correct, so this doesn't leak anything.
  if (!user.verified) {
    throw new ApiError(403, 'Please verify your email before logging in.', {
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  setAuthCookie(res, user._id);
  res.json({ ok: true, user }); // toJSON strips passwordHash
}

// POST /api/auth/logout
export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ ok: true });
}

// GET /api/auth/me
// The client calls this on page load to find out who (if anyone) is logged
// in, because it can't read the httpOnly cookie itself.
export function me(req, res) {
  res.json({ ok: true, user: req.user });
}
