import cors from 'cors';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { config } from './config';
import { query } from './db';
import { asyncHandler, errorBody, HttpError } from './http';
import { adminRouter } from './routes/admin';
import { booksRouter } from './routes/books';
import { checkoutRouter } from './routes/checkout';
import { downloadsRouter } from './routes/downloads';
import { ordersRouter } from './routes/orders';
import { paymentsRouter } from './routes/payments';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1); // cPanel puts Apache/Passenger in front of Node
  app.disable('x-powered-by');

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin(origin, callback) {
        // No Origin header = server-to-server (Safaricom callback, health checks, direct links).
        callback(null, !origin || config.frontendOrigins.includes(origin));
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '50kb' }));

  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: errorBody('Too many requests. Please slow down.'),
    }),
  );

  const checkoutLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: errorBody('Too many payment attempts. Please wait a few minutes and try again.'),
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get(
    '/api/health/db',
    asyncHandler(async (_req, res) => {
      await query('SELECT 1');
      res.json({ ok: true, database: 'up' });
    }),
  );

  app.use('/api/checkout', checkoutLimiter, checkoutRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/downloads', downloadsRouter);
  app.use('/api/books', booksRouter);
  app.use('/api/admin', adminRouter);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ message: 'Not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    if (err instanceof HttpError) {
      res.status(err.status).json(errorBody(err.message));
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json(errorBody('The request was not valid.'));
      return;
    }
    console.error('Request failed:', err instanceof Error ? err.stack : err);
    res.status(500).json(errorBody('Something went wrong. Please try again.'));
  });

  return app;
}
