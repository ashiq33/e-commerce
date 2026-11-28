import type { CookieOptions, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env, isProd } from '../config/env';
import { prisma } from '../config/prisma';
import { AppError, asyncHandler, forbidden } from '../utils/errors';

export interface AuthUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  permissions: string[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const SESSION_COOKIE = 'lt_session';
const SESSION_DAYS = 7;

export function cookieOptions(withMaxAge = false): CookieOptions {
  return {
    httpOnly: true,
    secure: isProd || env.COOKIE_SAMESITE === 'none',
    sameSite: env.COOKIE_SAMESITE,
    domain: env.COOKIE_DOMAIN,
    path: '/',
    ...(withMaxAge ? { maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 } : {}),
  };
}

export function startSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: `${SESSION_DAYS}d` });
  res.cookie(SESSION_COOKIE, token, cookieOptions(true));
}

export function endSession(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

async function loadUser(req: Request): Promise<AuthUser | null> {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
    const user = await prisma.user.findUnique({
      where: { id: String(payload.sub) },
      include: { role: { include: { permissions: true } } },
    });
    if (!user || !user.isActive) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role.name,
      permissions: user.role.permissions.map((p) => p.key),
    };
  } catch {
    return null;
  }
}

export const optionalAuth = asyncHandler(async (req, _res, next) => {
  req.user = (await loadUser(req)) ?? undefined;
  next();
});

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const user = await loadUser(req);
  if (!user) throw new AppError(401, 'Please sign in to continue', 'UNAUTHENTICATED');
  req.user = user;
  next();
});

/** Staff-only. Requires every listed permission (Super Admin always passes). */
export const requirePermission = (...keys: string[]) => [
  requireAuth,
  asyncHandler((req, _res, next) => {
    const u = req.user!;
    if (u.role === 'CUSTOMER') throw forbidden();
    if (u.role === 'SUPER_ADMIN' || keys.every((k) => u.permissions.includes(k))) return next();
    throw forbidden();
  }),
];
