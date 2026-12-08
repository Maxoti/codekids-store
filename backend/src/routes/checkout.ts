import { Router } from 'express';
import { getBooks } from '../catalog';
import { asyncHandler, errorBody } from '../http';
import { MpesaError, stkPush } from '../mpesa';
import {
  attachMpesaIds,
  countRecentPendingForPhone,
  createOrder,
  markFailedById,
} from '../orderService';
import { isValidEmail, normalizePhone, parseSlugs } from '../validation';

export const checkoutRouter = Router();

const MAX_PENDING_PER_PHONE = 3;

// POST /api/checkout  { phone, email, slugs }  ->  { orderId }
checkoutRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body: Record<string, unknown> =
      typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};

    const phone = normalizePhone(body.phone);
    if (!phone) {
      res.status(400).json(errorBody('Enter a valid Safaricom number, like 0712 345 678.'));
      return;
    }

    const emailInput = body.email;
    if (!isValidEmail(emailInput)) {
      res.status(400).json(errorBody('Enter a valid email address for the backup link.'));
      return;
    }
    const email = emailInput.trim().toLowerCase();

    const slugs = parseSlugs(body.slugs);
    if (!slugs) {
      res.status(400).json(errorBody('Your cart is empty or invalid.'));
      return;
    }

    // Prices come from the server's own catalog, never from the request.
    const books = await getBooks(slugs);
    if (!books) {
      res.status(400).json(errorBody('One of the selected books is no longer available.'));
      return;
    }

    if ((await countRecentPendingForPhone(phone)) >= MAX_PENDING_PER_PHONE) {
      res
        .status(429)
        .json(errorBody('Too many payment requests for this number. Please wait a few minutes.'));
      return;
    }

    const { orderId, amountKes } = await createOrder({ phone, email, books });

    try {
      const sent = await stkPush({ phone, amountKes });
      await attachMpesaIds(orderId, sent.merchantRequestId, sent.checkoutRequestId);
    } catch (err) {
      if (err instanceof MpesaError) {
        console.error(`Order ${orderId}: ${err.message}`);
        await markFailedById(orderId, err.userMessage);
        res.status(502).json(errorBody(err.userMessage));
        return;
      }
      await markFailedById(orderId, 'Something went wrong. Please try again.');
      throw err;
    }

    res.status(201).json({ orderId });
  }),
);
