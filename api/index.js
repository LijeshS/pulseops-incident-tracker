// Vercel serverless entry point. Local development uses backend/src/server.js instead.
import app from '../backend/src/app.js';
import { connectDB } from '../backend/src/config/db.js';

// Shared by all requests served by a warm function instance.
let connection;

export default async function handler(req, res) {
  try {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
    connection ??= connectDB();
    await connection;
  } catch (err) {
    connection = undefined; // let the next request retry
    console.error(`[api] ${err.message}`);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({
      success: false,
      error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is unavailable.', details: [] },
    }));
    return;
  }
  return app(req, res);
}
