import mongoose from 'mongoose';
import { Message, MESSAGE_MAX_LENGTH } from '../models/Message.js';
import { maskPhoneNumbers } from '../utils/maskPhoneNumbers.js';
import { Booking } from '../models/Booking.js';
import { Ride } from '../models/Ride.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { loadBookingWithRide, roleIn, otherPerson, chatIsOpen, chatClosedReason, chatLink } from '../services/chat.service.js';
import { emitToBooking, emitToUser, isInBookingRoom } from '../socket/index.js';
import { notifyMessage } from '../services/notification.service.js';

// Loads the booking and checks the user is one of its two people.
// Anyone else gets a 404, the same as for a booking that doesn't exist.
async function loadChat(bookingId, user) {
  const booking = await loadBookingWithRide(bookingId);
  const role = roleIn(booking, user._id);
  if (!role) throw new ApiError(404, 'Chat not found');
  return { booking, role };
}

// GET /api/bookings/:id/messages: the whole history, oldest first.
export async function getMessages(req, res) {
  const { booking, role } = await loadChat(req.params.id, req.user);
  const [messages, other] = await Promise.all([
    Message.find({ booking: booking._id }).sort({ createdAt: 1 }).limit(500),
    User.findById(otherPerson(booking, role)).select('name'), // name only: no email, no phone
  ]);
  res.json({
    ok: true,
    messages,
    chat: {
      open: chatIsOpen(booking),
      closedReason: chatClosedReason(booking), // null while open
      role,
      me: req.user._id,
      otherName: other?.name ?? 'Deleted user',
      title: `${booking.pickup.label} → ${booking.drop.label}`,
      bookingStatus: booking.status,
      rideStatus: booking.ride.status,
    },
  });
}

// POST /api/bookings/:id/messages { text }
export async function sendMessage(req, res) {
  const { booking, role } = await loadChat(req.params.id, req.user);
  const closed = chatClosedReason(booking);
  if (closed) throw new ApiError(409, closed);

  // Hide phone numbers BEFORE saving, so the real number is never stored,
  // pushed to the other person, or put in a notification. "[number hidden]"
  // can be a few characters longer than the digits it replaces, so the
  // result is cut back to the 500-character limit if needed.
  const { text, masked } = maskPhoneNumbers(req.body.text);
  const message = await Message.create({
    booking: booking._id,
    sender: req.user._id,
    text: text.slice(0, MESSAGE_MAX_LENGTH),
  });

  // Live delivery: everyone with this chat open (both people, any tab).
  emitToBooking(booking._id, 'message:new', message);

  // The other person's unread badges change, wherever they are in the app.
  const recipient = otherPerson(booking, role);
  emitToUser(recipient, 'chat:unread', { booking: booking._id });

  // A notification only if they are NOT looking at this chat right now.
  if (!(await isInBookingRoom(recipient, booking._id))) {
    const preview = message.text.length > 80 ? `${message.text.slice(0, 80)}…` : message.text;
    await notifyMessage(recipient, {
      text: `${req.user.name}: ${preview}`,
      link: chatLink(booking._id, role === 'rider' ? 'driver' : 'rider'),
    });
  }

  // masked: true lets the sender's app show "numbers are hidden".
  res.status(201).json({ ok: true, message, masked });
}

// PATCH /api/bookings/:id/messages/read: "I've seen everything the other
// person sent". Sets readAt, which shows as "Seen" to the sender.
export async function markRead(req, res) {
  const { booking } = await loadChat(req.params.id, req.user);
  const readAt = new Date();
  const result = await Message.updateMany(
    { booking: booking._id, sender: { $ne: req.user._id }, readAt: null },
    { $set: { readAt } }
  );
  if (result.modifiedCount > 0) {
    emitToBooking(booking._id, 'messages:read', { booking: booking._id, reader: req.user._id, readAt });
  }
  res.json({ ok: true, updated: result.modifiedCount });
}

// GET /api/bookings/unread: unread chat messages, for the badges.
//   counts     { <bookingId>: n }  per chat (on My bookings and My rides)
//   asRider    total in chats where I'm the rider  (navbar: My bookings)
//   asDriver   total in chats where I'm the driver (navbar: My rides)
// Unread = sent to me by the other person, not yet read.
export async function unreadCounts(req, res) {
  const myRides = await Ride.find({ driver: req.user._id }).distinct('_id');
  const [asRiderIds, asDriverIds] = await Promise.all([
    Booking.find({ rider: req.user._id }).distinct('_id'),
    Booking.find({ ride: { $in: myRides } }).distinct('_id'),
  ]);

  // An aggregation counts in the database instead of loading every message.
  const rows = await Message.aggregate([
    {
      $match: {
        booking: { $in: [...asRiderIds, ...asDriverIds] },
        sender: { $ne: new mongoose.Types.ObjectId(req.user._id) },
        readAt: null,
      },
    },
    { $group: { _id: '$booking', count: { $sum: 1 } } },
  ]);

  const counts = Object.fromEntries(rows.map((r) => [r._id.toString(), r.count]));
  const total = (ids) => ids.reduce((sum, id) => sum + (counts[id.toString()] ?? 0), 0);
  res.json({ ok: true, counts, asRider: total(asRiderIds), asDriver: total(asDriverIds) });
}
