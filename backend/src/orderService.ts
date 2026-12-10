import crypto from 'node:crypto';
import { config } from './config';
import { query, withTransaction } from './db';
import { sendDownloadEmail } from './mailer';
import { stkQuery } from './mpesa';
import type { CatalogBook, DownloadLink, OrderItemRow, OrderRow, PublicOrder } from './types';

// If Safaricom's callback has not arrived this long after the prompt, start asking them directly.
const RECONCILE_AFTER_SECONDS = 25;
const RECONCILE_EVERY_SECONDS = 12;

// ---------------------------------------------------------------------------
// Create and look up
// ---------------------------------------------------------------------------

// Paste this over the existing createOrder in src/orderService.ts (the imports there already cover it:
// crypto, withTransaction and CatalogBook). Do not add this file to the project.

export async function createOrder(input: {
  phone: string;
  email: string;
  books: CatalogBook[];
}): Promise<{ orderId: string; amountKes: number; reused: boolean }> {
  const amountKes = input.books.reduce((sum, book) => sum + book.priceKes, 0);
  const cartKey = input.books
    .map((book) => book.slug)
    .sort()
    .join(',');

  return withTransaction(async (client) => {
    // One request per phone number at a time. A second, simultaneous request waits here,
    // then finds the order the first one created.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [input.phone]);

    const existing = await client.query<{ id: string; amount_kes: number }>(
      `SELECT o.id, o.amount_kes
       FROM orders o
       WHERE o.phone = $1 AND o.status = 'pending' AND o.created_at > now() - interval '2 minutes'
         AND (SELECT string_agg(oi.slug, ',' ORDER BY oi.slug COLLATE "C")
              FROM order_items oi WHERE oi.order_id = o.id) = $2
       ORDER BY o.created_at DESC
       LIMIT 1`,
      [input.phone, cartKey],
    );
    const hit = existing.rows[0];
    if (hit) return { orderId: hit.id, amountKes: hit.amount_kes, reused: true };

    const orderId = crypto.randomUUID();
    await client.query('INSERT INTO orders (id, phone, email, amount_kes) VALUES ($1, $2, $3, $4)', [
      orderId,
      input.phone,
      input.email,
      amountKes,
    ]);
    for (const book of input.books) {
      await client.query(
        `INSERT INTO order_items (order_id, slug, title, price_kes, download_token)
         VALUES ($1, $2, $3, $4, $5)`,
        [orderId, book.slug, book.title, book.priceKes, crypto.randomBytes(24).toString('hex')],
      );
    }
    return { orderId, amountKes, reused: false };
  });
}

/** Stops one phone number from being spammed with prompts. */
export async function countRecentPendingForPhone(phone: string): Promise<number> {
  const result = await query<{ count: string }>(
    `SELECT count(*) FROM orders
     WHERE phone = $1 AND status = 'pending' AND created_at > now() - interval '10 minutes'`,
    [phone],
  );
  return Number(result.rows[0]?.count ?? 0);
}

export async function attachMpesaIds(
  orderId: string,
  merchantRequestId: string,
  checkoutRequestId: string,
): Promise<void> {
  await query(
    'UPDATE orders SET merchant_request_id = $2, checkout_request_id = $3 WHERE id = $1',
    [orderId, merchantRequestId, checkoutRequestId],
  );
}

export async function getOrderWithItems(
  orderId: string,
): Promise<{ order: OrderRow; items: OrderItemRow[] } | null> {
  const orderResult = await query<OrderRow>('SELECT * FROM orders WHERE id = $1', [orderId]);
  const order = orderResult.rows[0];
  if (!order) return null;

  const itemResult = await query<OrderItemRow>(
    'SELECT * FROM order_items WHERE order_id = $1 ORDER BY id',
    [orderId],
  );
  return { order, items: itemResult.rows };
}

export async function findOrderByCheckoutId(checkoutRequestId: string): Promise<OrderRow | null> {
  const result = await query<OrderRow>('SELECT * FROM orders WHERE checkout_request_id = $1', [
    checkoutRequestId,
  ]);
  return result.rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

function toDownloadLinks(items: OrderItemRow[]): DownloadLink[] {
  return items.map((item) => ({
    slug: item.slug,
    title: item.title,
    url: `${config.publicApiUrl}/api/downloads/${item.download_token}`,
  }));
}

/** What the storefront is allowed to see. Download links appear only once the order is paid. */
export function toPublicOrder(order: OrderRow, items: OrderItemRow[]): PublicOrder {
  if (order.status === 'paid') {
    return { status: 'paid', downloads: toDownloadLinks(items) };
  }
  if (order.status === 'failed') {
    return {
      status: 'failed',
      message: order.failure_message ?? 'The payment was cancelled or did not go through.',
    };
  }
  return { status: 'pending' };
}

export function friendlyFailure(code: number): string {
  switch (code) {
    case 1:
      return 'Your M-Pesa balance is too low for this payment.';
    case 1032:
      return 'The M-Pesa request was cancelled.';
    case 1037:
      return 'The M-Pesa prompt timed out. Please try again and enter your PIN quickly.';
    case 2001:
      return 'The M-Pesa PIN was wrong. Please try again.';
    default:
      return 'The payment did not go through. Please try again.';
  }
}

/** Returns true only the first time an order becomes paid. */
export async function markPaid(
  orderId: string,
  receipt: string | null,
  resultDesc: string,
): Promise<boolean> {
  const changed = await withTransaction(async (client) => {
    const update = await client.query(
      `UPDATE orders
       SET status = 'paid', paid_at = now(), mpesa_receipt = COALESCE($2, mpesa_receipt),
           result_code = 0, result_desc = $3, failure_message = NULL
       WHERE id = $1 AND status <> 'paid'`,
      [orderId, receipt, resultDesc],
    );
    if ((update.rowCount ?? 0) === 0) return false;

    await client.query(
      `UPDATE order_items SET token_expires_at = now() + make_interval(days => $2::int)
       WHERE order_id = $1`,
      [orderId, config.downloads.linkValidDays],
    );
    return true;
  });

  if (changed) {
    sendBackupEmail(orderId).catch((err: unknown) => {
      console.error(`Backup email for order ${orderId} failed:`, err instanceof Error ? err.message : err);
    });
  }
  return changed;
}

export async function markFailedByCheckoutId(
  checkoutRequestId: string,
  code: number,
  desc: string,
): Promise<void> {
  await query(
    `UPDATE orders
     SET status = 'failed', result_code = $2, result_desc = $3, failure_message = $4
     WHERE checkout_request_id = $1 AND status = 'pending'`,
    [checkoutRequestId, code, desc, friendlyFailure(code)],
  );
}

export async function markFailedById(orderId: string, message: string): Promise<void> {
  await query(
    `UPDATE orders SET status = 'failed', failure_message = $2 WHERE id = $1 AND status = 'pending'`,
    [orderId, message],
  );
}

// ---------------------------------------------------------------------------
// Backup email
// ---------------------------------------------------------------------------

async function sendBackupEmail(orderId: string): Promise<void> {
  // Claim the send first so a repeated callback cannot email the buyer twice.
  const claimed = await query<OrderRow>(
    `UPDATE orders SET email_sent_at = now()
     WHERE id = $1 AND status = 'paid' AND email_sent_at IS NULL
     RETURNING *`,
    [orderId],
  );
  const order = claimed.rows[0];
  if (!order) return;

  try {
    const found = await getOrderWithItems(orderId);
    if (!found) return;

    const result = await sendDownloadEmail({
      to: order.email,
      amountKes: order.amount_kes,
      items: toDownloadLinks(found.items),
    });
    if (result === 'skipped') {
      await query('UPDATE orders SET email_sent_at = NULL WHERE id = $1', [orderId]);
    }
  } catch (err) {
    await query('UPDATE orders SET email_sent_at = NULL WHERE id = $1', [orderId]);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Safety net for missing callbacks
// ---------------------------------------------------------------------------

/**
 * Callbacks sometimes never arrive (firewalls, host restarts). When a pending order is old enough,
 * ask Safaricom what happened. Called from the status endpoint, at most once every few seconds.
 */
export async function reconcilePendingOrder(order: OrderRow): Promise<void> {
  if (order.status !== 'pending' || !order.checkout_request_id) return;

  const ageSeconds = (Date.now() - order.created_at.getTime()) / 1000;
  if (ageSeconds < RECONCILE_AFTER_SECONDS) return;

  const claim = await query(
    `UPDATE orders SET last_queried_at = now()
     WHERE id = $1 AND status = 'pending'
       AND (last_queried_at IS NULL OR last_queried_at < now() - make_interval(secs => $2::int))`,
    [order.id, RECONCILE_EVERY_SECONDS],
  );
  if ((claim.rowCount ?? 0) === 0) return;

  try {
    const outcome = await stkQuery(order.checkout_request_id);
    if (outcome.state === 'paid') {
      await markPaid(order.id, null, 'Confirmed by status query');
    } else if (outcome.state === 'failed') {
      await markFailedByCheckoutId(order.checkout_request_id, outcome.code, outcome.desc);
    }
  } catch (err) {
    console.error(`STK query for order ${order.id} failed:`, err instanceof Error ? err.message : err);
  }
}
