import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { HttpError, id, parse } from '../http.ts';

export const PRODUCT_FIELDS =
  `id, name, description, category, price_paise AS "pricePaise", stock, image_url AS "imageUrl", active,
   mrp_paise AS "mrpPaise", rating::float8 AS rating, review_count AS "reviewCount"`;

const search = z.object({ q: z.string().max(100).default(''), category: z.string().max(60).default('') });

export function catalogRoutes(db: Db) {
  const router = Router();

  router.get('/products', async (req, res) => {
    const { q, category } = parse(search, req.query);
    // Treat % and _ typed by the user as ordinary characters.
    const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const products = await db.query(
      `SELECT ${PRODUCT_FIELDS} FROM products
       WHERE active AND (name ILIKE $1 OR description ILIKE $1) AND ($2 = '' OR category = $2)
       ORDER BY price_paise DESC, id`,
      [pattern, category],
    );
    const categories = await db.query('SELECT DISTINCT category FROM products WHERE active ORDER BY category');
    res.json({ products, categories: categories.map((row) => row.category) });
  });

  router.get('/products/:id', async (req, res) => {
    const [product] = await db.query(`SELECT ${PRODUCT_FIELDS} FROM products WHERE id = $1 AND active`, [
      parse(id, req.params.id),
    ]);
    if (!product) throw new HttpError(404, 'Product not found');
    res.json({ product });
  });

  return router;
}
