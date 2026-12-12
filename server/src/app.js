import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, ROOT } from './config/env.js';
import { router } from './routes/index.js';
import { errorHandler } from './middleware/errorHandler.js';

export const app = express();

app.disable('x-powered-by');
// Hosts put one proxy in front of the app; without this every visitor shares one rate limit.
if (env.isProd) app.set('trust proxy', 1);
app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        'img-src': ["'self'", 'data:', 'blob:'],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'upgrade-insecure-requests': null,
      },
    },
  })
);
app.use(cors({ origin: env.clientOrigin }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', router);
app.use('/api', (_req, res) => res.status(404).json({ success: false, error: { message: 'Unknown API route.' } }));

// In production the built React app is served from the same server.
const dist = path.resolve(ROOT, '../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use(errorHandler);
