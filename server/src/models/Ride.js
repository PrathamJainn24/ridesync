import mongoose from 'mongoose';
import { VEHICLE_TYPES, FUEL_TYPES, RIDE_STATUSES, NOTE_MAX_LENGTH } from '../config/constants.js';

// A map point with a human label. The label is saved with the ride, so the
// ride never depends on a saved stop (hiding or deleting a stop can't break it).
const placeSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point', required: true },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
  },
  { _id: false }
);

// A ride offer ("post"). Anyone can post one; "driver" is just whoever posted it.
const rideSchema = new mongoose.Schema(
  {
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    origin: { type: placeSchema, required: true },
    destination: { type: placeSchema, required: true },

    // The road route (from OSRM, simplified) as a GeoJSON LineString.
    // Matching measures how close a rider's pickup and drop are to this line.
    path: {
      type: { type: String, enum: ['LineString'], default: 'LineString', required: true },
      coordinates: { type: [[Number]], required: true },
    },
    // The box around the path. Search uses it as a quick database prefilter
    // before the exact (slower) point-to-line maths.
    bbox: { minLat: Number, maxLat: Number, minLng: Number, maxLng: Number },

    // From the nearest saved stop, for the feed tabs (see feed.service.js).
    destinationArea: { type: String, default: 'Other' },
    destinationType: { type: String, default: 'other' },

    // Short plain-text message, like a tweet. Always shown as text, never as HTML.
    note: { type: String, trim: true, maxlength: NOTE_MAX_LENGTH, default: '' },

    departureTime: { type: Date, required: true },

    seatsTotal: { type: Number, required: true, min: 1 },
    // Decreased atomically when the driver accepts a booking, increased again
    // if an accepted booking is cancelled. min: 0 is a last safety net.
    seatsAvailable: { type: Number, required: true, min: 0 },
    pricePerSeat: { type: Number, required: true, min: 0 }, // whole rupees, for the whole route

    // Only female users can post these, and only female users can see or book them.
    womenOnly: { type: Boolean, default: false },

    // scheduled -> active (Start ride) -> completed (End ride); or cancelled/removed.
    status: { type: String, enum: RIDE_STATUSES, default: 'scheduled' },
    startedAt: Date,
    completedAt: Date,
    cancelledAt: Date,
    removedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // admin who removed it

    // Only for rides generated from a repeating template (Phase 6).
    template: { type: mongoose.Schema.Types.ObjectId, ref: 'RecurringRide' },
    occurrenceDate: String, // its India date, e.g. "2026-12-04"

    // Kept as separate fields (not vehicle.type) because Mongoose treats
    // a key called "type" inside an object specially.
    vehicleType: { type: String, enum: VEHICLE_TYPES, required: true },
    fuelType: { type: String, enum: FUEL_TYPES, required: true },
    mileageKmpl: { type: Number, required: true },

    // How the fare was calculated, saved at posting time. Riders' fares are
    // worked out from these same numbers, so later fuel price changes don't
    // change the price of a ride already posted.
    pricing: {
      distanceKm: Number,
      durationMin: Number,
      distanceSource: { type: String, enum: ['osrm', 'estimate'] },
      fuelPricePerLitre: Number,
      suggestedPrice: Number,
      maxPrice: Number,
    },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

// Rides generated from a repeating template: at most one per template per
// India date. "Partial" means the index only covers documents that have a
// template, so ordinary rides (no template) are not affected. This is what
// makes the hourly generation job idempotent: running it twice, even at the
// same moment, can't create a second ride for the same day.
rideSchema.index(
  { template: 1, occurrenceDate: 1 },
  { name: 'one_ride_per_template_day', unique: true, partialFilterExpression: { template: { $exists: true } } }
);

// "My rides" (a driver's rides, newest first) and the daily posting limit.
rideSchema.index({ driver: 1, departureTime: -1 });
rideSchema.index({ driver: 1, createdAt: -1 });
// The feed and search: upcoming scheduled rides in time order.
rideSchema.index({ status: 1, departureTime: 1 });

export const Ride = mongoose.model('Ride', rideSchema);
