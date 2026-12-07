import { Router } from 'express';
import type { Response } from 'express';
import { getBook } from '../catalog';
import { config } from '../config';
import { query } from '../db';
import { asyncHandler } from '../http';
import { createSignedDownloadUrl } from '../storage';
import { DOWNLOAD_TOKEN_PATTERN } from '../validation';

export const downloadsRouter = Router();

function notValid(res: Response): void {
  res
    .status(404)
    .type('text/plain')
    .send('This download link is not valid or has expired. Please contact support.');
}

// GET /api/downloads/:token  ->  302 to a short-lived signed link for the private PDF
downloadsRouter.get(
  '/:token',
  asyncHandler(async (req, res) => {
    const token = String(req.params.token ?? '');
    if (!DOWNLOAD_TOKEN_PATTERN.test(token)) {
      notValid(res);
      return;
    }

    // One atomic step: the order must be paid, the link unexpired and under its download limit.
    const claimed = await query<{ slug: string; title: string }>(
      `UPDATE order_items oi
       SET download_count = oi.download_count + 1
       FROM orders o
       WHERE oi.order_id = o.id
         AND oi.download_token = $1
         AND o.status = 'paid'
         AND oi.token_expires_at > now()
         AND oi.download_count < $2
       RETURNING oi.slug, oi.title`,
      [token, config.downloads.maxPerLink],
    );

    const item = claimed.rows[0];
    if (!item) {
      notValid(res);
      return;
    }

    const book = getBook(item.slug);
    if (!book) {
      console.error(`Download token for "${item.slug}" which is not in the catalog.`);
      res.status(500).type('text/plain').send('This file is unavailable. Please contact support.');
      return;
    }

    try {
      const url = await createSignedDownloadUrl(book.privateStorageKey, item.title);
      res.set('Cache-Control', 'no-store');
      res.redirect(302, url);
    } catch (err) {
      // Do not use up one of the buyer's downloads when we failed to hand out the file.
      await query(
        'UPDATE order_items SET download_count = download_count - 1 WHERE download_token = $1 AND download_count > 0',
        [token],
      );
      throw err;
    }
  }),
);
