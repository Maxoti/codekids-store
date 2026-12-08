"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminReportsRouter = void 0;
// Read-only numbers for the admin panel: orders, customers and sales.
const express_1 = require("express");
const db_1 = require("../../db");
const http_1 = require("../../http");
exports.adminReportsRouter = (0, express_1.Router)();
const TIME_ZONE = 'Africa/Nairobi';
const PAGE_SIZE = 25;
function escapeLike(value) {
    return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}
function intParam(value, fallback, max) {
    const n = typeof value === 'string' ? Number.parseInt(value, 10) : Number.NaN;
    if (!Number.isFinite(n) || n < 0)
        return fallback;
    return Math.min(n, max);
}
// GET /api/admin/orders?status=paid|pending|failed&q=text&page=1
exports.adminReportsRouter.get('/orders', (0, http_1.asyncHandler)(async (req, res) => {
    const status = ['paid', 'pending', 'failed'].includes(String(req.query.status))
        ? String(req.query.status)
        : null;
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    const like = search ? `%${escapeLike(search)}%` : null;
    const page = Math.max(1, intParam(req.query.page, 1, 10_000));
    const where = `($1::text IS NULL OR o.status = $1)
      AND ($2::text IS NULL OR o.phone ILIKE $2 OR o.email ILIKE $2 OR o.mpesa_receipt ILIKE $2)`;
    const totalResult = await (0, db_1.query)(`SELECT count(*)::int AS n FROM orders o WHERE ${where}`, [status, like]);
    const rows = await (0, db_1.query)(`SELECT o.id, o.phone, o.email, o.amount_kes, o.status, o.mpesa_receipt, o.failure_message,
              o.created_at, o.paid_at,
              COALESCE(
                json_agg(json_build_object('slug', oi.slug, 'title', oi.title, 'priceKes', oi.price_kes)
                         ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL),
                '[]'::json) AS items
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE ${where}
       GROUP BY o.id
       ORDER BY o.created_at DESC
       LIMIT ${PAGE_SIZE} OFFSET $3`, [status, like, (page - 1) * PAGE_SIZE]);
    res.json({
        total: totalResult.rows[0]?.n ?? 0,
        page,
        pageSize: PAGE_SIZE,
        orders: rows.rows.map((row) => ({
            id: row.id,
            phone: row.phone,
            email: row.email,
            amountKes: row.amount_kes,
            status: row.status,
            receipt: row.mpesa_receipt,
            failureMessage: row.failure_message,
            createdAt: row.created_at.toISOString(),
            paidAt: row.paid_at ? row.paid_at.toISOString() : null,
            items: row.items,
        })),
    });
}));
// GET /api/admin/customers  ->  buyers grouped by phone number
exports.adminReportsRouter.get('/customers', (0, http_1.asyncHandler)(async (_req, res) => {
    const result = await (0, db_1.query)(`SELECT phone,
              (array_agg(email ORDER BY created_at DESC))[1] AS email,
              count(*)::int AS orders,
              (count(*) FILTER (WHERE status = 'paid'))::int AS paid_orders,
              COALESCE(sum(amount_kes) FILTER (WHERE status = 'paid'), 0)::int AS total_spent,
              max(created_at) AS last_order_at
       FROM orders
       GROUP BY phone
       ORDER BY max(created_at) DESC
       LIMIT 500`);
    res.json({
        customers: result.rows.map((row) => ({
            phone: row.phone,
            email: row.email,
            orders: row.orders,
            paidOrders: row.paid_orders,
            totalSpentKes: row.total_spent,
            lastOrderAt: row.last_order_at.toISOString(),
        })),
    });
}));
// GET /api/admin/stats  ->  headline numbers, a 30 day sales series and top books
exports.adminReportsRouter.get('/stats', (0, http_1.asyncHandler)(async (_req, res) => {
    const totals = await (0, db_1.query)(`SELECT
         COALESCE(sum(amount_kes) FILTER (WHERE status = 'paid'), 0)::int AS revenue,
         (count(*) FILTER (WHERE status = 'paid'))::int AS paid_orders,
         (count(*) FILTER (WHERE status = 'pending'))::int AS pending_orders,
         (count(*) FILTER (WHERE status = 'failed'))::int AS failed_orders,
         (count(DISTINCT phone) FILTER (WHERE status = 'paid'))::int AS customers,
         COALESCE(sum(amount_kes) FILTER (WHERE status = 'paid'
           AND (paid_at AT TIME ZONE '${TIME_ZONE}')::date = (now() AT TIME ZONE '${TIME_ZONE}')::date), 0)::int AS revenue_today,
         COALESCE(sum(amount_kes) FILTER (WHERE status = 'paid' AND paid_at > now() - interval '7 days'), 0)::int AS revenue_7d,
         COALESCE(sum(amount_kes) FILTER (WHERE status = 'paid' AND paid_at > now() - interval '30 days'), 0)::int AS revenue_30d
       FROM orders`);
    const catalog = await (0, db_1.query)(`SELECT count(*)::int AS total, (count(*) FILTER (WHERE status = 'published'))::int AS published
       FROM books`).catch(() => null);
    const daily = await (0, db_1.query)(`WITH days AS (
         SELECT generate_series(
           (now() AT TIME ZONE '${TIME_ZONE}')::date - 29,
           (now() AT TIME ZONE '${TIME_ZONE}')::date,
           interval '1 day')::date AS day
       )
       SELECT d.day::text AS date,
              COALESCE(sum(o.amount_kes), 0)::int AS revenue,
              count(o.id)::int AS orders
       FROM days d
       LEFT JOIN orders o
         ON o.status = 'paid' AND (o.paid_at AT TIME ZONE '${TIME_ZONE}')::date = d.day
       GROUP BY d.day
       ORDER BY d.day`);
    const perBook = await (0, db_1.query)(`SELECT oi.slug, max(oi.title) AS title, count(*)::int AS units, sum(oi.price_kes)::int AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id AND o.status = 'paid'
       GROUP BY oi.slug
       ORDER BY revenue DESC, units DESC
       LIMIT 10`);
    const recent = await (0, db_1.query)(`SELECT o.id, o.phone, o.amount_kes, o.status, o.created_at,
              COALESCE(array_agg(oi.title ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL), '{}') AS titles
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       GROUP BY o.id
       ORDER BY o.created_at DESC
       LIMIT 6`);
    const t = totals.rows[0];
    res.json({
        totals: {
            revenueKes: t?.revenue ?? 0,
            paidOrders: t?.paid_orders ?? 0,
            pendingOrders: t?.pending_orders ?? 0,
            failedOrders: t?.failed_orders ?? 0,
            customers: t?.customers ?? 0,
            revenueTodayKes: t?.revenue_today ?? 0,
            revenue7dKes: t?.revenue_7d ?? 0,
            revenue30dKes: t?.revenue_30d ?? 0,
            booksTotal: catalog?.rows[0]?.total ?? 0,
            booksPublished: catalog?.rows[0]?.published ?? 0,
        },
        daily: daily.rows.map((row) => ({ date: row.date, revenueKes: row.revenue, orders: row.orders })),
        topBooks: perBook.rows.map((row) => ({
            slug: row.slug,
            title: row.title,
            units: row.units,
            revenueKes: row.revenue,
        })),
        recentOrders: recent.rows.map((row) => ({
            id: row.id,
            phone: row.phone,
            amountKes: row.amount_kes,
            status: row.status,
            createdAt: row.created_at.toISOString(),
            titles: row.titles,
        })),
    });
}));
