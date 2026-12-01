// Real-time layer: socket authentication, booking rooms, chat and
// notifications. Uses socket.io-client against the running dev server.
// Run with `npm test` while the dev server is running.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  connect,
  makeUser,
  call,
  inDays,
  cleanup,
  PLACES,
  postRide,
  connectSocket,
  nextEvent,
  collectEvents,
  joinBooking,
} from './helpers.js';

let driver, rider, stranger;
const sockets = [];

// Every socket opened here is closed at the end, so the test run can exit.
async function socketFor(who) {
  const s = await connectSocket(who);
  sockets.push(s);
  return s;
}

before(async () => {
  await connect();
  driver = await makeUser('rt-driver');
  rider = await makeUser('rt-rider');
  stranger = await makeUser('rt-stranger');
});
after(async () => {
  sockets.forEach((s) => s.close());
  await cleanup();
});

const requestSeat = (who, ride) =>
  call(who, 'POST', '/bookings', { ride: ride._id, pickup: PLACES.mit, drop: PLACES.malpe, seats: 1 });

describe('socket authentication', () => {
  test('no login cookie -> refused', async () => {
    await assert.rejects(connectSocket(null), /unauthorized/);
  });

  test('a forged or garbage token -> refused', async () => {
    await assert.rejects(connectSocket(null, { cookie: 'token=not-a-real-jwt' }), /unauthorized/);
  });

  test('the same login cookie the API uses -> connected', async () => {
    const s = await socketFor(rider);
    assert.equal(s.connected, true);
  });
});

describe('booking rooms and chat', () => {
  let ride, booking, driverSocket, riderSocket, strangerSocket;

  before(async () => {
    ride = await postRide(driver, { departureTime: inDays(2) });
    booking = (await requestSeat(rider, ride)).data.booking;
    [driverSocket, riderSocket, strangerSocket] = await Promise.all([socketFor(driver), socketFor(rider), socketFor(stranger)]);
  });

  test('only the two people on a booking can join its room', async () => {
    assert.deepEqual(await joinBooking(driverSocket, booking._id), { ok: true });
    assert.deepEqual(await joinBooking(riderSocket, booking._id), { ok: true });
    assert.equal((await joinBooking(strangerSocket, booking._id)).ok, false, 'stranger refused');
    assert.equal((await joinBooking(strangerSocket, 'not-an-id')).ok, false);
    assert.equal((await joinBooking(strangerSocket, '0123456789abcdef01234567')).ok, false);
  });

  test('a message reaches the other person live, and not the stranger', async () => {
    const arriving = nextEvent(driverSocket, 'message:new', (m) => m.booking === booking._id);
    const strangerSaw = collectEvents(strangerSocket, 'message:new');
    const r = await call(rider, 'POST', `/bookings/${booking._id}/messages`, { text: "  I'm at the pickup point  " });
    assert.equal(r.status, 201);
    const live = await arriving;
    assert.equal(live.text, "I'm at the pickup point", 'trimmed');
    assert.equal(live.sender, rider.id);
    assert.equal((await strangerSaw).length, 0);
  });

  test('only the two people can read or send through the API', async () => {
    assert.equal((await call(stranger, 'GET', `/bookings/${booking._id}/messages`)).status, 404);
    assert.equal((await call(stranger, 'POST', `/bookings/${booking._id}/messages`, { text: 'hi' })).status, 404);
    assert.equal((await call(null, 'GET', `/bookings/${booking._id}/messages`)).status, 401);
  });

  test('message text: 1 to 500 characters after trimming, stored as plain text', async () => {
    const send = (text) => call(driver, 'POST', `/bookings/${booking._id}/messages`, { text });
    assert.equal((await send('   ')).status, 400);
    assert.equal((await send('x'.repeat(501))).status, 400);
    const html = await send('<b>Running 5 minutes late</b>');
    assert.equal(html.data.message.text, '<b>Running 5 minutes late</b>', 'kept as text, never interpreted');
  });

  test('history in order, unread counts, and read receipts', async () => {
    await call(rider, 'POST', `/bookings/${booking._id}/messages`, { text: 'Where are you?' });

    const history = await call(driver, 'GET', `/bookings/${booking._id}/messages`);
    assert.deepEqual(
      history.data.messages.map((m) => m.text),
      ["I'm at the pickup point", '<b>Running 5 minutes late</b>', 'Where are you?']
    );
    assert.equal(history.data.chat.open, true);
    assert.equal(history.data.chat.otherName, 'QA rt-rider');

    // Two unread for the driver (the rider's messages), one for the rider.
    assert.equal((await call(driver, 'GET', '/bookings/unread')).data.counts[booking._id], 2);
    assert.equal((await call(rider, 'GET', '/bookings/unread')).data.counts[booking._id], 1);

    // The driver reads: the rider gets a live "seen" receipt, and the count clears.
    const receipt = nextEvent(riderSocket, 'messages:read', (e) => e.booking === booking._id);
    assert.equal((await call(driver, 'PATCH', `/bookings/${booking._id}/messages/read`)).data.updated, 2);
    assert.equal((await receipt).reader, driver.id);
    assert.equal((await call(driver, 'GET', '/bookings/unread')).data.counts[booking._id], undefined);
    const after = await call(rider, 'GET', `/bookings/${booking._id}/messages`);
    assert.ok(after.data.messages.filter((m) => m.sender === rider.id).every((m) => m.readAt));
  });

  test('the chat becomes read-only history once the ride is cancelled', async () => {
    assert.equal((await call(driver, 'PATCH', `/rides/${ride._id}/cancel`)).status, 200);
    const r = await call(rider, 'POST', `/bookings/${booking._id}/messages`, { text: 'Still there?' });
    assert.equal(r.status, 409);
    const history = await call(rider, 'GET', `/bookings/${booking._id}/messages`);
    assert.equal(history.status, 200);
    assert.equal(history.data.chat.open, false);
  });
});

describe('read-only when the booking is declined or cancelled', () => {
  const send = (who, b, text = 'hello') => call(who, 'POST', `/bookings/${b._id}/messages`, { text });

  test('pending and accepted bookings can chat', async () => {
    const ride = await postRide(driver, { departureTime: inDays(2.5) });
    const b = (await requestSeat(rider, ride)).data.booking;
    assert.equal((await send(rider, b)).status, 201, 'pending');
    await call(driver, 'PATCH', `/bookings/${b._id}/accept`);
    assert.equal((await send(driver, b)).status, 201, 'accepted');
  });

  test('a declined request: both sides read-only, history still readable', async () => {
    const ride = await postRide(driver, { departureTime: inDays(2.6) });
    const b = (await requestSeat(rider, ride)).data.booking;
    await send(rider, b, 'Is there space for a bag?');
    await call(driver, 'PATCH', `/bookings/${b._id}/decline`);

    const r = await send(rider, b);
    assert.equal(r.status, 409);
    assert.equal(r.data.message, 'This request was declined, so the chat is read-only.');
    assert.equal((await send(driver, b)).status, 409, 'the driver too');

    const history = await call(rider, 'GET', `/bookings/${b._id}/messages`);
    assert.equal(history.data.chat.open, false);
    assert.equal(history.data.chat.closedReason, 'This request was declined, so the chat is read-only.');
    assert.equal(history.data.messages.length, 1);
  });

  test('a cancelled booking (by either side) is read-only', async () => {
    const ride = await postRide(driver, { departureTime: inDays(2.7) });
    const b = (await requestSeat(rider, ride)).data.booking;
    await call(driver, 'PATCH', `/bookings/${b._id}/accept`);
    await call(rider, 'PATCH', `/bookings/${b._id}/cancel`);
    const r = await send(driver, b);
    assert.equal(r.status, 409);
    assert.equal(r.data.message, 'This booking was cancelled, so the chat is read-only.');
  });
});

describe('phone numbers in chat', () => {
  let b, driverSocket;
  before(async () => {
    const ride = await postRide(driver, { departureTime: inDays(2.8) });
    b = (await requestSeat(rider, ride)).data.booking;
    driverSocket = await socketFor(driver); // not in the chat, so gets notifications
  });

  test('numbers are masked before saving, everywhere the message goes', async () => {
    const live = nextEvent(driverSocket, 'notification:new', (e) => e.notification.type === 'message' && e.notification.link.includes(b._id));
    const r = await call(rider, 'POST', `/bookings/${b._id}/messages`, { text: 'Call me on +91 98765 43210 or 98765-43210' });
    assert.equal(r.status, 201);
    assert.equal(r.data.masked, true, 'the sender is told');
    assert.equal(r.data.message.text, 'Call me on [number hidden] or [number hidden]');

    // The notification preview never contains the number either.
    assert.equal((await live).notification.text, 'QA rt-rider: Call me on [number hidden] or [number hidden]');

    // Stored masked: the real number isn't in the database at all.
    const history = await call(driver, 'GET', `/bookings/${b._id}/messages`);
    const stored = history.data.messages.at(-1).text;
    assert.ok(!/\d{5}/.test(stored), stored);
  });

  test('ordinary numbers are left alone and nothing is flagged', async () => {
    const r = await call(rider, 'POST', `/bookings/${b._id}/messages`, { text: 'Leaving at 10:30 from gate 2, Rs 120' });
    assert.equal(r.data.masked, false);
    assert.equal(r.data.message.text, 'Leaving at 10:30 from gate 2, Rs 120');
  });

  test('a 500-character message full of numbers still saves (cut back to 500)', async () => {
    const text = '9876543210 '.repeat(45).trim(); // 494 characters, 45 numbers
    const r = await call(driver, 'POST', `/bookings/${b._id}/messages`, { text });
    assert.equal(r.status, 201);
    assert.ok(r.data.message.text.length <= 500);
    assert.ok(!/\d/.test(r.data.message.text));
  });
});

describe('message rate limit', () => {
  test('more than 30 messages a minute -> 429', async () => {
    const chatty = await makeUser('rt-chatty');
    const ride = await postRide(driver, { departureTime: inDays(3) });
    const b = (await requestSeat(chatty, ride)).data.booking;
    const statuses = [];
    for (let i = 0; i < 32; i++) {
      statuses.push((await call(chatty, 'POST', `/bookings/${b._id}/messages`, { text: `message ${i}` })).status);
    }
    assert.equal(statuses.filter((s) => s === 201).length, 30);
    assert.deepEqual(statuses.slice(30), [429, 429]);
  });
});

describe('notifications', () => {
  let driverSocket, riderSocket;
  before(async () => {
    [driverSocket, riderSocket] = await Promise.all([socketFor(driver), socketFor(rider)]);
  });

  const unread = async (who) => (await call(who, 'GET', '/notifications')).data;

  test('a seat request notifies the driver, live and stored', async () => {
    const ride = await postRide(driver, { departureTime: inDays(4) });
    const live = nextEvent(driverSocket, 'notification:new', (e) => e.notification.type === 'booking_requested');
    const b = (await requestSeat(rider, ride)).data.booking;
    const { notification, unreadCount } = await live;
    assert.match(notification.text, /QA rt-rider asked for 1 seat/);
    assert.equal(notification.link, `/rides/mine?chat=${b._id}`);
    assert.ok(unreadCount >= 1);
    const stored = await unread(driver);
    assert.ok(stored.notifications.some((n) => n._id === notification._id && !n.read), 'still there after a refresh');
  });

  test('accept and cancel notify the other side', async () => {
    const ride = await postRide(driver, { departureTime: inDays(4.5) });
    const b = (await requestSeat(rider, ride)).data.booking;

    const accepted = nextEvent(riderSocket, 'notification:new', (e) => e.notification.type === 'booking_accepted');
    await call(driver, 'PATCH', `/bookings/${b._id}/accept`);
    assert.match((await accepted).notification.text, /accepted your request/);

    // The rider cancels: the driver hears about it.
    const cancelled = nextEvent(driverSocket, 'notification:new', (e) => e.notification.type === 'booking_cancelled');
    await call(rider, 'PATCH', `/bookings/${b._id}/cancel`);
    assert.match((await cancelled).notification.text, /QA rt-rider cancelled their booking/);
  });

  test('decline, the driver cancelling, and the ride being cancelled notify the rider', async () => {
    const ride = await postRide(driver, { departureTime: inDays(5) });
    let b = (await requestSeat(rider, ride)).data.booking;
    const declined = nextEvent(riderSocket, 'notification:new', (e) => e.notification.type === 'booking_declined');
    await call(driver, 'PATCH', `/bookings/${b._id}/decline`);
    await declined;

    b = (await requestSeat(rider, ride)).data.booking;
    await call(driver, 'PATCH', `/bookings/${b._id}/accept`);
    const driverCancelled = nextEvent(riderSocket, 'notification:new', (e) => e.notification.type === 'booking_cancelled');
    await call(driver, 'PATCH', `/bookings/${b._id}/cancel`);
    assert.match((await driverCancelled).notification.text, /cancelled your booking/);

    await requestSeat(rider, ride);
    const rideCancelled = nextEvent(riderSocket, 'notification:new', (e) => e.notification.type === 'ride_cancelled');
    await call(driver, 'PATCH', `/rides/${ride._id}/cancel`);
    assert.match((await rideCancelled).notification.text, /was cancelled by the driver/);
  });

  test('a chat message notifies you only when you are not in that chat', async () => {
    const ride = await postRide(driver, { departureTime: inDays(5.5) });
    const b = (await requestSeat(rider, ride)).data.booking;
    const msgNotes = async () => (await unread(rider)).notifications.filter((n) => n.type === 'message' && n.link.includes(b._id));

    // Rider NOT in the chat: one notification, updated rather than duplicated.
    const live = nextEvent(riderSocket, 'notification:new', (e) => e.notification.type === 'message');
    await call(driver, 'POST', `/bookings/${b._id}/messages`, { text: 'Running 5 minutes late' });
    assert.match((await live).notification.text, /QA rt-driver: Running 5 minutes late/);
    await call(driver, 'POST', `/bookings/${b._id}/messages`, { text: 'Thanks!' });
    const notes = await msgNotes();
    assert.equal(notes.length, 1, 'one per chat, not one per message');
    assert.match(notes[0].text, /Thanks!/);

    // Rider opens the chat (joins the room): no new notification.
    await joinBooking(riderSocket, b._id);
    await call(rider, 'PATCH', '/notifications/read-all');
    const quiet = collectEvents(riderSocket, 'notification:new');
    await call(driver, 'POST', `/bookings/${b._id}/messages`, { text: 'Where are you?' });
    assert.equal((await quiet).length, 0);
    assert.equal((await unread(rider)).unreadCount, 0);
  });

  test('mark all as read, and you can only mark your own', async () => {
    const mine = await unread(driver);
    assert.ok(mine.unreadCount > 0);
    const someone = mine.notifications[0]._id;
    assert.equal((await call(rider, 'PATCH', `/notifications/${someone}/read`)).status, 404, "not the rider's");
    assert.equal((await call(driver, 'PATCH', `/notifications/${someone}/read`)).status, 200);
    await call(driver, 'PATCH', '/notifications/read-all');
    assert.equal((await unread(driver)).unreadCount, 0);
  });
});
