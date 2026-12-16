import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import incidentRoutes from './routes/incidentRoutes.js';
import runbookRoutes from './routes/runbookRoutes.js';

const app = express();

app.disable('x-powered-by');
app.use(cors({ origin: env.corsOrigin }));
app.use(express.json({ limit: '256kb' }));

app.use('/api/incidents', incidentRoutes);
app.use('/api/runbooks', runbookRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
