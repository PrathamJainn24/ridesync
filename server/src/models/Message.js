import mongoose from 'mongoose';

export const MESSAGE_MAX_LENGTH = 500;

// One chat message on a booking. Each booking has a single chat between the
// ride's driver and the rider. Plain text only: the client renders it as text.
const messageSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: MESSAGE_MAX_LENGTH },
    // When the OTHER person read it (null = unread). Drives the "Seen"
    // receipt for the sender and the unread badges for the recipient.
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: { versionKey: false } }
);

messageSchema.index({ booking: 1, createdAt: 1 }); // history, oldest first
messageSchema.index({ booking: 1, readAt: 1 }); // unread counts

export const Message = mongoose.model('Message', messageSchema);
