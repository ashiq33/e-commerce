import argon2 from 'argon2';
import { prisma } from '../config/prisma';
import { AppError, conflict } from '../utils/errors';
import { normalizeBdPhone } from '../utils/phone';

export const hashPassword = (password: string) => argon2.hash(password, { type: argon2.argon2id });

// Used so that "unknown user" and "wrong password" take a similar amount of time.
const dummyHash = hashPassword('not-a-real-password-1');

export async function registerCustomer(input: { name: string; phone: string; email?: string; password: string }) {
  const role = await prisma.role.findUnique({ where: { name: 'CUSTOMER' } });
  if (!role) throw new AppError(500, 'Roles are not set up. Run the seed script first (npm run db:seed).', 'NO_ROLES');
  const clash = await prisma.user.findFirst({
    where: { OR: [{ phone: input.phone }, ...(input.email ? [{ email: input.email }] : [])] },
    select: { id: true },
  });
  if (clash) throw conflict('An account with this phone number or email already exists');
  return prisma.user.create({
    data: {
      name: input.name,
      phone: input.phone,
      email: input.email ?? null,
      passwordHash: await hashPassword(input.password),
      roleId: role.id,
    },
  });
}

export async function verifyLogin(identifier: string, password: string) {
  const where = identifier.includes('@')
    ? { email: identifier.trim().toLowerCase() }
    : { phone: normalizeBdPhone(identifier) ?? '__invalid__' };
  const user = await prisma.user.findUnique({ where: where as { email: string } | { phone: string } });
  if (!user) {
    await argon2.verify(await dummyHash, password).catch(() => false);
    throw new AppError(401, 'Incorrect email/phone or password', 'BAD_LOGIN');
  }
  const ok = await argon2.verify(user.passwordHash, password).catch(() => false);
  if (!ok) throw new AppError(401, 'Incorrect email/phone or password', 'BAD_LOGIN');
  if (!user.isActive) throw new AppError(403, 'This account has been disabled', 'DISABLED');
  return user;
}
