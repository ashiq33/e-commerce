// Integration tests need a real, EMPTY PostgreSQL database:
//   1) create an empty database (e.g. lavish_test)   2) put its URL in DATABASE_URL_TEST in server/.env
//   3) see README "Running the tests" to migrate it   4) npm test
// Without DATABASE_URL_TEST these tests are skipped.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const enabled = Boolean(process.env.DATABASE_URL_TEST);

describe.skipIf(!enabled)('shop flow (database)', () => {
  let app: import('express').Express;
  let prisma: typeof import('../config/prisma').prisma;
  let svc: { orders: typeof import('../services/orders'); inv: typeof import('../services/inventory'); search: typeof import('../services/search'); products: typeof import('../services/products') };
  let variantId = '';
  let productId = '';
  let adminId = '';

  const withCsrf = async () => {
    const agent = request.agent(app);
    const { body } = await agent.get('/api/csrf');
    return { agent, token: body.csrfToken as string };
  };
  const stock = async () => (await prisma.inventory.findUniqueOrThrow({ where: { variantId } })).quantity;
  const orderBody = (qty: number) => ({
    items: [{ variantId, quantity: qty }],
    customer: { fullName: 'Test Buyer', phone: '01712345678', division: 'Dhaka', district: 'Dhaka', upazila: 'Dhanmondi', address: 'House 1, Road 2' },
    paymentMethod: 'COD',
  });

  beforeAll(async () => {
    ({ prisma } = await import('../config/prisma'));
    const { createApp } = await import('../app');
    const { PERMISSIONS, ROLE_DEFINITIONS } = await import('../config/permissions');
    svc = { orders: await import('../services/orders'), inv: await import('../services/inventory'), search: await import('../services/search'), products: await import('../services/products') };
    app = createApp();

    for (const key of PERMISSIONS) await prisma.permission.upsert({ where: { key }, update: {}, create: { key } });
    for (const [name, def] of Object.entries(ROLE_DEFINITIONS)) {
      await prisma.role.upsert({ where: { name }, update: {}, create: { name, label: def.label, permissions: { connect: def.permissions.map((key) => ({ key })) } } });
    }
    const superRole = await prisma.role.findUniqueOrThrow({ where: { name: 'SUPER_ADMIN' } });
    const admin = await prisma.user.create({ data: { name: 'Test Admin', email: `admin-${Date.now()}@test.local`, passwordHash: 'x', roleId: superRole.id } });
    adminId = admin.id;

    const cat = await prisma.category.create({ data: { name: 'Test Cat', slug: `test-cat-${Date.now()}` } });
    const brand = await prisma.brand.create({ data: { name: `Nike ${Date.now()}`, slug: `nike-${Date.now()}` } });
    const { productInputSchema } = await import('../validators');
    const created = await svc.products.createProduct(
      productInputSchema.parse({ name: 'Nike Air Max Shoes', categoryId: cat.id, brandId: brand.id, regularPrice: 2500, status: 'ACTIVE', variants: [{ sizeLabel: '41', stock: 5 }, { sizeLabel: '42', stock: 3, price: 2600 }] }),
      adminId,
    );
    productId = created.id;
    variantId = created.variants.find((v) => v.sizeLabel === '41')!.id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('rejects anonymous and customer access to admin routes', async () => {
    expect((await request(app).get('/api/admin/products')).status).toBe(401);
    const { agent, token } = await withCsrf();
    const phone = '0171' + String(Math.floor(1000000 + Math.random() * 8999999));
    const reg = await agent.post('/api/auth/register').set('x-csrf-token', token).send({ name: 'Cust Omer', phone, password: 'Passw0rdOK' });
    expect(reg.status).toBe(201);
    expect((await agent.get('/api/admin/products')).status).toBe(403);
  });

  it('requires a CSRF token on writes', async () => {
    const res = await request(app).post('/api/auth/login').send({ identifier: 'a@b.co', password: 'x' });
    expect(res.status).toBe(403);
  });

  it('finds Nike products with typos', async () => {
    for (const q of ['Nike', 'Nik', 'Niki', 'Nkie shoes', 'Nik shos']) {
      const ids = (await svc.search.rankProducts(q)).map((r) => r.id);
      expect(ids, `query "${q}"`).toContain(productId);
    }
    expect((await svc.search.rankProducts('zzzzqqq')).map((r) => r.id)).not.toContain(productId);
  });

  it('refuses to oversell at checkout and uses backend prices', async () => {
    const { agent, token } = await withCsrf();
    const tooMany = await agent.post('/api/orders').set('x-csrf-token', token).send(orderBody(6));
    expect(tooMany.status).toBe(409);
    const ok = await agent.post('/api/orders').set('x-csrf-token', token).send({ ...orderBody(2), price: 1, total: 1 });
    expect(ok.status).toBe(201);
    expect(ok.body.order.total).toBe('5060'); // 2 x 2500 + 60 Dhaka delivery
    expect(await stock()).toBe(5); // placing an order does not deduct stock
  });

  it('deducts stock once on confirm, restores once on cancel', async () => {
    const { agent, token } = await withCsrf();
    const placed = await agent.post('/api/orders').set('x-csrf-token', token).send(orderBody(2));
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: placed.body.order.orderNumber } });
    const before = await stock();

    await svc.orders.updateOrderStatus(order.id, 'CONFIRMED', adminId);
    expect(await stock()).toBe(before - 2);
    await svc.orders.updateOrderStatus(order.id, 'CONFIRMED', adminId); // repeat click
    await Promise.all([svc.orders.updateOrderStatus(order.id, 'PROCESSING', adminId), svc.orders.updateOrderStatus(order.id, 'PROCESSING', adminId)]);
    expect(await stock()).toBe(before - 2);

    await svc.orders.updateOrderStatus(order.id, 'CANCELLED', adminId);
    expect(await stock()).toBe(before);
    await expect(svc.orders.updateOrderStatus(order.id, 'CONFIRMED', adminId)).rejects.toThrow();
    expect(await stock()).toBe(before);

    const log = await prisma.inventoryTransaction.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } });
    expect(log.map((l) => l.type)).toEqual(['ORDER_DEDUCT', 'ORDER_RESTORE']);
    expect(log[0]).toMatchObject({ previousQty: before, newQty: before - 2, change: -2 });
  });

  it('records manual stock adjustments and never goes negative', async () => {
    const before = await stock();
    await svc.inv.adjustStock({ variantId, mode: 'add', quantity: 4, reason: 'New delivery' }, adminId);
    expect(await stock()).toBe(before + 4);
    await expect(svc.inv.adjustStock({ variantId, mode: 'remove', quantity: before + 100, reason: 'Oops' }, adminId)).rejects.toThrow();
    expect(await stock()).toBe(before + 4);
  });

  it('tracks orders only with the matching phone number', async () => {
    const o = await prisma.order.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
    await expect(svc.orders.trackOrder(o.orderNumber, '01999999999')).rejects.toThrow();
    const view = await svc.orders.trackOrder(o.orderNumber, '+880 1712-345678');
    expect(view.orderNumber).toBe(o.orderNumber);
  });
});
