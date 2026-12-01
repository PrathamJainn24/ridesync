import { Rating, RATING_COMMENT_MAX } from '../models/Rating.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { maskPhoneNumbers } from '../utils/maskPhoneNumbers.js';
import { loadRide, ratingClosedReason, ratingDeadline, rateablePeople, addToRatingStats } from '../services/rating.service.js';

// POST /api/ratings { ride, rated, score, comment }
// Every rule is checked here on the server:
//   the ride is completed, within 7 days; you were on it (driver or accepted
//   rider); the person you're rating was too, on the other side; not
//   yourself; and only once (the unique index).
export async function createRating(req, res) {
  const { ride: rideId, rated, score, comment } = req.body;

  if (rated === req.user._id.toString()) throw new ApiError(400, "You can't rate yourself");

  const ride = await loadRide(rideId);
  if (!ride) throw new ApiError(404, 'Ride not found');
  const closed = ratingClosedReason(ride);
  if (closed) throw new ApiError(409, closed);

  const allowed = await rateablePeople(ride, req.user);
  const target = allowed.find((p) => p.user === rated);
  if (!target) throw new ApiError(403, 'You can only rate people you shared this ride with');

  let rating;
  try {
    rating = await Rating.create({
      ride: ride._id,
      rater: req.user._id,
      rated,
      // The rater's role is the opposite of the person being rated.
      raterRole: target.role === 'driver' ? 'rider' : 'driver',
      score,
      // Same phone-number masking as chat; cut back to the limit in case the
      // "[number hidden]" text made it longer.
      comment: maskPhoneNumbers(comment).text.slice(0, RATING_COMMENT_MAX),
    });
  } catch (err) {
    // 11000 = the unique (ride, rater, rated) index: already rated.
    if (err.code === 11000) throw new ApiError(409, "You've already rated this person for this ride");
    throw err;
  }

  // Only after the rating is safely saved: update their average and count.
  await addToRatingStats(rated, score);
  const person = await User.findById(rated).select('name ratingAvg ratingCount');
  res.status(201).json({ ok: true, rating, person });
}

// GET /api/ratings/ride/:id: what the rating form needs: who you can rate on
// this ride, whether you already have, and until when.
export async function ratingFormInfo(req, res) {
  const ride = await loadRide(req.params.id);
  if (!ride) throw new ApiError(404, 'Ride not found');
  const allowed = await rateablePeople(ride, req.user);
  if (allowed.length === 0 && !ride.driver.equals(req.user._id)) {
    throw new ApiError(404, 'Ride not found'); // same as missing: not your ride
  }

  const [users, given] = await Promise.all([
    User.find({ _id: { $in: allowed.map((p) => p.user) } }).select('name ratingAvg ratingCount'),
    Rating.find({ ride: ride._id, rater: req.user._id }).select('rated score comment'),
  ]);
  const byId = new Map(users.map((u) => [u._id.toString(), u]));
  const givenById = new Map(given.map((r) => [r.rated.toString(), r]));

  res.json({
    ok: true,
    ride: { _id: ride._id, origin: ride.origin, destination: ride.destination, departureTime: ride.departureTime, status: ride.status },
    closedReason: ratingClosedReason(ride),
    deadline: ride.completedAt ? ratingDeadline(ride) : null,
    people: allowed.map((p) => ({
      user: byId.get(p.user),
      role: p.role,
      // What YOU gave them, if anything (your own rating, so fine to show you).
      myRating: givenById.has(p.user) ? { score: givenById.get(p.user).score, comment: givenById.get(p.user).comment } : null,
    })),
  });
}

// GET /api/ratings/received: ratings about ME, with comments, for my
// profile. Comments are shown only here, only to the person rated. We don't
// say who wrote each one, so people can be honest without fear of payback.
export async function receivedRatings(req, res) {
  const ratings = await Rating.find({ rated: req.user._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .select('ride raterRole score comment createdAt')
    .populate('ride', 'origin.label destination.label departureTime');
  res.json({
    ok: true,
    summary: { ratingAvg: req.user.ratingAvg, ratingCount: req.user.ratingCount },
    ratings,
  });
}
