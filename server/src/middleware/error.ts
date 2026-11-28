import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { ZodError } from 'zod';
import { isProd } from '../config/env';
import { AppError } from '../utils/errors';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { message: 'Route not found', code: 'NOT_FOUND' } });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: { message: 'Validation failed', code: 'VALIDATION_ERROR', details: err.flatten() } });
  }
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { message: err.message, code: err.code, details: err.details } });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return res.status(409).json({ error: { message: 'A record with the same unique value already exists', code: 'DUPLICATE' } });
    if (err.code === 'P2003') return res.status(409).json({ error: { message: 'This record is linked to other data (or points to something that does not exist)', code: 'REFERENCE' } });
    if (err.code === 'P2025') return res.status(404).json({ error: { message: 'Record not found', code: 'NOT_FOUND' } });
  }
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: { message: err.message, code: 'UPLOAD_ERROR' } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { message: 'Invalid JSON body', code: 'BAD_JSON' } });
  }
  console.error(err);
  res.status(500).json({ error: { message: isProd ? 'Something went wrong' : String(err?.message ?? err), code: 'INTERNAL' } });
};
