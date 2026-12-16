import app from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';

try {
  await connectDB();
} catch (err) {
  console.error(`[server] ${err.message}`);
  process.exit(1);
}

const server = app.listen(env.port, (err) => {
  if (err) {
    console.error(`[server] failed to listen on port ${env.port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`[server] listening on http://localhost:${env.port} (${env.nodeEnv})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    console.log(`[server] ${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  });
}
