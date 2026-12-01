// Who is on a booking, and is its chat open? Shared by the chat API and the
// socket server, so both apply exactly the same rules.
import { Booking } from '../models/Booking.js';
import { objectId } from '../validators/common.js';

// Loads a booking with the parts of its ride the chat needs.
// Returns null for a bad id or a missing booking.
export async function loadBookingWithRide(bookingId) {
  if (!objectId.safeParse(bookingId).success) return null;
  return Booking.findById(bookingId).populate('ride', 'driver status origin destination departureTime');
}

// 'rider', 'driver', or null if this user isn't one of the two people on it.
export function roleIn(booking, userId) {
  if (!booking?.ride) return null;
  if (booking.rider.equals(userId)) return 'rider';
  if (booking.ride.driver.equals(userId)) return 'driver';
  return null;
}

// The other person on the booking.
export const otherPerson = (booking, role) => (role === 'rider' ? booking.ride.driver : booking.rider);

// The chat can be written to from the moment the request is sent until the
// ride is completed or cancelled; after that it's read-only history.
export const chatIsOpen = (booking) => ['scheduled', 'active'].includes(booking.ride.status);

// Where each person opens this chat: riders from My bookings, drivers from My rides.
export const chatLink = (bookingId, role) =>
  role === 'rider' ? `/bookings?chat=${bookingId}` : `/rides/mine?chat=${bookingId}`;
