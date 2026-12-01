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

// Why a chat is read-only, or null if it's open. A chat can be written to
// from the moment the request is sent, while the ride is still going ahead
// AND the booking is still pending or accepted. After that it's read-only
// history: a declined rider, for example, can't keep messaging the driver.
export function chatClosedReason(booking) {
  const ride = booking.ride.status;
  if (ride === 'completed') return 'This ride is over, so the chat is read-only.';
  if (ride === 'cancelled') return 'This ride was cancelled, so the chat is read-only.';
  if (ride === 'removed') return 'This ride was removed, so the chat is read-only.';
  if (booking.status === 'declined') return 'This request was declined, so the chat is read-only.';
  if (booking.status === 'cancelled') return 'This booking was cancelled, so the chat is read-only.';
  return null;
}

export const chatIsOpen = (booking) => chatClosedReason(booking) === null;

// Where each person opens this chat: riders from My bookings, drivers from My rides.
export const chatLink = (bookingId, role) =>
  role === 'rider' ? `/bookings?chat=${bookingId}` : `/rides/mine?chat=${bookingId}`;
