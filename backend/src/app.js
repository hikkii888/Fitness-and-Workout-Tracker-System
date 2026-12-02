import express from 'express';
import { apiNotFound, errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { cors, rejectFormBodies, securityHeaders } from './middleware/security.js';
import routes from './routes/index.js';

export const app = express();

app.disable('x-powered-by');
app.use(requestLogger);
app.use(securityHeaders);
app.use(cors);
app.use(express.json({ limit: '800kb' }));
app.use('/api', rejectFormBodies, routes, apiNotFound);
app.use(errorHandler);
