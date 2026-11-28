import { Router } from 'express';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth';
import { cancelOwnOrder, listCustomerOrders } from '../services/orders';
import { asyncHandler, notFound } from '../utils/errors';
import { addressSchema, cartSyncSchema } from '../validators';

const r = Router();
r.use('/account', requireAuth);

r.get('/account/orders', asyncHandler(async (req, res) => {
  res.json({ orders: await listCustomerOrders(req.user!.id) });
}));
r.post('/account/orders/:orderNumber/cancel', asyncHandler(async (req, res) => {
  await cancelOwnOrder(req.params.orderNumber, req.user!.id);
  res.json({ ok: true });
}));

r.get('/account/addresses', asyncHandler(async (req, res) => {
  res.json({ addresses: await prisma.address.findMany({ where: { userId: req.user!.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] }) });
}));
r.post('/account/addresses', asyncHandler(async (req, res) => {
  const input = addressSchema.parse(req.body);
  const address = await prisma.$transaction(async (tx) => {
    if (input.isDefault) await tx.address.updateMany({ where: { userId: req.user!.id }, data: { isDefault: false } });
    return tx.address.create({ data: { ...input, userId: req.user!.id } });
  });
  res.status(201).json({ address });
}));
r.delete('/account/addresses/:id', asyncHandler(async (req, res) => {
  const n = await prisma.address.deleteMany({ where: { id: req.params.id, userId: req.user!.id } });
  if (n.count === 0) throw notFound('Address not found');
  res.json({ ok: true });
}));

// Saved cart for signed-in customers (guests keep the cart in the browser).
r.get('/account/cart', asyncHandler(async (req, res) => {
  const cart = await prisma.cart.findUnique({ where: { userId: req.user!.id }, include: { items: true } });
  res.json({ items: (cart?.items ?? []).map((i) => ({ variantId: i.variantId, quantity: i.quantity })) });
}));
r.put('/account/cart', asyncHandler(async (req, res) => {
  const { items } = cartSyncSchema.parse(req.body);
  const valid = await prisma.productVariant.findMany({ where: { id: { in: items.map((i) => i.variantId) } }, select: { id: true } });
  const ok = new Set(valid.map((v) => v.id));
  const clean = [...new Map(items.filter((i) => ok.has(i.variantId)).map((i) => [i.variantId, i])).values()];
  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.upsert({ where: { userId: req.user!.id }, update: {}, create: { userId: req.user!.id } });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    if (clean.length) await tx.cartItem.createMany({ data: clean.map((i) => ({ cartId: cart.id, variantId: i.variantId, quantity: i.quantity })) });
  });
  res.json({ ok: true });
}));

export default r;
