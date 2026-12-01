import mongoose from 'mongoose';

// Who to email if the user presses SOS (Phase 7). Only the user themselves
// can see this; it is never shown to other riders or drivers.
const emergencyContactSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, required: true },
    email: { type: String, trim: true, lowercase: true, required: true },
  },
  { _id: false } // a plain embedded object, it doesn't need its own id
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // unique creates a DB index, so two accounts can never share an email,
    // even if two registrations arrive at the same moment.
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },

    // select: false means normal queries never load these fields. Code that
    // needs them must ask explicitly, e.g. .select('+passwordHash').
    // This stops secrets from leaking into API responses by accident.
    passwordHash: { type: String, required: true, select: false },

    // Set at registration and not editable afterwards, because women-only
    // rides (Phase 6) depend on it.
    gender: { type: String, enum: ['female', 'male', 'other'], required: true },

    emergencyContact: { type: emergencyContactSchema, default: undefined },

    role: { type: String, enum: ['user', 'admin'], default: 'user' },

    // false until the user clicks the link in their verification email.
    verified: { type: Boolean, default: false },
    // We store only a SHA-256 hash of the token (see utils/tokens.js).
    verificationTokenHash: { type: String, select: false, index: true, sparse: true },
    verificationTokenExpires: { type: Date, select: false },

    // Kept up to date atomically whenever someone rates this user
    // (see services/rating.service.js). ratingTotal is the sum of all
    // scores, so the average is simply total / count.
    ratingAvg: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    ratingTotal: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true, // adds createdAt and updatedAt
    toJSON: {
      versionKey: false,
      // A second safety net: even if a secret field was loaded, strip it
      // whenever a user is converted to JSON for a response.
      transform(doc, ret) {
        delete ret.passwordHash;
        delete ret.verificationTokenHash;
        delete ret.verificationTokenExpires;
        return ret;
      },
    },
  }
);

export const User = mongoose.model('User', userSchema);
