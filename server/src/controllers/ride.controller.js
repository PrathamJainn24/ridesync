import { Ride } from '../models/Ride.js';
import { Booking } from '../models/Booking.js';
import { Settings } from '../models/Settings.js';
import { ApiError } from '../utils/ApiError.js';
import { quoteRide } from '../services/pricing.service.js';
import { evaluateTrip } from '../services/trip.service.js';
import { notify, indiaTime } from '../services/notification.service.js';
import { bboxConditions } from '../services/matching.service.js';
import { sectionFilter, canSeeWomenOnly, visibilityFilter } from '../services/feed.service.js';
import { buildRideFields } from '../services/ridePost.service.js';
import { MAX_RIDES_PER_DAY, FEED_PAGE_SIZE, START_EARLY_MS, START_LATE_MS } from '../config/constants.js';
import { clearLastLocation } from '../services/tracking.service.js';
import { closeBookings } from '../services/rideClosing.service.js';
import { emitToRide } from '../socket/index.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// What other users may see about a driver: name and rating only (no email, no gender).
const DRIVER_FIELDS = 'name ratingAvg ratingCount';

// May this user see this ride? Women-only rides are hidden from anyone who
// isn't female, and removed rides from everyone except the poster and admins.
function canView(user, ride) {
  const isOwner = ride.driver._id ? ride.driver._id.equals(user._id) : ride.driver.equals(user._id);
  if (isOwner || user.role === 'admin') return true;
  if (ride.womenOnly && !canSeeWomenOnly(user)) return false;
  return ride.status !== 'removed';
}

// ---------- posting ----------

// POST /api/rides/quote: the composer's fare preview, plus the road route.
export async function quote(req, res) {
  const { quote: q, route } = await quoteRide(req.body);
  res.json({ ok: true, quote: q, route });
}

// POST /api/rides
export async function createRide(req, res) {
  // At most 10 posts in any 24 hours (cancelled ones count too, so cancelling
  // and reposting can't be used to flood the feed).
  // Rides generated from a repeating template don't count (template: none).
  const recent = await Ride.countDocuments({
    driver: req.user._id,
    createdAt: { $gte: new Date(Date.now() - DAY_MS) },
    template: { $exists: false },
  });
  if (recent >= MAX_RIDES_PER_DAY) {
    throw new ApiError(429, `You can post up to ${MAX_RIDES_PER_DAY} rides a day. Try again tomorrow.`);
  }

  // Women-only and price rules, road route and fare (see ridePost.service.js).
  const fields = await buildRideFields(req.user, req.body);
  const ride = await Ride.create({
    ...fields,
    departureTime: req.body.departureTime,
    seatsAvailable: fields.seatsTotal, // nobody has booked yet
  });

  await ride.populate('driver', DRIVER_FIELDS);
  res.status(201).json({ ok: true, ride });
}

// ---------- reading ----------

// GET /api/rides/feed?section=today&cursor=...
// Upcoming scheduled rides with free seats, soonest first, 10 at a time.
//
// Paging uses a "cursor" (the last post's departure time and id) rather than
// page numbers: "give me posts after this one". With page numbers, a new post
// appearing while you scroll would shift everything and show one twice.
// The id breaks ties between rides leaving at the same minute.
export async function feed(req, res) {
  const { section, cursor } = req.query;
  if (section === 'women' && !canSeeWomenOnly(req.user)) {
    throw new ApiError(403, 'Women-only rides are only shown to female users');
  }

  const now = new Date();
  const conditions = [
    { status: 'scheduled', departureTime: { $gt: now }, seatsAvailable: { $gt: 0 } },
    visibilityFilter(req.user),
    sectionFilter(section, now),
  ];
  if (cursor) {
    conditions.push({
      $or: [{ departureTime: { $gt: cursor.time } }, { departureTime: cursor.time, _id: { $gt: cursor.id } }],
    });
  }

  // Fetch one extra to know whether there is another page.
  const rides = await Ride.find({ $and: conditions })
    .sort({ departureTime: 1, _id: 1 })
    .limit(FEED_PAGE_SIZE + 1)
    .select('-path -bbox') // the feed doesn't draw maps
    .populate('driver', DRIVER_FIELDS);

  const page = rides.slice(0, FEED_PAGE_SIZE);
  const last = page[page.length - 1];
  const nextCursor = rides.length > FEED_PAGE_SIZE ? `${last.departureTime.toISOString()}_${last._id}` : null;
  res.json({ ok: true, rides: page, nextCursor });
}

// GET /api/rides/search?pickup=lat,lng&drop=lat,lng&from&to&seats
export async function search(req, res) {
  const { pickup, drop, from, to, seats } = req.query;
  const { matchRadiusM } = await Settings.getGlobal();
  const now = new Date();

  // Step 1, in MongoDB (fast, uses the status+time index): scheduled rides in
  // the time window with enough seats, not your own, visible to you, and whose
  // route box (grown by the radius) contains both your points.
  const candidates = await Ride.find({
    $and: [
      {
        status: 'scheduled',
        departureTime: { $gte: from > now ? from : now, $lte: to },
        seatsAvailable: { $gte: seats },
        driver: { $ne: req.user._id },
      },
      visibilityFilter(req.user),
      bboxConditions(pickup, matchRadiusM),
      bboxConditions(drop, matchRadiusM),
    ],
  })
    .sort({ departureTime: 1 })
    .limit(200)
    .populate('driver', DRIVER_FIELDS);

  // Step 2, in JavaScript (exact): distance to the route line and direction.
  const results = [];
  for (const ride of candidates) {
    const trip = await evaluateTrip(ride, pickup, drop, seats, matchRadiusM);
    if (trip.matched) results.push({ ride, trip });
  }
  res.json({ ok: true, results, radiusM: matchRadiusM });
}

// GET /api/rides/mine?status=scheduled: only the logged-in user's posts.
export async function myRides(req, res) {
  const filter = { driver: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  const rides = await Ride.find(filter).sort({ departureTime: -1 }).select('-path -bbox');
  res.json({ ok: true, rides });
}

// GET /api/rides/:id: one post, with its route for the map.
export async function getRide(req, res) {
  const ride = await Ride.findById(req.params.id).select('-bbox').populate('driver', DRIVER_FIELDS);
  // Same 404 whether it doesn't exist or you may not see it, so a hidden
  // women-only ride doesn't reveal that it exists.
  if (!ride || !canView(req.user, ride)) throw new ApiError(404, 'Ride not found');
  res.json({ ok: true, ride });
}

// POST /api/rides/:id/match: check a pickup and drop before requesting.
// Always 200; the answer says whether it matched and why not.
export async function checkTrip(req, res) {
  const ride = await Ride.findById(req.params.id);
  if (!ride || !canView(req.user, ride)) throw new ApiError(404, 'Ride not found');
  const { pickup, drop, seats } = req.body;
  res.json({ ok: true, trip: await evaluateTrip(ride, pickup, drop, seats) });
}

// ---------- ending a ride ----------

// PATCH /api/rides/:id/cancel (the poster)
export async function cancelRide(req, res) {
  // One atomic query that checks ownership AND status together. If another
  // user's id is sent, nothing matches, so they can't cancel it.
  const ride = await Ride.findOneAndUpdate(
    { _id: req.params.id, driver: req.user._id, status: 'scheduled' },
    { $set: { status: 'cancelled', cancelledAt: new Date() } },
    { new: true }
  ).select('-path -bbox');

  if (!ride) {
    // Someone else's ride gets the same 404 as a missing one.
    const own = await Ride.exists({ _id: req.params.id, driver: req.user._id });
    throw own ? new ApiError(409, 'Only scheduled rides can be cancelled') : new ApiError(404, 'Ride not found');
  }

  await closeBookings(ride, 'driver');
  res.json({ ok: true, ride });
}

// DELETE /api/rides/:id (admin): take a post down. It's marked "removed",
// not deleted, so its bookings still make sense in people's history.
export async function removeRide(req, res) {
  const ride = await Ride.findOneAndUpdate(
    { _id: req.params.id, status: { $ne: 'removed' } },
    { $set: { status: 'removed', removedBy: req.user._id, cancelledAt: new Date() } },
    { new: true }
  ).select('-path -bbox');
  if (!ride) throw new ApiError(404, 'Ride not found or already removed');

  await closeBookings(ride, 'system');
  // If it was in progress, stop live tracking and forget the last position.
  clearLastLocation(ride._id);
  emitToRide(ride._id, 'ride:status', { rideId: ride._id, status: 'removed' });
  res.json({ ok: true, ride });
}

// ---------- ride lifecycle: start and end ----------

const routeText = (ride) => `${ride.origin.label} → ${ride.destination.label}`;

// PATCH /api/rides/:id/start (the owner)
// Allowed only while scheduled, from 30 minutes before departure until 6
// hours after. All of that is in ONE atomic query, so two clicks (or two
// tabs) can't both start it.
export async function startRide(req, res) {
  const now = Date.now();
  const ride = await Ride.findOneAndUpdate(
    {
      _id: req.params.id,
      driver: req.user._id,
      status: 'scheduled',
      departureTime: { $gte: new Date(now - START_LATE_MS), $lte: new Date(now + START_EARLY_MS) },
    },
    { $set: { status: 'active', startedAt: new Date() } },
    { new: true }
  ).select('-bbox');

  if (!ride) {
    // Nothing matched: work out which rule failed, for a clear message.
    const existing = await Ride.findOne({ _id: req.params.id, driver: req.user._id }).select('status departureTime');
    if (!existing) throw new ApiError(404, 'Ride not found');
    if (existing.status !== 'scheduled') throw new ApiError(409, `This ride is ${existing.status}, so it can't be started`);
    if (existing.departureTime.getTime() > now + START_EARLY_MS) {
      const from = indiaTime(existing.departureTime.getTime() - START_EARLY_MS);
      throw new ApiError(409, `Too early: you can start this ride from 30 minutes before departure (${from})`);
    }
    throw new ApiError(409, "It's more than 6 hours past departure, so this ride can't be started. Cancel it instead.");
  }

  // Tell each accepted rider, with a link to their live page.
  const accepted = await Booking.find({ ride: ride._id, status: 'accepted' }).select('rider');
  for (const b of accepted) {
    await notify(b.rider, {
      type: 'ride_started',
      text: `Your ride ${routeText(ride)} has started. Follow the driver live.`,
      link: `/bookings/${b._id}/live`,
    });
  }
  emitToRide(ride._id, 'ride:status', { rideId: ride._id, status: 'active' });
  res.json({ ok: true, ride });
}

// PATCH /api/rides/:id/end (the owner): active -> completed.
export async function endRide(req, res) {
  const ride = await Ride.findOneAndUpdate(
    { _id: req.params.id, driver: req.user._id, status: 'active' },
    { $set: { status: 'completed', completedAt: new Date() } },
    { new: true }
  ).select('-bbox');

  if (!ride) {
    const own = await Ride.exists({ _id: req.params.id, driver: req.user._id });
    throw own ? new ApiError(409, 'Only a ride in progress can be ended') : new ApiError(404, 'Ride not found');
  }

  // Live tracking stops, and the last position is deleted.
  clearLastLocation(ride._id);
  emitToRide(ride._id, 'ride:status', { rideId: ride._id, status: 'completed' });

  // Requests the driver never answered can't happen any more: cancel them,
  // and tell each of those riders.
  const pending = await Booking.find({ ride: ride._id, status: 'pending' }).select('rider pickup drop');
  await Booking.updateMany(
    { ride: ride._id, status: 'pending' },
    { $set: { status: 'cancelled', active: false, cancelledBy: 'system' } }
  );
  for (const b of pending) {
    await notify(b.rider, {
      type: 'booking_cancelled',
      text: `The ride ${routeText(ride)} has ended before your request was accepted`,
      link: '/bookings',
    });
  }

  // And tell the riders who travelled.
  // And ask everyone who travelled to rate each other (Phase 6).
  const rateLink = `/rides/${ride._id}/rate`;
  const accepted = await Booking.find({ ride: ride._id, status: 'accepted' }).select('rider');
  for (const b of accepted) {
    await notify(b.rider, {
      type: 'ride_completed',
      text: `Your ride ${routeText(ride)} has ended. Rate your driver and see the cost summary.`,
      link: rateLink,
    });
  }
  if (accepted.length > 0) {
    await notify(ride.driver, {
      type: 'ride_completed',
      text: `Your ride ${routeText(ride)} has ended. Rate your riders and see the cost summary.`,
      link: rateLink,
    });
  }

  res.json({ ok: true, ride });
}

// GET /api/rides/:id/summary: cost transparency for a completed ride.
// Visible to the owner and to riders whose booking was accepted.
//   fuel cost = distance x fuel price (when the ride was posted) / mileage
// Riders see their own fare by name and others' fares without names.
export async function rideSummary(req, res) {
  const ride = await Ride.findById(req.params.id).select(
    'driver status origin destination departureTime completedAt pricing mileageKmpl seatsTotal pricePerSeat'
  );
  if (!ride) throw new ApiError(404, 'Ride not found');

  const accepted = await Booking.find({ ride: ride._id, status: 'accepted' })
    .select('rider seats distanceKm farePerSeat fare')
    .populate('rider', 'name');
  const isOwner = ride.driver.equals(req.user._id);
  const isRider = accepted.some((b) => b.rider._id.equals(req.user._id));
  if (!isOwner && !isRider) throw new ApiError(404, 'Ride not found');
  if (ride.status !== 'completed') throw new ApiError(409, 'The summary is available once the ride is completed');

  const { distanceKm, fuelPricePerLitre } = ride.pricing;
  const fuelCost = Math.round((distanceKm * fuelPricePerLitre) / ride.mileageKmpl);
  const seatsTaken = accepted.reduce((sum, b) => sum + b.seats, 0);
  const totalFares = accepted.reduce((sum, b) => sum + b.fare, 0);

  res.json({
    ok: true,
    summary: {
      route: routeText(ride),
      completedAt: ride.completedAt,
      distanceKm,
      fuelPricePerLitre,
      mileageKmpl: ride.mileageKmpl,
      fuelCost,
      seatsTaken,
      peopleSharing: seatsTaken + 1, // the riders' seats plus the driver
      fares: accepted.map((b) => {
        const mine = b.rider._id.equals(req.user._id);
        return {
          name: isOwner ? b.rider.name : mine ? 'You' : 'Another rider',
          mine,
          seats: b.seats,
          distanceKm: b.distanceKm,
          farePerSeat: b.farePerSeat,
          fare: b.fare,
        };
      }),
      totalFares,
      // Owner only: how much of the fuel they paid themselves (negative =
      // fares came to more than the fuel, which the 120% cap keeps small).
      ...(isOwner && { driverShare: fuelCost - totalFares }),
    },
  });
}
