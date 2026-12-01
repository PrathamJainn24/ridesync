// Shared by "Cancel ride", admin removal and stopping a recurring template.
import { Booking } from '../models/Booking.js';
import { notify, indiaTime } from './notification.service.js';

const HOW = {
  driver: 'was cancelled by the driver',
  system: 'was removed by an admin',
  template: 'was cancelled: the driver stopped this repeating ride',
};

// Cancels every pending or accepted booking on a ride that is no longer
// happening, and tells each of those riders.
// cancelledBy: 'driver' | 'system' | 'template' (stored as 'driver' for templates)
export async function closeBookings(ride, cancelledBy) {
  const affected = await Booking.find({ ride: ride._id, active: true }).distinct('rider');
  await Booking.updateMany(
    { ride: ride._id, active: true },
    { $set: { status: 'cancelled', active: false, cancelledBy: cancelledBy === 'template' ? 'driver' : cancelledBy } }
  );

  for (const rider of affected) {
    await notify(rider, {
      type: 'ride_cancelled',
      text: `Your ride ${ride.origin.label} → ${ride.destination.label} on ${indiaTime(ride.departureTime)} ${HOW[cancelledBy]}`,
      link: '/bookings',
    });
  }
}
