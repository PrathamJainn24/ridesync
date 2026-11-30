import { z } from 'zod';
import { env } from '../config/env.js';

// Trim and lowercase first, then check it's a valid email. Lowercasing here
// is what makes "Name@Learner.Manipal.EDU" and "name@learner.manipal.edu"
// the same account, and makes the domain check case-insensitive.
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'));

// Exact match on the part after the last "@". Using endsWith() would be a
// bug: "x@fakelearner.manipal.edu" ends with "learner.manipal.edu" too.
const isAllowedDomain = (value) => value.slice(value.lastIndexOf('@') + 1) === env.ALLOWED_EMAIL_DOMAIN;

const collegeEmail = email.refine(isAllowedDomain, {
  message: `Use your college email (@${env.ALLOWED_EMAIL_DOMAIN})`,
});

// bcrypt only looks at the first 72 bytes, so longer passwords are rejected
// rather than silently truncated.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters');

const name = z.string().trim().min(2, 'Name is too short').max(60, 'Name is too long');

export const emergencyContactSchema = z.object({
  name,
  email,
});

export const registerSchema = z.object({
  name,
  email: collegeEmail,
  password,
  gender: z.enum(['female', 'male', 'other'], 'Choose a gender'),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

// The token from the email link: exactly 64 hex characters.
export const verifyEmailSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, 'Invalid verification link'),
});

export const resendVerificationSchema = z.object({ email });

// .strict() rejects unknown fields with a 400 instead of silently dropping
// them, so an attempt to send { role: "admin" } or { verified: true } fails loudly.
export const updateProfileSchema = z
  .object({ name, emergencyContact: emergencyContactSchema })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Nothing to update');
