// Adds sample data to an empty database. All of it is made up.
import { hashPassword } from './auth.ts';
import type { Db } from './db.ts';

export const SAMPLE_PRODUCTS: [string, string, string, number, number, string][] = [
  ['Reusable Water Bottle', 'Lightweight, leak-proof 750 ml bottle for work and travel.', 'Kitchen', 69900, 40, 'bottle'],
  ['Ceramic Coffee Mug', 'Glazed 300 ml mug, microwave and dishwasher safe.', 'Kitchen', 34900, 25, 'mug'],
  ['Bamboo Chopping Board', 'Large board with a juice groove.', 'Kitchen', 54900, 30, 'board'],
  ['Yoga Mat', 'Non-slip 6 mm mat with a carry strap.', 'Sports', 99900, 20, 'mat'],
  ['Skipping Rope', 'Adjustable speed rope with foam handles.', 'Sports', 24900, 60, 'rope'],
  ['Desk Lamp', 'LED lamp with three brightness levels.', 'Home', 129900, 15, 'lamp'],
  ['Cotton Cushion Cover', 'Hand-finished 16 inch cover with a hidden zip.', 'Home', 34900, 50, 'cushion'],
  ['Wall Clock', 'Silent 12 inch clock with large numerals.', 'Home', 74900, 3, 'clock'],
  ['Everyday Backpack', 'Roomy 20 litre pack with a padded laptop sleeve.', 'Travel', 159900, 18, 'backpack'],
  ['Wireless Headphones', 'Cushioned over-ear headphones with a braided cable.', 'Electronics', 249900, 12, 'headphones'],
  ['Hardcover Notebook', 'A5 ruled notebook with 192 pages and a ribbon marker.', 'Stationery', 39900, 80, 'notebook'],
  ['Beeswax Candle', 'Hand-poured candle that burns for about 20 hours.', 'Home', 44900, 4, 'candle'],
];

export async function seed(db: Db, admin?: { email?: string; password?: string }) {
  const [{ count }] = await db.query('SELECT count(*)::int AS count FROM products');
  if (count === 0) {
    for (const [name, description, category, price, stock, image] of SAMPLE_PRODUCTS) {
      await db.query(
        `INSERT INTO products (name, description, category, price_paise, stock, image_url)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [name, description, category, price, stock, `/images/${image}.jpg`],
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
