import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

/** Records who did what. Never throws: a failed audit write must not break the real action. */
export async function audit(
  userId: string | null | undefined,
  action: string,
  entity: string,
  entityId?: string | null,
  meta?: Prisma.InputJsonValue,
  ip?: string,
) {
  try {
    await prisma.auditLog.create({
      data: { userId: userId ?? null, action, entity, entityId: entityId ?? null, meta: meta ?? undefined, ip },
    });
  } catch (e) {
    console.error('Audit log write failed', e);
  }
}
