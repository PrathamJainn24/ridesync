// DEV ONLY: deletes the test accounts from seed:test-users and everything
// they created.
//
//   npm run remove-test-users
//
// Only the exact emails in testUsers.common.js are touched. For those users:
//   - bookings they made, and all bookings on rides they posted
//   - rides they posted
//   - places (stops) they added
//   - the users themselves
// If a test user had an ACCEPTED booking on a real user's ride, those seats
// are given back to that ride first, so it doesn't stay short of seats.
import mongoose from 'mongoose';
import { TEST_EMAILS, requireDevelopment } from './testUsers.common.js';

requireDevelopment('remove-test-users'); // stops here unless NODE_ENV=development

const { connectDB } = await import('../config/db.js');
const { User } = await import('../models/User.js');
const { Ride } = await import('../models/Ride.js');
const { Booking } = await import('../models/Booking.js');
const { Stop } = await import('../models/Stop.js');

await connectDB();

const userIds = await User.find({ email: { $in: TEST_EMAILS } }).distinct('_id');
if (userIds.length === 0) {
  console.log('No test users found. Nothing to remove.');
  await mongoose.disconnect();
  process.exit(0);
}

const testRideIds = await Ride.find({ driver: { $in: userIds } }).distinct('_id');

// Give back seats held by test riders' accepted bookings on OTHER people's rides.
const heldSeats = await Booking.find({ rider: { $in: userIds }, status: 'accepted', ride: { $nin: testRideIds } });
for (const b of heldSeats) {
  await Ride.updateOne({ _id: b.ride }, { $inc: { seatsAvailable: b.seats } });
}

const bookings = await Booking.deleteMany({ $or: [{ rider: { $in: userIds } }, { ride: { $in: testRideIds } }] });
const rides = await Ride.deleteMany({ driver: { $in: userIds } });
const stops = await Stop.deleteMany({ createdBy: { $in: userIds } });
const users = await User.deleteMany({ _id: { $in: userIds } });

console.log(
  `Removed ${users.deletedCount} test users, ${rides.deletedCount} rides, ${bookings.deletedCount} bookings, ` +
    `${stops.deletedCount} places` +
    (heldSeats.length ? `; returned seats on ${heldSeats.length} other ride(s)` : '') +
    '.'
);
await mongoose.disconnect();
