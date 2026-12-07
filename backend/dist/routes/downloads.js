"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.downloadsRouter = void 0;
const express_1 = require("express");
const catalog_1 = require("../catalog");
const config_1 = require("../config");
const db_1 = require("../db");
const http_1 = require("../http");
const storage_1 = require("../storage");
const validation_1 = require("../validation");
exports.downloadsRouter = (0, express_1.Router)();
function notValid(res) {
    res
        .status(404)
        .type('text/plain')
        .send('This download link is not valid or has expired. Please contact support.');
}
// GET /api/downloads/:token  ->  302 to a short-lived signed link for the private PDF
exports.downloadsRouter.get('/:token', (0, http_1.asyncHandler)(async (req, res) => {
    const token = String(req.params.token ?? '');
    if (!validation_1.DOWNLOAD_TOKEN_PATTERN.test(token)) {
        notValid(res);
        return;
    }
    // One atomic step: the order must be paid, the link unexpired and under its download limit.
    const claimed = await (0, db_1.query)(`UPDATE order_items oi
       SET download_count = oi.download_count + 1
       FROM orders o
       WHERE oi.order_id = o.id
         AND oi.download_token = $1
         AND o.status = 'paid'
         AND oi.token_expires_at > now()
         AND oi.download_count < $2
       RETURNING oi.slug, oi.title`, [token, config_1.config.downloads.maxPerLink]);
    const item = claimed.rows[0];
    if (!item) {
        notValid(res);
        return;
    }
    const book = (0, catalog_1.getBook)(item.slug);
    if (!book) {
        console.error(`Download token for "${item.slug}" which is not in the catalog.`);
        res.status(500).type('text/plain').send('This file is unavailable. Please contact support.');
        return;
    }
    try {
        const url = await (0, storage_1.createSignedDownloadUrl)(book.privateStorageKey, item.title);
        res.set('Cache-Control', 'no-store');
        res.redirect(302, url);
    }
    catch (err) {
        // Do not use up one of the buyer's downloads when we failed to hand out the file.
        await (0, db_1.query)('UPDATE order_items SET download_count = download_count - 1 WHERE download_token = $1 AND download_count > 0', [token]);
        throw err;
    }
}));
