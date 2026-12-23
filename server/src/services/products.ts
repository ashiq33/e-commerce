import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { prisma } from '../config/prisma';
import { conflict, notFound } from '../utils/errors';
import { slugify, uniqueSlug } from '../utils/slug';
import type { ProductInput, ProductListQuery } from '../validators';
import { audit } from './audit';
import { changeStock, type Tx } from './inventory';
import { cardInclude, detailInclude, toCard, toDetail } from './productView';
import { rankProducts } from './search';
import { destroyImages } from './upload';

const SALES_STATUSES = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as const;
const TX_OPTS = { maxWait: 10_000, timeout: 60_000 };

async function categoryIdsFor(slug: string) {
  const rows = await prisma.category.findMany({
    where: { isActive: true, OR: [{ slug }, { parent: { slug } }] },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export async function listProducts(q: ProductListQuery) {
  const where: Prisma.ProductWhereInput = { status: 'ACTIVE' };
  if (q.category) where.categoryId = { in: await categoryIdsFor(q.category) };
  if (q.brand) where.brand = { slug: q.brand };
  if (q.minPrice !== undefined || q.maxPrice !== undefined) where.currentPrice = { gte: q.minPrice, lte: q.maxPrice };
  if (q.featured) where.isFeatured = true;
  if (q.isNew) where.isNewArrival = true;
  if (q.onSale) where.salePrice = { not: null };

  const variantConds: Prisma.ProductVariantWhereInput[] = [];
  if (q.size) variantConds.push({ sizeLabel: { equals: q.size, mode: 'insensitive' } });
  if (q.color) variantConds.push({ color: { name: { equals: q.color, mode: 'insensitive' } } });
  if (q.inStock) variantConds.push({ inventory: { is: { quantity: { gt: 0 } } } });
  if (variantConds.length) where.variants = { some: { isActive: true, AND: variantConds } };

  const ranked = q.q ? await rankProducts(q.q) : null;
  if (ranked) where.id = { in: ranked.map((r) => r.id) };

  if (ranked) {
    const rows = await prisma.product.findMany({ where, include: cardInclude });
    const score = new Map(ranked.map((r) => [r.id, r.score]));
    rows.sort((a, b) => {
      if (q.sort === 'price_asc') return a.currentPrice.comparedTo(b.currentPrice);
      if (q.sort === 'price_desc') return b.currentPrice.comparedTo(a.currentPrice);
      if (q.sort === 'newest') return b.createdAt.getTime() - a.createdAt.getTime();
      return (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0);
    });
    const total = rows.length;
    const page = rows.slice((q.page - 1) * q.limit, q.page * q.limit);
    return {
      items: page.map((p) => ({ ...toCard(p), relevance: Number((score.get(p.id) ?? 0).toFixed(2)) })),
      total,
      page: q.page,
      limit: q.limit,
      pages: Math.max(1, Math.ceil(total / q.limit)),
    };
  }

  const orderBy: Prisma.ProductOrderByWithRelationInput =
    q.sort === 'price_asc' ? { currentPrice: 'asc' } : q.sort === 'price_desc' ? { currentPrice: 'desc' } : { createdAt: 'desc' };
  const [total, rows] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({ where, include: cardInclude, orderBy, skip: (q.page - 1) * q.limit, take: q.limit }),
  ]);
  return { items: rows.map(toCard), total, page: q.page, limit: q.limit, pages: Math.max(1, Math.ceil(total / q.limit)) };
}

export async function bestSellers(limit = 8) {
  const grouped = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: { productId: { not: null }, order: { status: { in: [...SALES_STATUSES] } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: limit * 2,
  });
  const ids = grouped.map((g) => g.productId!).filter(Boolean);
  const rows = await prisma.product.findMany({ where: { id: { in: ids }, status: 'ACTIVE' }, include: cardInclude });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p).slice(0, limit);
  return ordered.map(toCard);
}

export async function getProductBySlug(slug: string) {
  const p = await prisma.product.findFirst({ where: { slug, status: 'ACTIVE' }, include: detailInclude });
  if (!p) throw notFound('Product not found');
  return toDetail(p, { includeInactive: false });
}

export async function relatedProducts(slug: string, limit = 8) {
  const p = await prisma.product.findFirst({ where: { slug, status: 'ACTIVE' }, select: { id: true, categoryId: true, brandId: true, tags: true } });
  if (!p) throw notFound('Product not found');
  const rows = await prisma.product.findMany({
    where: {
      status: 'ACTIVE',
      id: { not: p.id },
      OR: [{ categoryId: p.categoryId }, ...(p.brandId ? [{ brandId: p.brandId }] : []), ...(p.tags.length ? [{ tags: { hasSome: p.tags } }] : [])],
    },
    include: cardInclude,
    orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
    take: limit,
  });
  return rows.map(toCard);
}

// ------------------------------------------------------------------ admin

export async function listAdminProducts(q: { q?: string; status?: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'; categoryId?: string; page: number; limit: number }) {
  const where: Prisma.ProductWhereInput = {
    status: q.status,
    categoryId: q.categoryId,
    ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { sku: { contains: q.q, mode: 'insensitive' } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: { category: { select: { name: true } }, brand: { select: { name: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1 }, variants: { include: { inventory: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
  ]);
  return {
    total,
    page: q.page,
    pages: Math.max(1, Math.ceil(total / q.limit)),
    items: rows.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      status: p.status,
      isFeatured: p.isFeatured,
      isNewArrival: p.isNewArrival,
      isPreOrder: p.isPreOrder,
      category: p.category.name,
      brand: p.brand?.name ?? null,
      currentPrice: p.currentPrice,
      regularPrice: p.regularPrice,
      image: p.images[0]?.url ?? null,
      variantCount: p.variants.length,
      totalStock: p.variants.filter((v) => v.isActive).reduce((s, v) => s + (v.inventory?.quantity ?? 0), 0),
      updatedAt: p.updatedAt,
    })),
  };
}

export async function getAdminProduct(id: string) {
  const p = await prisma.product.findUnique({ where: { id }, include: detailInclude });
  if (!p) throw notFound('Product not found');
  return toDetail(p, { includeInactive: true });
}

const generateSku = () => 'LT-' + randomBytes(4).toString('hex').toUpperCase();

function baseData(input: ProductInput) {
  return {
    name: input.name,
    description: input.description,
    shortDescription: input.shortDescription,
    regularPrice: input.regularPrice,
    salePrice: input.salePrice,
    currentPrice: input.salePrice ?? input.regularPrice,
    status: input.status,
    isFeatured: input.isFeatured,
    isNewArrival: input.isNewArrival,
    isPreOrder: input.isPreOrder,
    weightGrams: input.weightGrams,
    tags: input.tags,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    categoryId: input.categoryId,
    brandId: input.brandId,
  };
}

async function syncImages(tx: Tx, productId: string, images: ProductInput['images']): Promise<string[]> {
  const existing = await tx.productImage.findMany({ where: { productId } });
  const keep = new Set(images.filter((i) => i.id).map((i) => i.id!));
  const removed = existing.filter((e) => !keep.has(e.id));
  if (removed.length) await tx.productImage.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } });
  for (const [idx, img] of images.entries()) {
    const data = { url: img.url, publicId: img.publicId, alt: img.alt ?? null, colorId: img.colorId, sortOrder: idx };
    if (img.id && existing.some((e) => e.id === img.id)) await tx.productImage.update({ where: { id: img.id }, data });
    else await tx.productImage.create({ data: { ...data, productId } });
  }
  return removed.map((r) => r.publicId);
}

const skuPart = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, '');

function reserveVariantSku(taken: Set<string>, base: string): string {
  let sku = base;
  let n = 1;
  while (taken.has(sku)) {
    n += 1;
    sku = `${base}-${n}`;
  }
  taken.add(sku);
  return sku;
}

async function syncVariants(tx: Tx, product: { id: string; sku: string }, variants: ProductInput['variants'], userId?: string) {
  const existing = await tx.productVariant.findMany({ where: { productId: product.id }, include: { inventory: true } });
  const existingMap = new Map(existing.map((e) => [e.id, e]));
  const colorIds = [...new Set(variants.map((v) => v.colorId).filter((c): c is string => !!c))];
  const colors = colorIds.length ? await tx.color.findMany({ where: { id: { in: colorIds } } }) : [];
  const colorName = new Map(colors.map((c) => [c.id, c.name]));

  // Single batch lookup for removed variants used in past orders
  const keep = new Set(variants.filter((v) => v.id).map((v) => v.id!));
  const removedIds = existing.filter((ex) => !keep.has(ex.id)).map((ex) => ex.id);
  if (removedIds.length) {
    const usedRows = await tx.orderItem.findMany({
      where: { variantId: { in: removedIds } },
      select: { variantId: true },
      distinct: ['variantId'],
    });
    const usedSet = new Set(usedRows.map((r) => r.variantId).filter((x): x is string => !!x));
    const toArchive = removedIds.filter((rid) => usedSet.has(rid));
    const toDelete = removedIds.filter((rid) => !usedSet.has(rid));
    if (toArchive.length) await tx.productVariant.updateMany({ where: { id: { in: toArchive } }, data: { isActive: false } });
    if (toDelete.length) await tx.productVariant.deleteMany({ where: { id: { in: toDelete } } });
  }

  // Single batch lookup for all SKUs matching this product's SKU prefix
  const existingSkus = await tx.productVariant.findMany({
    where: { sku: { startsWith: product.sku } },
    select: { sku: true },
  });
  const takenSkus = new Set(existingSkus.map((r) => r.sku));

  for (const [idx, v] of variants.entries()) {
    const current = v.id ? existingMap.get(v.id) : undefined;
    if (current) {
      await tx.productVariant.update({
        where: { id: current.id },
        data: { sizeLabel: v.sizeLabel, colorId: v.colorId, price: v.price, isActive: v.isActive, sortOrder: idx },
      });
      const have = current.inventory?.quantity ?? 0;
      if (have !== v.stock) {
        await changeStock(tx, { variantId: current.id, delta: v.stock - have, type: 'ADJUSTMENT', reason: 'Edited in product form', userId });
      }
    } else {
      const base = [
        product.sku,
        v.sizeLabel ? skuPart(v.sizeLabel) : null,
        v.colorId ? skuPart(colorName.get(v.colorId) ?? '') : null,
      ]
        .filter(Boolean)
        .join('-');
      const created = await tx.productVariant.create({
        data: {
          productId: product.id,
          sku: reserveVariantSku(takenSkus, base),
          sizeLabel: v.sizeLabel,
          colorId: v.colorId,
          price: v.price,
          isActive: v.isActive,
          sortOrder: idx,
          inventory: { create: { quantity: 0 } },
        },
      });
      if (v.stock > 0) {
        await changeStock(tx, { variantId: created.id, delta: v.stock, type: 'INITIAL', reason: 'Initial stock', userId });
      }
    }
  }
}

export async function createProduct(input: ProductInput, userId?: string) {
  const slug = await uniqueSlug(input.slug || input.name, async (s) => !!(await prisma.product.findUnique({ where: { slug: s }, select: { id: true } })));
  const sku = (input.sku ?? generateSku()).toUpperCase();
  const created = await prisma.$transaction(async (tx) => {
    const product = await tx.product.create({ data: { ...baseData(input), slug, sku } });
    await syncImages(tx, product.id, input.images);
    await syncVariants(tx, product, input.variants, userId);
    return product;
  }, TX_OPTS);
  await audit(userId, 'product.create', 'Product', created.id, { name: created.name, sku: created.sku });
  return getAdminProduct(created.id);
}

export async function updateProduct(id: string, input: ProductInput, userId?: string) {
  const current = await prisma.product.findUnique({ where: { id } });
  if (!current) throw notFound('Product not found');

  let slug = current.slug;
  if (input.slug && slugify(input.slug) !== current.slug) {
    slug = slugify(input.slug);
    const taken = await prisma.product.findFirst({ where: { slug, id: { not: id } }, select: { id: true } });
    if (taken) throw conflict('That URL slug is already used by another product');
  }
  const sku = (input.sku ?? current.sku).toUpperCase();

  const removedPublicIds = await prisma.$transaction(async (tx) => {
    const product = await tx.product.update({ where: { id }, data: { ...baseData(input), slug, sku } });
    const removed = await syncImages(tx, product.id, input.images);
    await syncVariants(tx, product, input.variants, userId);
    return removed;
  }, TX_OPTS);
  await destroyImages(removedPublicIds);
  await audit(userId, 'product.update', 'Product', id, { name: input.name });
  return getAdminProduct(id);
}

export async function deleteProduct(id: string, userId?: string) {
  const p = await prisma.product.findUnique({ where: { id }, include: { images: true } });
  if (!p) throw notFound('Product not found');

  if (p.status !== 'ARCHIVED') {
    const ordered = await prisma.orderItem.count({ where: { productId: id } });
    if (ordered > 0) {
      await prisma.product.update({ where: { id }, data: { status: 'ARCHIVED' } });
      await audit(userId, 'product.archive', 'Product', id, { reason: 'has orders' });
      return { deleted: false, archived: true };
    }
  }

  await prisma.product.delete({ where: { id } });
  await destroyImages(p.images.map((i) => i.publicId));
  await audit(userId, 'product.delete', 'Product', id, { name: p.name, wasArchived: p.status === 'ARCHIVED' });
  return { deleted: true, archived: false };
}
