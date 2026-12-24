import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, RequestHandler, Response } from 'express';
import type { Db } from './db.ts';
import { HttpError } from './http.ts';

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const COOKIE = 'session';
const SESSION_DAYS = 7;

export type User = { id: number; email: string; name: string; role: 'customer' | 'admin' };

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt, 64)).toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':');
  const actual = await derive(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex'));
}

// Only a hash of the session token is stored, so a leaked table cannot be used to log in.
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function readToken(req: Request): string | undefined {
  return req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`))?.[1];
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
});

export async function startSession(db: Db, res: Response, userId: number): Promise<void> {
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    sha256(token), userId, expires.toISOString(),
  ]);
  res.cookie(COOKIE, token, { ...cookieOptions(), expires });
}

export async function endSession(db: Db, req: Request, res: Response): Promise<void> {
  const token = readToken(req);
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
  res.clearCookie(COOKIE, cookieOptions());
}

/** Sets req.user when the request carries a valid session cookie. */
export function loadUser(db: Db): RequestHandler {
  return async (req, _res, next) => {
    const token = readToken(req);
    if (token) {
      const [user] = await db.query<User>(
        `SELECT u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [sha256(token)],
      );
      req.user = user;
    }
    next();
  };
}

export const requireUser: RequestHandler = (req, _res, next) => {
  if (!req.user) throw new HttpError(401, 'Please sign in');
  next();
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) throw new HttpError(401, 'Please sign in');
  if (req.user.role !== 'admin') throw new HttpError(403, 'Admins only');
  next();
};
