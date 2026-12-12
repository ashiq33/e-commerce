import { Router } from 'express';
import { env } from '../config/env';
import { availablePaymentMethods } from '../config/payments';
import { prisma } from '../config/prisma';
import { optionalAuth, requireAuth } from '../middleware/auth';
import { newsletterLimiter, orderLimiter, searchLimiter, trackLimiter } from '../middleware/rateLimit';
import { executeBkashPayment, isBkashApiConfigured } from '../services/bkash';
import { validateCart } from '../services/cart';
import { createOrder, trackOrder } from '../services/orders';
import { bestSellers, getProductBySlug, listProducts, relatedProducts } from '../services/products';
import { cardInclude, toCard } from '../services/productView';
import { popularSearches, rankProducts, recordSearch } from '../services/search';
import { getSettings } from '../services/settings';
import { cache } from '../utils/cache';
import { asyncHandler, conflict, notFound } from '../utils/errors';
import { cartValidateSchema, DIVISIONS, newsletterSchema, orderInputSchema, productListQuery, reviewSchema, searchQuery, trackSchema } from '../validators';

const r = Router();
const PUBLIC_CACHE = 'public, max-age=60, stale-while-revalidate=300';

r.get('/health', asyncHandler(async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true });
}));

r.get('/settings/public', asyncHandler(async (_req, res) => {
  const s = await getSettings();
  const { id: _id, updatedAt: _u, ...rest } = s;
  res.set('Cache-Control', PUBLIC_CACHE).json({ settings: rest });
}));

r.get('/navigation', asyncHandler(async (_req, res) => {
  const payload = await cache.getOrSet('public:nav', 120_000, async () => {
    const [categories, links] = await Promise.all([
      prisma.category.findMany({ where: { isActive: true, showInNav: true, parentId: null }, orderBy: { sortOrder: 'asc' }, include: { children: { where: { isActive: true, showInNav: true }, orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, slug: true } } } }),
      prisma.navLink.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
    ]);
    return { categories: categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug, imageUrl: c.imageUrl, children: c.children })), links };
  });
  res.set('Cache-Control', PUBLIC_CACHE).json(payload);
}));

r.get('/categories', asyncHandler(async (_req, res) => {
  const categories = await cache.getOrSet('public:categories', 120_000, () =>
    prisma.category.findMany({ where: { isActive: true, parentId: null }, orderBy: { sortOrder: 'asc' }, include: { children: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } } } }),
  );
  res.set('Cache-Control', PUBLIC_CACHE).json({ categories });
}));

r.get('/brands', asyncHandler(async (_req, res) => {
  const brands = await cache.getOrSet('public:brands', 120_000, () =>
    prisma.brand.findMany({ orderBy: { name: 'asc' } }),
  );
  res.set('Cache-Control', PUBLIC_CACHE).json({ brands });
}));

r.get('/banners', asyncHandler(async (req, res) => {
  const placement = req.query.placement === 'PROMO' ? 'PROMO' : req.query.placement === 'HERO' ? 'HERO' : undefined;
  const banners = await cache.getOrSet(`public:banners:${placement ?? 'all'}`, 120_000, () =>
    prisma.banner.findMany({ where: { isActive: true, placement }, orderBy: { sortOrder: 'asc' } }),
  );
  res.set('Cache-Control', PUBLIC_CACHE).json({ banners });
}));

r.get('/products', asyncHandler(async (req, res) => {
  const q = productListQuery.parse(req.query);
  const key = `public:products:${JSON.stringify(q)}`;
  const data = await cache.getOrSet(key, 30_000, () => listProducts(q));
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=120').json(data);
}));

r.get('/products/best-sellers', asyncHandler(async (_req, res) => {
  const items = await cache.getOrSet('public:bestSellers', 120_000, () => bestSellers(8));
  res.set('Cache-Control', PUBLIC_CACHE).json({ items });
}));

r.get('/products/:slug', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=120').json({ product: await getProductBySlug(req.params.slug) });
}));

r.get('/products/:slug/related', asyncHandler(async (req, res) => {
  const items = await cache.getOrSet(`public:related:${req.params.slug}`, 60_000, () => relatedProducts(req.params.slug));
  res.set('Cache-Control', PUBLIC_CACHE).json({ items });
}));

r.get('/reviews/featured', asyncHandler(async (_req, res) => {
  const reviews = await cache.getOrSet('public:featuredReviews', 120_000, async () => {
    const rows = await prisma.review.findMany({ where: { isApproved: true, rating: { gte: 4 } }, orderBy: { createdAt: 'desc' }, take: 3, include: { user: { select: { name: true } }, product: { select: { name: true } } } });
    return rows.map((x) => ({ id: x.id, rating: x.rating, title: x.title, body: x.body, author: x.user.name.split(' ')[0], product: x.product.name }));
  });
  res.set('Cache-Control', PUBLIC_CACHE).json({ reviews });
}));

r.get('/products/:slug/reviews', asyncHandler(async (req, res) => {
  const reviews = await prisma.review.findMany({ where: { product: { slug: req.params.slug }, isApproved: true }, orderBy: { createdAt: 'desc' }, take: 50, include: { user: { select: { name: true } } } });
  const avg = reviews.length ? reviews.reduce((s, x) => s + x.rating, 0) / reviews.length : null;
  res.json({ average: avg === null ? null : Number(avg.toFixed(1)), count: reviews.length, reviews: reviews.map((x) => ({ id: x.id, rating: x.rating, title: x.title, body: x.body, author: x.user.name.split(' ')[0], createdAt: x.createdAt })) });
}));

r.post('/products/:slug/reviews', requireAuth, asyncHandler(async (req, res) => {
  const input = reviewSchema.parse(req.body);
  const product = await prisma.product.findFirst({ where: { slug: req.params.slug, status: 'ACTIVE' }, select: { id: true } });
  if (!product) throw notFound('Product not found');
  const dup = await prisma.review.findUnique({ where: { productId_userId: { productId: product.id, userId: req.user!.id } } });
  if (dup) throw conflict('You have already reviewed this product');
  await prisma.review.create({ data: { ...input, productId: product.id, userId: req.user!.id } });
  cache.invalidate('public:featuredReviews');
  res.status(201).json({ ok: true, message: 'Thanks! Your review will appear after approval.' });
}));

r.get('/search/suggest', searchLimiter, asyncHandler(async (req, res) => {
  const { q } = searchQuery.parse(req.query);
  const ranked = await rankProducts(q, 8);
  const rows = await prisma.product.findMany({ where: { id: { in: ranked.map((x) => x.id) } }, include: cardInclude });
  const byId = new Map(rows.map((p) => [p.id, p]));
  const items = ranked.map((x) => { const p = byId.get(x.id); return p ? { ...toCard(p), relevance: Number(x.score.toFixed(2)) } : null; }).filter(Boolean);
  res.json({ items });
}));

r.get('/search', searchLimiter, asyncHandler(async (req, res) => {
  const q = productListQuery.parse({ sort: 'relevance', ...req.query });
  const result = await listProducts(q);
  if (q.q && q.page === 1 && result.total > 0) void recordSearch(q.q);
  res.json(result);
}));

r.get('/search/popular', searchLimiter, asyncHandler(async (_req, res) => {
  const terms = await cache.getOrSet('public:popularSearches', 120_000, () => popularSearches(8));
  res.set('Cache-Control', PUBLIC_CACHE).json({ terms });
}));

r.post('/cart/validate', asyncHandler(async (req, res) => {
  const { items, district, couponCode } = cartValidateSchema.parse(req.body);
  res.json(await validateCart(items, { district, couponCode }));
}));

r.get('/checkout/config', asyncHandler(async (_req, res) => {
  const s = await getSettings();
  const bkashNumber = s.bkashNumber || process.env.BKASH_NUMBER || null;
  const nagadNumber = s.nagadNumber || process.env.NAGAD_NUMBER || null;
  const rocketNumber = s.rocketNumber || process.env.ROCKET_NUMBER || null;
  const bankDetails = s.bankDetails?.trim() || null;
  const cardPaymentEnabled = Boolean(s.cardPaymentEnabled);
  const cardInstructions = s.cardInstructions?.trim() || null;
  res.json({
    paymentMethods: availablePaymentMethods({
      hasBkashNumber: Boolean(bkashNumber),
      hasNagadNumber: Boolean(nagadNumber),
      hasRocketNumber: Boolean(rocketNumber),
      hasCardEnabled: cardPaymentEnabled,
      hasBankDetails: Boolean(bankDetails),
    }),
    bkashNumber,
    nagadNumber,
    rocketNumber,
    bankDetails,
    cardPaymentEnabled,
    cardInstructions,
    bkashApiEnabled: isBkashApiConfigured(),
    divisions: DIVISIONS,
    deliveryChargeDhaka: s.deliveryChargeDhaka,
    deliveryChargeOutside: s.deliveryChargeOutside,
    freeDeliveryThreshold: s.freeDeliveryThreshold,
  });
}));
r.post('/orders', orderLimiter, optionalAuth, asyncHandler(async (req, res) => {
  const { order, redirectUrl } = await createOrder(orderInputSchema.parse(req.body), req.user?.id);
  cache.invalidate('admin:dashboard');
  res.status(201).json({
    order: {
      orderNumber: order.orderNumber,
      total: order.total,
      status: order.status,
      paymentMethod: order.paymentMethod,
      isPreOrder: order.isPreOrder,
      advanceAmount: order.advanceAmount,
      dueAmount: order.dueAmount,
    },
    redirectUrl,
  });
}));

r.get('/payments/bkash/callback', asyncHandler(async (req, res) => {
  const paymentID = String(req.query.paymentID ?? '');
  const status = String(req.query.status ?? '');
  const clientUrl = env.CLIENT_URL.replace(/\/$/, '');
  if (status !== 'success' || !paymentID) return res.redirect(`${clientUrl}/cart?payment=cancelled`);
  const result = await executeBkashPayment(paymentID);
  const payment = await prisma.payment.findFirst({ where: { providerRef: paymentID }, include: { order: true } });
  if (!payment) return res.redirect(`${clientUrl}/cart?payment=not_found`);
  if (result.paid) {
    await prisma.$transaction([
      prisma.payment.update({ where: { id: payment.id }, data: { status: 'PAID', providerRef: result.trxID, paidAt: new Date() } }),
      prisma.order.update({ where: { id: payment.orderId }, data: { paymentStatus: 'PAID', status: 'CONFIRMED', bkashTrxId: result.trxID } }),
    ]);
    cache.invalidate('admin:dashboard');
    return res.redirect(`${clientUrl}/order-success/${payment.order.orderNumber}`);
  }
  return res.redirect(`${clientUrl}/cart?payment=failed`);
}));

r.post('/orders/track', trackLimiter, asyncHandler(async (req, res) => {
  const { orderNumber, phone } = trackSchema.parse(req.body);
  res.json({ order: await trackOrder(orderNumber, phone) });
}));

r.post('/newsletter', newsletterLimiter, asyncHandler(async (req, res) => {
  const { email } = newsletterSchema.parse(req.body);
  await prisma.newsletterSubscriber.upsert({ where: { email }, update: {}, create: { email } });
  res.status(201).json({ ok: true });
}));

r.get('/sitemap.xml', asyncHandler(async (_req, res) => {
  const [products, categories] = await Promise.all([
    prisma.product.findMany({ where: { status: 'ACTIVE' }, select: { slug: true, updatedAt: true } }),
    prisma.category.findMany({ where: { isActive: true }, select: { slug: true } }),
  ]);
  const base = env.CLIENT_URL.replace(/\/$/, '');
  const urls = [
    `<url><loc>${base}/</loc></url>`,
    `<url><loc>${base}/products</loc></url>`,
    ...categories.map((c) => `<url><loc>${base}/category/${c.slug}</loc></url>`),
    ...products.map((p) => `<url><loc>${base}/product/${p.slug}</loc><lastmod>${p.updatedAt.toISOString()}</lastmod></url>`),
  ];
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
}));

export default r;
