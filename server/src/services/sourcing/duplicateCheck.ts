import { createHash } from 'node:crypto';
import { prisma } from '../../config/prisma';

export interface DuplicateCheckInput {
  sourceUrl: string;
  sourceGoodsId?: string | null;
  title: string;
  imageUrls: string[];
  sizes?: string[];
  colors?: string[];
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  reason?: string;
  matchedProductId?: string | null;
  matchedCandidateId?: string | null;
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenJaccardSimilarity(a: string, b: string): number {
  const setA = new Set(normalizeTitle(a).split(' ').filter((w) => w.length > 2));
  const setB = new Set(normalizeTitle(b).split(' ').filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection += 1;
  }
  return intersection / (setA.size + setB.size - intersection);
}

export function hashImageUrl(url: string): string {
  const canonical = url.trim().split('?')[0].toLowerCase();
  return createHash('sha256').update(canonical).digest('hex');
}

export function buildVariationFingerprint(sizes: string[] = [], colors: string[] = []): string {
  const s = [...new Set(sizes.map((x) => x.trim().toUpperCase()))].sort().join(',');
  const c = [...new Set(colors.map((x) => x.trim().toUpperCase()))].sort().join(',');
  return createHash('sha256').update(`S:${s}|C:${c}`).digest('hex').slice(0, 16);
}

export function extractPinduoduoGoodsId(url: string): string | null {
  try {
    const u = new URL(url);
    const paramId = u.searchParams.get('goods_id') || u.searchParams.get('goodsId');
    if (paramId && /^\d+$/.test(paramId)) return paramId;
    const pathMatch = u.pathname.match(/(?:goods|item)[/_-](\d+)/i);
    return pathMatch?.[1] ?? null;
  } catch {
    const match = url.match(/goods_id=(\d+)/i);
    return match?.[1] ?? null;
  }
}

export async function checkDuplicateCandidate(input: DuplicateCheckInput): Promise<DuplicateCheckResult> {
  const goodsId = input.sourceGoodsId ?? extractPinduoduoGoodsId(input.sourceUrl);
  const cleanUrl = input.sourceUrl.trim();
  const imageHashes = input.imageUrls.map(hashImageUrl);
  const variationFp = buildVariationFingerprint(input.sizes, input.colors);
  const normTitle = normalizeTitle(input.title);

  const bySource = await prisma.sourcingCandidate.findFirst({
    where: {
      OR: [{ sourceUrl: cleanUrl }, ...(goodsId ? [{ sourceGoodsId: goodsId }] : [])],
      status: { in: ['PENDING_REVIEW', 'APPROVED', 'UPLOADED'] },
    },
    select: { id: true, productId: true, sourceTitle: true },
  });
  if (bySource) {
    return {
      isDuplicate: true,
      reason: `Matched existing supplier listing (${goodsId ?? cleanUrl})`,
      matchedCandidateId: bySource.id,
      matchedProductId: bySource.productId,
    };
  }

  if (imageHashes.length > 0) {
    const byImage = await prisma.sourcingCandidate.findFirst({
      where: {
        imageHashes: { hasSome: imageHashes },
        status: { in: ['PENDING_REVIEW', 'APPROVED', 'UPLOADED'] },
      },
      select: { id: true, productId: true },
    });
    if (byImage) {
      return {
        isDuplicate: true,
        reason: 'Matched existing product image hash in sourcing history',
        matchedCandidateId: byImage.id,
        matchedProductId: byImage.productId,
      };
    }
  }

  const existingProducts = await prisma.product.findMany({
    select: { id: true, name: true },
    take: 500,
    orderBy: { createdAt: 'desc' },
  });
  for (const prod of existingProducts) {
    if (normalizeTitle(prod.name) === normTitle || tokenJaccardSimilarity(prod.name, input.title) >= 0.82) {
      return {
        isDuplicate: true,
        reason: `Similar title already exists in catalog: "${prod.name}"`,
        matchedProductId: prod.id,
      };
    }
  }

  const recentCandidates = await prisma.sourcingCandidate.findMany({
    where: { status: { in: ['PENDING_REVIEW', 'APPROVED', 'UPLOADED'] } },
    select: { id: true, title: true, variationHash: true, productId: true },
    take: 500,
    orderBy: { createdAt: 'desc' },
  });
  for (const c of recentCandidates) {
    const sim = tokenJaccardSimilarity(c.title, input.title);
    if (sim >= 0.85 || (sim >= 0.65 && c.variationHash && c.variationHash === variationFp)) {
      return {
        isDuplicate: true,
        reason: `Similar candidate already sourced: "${c.title}"`,
        matchedCandidateId: c.id,
        matchedProductId: c.productId,
      };
    }
  }

  return { isDuplicate: false };
}
