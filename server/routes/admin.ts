import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin } from '../auth.ts';
import type { Db } from '../db.ts';
import { HttpError, id, parse } from '../http.ts';
import { changeStatus, listOrders } from '../orders.ts';
import { PRODUCT_FIELDS } from './catalog.ts';

const product = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(5).max(2000),
  category: z.string().trim().min(2).max(60),
  pricePaise: z.number().int().positive().max(100_000_000),
  stock: z.number().int().min(0).max(100_000),
  imageUrl: z.string().max(500).regex(/^(\/images\/[\w.-]+|https:\/\/\S+)$/, 'use an https link or /images/ file'),
  active: z.boolean(),
  mrpPaise: z.number().int().positive().max(100_000_000).nullable().default(null),
}).refine((p) => p.mrpPaise === null || p.mrpPaise > p.pricePaise, {
  path: ['mrpPaise'], message: 'must be higher than the price, or empty',
});
const discount = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'use 3 to 20 letters or digits'),
  percent: z.number().int().min(1).max(90),
  minSubtotalPaise: z.number().int().min(0).max(100_000_000),
});
const toggle = z.object({ active: z.boolean() });
const DISCOUNT_FIELDS = 'code, percent, min_subtotal_paise AS "minSubtotalPaise", active';
export const LOW_STOCK = 5;
const status = z.object({ status: z.enum(['confirmed', 'shipped', 'delivered', 'cancelled']) });

export function adminRoutes(db: Db) {
  const router = Router();
  // Every route below needs an admin session, checked on the server.
  router.use(requireAdmin);

  router.get('/summary', async (_req, res) => {
    const [totals] = await db.query(
      `SELECT count(*)::int AS orders,
         count(*) FILTER (WHERE status IN ('placed', 'confirmed'))::int AS "toShip",
         COALESCE(sum(total_paise) FILTER (WHERE status <> 'cancelled'), 0)::float8 AS "salesPaise"
       FROM orders`,
    );
    const lowStock = await db.query(
      `SELECT ${PRODUCT_FIELDS} FROM products WHERE active AND stock <= $1 ORDER BY stock, name`,
      [LOW_STOCK],
    );
    res.json({ ...totals, lowStock });
  });

  router.get('/discounts', async (_req, res) => {
    res.json({ discounts: await db.query(`SELECT ${DISCOUNT_FIELDS} FROM discount_codes ORDER BY code`) });
  });

  router.post('/discounts', async (req, res) => {
    const d = parse(discount, req.body);
    const [row] = await db.query(
      `INSERT INTO discount_codes (code, percent, min_subtotal_paise) VALUES ($1, $2, $3)
       ON CONFLICT (code) DO NOTHING RETURNING ${DISCOUNT_FIELDS}`,
      [d.code, d.percent, d.minSubtotalPaise],
    );
    if (!row) throw new HttpError(409, 'That code already exists');
    res.status(201).json({ discount: row });
  });

  router.patch('/discounts/:code', async (req, res) => {
    const [row] = await db.query(
      `UPDATE discount_codes SET active = $2 WHERE code = $1 RETURNING ${DISCOUNT_FIELDS}`,
      [String(req.params.code), parse(toggle, req.body).active],
    );
    if (!row) throw new HttpError(404, 'Code not found');
    res.json({ discount: row });
  });

  router.get('/products', async (_req, res) => {
    res.json({ products: await db.query(`SELECT ${PRODUCT_FIELDS} FROM products ORDER BY id`) });
  });

  router.post('/products', async (req, res) => {
    const p = parse(product, req.body);
    const [row] = await db.query(
      `INSERT INTO products (name, description, category, price_paise, stock, image_url, active, mrp_paise)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${PRODUCT_FIELDS}`,
      [p.name, p.description, p.category, p.pricePaise, p.stock, p.imageUrl, p.active, p.mrpPaise],
    );
    res.status(201).json({ product: row });
  });

  // Products are deactivated, not deleted, so that old orders still make sense.
  router.put('/products/:id', async (req, res) => {
    const p = parse(product, req.body);
    const [row] = await db.query(
      `UPDATE products SET name = $2, description = $3, category = $4, price_paise = $5, stock = $6,
         image_url = $7, active = $8, mrp_paise = $9 WHERE id = $1 RETURNING ${PRODUCT_FIELDS}`,
      [parse(id, req.params.id), p.name, p.description, p.category, p.pricePaise, p.stock, p.imageUrl, p.active, p.mrpPaise],
    );
    if (!row) throw new HttpError(404, 'Product not found');
    res.json({ product: row });
  });

  router.get('/orders', async (_req, res) => {
    res.json({ orders: await listOrders(db) });
  });

  router.patch('/orders/:id', async (req, res) => {
    await changeStatus(db, parse(id, req.params.id), parse(status, req.body).status);
    res.json({ ok: true });
  });

  return router;
}
