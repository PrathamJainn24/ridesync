import mongoose from 'mongoose';
import { BOOKING_STATUSES } from '../config/constants.js';

const pointSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point', required: true },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
  },
  { _id: false }
);

// A rider's request for seats on a ride.
//   pending  -> accepted (driver)  -> cancelled (either side; seats go back)
//            -> declined (driver)
//            -> cancelled (either side)
const bookingSchema = new mongoose.Schema(
  {
    ride: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', required: true },
    rider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // Where the rider gets on and off (anywhere near the route, not only
    // the ride's own start and end).
    pickup: { type: pointSchema, required: true },
    drop: { type: pointSchema, required: true },

    seats: { type: Number, required: true, min: 1 },
    distanceKm: { type: Number, required: true }, // the rider's matched part of the route
    farePerSeat: { type: Number, required: true, min: 0 },
    fare: { type: Number, required: true, min: 0 }, // farePerSeat x seats; a fixed quote, paid outside the app

    status: { type: String, enum: BOOKING_STATUSES, default: 'pending' },
    // true while pending or accepted. Exists only for the unique index below.
    active: { type: Boolean, default: true },
    cancelledBy: { type: String, enum: ['rider', 'driver', 'system'] },
    // When "Your driver is nearby" was sent (null = not yet). Set with an
    // atomic update, so it is sent at most once per booking.
    nearbyNotifiedAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

// One active booking per rider per ride. A partial index only contains the
// documents matching partialFilterExpression, so declined and cancelled
// bookings don't count, and the rider can request again later. Because the
// database enforces it, even two requests sent at the same instant can't both
// succeed.
bookingSchema.index(
  { ride: 1, rider: 1 },
  { name: 'one_active_booking_per_ride', unique: true, partialFilterExpression: { active: true } }
);
bookingSchema.index({ rider: 1, createdAt: -1 }); // My bookings
bookingSchema.index({ ride: 1, status: 1 }); // requests on a ride

export const Booking = mongoose.model('Booking', bookingSchema);
