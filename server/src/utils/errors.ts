import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: string = 'ERROR',
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (m: string, details?: unknown) => new AppError(400, m, 'BAD_REQUEST', details);
export const notFound = (m = 'Not found') => new AppError(404, m, 'NOT_FOUND');
export const forbidden = (m = 'You do not have permission to do this') => new AppError(403, m, 'FORBIDDEN');
export const conflict = (m: string, details?: unknown) => new AppError(409, m, 'CONFLICT', details);

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown;

/** Lets route handlers be async without try/catch: errors flow to the error middleware. */
export const asyncHandler =
  (fn: Handler): RequestHandler =>
  (req, res, next) => {
    Promise.resolve()
      .then(() => fn(req, res, next))
      .catch(next);
  };
