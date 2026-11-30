import { User } from '../models/User.js';

// PATCH /api/users/me   body: { name?, emergencyContact? }
// Uses req.user._id from the login cookie, never an id from the request,
// so a user can only ever edit their own profile.
export async function updateMe(req, res) {
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: req.body }, // only name / emergencyContact can be here (strict Zod schema)
    { new: true, runValidators: true }
  );
  res.json({ ok: true, user });
}
