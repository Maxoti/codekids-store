"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminRouter = void 0;
// Every admin endpoint sits behind one door: the access key from the ADMIN_TOKEN setting.
const node_crypto_1 = require("node:crypto");
const express_1 = require("express");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const config_1 = require("../../config");
const http_1 = require("../../http");
const books_1 = require("./books");
const categories_1 = require("./categories");
const reports_1 = require("./reports");
exports.adminRouter = (0, express_1.Router)();
const MIN_TOKEN_LENGTH = 24;
// Only requests that fail (wrong key, bad input) count, so a person using the panel is never blocked.
const failedAttempts = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60_000,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: (0, http_1.errorBody)('Too many failed attempts. Please wait a few minutes.'),
});
function digest(value) {
    return (0, node_crypto_1.createHash)('sha256').update(value).digest();
}
function requireAdmin(req, res, next) {
    res.set('Cache-Control', 'no-store');
    const expected = config_1.config.admin.token;
    if (expected.length < MIN_TOKEN_LENGTH) {
        res
            .status(503)
            .json((0, http_1.errorBody)('The admin panel is switched off. Set ADMIN_TOKEN (24 or more characters) on the server.'));
        return;
    }
    const header = req.header('authorization') ?? '';
    const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    // Compare hashes so the check takes the same time wherever the first wrong character is.
    if (!provided || !(0, node_crypto_1.timingSafeEqual)(digest(provided), digest(expected))) {
        res.status(401).json((0, http_1.errorBody)('That access key is not correct.'));
        return;
    }
    next();
}
exports.adminRouter.use(failedAttempts, requireAdmin);
// GET /api/admin/session  ->  { ok: true }  (the login screen uses this to test a key)
exports.adminRouter.get('/session', (_req, res) => {
    res.json({ ok: true });
});
exports.adminRouter.use('/books', books_1.adminBooksRouter);
exports.adminRouter.use('/categories', categories_1.adminCategoriesRouter);
exports.adminRouter.use(reports_1.adminReportsRouter);
