import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../config/prisma';
import { cache } from '../utils/cache';

type Db = PrismaClient | Prisma.TransactionClient;
const SETTINGS_KEY = 'store:settings';

export async function getSettings(db: Db = prisma) {
  if (db === prisma) {
    return cache.getOrSet(SETTINGS_KEY, 60_000, async () => {
      const existing = await prisma.storeSettings.findUnique({ where: { id: 1 } });
      if (existing) return existing;
      return prisma.storeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
    });
  }
  const existing = await db.storeSettings.findUnique({ where: { id: 1 } });
  return existing ?? db.storeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}

const blankToNull = (v: unknown) => (v === '' ? null : v);

export async function updateSettings(input: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) if (v !== undefined) data[k] = blankToNull(v);
  const updated = await prisma.storeSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
  cache.invalidate(SETTINGS_KEY);
  cache.invalidate('admin:dashboard');
  return updated;
}
