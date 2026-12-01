import http from 'node:http';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { checkMailer } from './services/email.service.js';
import { initSocket } from './socket/index.js';
import app from './app.js';

// Connect to MongoDB first, and only then accept HTTP requests.
async function start() {
  try {
    await connectDB();
    checkMailer(); // not awaited: logs SMTP status without delaying startup

    // One HTTP server for both: Express handles /api, and Socket.io
    // handles /socket.io (including the upgrade to a WebSocket).
    const server = http.createServer(app);
    initSocket(server);
    server.listen(env.PORT, () => {
      console.log(`Server running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
