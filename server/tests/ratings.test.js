// Ratings and the ride summary. Run with `npm test` while the dev server is running.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, makeUser, call, inHours, cleanup, PLACES, postRide } from './helpers.js';
import { Ride } from '../src/models/Ride.js';

const DAY = 24 * 3600 * 1000;
let driver, riderA, riderB, riderC, pendingRider, stranger;
let ride; // completed, with A, B, C accepted and one pending request (cancelled at the end)

const request = (who, r, seats = 1) => call(who, 'POST', '/bookings', { ride: r._id, pickup: PLACES.mit, drop: PLACES.malpe, seats });
const rate = (who, r, rated, score, comment) => call(who, 'POST', '/ratings', { ride: r._id, rated: rated.id, score, comment });
const profile = async (who) => (await call(who, 'GET', '/ratings/received')).data;

// Posts a ride, has the riders request and the driver accept, then starts and ends it.
async function completedRide(riders, seatsTotal = 3) {
  const r = await postRide(driver, { departureTime: inHours(0.25), seatsTotal, pricePerSeat: 20 });
  for (const [who, seats] of riders) {
    const b = (await request(who, r, seats)).data.booking;
    await call(driver, 'PATCH', `/bookings/${b._id}/accept`);
  }
  return r;
}

before(async () => {
  await connect();
  driver = await makeUser('rate-driver');
  riderA = await makeUser('rate-a');
  riderB = await makeUser('rate-b');
  riderC = await makeUser('rate-c');
  pendingRider = await makeUser('rate-pending');
  stranger = await makeUser('rate-stranger');

  ride = await completedRide([
    [riderA, 1],
    [riderB, 1],
    [riderC, 1],
  ]);
  await request(pendingRider, ride); // never accepted
  assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/start`)).status, 200);
  assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/end`)).status, 200);
});
after(() => cleanup());

describe('who can rate whom, and when', () => {
  test('not before the ride is completed', async () => {
    const r = await completedRide([[riderA, 1]]); // accepted, but never started or ended
    const res = await rate(riderA, r, driver, 5);
    assert.equal(res.status, 409);
    assert.match(res.data.message, /once it has been completed/);
  });

  test('completion asks everyone to rate, linking to the form', async () => {
    const link = `/rides/${ride._id}/rate`;
    for (const who of [riderA, driver]) {
      const notes = (await call(who, 'GET', '/notifications')).data.notifications;
      assert.ok(notes.some((n) => n.type === 'ride_completed' && n.link === link), 'got the rating request');
    }
  });

  test('a rider rates the driver; the comment gets phone-number masking', async () => {
    const r = await rate(riderA, ride, driver, 5, '  Great ride, call me on 98765 43210  ');
    assert.equal(r.status, 201, r.data?.message);
    assert.equal(r.data.rating.comment, 'Great ride, call me on [number hidden]');
    assert.deepEqual([r.data.person.ratingCount, r.data.person.ratingAvg], [1, 5]);
  });

  test('one rating per (ride, rater, rated): a second one -> 409', async () => {
    const r = await rate(riderA, ride, driver, 1);
    assert.equal(r.status, 409);
  });

  test('not yourself, not a fellow rider, not if you were not on the ride', async () => {
    assert.equal((await rate(riderA, ride, riderA, 5)).status, 400, 'yourself');
    assert.equal((await rate(riderA, ride, riderB, 5)).status, 403, 'riders do not rate each other');
    assert.equal((await rate(stranger, ride, driver, 1)).status, 403, 'a stranger');
    assert.equal((await rate(pendingRider, ride, driver, 1)).status, 403, 'a request that was never accepted');
    assert.equal((await rate(driver, ride, pendingRider, 1)).status, 403, 'the driver rating a non-accepted rider');
  });

  test('input rules: whole stars 1 to 5, comment up to 200 characters', async () => {
    assert.equal((await rate(riderB, ride, driver, 0)).status, 400);
    assert.equal((await rate(riderB, ride, driver, 6)).status, 400);
    assert.equal((await rate(riderB, ride, driver, 4.5)).status, 400);
    assert.equal((await rate(riderB, ride, driver, 4, 'x'.repeat(201))).status, 400);
  });

  test('the 7-day window', async () => {
    await Ride.updateOne({ _id: ride._id }, { $set: { completedAt: new Date(Date.now() - 8 * DAY) } });
    const late = await rate(driver, ride, riderC, 4);
    assert.equal(late.status, 409);
    assert.match(late.data.message, /7 days/);
    await Ride.updateOne({ _id: ride._id }, { $set: { completedAt: new Date(Date.now() - 6 * DAY) } });
    assert.equal((await rate(driver, ride, riderC, 4, 'On time')).status, 201);
  });
});

describe('average and count', () => {
  test('two ratings at the same moment both count (atomic update)', async () => {
    const [b, c] = await Promise.all([rate(riderB, ride, driver, 3, 'OK'), rate(riderC, ride, driver, 4)]);
    assert.deepEqual([b.status, c.status], [201, 201]);
    // 5 + 3 + 4 = 12 over 3 ratings = 4.0
    const page = await call(stranger, 'GET', `/rides/${ride._id}`);
    assert.deepEqual([page.data.ride.driver.ratingCount, page.data.ride.driver.ratingAvg], [3, 4]);
  });

  test('the driver rates riders; averages are public on their requests', async () => {
    assert.equal((await rate(driver, ride, riderA, 2, 'Was late')).status, 201);
    assert.equal((await rate(driver, ride, riderB, 5)).status, 201);
    const r = await postRide(stranger, { departureTime: inHours(2) });
    await request(riderA, r);
    const incoming = (await call(stranger, 'GET', '/bookings/incoming')).data.bookings;
    const fromA = incoming.find((b) => b.rider._id === riderA.id);
    assert.deepEqual([fromA.rider.ratingCount, fromA.rider.ratingAvg], [1, 2]);
  });
});

describe('comment visibility', () => {
  test('the rated person sees comments on their profile, without who wrote them', async () => {
    const mine = await profile(driver);
    assert.equal(mine.summary.ratingCount, 3);
    assert.deepEqual(mine.ratings.map((r) => r.score).sort(), [3, 4, 5]);
    assert.ok(mine.ratings.some((r) => r.comment === 'Great ride, call me on [number hidden]'));
    assert.ok(mine.ratings.every((r) => r.rater === undefined), 'no rater ids');
  });

  test('nobody else sees them', async () => {
    const a = await profile(riderA);
    assert.deepEqual(a.ratings.map((r) => r.comment), ['Was late'], "rider A sees only what's about them");
    assert.equal((await profile(stranger)).ratings.length, 0);
    const page = JSON.stringify((await call(stranger, 'GET', `/rides/${ride._id}`)).data);
    assert.ok(!page.includes('Great ride') && !page.includes('comment'), 'no comments on ride pages');
    const form = (await call(riderB, 'GET', `/ratings/ride/${ride._id}`)).data;
    assert.equal(form.people.length, 1, 'a rider only ever sees the driver on the form');
    assert.equal(form.people[0].myRating.comment, 'OK', 'and only their own comment');
  });

  test('the rating form: who you can rate and what you gave', async () => {
    const form = (await call(driver, 'GET', `/ratings/ride/${ride._id}`)).data;
    assert.equal(form.people.length, 3, 'the three accepted riders, not the pending one');
    assert.ok(form.people.every((p) => p.myRating));
    assert.equal((await call(stranger, 'GET', `/ratings/ride/${ride._id}`)).status, 404);
  });
});

describe('ride summary', () => {
  let summaryRide;
  before(async () => {
    summaryRide = await completedRide([
      [riderA, 1],
      [riderB, 2],
    ]);
    await call(driver, 'PATCH', `/rides/${summaryRide._id}/start`);
  });

  test('only once completed', async () => {
    assert.equal((await call(driver, 'GET', `/rides/${summaryRide._id}/summary`)).status, 409);
    await call(driver, 'PATCH', `/rides/${summaryRide._id}/end`);
  });

  test('the owner sees the numbers and how much of the fuel they covered', async () => {
    const r = await call(driver, 'GET', `/rides/${summaryRide._id}/summary`);
    assert.equal(r.status, 200);
    const s = r.data.summary;
    const db = await Ride.findById(summaryRide._id);
    assert.equal(s.distanceKm, db.pricing.distanceKm);
    assert.equal(s.fuelPricePerLitre, db.pricing.fuelPricePerLitre, 'the price when it was posted');
    assert.equal(s.fuelCost, Math.round((db.pricing.distanceKm * db.pricing.fuelPricePerLitre) / db.mileageKmpl));
    assert.equal(s.seatsTaken, 3);
    assert.equal(s.peopleSharing, 4, '3 seats + the driver');
    assert.equal(s.totalFares, s.fares.reduce((sum, f) => sum + f.fare, 0));
    assert.equal(s.driverShare, s.fuelCost - s.totalFares);
    assert.deepEqual(s.fares.map((f) => f.name).sort(), ['QA rate-a', 'QA rate-b']);
    assert.equal(s.fares.find((f) => f.name === 'QA rate-b').fare, 2 * 20, '2 seats x Rs 20 for the full route');
  });

  test('a rider sees their own fare by name, others anonymously, and no driver share', async () => {
    const s = (await call(riderA, 'GET', `/rides/${summaryRide._id}/summary`)).data.summary;
    assert.deepEqual(s.fares.map((f) => f.name).sort(), ['Another rider', 'You']);
    assert.equal(s.driverShare, undefined);
  });

  test('strangers and non-accepted riders cannot see it', async () => {
    assert.equal((await call(stranger, 'GET', `/rides/${summaryRide._id}/summary`)).status, 404);
    assert.equal((await call(pendingRider, 'GET', `/rides/${ride._id}/summary`)).status, 404);
  });
});
