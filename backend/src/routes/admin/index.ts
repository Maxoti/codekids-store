// Every admin endpoint sits behind one door: the access key from the ADMIN_TOKEN setting.
import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../../config';
import { errorBody } from '../../http';
import { adminBooksRouter } from './books';
import { adminCategoriesRouter } from './categories';
import { adminReportsRouter } from './reports';

export const adminRouter = Router();

const MIN_TOKEN_LENGTH = 24;

// Only requests that fail (wrong key, bad input) count, so a person using the panel is never blocked.
const failedAttempts = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: errorBody('Too many failed attempts. Please wait a few minutes.'),
});

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  res.set('Cache-Control', 'no-store');

  const expected = config.admin.token;
  if (expected.length < MIN_TOKEN_LENGTH) {
    res
      .status(503)
      .json(errorBody('The admin panel is switched off. Set ADMIN_TOKEN (24 or more characters) on the server.'));
    return;
  }

  const header = req.header('authorization') ?? '';
  const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  // Compare hashes so the check takes the same time wherever the first wrong character is.
  if (!provided || !timingSafeEqual(digest(provided), digest(expected))) {
    res.status(401).json(errorBody('That access key is not correct.'));
    return;
  }
  next();
}

adminRouter.use(failedAttempts, requireAdmin);

// GET /api/admin/session  ->  { ok: true }  (the login screen uses this to test a key)
adminRouter.get('/session', (_req, res) => {
  res.json({ ok: true });
});

adminRouter.use('/books', adminBooksRouter);
adminRouter.use('/categories', adminCategoriesRouter);
adminRouter.use(adminReportsRouter);
