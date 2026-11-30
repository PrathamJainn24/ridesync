// Booking rules, seat accounting and the concurrency case.
// Run with `npm test` while the dev server is running.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, makeUser, call, inDays, cleanup, PLACES, postRide, pointOnRoute } from './helpers.js';

let driver, rider, rider2, stranger;

before(async () => {
  await connect();
  driver = await makeUser('book-driver');
  rider = await makeUser('book-rider');
  rider2 = await makeUser('book-rider2');
  stranger = await makeUser('book-stranger');
});
after(() => cleanup());

const request = (who, ride, pickup, drop, seats = 1) => call(who, 'POST', '/bookings', { ride: ride._id, pickup, drop, seats });
const seatsLeft = async (ride) => (await call(driver, 'GET', `/rides/${ride._id}`)).data.ride.seatsAvailable;

describe('requesting', () => {
  let ride, mid;
  before(async () => {
    ride = await postRide(driver, { seatsTotal: 2, pricePerSeat: 20, departureTime: inDays(2) });
    mid = await pointOnRoute(driver, ride._id, 0.5);
  });

  test('the ride page check reports the segment and fare before requesting', async () => {
    const r = await call(rider, 'POST', `/rides/${ride._id}/match`, { pickup: PLACES.mit, drop: mid, seats: 1 });
    assert.equal(r.data.trip.matched, true);
    assert.ok(r.data.trip.fare.farePerSeat <= 20);
  });

  test('defaults (the ride’s own start and end) cost the full price', async () => {
    const r = await call(rider2, 'POST', `/rides/${ride._id}/match`, { pickup: PLACES.mit, drop: PLACES.malpe });
    assert.equal(r.data.trip.fare.farePerSeat, 20);
  });

  test('a rider requests a seat for part of the route', async () => {
    const r = await request(rider, ride, PLACES.mit, mid);
    assert.equal(r.status, 201, r.data?.message);
    const b = r.data.booking;
    assert.equal(b.status, 'pending');
    assert.ok(b.distanceKm > 0 && b.distanceKm < ride.pricing.distanceKm);
    assert.ok(b.fare <= 20);
    assert.equal(await seatsLeft(ride), 2, 'requesting does not take seats yet');
  });

  test('a second active request on the same ride -> 409', async () => {
    assert.equal((await request(rider, ride, PLACES.mit, mid)).status, 409);
  });

  test("you can't book your own ride", async () => {
    assert.equal((await request(driver, ride, PLACES.mit, mid)).status, 400);
  });

  test('the server re-checks the match: wrong direction or too far -> 400', async () => {
    const back = await request(rider2, ride, mid, PLACES.mit);
    assert.equal(back.status, 400);
    assert.equal(back.data.details.code, 'wrong_direction');
    const far = await request(rider2, ride, PLACES.mit, PLACES.airport);
    assert.equal(far.status, 400);
    assert.equal(far.data.details.code, 'drop_too_far');
  });

  test('more seats than are free -> 409', async () => {
    assert.equal((await request(rider2, ride, PLACES.mit, mid, 3)).status, 409);
  });
});

describe('accept, decline, cancel', () => {
  let ride, mid;
  before(async () => {
    ride = await postRide(driver, { seatsTotal: 3, departureTime: inDays(3) });
    mid = await pointOnRoute(driver, ride._id, 0.6);
  });

  test('only the driver can accept; strangers get 404', async () => {
    const b = (await request(rider, ride, PLACES.mit, mid, 2)).data.booking;
    assert.equal((await call(rider, 'PATCH', `/bookings/${b._id}/accept`)).status, 403);
    assert.equal((await call(stranger, 'PATCH', `/bookings/${b._id}/accept`)).status, 404);

    const r = await call(driver, 'PATCH', `/bookings/${b._id}/accept`);
    assert.equal(r.status, 200);
    assert.equal(r.data.booking.status, 'accepted');
    assert.equal(await seatsLeft(ride), 1, 'accepting 2 seats takes 2 seats');
    assert.equal((await call(driver, 'PATCH', `/bookings/${b._id}/accept`)).status, 409, 'not twice');
  });

  test('cancelling an accepted booking returns its seats (once)', async () => {
    const [b] = (await call(rider, 'GET', '/bookings/mine')).data.bookings.filter((x) => x.ride._id === ride._id);
    const r = await call(rider, 'PATCH', `/bookings/${b._id}/cancel`);
    assert.equal(r.status, 200);
    assert.equal(r.data.booking.cancelledBy, 'rider');
    assert.equal(await seatsLeft(ride), 3);
    assert.equal((await call(rider, 'PATCH', `/bookings/${b._id}/cancel`)).status, 409);
    assert.equal(await seatsLeft(ride), 3, 'seats were not returned twice');
  });

  test('after a cancel, the rider may request again', async () => {
    assert.equal((await request(rider, ride, PLACES.mit, mid)).status, 201);
  });

  test('the driver can decline; the rider can then request again', async () => {
    const b = (await request(rider2, ride, PLACES.mit, mid)).data.booking;
    const incoming = await call(driver, 'GET', '/bookings/incoming?status=pending');
    const seen = incoming.data.bookings.find((x) => x._id === b._id);
    assert.equal(seen.rider.name, 'QA book-rider2');
    assert.equal(seen.rider.email, undefined, 'no email exposed');

    assert.equal((await call(driver, 'PATCH', `/bookings/${b._id}/decline`)).data.booking.status, 'declined');
    assert.equal((await call(driver, 'PATCH', `/bookings/${b._id}/decline`)).status, 409);
    assert.equal((await request(rider2, ride, PLACES.mit, mid)).status, 201);
  });

  test('the driver can cancel an accepted booking too', async () => {
    const pending = (await call(driver, 'GET', '/bookings/incoming?status=pending')).data.bookings.filter((x) => x.ride._id === ride._id);
    const b = pending[0];
    await call(driver, 'PATCH', `/bookings/${b._id}/accept`);
    const r = await call(driver, 'PATCH', `/bookings/${b._id}/cancel`);
    assert.equal(r.data.booking.cancelledBy, 'driver');
    assert.equal(await seatsLeft(ride), 3);
  });

  test('cancelling the ride cancels its bookings', async () => {
    assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/cancel`)).status, 200);
    const mine = (await call(rider2, 'GET', '/bookings/mine')).data.bookings.filter((x) => x.ride._id === ride._id);
    assert.ok(mine.every((b) => b.status !== 'pending' && b.status !== 'accepted'));
    assert.equal((await request(stranger, ride, PLACES.mit, mid)).status, 409, 'no new requests');
  });
});

describe('concurrency: the last seat', () => {
  test('two accepts for the last seat at the same moment: exactly one succeeds', async () => {
    // Repeat a few times: a race that only shows up sometimes is still a bug.
    for (let round = 0; round < 3; round++) {
      const ride = await postRide(driver, { seatsTotal: 1, departureTime: inDays(4 + round / 10) });
      const a = (await request(rider, ride, PLACES.mit, PLACES.malpe)).data.booking;
      const b = (await request(rider2, ride, PLACES.mit, PLACES.malpe)).data.booking;

      // Both requests are sent before either answer comes back.
      const results = await Promise.all([
        call(driver, 'PATCH', `/bookings/${a._id}/accept`),
        call(driver, 'PATCH', `/bookings/${b._id}/accept`),
      ]);
      const statuses = results.map((r) => r.status).sort();
      assert.deepEqual(statuses, [200, 409], `round ${round}: ${statuses}`);
      assert.equal(await seatsLeft(ride), 0, 'never below zero');

      const onRide = (await call(driver, 'GET', '/bookings/incoming')).data.bookings.filter((x) => x.ride._id === ride._id);
      assert.equal(onRide.filter((x) => x.status === 'accepted').length, 1);
      assert.equal(onRide.filter((x) => x.status === 'pending').length, 1, 'the loser stays pending');
    }
  });

  test('the same request accepted twice at once only takes seats once', async () => {
    const ride = await postRide(driver, { seatsTotal: 2, departureTime: inDays(5) });
    const a = (await request(rider, ride, PLACES.mit, PLACES.malpe)).data.booking;
    const results = await Promise.all([1, 2].map(() => call(driver, 'PATCH', `/bookings/${a._id}/accept`)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await seatsLeft(ride), 1);
  });

  test('two requests from one rider at the same moment: only one is created', async () => {
    const ride = await postRide(driver, { seatsTotal: 2, departureTime: inDays(5.5) });
    const results = await Promise.all([1, 2].map(() => request(stranger, ride, PLACES.mit, PLACES.malpe)));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  });
});
