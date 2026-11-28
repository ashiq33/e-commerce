import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

const make = (windowMs: number, limit: number) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    message: { error: { message: 'Too many requests, please try again later', code: 'RATE_LIMITED' } },
  });

export const globalLimiter = make(15 * 60 * 1000, 600);
export const authLimiter = make(15 * 60 * 1000, 15);
export const searchLimiter = make(60 * 1000, 120);
export const trackLimiter = make(15 * 60 * 1000, 20);
export const orderLimiter = make(60 * 60 * 1000, 30);
export const newsletterLimiter = make(60 * 60 * 1000, 10);
