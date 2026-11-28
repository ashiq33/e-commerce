import type { NextFunction, Request, Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { env, isProd } from '../config/env';
import { AppError } from '../utils/errors';

// Double-submit token: GET /api/csrf sets an HTTP-only cookie and returns the same token in JSON.
// The frontend keeps the token in memory and sends it as the X-CSRF-Token header on every POST/PUT/PATCH/DELETE.
const CSRF_COOKIE = 'lt_csrf';
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function issueCsrfToken(_req: Request, res: Response) {
  const token = randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: true,
    secure: isProd || env.COOKIE_SAMESITE === 'none',
    sameSite: env.COOKIE_SAMESITE,
    domain: env.COOKIE_DOMAIN,
    path: '/',
  });
  res.json({ csrfToken: token });
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE.has(req.method)) return next();
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.get('x-csrf-token');
  const ok =
    typeof cookie === 'string' &&
    typeof header === 'string' &&
    cookie.length === header.length &&
    timingSafeEqual(Buffer.from(cookie), Buffer.from(header));
  if (!ok) return next(new AppError(403, 'Invalid or missing CSRF token', 'CSRF'));
  next();
}
