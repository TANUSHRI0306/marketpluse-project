import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import app from './app.js';
import {
  connectToDatabase,
  disconnectFromDatabase,
} from './src/config/database.js';

dotenv.config({ path: fileURLToPath(new URL('./.env', import.meta.url)) });

const port = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    await connectToDatabase();
    console.info('MongoDB connected.');
  } catch (error) {
    console.warn(error.message);
  }

  const server = app.listen(port, () => {
    console.info(`MarketPulse API is listening on http://localhost:${port}`);
  });

  let isShuttingDown = false;
  const shutdown = (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.info(`${signal} received. Shutting down MarketPulse API.`);

    server.close(() => {
      disconnectFromDatabase()
        .then(() => {
          process.exitCode = 0;
        })
        .catch(() => {
          console.error('MongoDB shutdown did not complete cleanly.');
          process.exitCode = 1;
        });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch(() => {
  console.error('MarketPulse API could not start.');
  process.exitCode = 1;
});
