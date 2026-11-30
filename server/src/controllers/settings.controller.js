import { Settings } from '../models/Settings.js';
import { VEHICLES } from '../config/constants.js';

// GET /api/settings: fuel prices and vehicle defaults, for the ride form.
export async function getSettings(req, res) {
  const settings = await Settings.getGlobal();
  res.json({ ok: true, settings, vehicles: VEHICLES });
}

// PATCH /api/settings (admin)
export async function updateSettings(req, res) {
  await Settings.getGlobal(); // make sure the document exists
  const settings = await Settings.findOneAndUpdate(
    { key: 'global' },
    { $set: { ...req.body, updatedBy: req.user._id } },
    { new: true, runValidators: true }
  );
  res.json({ ok: true, settings, vehicles: VEHICLES });
}
