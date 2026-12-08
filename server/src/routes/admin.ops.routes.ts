import { Router } from 'express';
import { prisma } from '../config/prisma';
import { requirePermission } from '../middleware/auth';
import { audit } from '../services/audit';
import { dashboard } from '../services/analytics';
import { hashPassword } from '../services/auth';
import { adjustStock, listInventory, listTransactions } from '../services/inventory';
import { exportOrdersCsv, getOrderForAdmin, listOrdersForAdmin, renderInvoiceHtml, updateOrderStatus, updatePaymentStatus } from '../services/orders';
import { getSettings, updateSettings } from '../services/settings';
import { destroyImages } from '../services/upload';
import { cache } from '../utils/cache';
import { asyncHandler, badRequest, conflict, notFound } from '../utils/errors';
import { adminOrderQuery, bannerSchema, couponSchema, inventoryQuery, navLinkSchema, orderNotesSchema, orderStatusSchema, pageQuery, paymentStatusSchema, settingsSchema, staffCreateSchema, staffUpdateSchema, stockAdjustSchema, txQuery } from '../validators';

const r = Router();
const uid = (req: { user?: { id: string } }) => req.user!.id;

// ---------- dashboard ----------
r.get('/dashboard', ...requirePermission('reports:read'), asyncHandler(async (_req, res) => {
  res.json(await dashboard());
}));

// ---------- inventory ----------
r.get('/inventory', ...requirePermission('inventory:read'), asyncHandler(async (req, res) => {
  res.json(await listInventory(inventoryQuery.parse(req.query)));
}));
r.get('/inventory/transactions', ...requirePermission('inventory:read'), asyncHandler(async (req, res) => {
  res.json(await listTransactions(txQuery.parse(req.query)));
}));
r.post('/inventory/adjust', ...requirePermission('inventory:write'), asyncHandler(async (req, res) => {
  const input = stockAdjustSchema.parse(req.body);
  const result = await adjustStock(input, uid(req));
  await audit(uid(req), 'inventory.adjust', 'ProductVariant', input.variantId, { ...input, ...result });
  cache.invalidate('admin:dashboard');
  res.json(result);
}));

// ---------- orders ----------
r.get('/orders', ...requirePermission('orders:read'), asyncHandler(async (req, res) => {
  res.json(await listOrdersForAdmin(adminOrderQuery.parse(req.query)));
}));
r.get('/orders/export.csv', ...requirePermission('orders:read'), asyncHandler(async (req, res) => {
  const { page: _p, limit: _l, ...filters } = adminOrderQuery.parse(req.query);
  const csv = await exportOrdersCsv(filters);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
}));
r.get('/orders/:id', ...requirePermission('orders:read'), asyncHandler(async (req, res) => {
  res.json({ order: await getOrderForAdmin(req.params.id) });
}));
r.get('/orders/:id/invoice', ...requirePermission('orders:read'), asyncHandler(async (req, res) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src https: data:;");
  res.type('html').send(await renderInvoiceHtml(req.params.id));
}));
r.patch('/orders/:id/status', ...requirePermission('orders:write'), asyncHandler(async (req, res) => {
  const { status, note } = orderStatusSchema.parse(req.body);
  await updateOrderStatus(req.params.id, status, uid(req), note);
  cache.invalidate('admin:dashboard');
  cache.invalidate('public:bestSellers');
  res.json({ order: await getOrderForAdmin(req.params.id) });
}));
r.patch('/orders/:id/payment', ...requirePermission('orders:write'), asyncHandler(async (req, res) => {
  const { paymentStatus, providerRef } = paymentStatusSchema.parse(req.body);
  await updatePaymentStatus(req.params.id, paymentStatus, uid(req), providerRef);
  cache.invalidate('admin:dashboard');
  res.json({ order: await getOrderForAdmin(req.params.id) });
}));
r.patch('/orders/:id/notes', ...requirePermission('orders:write'), asyncHandler(async (req, res) => {
  const { internalNotes } = orderNotesSchema.parse(req.body);
  await prisma.order.update({ where: { id: req.params.id }, data: { internalNotes } });
  await audit(uid(req), 'order.note', 'Order', req.params.id);
  res.json({ ok: true });
}));

// ---------- customers ----------
r.get('/customers', ...requirePermission('customers:read'), asyncHandler(async (req, res) => {
  const q = pageQuery.parse(req.query);
  const where = { role: { name: 'CUSTOMER' }, ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' as const } }, { email: { contains: q.q, mode: 'insensitive' as const } }, { phone: { contains: q.q } }] } : {}) };
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit, select: { id: true, name: true, email: true, phone: true, isActive: true, createdAt: true } }),
  ]);
  const stats = await prisma.order.groupBy({ by: ['userId'], where: { userId: { in: users.map((u) => u.id) }, status: { in: ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] } }, _sum: { total: true }, _count: true });
  const byUser = new Map(stats.map((s) => [s.userId, s]));
  res.json({ total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), items: users.map((u) => ({ ...u, orderCount: byUser.get(u.id)?._count ?? 0, totalPurchase: byUser.get(u.id)?._sum.total ?? '0' })) });
}));
r.get('/customers/:id', ...requirePermission('customers:read'), asyncHandler(async (req, res) => {
  const user = await prisma.user.findFirst({ where: { id: req.params.id, role: { name: 'CUSTOMER' } }, select: { id: true, name: true, email: true, phone: true, isActive: true, createdAt: true, addresses: true } });
  if (!user) throw notFound('Customer not found');
  const orders = await prisma.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, select: { id: true, orderNumber: true, status: true, total: true, createdAt: true } });
  res.json({ customer: user, orders });
}));
r.patch('/customers/:id', ...requirePermission('customers:write'), asyncHandler(async (req, res) => {
  if (typeof req.body?.isActive !== 'boolean') throw badRequest('isActive (true/false) is required');
  const u = await prisma.user.updateMany({ where: { id: req.params.id, role: { name: 'CUSTOMER' } }, data: { isActive: req.body.isActive } });
  if (u.count === 0) throw notFound('Customer not found');
  await audit(uid(req), req.body.isActive ? 'customer.enable' : 'customer.disable', 'User', req.params.id);
  res.json({ ok: true });
}));

// ---------- reviews moderation ----------
r.get('/reviews', ...requirePermission('products:write'), asyncHandler(async (req, res) => {
  const q = pageQuery.parse(req.query);
  const items = await prisma.review.findMany({ orderBy: [{ isApproved: 'asc' }, { createdAt: 'desc' }], skip: (q.page - 1) * q.limit, take: q.limit, include: { product: { select: { name: true, slug: true } }, user: { select: { name: true } } } });
  res.json({ items });
}));
r.patch('/reviews/:id', ...requirePermission('products:write'), asyncHandler(async (req, res) => {
  await prisma.review.update({ where: { id: req.params.id }, data: { isApproved: req.body?.isApproved === true } });
  cache.invalidate('public:featuredReviews');
  res.json({ ok: true });
}));
r.delete('/reviews/:id', ...requirePermission('products:write'), asyncHandler(async (req, res) => {
  await prisma.review.delete({ where: { id: req.params.id } });
  cache.invalidate('public:featuredReviews');
  res.json({ ok: true });
}));

// ---------- store settings, banners, nav, coupons, newsletter ----------
r.get('/settings', ...requirePermission('settings:write'), asyncHandler(async (_req, res) => {
  res.json({ settings: await getSettings() });
}));
r.put('/settings', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  const input = settingsSchema.parse(req.body);
  const before = await getSettings();
  const settings = await updateSettings(input);
  if (input.logoPublicId !== undefined && before.logoPublicId && before.logoPublicId !== settings.logoPublicId) await destroyImages([before.logoPublicId]);
  await audit(uid(req), 'settings.update', 'StoreSettings', '1', { fields: Object.keys(input) });
  res.json({ settings });
}));

r.get('/banners', ...requirePermission('settings:write'), asyncHandler(async (_req, res) => {
  res.json({ banners: await prisma.banner.findMany({ orderBy: [{ placement: 'asc' }, { sortOrder: 'asc' }] }) });
}));
r.post('/banners', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  const banner = await prisma.banner.create({ data: bannerSchema.parse(req.body) });
  cache.invalidatePrefix('public:banners:');
  res.status(201).json({ banner });
}));
r.put('/banners/:id', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  const old = await prisma.banner.findUnique({ where: { id: req.params.id } });
  const banner = await prisma.banner.update({ where: { id: req.params.id }, data: bannerSchema.parse(req.body) });
  if (old?.imagePublicId && old.imagePublicId !== banner.imagePublicId) await destroyImages([old.imagePublicId]);
  cache.invalidatePrefix('public:banners:');
  res.json({ banner });
}));
r.delete('/banners/:id', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  const old = await prisma.banner.delete({ where: { id: req.params.id } });
  await destroyImages([old.imagePublicId]);
  cache.invalidatePrefix('public:banners:');
  res.json({ ok: true });
}));

r.get('/nav-links', ...requirePermission('settings:write'), asyncHandler(async (_req, res) => {
  res.json({ links: await prisma.navLink.findMany({ orderBy: { sortOrder: 'asc' } }) });
}));
r.post('/nav-links', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  const link = await prisma.navLink.create({ data: navLinkSchema.parse(req.body) });
  cache.invalidate('public:nav');
  res.status(201).json({ link });
}));
r.put('/nav-links/:id', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  const link = await prisma.navLink.update({ where: { id: req.params.id }, data: navLinkSchema.parse(req.body) });
  cache.invalidate('public:nav');
  res.json({ link });
}));
r.delete('/nav-links/:id', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  await prisma.navLink.delete({ where: { id: req.params.id } });
  cache.invalidate('public:nav');
  res.json({ ok: true });
}));

r.get('/coupons', ...requirePermission('settings:write'), asyncHandler(async (_req, res) => {
  res.json({ coupons: await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } }) });
}));
r.post('/coupons', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  res.status(201).json({ coupon: await prisma.coupon.create({ data: couponSchema.parse(req.body) }) });
}));
r.put('/coupons/:id', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  res.json({ coupon: await prisma.coupon.update({ where: { id: req.params.id }, data: couponSchema.parse(req.body) }) });
}));
r.delete('/coupons/:id', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  await prisma.coupon.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

r.get('/newsletter', ...requirePermission('settings:write'), asyncHandler(async (req, res) => {
  const q = pageQuery.parse(req.query);
  const [total, items] = await Promise.all([prisma.newsletterSubscriber.count(), prisma.newsletterSubscriber.findMany({ orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit })]);
  res.json({ total, items });
}));

// ---------- staff accounts (Super Admin only) ----------
r.get('/users', ...requirePermission('users:manage'), asyncHandler(async (_req, res) => {
  const users = await prisma.user.findMany({ where: { role: { name: { not: 'CUSTOMER' } } }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, email: true, isActive: true, createdAt: true, role: { select: { name: true, label: true } } } });
  res.json({ users });
}));
r.post('/users', ...requirePermission('users:manage'), asyncHandler(async (req, res) => {
  const input = staffCreateSchema.parse(req.body);
  const role = await prisma.role.findUnique({ where: { name: input.role } });
  if (!role) throw badRequest('Unknown role');
  if (await prisma.user.findUnique({ where: { email: input.email } })) throw conflict('A user with this email already exists');
  const user = await prisma.user.create({ data: { name: input.name, email: input.email, passwordHash: await hashPassword(input.password), roleId: role.id } });
  await audit(uid(req), 'staff.create', 'User', user.id, { role: input.role });
  res.status(201).json({ id: user.id });
}));
r.patch('/users/:id', ...requirePermission('users:manage'), asyncHandler(async (req, res) => {
  const input = staffUpdateSchema.parse(req.body);
  if (req.params.id === uid(req) && (input.isActive === false || (input.role && input.role !== 'SUPER_ADMIN'))) throw badRequest('You cannot demote or disable your own account');
  const data: Record<string, unknown> = {};
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.password) data.passwordHash = await hashPassword(input.password);
  if (input.role) {
    const role = await prisma.role.findUnique({ where: { name: input.role } });
    if (!role) throw badRequest('Unknown role');
    data.roleId = role.id;
  }
  await prisma.user.update({ where: { id: req.params.id }, data });
  await audit(uid(req), 'staff.update', 'User', req.params.id, { role: input.role ?? null, isActive: input.isActive ?? null, passwordChanged: !!input.password });
  res.json({ ok: true });
}));

// ---------- audit log ----------
r.get('/audit-logs', ...requirePermission('audit:read'), asyncHandler(async (req, res) => {
  const q = pageQuery.parse(req.query);
  const [total, items] = await Promise.all([
    prisma.auditLog.count(),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit, include: { user: { select: { name: true } } } }),
  ]);
  res.json({ total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), items });
}));

export default r;
