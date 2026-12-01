// DEV ONLY: deletes the test accounts from seed:test-users and everything
// they created.
//
//   npm run remove-test-users
//
// Only the exact emails in testUsers.common.js are touched. For those users:
//   - bookings they made, and all bookings on rides they posted, with the
//     chat messages on those bookings
//   - their notifications, ratings (given and received) and repeating rides;
//     real users they rated get their averages recalculated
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
const { Message } = await import('../models/Message.js');
const { Notification } = await import('../models/Notification.js');
const { Rating } = await import('../models/Rating.js');
const { RecurringRide } = await import('../models/RecurringRide.js');
const { recomputeRatingStats } = await import('../services/rating.service.js');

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

const bookingFilter = { $or: [{ rider: { $in: userIds } }, { ride: { $in: testRideIds } }] };
const bookingIds = await Booking.find(bookingFilter).distinct('_id');
const messages = await Message.deleteMany({ $or: [{ booking: { $in: bookingIds } }, { sender: { $in: userIds } }] });
const notifications = await Notification.deleteMany({ user: { $in: userIds } });
const bookings = await Booking.deleteMany(bookingFilter);
const rides = await Ride.deleteMany({ driver: { $in: userIds } });
const stops = await Stop.deleteMany({ createdBy: { $in: userIds } });
// Ratings: remember which OTHER users the test users rated, delete all
// ratings involving test users, then fix those other users' averages.
const ratedOthers = await Rating.find({ rater: { $in: userIds }, rated: { $nin: userIds } }).distinct('rated');
const ratings = await Rating.deleteMany({ $or: [{ rater: { $in: userIds } }, { rated: { $in: userIds } }] });
for (const id of ratedOthers) await recomputeRatingStats(id);
const templates = await RecurringRide.deleteMany({ driver: { $in: userIds } });
const users = await User.deleteMany({ _id: { $in: userIds } });

console.log(
  `Removed ${users.deletedCount} test users, ${rides.deletedCount} rides, ${bookings.deletedCount} bookings, ` +
    `${stops.deletedCount} places, ${messages.deletedCount} messages, ${notifications.deletedCount} notifications, ` +
    `${ratings.deletedCount} ratings, ${templates.deletedCount} repeating rides` +
    (heldSeats.length ? `; returned seats on ${heldSeats.length} other ride(s)` : '') +
    '.'
);
await mongoose.disconnect();
