import { Router } from 'express';
import { asyncHandler, errorBody } from '../http';
import { getOrderWithItems, reconcilePendingOrder, toPublicOrder } from '../orderService';
import { UUID_PATTERN } from '../validation';

export const ordersRouter = Router();

// GET /api/orders/:id  ->  { status, message?, downloads? }
// The storefront polls this every few seconds while the buyer enters their PIN.
ordersRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id ?? '');
    if (!UUID_PATTERN.test(id)) {
      res.status(404).json(errorBody('Order not found.'));
      return;
    }

    let found = await getOrderWithItems(id);
    if (found && found.order.status === 'pending') {
      await reconcilePendingOrder(found.order);
      found = await getOrderWithItems(id);
    }
    if (!found) {
      res.status(404).json(errorBody('Order not found.'));
      return;
    }

    res.set('Cache-Control', 'no-store');
    res.json(toPublicOrder(found.order, found.items));
  }),
);
