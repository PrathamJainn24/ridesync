// Repeating rides: turning templates into real Ride posts.
//
// A job runs once when the server starts and then every hour. For each
// active template it makes sure a ride exists for every matching day in the
// next 7 days. It is IDEMPOTENT: running it again (or twice at once) never
// creates a second ride for the same template and day, because
//   1. each ride is written with an upsert on (template, occurrenceDate), and
//   2. a unique index on those two fields refuses any duplicate anyway.
import cron from 'node-cron';
import { Ride } from '../models/Ride.js';
import { Booking } from '../models/Booking.js';
import { RecurringRide } from '../models/RecurringRide.js';
import { closeBookings } from './rideClosing.service.js';
import { indiaDate, addDays, weekday, indiaDateTime } from '../utils/indiaDates.js';
import { GENERATE_DAYS_AHEAD } from '../config/constants.js';

// The India dates (from `today`, for the next 7 days) that this template
// should have a ride on: inside its start and end dates, on one of its days.
export function datesToGenerate(template, today = indiaDate()) {
  const dates = [];
  for (let i = 0; i < GENERATE_DAYS_AHEAD; i++) {
    const date = addDays(today, i);
    // "YYYY-MM-DD" strings compare correctly as text.
    if (date < template.startDate || date > template.endDate) continue;
    if (!template.daysOfWeek.includes(weekday(date))) continue;
    dates.push(date);
  }
  return dates;
}

// The fields of one generated ride. It reuses the template's stored route
// and fare, so no OSRM call is needed, and it inherits women-only.
function rideFields(t, departureTime) {
  return {
    driver: t.driver,
    origin: t.origin,
    destination: t.destination,
    path: t.path,
    bbox: t.bbox,
    destinationArea: t.destinationArea,
    destinationType: t.destinationType,
    note: t.note,
    departureTime,
    seatsTotal: t.seatsTotal,
    seatsAvailable: t.seatsTotal,
    pricePerSeat: t.pricePerSeat,
    womenOnly: t.womenOnly,
    status: 'scheduled',
    vehicleType: t.vehicleType,
    fuelType: t.fuelType,
    mileageKmpl: t.mileageKmpl,
    pricing: t.pricing,
  };
}

// Creates any missing rides for one template. Returns how many were created.
export async function generateForTemplate(template, now = new Date()) {
  if (template.status !== 'active') return 0; // paused or stopped: nothing new
  const t = template.toObject ? template.toObject() : template;
  let created = 0;

  for (const date of datesToGenerate(t, indiaDate(now))) {
    const departureTime = indiaDateTime(date, t.timeOfDay);
    if (departureTime <= now) continue; // e.g. today's 8:30 has already gone

    try {
      // Upsert: "find the ride for this template and day; if there isn't
      // one, insert it". $setOnInsert only writes when inserting, so an
      // existing ride (maybe with bookings) is never touched.
      const result = await Ride.updateOne(
        { template: t._id, occurrenceDate: date },
        { $setOnInsert: rideFields(t, departureTime) },
        { upsert: true }
      );
      if (result.upsertedCount) created++;
    } catch (err) {
      // 11000: another run created this exact ride a moment ago. That's fine.
      if (err.code !== 11000) throw err;
    }
  }
  return created;
}

// Every live template (active, end date not passed).
export async function generateAll(now = new Date()) {
  const templates = await RecurringRide.find({ status: 'active', endDate: { $gte: indiaDate(now) } });
  let created = 0;
  for (const t of templates) created += await generateForTemplate(t, now);
  return { templates: templates.length, created };
}

// Stops a template. Its future rides are cancelled, EXCEPT those that have
// an accepted booking: those riders were promised a seat, so the ride stays
// and the driver can still cancel it on its own (which tells the riders).
// Pending requests on the cancelled rides are cancelled and their riders told.
export async function cancelFutureRides(template, now = new Date()) {
  const future = await Ride.find({ template: template._id, status: 'scheduled', departureTime: { $gt: now } });
  let cancelled = 0;
  const kept = [];
  for (const ride of future) {
    if (await Booking.exists({ ride: ride._id, status: 'accepted' })) {
      kept.push(ride._id);
      continue;
    }
    // Only cancel it if it's still scheduled (it could have just started).
    const updated = await Ride.findOneAndUpdate(
      { _id: ride._id, status: 'scheduled' },
      { $set: { status: 'cancelled', cancelledAt: new Date() } },
      { new: true }
    );
    if (updated) {
      await closeBookings(updated, 'template');
      cancelled++;
    }
  }
  return { cancelled, kept };
}

// The job: once now, then at minute 0 of every hour, India time.
export function startRecurringJob() {
  const run = async () => {
    try {
      const { templates, created } = await generateAll();
      if (created) console.log(`Repeating rides: created ${created} ride(s) from ${templates} template(s)`);
    } catch (err) {
      console.error('Repeating rides job failed:', err.message);
    }
  };
  run();
  // noOverlap: if a run is still going when the next is due, skip it.
  return cron.schedule('0 * * * *', run, { timezone: 'Asia/Kolkata', name: 'repeating-rides', noOverlap: true });
}
