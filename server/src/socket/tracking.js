// Socket events for live tracking.
//
//   ride:watch       (rideId, ack)   join the ride's live room, after a check
//   ride:unwatch     (rideId)
//   location:update  (payload, ack)  the driver's phone sends its position
//
// Sent to the live room ride:<id>:
//   location     { rideId, lat, lng, heading, speed, ageMs }
//   ride:status  { rideId, status }  (sent by the ride controller)
import { Ride } from '../models/Ride.js';
import { locationUpdateSchema } from '../validators/tracking.schemas.js';
import { rideRoom, emitToRide } from './index.js';
import {
  rideIfWatcher,
  getLastLocation,
  setLastLocation,
  allowUpdate,
  notifyNearbyRiders,
} from '../services/tracking.service.js';

// Called for every new connection (see server.js).
export function registerTrackingHandlers(socket) {
  const user = socket.data.user;

  // Join a ride's live room. Only the owner and accepted riders get in.
  // The reply includes the last known position, so someone opening the
  // page mid-ride sees the car straight away.
  socket.on('ride:watch', async (rideId, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const ride = await rideIfWatcher(user, rideId);
      if (!ride) return reply({ ok: false, error: 'Not allowed to watch this ride' });
      socket.join(rideRoom(rideId));
      reply({ ok: true, status: ride.status, last: ride.status === 'active' ? getLastLocation(rideId) : null });
    } catch {
      reply({ ok: false, error: 'Could not watch this ride' });
    }
  });

  socket.on('ride:unwatch', (rideId) => {
    if (typeof rideId === 'string') socket.leave(rideRoom(rideId));
  });

  // The driver's position. Checked in order: valid data (Zod), rate limit,
  // owns the ride, ride is active. The cheap checks come first.
  socket.on('location:update', async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const parsed = locationUpdateSchema.safeParse(payload);
      if (!parsed.success) {
        return reply({ ok: false, error: 'Invalid location', details: parsed.error.issues.map((i) => i.message) });
      }
      const { rideId, lat, lng, heading = null, speed = null } = parsed.data;

      if (!allowUpdate(user._id)) return reply({ ok: false, error: 'Too many updates. Send one every few seconds.' });

      const ride = await Ride.findById(rideId).select('driver status');
      if (!ride || !ride.driver.equals(user._id)) {
        return reply({ ok: false, error: "Only the ride's driver can share its location" });
      }
      if (ride.status !== 'active') return reply({ ok: false, error: 'Start the ride before sharing your location' });

      const location = { lat, lng, heading, speed, at: Date.now() };
      setLastLocation(rideId, location);
      emitToRide(rideId, 'location', { rideId, ...location, ageMs: 0 });
      reply({ ok: true });

      // After replying, so the driver's phone isn't kept waiting.
      await notifyNearbyRiders(ride._id, { lat, lng });
    } catch (err) {
      console.error('location:update failed:', err.message);
      reply({ ok: false, error: 'Could not share location' });
    }
  });
}
