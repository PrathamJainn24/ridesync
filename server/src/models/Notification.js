import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = [
  'booking_requested', // someone asked for a seat on your ride
  'booking_accepted', // your request was accepted
  'booking_declined', // your request was declined
  'booking_cancelled', // a booking was cancelled by the other side
  'ride_cancelled', // a ride you booked was cancelled or removed
  'message', // a new chat message while you weren't in that chat
  'ride_started', // a ride you booked has started (live tracking is on)
  'ride_completed', // a ride you booked has ended
  'driver_nearby', // the driver is within 400 m of your pickup
];

// An in-app notification, shown under the bell. Stored, so it's still there
// after a refresh or the next login; also pushed live over Socket.io.
const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who it's for
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    text: { type: String, required: true, maxlength: 300 },
    link: { type: String, required: true }, // page to open, e.g. "/bookings?chat=<id>"
    read: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

notificationSchema.index({ user: 1, createdAt: -1 }); // the bell's list, newest first
notificationSchema.index({ user: 1, read: 1 }); // the unread count

export const Notification = mongoose.model('Notification', notificationSchema);
