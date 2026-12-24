import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { openDb } from './db.ts';
import { razorpay } from './payments.ts';
import { seed } from './seed.ts';

const db = await openDb(process.env.DATABASE_URL, fileURLToPath(new URL('../data/pg', import.meta.url)));
await seed(db, { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });

const port = Number(process.env.PORT) || 3000;
const server = createApp(db, razorpay(process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET)).listen(port, () => console.log(`Store running on http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => db.close().then(() => process.exit(0))));
}
