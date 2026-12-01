import { Notification } from '../models/Notification.js';
import { ApiError } from '../utils/ApiError.js';

const RECENT = 20;

// GET /api/notifications: the latest 20 and the total unread count.
export async function listNotifications(req, res) {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(RECENT),
    Notification.countDocuments({ user: req.user._id, read: false }),
  ]);
  res.json({ ok: true, notifications, unreadCount });
}

// PATCH /api/notifications/read-all
export async function markAllRead(req, res) {
  await Notification.updateMany({ user: req.user._id, read: false }, { $set: { read: true } });
  res.json({ ok: true, unreadCount: 0 });
}

// PATCH /api/notifications/:id/read (when it's clicked).
// The user is part of the filter, so nobody can touch someone else's.
export async function markOneRead(req, res) {
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, { $set: { read: true } }, { new: true });
  if (!n) throw new ApiError(404, 'Notification not found');
  const unreadCount = await Notification.countDocuments({ user: req.user._id, read: false });
  res.json({ ok: true, notification: n, unreadCount });
}
