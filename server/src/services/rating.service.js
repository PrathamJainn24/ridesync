// Ratings: who may rate whom, and keeping each user's average up to date.
import mongoose from 'mongoose';
import { Ride } from '../models/Ride.js';
import { Booking } from '../models/Booking.js';
import { Rating, RATING_WINDOW_DAYS } from '../models/Rating.js';
import { User } from '../models/User.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// The rating deadline: 7 days after the ride was completed.
export const ratingDeadline = (ride) => new Date(ride.completedAt.getTime() + RATING_WINDOW_DAYS * DAY_MS);

// Why this ride can't be rated right now, or null if it can.
export function ratingClosedReason(ride, now = new Date()) {
  if (ride.status !== 'completed' || !ride.completedAt) return 'You can rate a ride once it has been completed';
  if (now > ratingDeadline(ride)) return `Ratings close ${RATING_WINDOW_DAYS} days after the ride ends`;
  return null;
}

// Who `user` may rate on this ride, as [{ user: id, role }]:
//   - the driver may rate each rider whose booking was ACCEPTED
//   - an accepted rider may rate the driver
//   - anyone else: nobody. (So you can't rate yourself, or someone you
//     didn't actually share the ride with.)
export async function rateablePeople(ride, user) {
  const accepted = await Booking.find({ ride: ride._id, status: 'accepted' }).select('rider');
  if (ride.driver.equals(user._id)) {
    // A Set removes duplicates (a rider can only have one accepted booking
    // anyway, but this keeps the rule obvious).
    const riders = [...new Set(accepted.map((b) => b.rider.toString()))];
    return riders.map((id) => ({ user: id, role: 'rider' }));
  }
  if (accepted.some((b) => b.rider.equals(user._id))) {
    return [{ user: ride.driver.toString(), role: 'driver' }];
  }
  return [];
}

// Adds one score to a user's stats in ONE atomic update. This is an
// "update with an aggregation pipeline": the second $set can use the values
// the first $set just computed, so count, total and average are always
// consistent, even when two ratings for the same person arrive together.
export function addToRatingStats(userId, score) {
  return User.updateOne({ _id: userId }, [
    {
      $set: {
        ratingCount: { $add: [{ $ifNull: ['$ratingCount', 0] }, 1] },
        ratingTotal: { $add: [{ $ifNull: ['$ratingTotal', 0] }, score] },
      },
    },
    { $set: { ratingAvg: { $round: [{ $divide: ['$ratingTotal', '$ratingCount'] }, 2] } } },
  ]);
}

// Recalculates a user's stats from their ratings (used when test users'
// ratings are deleted, so real users' averages stay correct).
export async function recomputeRatingStats(userId) {
  const [row] = await Rating.aggregate([
    { $match: { rated: new mongoose.Types.ObjectId(userId) } },
    { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$score' } } },
  ]);
  const count = row?.count ?? 0;
  const total = row?.total ?? 0;
  await User.updateOne(
    { _id: userId },
    { $set: { ratingCount: count, ratingTotal: total, ratingAvg: count ? Math.round((total / count) * 100) / 100 : 0 } }
  );
}

export const loadRide = (rideId) => Ride.findById(rideId).select('driver status completedAt origin destination departureTime');
