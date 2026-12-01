// The real-time layer (Socket.io).
//
// Rooms are how Socket.io sends a message to "some" sockets:
//   user:<id>     every tab that user has open; joined automatically on connect.
//                 Used for notifications and unread-badge updates.
//   booking:<id>  the chat for one booking; joined only after the server
//                 checks the user is the rider or the driver on it.
// A client cannot put itself into a room: socket.join() only exists on the
// server, so the checks below are the only way in.
import { Server } from 'socket.io';
import cookieParser from 'cookie-parser';
import { AUTH_COOKIE } from '../utils/tokens.js';
import { userFromToken } from '../middleware/auth.js';
import { loadBookingWithRide, roleIn } from '../services/chat.service.js';

let io = null; // set by initSocket; null in scripts and when no server is running

export const userRoom = (id) => `user:${id}`;
export const bookingRoom = (id) => `booking:${id}`;
export const rideRoom = (id) => `ride:${id}`; // live tracking (see socket/tracking.js)

export function initSocket(httpServer) {
  // serveClient: false -> the browser gets the client library from npm (Vite), not from us.
  io = new Server(httpServer, { serveClient: false });

  // Parse cookies on the handshake request with the same cookie-parser the
  // API uses, so socket.request.cookies.token is the login cookie.
  io.engine.use(cookieParser());

  // Authentication: runs once per connection, before 'connection' fires.
  // Calling next(error) refuses the connection; the client gets
  // 'connect_error' with this message.
  io.use(async (socket, next) => {
    try {
      socket.data.user = await userFromToken(socket.request.cookies?.[AUTH_COOKIE]);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.join(userRoom(user._id.toString()));

    // "Let me into this booking's chat room." ack({ ok }) tells the client
    // whether it worked. Refused unless you are the rider or the driver.
    socket.on('booking:join', async (bookingId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const booking = await loadBookingWithRide(bookingId);
        if (!roleIn(booking, user._id)) return reply({ ok: false, error: 'Not allowed' });
        socket.join(bookingRoom(booking._id.toString()));
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'Could not join' });
      }
    });

    socket.on('booking:leave', (bookingId) => {
      if (typeof bookingId === 'string') socket.leave(bookingRoom(bookingId));
    });
  });

  return io;
}

// ---------- helpers for the rest of the server ----------

export function emitToUser(userId, event, data) {
  io?.to(userRoom(userId.toString())).emit(event, data);
}

export function emitToBooking(bookingId, event, data) {
  io?.to(bookingRoom(bookingId.toString())).emit(event, data);
}

export function emitToRide(rideId, event, data) {
  io?.to(rideRoom(rideId.toString())).emit(event, data);
}

// Does this user have this booking's chat open right now (in any tab)?
// Used to skip "new message" notifications when they're already reading it.
export async function isInBookingRoom(userId, bookingId) {
  if (!io) return false;
  const sockets = await io.in(bookingRoom(bookingId.toString())).fetchSockets();
  return sockets.some((s) => s.data.user._id.equals(userId));
}
