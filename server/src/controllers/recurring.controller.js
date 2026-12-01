import { RecurringRide } from '../models/RecurringRide.js';
import { Ride } from '../models/Ride.js';
import { Booking } from '../models/Booking.js';
import { ApiError } from '../utils/ApiError.js';
import { buildRideFields } from '../services/ridePost.service.js';
import { generateForTemplate, cancelFutureRides } from '../services/recurring.service.js';
import { indiaDate, indiaTimeOfDay } from '../utils/indiaDates.js';
import { MAX_ACTIVE_TEMPLATES } from '../config/constants.js';

// "Active" for the limit: not stopped, and not past its end date.
const liveFilter = (userId) => ({ driver: userId, status: { $in: ['active', 'paused'] }, endDate: { $gte: indiaDate() } });

// POST /api/recurring: create a repeating ride (a template), then create its
// rides for the next 7 days straight away.
export async function createTemplate(req, res) {
  if ((await RecurringRide.countDocuments(liveFilter(req.user._id))) >= MAX_ACTIVE_TEMPLATES) {
    throw new ApiError(409, `You can have at most ${MAX_ACTIVE_TEMPLATES} repeating rides. Stop one first.`);
  }

  // The same rules as a one-off post: women-only, route, fare and the 120% cap.
  // OSRM is called once here; every generated ride reuses this route.
  const fields = await buildRideFields(req.user, req.body);
  const { departureTime, repeat } = req.body;

  const template = await RecurringRide.create({
    ...fields,
    timeOfDay: indiaTimeOfDay(departureTime), // e.g. "08:30" India time
    daysOfWeek: [...repeat.days].sort(),
    startDate: indiaDate(departureTime),
    endDate: repeat.until,
  });

  const created = await generateForTemplate(template);
  res.status(201).json({ ok: true, template, created });
}

// GET /api/recurring: my templates.
export async function listTemplates(req, res) {
  const templates = await RecurringRide.find({ driver: req.user._id }).select('-path -bbox').sort({ createdAt: -1 });
  res.json({ ok: true, templates });
}

async function loadOwn(id, user) {
  const template = await RecurringRide.findOne({ _id: id, driver: user._id }).select('-path -bbox');
  if (!template) throw new ApiError(404, 'Repeating ride not found'); // also for other people's
  return template;
}

// GET /api/recurring/:id: the template and its upcoming rides.
export async function getTemplate(req, res) {
  const template = await loadOwn(req.params.id, req.user);
  const rides = await Ride.find({ template: template._id, departureTime: { $gt: new Date() } })
    .sort({ departureTime: 1 })
    .select('departureTime status seatsAvailable seatsTotal occurrenceDate');
  // How many accepted bookings each upcoming ride has.
  const counts = await Booking.aggregate([
    { $match: { ride: { $in: rides.map((r) => r._id) }, status: 'accepted' } },
    { $group: { _id: '$ride', n: { $sum: 1 } } },
  ]);
  const accepted = Object.fromEntries(counts.map((c) => [c._id.toString(), c.n]));
  res.json({
    ok: true,
    template,
    rides: rides.map((r) => ({ ...r.toJSON(), acceptedBookings: accepted[r._id.toString()] ?? 0 })),
  });
}

// Changes status with one atomic update that also checks the current status.
async function setStatus(req, from, to, extra = {}) {
  const template = await RecurringRide.findOneAndUpdate(
    { _id: req.params.id, driver: req.user._id, status: { $in: from } },
    { $set: { status: to, ...extra } },
    { new: true }
  ).select('-path -bbox');
  if (!template) {
    const own = await RecurringRide.exists({ _id: req.params.id, driver: req.user._id });
    throw own ? new ApiError(409, `This repeating ride can't be changed to ${to} now`) : new ApiError(404, 'Repeating ride not found');
  }
  return template;
}

// PATCH /api/recurring/:id/pause: no new rides; rides already posted stay.
export async function pauseTemplate(req, res) {
  res.json({ ok: true, template: await setStatus(req, ['active'], 'paused') });
}

// PATCH /api/recurring/:id/resume: start generating again (straight away).
export async function resumeTemplate(req, res) {
  const template = await setStatus(req, ['paused'], 'active');
  const created = await generateForTemplate(await RecurringRide.findById(template._id));
  res.json({ ok: true, template, created });
}

// PATCH /api/recurring/:id/stop: for good. Future rides without accepted
// bookings are cancelled; ones with accepted bookings are kept (see the service).
export async function stopTemplate(req, res) {
  const template = await setStatus(req, ['active', 'paused'], 'stopped', { stoppedAt: new Date() });
  const { cancelled, kept } = await cancelFutureRides(template);
  res.json({ ok: true, template, cancelled, kept });
}
