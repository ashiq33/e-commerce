import { Router } from 'express';
import { prisma } from '../config/prisma';
import { authLimiter } from '../middleware/rateLimit';
import { endSession, optionalAuth, requireAuth, startSession } from '../middleware/auth';
import { issueCsrfToken } from '../middleware/csrf';
import { hashPassword, registerCustomer, verifyLogin } from '../services/auth';
import { audit } from '../services/audit';
import { AppError, asyncHandler } from '../utils/errors';
import { changePasswordSchema, loginSchema, profileSchema, registerSchema } from '../validators';
import argon2 from 'argon2';

const r = Router();

r.get('/csrf', issueCsrfToken);

r.post('/auth/register', authLimiter, asyncHandler(async (req, res) => {
  const user = await registerCustomer(registerSchema.parse(req.body));
  startSession(res, user.id);
  res.status(201).json({ user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: 'CUSTOMER', permissions: [] } });
}));

r.post('/auth/login', authLimiter, asyncHandler(async (req, res) => {
  const { identifier, password } = loginSchema.parse(req.body);
  const user = await verifyLogin(identifier, password);
  startSession(res, user.id);
  const full = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { role: { include: { permissions: true } } } });
  await audit(user.id, 'auth.login', 'User', user.id, undefined, req.ip);
  res.json({ user: { id: full.id, name: full.name, email: full.email, phone: full.phone, role: full.role.name, permissions: full.role.permissions.map((p) => p.key) } });
}));

r.post('/auth/logout', (_req, res) => {
  endSession(res);
  res.json({ ok: true });
});

r.get('/auth/me', optionalAuth, (req, res) => {
  res.json({ user: req.user ?? null });
});

r.patch('/auth/profile', requireAuth, asyncHandler(async (req, res) => {
  const input = profileSchema.parse(req.body);
  const user = await prisma.user.update({ where: { id: req.user!.id }, data: { name: input.name, email: input.email === undefined ? undefined : input.email } });
  res.json({ user: { id: user.id, name: user.name, email: user.email, phone: user.phone } });
}));

r.post('/auth/change-password', requireAuth, authLimiter, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await argon2.verify(user.passwordHash, currentPassword).catch(() => false))) throw new AppError(400, 'Current password is incorrect', 'BAD_PASSWORD');
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await audit(user.id, 'auth.password_change', 'User', user.id, undefined, req.ip);
  res.json({ ok: true });
}));

export default r;
