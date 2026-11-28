import type { OrderStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { D } from '../utils/money';
import { dhakaYmd, startOfDhakaDay, startOfDhakaMonth } from '../utils/dates';
import { getSettings } from './settings';

// "Sales" = orders that were confirmed or later and not cancelled/returned.
const SALES: OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

export async function dashboard() {
  const now = new Date();
  const dayStart = startOfDhakaDay(now);
  const monthStart = startOfDhakaMonth(now);
  const since = new Date(dayStart.getTime() - 29 * 24 * 60 * 60 * 1000);
  const settings = await getSettings();
  const t = settings.lowStockThreshold;

  const agg = (createdAt?: { gte: Date }) =>
    prisma.order.aggregate({ where: { status: { in: SALES }, createdAt }, _sum: { total: true }, _count: true });

  const [all, today, month, totalOrders, pending, delivered, customers, products, stock, best, daily, byStatus] = await Promise.all([
    agg(),
    agg({ gte: dayStart }),
    agg({ gte: monthStart }),
    prisma.order.count(),
    prisma.order.count({ where: { status: 'PENDING' } }),
    prisma.order.count({ where: { status: 'DELIVERED' } }),
    prisma.user.count({ where: { role: { name: 'CUSTOMER' } } }),
    prisma.product.count({ where: { status: { not: 'ARCHIVED' } } }),
    prisma.$queryRaw<{ low: bigint; out: bigint }[]>`
      SELECT COUNT(DISTINCT p.id) FILTER (WHERE i.quantity > 0 AND i.quantity <= ${t}) AS low,
             COUNT(DISTINCT p.id) FILTER (WHERE i.quantity = 0) AS out
      FROM "Product" p
      JOIN "ProductVariant" v ON v."productId" = p.id AND v."isActive" = true
      JOIN "Inventory" i ON i."variantId" = v.id
      WHERE p.status = 'ACTIVE'`,
    prisma.orderItem.groupBy({
      by: ['productId', 'productName'],
      where: { order: { status: { in: SALES } } },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 5,
    }),
    prisma.$queryRaw<{ day: string; total: string; orders: bigint }[]>`
      SELECT to_char((o."createdAt" AT TIME ZONE 'Asia/Dhaka')::date, 'YYYY-MM-DD') AS day,
             SUM(o.total)::text AS total, COUNT(*) AS orders
      FROM "Order" o
      WHERE o.status::text = ANY(${SALES as string[]}) AND o."createdAt" >= ${since}
      GROUP BY 1 ORDER BY 1`,
    prisma.order.groupBy({ by: ['status'], _count: true }),
  ]);

  const dailyMap = new Map(daily.map((d) => [d.day, d]));
  const series = Array.from({ length: 30 }, (_, i) => {
    const day = dhakaYmd(new Date(since.getTime() + i * 24 * 60 * 60 * 1000 + 60 * 60 * 1000));
    const row = dailyMap.get(day);
    return { day, total: row?.total ?? '0', orders: row ? Number(row.orders) : 0 };
  });

  return {
    totalSales: all._sum.total ?? D(0),
    todaySales: today._sum.total ?? D(0),
    monthSales: month._sum.total ?? D(0),
    salesOrderCount: all._count,
    totalOrders,
    pendingOrders: pending,
    completedOrders: delivered,
    totalCustomers: customers,
    totalProducts: products,
    lowStockProducts: Number(stock[0]?.low ?? 0),
    outOfStockProducts: Number(stock[0]?.out ?? 0),
    lowStockThreshold: t,
    bestSellers: best.map((b) => ({ productId: b.productId, name: b.productName, unitsSold: b._sum.quantity ?? 0, revenue: b._sum.lineTotal ?? D(0) })),
    dailySales: series,
    ordersByStatus: byStatus.map((s) => ({ status: s.status, count: s._count })),
  };
}
