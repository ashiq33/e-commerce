import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import { prisma } from '../config/prisma';
import { D, money } from '../utils/money';
import { computeTotals, effectiveUnitPrice } from '../utils/pricing';
import { getSettings } from './settings';

type Db = PrismaClient | Prisma.TransactionClient;
export interface CartInputItem {
  variantId: string;
  quantity: number;
}

export function isInsideChittagong(district?: string | null) {
  const d = (district ?? '').trim().toLowerCase();
  return d === 'chittagong' || d === 'chattogram';
}

/**
 * Loads current prices/stock from the database for the requested variants. The browser never decides
 * a price or stock level: whatever it sends is only a list of (variantId, quantity).
 */
export async function loadLines(db: Db, items: CartInputItem[]) {
  const merged = new Map<string, number>();
  for (const it of items) merged.set(it.variantId, Math.min(20, (merged.get(it.variantId) ?? 0) + it.quantity));

  const variants = await db.productVariant.findMany({
    where: { id: { in: [...merged.keys()] } },
    include: {
      product: { include: { images: { orderBy: { sortOrder: 'asc' }, take: 3 } } },
      color: true,
      inventory: true,
    },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));

  return [...merged.entries()].map(([variantId, quantity]) => {
    const v = byId.get(variantId);
    if (!v || !v.isActive || v.product.status !== 'ACTIVE') {
      return { variantId, quantity, variant: null, unitPrice: D(0), stock: 0, isPreOrder: false, issue: 'This item is no longer available' as string | null };
    }
    const stock = v.inventory?.quantity ?? 0;
    const isPreOrder = v.product.isPreOrder;
    const issue = isPreOrder ? null : stock === 0 ? 'Out of stock' : stock < quantity ? `Only ${stock} left in stock` : null;
    return {
      variantId,
      quantity,
      variant: v,
      unitPrice: effectiveUnitPrice({ variantPrice: v.price, salePrice: v.product.salePrice, regularPrice: v.product.regularPrice }),
      stock,
      isPreOrder,
      issue,
    };
  });
}

export type Line = Awaited<ReturnType<typeof loadLines>>[number];

export async function validateCoupon(db: Db, code: string, subtotal: Prisma.Decimal) {
  const coupon = await db.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
  const now = new Date();
  if (!coupon || !coupon.isActive) return { coupon: null, error: 'Invalid coupon code' };
  if (coupon.startsAt && coupon.startsAt > now) return { coupon: null, error: 'This coupon is not active yet' };
  if (coupon.expiresAt && coupon.expiresAt < now) return { coupon: null, error: 'This coupon has expired' };
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) return { coupon: null, error: 'This coupon has been fully used' };
  if (coupon.minOrder && subtotal.lt(coupon.minOrder)) return { coupon: null, error: `Minimum order for this coupon is ৳${coupon.minOrder.toFixed(0)}` };
  return { coupon, error: null };
}

/** Cart preview used by the cart page and checkout summary (never throws for stock problems; reports them). */
export async function validateCart(items: CartInputItem[], opts: { district?: string; couponCode?: string }) {
  const [lines, settings] = await Promise.all([loadLines(prisma, items), getSettings()]);
  const usable = lines
    .filter((l) => l.variant && (l.isPreOrder || l.stock > 0))
    .map((l) => ({ unitPrice: l.unitPrice, quantity: l.isPreOrder ? l.quantity : Math.min(l.quantity, l.stock) }));

  const preSubtotal = usable.reduce((s, l) => s.plus(l.unitPrice.times(l.quantity)), D(0));
  let couponResult: { coupon: Awaited<ReturnType<typeof validateCoupon>>['coupon']; error: string | null } = { coupon: null, error: null };
  if (opts.couponCode) couponResult = await validateCoupon(prisma, opts.couponCode, preSubtotal);

  const hasPreOrder = lines.some((l) => l.variant && l.isPreOrder);
  const totals = computeTotals({
    lines: usable,
    coupon: couponResult.coupon,
    isDhaka: isInsideChittagong(opts.district),
    delivery: { dhaka: settings.deliveryChargeDhaka, outside: settings.deliveryChargeOutside, freeThreshold: settings.freeDeliveryThreshold },
  });

  const netProductTotal = totals.subtotal.minus(totals.discount);
  const advanceAmount = hasPreOrder ? money((netProductTotal.isNegative() ? D(0) : netProductTotal).dividedBy(2)) : D(0);
  const dueAmount = money(totals.total.minus(advanceAmount));

  return {
    ok: lines.every((l) => !l.issue),
    hasPreOrder,
    advanceAmount,
    dueAmount,
    lines: lines.map((l) => ({
      variantId: l.variantId,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      lineTotal: l.unitPrice.times(l.quantity),
      stock: l.stock,
      isPreOrder: l.isPreOrder,
      issue: l.issue,
      productId: l.variant?.product.id ?? null,
      name: l.variant?.product.name ?? null,
      slug: l.variant?.product.slug ?? null,
      image: l.variant?.product.images.find((i) => i.colorId && i.colorId === l.variant?.colorId)?.url ?? l.variant?.product.images[0]?.url ?? null,
      sizeLabel: l.variant?.sizeLabel ?? null,
      colorName: l.variant?.color?.name ?? null,
    })),
    couponError: couponResult.error,
    couponCode: couponResult.coupon?.code ?? null,
    ...totals,
    freeDeliveryThreshold: settings.freeDeliveryThreshold,
  };
}
