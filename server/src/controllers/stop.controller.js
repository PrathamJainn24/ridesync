import { Stop, toGeoPoint, NAME_COLLATION } from '../models/Stop.js';
import { ApiError } from '../utils/ApiError.js';
import { haversineKm } from '../utils/geo.js';
import { SERVICE_AREA, MANIPAL_CENTRE, NEARBY_STOP_RADIUS_M, MAX_NEW_STOPS_PER_DAY } from '../config/constants.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- duplicate names ----------
// Names must be unique (ignoring case) among VISIBLE stops; the database
// enforces this with a partial unique index (see models/Stop.js).

// The visible stop already using this name, if any (optionally not this one).
function findVisibleByName(name, exceptId) {
  const filter = { name, approved: true };
  if (exceptId) filter._id = { $ne: exceptId };
  return Stop.findOne(filter).collation(NAME_COLLATION);
}

// 409 naming the existing stop. details puts the message under the Name field.
function nameTaken(existingName) {
  const message = `A place called "${existingName}" already exists`;
  return new ApiError(409, message, [{ location: 'body', path: 'name', message }]);
}

// Runs a save; if the unique index rejects it (code 11000, e.g. two people
// saving the same name at the same moment), replace MongoDB's raw error with
// our message.
async function saveWithNameCheck(name, save) {
  try {
    return await save();
  } catch (err) {
    if (err.code !== 11000) throw err;
    const existing = await findVisibleByName(name);
    throw nameTaken(existing?.name ?? name);
  }
}

// GET /api/stops: visible stops for the picker (any logged-in user).
// It also sends the service area, so the client's map is limited to the
// same box the validator checks (one box, defined once, on the server).
export async function listStops(req, res) {
  const stops = await Stop.find({ approved: true }).sort({ area: 1, name: 1 });
  res.json({ ok: true, stops, serviceArea: SERVICE_AREA, centre: MANIPAL_CENTRE });
}

// GET /api/stops/all: every stop including hidden ones, with who added it (admin).
export async function listAllStops(req, res) {
  const stops = await Stop.find().sort({ area: 1, name: 1 }).populate('createdBy', 'name email');
  res.json({ ok: true, stops });
}

// Visible stops within NEARBY_STOP_RADIUS_M of a point, nearest first.
// $near uses the 2dsphere index and already sorts by distance. It doesn't
// return the distance itself, so we work it out for the "40 m away" message.
async function findNearbyStops(point) {
  const stops = await Stop.find({
    approved: true, // a stop an admin hid shouldn't be offered as "did you mean"
    location: { $near: { $geometry: point, $maxDistance: NEARBY_STOP_RADIUS_M } },
  }).limit(3);
  return stops.map((s) => ({
    ...s.toJSON(),
    distanceM: Math.round(haversineKm(point.coordinates, s.location.coordinates) * 1000),
  }));
}

// POST /api/stops: any logged-in student adds a stop, usable immediately.
export async function createStop(req, res) {
  const { lat, lng, ignoreNearby, ...fields } = req.body;
  const location = toGeoPoint({ lat, lng });

  // 1. Daily limit (admins are exempt; they may be adding stops in bulk).
  // Counts this user's stops from the last 24 hours. Two requests at the same
  // instant could both pass the count and make it 11; that's acceptable for
  // a spam guard (unlike seats, where we must be exact).
  if (req.user.role !== 'admin') {
    const recent = await Stop.countDocuments({
      createdBy: req.user._id,
      createdAt: { $gte: new Date(Date.now() - DAY_MS) },
    });
    if (recent >= MAX_NEW_STOPS_PER_DAY) {
      throw new ApiError(429, `You can add up to ${MAX_NEW_STOPS_PER_DAY} places a day. Try again tomorrow.`);
    }
  }

  // 2. Duplicate check: if a stop already exists close by, send it back so the
  // client can ask "Did you mean X?". 409 = conflicts with existing data.
  // The client repeats the request with ignoreNearby: true to create it anyway.
  if (!ignoreNearby) {
    const nearby = await findNearbyStops(location);
    if (nearby.length > 0) {
      throw new ApiError(409, `There is already a stop ${nearby[0].distanceM} m away: ${nearby[0].name}`, {
        code: 'NEARBY_STOP',
        stops: nearby,
      });
    }
  }

  // 3. Create it, visible straight away. A name already used by a visible
  // stop (any case) is rejected by the unique index -> "A place called X
  // already exists". A hidden stop with the same name doesn't block it.
  const stop = await saveWithNameCheck(fields.name, () =>
    Stop.create({ ...fields, location, approved: true, createdBy: req.user._id })
  );
  res.status(201).json({ ok: true, stop });
}

// PATCH /api/stops/:id: admin edits any field. { approved: false } hides a
// stop and { approved: true } shows it again.
export async function updateStop(req, res) {
  const { lat, lng, ...fields } = req.body;
  const update = { ...fields };
  if (lat !== undefined) update.location = toGeoPoint({ lat, lng });

  const current = await Stop.findById(req.params.id);
  if (!current) throw new ApiError(404, 'Stop not found');

  // What the stop will look like after this edit.
  const finalName = fields.name ?? current.name;
  const willBeVisible = fields.approved ?? current.approved;

  // While a stop was hidden, someone may have created a visible stop with
  // the same name. Check before saving, so the admin gets a clear reason
  // rather than a raw duplicate-key error.
  if (willBeVisible) {
    const clash = await findVisibleByName(finalName, current._id);
    if (clash) {
      const showing = fields.approved === true && !current.approved;
      if (showing) {
        throw new ApiError(
          409,
          `Can't show "${current.name}": a visible place called "${clash.name}" already exists. ` +
            'Rename this one, or hide the other, first.'
        );
      }
      throw nameTaken(clash.name);
    }
  }

  const stop = await saveWithNameCheck(finalName, () =>
    Stop.findByIdAndUpdate(current._id, { $set: update }, { new: true, runValidators: true })
  );
  res.json({ ok: true, stop });
}

// DELETE /api/stops/:id: admin removes a stop for good.
// Safe even if rides started or ended there: a ride stores its own copy of
// each place's label and coordinates, so it never points at a stop.
export async function deleteStop(req, res) {
  const stop = await Stop.findByIdAndDelete(req.params.id);
  if (!stop) throw new ApiError(404, 'Stop not found');
  res.json({ ok: true });
}
