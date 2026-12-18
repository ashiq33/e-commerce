import { Prisma } from '@prisma/client';
import type { OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { prisma } from '../config/prisma';
import { isPaymentMethodAvailable } from '../config/payments';
import { AppError, conflict, forbidden, notFound } from '../utils/errors';
import { dhakaYmd } from '../utils/dates';
import { toCsv } from '../utils/csv';
import { escapeHtml } from '../utils/html';
import { D, formatBDT, money } from '../utils/money';
import { normalizeBdPhone } from '../utils/phone';
import { computeTotals } from '../utils/pricing';
import type { OrderInput } from '../validators';
import { audit } from './audit';
import { createBkashPayment, isBkashApiConfigured } from './bkash';
import { isInsideChittagong, loadLines, validateCoupon } from './cart';
import { changeStock, type Tx } from './inventory';
import { getSettings } from './settings';

const DEDUCT_STATES: OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'];
const RESTORE_STATES: OrderStatus[] = ['CANCELLED', 'RETURNED'];

export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'SHIPPED', 'CANCELLED'],
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'RETURNED', 'CANCELLED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generateOrderNumber(now = new Date()): string {
  const ymd = dhakaYmd(now).slice(2).replace(/-/g, '');
  let rand = '';
  for (const b of randomBytes(6)) rand += ALPHABET[b % 32];
  return `LT-${ymd}-${rand}`;
}

export async function createOrder(input: OrderInput, userId?: string) {
  let createdOrder: Awaited<ReturnType<typeof placeOrder>> | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      createdOrder = await prisma.$transaction((tx) => placeOrder(tx, input, userId));
      break;
    } catch (e) {
      const dupNumber = e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && String(e.meta?.target).includes('orderNumber');
      if (!dupNumber) throw e;
    }
  }
  if (!createdOrder) throw new AppError(500, 'Could not generate an order number, please try again');

  let redirectUrl: string | null = null;
  if (input.paymentMethod === 'BKASH' && isBkashApiConfigured() && !input.bkashTrxId && !input.paymentRef) {
    const payable = createdOrder.isPreOrder ? createdOrder.advanceAmount : createdOrder.total;
    const apiBase = (process.env.API_PUBLIC_URL || '').replace(/\/+$/, '');
    const callbackURL = apiBase ? `${apiBase}/api/payments/bkash/callback` : '';
    const bkash = await createBkashPayment({
      orderNumber: createdOrder.orderNumber,
      amount: payable.toFixed(2),
      callbackURL,
      payerReference: input.customer.phone,
    });
    await prisma.payment.updateMany({ where: { orderId: createdOrder.id }, data: { providerRef: bkash.paymentID } });
    redirectUrl = bkash.bkashURL;
  }

  return { order: createdOrder, redirectUrl };
}

async function placeOrder(tx: Tx, input: OrderInput, userId?: string) {
  const lines = await loadLines(tx, input.items);
  const problems = lines.filter((l) => l.issue).map((l) => ({ variantId: l.variantId, message: l.issue }));
  if (problems.length) throw new AppError(409, 'Some items in your cart are unavailable', 'CART_INVALID', problems);

  const hasPreOrder = lines.some((l) => l.isPreOrder);
  if (hasPreOrder && input.paymentMethod === 'COD') {
    throw new AppError(400, 'Pre-order items require 50% advance payment. Cash on Delivery is only available for in-stock products.', 'COD_NOT_ALLOWED');
  }

  const settings = await getSettings(tx);
  const hasBkashNumber = Boolean(settings.bkashNumber || process.env.BKASH_NUMBER);
  const hasNagadNumber = Boolean(settings.nagadNumber || process.env.NAGAD_NUMBER);
  const hasRocketNumber = Boolean(settings.rocketNumber || process.env.ROCKET_NUMBER);
  const hasCardEnabled = Boolean(settings.cardPaymentEnabled);
  const hasBankDetails = Boolean(settings.bankDetails?.trim());

  if (!isPaymentMethodAvailable(input.paymentMethod, { hasBkashNumber, hasNagadNumber, hasRocketNumber, hasCardEnabled, hasBankDetails })) {
    throw new AppError(400, 'This payment method is not available right now', 'PAYMENT_UNAVAILABLE');
  }

  const preSubtotal = lines.reduce((s, l) => s.plus(l.unitPrice.times(l.quantity)), D(0));

  let coupon = null;
  if (input.couponCode) {
    const res = await validateCoupon(tx, input.couponCode, preSubtotal);
    if (!res.coupon) throw new AppError(400, res.error ?? 'Invalid coupon', 'COUPON_INVALID');
    coupon = res.coupon;
  }

  const totals = computeTotals({
    lines,
    coupon,
    isDhaka: isInsideChittagong(input.customer.district),
    delivery: { dhaka: settings.deliveryChargeDhaka, outside: settings.deliveryChargeOutside, freeThreshold: settings.freeDeliveryThreshold },
  });

  const netProductTotal = totals.subtotal.minus(totals.discount);
  const advanceAmount = hasPreOrder ? money((netProductTotal.isNegative() ? D(0) : netProductTotal).dividedBy(2)) : D(0);
  const dueAmount = money(totals.total.minus(advanceAmount));
  const payableNow = hasPreOrder ? advanceAmount : totals.total;
  const ref = input.paymentRef ?? input.bkashTrxId ?? null;

  if (coupon) {
    const n = await tx.$executeRaw`UPDATE "Coupon" SET "usedCount" = "usedCount" + 1 WHERE id = ${coupon.id} AND ("maxUses" IS NULL OR "usedCount" < "maxUses")`;
    if (n === 0) throw new AppError(400, 'This coupon has been fully used', 'COUPON_INVALID');
  }

  const c = input.customer;
  const order = await tx.order.create({
    data: {
      orderNumber: generateOrderNumber(),
      userId: userId ?? null,
      customerName: c.fullName,
      phone: c.phone,
      email: c.email ?? null,
      division: c.division,
      district: c.district,
      upazila: c.upazila,
      address: c.address,
      instructions: c.instructions ?? null,
      paymentMethod: input.paymentMethod,
      isPreOrder: hasPreOrder,
      advanceAmount,
      dueAmount,
      bkashTrxId: input.paymentMethod === 'BKASH' ? ref : null,
      paymentRef: ref,
      subtotal: totals.subtotal,
      discount: totals.discount,
      deliveryCharge: totals.deliveryCharge,
      total: totals.total,
      couponId: coupon?.id ?? null,
      couponCode: coupon?.code ?? null,
      items: {
        create: lines.map((l) => {
          const v = l.variant!;
          return {
            productId: v.product.id,
            variantId: v.id,
            productName: v.product.name,
            sku: v.sku,
            sizeLabel: v.sizeLabel,
            colorName: v.color?.name ?? null,
            imageUrl: v.product.images.find((i) => i.colorId && i.colorId === v.colorId)?.url ?? v.product.images[0]?.url ?? null,
            unitPrice: l.unitPrice,
            quantity: l.quantity,
            lineTotal: l.unitPrice.times(l.quantity),
          };
        }),
      },
      payments: { create: { method: input.paymentMethod, amount: payableNow, providerRef: ref } },
      history: { create: { toStatus: 'PENDING', note: hasPreOrder ? 'Pre-order placed (50% advance on product price)' : 'Order placed', userId: userId ?? null } },
    },
    include: { items: true },
  });
  return order;
}

export async function updateOrderStatus(orderId: string, to: OrderStatus, userId: string | undefined, note?: string) {
  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw notFound('Order not found');
    if (order.status === to) return { order, changed: false };
    if (!TRANSITIONS[order.status].includes(to)) {
      throw conflict(`An order that is ${order.status.toLowerCase()} cannot be changed to ${to.toLowerCase()}`);
    }

    const items = [...order.items].filter((i) => i.variantId).sort((a, b) => a.variantId!.localeCompare(b.variantId!));

    if (DEDUCT_STATES.includes(to)) {
      const claim = await tx.order.updateMany({ where: { id: orderId, stockDeducted: false }, data: { stockDeducted: true } });
      if (claim.count === 1) {
        for (const it of items) {
          if (order.isPreOrder) {
            const inv = await tx.inventory.findUnique({ where: { variantId: it.variantId! } });
            const deduct = Math.min(it.quantity, inv?.quantity ?? 0);
            if (deduct > 0) {
              await changeStock(tx, { variantId: it.variantId!, delta: -deduct, type: 'ORDER_DEDUCT', reason: `Pre-order ${order.orderNumber} ${to.toLowerCase()}`, userId, orderId });
            }
          } else {
            await changeStock(tx, { variantId: it.variantId!, delta: -it.quantity, type: 'ORDER_DEDUCT', reason: `Order ${order.orderNumber} ${to.toLowerCase()}`, userId, orderId });
          }
        }
      }
    } else if (RESTORE_STATES.includes(to)) {
      const claim = await tx.order.updateMany({ where: { id: orderId, stockDeducted: true }, data: { stockDeducted: false } });
      if (claim.count === 1) {
        for (const it of items) {
          await changeStock(tx, { variantId: it.variantId!, delta: it.quantity, type: 'ORDER_RESTORE', reason: `Order ${order.orderNumber} ${to.toLowerCase()}`, userId, orderId });
        }
      }
    }

    const data: Prisma.OrderUpdateInput = { status: to };
    if (to === 'DELIVERED' && order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID') {
      data.paymentStatus = 'PAID';
      await tx.payment.updateMany({ where: { orderId, status: { not: 'PAID' } }, data: { status: 'PAID', paidAt: new Date() } });
    }
    const updated = await tx.order.update({ where: { id: orderId }, data });
    await tx.orderStatusHistory.create({ data: { orderId, fromStatus: order.status, toStatus: to, note: note ?? null, userId: userId ?? null } });
    return { order: updated, changed: true };
  });
  if (result.changed) await audit(userId, 'order.status', 'Order', orderId, { to, note: note ?? null });
  return result.order;
}

export async function updatePaymentStatus(orderId: string, status: PaymentStatus, userId: string, providerRef?: string) {
  const order = await prisma.$transaction(async (tx) => {
    const o = await tx.order.update({ where: { id: orderId }, data: { paymentStatus: status } });
    await tx.payment.updateMany({
      where: { orderId },
      data: { status, providerRef: providerRef ?? undefined, paidAt: status === 'PAID' ? new Date() : undefined },
    });
    return o;
  });
  await audit(userId, 'order.payment', 'Order', orderId, { status });
  return order;
}

export async function cancelOwnOrder(orderNumber: string, userId: string) {
  const order = await prisma.order.findUnique({ where: { orderNumber } });
  if (!order || order.userId !== userId) throw notFound('Order not found');
  if (order.status !== 'PENDING') throw forbidden('This order can no longer be cancelled online. Please contact the shop.');
  return updateOrderStatus(order.id, 'CANCELLED', userId, 'Cancelled by customer');
}

const orderInclude = {
  items: true,
  payments: { orderBy: { createdAt: 'asc' as const } },
  history: { orderBy: { createdAt: 'asc' as const }, include: { user: { select: { name: true } } } },
  user: { select: { id: true, name: true, email: true, phone: true } },
} satisfies Prisma.OrderInclude;

export async function getOrderForAdmin(id: string) {
  const o = await prisma.order.findUnique({ where: { id }, include: orderInclude });
  if (!o) throw notFound('Order not found');
  return o;
}

export function publicOrderView(o: Prisma.OrderGetPayload<{ include: { items: true; history: true } }>) {
  return {
    orderNumber: o.orderNumber,
    status: o.status,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    isPreOrder: o.isPreOrder,
    advanceAmount: o.advanceAmount,
    dueAmount: o.dueAmount,
    createdAt: o.createdAt,
    customerName: o.customerName,
    division: o.division,
    district: o.district,
    upazila: o.upazila,
    subtotal: o.subtotal,
    discount: o.discount,
    deliveryCharge: o.deliveryCharge,
    total: o.total,
    items: o.items.map((i) => ({ productName: i.productName, sizeLabel: i.sizeLabel, colorName: i.colorName, imageUrl: i.imageUrl, unitPrice: i.unitPrice, quantity: i.quantity, lineTotal: i.lineTotal })),
    timeline: o.history.map((h) => ({ status: h.toStatus, at: h.createdAt })),
  };
}

export async function trackOrder(orderNumber: string, phone: string) {
  const o = await prisma.order.findUnique({ where: { orderNumber: orderNumber.trim().toUpperCase() }, include: { items: true, history: { orderBy: { createdAt: 'asc' } } } });
  const given = normalizeBdPhone(phone);
  if (!o || !given || normalizeBdPhone(o.phone) !== given) throw notFound('We could not find an order matching those details');
  return publicOrderView(o);
}

export async function listCustomerOrders(userId: string) {
  const rows = await prisma.order.findMany({ where: { userId }, include: { items: true, history: { orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'desc' }, take: 100 });
  return rows.map(publicOrderView);
}

type AdminOrderFilters = { q?: string; status?: OrderStatus; paymentMethod?: PaymentMethod; paymentStatus?: PaymentStatus; customerId?: string; from?: Date; to?: Date };

function adminWhere(f: AdminOrderFilters): Prisma.OrderWhereInput {
  const to = f.to ? new Date(f.to.getTime() + 24 * 60 * 60 * 1000 - 1) : undefined;
  return {
    status: f.status,
    paymentMethod: f.paymentMethod,
    paymentStatus: f.paymentStatus,
    userId: f.customerId,
    createdAt: f.from || to ? { gte: f.from, lte: to } : undefined,
    ...(f.q
      ? { OR: [{ orderNumber: { contains: f.q, mode: 'insensitive' } }, { customerName: { contains: f.q, mode: 'insensitive' } }, { phone: { contains: f.q.replace(/[^\d]/g, '') || '__none__' } }, { email: { contains: f.q, mode: 'insensitive' } }] }
      : {}),
  };
}

export async function listOrdersForAdmin(f: AdminOrderFilters & { page: number; limit: number }) {
  const where = adminWhere(f);
  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({ where, include: { items: { select: { quantity: true } } }, orderBy: { createdAt: 'desc' }, skip: (f.page - 1) * f.limit, take: f.limit }),
  ]);
  return {
    total,
    page: f.page,
    pages: Math.max(1, Math.ceil(total / f.limit)),
    items: rows.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      createdAt: o.createdAt,
      customerName: o.customerName,
      phone: o.phone,
      district: o.district,
      status: o.status,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      isPreOrder: o.isPreOrder,
      itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
      total: o.total,
    })),
  };
}

export async function exportOrdersCsv(f: AdminOrderFilters) {
  const rows = await prisma.order.findMany({ where: adminWhere(f), include: { items: true }, orderBy: { createdAt: 'desc' }, take: 10000 });
  const header = ['Order number', 'Date', 'Customer', 'Phone', 'Email', 'Division', 'District', 'Upazila', 'Address', 'Items', 'Subtotal (BDT)', 'Discount (BDT)', 'Delivery (BDT)', 'Total (BDT)', 'Payment method', 'Payment status', 'Order status'];
  const body = rows.map((o) => [
    o.orderNumber, o.createdAt.toISOString(), o.customerName, o.phone, o.email ?? '', o.division, o.district, o.upazila, o.address,
    o.items.map((i) => `${i.productName}${i.sizeLabel ? ' / ' + i.sizeLabel : ''}${i.colorName ? ' / ' + i.colorName : ''} x${i.quantity}`).join('; '),
    o.subtotal.toFixed(2), o.discount.toFixed(2), o.deliveryCharge.toFixed(2), o.total.toFixed(2), o.paymentMethod, o.paymentStatus, o.status,
  ]);
  return toCsv([header, ...body]);
}

export async function renderInvoiceHtml(orderId: string) {
  const [o, s] = await Promise.all([getOrderForAdmin(orderId), getSettings()]);
  const e = escapeHtml;
  const rows = o.items
    .map((i) => `<tr><td>${e(i.productName)}<br><small>${e(i.sku)}${i.sizeLabel ? ' · ' + e(i.sizeLabel) : ''}${i.colorName ? ' · ' + e(i.colorName) : ''}</small></td><td class="r">${e(formatBDT(i.unitPrice))}</td><td class="r">${i.quantity}</td><td class="r">${e(formatBDT(i.lineTotal))}</td></tr>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${e(o.orderNumber)}</title>
<style>body{font-family:Arial,Helvetica,sans-serif;color:#171717;max-width:760px;margin:24px auto;padding:0 16px}h1{margin:0;letter-spacing:.2em}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}.r{text-align:right}.tot td{border:0}.muted{color:#666;font-size:13px}@media print{button{display:none}}</style></head><body>
<button onclick="window.print()">Print</button>
<h1>${e(s.storeName.toUpperCase())}</h1><p class="muted">${e(s.address ?? '')}<br>${e(s.phone ?? '')} ${e(s.email ?? '')}</p>
<h2>Invoice ${e(o.orderNumber)}</h2><p class="muted">Date: ${e(o.createdAt.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }))} · Payment: ${e(o.paymentMethod)} (${e(o.paymentStatus)})</p>
<p><strong>${e(o.customerName)}</strong><br>${e(o.phone)}<br>${e(o.address)}, ${e(o.upazila)}, ${e(o.district)}, ${e(o.division)}</p>
<table><thead><tr><th>Item</th><th class="r">Price</th><th class="r">Qty</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
<table class="tot"><tr><td></td><td></td><td class="r">Subtotal</td><td class="r">${e(formatBDT(o.subtotal))}</td></tr>
<tr><td></td><td></td><td class="r">Discount</td><td class="r">-${e(formatBDT(o.discount))}</td></tr>
<tr><td></td><td></td><td class="r">Delivery</td><td class="r">${e(formatBDT(o.deliveryCharge))}</td></tr>
<tr><td></td><td></td><td class="r"><strong>Total</strong></td><td class="r"><strong>${e(formatBDT(o.total))}</strong></td></tr>
${o.isPreOrder ? `<tr><td></td><td></td><td class="r">50% Advance (${e(o.paymentMethod)})</td><td class="r">${e(formatBDT(o.advanceAmount))}</td></tr><tr><td></td><td></td><td class="r">Due on Delivery (COD)</td><td class="r">${e(formatBDT(o.dueAmount))}</td></tr>` : ''}</table>
<p class="muted">Thank you for shopping with ${e(s.storeName)}.</p></body></html>`;
}
