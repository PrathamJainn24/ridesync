// Shared setup for the API tests in this folder.
//
// The tests call the RUNNING dev server over HTTP (start it with `npm run dev`
// first) and use the database in server/.env. Everything they create is
// tagged and deleted again in cleanup():
//   - users have @example.invalid emails (a reserved domain, so no email can
//     ever reach a real person)
//   - stops and rides are found through those users' ids
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Stop } from '../src/models/Stop.js';
import { Ride } from '../src/models/Ride.js';
import { Booking } from '../src/models/Booking.js';
import { Settings } from '../src/models/Settings.js';
import { Message } from '../src/models/Message.js';
import { Notification } from '../src/models/Notification.js';
import { Rating } from '../src/models/Rating.js';
import { RecurringRide } from '../src/models/RecurringRide.js';
import { AUTH_COOKIE } from '../src/utils/tokens.js';
import { io as ioClient } from 'socket.io-client';

export const API = process.env.TEST_API_URL || `http://localhost:${env.PORT}/api`;
const SOCKET_URL = API.replace(/\/api$/, '');

// ---------- sockets ----------

// Opens a Socket.io connection as `who` (or with no login if who is null),
// sending the login cookie exactly like a browser would. Resolves once
// connected; rejects with the server's error (e.g. "unauthorized").
export function connectSocket(who, { cookie } = {}) {
  const socket = ioClient(SOCKET_URL, {
    transports: ['websocket'],
    forceNew: true, // a separate connection per call, like separate browsers
    reconnection: false,
    extraHeaders: (cookie ?? who?.cookie) ? { Cookie: cookie ?? who.cookie } : {},
  });
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (err) => {
      socket.close();
      reject(err);
    });
  });
}

// Waits for one `event` on `socket` (optionally one that passes `match`).
// Rejects after `ms`, so a missing event fails the test instead of hanging.
export function nextEvent(socket, event, match = () => true, ms = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`no "${event}" within ${ms} ms`));
    }, ms);
    function handler(data) {
      if (!match(data)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    }
    socket.on(event, handler);
  });
}

// Collects every `event` for `ms`, to prove something did NOT arrive.
export function collectEvents(socket, event, ms = 800) {
  const seen = [];
  const handler = (data) => seen.push(data);
  socket.on(event, handler);
  return new Promise((resolve) =>
    setTimeout(() => {
      socket.off(event, handler);
      resolve(seen);
    }, ms)
  );
}

// Asks to join a booking's chat room; resolves with the server's { ok } reply.
export const joinBooking = (socket, bookingId) =>
  new Promise((resolve) => socket.emit('booking:join', bookingId, resolve));

// Sends a socket event and resolves with the server's acknowledgement.
export const emitWithAck = (socket, event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Moves a ride's departure time straight in the database. The API (rightly)
// refuses to post rides in the past, but the start-window tests need them.
export const setDeparture = (rideId, date) => Ride.updateOne({ _id: rideId }, { $set: { departureTime: date } });

const runId = crypto.randomBytes(3).toString('hex'); // keeps parallel runs apart
const created = []; // ids of users made by this test file

export async function connect() {
  await connectDB();
}

// Creates a verified user straight in the database and returns
// { id, cookie }. The cookie is a login token signed exactly like the real
// login does it, so the tests don't use (and get rate-limited by) /auth/login.
export async function makeUser(label, { gender = 'male', role = 'user' } = {}) {
  const user = await User.create({
    name: `QA ${label}`,
    email: `qa-${label}-${runId}@example.invalid`,
    gender,
    role,
    verified: true,
    passwordHash: 'not-used-by-tests',
  });
  created.push(user._id);
  const token = jwt.sign({ sub: user._id.toString() }, env.JWT_SECRET, { expiresIn: '1h' });
  return { id: user._id.toString(), cookie: `${AUTH_COOKIE}=${token}` };
}

// call(user, 'POST', '/stops', body) -> { status, data }
export async function call(who, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(who ? { Cookie: who.cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

// Ids of the seeded stops, by name.
export async function seededStopIds() {
  const stops = await Stop.find({ createdBy: { $exists: false } }, 'name');
  return Object.fromEntries(stops.map((s) => [s.name, s._id.toString()]));
}

export const inDays = (days) => new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
export const inHours = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString();

// Real places (same coordinates as the seed), as { lat, lng, label }.
export const PLACES = {
  mit: { lat: 13.34674, lng: 74.79434, label: 'MIT' },
  tiger: { lat: 13.35241, lng: 74.78725, label: 'Tiger Circle' },
  endPoint: { lat: 13.37004, lng: 74.78483, label: 'End Point' },
  krishna: { lat: 13.34117, lng: 74.752, label: 'Udupi Krishna Matha' },
  malpe: { lat: 13.36201, lng: 74.69786, label: 'Malpe Beach' },
  airport: { lat: 12.95043, lng: 74.87225, label: 'Mangaluru Airport' },
};

// A valid ride post body; override any field.
export const rideBody = (overrides = {}) => ({
  origin: PLACES.mit,
  destination: PLACES.malpe,
  departureTime: inDays(2),
  vehicleType: 'hatchback',
  fuelType: 'petrol',
  seatsTotal: 3,
  pricePerSeat: 0, // valid for any distance (short routes have a low cap)
  ...overrides,
});

// Posts a ride and returns it (fails the test if posting fails).
export async function postRide(who, overrides) {
  const r = await call(who, 'POST', '/rides', rideBody(overrides));
  if (r.status !== 201) throw new Error(`posting failed: ${r.status} ${r.data?.message}`);
  return r.data.ride;
}

// A point partway along a ride's stored route (fraction 0..1 of its points),
// so tests work whether the route came from OSRM or the straight-line fallback.
export async function pointOnRoute(who, rideId, fraction, label = 'Somewhere on the way') {
  const { data } = await call(who, 'GET', `/rides/${rideId}`);
  const coords = data.ride.path.coordinates;
  const [lng, lat] = coords[Math.round((coords.length - 1) * fraction)];
  return { lat, lng, label };
}

// Remember the settings, so a test that changes them can put them back.
export async function snapshotSettings() {
  const s = await Settings.getGlobal();
  return { petrolPrice: s.petrolPrice, dieselPrice: s.dieselPrice, matchRadiusM: s.matchRadiusM };
}

export async function cleanup(settingsSnapshot) {
  const rides = await Ride.find({ driver: { $in: created } }).distinct('_id');
  const bookings = await Booking.find({ $or: [{ rider: { $in: created } }, { ride: { $in: rides } }] }).distinct('_id');
  await Message.deleteMany({ $or: [{ booking: { $in: bookings } }, { sender: { $in: created } }] });
  await Notification.deleteMany({ user: { $in: created } });
  await Rating.deleteMany({ $or: [{ rater: { $in: created } }, { rated: { $in: created } }] });
  await RecurringRide.deleteMany({ driver: { $in: created } });
  await Booking.deleteMany({ _id: { $in: bookings } });
  await Ride.deleteMany({ driver: { $in: created } });
  await Stop.deleteMany({ createdBy: { $in: created } });
  await User.deleteMany({ _id: { $in: created } });
  if (settingsSnapshot) {
    await Settings.updateOne({ key: 'global' }, { $set: settingsSnapshot, $unset: { updatedBy: 1 } });
  }
  await mongoose.disconnect();
}
