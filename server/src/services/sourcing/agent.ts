import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { allocateCategoryQuotas, SOURCING_CATEGORIES } from './allocator';
import { analyzeSourcedProduct } from './aiAnalyzer';
import {
  buildVariationFingerprint,
  checkDuplicateCandidate,
  extractPinduoduoGoodsId,
  hashImageUrl,
} from './duplicateCheck';
import { discoverFromPinduoduo, type RawSourcedProduct } from './pinduoduoConnector';
import { calculateProductPricing } from './pricing';
import { publishCandidate } from './publisher';
import type { SourcingCategoryKey } from './weightEstimator';

export async function getOrCreateAgentConfig() {
  return prisma.sourcingAgentConfig.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      isPaused: false,
      autoPublish: false, // Review Mode ON by default until admin approves initial setup
      scheduleIntervalHours: 24,
      targetCountPerRun: 25,
      rmbToBdtRate: 20,
      shippingPerKgBdt: 900,
      markupPercent: 45,
      rotationIndex: 0,
      nextRunAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
}

export interface IngestResult {
  runId: string;
  discovered: number;
  analyzed: number;
  approved: number;
  pendingReview: number;
  rejected: number;
  duplicatesPrevented: number;
  uploaded: number;
  failed: number;
  shortfallNote?: string;
}

/**
 * Processes an array of raw Pinduoduo products through the full pipeline:
 * duplicate check -> AI/rule analysis -> weight estimation -> exact pricing ->
 * Review Mode queue OR autonomous publishing.
 */
export async function processProductBatch(
  rawProducts: RawSourcedProduct[],
  opts: {
    runId: string;
    autoPublish: boolean;
    actorUserId?: string;
    targetCount: number;
  },
): Promise<IngestResult> {
  const config = await getOrCreateAgentConfig();
  const pricingCfg = {
    rmbToBdtRate: Number(config.rmbToBdtRate),
    shippingPerKgBdt: Number(config.shippingPerKgBdt),
    markupPercent: Number(config.markupPercent),
  };

  let analyzed = 0;
  let approved = 0;
  let pendingReview = 0;
  let rejected = 0;
  let duplicatesPrevented = 0;
  let uploaded = 0;
  let failed = 0;

  for (const raw of rawProducts) {
    const goodsId = raw.sourceGoodsId ?? extractPinduoduoGoodsId(raw.sourceUrl);
    const dupCheck = await checkDuplicateCandidate({
      sourceUrl: raw.sourceUrl,
      sourceGoodsId: goodsId,
      title: raw.sourceTitle,
      imageUrls: raw.imageUrls,
      sizes: raw.sizes,
      colors: raw.colors,
    });

    if (dupCheck.isDuplicate) {
      duplicatesPrevented += 1;
      await prisma.sourcingCandidate.create({
        data: {
          runId: opts.runId,
          categoryKey: raw.categoryKey,
          sourceUrl: raw.sourceUrl,
          sourceGoodsId: goodsId,
          sourceTitle: raw.sourceTitle.slice(0, 200),
          title: raw.sourceTitle.slice(0, 200),
          shortDescription: '',
          description: '',
          rmbPrice: raw.rmbPrice,
          productCostBdt: 0,
          weightKg: 0.5,
          weightStatus: 'ESTIMATED',
          weightBasis: 'Skipped duplicate',
          shippingCostBdt: 0,
          totalLandedCostBdt: 0,
          profitAmountBdt: 0,
          rawSellingPriceBdt: 0,
          finalSellingPriceBdt: 0,
          sizesJson: raw.sizes,
          colorsJson: raw.colors,
          imageUrlsJson: raw.imageUrls,
          imageHashes: raw.imageUrls.map(hashImageUrl),
          variationHash: buildVariationFingerprint(raw.sizes, raw.colors),
          status: 'DUPLICATE',
          rejectionReason: dupCheck.reason ?? 'Duplicate detected',
        },
      });
      continue;
    }

    const analysis = await analyzeSourcedProduct(raw);
    analyzed += 1;

    const pricing = calculateProductPricing(raw.rmbPrice, analysis.weightKg, pricingCfg);
    const imageHashes = raw.imageUrls.map(hashImageUrl);
    const variationHash = buildVariationFingerprint(analysis.sizes, analysis.colors);

    const initialStatus = analysis.rejected
      ? 'REJECTED'
      : opts.autoPublish
        ? 'APPROVED'
        : 'PENDING_REVIEW';

    const candidate = await prisma.sourcingCandidate.create({
      data: {
        runId: opts.runId,
        categoryKey: analysis.categoryKey,
        sourceUrl: raw.sourceUrl,
        sourceGoodsId: goodsId,
        sourceTitle: raw.sourceTitle.slice(0, 200),
        title: analysis.title,
        shortDescription: analysis.shortDescription,
        description: analysis.description,
        rmbPrice: pricing.rmbPrice,
        productCostBdt: pricing.productCostBdt,
        weightKg: pricing.weightKg,
        weightStatus: analysis.weightStatus,
        weightBasis: analysis.weightBasis,
        shippingCostBdt: pricing.shippingCostBdt,
        totalLandedCostBdt: pricing.totalLandedCostBdt,
        profitAmountBdt: pricing.profitAmountBdt,
        rawSellingPriceBdt: pricing.rawSellingPriceBdt,
        finalSellingPriceBdt: pricing.finalSellingPriceBdt,
        sizesJson: analysis.sizes,
        colorsJson: analysis.colors,
        imageUrlsJson: raw.imageUrls,
        imageHashes,
        variationHash,
        tagsJson: analysis.tags,
        status: initialStatus,
        rejectionReason: analysis.rejectionReason ?? null,
      },
    });

    if (analysis.rejected) {
      rejected += 1;
      continue;
    }

    if (opts.autoPublish) {
      approved += 1;
      const pub = await publishCandidate(candidate.id, opts.actorUserId);
      if (pub.success) uploaded += 1;
      else failed += 1;
    } else {
      pendingReview += 1;
    }
  }

  const totalQualified = pendingReview + approved;
  const shortfallNote =
    totalQualified < opts.targetCount
      ? `Target was ${opts.targetCount} products; ${totalQualified} qualified products found (shortfall of ${opts.targetCount - totalQualified}).`
      : undefined;

  return {
    runId: opts.runId,
    discovered: rawProducts.length,
    analyzed,
    approved,
    pendingReview,
    rejected,
    duplicatesPrevented,
    uploaded,
    failed,
    shortfallNote,
  };
}

export async function triggerSourcingRun(opts: {
  triggerType: 'MANUAL' | 'SCHEDULED' | 'IMPORT';
  actorUserId?: string;
  importedProducts?: RawSourcedProduct[];
}) {
  const config = await getOrCreateAgentConfig();
  if (opts.triggerType === 'SCHEDULED' && config.isPaused) {
    return { skipped: true, reason: 'Agent is paused.' };
  }

  const quotas = allocateCategoryQuotas(config.targetCountPerRun, config.rotationIndex);
  const run = await prisma.sourcingRun.create({
    data: {
      triggerType: opts.triggerType,
      status: 'RUNNING',
      targetCount: config.targetCountPerRun,
      categoryQuotasJson: quotas,
      logsJson: [`[${new Date().toISOString()}] Started ${opts.triggerType} run with rotation index ${config.rotationIndex}`],
    },
  });

  try {
    let rawProducts: RawSourcedProduct[] = [];
    let authRequired = false;
    let message: string | undefined;

    if (opts.importedProducts && opts.importedProducts.length > 0) {
      rawProducts = opts.importedProducts;
    } else {
      const discovery = await discoverFromPinduoduo({
        quotas,
        storageStatePath: env.SOURCING_PINDUODUO_STORAGE_STATE,
      });
      rawProducts = discovery.products;
      authRequired = discovery.authRequired;
      message = discovery.message;
    }

    const result = await processProductBatch(rawProducts, {
      runId: run.id,
      autoPublish: config.autoPublish,
      actorUserId: opts.actorUserId,
      targetCount: config.targetCountPerRun,
    });

    const finalStatus = authRequired && rawProducts.length === 0 ? 'AWAITING_AUTH' : 'COMPLETED';
    const notes = [message, result.shortfallNote].filter(Boolean).join(' ');

    await prisma.sourcingRun.update({
      where: { id: run.id },
      data: {
        status: finalStatus,
        finishedAt: new Date(),
        discoveredCount: result.discovered,
        analyzedCount: result.analyzed,
        approvedCount: result.approved + result.pendingReview,
        rejectedCount: result.rejected,
        duplicatesPrevented: result.duplicatesPrevented,
        uploadedCount: result.uploaded,
        failedCount: result.failed,
        summaryNote: notes || null,
        logsJson: [
          `[${new Date().toISOString()}] Quotas: ${JSON.stringify(quotas)}`,
          `[${new Date().toISOString()}] Discovered: ${result.discovered}, Analyzed: ${result.analyzed}, Duplicates prevented: ${result.duplicatesPrevented}, Uploaded: ${result.uploaded}, Failed: ${result.failed}`,
          ...(notes ? [`[${new Date().toISOString()}] Note: ${notes}`] : []),
        ],
      },
    });

    // Advance rotation index & nextRunAt when run completes
    const nextRunAt = new Date(Date.now() + config.scheduleIntervalHours * 60 * 60 * 1000);
    await prisma.sourcingAgentConfig.update({
      where: { id: 1 },
      data: {
        lastRunAt: new Date(),
        nextRunAt,
        rotationIndex: finalStatus === 'COMPLETED' ? config.rotationIndex + 1 : config.rotationIndex,
      },
    });

    return { skipped: false, runId: run.id, status: finalStatus, ...result, message: notes || undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.sourcingRun.update({
      where: { id: run.id },
      data: {
        status: 'FAILED',
        finishedAt: new Date(),
        summaryNote: message.slice(0, 1000),
      },
    });
    throw err;
  }
}

export async function getAgentDashboardStats() {
  const config = await getOrCreateAgentConfig();
  const [runs, candidates, lastRun, activeRun] = await Promise.all([
    prisma.sourcingRun.findMany({ orderBy: { startedAt: 'desc' }, take: 20 }),
    prisma.sourcingCandidate.findMany({
      select: {
        categoryKey: true,
        status: true,
        rmbPrice: true,
        weightKg: true,
        shippingCostBdt: true,
        totalLandedCostBdt: true,
        finalSellingPriceBdt: true,
        profitAmountBdt: true,
      },
    }),
    prisma.sourcingRun.findFirst({ orderBy: { startedAt: 'desc' } }),
    prisma.sourcingRun.findFirst({ where: { status: 'RUNNING' }, orderBy: { startedAt: 'desc' } }),
  ]);

  const totals = {
    discovered: candidates.length,
    analyzed: candidates.filter((c) => c.status !== 'DUPLICATE').length,
    approved: candidates.filter((c) => c.status === 'APPROVED' || c.status === 'UPLOADED').length,
    pendingReview: candidates.filter((c) => c.status === 'PENDING_REVIEW').length,
    rejected: candidates.filter((c) => c.status === 'REJECTED').length,
    uploaded: candidates.filter((c) => c.status === 'UPLOADED').length,
    failed: candidates.filter((c) => c.status === 'FAILED').length,
    duplicatesPrevented: candidates.filter((c) => c.status === 'DUPLICATE').length,
  };

  const byCategory: Record<SourcingCategoryKey, number> = {
    WOMENS_CLOTHING: 0,
    WOMENS_SHOES: 0,
    WOMENS_ACCESSORIES: 0,
    MENS_CLOTHING: 0,
    MENS_SHOES: 0,
    MENS_ACCESSORIES: 0,
  };
  for (const c of candidates) {
    if (c.status === 'UPLOADED' && SOURCING_CATEGORIES.includes(c.categoryKey as SourcingCategoryKey)) {
      byCategory[c.categoryKey as SourcingCategoryKey] += 1;
    }
  }

  const priced = candidates.filter((c) => c.status !== 'DUPLICATE' && c.status !== 'REJECTED');
  const avg = (vals: number[]) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0);

  const pricingAnalysis = {
    avgRmbPrice: Number(avg(priced.map((c) => Number(c.rmbPrice))).toFixed(2)),
    avgWeightKg: Number(avg(priced.map((c) => Number(c.weightKg))).toFixed(3)),
    avgShippingCostBdt: Math.round(avg(priced.map((c) => Number(c.shippingCostBdt)))),
    avgLandedCostBdt: Math.round(avg(priced.map((c) => Number(c.totalLandedCostBdt)))),
    avgSellingPriceBdt: Math.round(avg(priced.map((c) => Number(c.finalSellingPriceBdt)))),
    totalProjectedProfitBdt: Math.round(
      candidates
        .filter((c) => c.status === 'UPLOADED' || c.status === 'APPROVED' || c.status === 'PENDING_REVIEW')
        .reduce((sum, c) => sum + Number(c.profitAmountBdt), 0),
    ),
  };

  return {
    config,
    currentStatus: activeRun ? 'RUNNING' : config.isPaused ? 'PAUSED' : lastRun?.status ?? 'IDLE',
    lastExecutionAt: config.lastRunAt,
    nextScheduledAt: config.nextRunAt,
    nextQuotas: allocateCategoryQuotas(config.targetCountPerRun, config.rotationIndex),
    totals,
    uploadedByCategory: byCategory,
    pricingAnalysis,
    recentRuns: runs,
  };
}
