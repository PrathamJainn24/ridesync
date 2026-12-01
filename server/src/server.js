import http from 'node:http';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { checkMailer } from './services/email.service.js';
import { initSocket } from './socket/index.js';
import { registerTrackingHandlers } from './socket/tracking.js';
import { startRecurringJob } from './services/recurring.service.js';
import app from './app.js';

// Connect to MongoDB first, and only then accept HTTP requests.
async function start() {
  try {
    await connectDB();
    checkMailer(); // not awaited: logs SMTP status without delaying startup

    // One HTTP server for both: Express handles /api, and Socket.io
    // handles /socket.io (including the upgrade to a WebSocket).
    const server = http.createServer(app);
    const io = initSocket(server);
    // Live tracking events, added to every connection. Registered here
    // rather than inside socket/index.js to avoid a circular import.
    io.on('connection', registerTrackingHandlers);
    server.listen(env.PORT, () => {
      console.log(`Server running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
    });

    // Repeating rides: generate now, then every hour (India time).
    startRecurringJob();
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
