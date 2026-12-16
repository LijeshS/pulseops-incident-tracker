import mongoose from 'mongoose';
import { env } from './env.js';

const redact = (uri) => uri.replace(/\/\/[^@/]+@/, '//***@');

mongoose.connection.on('disconnected', () => console.warn('[db] disconnected'));
mongoose.connection.on('reconnected', () => console.log('[db] reconnected'));
mongoose.connection.on('error', (err) => console.error(`[db] error: ${err.message}`));

export async function connectDB(uri = env.mongoUri) {
  console.log(`[db] connecting to ${redact(uri)}`);
  try {
    // Without a database in the URI the driver would silently use "test".
    const hasDatabase = /^mongodb(\+srv)?:\/\/[^/]+\/[^?]+/.test(uri);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      ...(hasDatabase ? {} : { dbName: 'pulseops' }),
    });
  } catch (err) {
    throw new Error(`Could not connect to MongoDB at ${redact(uri)}: ${err.message}`, { cause: err });
  }
  console.log(`[db] connected to "${mongoose.connection.name}"`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}
