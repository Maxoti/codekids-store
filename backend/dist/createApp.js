"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const cors_1 = __importDefault(require("cors"));
const express_1 = __importDefault(require("express"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const helmet_1 = __importDefault(require("helmet"));
const config_1 = require("./config");
const db_1 = require("./db");
const http_1 = require("./http");
const admin_1 = require("./routes/admin");
const books_1 = require("./routes/books");
const checkout_1 = require("./routes/checkout");
const downloads_1 = require("./routes/downloads");
const orders_1 = require("./routes/orders");
const payments_1 = require("./routes/payments");
function createApp() {
    const app = (0, express_1.default)();
    app.set('trust proxy', 1); // cPanel puts Apache/Passenger in front of Node
    app.disable('x-powered-by');
    app.use((0, helmet_1.default)({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
    app.use((0, cors_1.default)({
        origin(origin, callback) {
            // No Origin header = server-to-server (Safaricom callback, health checks, direct links).
            callback(null, !origin || config_1.config.frontendOrigins.includes(origin));
        },
        methods: ['GET', 'POST', 'PATCH', 'DELETE'],
        maxAge: 600,
    }));
    app.use(express_1.default.json({ limit: '50kb' }));
    app.use((0, express_rate_limit_1.default)({
        windowMs: 60_000,
        limit: 120,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: (0, http_1.errorBody)('Too many requests. Please slow down.'),
    }));
    const checkoutLimiter = (0, express_rate_limit_1.default)({
        windowMs: 15 * 60_000,
        limit: 10,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: (0, http_1.errorBody)('Too many payment attempts. Please wait a few minutes and try again.'),
    });
    app.get('/api/health', (_req, res) => {
        res.json({ ok: true });
    });
    app.get('/api/health/db', (0, http_1.asyncHandler)(async (_req, res) => {
        await (0, db_1.query)('SELECT 1');
        res.json({ ok: true, database: 'up' });
    }));
    app.use('/api/checkout', checkoutLimiter, checkout_1.checkoutRouter);
    app.use('/api/orders', orders_1.ordersRouter);
    app.use('/api/payments', payments_1.paymentsRouter);
    app.use('/api/downloads', downloads_1.downloadsRouter);
    app.use('/api/books', books_1.booksRouter);
    app.use('/api/admin', admin_1.adminRouter);
    app.use((_req, res) => {
        res.status(404).json({ message: 'Not found' });
    });
    app.use((err, _req, res, _next) => {
        if (res.headersSent)
            return;
        if (err instanceof http_1.HttpError) {
            res.status(err.status).json((0, http_1.errorBody)(err.message));
            return;
        }
        if (err instanceof SyntaxError) {
            res.status(400).json((0, http_1.errorBody)('The request was not valid.'));
            return;
        }
        console.error('Request failed:', err instanceof Error ? err.stack : err);
        res.status(500).json((0, http_1.errorBody)('Something went wrong. Please try again.'));
    });
    return app;
}
