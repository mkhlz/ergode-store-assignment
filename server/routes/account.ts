import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { endSession, hashPassword, startSession, verifyPassword } from '../auth.ts';
import type { Db } from '../db.ts';
import { HttpError, parse } from '../http.ts';

const email = z.string().trim().toLowerCase().pipe(z.email().max(200));
const registration = z.object({
  name: z.string().trim().min(2).max(80),
  email,
  password: z.string().min(8, 'use at least 8 characters').max(200),
});
const credentials = z.object({ email, password: z.string().min(1).max(200) });

export function accountRoutes(db: Db) {
  const router = Router();
  // Slows down password guessing.
  const limit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in a few minutes.' },
  });

  router.get('/me', (req, res) => {
    res.json({ user: req.user ?? null });
  });

  router.post('/register', limit, async (req, res) => {
    const input = parse(registration, req.body);
    // The role is never read from the request: every registration is a customer.
    const [user] = await db.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role`,
      [input.name, input.email, await hashPassword(input.password)],
    );
    if (!user) throw new HttpError(409, 'An account with this email already exists');
    await startSession(db, res, user.id);
    res.status(201).json({ user });
  });

  router.post('/login', limit, async (req, res) => {
    const input = parse(credentials, req.body);
    const [row] = await db.query('SELECT * FROM users WHERE email = $1', [input.email]);
    if (!row || !(await verifyPassword(input.password, row.password_hash))) {
      throw new HttpError(401, 'Wrong email or password');
    }
    await startSession(db, res, row.id);
    res.json({ user: { id: row.id, email: row.email, name: row.name, role: row.role } });
  });

  router.post('/logout', async (req, res) => {
    await endSession(db, req, res);
    res.json({ ok: true });
  });

  return router;
}
