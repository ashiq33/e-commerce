import { z } from 'zod';
import { generateProductDetailsFromImage } from '../services/aiProduct';
import { Router } from 'express';
import { prisma } from '../config/prisma';
import { requirePermission } from '../middleware/auth';
import { imageUpload } from '../middleware/upload';
import { audit } from '../services/audit';
import { createProduct, deleteProduct, getAdminProduct, listAdminProducts, updateProduct } from '../services/products';
import { destroyImages, IMAGE_FOLDER, uploadImage } from '../services/upload';
import { cache } from '../utils/cache';
import { asyncHandler, badRequest, notFound } from '../utils/errors';
import { slugify, uniqueSlug } from '../utils/slug';
import { adminProductQuery, brandInputSchema, categoryInputSchema, colorInputSchema, productInputSchema, reorderSchema, sizeSystemInputSchema } from '../validators';

const r = Router();
const uid = (req: { user?: { id: string } }) => req.user!.id;
const bustCatalog = () => {
  cache.invalidatePrefix('public:');
  cache.invalidate('admin:dashboard');
};

// ---------- products ----------
r.get('/products', ...requirePermission('products:read'), asyncHandler(async (req, res) => {
  res.json(await listAdminProducts(adminProductQuery.parse(req.query)));
}));
r.get('/products/:id', ...requirePermission('products:read'), asyncHandler(async (req, res) => {
  res.json({ product: await getAdminProduct(req.params.id) });
}));
r.post('/products', ...requirePermission('products:write'), asyncHandler(async (req, res) => {
  const product = await createProduct(productInputSchema.parse(req.body), uid(req));
  bustCatalog();
  res.status(201).json({ product });
}));
r.put('/products/:id', ...requirePermission('products:write'), asyncHandler(async (req, res) => {
  const product = await updateProduct(req.params.id, productInputSchema.parse(req.body), uid(req));
  bustCatalog();
  res.json({ product });
}));
r.patch('/products/:id/flags', ...requirePermission('products:write'), asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  if (typeof body.isFeatured === 'boolean') data.isFeatured = body.isFeatured;
  if (typeof body.isNewArrival === 'boolean') data.isNewArrival = body.isNewArrival;
  if (typeof body.status === 'string' && ['DRAFT', 'ACTIVE', 'ARCHIVED'].includes(body.status)) data.status = body.status;
  if (Object.keys(data).length === 0) throw badRequest('Nothing to update');
  const p = await prisma.product.update({ where: { id: req.params.id }, data });
  await audit(uid(req), 'product.flags', 'Product', p.id, data as never);
  bustCatalog();
  res.json({ ok: true });
}));
r.delete('/products/:id', ...requirePermission('products:delete'), asyncHandler(async (req, res) => {
  const result = await deleteProduct(req.params.id, uid(req));
  bustCatalog();
  res.json(result);
}));

// ---------- image upload (Cloudinary) ----------
r.post('/uploads', ...requirePermission('products:write'), imageUpload.array('images', 10), asyncHandler(async (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (files.length === 0) throw badRequest('Choose at least one image');
  const folder = typeof req.query.folder === 'string' && /^[a-z-]{1,20}$/.test(req.query.folder) ? req.query.folder : 'products';
  const uploaded = [];
  for (const f of files) uploaded.push(await uploadImage(f.buffer, folder));
  res.status(201).json({ images: uploaded });
}));
r.delete('/uploads', ...requirePermission('products:write'), asyncHandler(async (req, res) => {
  const publicId = String(req.body?.publicId ?? '');
  if (!publicId.startsWith(`${IMAGE_FOLDER}/`)) throw badRequest('Invalid image id');
  await destroyImages([publicId]);
  res.json({ ok: true });
}));

// ---------- categories ----------
r.get('/categories', ...requirePermission('products:read'), asyncHandler(async (_req, res) => {
  const rows = await prisma.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { products: true } } } });
  res.json({ categories: rows });
}));
r.post('/categories', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  const input = categoryInputSchema.parse(req.body);
  const slug = await uniqueSlug(input.slug || input.name, async (s) => !!(await prisma.category.findUnique({ where: { slug: s }, select: { id: true } })));
  const max = await prisma.category.aggregate({ _max: { sortOrder: true } });
  const { slug: _s, ...rest } = input;
  const category = await prisma.category.create({ data: { ...rest, slug, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
  await audit(uid(req), 'category.create', 'Category', category.id, { name: category.name });
  bustCatalog();
  res.status(201).json({ category });
}));
r.put('/categories/reorder', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  const { ids } = reorderSchema.parse(req.body);
  await prisma.$transaction(ids.map((id, i) => prisma.category.update({ where: { id }, data: { sortOrder: i } })));
  bustCatalog();
  res.json({ ok: true });
}));
r.put('/categories/:id', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  const input = categoryInputSchema.parse(req.body);
  if (input.parentId === req.params.id) throw badRequest('A category cannot be its own parent');
  const current = await prisma.category.findUnique({ where: { id: req.params.id } });
  if (!current) throw notFound('Category not found');
  const { slug: wanted, ...rest } = input;
  let slug = current.slug;
  if (wanted && slugify(wanted) !== current.slug) slug = await uniqueSlug(wanted, async (s) => !!(await prisma.category.findFirst({ where: { slug: s, id: { not: current.id } }, select: { id: true } })));
  const category = await prisma.category.update({ where: { id: current.id }, data: { ...rest, slug } });
  if (current.imagePublicId && current.imagePublicId !== category.imagePublicId) await destroyImages([current.imagePublicId]);
  await audit(uid(req), 'category.update', 'Category', category.id);
  bustCatalog();
  res.json({ category });
}));
r.delete('/categories/:id', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  const c = await prisma.category.findUnique({ where: { id: req.params.id }, include: { _count: { select: { products: true, children: true } } } });
  if (!c) throw notFound('Category not found');
  if (c._count.products > 0) throw badRequest(`This category has ${c._count.products} product(s). Move or delete them first.`);
  await prisma.category.delete({ where: { id: c.id } });
  await destroyImages([c.imagePublicId]);
  await audit(uid(req), 'category.delete', 'Category', c.id, { name: c.name });
  bustCatalog();
  res.json({ ok: true });
}));

// ---------- brands ----------
r.get('/brands', ...requirePermission('products:read'), asyncHandler(async (_req, res) => {
  res.json({ brands: await prisma.brand.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { products: true } } } }) });
}));
r.post('/brands', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  const { name } = brandInputSchema.parse(req.body);
  const slug = await uniqueSlug(name, async (s) => !!(await prisma.brand.findUnique({ where: { slug: s }, select: { id: true } })));
  const brand = await prisma.brand.create({ data: { name, slug } });
  bustCatalog();
  res.status(201).json({ brand });
}));
r.put('/brands/:id', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  const { name } = brandInputSchema.parse(req.body);
  const brand = await prisma.brand.update({ where: { id: req.params.id }, data: { name } });
  bustCatalog();
  res.json({ brand });
}));
r.delete('/brands/:id', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  await prisma.brand.delete({ where: { id: req.params.id } });
  bustCatalog();
  res.json({ ok: true });
}));

// ---------- colors ----------
r.get('/colors', ...requirePermission('products:read'), asyncHandler(async (_req, res) => {
  res.json({ colors: await prisma.color.findMany({ orderBy: { name: 'asc' } }) });
}));
r.post('/colors', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  res.status(201).json({ color: await prisma.color.create({ data: colorInputSchema.parse(req.body) }) });
}));
r.put('/colors/:id', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  res.json({ color: await prisma.color.update({ where: { id: req.params.id }, data: colorInputSchema.parse(req.body) }) });
}));
r.delete('/colors/:id', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  await prisma.color.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

// ---------- size systems ----------
r.get('/size-systems', ...requirePermission('products:read'), asyncHandler(async (_req, res) => {
  const rows = await prisma.sizeSystem.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { options: { orderBy: { sortOrder: 'asc' } } } });
  res.json({ sizeSystems: rows.map((s) => ({ id: s.id, name: s.name, description: s.description, options: s.options.map((o) => o.label) })) });
}));
r.post('/size-systems', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  const input = sizeSystemInputSchema.parse(req.body);
  const created = await prisma.sizeSystem.create({ data: { name: input.name, description: input.description, options: { create: input.options.map((label, i) => ({ label, sortOrder: i })) } } });
  res.status(201).json({ id: created.id });
}));
r.put('/size-systems/:id', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  const input = sizeSystemInputSchema.parse(req.body);
  await prisma.$transaction(async (tx) => {
    await tx.sizeSystem.update({ where: { id: req.params.id }, data: { name: input.name, description: input.description } });
    await tx.sizeOption.deleteMany({ where: { sizeSystemId: req.params.id } });
    await tx.sizeOption.createMany({ data: input.options.map((label, i) => ({ sizeSystemId: req.params.id, label, sortOrder: i })) });
  });
  res.json({ ok: true });
}));
r.delete('/size-systems/:id', ...requirePermission('catalog:write'), asyncHandler(async (req, res) => {
  await prisma.sizeSystem.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
}));
const aiGenerateSchema = z.object({
  imageUrl: z.string().url().max(2000).optional(),
  imageBase64: z.string().max(7_500_000).optional(),
  mimeType: z.string().max(100).optional(),
}).refine((d) => Boolean(d.imageUrl || (d.imageBase64 && d.mimeType)), {
  message: 'Upload an image before running AI auto-fill',
});

r.post('/generate-product-details', requirePermission('products:write'), asyncHandler(async (req, res) => {
  const input = aiGenerateSchema.parse(req.body);
  const details = await generateProductDetailsFromImage(input);
  res.json(details);
}));
export default r;
