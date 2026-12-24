import { Router } from 'express';
import { z } from 'zod';
import { requireUser } from '../auth.ts';
import type { Db } from '../db.ts';
import { HttpError, id, parse } from '../http.ts';
import { findDiscount, listOrders, placeOrder } from '../orders.ts';
import { confirmPayment, startPayment, type Gateway } from '../payments.ts';
import { priceOrder } from '../pricing.ts';

const MAX_PER_PRODUCT = 20;
const items = z
  .array(z.object({ productId: id, quantity: z.number().int().min(1).max(MAX_PER_PRODUCT) }))
  .min(1, 'your cart is empty')
  .max(50)
  // One product split over several lines must not get past the limit.
  .refine((lines) => {
    const totals = new Map<number, number>();
    for (const { productId, quantity } of lines) totals.set(productId, (totals.get(productId) ?? 0) + quantity);
    return Math.max(...totals.values()) <= MAX_PER_PRODUCT;
  }, `at most ${MAX_PER_PRODUCT} of one product`);

// Unknown fields such as a price or total are dropped by the schema.
const checkout = z.object({
  requestId: z.uuid(),
  items,
  discountCode: z.string().trim().max(30).optional(),
  paymentMethod: z.enum(['cod', 'online']).default('cod'),
  shownTotalPaise: z.number().int().min(0).optional(),
  shipping: z.object({
    name: z.string().trim().min(2).max(80),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'enter a 10-digit mobile number'),
    address: z.string().trim().min(8).max(300),
    city: z.string().trim().min(2).max(80),
    pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'enter a 6-digit PIN code'),
  }),
});
const preview = z.object({ items, discountCode: z.string().trim().min(1).max(30) });

const payment = z.object({
  paymentId: z.string().min(1).max(100),
  signature: z.string().regex(/^[0-9a-f]{64}$/, 'not a valid signature'),
});

export function orderRoutes(db: Db, gateway?: Gateway) {
  const router = Router();

  // Shows what a discount code is worth before the order is placed.
  router.post('/discounts/preview', requireUser, async (req, res) => {
    const input = parse(preview, req.body);
    const rows = await db.query('SELECT id, price_paise FROM products WHERE active AND id = ANY($1::int[])', [
      input.items.map((item) => item.productId),
    ]);
    const lines = input.items.map((item) => ({
      unitPricePaise: rows.find((row) => row.id === item.productId)?.price_paise ?? 0,
      quantity: item.quantity,
    }));
    const discount = await findDiscount(db, input.discountCode, priceOrder(lines).subtotal);
    res.json({ ...discount, ...priceOrder(lines, discount.percent) });
  });

  router.post('/orders', requireUser, async (req, res) => {
    const input = parse(checkout, req.body);
    if (input.paymentMethod === 'online' && !gateway) throw new HttpError(400, 'Online payment is not set up');
    const orderId = await placeOrder(db, req.user!.id, input);
    res.status(201).json({ orderId });
  });

  router.get('/payments/config', (_req, res) => {
    res.json({ online: Boolean(gateway) });
  });

  router.post('/orders/:id/pay', requireUser, async (req, res) => {
    if (!gateway) throw new HttpError(400, 'Online payment is not set up');
    res.json(await startPayment(db, gateway, req.user!.id, parse(id, req.params.id)));
  });

  router.post('/orders/:id/verify', requireUser, async (req, res) => {
    if (!gateway) throw new HttpError(400, 'Online payment is not set up');
    const input = parse(payment, req.body);
    await confirmPayment(db, gateway, req.user!.id, parse(id, req.params.id), input.paymentId, input.signature);
    res.json({ ok: true });
  });

  router.get('/orders', requireUser, async (req, res) => {
    res.json({ orders: await listOrders(db, req.user!.id) });
  });

  return router;
}
