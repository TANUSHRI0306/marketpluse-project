import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import {
  connectToDatabase,
  disconnectFromDatabase,
} from './src/config/database.js';

dotenv.config({ path: fileURLToPath(new URL('./.env', import.meta.url)) });

const port = Number(process.env.PORT) || 5000;

async function startServer() {
  const { getJwtConfig } = await import('./src/config/auth.js');
  const { getAllowedOrigins } = await import('./src/config/cors.js');
  getJwtConfig();
  if (process.env.NODE_ENV === 'production') getAllowedOrigins();

  const { default: app } = await import('./app.js');
  try {
    await connectToDatabase();
    console.info('MongoDB connected.');
  } catch (error) {
    console.warn(error.message);
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.info(`MarketPulse API is listening on port ${port}.`);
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
