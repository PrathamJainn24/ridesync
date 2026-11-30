import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import app from './app.js';

// Connect to MongoDB first, and only then accept HTTP requests.
async function start() {
  try {
    await connectDB();
    app.listen(env.PORT, () => {
      console.log(`Server running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
