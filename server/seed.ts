// Adds sample data to an empty database. All of it is made up.
import { hashPassword } from './auth.ts';
import type { Db } from './db.ts';

// Name, description, category, price, stock, image, list price, rating, number of reviews.
export const SAMPLE_PRODUCTS: [string, string, string, number, number, string, number, number, number][] = [
  ['Reusable Water Bottle', 'Lightweight, leak-proof 750 ml bottle for work and travel.', 'Kitchen', 69900, 40, 'bottle', 89900, 4.7, 1532],
  ['Ceramic Coffee Mug', 'Glazed 300 ml mug, microwave and dishwasher safe.', 'Kitchen', 34900, 25, 'mug', 49900, 4.6, 1105],
  ['Bamboo Chopping Board', 'Large board with a juice groove.', 'Kitchen', 54900, 30, 'board', 74900, 4.4, 389],
  ['Yoga Mat', 'Non-slip 6 mm mat with a carry strap.', 'Sports', 99900, 20, 'mat', 139900, 4.5, 910],
  ['Skipping Rope', 'Adjustable speed rope with foam handles.', 'Sports', 24900, 60, 'rope', 39900, 4.4, 844],
  ['Desk Lamp', 'LED lamp with three brightness levels.', 'Home', 129900, 15, 'lamp', 179900, 4.8, 418],
  ['Cotton Cushion Cover', 'Hand-finished 16 inch cover with a hidden zip.', 'Home', 34900, 50, 'cushion', 49900, 4.5, 298],
  ['Wall Clock', 'Silent 12 inch clock with large numerals.', 'Home', 74900, 3, 'clock', 99900, 4.6, 275],
  ['Everyday Backpack', 'Roomy 20 litre pack with a padded laptop sleeve.', 'Travel', 159900, 18, 'backpack', 219900, 4.6, 642],
  ['Wireless Headphones', 'Cushioned over-ear headphones with a braided cable.', 'Electronics', 249900, 12, 'headphones', 349900, 4.7, 1284],
  ['Hardcover Notebook', 'A5 ruled notebook with 192 pages and a ribbon marker.', 'Stationery', 39900, 80, 'notebook', 49900, 4.8, 763],
  ['Beeswax Candle', 'Hand-poured candle that burns for about 20 hours.', 'Home', 44900, 4, 'candle', 59900, 4.9, 521],
];

export async function seed(db: Db, admin?: { email?: string; password?: string }) {
  const [{ count }] = await db.query('SELECT count(*)::int AS count FROM products');
  if (count === 0) {
    for (const [name, description, category, price, stock, image, mrp, rating, reviews] of SAMPLE_PRODUCTS) {
      await db.query(
        `INSERT INTO products (name, description, category, price_paise, stock, image_url, mrp_paise, rating, review_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [name, description, category, price, stock, `/images/${image}.jpg`, mrp, rating, reviews],
      );
    }
    await db.query(
      `INSERT INTO discount_codes (code, percent, min_subtotal_paise)
       VALUES ('WELCOME10', 10, 50000) ON CONFLICT (code) DO NOTHING`,
    );
  }
  if (admin?.email && admin.password) {
    if (admin.password.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters');
    await db.query(
      `INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Store Admin', $2, 'admin')
       ON CONFLICT (email) DO NOTHING`,
      [admin.email.toLowerCase(), await hashPassword(admin.password)],
    );
  }
}
