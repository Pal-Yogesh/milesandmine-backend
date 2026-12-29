import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFound } from './middleware/not-found.js';
import { createAddressRateLimit } from './middleware/rate-limit.js';
import { createV1Router, type Dependencies } from './routes/v1.js';

/** Builds the app without opening a port, so tests can use it directly. */
export function createApp(dependencies: Dependencies) {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(pinoHttp({ logger }));
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS }));
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1', createAddressRateLimit(), createV1Router(dependencies));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
