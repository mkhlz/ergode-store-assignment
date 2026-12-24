import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { loadUser } from './auth.ts';
import type { Db } from './db.ts';
import { HttpError } from './http.ts';
import type { Gateway } from './payments.ts';
import { accountRoutes } from './routes/account.ts';
import { adminRoutes } from './routes/admin.ts';
import { catalogRoutes } from './routes/catalog.ts';
import { orderRoutes } from './routes/orders.ts';

export function createApp(db: Db, gateway?: Gateway) {
  const app = express();
  // Behind a host's proxy, this makes the rate limit see each visitor's own address.
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          imgSrc: ["'self'", 'https:'],
          // The payment window is loaded from Razorpay.
          scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
          frameSrc: ['https://api.razorpay.com', 'https://checkout.razorpay.com'],
          connectSrc: ["'self'", 'https://*.razorpay.com'],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );

  // Cross-site forms cannot send JSON, so requiring it blocks forged requests (with SameSite cookies).
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) && !req.is('application/json')) {
      throw new HttpError(415, 'Send JSON');
    }
    next();
  });
  app.use('/api', express.json({ limit: '50kb' }), loadUser(db));
  app.use('/api', accountRoutes(db), catalogRoutes(db), orderRoutes(db, gateway));
  app.use('/api/admin', adminRoutes(db));
  app.use('/api', () => {
    throw new HttpError(404, 'Not found');
  });

  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  if (existsSync(dist)) {
    app.use(express.static(dist));
    // Any other address is a page of the React app.
    app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: dist }));
  }

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof HttpError) return void res.status(error.status).json({ error: error.message });
    if (error?.type === 'entity.parse.failed') return void res.status(400).json({ error: 'Invalid JSON' });
    // Details go to the server log only.
    console.error(error);
    res.status(500).json({ error: 'Something went wrong' });
  };
  app.use(onError);
  return app;
}
