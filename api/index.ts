// Entry point on Vercel, where the API runs as a function and dist/ is served as static files.
// Locally, server/index.ts does both jobs.
import { createApp } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import { razorpay } from '../server/payments.ts';
import { seed } from '../server/seed.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required here: a function has no lasting disk');
const db = await openDb(url);
await seed(db, { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });

export default createApp(db, razorpay(process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET));
