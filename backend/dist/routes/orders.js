"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ordersRouter = void 0;
const express_1 = require("express");
const http_1 = require("../http");
const orderService_1 = require("../orderService");
const validation_1 = require("../validation");
exports.ordersRouter = (0, express_1.Router)();
// GET /api/orders/:id  ->  { status, message?, downloads? }
// The storefront polls this every few seconds while the buyer enters their PIN.
exports.ordersRouter.get('/:id', (0, http_1.asyncHandler)(async (req, res) => {
    const id = String(req.params.id ?? '');
    if (!validation_1.UUID_PATTERN.test(id)) {
        res.status(404).json((0, http_1.errorBody)('Order not found.'));
        return;
    }
    let found = await (0, orderService_1.getOrderWithItems)(id);
    if (found && found.order.status === 'pending') {
        await (0, orderService_1.reconcilePendingOrder)(found.order);
        found = await (0, orderService_1.getOrderWithItems)(id);
    }
    if (!found) {
        res.status(404).json((0, http_1.errorBody)('Order not found.'));
        return;
    }
    res.set('Cache-Control', 'no-store');
    res.json((0, orderService_1.toPublicOrder)(found.order, found.items));
}));
