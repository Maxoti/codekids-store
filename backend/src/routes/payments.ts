import crypto from 'node:crypto';
import { Router } from 'express';
import { config } from '../config';
import { asyncHandler } from '../http';
import { findOrderByCheckoutId, markFailedByCheckoutId, markPaid } from '../orderService';
import type { StkCallbackBody } from '../types';

export const paymentsRouter = Router();

function safeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function handleCallback(body: StkCallbackBody | undefined): Promise<void> {
  const stk = body?.Body?.stkCallback;
  const checkoutRequestId = stk?.CheckoutRequestID;
  if (!stk || !checkoutRequestId) {
    console.warn('Callback ignored: no stkCallback in the body.');
    return;
  }

  const order = await findOrderByCheckoutId(checkoutRequestId);
  if (!order) {
    console.warn(`Callback for unknown CheckoutRequestID ${checkoutRequestId}.`);
    return;
  }

  const code = Number(stk.ResultCode);

  if (code === 0) {
    const items = stk.CallbackMetadata?.Item ?? [];
    const value = (name: string) => items.find((item) => item.Name === name)?.Value;
    const amount = Number(value('Amount'));
    const receipt = value('MpesaReceiptNumber');

    // Never unlock a book for less than it costs.
    if (!Number.isFinite(amount) || amount < order.amount_kes) {
      console.error(
        `Order ${order.id}: paid amount ${String(value('Amount'))} does not match ${order.amount_kes}. Needs a manual check.`,
      );
      return;
    }

    await markPaid(
      order.id,
      typeof receipt === 'string' ? receipt : null,
      stk.ResultDesc ?? 'Success',
    );
    return;
  }

  await markFailedByCheckoutId(checkoutRequestId, code, stk.ResultDesc ?? '');
}

// POST /api/payments/callback/:secret  - called by Safaricom with the payment result.
// The path avoids the word "mpesa" because Safaricom can reject callback URLs containing it.
paymentsRouter.post(
  '/callback/:secret',
  asyncHandler(async (req, res) => {
    if (!safeEqual(String(req.params.secret ?? ''), config.mpesa.callbackSecret)) {
      res.status(404).json({ message: 'Not found' });
      return;
    }

    try {
      await handleCallback(req.body as StkCallbackBody | undefined);
    } catch (err) {
      // Always answer Safaricom; the status query will recover the order if this failed.
      console.error('Callback handling failed:', err instanceof Error ? err.message : err);
    }

    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }),
);
