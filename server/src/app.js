import express from 'express';
import cookieParser from 'cookie-parser';
import apiRoutes from './routes/index.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

// Builds the Express app. It's kept separate from server.js (which calls
// listen) so tests can import the app without starting a real server.
const app = express();

// Parse JSON bodies, capped at 100kb so huge payloads are rejected.
app.use(express.json({ limit: '100kb' }));

// Reads the Cookie header into req.cookies (used for the login cookie).
app.use(cookieParser());

app.use('/api', apiRoutes);

// These two must come last: 404 for unmatched routes, then the error handler.
app.use(notFound);
app.use(errorHandler);

export default app;
