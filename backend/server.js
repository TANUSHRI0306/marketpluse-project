import dotenv from 'dotenv';
import cors from 'cors';
import express from 'express';
import { fileURLToPath } from 'node:url';
import {
  connectToDatabase,
  disconnectFromDatabase,
  getDatabaseStatus,
} from './src/config/database.js';
import campaignRoutes from './src/routes/campaigns.js';
import companyRoutes from './src/routes/companies.js';
import contactRoutes from './src/routes/contacts.js';
import leadRoutes from './src/routes/leads.js';
import errorHandler from './src/middleware/errorHandler.js';
import authenticate from './src/middleware/authenticate.js';
import authRoutes from './src/routes/auth.js';
import adminRoutes from './src/routes/admin.js';
import searchRoutes from './src/routes/search.js';
import analyticsRoutes from './src/routes/analytics.js';
import notificationRoutes from './src/routes/notifications.js';
import followUpRoutes from './src/routes/followUps.js';
import dataTransferRoutes from './src/routes/dataTransfer.js';

dotenv.config({ path: fileURLToPath(new URL('./.env', import.meta.url)) });

const app = express();
const port = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/follow-ups', authenticate, followUpRoutes);
app.use('/api/data-transfer', authenticate, dataTransferRoutes);
app.use('/api/companies', authenticate, companyRoutes);
app.use('/api/contacts', authenticate, contactRoutes);
app.use('/api/leads', authenticate, leadRoutes);
app.use('/api/campaigns', authenticate, campaignRoutes);

app.get('/api/health', (_request, response) => {
  const database = getDatabaseStatus();
  const isHealthy = database === 'connected';

  response.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'ok' : 'degraded',
    service: 'MarketPulse API',
    database: { status: database },
  });
});

app.use('/api', (_request, response) => {
  response.status(404).json({ success: false, error: { message: 'API route not found.' } });
});

app.use(errorHandler);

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
