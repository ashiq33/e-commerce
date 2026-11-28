import { Prisma } from '@prisma/client';
import type { InventoryTxType } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError, notFound } from '../utils/errors';
import { getSettings } from './settings';

export type Tx = Prisma.TransactionClient;

/**
 * The ONLY function that changes stock. It locks the inventory row (SELECT ... FOR UPDATE), refuses to go
 * below zero, and writes an InventoryTransaction in the same database transaction.
 */
export async function changeStock(
  tx: Tx,
  a: { variantId: string; delta: number; type: InventoryTxType; reason: string; userId?: string | null; orderId?: string | null },
) {
  const rows = await tx.$queryRaw<{ quantity: number }[]>`SELECT "quantity" FROM "Inventory" WHERE "variantId" = ${a.variantId} FOR UPDATE`;
  if (rows.length === 0) throw notFound('Inventory record not found');
  const previousQty = rows[0].quantity;
  if (a.delta === 0) return { previousQty, newQty: previousQty };
  const newQty = previousQty + a.delta;
  if (newQty < 0) throw new AppError(409, 'Not enough stock', 'INSUFFICIENT_STOCK', { variantId: a.variantId, available: previousQty });

  await tx.inventory.update({ where: { variantId: a.variantId }, data: { quantity: newQty } });
  const v = await tx.productVariant.findUnique({
    where: { id: a.variantId },
    include: { product: { select: { id: true, name: true } }, color: true },
  });
  await tx.inventoryTransaction.create({
    data: {
      variantId: a.variantId,
      productId: v?.product.id ?? null,
      productName: v?.product.name ?? 'Unknown product',
      variantLabel: [v?.sizeLabel, v?.color?.name].filter(Boolean).join(' / ') || null,
      sku: v?.sku ?? '',
      type: a.type,
      change: a.delta,
      previousQty,
      newQty,
      reason: a.reason,
      userId: a.userId ?? null,
      orderId: a.orderId ?? null,
    },
  });
  return { previousQty, newQty };
}

export async function adjustStock(
  input: { variantId: string; mode: 'set' | 'add' | 'remove'; quantity: number; reason: string },
  userId: string,
) {
  return prisma.$transaction(async (tx) => {
    const cur = await tx.inventory.findUnique({ where: { variantId: input.variantId } });
    if (!cur) throw notFound('Variant not found');
    const delta = input.mode === 'set' ? input.quantity - cur.quantity : input.mode === 'add' ? input.quantity : -input.quantity;
    const type: InventoryTxType = input.mode === 'set' ? 'ADJUSTMENT' : input.mode === 'add' ? 'STOCK_IN' : 'STOCK_OUT';
    return changeStock(tx, { variantId: input.variantId, delta, type, reason: input.reason, userId });
  });
}

export async function listInventory(q: { q?: string; filter: 'all' | 'low' | 'out'; page: number; limit: number }) {
  const settings = await getSettings();
  const where: Prisma.ProductVariantWhereInput = {
    product: q.q
      ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { sku: { contains: q.q, mode: 'insensitive' } }] }
      : undefined,
    ...(q.filter === 'out' ? { inventory: { is: { quantity: 0 } } } : {}),
    ...(q.filter === 'low' ? { inventory: { is: { quantity: { gt: 0, lte: settings.lowStockThreshold } } } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.productVariant.count({ where }),
    prisma.productVariant.findMany({
      where,
      include: { product: { select: { id: true, name: true, sku: true, status: true } }, color: true, inventory: true },
      orderBy: [{ product: { name: 'asc' } }, { sortOrder: 'asc' }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
  ]);
  return {
    lowStockThreshold: settings.lowStockThreshold,
    total,
    page: q.page,
    pages: Math.max(1, Math.ceil(total / q.limit)),
    items: rows.map((v) => ({
      variantId: v.id,
      sku: v.sku,
      productId: v.product.id,
      productName: v.product.name,
      productStatus: v.product.status,
      sizeLabel: v.sizeLabel,
      color: v.color?.name ?? null,
      isActive: v.isActive,
      quantity: v.inventory?.quantity ?? 0,
    })),
  };
}

export async function listTransactions(q: { variantId?: string; productId?: string; type?: InventoryTxType; page: number; limit: number }) {
  const where: Prisma.InventoryTransactionWhereInput = { variantId: q.variantId, productId: q.productId, type: q.type };
  const [total, items] = await Promise.all([
    prisma.inventoryTransaction.count({ where }),
    prisma.inventoryTransaction.findMany({
      where,
      include: { user: { select: { name: true } }, order: { select: { orderNumber: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
  ]);
  return {
    total,
    page: q.page,
    pages: Math.max(1, Math.ceil(total / q.limit)),
    items: items.map((t) => ({
      id: t.id,
      createdAt: t.createdAt,
      productName: t.productName,
      variantLabel: t.variantLabel,
      sku: t.sku,
      type: t.type,
      previousQty: t.previousQty,
      newQty: t.newQty,
      change: t.change,
      reason: t.reason,
      admin: t.user?.name ?? null,
      orderNumber: t.order?.orderNumber ?? null,
    })),
  };
}
