// Ride lifecycle (start/end) and live tracking over Socket.io.
// Run with `npm test` while the dev server is running.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  connect,
  makeUser,
  call,
  inDays,
  inHours,
  cleanup,
  PLACES,
  postRide,
  connectSocket,
  nextEvent,
  collectEvents,
  emitWithAck,
  sleep,
  setDeparture,
} from './helpers.js';

const HOUR = 3600 * 1000;
const GAP = 2100; // the server accepts one location update per user every 2 s

let driver, rider, pendingRider, stranger;
const sockets = [];
async function socketFor(who) {
  const s = await connectSocket(who);
  sockets.push(s);
  return s;
}

before(async () => {
  await connect();
  driver = await makeUser('trk-driver');
  rider = await makeUser('trk-rider');
  pendingRider = await makeUser('trk-pending');
  stranger = await makeUser('trk-stranger');
});
after(async () => {
  sockets.forEach((s) => s.close());
  await cleanup();
});

const requestSeat = (who, ride) =>
  call(who, 'POST', '/bookings', { ride: ride._id, pickup: PLACES.mit, drop: PLACES.malpe, seats: 1 });

// A point `metres` north of a place.
const northOf = (p, metres) => ({ lat: p.lat + metres / 111195, lng: p.lng });

describe('start and end: time window and rules', () => {
  test('too early (more than 30 minutes before departure) -> 409', async () => {
    const ride = await postRide(driver, { departureTime: inDays(2) });
    const r = await call(driver, 'PATCH', `/rides/${ride._id}/start`);
    assert.equal(r.status, 409);
    assert.match(r.data.message, /Too early/);
  });

  test('more than 6 hours after departure -> 409; 5 hours after is fine', async () => {
    const ride = await postRide(driver, { departureTime: inHours(1) });
    await setDeparture(ride._id, new Date(Date.now() - 7 * HOUR));
    const late = await call(driver, 'PATCH', `/rides/${ride._id}/start`);
    assert.equal(late.status, 409);
    assert.match(late.data.message, /6 hours/);

    await setDeparture(ride._id, new Date(Date.now() - 5 * HOUR));
    assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/start`)).status, 200);
    await call(driver, 'PATCH', `/rides/${ride._id}/end`); // tidy up
  });

  test('only the owner; only once; end only while active', async () => {
    const ride = await postRide(driver, { departureTime: inHours(0.25) });
    assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/end`)).status, 409, 'not started yet');
    assert.equal((await call(stranger, 'PATCH', `/rides/${ride._id}/start`)).status, 404, 'not the owner');
    const r = await call(driver, 'PATCH', `/rides/${ride._id}/start`);
    assert.equal(r.data.ride.status, 'active');
    assert.ok(r.data.ride.startedAt);
    assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/start`)).status, 409, 'already active');
    assert.equal((await call(stranger, 'PATCH', `/rides/${ride._id}/end`)).status, 404);
    const end = await call(driver, 'PATCH', `/rides/${ride._id}/end`);
    assert.equal(end.data.ride.status, 'completed');
    assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/end`)).status, 409, 'already completed');
  });
});

describe('live tracking', () => {
  let ride, acceptedBooking, pendingBooking, scheduledRide;
  let driverSocket, riderSocket, pendingSocket, strangerSocket;

  before(async () => {
    ride = await postRide(driver, { departureTime: inHours(0.25), seatsTotal: 2 });
    scheduledRide = await postRide(driver, { departureTime: inDays(3) });
    acceptedBooking = (await requestSeat(rider, ride)).data.booking;
    pendingBooking = (await requestSeat(pendingRider, ride)).data.booking;
    await call(driver, 'PATCH', `/bookings/${acceptedBooking._id}/accept`);
    [driverSocket, riderSocket, pendingSocket, strangerSocket] = await Promise.all(
      [driver, rider, pendingRider, stranger].map(socketFor)
    );
  });

  const send = (socket, rideId, point, extra = {}) =>
    emitWithAck(socket, 'location:update', { rideId, lat: point.lat, lng: point.lng, ...extra });

  test('updates are refused unless the ride is active', async () => {
    const r = await send(driverSocket, scheduledRide._id, PLACES.mit);
    assert.equal(r.ok, false);
    assert.match(r.error, /Start the ride/);
  });

  test('starting notifies accepted riders (not pending ones)', async () => {
    const started = nextEvent(riderSocket, 'notification:new', (e) => e.notification.type === 'ride_started');
    const pendingHeard = collectEvents(pendingSocket, 'notification:new');
    assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/start`)).status, 200);
    const { notification } = await started;
    assert.equal(notification.link, `/bookings/${acceptedBooking._id}/live`);
    assert.equal((await pendingHeard).filter((e) => e.notification.type === 'ride_started').length, 0);
  });

  test('the live room: owner and accepted rider in; stranger and pending rider out', async () => {
    assert.equal((await emitWithAck(driverSocket, 'ride:watch', ride._id)).ok, true);
    assert.equal((await emitWithAck(riderSocket, 'ride:watch', ride._id)).ok, true);
    assert.equal((await emitWithAck(strangerSocket, 'ride:watch', ride._id)).ok, false);
    assert.equal((await emitWithAck(pendingSocket, 'ride:watch', ride._id)).ok, false);
    assert.equal((await emitWithAck(strangerSocket, 'ride:watch', 'nonsense')).ok, false);
  });

  test('the live page API: accepted rider only', async () => {
    assert.equal((await call(rider, 'GET', `/bookings/${acceptedBooking._id}/live`)).status, 200);
    assert.equal((await call(pendingRider, 'GET', `/bookings/${pendingBooking._id}/live`)).status, 403);
    assert.equal((await call(stranger, 'GET', `/bookings/${acceptedBooking._id}/live`)).status, 404);
  });

  test('only the owner can send updates, and they must be valid', async () => {
    const notOwner = await send(riderSocket, ride._id, PLACES.mit);
    assert.equal(notOwner.ok, false);
    assert.match(notOwner.error, /Only the ride's driver/);

    const outside = await send(driverSocket, ride._id, { lat: 15.49, lng: 73.82 });
    assert.equal(outside.ok, false);
    assert.equal(outside.error, 'Invalid location');
    const badSpeed = await send(driverSocket, ride._id, PLACES.malpe, { speed: -3 });
    assert.equal(badSpeed.ok, false);
  });

  test('an accepted rider receives updates live; the stranger does not', async () => {
    await sleep(GAP);
    const arriving = nextEvent(riderSocket, 'location', (l) => l.rideId === ride._id);
    const strangerSaw = collectEvents(strangerSocket, 'location');
    const r = await send(driverSocket, ride._id, PLACES.malpe, { heading: 270, speed: 8.5 });
    assert.equal(r.ok, true, r.error);
    const loc = await arriving;
    assert.deepEqual([loc.lat, loc.lng, loc.heading, loc.speed], [PLACES.malpe.lat, PLACES.malpe.lng, 270, 8.5]);
    assert.equal((await strangerSaw).length, 0);
  });

  test('a late joiner gets the last known location straight away', async () => {
    const late = await socketFor(rider); // e.g. the rider opens the page now
    const ack = await emitWithAck(late, 'ride:watch', ride._id);
    assert.equal(ack.ok, true);
    assert.equal(ack.status, 'active');
    assert.deepEqual([ack.last.lat, ack.last.lng], [PLACES.malpe.lat, PLACES.malpe.lng]);
    assert.ok(ack.last.ageMs >= 0 && ack.last.ageMs < 60000);
    const page = await call(rider, 'GET', `/bookings/${acceptedBooking._id}/live`);
    assert.equal(page.data.last.lat, PLACES.malpe.lat);
  });

  test('rate limit: a second update within 2 seconds is refused', async () => {
    await sleep(GAP);
    assert.equal((await send(driverSocket, ride._id, PLACES.malpe)).ok, true);
    const tooSoon = await send(driverSocket, ride._id, PLACES.malpe);
    assert.equal(tooSoon.ok, false);
    assert.match(tooSoon.error, /Too many updates/);
  });

  test('"Your driver is nearby" is sent once, only within 400 m, only to accepted riders', async () => {
    // 1 km away: nothing yet.
    await sleep(GAP);
    const quiet = collectEvents(riderSocket, 'notification:new', 1000);
    await send(driverSocket, ride._id, northOf(PLACES.mit, 1000));
    assert.equal((await quiet).filter((e) => e.notification.type === 'driver_nearby').length, 0);

    // 300 m away: the notification arrives.
    await sleep(GAP);
    const nearby = nextEvent(riderSocket, 'notification:new', (e) => e.notification.type === 'driver_nearby');
    const pendingHeard = collectEvents(pendingSocket, 'notification:new', 1500);
    await send(driverSocket, ride._id, northOf(PLACES.mit, 300));
    const { notification } = await nearby;
    assert.match(notification.text, /Your driver is nearby/);
    assert.equal(notification.link, `/bookings/${acceptedBooking._id}/live`);
    assert.equal((await pendingHeard).filter((e) => e.notification.type === 'driver_nearby').length, 0);

    // Closer still: no second notification.
    await sleep(GAP);
    const again = collectEvents(riderSocket, 'notification:new', 1000);
    await send(driverSocket, ride._id, northOf(PLACES.mit, 100));
    assert.equal((await again).filter((e) => e.notification.type === 'driver_nearby').length, 0);
    const stored = (await call(rider, 'GET', '/notifications')).data.notifications;
    assert.equal(stored.filter((n) => n.type === 'driver_nearby').length, 1);
  });

  test('ending: the room is told, the last location is deleted, riders are notified', async () => {
    const statusEvent = nextEvent(riderSocket, 'ride:status', (e) => e.rideId === ride._id);
    const completed = nextEvent(riderSocket, 'notification:new', (e) => e.notification.type === 'ride_completed');
    const pendingCancelled = nextEvent(pendingSocket, 'notification:new', (e) => e.notification.type === 'booking_cancelled');

    assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/end`)).status, 200);
    assert.equal((await statusEvent).status, 'completed');
    await completed;
    assert.match((await pendingCancelled).notification.text, /ended before your request was accepted/);

    // The pending request is now cancelled.
    const mine = (await call(pendingRider, 'GET', '/bookings/mine')).data.bookings;
    assert.equal(mine.find((b) => b._id === pendingBooking._id).status, 'cancelled');

    // No last location any more, for anyone.
    const ack = await emitWithAck(await socketFor(driver), 'ride:watch', ride._id);
    assert.equal(ack.last, null);
    assert.equal((await call(rider, 'GET', `/bookings/${acceptedBooking._id}/live`)).data.last, null);

    // And no more updates.
    await sleep(GAP);
    const after = await send(driverSocket, ride._id, PLACES.mit);
    assert.equal(after.ok, false);
    assert.match(after.error, /Start the ride/);
  });
});
