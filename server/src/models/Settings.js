import mongoose from 'mongoose';
import { DEFAULT_MATCH_RADIUS_M } from '../config/constants.js';

// App-wide settings that an admin can change without redeploying.
// There is only ever one document, with key "global".
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    // Rupees per litre. The defaults are placeholders: an admin should set real prices.
    petrolPrice: { type: Number, required: true, min: 1 },
    dieselPrice: { type: Number, required: true, min: 1 },
    // Matching radius in metres (used by Phase 3 search): a rider's pickup or
    // drop point matches a ride if it is this close to a stop on its route.
    // The default also fills in this field for settings saved before it existed.
    matchRadiusM: { type: Number, default: DEFAULT_MATCH_RADIUS_M, min: 100, max: 2000 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

const DEFAULTS = { petrolPrice: 103, dieselPrice: 89, matchRadiusM: DEFAULT_MATCH_RADIUS_M };

// Returns the settings document, creating it with defaults the first time.
// $setOnInsert only applies when upsert creates a new document, so existing
// prices are never overwritten.
settingsSchema.statics.getGlobal = function () {
  return this.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: DEFAULTS },
    { upsert: true, new: true }
  );
};

export const Settings = mongoose.model('Settings', settingsSchema);
