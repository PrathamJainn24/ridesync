import mongoose from 'mongoose';
import { STOP_TYPES } from '../config/constants.js';

const stopSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // Used to group stops in the picker, e.g. "Manipal", "Udupi", "Mangaluru".
    area: { type: String, required: true, trim: true },
    type: { type: String, enum: STOP_TYPES, required: true },
    // Other names students use, e.g. "Tiger" for Tiger Circle. The stop
    // picker's search matches these as well as the name.
    aliases: { type: [String], default: [] },

    // GeoJSON Point. IMPORTANT: coordinates are [longitude, latitude], the
    // opposite order to how Google Maps shows them. See toGeoPoint() below.
    location: {
      type: { type: String, enum: ['Point'], default: 'Point', required: true },
      coordinates: { type: [Number], required: true },
    },

    // true = visible in the stop picker. Stops are usable the moment they are
    // created (true); an admin sets this to false to HIDE a stop. A hidden stop
    // is never deleted from rides that already use it, so old rides still
    // show its name, but it can't be picked for new rides.
    approved: { type: Boolean, default: true },
    // Who added it (empty for seeded stops). Used for the daily limit and
    // so an admin can see who added a bad stop.
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

// For the daily limit: "how many stops has this user created since X?"
stopSchema.index({ createdBy: 1, createdAt: -1 });

// The 2dsphere index lets MongoDB run geographic queries such as
// "stops within 500 m of this point" ($near / $geoWithin) efficiently.
stopSchema.index({ location: '2dsphere' });

// Case-insensitive collation (strength 2 ignores upper/lower case). Any query
// that should use the name index must pass this same collation.
export const NAME_COLLATION = { locale: 'en', strength: 2 };

// Unique name among VISIBLE stops only. partialFilterExpression means the
// index only contains documents where approved is true, so a hidden stop
// doesn't block a new stop with the same name. (Showing the hidden one again
// would then clash; the controller refuses that with a clear message.)
// It has its own name so syncIndexes() can tell it apart from the old
// "name_1" index (unique across all stops), which it drops.
stopSchema.index(
  { name: 1 },
  {
    name: 'name_unique_visible',
    unique: true,
    collation: NAME_COLLATION,
    partialFilterExpression: { approved: true },
  }
);

// The API accepts { lat, lng } and this is the only place we flip the order.
export const toGeoPoint = ({ lat, lng }) => ({ type: 'Point', coordinates: [lng, lat] });

export const Stop = mongoose.model('Stop', stopSchema);
