import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDB() {
  // Throw on queries that use fields not in the schema, instead of silently ignoring them.
  mongoose.set('strictQuery', true);

  // Give up after 10s instead of hanging, e.g. if your IP isn't allowed in Atlas.
  await mongoose.connect(env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  console.log(`MongoDB connected: ${mongoose.connection.host}`);

  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
  mongoose.connection.on('error', (err) => console.error('MongoDB error:', err.message));
}
