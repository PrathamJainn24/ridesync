// Live tracking state and rules.
//
// Privacy: we keep ONLY the driver's last known position, in this server's
// memory, one entry per active ride. There is no location history, nothing
// is written to the database, and the entry is deleted when the ride ends,
// is cancelled or is removed. (With several server instances this Map would
// need to move to something shared, like Redis.)
import { Ride } from '../models/Ride.js';
import { Booking } from '../models/Booking.js';
import { objectId } from '../validators/common.js';
import { haversineKm } from '../utils/geo.js';
import { notify } from './notification.service.js';
import { LOCATION_MIN_GAP_MS, LOCATION_MAX_AGE_MS, NEARBY_DRIVER_M } from '../config/constants.js';

const lastLocations = new Map(); // rideId -> { lat, lng, heading, speed, at }
const lastUpdateAt = new Map(); // userId -> time of their last accepted update

// ---------- last known position ----------

export function setLastLocation(rideId, location) {
  lastLocations.set(rideId.toString(), location);
}

// The last position plus ageMs (how old it is, by the server's clock, so the
// browser doesn't have to trust its own clock). null if none, or too old.
export function getLastLocation(rideId) {
  const loc = lastLocations.get(rideId.toString());
  if (!loc) return null;
  const ageMs = Date.now() - loc.at;
  if (ageMs > LOCATION_MAX_AGE_MS) {
    lastLocations.delete(rideId.toString());
    return null;
  }
  return { ...loc, ageMs };
}

export function clearLastLocation(rideId) {
  lastLocations.delete(rideId.toString());
}

// ---------- rate limit ----------
// At most one accepted update per user every LOCATION_MIN_GAP_MS (2 s).
// The phone sends one about every 5 s, so this only stops misbehaving clients.
export function allowUpdate(userId, now = Date.now()) {
  const key = userId.toString();
  const last = lastUpdateAt.get(key) ?? 0;
  if (now - last < LOCATION_MIN_GAP_MS) return false;
  lastUpdateAt.set(key, now);
  return true;
}

// ---------- who may watch ----------
// The ride's owner, or a rider whose booking on it has been ACCEPTED.
// (Pending, declined and cancelled riders, and strangers, may not.)
// Returns the ride, or null if not allowed.
export async function rideIfWatcher(user, rideId) {
  if (!objectId.safeParse(rideId).success) return null;
  const ride = await Ride.findById(rideId).select('driver status');
  if (!ride) return null;
  if (ride.driver.equals(user._id)) return ride;
  const accepted = await Booking.exists({ ride: ride._id, rider: user._id, status: 'accepted' });
  return accepted ? ride : null;
}

// ---------- "Your driver is nearby" ----------
// For each accepted rider not yet told: if the driver is within 400 m of
// their pickup, claim the notification with an atomic update (only matches
// while nearbyNotifiedAt is still null), and only the winner sends it.
// So even two updates arriving together can't send it twice.
export async function notifyNearbyRiders(rideId, { lat, lng }) {
  const bookings = await Booking.find({ ride: rideId, status: 'accepted', nearbyNotifiedAt: null }).select('rider pickup');
  for (const b of bookings) {
    const metres = haversineKm([lng, lat], b.pickup.location.coordinates) * 1000;
    if (metres > NEARBY_DRIVER_M) continue;

    const claimed = await Booking.findOneAndUpdate(
      { _id: b._id, nearbyNotifiedAt: null },
      { $set: { nearbyNotifiedAt: new Date() } }
    );
    if (claimed) {
      await notify(b.rider, {
        type: 'driver_nearby',
        text: `Your driver is nearby: about ${Math.max(50, Math.round(metres / 50) * 50)} m from ${b.pickup.label}`,
        link: `/bookings/${b._id}/live`,
      });
    }
  }
}
