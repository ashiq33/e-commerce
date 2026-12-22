import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { cloudinaryConfigured } from '../../config/cloudinary';
import { cache } from '../../utils/cache';
import { createProduct } from '../products';
import { uploadImage } from '../upload';
import { DEFAULT_CATEGORY_SLUG_MAP } from './allocator';
import type { SourcingCategoryKey } from './weightEstimator';

async function resolveCategoryId(
  categoryKey: SourcingCategoryKey,
  customMap: Record<string, string> | null,
): Promise<string> {
  if (customMap?.[categoryKey]) {
    const exists = await prisma.category.findUnique({ where: { id: customMap[categoryKey] }, select: { id: true } });
    if (exists) return exists.id;
  }

  const slug = DEFAULT_CATEGORY_SLUG_MAP[categoryKey];
  const bySlug = await prisma.category.findUnique({ where: { slug }, select: { id: true } });
  if (bySlug) return bySlug.id;

  const firstActive = await prisma.category.findFirst({ where: { isActive: true }, select: { id: true } });
  if (!firstActive) throw new Error('No active categories exist in the database.');
  return firstActive.id;
}

async function resolveColorId(name: string): Promise<string | null> {
  const clean = name.trim();
  if (!clean || clean.toLowerCase() === 'default') return null;

  const existing = await prisma.color.findFirst({
    where: { name: { equals: clean, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) return existing.id;

  const palette: Record<string, string> = {
    black: '#111111',
    white: '#F8F8F8',
    ivory: '#F5F2EB',
    beige: '#D8C9B5',
    brown: '#6B4423',
    navy: '#1B2A4A',
    blue: '#2563EB',
    red: '#B91C1C',
    green: '#166534',
    olive: '#556B2F',
    grey: '#6B7280',
    gray: '#6B7280',
    pink: '#DB2777',
    gold: '#B69A64',
    silver: '#9CA3AF',
    cream: '#FFFDD0',
    khaki: '#C3B091',
  };
  const hex = palette[clean.toLowerCase()] ?? '#666666';
  try {
    const created = await prisma.color.create({ data: { name: clean, hex } });
    return created.id;
  } catch {
    const retry = await prisma.color.findFirst({
      where: { name: { equals: clean, mode: 'insensitive' } },
      select: { id: true },
    });
    return retry?.id ?? null;
  }
}

async function mirrorImageToCloudinary(
  imageUrl: string,
  index: number,
  alt: string,
): Promise<{ url: string; publicId: string; alt: string; colorId: string | null } | null> {
  if (!cloudinaryConfigured) {
    return null;
  }
  try {
    const res = await fetch(imageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LavishThings-Agent/1.0)',
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) return null;

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 1024) return null;

    const uploaded = await uploadImage(buffer, 'products');
    return {
      url: uploaded.url,
      publicId: uploaded.publicId,
      alt: `${alt} - view ${index + 1}`.slice(0, 180),
      colorId: null,
    };
  } catch (err) {
    console.warn('Failed to mirror image to Cloudinary:', imageUrl, err instanceof Error ? err.message : err);
    return null;
  }
}

export interface PublishResult {
  success: boolean;
  productId?: string;
  skippedDuplicate?: boolean;
  error?: string;
}

/**
 * Idempotent publisher that uploads an APPROVED SourcingCandidate to the live
 * Neon PostgreSQL Product catalog and verifies persistence immediately after.
 */
export async function publishCandidate(candidateId: string, actorUserId?: string): Promise<PublishResult> {
  const candidate = await prisma.sourcingCandidate.findUnique({ where: { id: candidateId } });
  if (!candidate) return { success: false, error: 'Candidate not found' };

  // Idempotency guard: if already linked to a product, verify it still exists.
  if (candidate.status === 'UPLOADED' && candidate.productId) {
    const exists = await prisma.product.findUnique({ where: { id: candidate.productId }, select: { id: true } });
    if (exists) return { success: true, productId: exists.id, skippedDuplicate: true };
  }

  const config = await prisma.sourcingAgentConfig.findUnique({ where: { id: 1 } });
  const categoryMap = (config?.categoryMapJson as Record<string, string> | null) ?? null;

  try {
    const categoryId = await resolveCategoryId(candidate.categoryKey as SourcingCategoryKey, categoryMap);
    const sizes = (candidate.sizesJson as string[] | null) ?? ['Standard'];
    const colors = (candidate.colorsJson as string[] | null) ?? ['Default'];
    const rawImages = (candidate.imageUrlsJson as string[] | null) ?? [];

    // Mirror up to 6 unique high-quality images to Cloudinary
    const images: Array<{ url: string; publicId: string; alt: string | null; colorId: string | null }> = [];
    for (let i = 0; i < Math.min(rawImages.length, 6); i++) {
      const mirrored = await mirrorImageToCloudinary(rawImages[i], i, candidate.title);
      if (mirrored) images.push(mirrored);
    }

    // Build size × color variants (defaulting stock to 10 pre-order units each)
    const variants: Array<{
      sizeLabel: string | null;
      colorId: string | null;
      price: null;
      stock: number;
      isActive: boolean;
    }> = [];
    const colorIds = await Promise.all(colors.map((c) => resolveColorId(c)));
    const safeColors = colorIds.length ? colorIds : [null];
    const safeSizes = sizes.length ? sizes : [null];

    for (const colorId of safeColors) {
      for (const sizeLabel of safeSizes) {
        variants.push({
          sizeLabel: sizeLabel ? String(sizeLabel).slice(0, 30) : null,
          colorId,
          price: null,
          stock: 10,
          isActive: true,
        });
      }
    }

    const sellingPrice = new Prisma.Decimal(candidate.finalSellingPriceBdt);
    const weightGrams = Math.round(Number(candidate.weightKg) * 1000);
    const tags = Array.isArray(candidate.tagsJson)
      ? (candidate.tagsJson as string[]).slice(0, 20)
      : ['pre-order', 'sourced-pdd'];

    const product = await createProduct(
      {
        name: candidate.title,
        categoryId,
        brandId: null,
        description: candidate.description,
        shortDescription: candidate.shortDescription,
        regularPrice: sellingPrice,
        salePrice: null,
        status: 'ACTIVE',
        isFeatured: false,
        isNewArrival: true,
        isPreOrder: true,
        weightGrams,
        tags,
        seoTitle: candidate.title.slice(0, 150),
        seoDescription: candidate.shortDescription.slice(0, 300),
        variants: variants.slice(0, 100),
        images,
      },
      actorUserId,
    );

    // Post-upload verification against Neon PostgreSQL
    const verified = await prisma.product.findUnique({ where: { id: product.id }, select: { id: true } });
    if (!verified) throw new Error('Product creation verification failed: record not found after insert.');

    await prisma.sourcingCandidate.update({
      where: { id: candidate.id },
      data: {
        status: 'UPLOADED',
        productId: verified.id,
        uploadedAt: new Date(),
        lastError: null,
      },
    });

    cache.invalidatePrefix('public:');
    cache.invalidate('admin:dashboard');
    return { success: true, productId: verified.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.sourcingCandidate.update({
      where: { id: candidate.id },
      data: {
        status: 'FAILED',
        retryCount: { increment: 1 },
        lastError: message.slice(0, 1000),
      },
    });
    return { success: false, error: message };
  }
}
