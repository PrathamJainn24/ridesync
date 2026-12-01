import mongoose from 'mongoose';
import { VEHICLE_TYPES, FUEL_TYPES, NOTE_MAX_LENGTH } from '../config/constants.js';

const placeSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point', required: true },
      coordinates: { type: [Number], required: true },
    },
  },
  { _id: false }
);

// A repeating ride: a template the hourly job copies into real Ride posts
// for the next 7 days (see services/recurring.service.js).
//
// It stores everything a ride needs, including the road route and the fare
// worked out once when the template was made, so generating rides never
// calls OSRM again and every copy has the same price.
const recurringRideSchema = new mongoose.Schema(
  {
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // ---- the repeat rule (dates and times are India time) ----
    timeOfDay: { type: String, required: true, match: /^\d{2}:\d{2}$/ }, // "08:30"
    daysOfWeek: { type: [Number], required: true }, // 0 = Sunday ... 6 = Saturday
    startDate: { type: String, required: true }, // "2026-12-02"
    endDate: { type: String, required: true }, // at most 8 weeks ahead
    status: { type: String, enum: ['active', 'paused', 'stopped'], default: 'active' },
    stoppedAt: Date,

    // ---- copied onto every generated ride ----
    origin: { type: placeSchema, required: true },
    destination: { type: placeSchema, required: true },
    path: {
      type: { type: String, enum: ['LineString'], default: 'LineString', required: true },
      coordinates: { type: [[Number]], required: true },
    },
    bbox: { minLat: Number, maxLat: Number, minLng: Number, maxLng: Number },
    destinationArea: String,
    destinationType: String,
    note: { type: String, trim: true, maxlength: NOTE_MAX_LENGTH, default: '' },
    seatsTotal: { type: Number, required: true, min: 1 },
    pricePerSeat: { type: Number, required: true, min: 0 },
    womenOnly: { type: Boolean, default: false }, // every generated ride inherits this
    vehicleType: { type: String, enum: VEHICLE_TYPES, required: true },
    fuelType: { type: String, enum: FUEL_TYPES, required: true },
    mileageKmpl: { type: Number, required: true },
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

recurringRideSchema.index({ driver: 1, status: 1 });
recurringRideSchema.index({ status: 1, endDate: 1 }); // the job's "which templates are live?"

export const RecurringRide = mongoose.model('RecurringRide', recurringRideSchema);
