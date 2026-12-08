import type { OrderStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { cache } from '../utils/cache';
import { dhakaYmd, startOfDhakaDay, startOfDhakaMonth } from '../utils/dates';
import { D } from '../utils/money';
import { getSettings } from './settings';

// "Sales" = orders that were confirmed or later and not cancelled/returned.
const SALES: OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

export async function dashboard() {
  return cache.getOrSet('admin:dashboard', 30_000, async () => {
    const now = new Date();
    const dayStart = startOfDhakaDay(now);
    const monthStart = startOfDhakaMonth(now);
    const since = new Date(dayStart.getTime() - 29 * 24 * 60 * 60 * 1000);
    const settings = await getSettings();
    const t = settings.lowStockThreshold;

    const [orderAgg, customers, products, stock, best, daily, byStatus] = await Promise.all([
      prisma.$queryRaw<{
        totalSales: string;
        todaySales: string;
        monthSales: string;
        salesOrderCount: bigint;
        totalOrders: bigint;
        pendingOrders: bigint;
        completedOrders: bigint;
      }[]>`
        SELECT
          COALESCE(SUM(o.total) FILTER (WHERE o.status::text = ANY(${SALES as string[]})), 0)::text AS "totalSales",
          COALESCE(SUM(o.total) FILTER (WHERE o.status::text = ANY(${SALES as string[]}) AND o."createdAt" >= ${dayStart}), 0)::text AS "todaySales",
          COALESCE(SUM(o.total) FILTER (WHERE o.status::text = ANY(${SALES as string[]}) AND o."createdAt" >= ${monthStart}), 0)::text AS "monthSales",
          COUNT(*) FILTER (WHERE o.status::text = ANY(${SALES as string[]})) AS "salesOrderCount",
          COUNT(*) AS "totalOrders",
          COUNT(*) FILTER (WHERE o.status = 'PENDING') AS "pendingOrders",
          COUNT(*) FILTER (WHERE o.status = 'DELIVERED') AS "completedOrders"
        FROM "Order" o`,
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

    const agg = orderAgg[0];
    const dailyMap = new Map(daily.map((d) => [d.day, d]));
    const series = Array.from({ length: 30 }, (_, i) => {
      const day = dhakaYmd(new Date(since.getTime() + i * 24 * 60 * 60 * 1000 + 60 * 60 * 1000));
      const row = dailyMap.get(day);
      return { day, total: row?.total ?? '0', orders: row ? Number(row.orders) : 0 };
    });

    return {
      totalSales: D(agg?.totalSales ?? '0'),
      todaySales: D(agg?.todaySales ?? '0'),
      monthSales: D(agg?.monthSales ?? '0'),
      salesOrderCount: Number(agg?.salesOrderCount ?? 0),
      totalOrders: Number(agg?.totalOrders ?? 0),
      pendingOrders: Number(agg?.pendingOrders ?? 0),
      completedOrders: Number(agg?.completedOrders ?? 0),
      totalCustomers: customers,
      totalProducts: products,
      lowStockProducts: Number(stock[0]?.low ?? 0),
      outOfStockProducts: Number(stock[0]?.out ?? 0),
      lowStockThreshold: t,
      bestSellers: best.map((b) => ({ productId: b.productId, name: b.productName, unitsSold: b._sum.quantity ?? 0, revenue: b._sum.lineTotal ?? D(0) })),
      dailySales: series,
      ordersByStatus: byStatus.map((s) => ({ status: s.status, count: s._count })),
    };
  });
}
