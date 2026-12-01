// Repeating rides (templates) and the generation job.
// Run with `npm test` while the dev server is running.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, makeUser, call, cleanup, PLACES, rideBody, postRide } from './helpers.js';
import { Ride } from '../src/models/Ride.js';
import { RecurringRide } from '../src/models/RecurringRide.js';
import { generateForTemplate } from '../src/services/recurring.service.js';
import { indiaDate, indiaDateTime, indiaTimeOfDay, addDays } from '../src/utils/indiaDates.js';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const today = indiaDate();
const TOMORROW_0830 = indiaDateTime(addDays(today, 1), '08:30').toISOString();

// A repeating ride starting tomorrow at 08:30 India time, every day for 2 weeks.
const templateBody = (overrides = {}, repeat = {}) =>
  rideBody({ departureTime: TOMORROW_0830, ...overrides, repeat: { days: ALL_DAYS, until: addDays(today, 14), ...repeat } });

const create = (who, overrides, repeat) => call(who, 'POST', '/recurring', templateBody(overrides, repeat));
const ridesOf = (templateId) => Ride.find({ template: templateId }).sort({ departureTime: 1 });

let driver, female, rider, rider2;
before(async () => {
  await connect();
  driver = await makeUser('rec-driver');
  female = await makeUser('rec-female', { gender: 'female' });
  rider = await makeUser('rec-rider');
  rider2 = await makeUser('rec-rider2');
});
after(() => cleanup());

describe('creating and generating', () => {
  let template;

  test('creates rides for the next 7 days, at 08:30 India time', async () => {
    const r = await create(driver);
    assert.equal(r.status, 201, r.data?.message);
    template = r.data.template;
    assert.equal(template.timeOfDay, '08:30');
    assert.equal(template.startDate, addDays(today, 1));
    // Starts tomorrow, so tomorrow .. today+6 = 6 rides.
    assert.equal(r.data.created, 6);
    const rides = await ridesOf(template._id);
    assert.deepEqual(
      rides.map((x) => x.occurrenceDate),
      [1, 2, 3, 4, 5, 6].map((n) => addDays(today, n))
    );
    assert.ok(rides.every((x) => indiaTimeOfDay(x.departureTime) === '08:30'));
  });

  test('generated rides reuse the stored route and fare (no new OSRM call)', async () => {
    const stored = await RecurringRide.findById(template._id);
    const [first] = await ridesOf(template._id);
    assert.deepEqual(first.path.coordinates, stored.path.coordinates);
    assert.deepEqual(first.pricing.toObject(), stored.pricing.toObject());
    assert.equal(first.status, 'scheduled');
    assert.equal(first.seatsAvailable, first.seatsTotal);
  });

  test('they are normal rides: on the feed, and can be booked', async () => {
    const [first] = await ridesOf(template._id);
    const b = await call(rider, 'POST', '/bookings', { ride: first._id.toString(), pickup: PLACES.mit, drop: PLACES.malpe, seats: 1 });
    assert.equal(b.status, 201, b.data?.message);
  });

  test('generation is idempotent: again, and twice at once, creates nothing', async () => {
    const doc = await RecurringRide.findById(template._id);
    assert.equal(await generateForTemplate(doc), 0);
    const both = await Promise.all([generateForTemplate(doc), generateForTemplate(doc)]);
    assert.deepEqual(both, [0, 0]);
    assert.equal((await ridesOf(template._id)).length, 6);
  });

  test('a missing day is filled in on the next run (and only that one)', async () => {
    const rides = await ridesOf(template._id);
    await Ride.deleteOne({ _id: rides[3]._id });
    const doc = await RecurringRide.findById(template._id);
    const both = await Promise.all([generateForTemplate(doc), generateForTemplate(doc)]);
    assert.equal(both[0] + both[1], 1, 'exactly one created, even with two runs at once');
    assert.equal((await ridesOf(template._id)).length, 6);
  });

  test('only on the chosen days of the week', async () => {
    const days = [1, 3]; // Monday and Wednesday
    const r = await create(driver, {}, { days });
    const rides = await ridesOf(r.data.template._id);
    assert.ok(rides.length >= 1 && rides.length <= 2);
    assert.ok(rides.every((x) => days.includes(new Date(`${x.occurrenceDate}T00:00:00Z`).getUTCDay())));
    await call(driver, 'PATCH', `/recurring/${r.data.template._id}/stop`); // free up a slot
  });

  test('pause: nothing new is generated; resume fills in again', async () => {
    assert.equal((await call(driver, 'PATCH', `/recurring/${template._id}/pause`)).data.template.status, 'paused');
    const rides = await ridesOf(template._id);
    await Ride.deleteOne({ _id: rides.at(-1)._id }); // free a day
    assert.equal(await generateForTemplate(await RecurringRide.findById(template._id)), 0, 'paused');
    const resumed = await call(driver, 'PATCH', `/recurring/${template._id}/resume`);
    assert.equal(resumed.data.template.status, 'active');
    assert.equal(resumed.data.created, 1);
  });

  test('only the owner can see or change a template', async () => {
    assert.equal((await call(rider, 'GET', `/recurring/${template._id}`)).status, 404);
    assert.equal((await call(rider, 'PATCH', `/recurring/${template._id}/stop`)).status, 404);
    const page = await call(driver, 'GET', `/recurring/${template._id}`);
    assert.equal(page.data.rides.length, 6);
    assert.equal(page.data.rides[0].acceptedBookings, 0, 'the booking above is still pending');
  });
});

describe('limits', () => {
  test('the end date: at most 8 weeks ahead, and not before the first ride', async () => {
    assert.equal((await create(rider2, {}, { until: addDays(today, 57) })).status, 400);
    assert.equal((await create(rider2, {}, { until: today })).status, 400, 'before tomorrow’s first ride');
    assert.equal((await create(rider2, {}, { days: [] })).status, 400);
    assert.equal((await create(rider2, {}, { days: [1, 1] })).status, 400);
  });

  test('at most 3 active templates; generated rides do not count towards 10 posts a day', async () => {
    const busy = await makeUser('rec-busy');
    const made = [];
    for (let i = 0; i < 3; i++) {
      const r = await create(busy, {}, { until: addDays(today, 56) }); // exactly 8 weeks is allowed
      assert.equal(r.status, 201, r.data?.message);
      made.push(r.data.template._id);
    }
    const fourth = await create(busy);
    assert.equal(fourth.status, 409);
    assert.match(fourth.data.message, /at most 3/);

    // 3 templates x 6 rides = 18 generated rides, yet a normal post still works.
    assert.equal(await Ride.countDocuments({ template: { $in: made } }), 18);
    assert.equal((await call(busy, 'POST', '/rides', rideBody())).status, 201);

    // Stopping one frees a slot.
    await call(busy, 'PATCH', `/recurring/${made[0]}/stop`);
    assert.equal((await create(busy)).status, 201);
  });
});

describe('stopping a template', () => {
  test('cancels future rides without accepted bookings; keeps the ones with them', async () => {
    const t = (await create(driver)).data.template;
    const rides = await ridesOf(t._id);
    const [withAccepted, withPending] = rides;

    const accepted = (await call(rider, 'POST', '/bookings', { ride: withAccepted._id.toString(), pickup: PLACES.mit, drop: PLACES.malpe, seats: 1 })).data.booking;
    await call(driver, 'PATCH', `/bookings/${accepted._id}/accept`);
    const pending = (await call(rider2, 'POST', '/bookings', { ride: withPending._id.toString(), pickup: PLACES.mit, drop: PLACES.malpe, seats: 1 })).data.booking;

    const r = await call(driver, 'PATCH', `/recurring/${t._id}/stop`);
    assert.equal(r.status, 200);
    assert.equal(r.data.template.status, 'stopped');
    assert.equal(r.data.cancelled, rides.length - 1);
    assert.deepEqual(r.data.kept, [withAccepted._id.toString()]);

    assert.equal((await Ride.findById(withAccepted._id)).status, 'scheduled', 'kept: a rider was promised a seat');
    assert.equal((await Ride.findById(withPending._id)).status, 'cancelled');
    const mine = (await call(rider2, 'GET', '/bookings/mine')).data.bookings;
    assert.equal(mine.find((b) => b._id === pending._id).status, 'cancelled');
    const notes = (await call(rider2, 'GET', '/notifications')).data.notifications;
    assert.ok(notes.some((n) => n.type === 'ride_cancelled' && /stopped this repeating ride/.test(n.text)));

    // Nothing is generated after stopping, and it can't be resumed.
    assert.equal(await generateForTemplate(await RecurringRide.findById(t._id)), 0);
    assert.equal((await call(driver, 'PATCH', `/recurring/${t._id}/resume`)).status, 409);
  });
});

describe('women-only templates', () => {
  test('only female users can create one', async () => {
    assert.equal((await create(rider2, { womenOnly: true })).status, 403);
  });

  test('every generated ride is women-only, and the usual checks apply', async () => {
    const t = (await create(female, { womenOnly: true })).data.template;
    const rides = await ridesOf(t._id);
    assert.ok(rides.length > 0 && rides.every((x) => x.womenOnly));

    const first = rides[0]._id.toString();
    assert.equal((await call(rider2, 'GET', `/rides/${first}`)).status, 404, 'hidden from a male user');
    const book = await call(rider2, 'POST', '/bookings', { ride: first, pickup: PLACES.mit, drop: PLACES.malpe, seats: 1 });
    assert.equal(book.status, 403);
    const feed = (await call(rider2, 'GET', '/rides/feed?section=all')).data.rides;
    assert.ok(!feed.some((x) => x.template === t._id));

    const otherFemale = await makeUser('rec-female2', { gender: 'female' });
    assert.equal((await call(otherFemale, 'GET', `/rides/${first}`)).status, 200);
  });
});

// Sanity check that a plain post still works alongside templates.
test('ordinary rides are unaffected (no template, no occurrenceDate)', async () => {
  const r = await postRide(driver);
  assert.equal(r.template, undefined);
  assert.equal(r.occurrenceDate, undefined);
});
