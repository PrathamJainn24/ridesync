// Creating notifications: saved in the database (so they survive a refresh
// or the next login) and pushed live to the user's private socket room.
import { Notification } from '../models/Notification.js';
import { emitToUser } from '../socket/index.js';

// "2 Dec 2026, 6:30 pm" in India time, whatever timezone the server runs in.
export const indiaTime = (date) =>
  new Date(date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

// Sends { notification, unreadCount } so the bell's number is always the
// server's count, not a guess made in the browser.
async function push(userId, notification) {
  const unreadCount = await Notification.countDocuments({ user: userId, read: false });
  emitToUser(userId, 'notification:new', { notification, unreadCount });
}

// A notification is a side effect: if saving it fails, the booking or
// message it's about has still happened, so we log the error instead of
// failing the user's request.
export async function notify(userId, { type, text, link }) {
  try {
    const notification = await Notification.create({ user: userId, type, text: text.slice(0, 300), link });
    await push(userId, notification);
  } catch (err) {
    console.error('Could not create notification:', err.message);
  }
}

// Chat messages: one unread notification per chat, updated with the latest
// message, instead of one per message (which would flood the bell).
// upsert: update the existing unread one for this chat, or create it.
export async function notifyMessage(userId, { text, link }) {
  try {
    const now = new Date();
    const notification = await Notification.findOneAndUpdate(
      { user: userId, type: 'message', link, read: false },
      // createdAt moves to now so it jumps back to the top of the list.
      { $set: { text: text.slice(0, 300), createdAt: now, updatedAt: now } },
      // timestamps: false, because we set createdAt ourselves above.
      { upsert: true, new: true, timestamps: false }
    );
    await push(userId, notification);
  } catch (err) {
    console.error('Could not create message notification:', err.message);
  }
}
