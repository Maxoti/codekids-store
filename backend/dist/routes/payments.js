"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentsRouter = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const express_1 = require("express");
const config_1 = require("../config");
const http_1 = require("../http");
const orderService_1 = require("../orderService");
exports.paymentsRouter = (0, express_1.Router)();
function safeEqual(a, b) {
    const hashA = node_crypto_1.default.createHash('sha256').update(a).digest();
    const hashB = node_crypto_1.default.createHash('sha256').update(b).digest();
    return node_crypto_1.default.timingSafeEqual(hashA, hashB);
}
async function handleCallback(body) {
    const stk = body?.Body?.stkCallback;
    const checkoutRequestId = stk?.CheckoutRequestID;
    if (!stk || !checkoutRequestId) {
        console.warn('Callback ignored: no stkCallback in the body.');
        return;
    }
    const order = await (0, orderService_1.findOrderByCheckoutId)(checkoutRequestId);
    if (!order) {
        console.warn(`Callback for unknown CheckoutRequestID ${checkoutRequestId}.`);
        return;
    }
    const code = Number(stk.ResultCode);
    if (code === 0) {
        const items = stk.CallbackMetadata?.Item ?? [];
        const value = (name) => items.find((item) => item.Name === name)?.Value;
        const amount = Number(value('Amount'));
        const receipt = value('MpesaReceiptNumber');
        // Never unlock a book for less than it costs.
        if (!Number.isFinite(amount) || amount < order.amount_kes) {
            console.error(`Order ${order.id}: paid amount ${String(value('Amount'))} does not match ${order.amount_kes}. Needs a manual check.`);
            return;
        }
        await (0, orderService_1.markPaid)(order.id, typeof receipt === 'string' ? receipt : null, stk.ResultDesc ?? 'Success');
        return;
    }
    await (0, orderService_1.markFailedByCheckoutId)(checkoutRequestId, code, stk.ResultDesc ?? '');
}
// POST /api/payments/callback/:secret  - called by Safaricom with the payment result.
// The path avoids the word "mpesa" because Safaricom can reject callback URLs containing it.
exports.paymentsRouter.post('/callback/:secret', (0, http_1.asyncHandler)(async (req, res) => {
    if (!safeEqual(String(req.params.secret ?? ''), config_1.config.mpesa.callbackSecret)) {
        res.status(404).json({ message: 'Not found' });
        return;
    }
    try {
        await handleCallback(req.body);
    }
    catch (err) {
        // Always answer Safaricom; the status query will recover the order if this failed.
        console.error('Callback handling failed:', err instanceof Error ? err.message : err);
    }
    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}));
