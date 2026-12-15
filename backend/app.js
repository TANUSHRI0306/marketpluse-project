import cors from 'cors';
import express from 'express';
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
import { connectToDatabase, getDatabaseStatus } from './src/config/database.js';
import { getAllowedOrigins } from './src/config/cors.js';

const app = express();

app.use(cors({
  origin(origin, callback) {
    try {
      callback(null, !origin || getAllowedOrigins().includes(origin));
    } catch {
      callback(null, false);
    }
  },
}));
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(express.json());
app.use(async (_request, _response, next) => {
  if (process.env.MONGODB_URI && getDatabaseStatus() === 'disconnected') {
    try {
      await connectToDatabase();
    } catch {
      // Allow /api/health and DB-guarded routes to respond with 503 cleanly.
    }
  }
  next();
});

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

export default app;
