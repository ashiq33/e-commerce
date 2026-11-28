import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../config/prisma';

type Db = PrismaClient | Prisma.TransactionClient;

export async function getSettings(db: Db = prisma) {
  return db.storeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}

const blankToNull = (v: unknown) => (v === '' ? null : v);

export async function updateSettings(input: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) if (v !== undefined) data[k] = blankToNull(v);
  return prisma.storeSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
}
