import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { csrfProtection } from './middleware/csrf';
import { errorHandler, notFoundHandler } from './middleware/error';
import { globalLimiter } from './middleware/rateLimit';
import api from './routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY_HOPS); // needed for correct client IPs in rate limiting behind Vercel + Render
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  app.use('/api', globalLimiter, csrfProtection, api);
  app.get('/sitemap.xml', (_req, res) => res.redirect(301, '/api/sitemap.xml'));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
