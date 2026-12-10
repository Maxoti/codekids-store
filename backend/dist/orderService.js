"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrder = createOrder;
exports.countRecentPendingForPhone = countRecentPendingForPhone;
exports.attachMpesaIds = attachMpesaIds;
exports.getOrderWithItems = getOrderWithItems;
exports.findOrderByCheckoutId = findOrderByCheckoutId;
exports.toPublicOrder = toPublicOrder;
exports.friendlyFailure = friendlyFailure;
exports.markPaid = markPaid;
exports.markFailedByCheckoutId = markFailedByCheckoutId;
exports.markFailedById = markFailedById;
exports.reconcilePendingOrder = reconcilePendingOrder;
const node_crypto_1 = __importDefault(require("node:crypto"));
const config_1 = require("./config");
const db_1 = require("./db");
const mailer_1 = require("./mailer");
const mpesa_1 = require("./mpesa");
// If Safaricom's callback has not arrived this long after the prompt, start asking them directly.
const RECONCILE_AFTER_SECONDS = 25;
const RECONCILE_EVERY_SECONDS = 12;
// ---------------------------------------------------------------------------
// Create and look up
// ---------------------------------------------------------------------------
// Paste this over the existing createOrder in src/orderService.ts (the imports there already cover it:
// crypto, withTransaction and CatalogBook). Do not add this file to the project.
async function createOrder(input) {
    const amountKes = input.books.reduce((sum, book) => sum + book.priceKes, 0);
    const cartKey = input.books
        .map((book) => book.slug)
        .sort()
        .join(',');
    return (0, db_1.withTransaction)(async (client) => {
        // One request per phone number at a time. A second, simultaneous request waits here,
        // then finds the order the first one created.
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [input.phone]);
        const existing = await client.query(`SELECT o.id, o.amount_kes
       FROM orders o
       WHERE o.phone = $1 AND o.status = 'pending' AND o.created_at > now() - interval '2 minutes'
         AND (SELECT string_agg(oi.slug, ',' ORDER BY oi.slug COLLATE "C")
              FROM order_items oi WHERE oi.order_id = o.id) = $2
       ORDER BY o.created_at DESC
       LIMIT 1`, [input.phone, cartKey]);
        const hit = existing.rows[0];
        if (hit)
            return { orderId: hit.id, amountKes: hit.amount_kes, reused: true };
        const orderId = node_crypto_1.default.randomUUID();
        await client.query('INSERT INTO orders (id, phone, email, amount_kes) VALUES ($1, $2, $3, $4)', [
            orderId,
            input.phone,
            input.email,
            amountKes,
        ]);
        for (const book of input.books) {
            await client.query(`INSERT INTO order_items (order_id, slug, title, price_kes, download_token)
         VALUES ($1, $2, $3, $4, $5)`, [orderId, book.slug, book.title, book.priceKes, node_crypto_1.default.randomBytes(24).toString('hex')]);
        }
        return { orderId, amountKes, reused: false };
    });
}
/** Stops one phone number from being spammed with prompts. */
async function countRecentPendingForPhone(phone) {
    const result = await (0, db_1.query)(`SELECT count(*) FROM orders
     WHERE phone = $1 AND status = 'pending' AND created_at > now() - interval '10 minutes'`, [phone]);
    return Number(result.rows[0]?.count ?? 0);
}
async function attachMpesaIds(orderId, merchantRequestId, checkoutRequestId) {
    await (0, db_1.query)('UPDATE orders SET merchant_request_id = $2, checkout_request_id = $3 WHERE id = $1', [orderId, merchantRequestId, checkoutRequestId]);
}
async function getOrderWithItems(orderId) {
    const orderResult = await (0, db_1.query)('SELECT * FROM orders WHERE id = $1', [orderId]);
    const order = orderResult.rows[0];
    if (!order)
        return null;
    const itemResult = await (0, db_1.query)('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [orderId]);
    return { order, items: itemResult.rows };
}
async function findOrderByCheckoutId(checkoutRequestId) {
    const result = await (0, db_1.query)('SELECT * FROM orders WHERE checkout_request_id = $1', [
        checkoutRequestId,
    ]);
    return result.rows[0] ?? null;
}
// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------
function toDownloadLinks(items) {
    return items.map((item) => ({
        slug: item.slug,
        title: item.title,
        url: `${config_1.config.publicApiUrl}/api/downloads/${item.download_token}`,
    }));
}
/** What the storefront is allowed to see. Download links appear only once the order is paid. */
function toPublicOrder(order, items) {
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
function friendlyFailure(code) {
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
async function markPaid(orderId, receipt, resultDesc) {
    const changed = await (0, db_1.withTransaction)(async (client) => {
        const update = await client.query(`UPDATE orders
       SET status = 'paid', paid_at = now(), mpesa_receipt = COALESCE($2, mpesa_receipt),
           result_code = 0, result_desc = $3, failure_message = NULL
       WHERE id = $1 AND status <> 'paid'`, [orderId, receipt, resultDesc]);
        if ((update.rowCount ?? 0) === 0)
            return false;
        await client.query(`UPDATE order_items SET token_expires_at = now() + make_interval(days => $2::int)
       WHERE order_id = $1`, [orderId, config_1.config.downloads.linkValidDays]);
        return true;
    });
    if (changed) {
        sendBackupEmail(orderId).catch((err) => {
            console.error(`Backup email for order ${orderId} failed:`, err instanceof Error ? err.message : err);
        });
    }
    return changed;
}
async function markFailedByCheckoutId(checkoutRequestId, code, desc) {
    await (0, db_1.query)(`UPDATE orders
     SET status = 'failed', result_code = $2, result_desc = $3, failure_message = $4
     WHERE checkout_request_id = $1 AND status = 'pending'`, [checkoutRequestId, code, desc, friendlyFailure(code)]);
}
async function markFailedById(orderId, message) {
    await (0, db_1.query)(`UPDATE orders SET status = 'failed', failure_message = $2 WHERE id = $1 AND status = 'pending'`, [orderId, message]);
}
// ---------------------------------------------------------------------------
// Backup email
// ---------------------------------------------------------------------------
async function sendBackupEmail(orderId) {
    // Claim the send first so a repeated callback cannot email the buyer twice.
    const claimed = await (0, db_1.query)(`UPDATE orders SET email_sent_at = now()
     WHERE id = $1 AND status = 'paid' AND email_sent_at IS NULL
     RETURNING *`, [orderId]);
    const order = claimed.rows[0];
    if (!order)
        return;
    try {
        const found = await getOrderWithItems(orderId);
        if (!found)
            return;
        const result = await (0, mailer_1.sendDownloadEmail)({
            to: order.email,
            amountKes: order.amount_kes,
            items: toDownloadLinks(found.items),
        });
        if (result === 'skipped') {
            await (0, db_1.query)('UPDATE orders SET email_sent_at = NULL WHERE id = $1', [orderId]);
        }
    }
    catch (err) {
        await (0, db_1.query)('UPDATE orders SET email_sent_at = NULL WHERE id = $1', [orderId]);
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
async function reconcilePendingOrder(order) {
    if (order.status !== 'pending' || !order.checkout_request_id)
        return;
    const ageSeconds = (Date.now() - order.created_at.getTime()) / 1000;
    if (ageSeconds < RECONCILE_AFTER_SECONDS)
        return;
    const claim = await (0, db_1.query)(`UPDATE orders SET last_queried_at = now()
     WHERE id = $1 AND status = 'pending'
       AND (last_queried_at IS NULL OR last_queried_at < now() - make_interval(secs => $2::int))`, [order.id, RECONCILE_EVERY_SECONDS]);
    if ((claim.rowCount ?? 0) === 0)
        return;
    try {
        const outcome = await (0, mpesa_1.stkQuery)(order.checkout_request_id);
        if (outcome.state === 'paid') {
            await markPaid(order.id, null, 'Confirmed by status query');
        }
        else if (outcome.state === 'failed') {
            await markFailedByCheckoutId(order.checkout_request_id, outcome.code, outcome.desc);
        }
    }
    catch (err) {
        console.error(`STK query for order ${order.id} failed:`, err instanceof Error ? err.message : err);
    }
}
