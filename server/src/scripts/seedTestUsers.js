// DEV ONLY: creates (or resets) 3 pre-verified test accounts.
//
//   npm run seed:test-users
//
// Each run gives every test account a NEW random password and prints it once,
// here in the terminal. The passwords are not saved anywhere else (only their
// bcrypt hashes go in the database), so copy them now; if you lose them, just
// run this again.
//
// No email is sent: this script never imports the email service, and it
// writes the users straight to the database with verified: true, so the
// normal "verify your email" step is skipped.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { TEST_USERS, requireDevelopment } from './testUsers.common.js';

requireDevelopment('seed:test-users'); // stops here unless NODE_ENV=development

// Imported after the check, so nothing connects to the database otherwise.
const { connectDB } = await import('../config/db.js');
const { User } = await import('../models/User.js');

const BCRYPT_ROUNDS = 12; // same as registration (auth.controller.js)

// 16 random bytes -> 22 URL-safe characters (letters, digits, - and _).
// About 128 bits of randomness: far beyond guessing.
const randomPassword = () => crypto.randomBytes(16).toString('base64url');

await connectDB();

const rows = [];
for (const u of TEST_USERS) {
  const password = randomPassword();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  // Upsert: create the user, or reset an existing one (new password,
  // verified, no leftover verification token).
  const result = await User.updateOne(
    { email: u.email },
    {
      $set: { name: u.name, gender: u.gender, passwordHash, verified: true, role: 'user' },
      $unset: { verificationTokenHash: 1, verificationTokenExpires: 1 },
    },
    { upsert: true }
  );
  rows.push({ email: u.email, password, name: u.name, gender: u.gender, action: result.upsertedCount ? 'created' : 'reset' });
}

await mongoose.disconnect();

console.log('\nTest users (log in at http://localhost:5173/login). Passwords are shown ONCE:\n');
console.table(rows);
console.log('Remove them (and their rides, bookings and places) with: npm run remove-test-users\n');
