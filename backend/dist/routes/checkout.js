"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkoutRouter = void 0;
const express_1 = require("express");
const catalog_1 = require("../catalog");
const http_1 = require("../http");
const mpesa_1 = require("../mpesa");
const orderService_1 = require("../orderService");
const validation_1 = require("../validation");
exports.checkoutRouter = (0, express_1.Router)();
const MAX_PENDING_PER_PHONE = 3;
// POST /api/checkout  { phone, email, slugs }  ->  { orderId }
exports.checkoutRouter.post('/', (0, http_1.asyncHandler)(async (req, res) => {
    const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
    const phone = (0, validation_1.normalizePhone)(body.phone);
    if (!phone) {
        res.status(400).json((0, http_1.errorBody)('Enter a valid Safaricom number, like 0712 345 678.'));
        return;
    }
    const emailInput = body.email;
    if (!(0, validation_1.isValidEmail)(emailInput)) {
        res.status(400).json((0, http_1.errorBody)('Enter a valid email address for the backup link.'));
        return;
    }
    const email = emailInput.trim().toLowerCase();
    const slugs = (0, validation_1.parseSlugs)(body.slugs);
    if (!slugs) {
        res.status(400).json((0, http_1.errorBody)('Your cart is empty or invalid.'));
        return;
    }
    // Prices come from the server's own catalog, never from the request.
    const books = await (0, catalog_1.getBooks)(slugs);
    if (!books) {
        res.status(400).json((0, http_1.errorBody)('One of the selected books is no longer available.'));
        return;
    }
    if ((await (0, orderService_1.countRecentPendingForPhone)(phone)) >= MAX_PENDING_PER_PHONE) {
        res
            .status(429)
            .json((0, http_1.errorBody)('Too many payment requests for this number. Please wait a few minutes.'));
        return;
    }
    const { orderId, amountKes } = await (0, orderService_1.createOrder)({ phone, email, books });
    try {
        const sent = await (0, mpesa_1.stkPush)({ phone, amountKes });
        await (0, orderService_1.attachMpesaIds)(orderId, sent.merchantRequestId, sent.checkoutRequestId);
    }
    catch (err) {
        if (err instanceof mpesa_1.MpesaError) {
            console.error(`Order ${orderId}: ${err.message}`);
            await (0, orderService_1.markFailedById)(orderId, err.userMessage);
            res.status(502).json((0, http_1.errorBody)(err.userMessage));
            return;
        }
        await (0, orderService_1.markFailedById)(orderId, 'Something went wrong. Please try again.');
        throw err;
    }
    res.status(201).json({ orderId });
}));
