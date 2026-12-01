import { Booking } from '../models/Booking.js';
import { Ride } from '../models/Ride.js';
import { toGeoPoint } from '../models/Stop.js';
import { ApiError } from '../utils/ApiError.js';
import { evaluateTrip } from '../services/trip.service.js';
import { canSeeWomenOnly } from '../services/feed.service.js';
import { notify } from '../services/notification.service.js';
import { getLastLocation } from '../services/tracking.service.js';

const PERSON_FIELDS = 'name ratingAvg ratingCount'; // what each side sees about the other
const toPlace = ({ lat, lng, label }) => ({ label, location: toGeoPoint({ lat, lng }) });
const seatsText = (n) => `${n} seat${n === 1 ? '' : 's'}`;
const tripText = (b) => `${b.pickup.label} → ${b.drop.label}`;

// POST /api/bookings: a rider asks for seats. Nothing is reserved yet; seats
// are only taken when the driver accepts.
export async function createBooking(req, res) {
  const { ride: rideId, pickup, drop, seats } = req.body;
  const ride = await Ride.findById(rideId);
  if (!ride) throw new ApiError(404, 'Ride not found');

  // Women-only: enforced here on the server, whatever the client shows.
  if (ride.womenOnly && !canSeeWomenOnly(req.user)) {
    throw new ApiError(403, 'Only female users can book women-only rides');
  }
  if (ride.driver.equals(req.user._id)) throw new ApiError(400, "You can't book your own ride");
  if (ride.status !== 'scheduled' || ride.departureTime <= new Date()) {
    throw new ApiError(409, 'This ride is no longer taking requests');
  }
  if (seats > ride.seatsAvailable) {
    throw new ApiError(409, `Only ${ride.seatsAvailable} seat${ride.seatsAvailable === 1 ? '' : 's'} left on this ride`);
  }

  // Check the match again on the server, with the radius from Settings.
  const trip = await evaluateTrip(ride, pickup, drop, seats);
  if (!trip.matched) throw new ApiError(400, trip.message, { code: trip.reason });

  try {
    const booking = await Booking.create({
      ride: ride._id,
      rider: req.user._id,
      pickup: toPlace(pickup),
      drop: toPlace(drop),
      seats,
      distanceKm: trip.segmentKm,
      farePerSeat: trip.fare.farePerSeat,
      fare: trip.fare.fare,
    });
    await notify(ride.driver, {
      type: 'booking_requested',
      text: `${req.user.name} asked for ${seatsText(seats)}: ${tripText(booking)}`,
      link: `/rides/mine?chat=${booking._id}`,
    });
    res.status(201).json({ ok: true, booking });
  } catch (err) {
    // 11000 = the "one active booking per ride" unique index said no.
    if (err.code === 11000) throw new ApiError(409, 'You already have an active request for this ride');
    throw err;
  }
}

// Loads a booking and its ride, and works out who is asking.
// Anyone who is neither the rider nor the driver gets a 404.
async function loadForParticipant(bookingId, user) {
  const booking = await Booking.findById(bookingId).populate('ride', 'driver status');
  if (!booking || !booking.ride) throw new ApiError(404, 'Booking not found');
  const isDriver = booking.ride.driver.equals(user._id);
  const isRider = booking.rider.equals(user._id);
  if (!isDriver && !isRider) throw new ApiError(404, 'Booking not found');
  return { booking, isDriver, isRider };
}

// PATCH /api/bookings/:id/accept (the ride's driver)
//
// Two atomic steps:
//   1. Take the seats: findOneAndUpdate only matches if the ride still has
//      at least that many free seats, and decreases them in the same
//      operation. MongoDB runs it as one indivisible step, so if two accepts
//      race for the last seat, only one of them can match.
//   2. Mark the booking accepted, but only if it is still pending (the rider
//      may have cancelled a moment ago). If that fails, give the seats back.
export async function acceptBooking(req, res) {
  const { booking, isDriver } = await loadForParticipant(req.params.id, req.user);
  if (!isDriver) throw new ApiError(403, 'Only the driver can accept a request');
  if (booking.status !== 'pending') throw new ApiError(409, `This request is already ${booking.status}`);

  const ride = await Ride.findOneAndUpdate(
    { _id: booking.ride._id, status: 'scheduled', seatsAvailable: { $gte: booking.seats } },
    { $inc: { seatsAvailable: -booking.seats } },
    { new: true }
  );
  if (!ride) throw new ApiError(409, 'Not enough seats left to accept this request');

  const accepted = await Booking.findOneAndUpdate(
    { _id: booking._id, status: 'pending' },
    { $set: { status: 'accepted' } },
    { new: true }
  );
  if (!accepted) {
    await Ride.updateOne({ _id: ride._id }, { $inc: { seatsAvailable: booking.seats } }); // undo step 1
    throw new ApiError(409, 'This request was changed a moment ago. Refresh and try again.');
  }

  await notify(accepted.rider, {
    type: 'booking_accepted',
    text: `${req.user.name} accepted your request: ${tripText(accepted)}`,
    link: `/bookings?chat=${accepted._id}`,
  });
  res.json({ ok: true, booking: accepted, seatsAvailable: ride.seatsAvailable });
}

// PATCH /api/bookings/:id/decline (the ride's driver)
export async function declineBooking(req, res) {
  const { booking, isDriver } = await loadForParticipant(req.params.id, req.user);
  if (!isDriver) throw new ApiError(403, 'Only the driver can decline a request');

  const declined = await Booking.findOneAndUpdate(
    { _id: booking._id, status: 'pending' },
    { $set: { status: 'declined', active: false } },
    { new: true }
  );
  if (!declined) throw new ApiError(409, 'Only pending requests can be declined');
  await notify(declined.rider, {
    type: 'booking_declined',
    text: `${req.user.name} declined your request: ${tripText(declined)}`,
    link: '/bookings',
  });
  res.json({ ok: true, booking: declined });
}

// PATCH /api/bookings/:id/cancel (rider or driver)
// If the booking had been accepted, its seats go back to the ride.
export async function cancelBooking(req, res) {
  const { booking, isRider } = await loadForParticipant(req.params.id, req.user);

  // { new: false } returns the booking as it was BEFORE this update, so we
  // know whether it was accepted (seats to return) or only pending. Because
  // this update only matches an active booking, the seats can be returned
  // at most once, even if both sides cancel at the same moment.
  const before = await Booking.findOneAndUpdate(
    { _id: booking._id, status: { $in: ['pending', 'accepted'] } },
    { $set: { status: 'cancelled', active: false, cancelledBy: isRider ? 'rider' : 'driver' } },
    { new: false }
  );
  if (!before) throw new ApiError(409, `This booking is already ${booking.status}`);

  if (before.status === 'accepted') {
    await Ride.updateOne({ _id: booking.ride._id }, { $inc: { seatsAvailable: before.seats } });
  }
  // Tell the other side.
  if (isRider) {
    await notify(booking.ride.driver, {
      type: 'booking_cancelled',
      text: `${req.user.name} cancelled their ${before.status === 'accepted' ? 'booking' : 'request'}: ${tripText(before)}`,
      link: '/rides/mine',
    });
  } else {
    await notify(booking.rider, {
      type: 'booking_cancelled',
      text: `${req.user.name} cancelled your ${before.status === 'accepted' ? 'booking' : 'request'}: ${tripText(before)}`,
      link: '/bookings',
    });
  }

  const after = await Booking.findById(booking._id);
  res.json({ ok: true, booking: after });
}

// GET /api/bookings/mine: the rider's own requests, newest first.
export async function myBookings(req, res) {
  const filter = { rider: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  const bookings = await Booking.find(filter)
    .sort({ createdAt: -1 })
    .populate({
      path: 'ride',
      select: 'origin destination departureTime status pricePerSeat driver womenOnly',
      populate: { path: 'driver', select: PERSON_FIELDS },
    });
  res.json({ ok: true, bookings });
}

// GET /api/bookings/incoming: requests on the user's own rides.
export async function incomingBookings(req, res) {
  const myRideIds = await Ride.find({ driver: req.user._id }).distinct('_id');
  const filter = { ride: { $in: myRideIds } };
  if (req.query.status) filter.status = req.query.status;
  const bookings = await Booking.find(filter)
    .sort({ createdAt: -1 })
    .populate('rider', PERSON_FIELDS)
    .populate('ride', 'origin destination departureTime seatsAvailable seatsTotal status');
  res.json({ ok: true, bookings });
}

// GET /api/bookings/:id/live: what the rider's live page needs. Only the
// booking's rider, and only once the driver has accepted it.
// (The live updates themselves come over the socket: 'ride:watch'.)
export async function liveBooking(req, res) {
  const booking = await Booking.findById(req.params.id).populate({
    path: 'ride',
    select: 'driver status origin destination departureTime startedAt path pricing',
    populate: { path: 'driver', select: 'name' }, // name only
  });
  if (!booking?.ride || !booking.rider.equals(req.user._id)) throw new ApiError(404, 'Booking not found');
  if (booking.status !== 'accepted') {
    throw new ApiError(403, 'Live tracking is available once the driver accepts your request');
  }
  res.json({
    ok: true,
    booking: { _id: booking._id, pickup: booking.pickup, drop: booking.drop, seats: booking.seats, status: booking.status },
    ride: booking.ride,
    last: booking.ride.status === 'active' ? getLastLocation(booking.ride._id) : null,
  });
}
