// Gives an existing, verified user the admin role.
// Usage (from server/):  npm run make-admin -- someone@learner.manipal.edu
// There's deliberately no API route for this: nobody can make themselves admin over HTTP.
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { User } from '../models/User.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -- <email>');
  process.exit(1);
}

await connectDB();
const user = await User.findOneAndUpdate({ email }, { $set: { role: 'admin' } }, { new: true });
console.log(user ? `${user.email} is now an admin. Log out and back in if the Admin link doesn't appear.` : `No user with email ${email}`);
await mongoose.disconnect();
process.exit(user ? 0 : 1);
