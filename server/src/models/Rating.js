import mongoose from 'mongoose';

export const RATING_COMMENT_MAX = 200;
export const RATING_WINDOW_DAYS = 7;

// One person's rating of another after a completed ride: riders rate the
// driver, and the driver rates each rider. No edits: there is no update route.
const ratingSchema = new mongoose.Schema(
  {
    ride: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', required: true },
    rater: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rated: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    raterRole: { type: String, enum: ['driver', 'rider'], required: true },
    score: { type: Number, required: true, min: 1, max: 5 },
    // Plain text, phone numbers masked. Only the rated person ever sees it.
    comment: { type: String, trim: true, maxlength: RATING_COMMENT_MAX, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: { versionKey: false } }
);

// One rating per (ride, rater, rated person). The database refuses a second
// one, even if two are sent at the same moment.
ratingSchema.index({ ride: 1, rater: 1, rated: 1 }, { unique: true });
ratingSchema.index({ rated: 1, createdAt: -1 }); // "ratings about you" on the profile

export const Rating = mongoose.model('Rating', ratingSchema);
