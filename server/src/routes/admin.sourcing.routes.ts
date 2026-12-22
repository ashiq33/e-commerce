import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { requirePermission } from '../middleware/auth';
import { audit } from '../services/audit';
import { getAgentDashboardStats, getOrCreateAgentConfig, triggerSourcingRun } from '../services/sourcing/agent';
import { calculateProductPricing } from '../services/sourcing/pricing';
import { publishCandidate } from '../services/sourcing/publisher';
import { asyncHandler, badRequest, notFound } from '../utils/errors';

const r = Router();
const uid = (req: { user?: { id: string } }) => req.user?.id;

const categoryEnum = z.enum([
  'WOMENS_CLOTHING',
  'WOMENS_SHOES',
  'WOMENS_ACCESSORIES',
  'MENS_CLOTHING',
  'MENS_SHOES',
  'MENS_ACCESSORIES',
]);

const configPatchSchema = z.object({
  isPaused: z.boolean().optional(),
  autoPublish: z.boolean().optional(),
  scheduleIntervalHours: z.number().int().min(1).max(720).optional(),
  targetCountPerRun: z.number().int().min(1).max(100).optional(),
  rmbToBdtRate: z.number().positive().max(1000).optional(),
  shippingPerKgBdt: z.number().positive().max(50_000).optional(),
  markupPercent: z.number().min(0).max(500).optional(),
  categoryMapJson: z.record(z.string()).nullable().optional(),
});

const importProductSchema = z.object({
  sourceUrl: z.string().url(),
  sourceGoodsId: z.string().max(64).nullish(),
  categoryKey: categoryEnum,
  sourceTitle: z.string().min(2).max(200),
  sourceDescription: z.string().max(5000).default(''),
  rmbPrice: z.number().positive().max(100_000),
  supplierWeightGrams: z.number().int().min(10).max(20_000).nullish(),
  sizes: z.array(z.string().min(1).max(30)).default(['Standard']),
  colors: z.array(z.string().min(1).max(40)).default(['Default']),
  imageUrls: z.array(z.string().url()).min(1).max(10),
});

const candidatePatchSchema = z.object({
  title: z.string().min(2).max(180).optional(),
  shortDescription: z.string().max(480).optional(),
  description: z.string().max(9500).optional(),
  categoryKey: categoryEnum.optional(),
  weightKg: z.number().positive().max(30).optional(),
  weightStatus: z.enum(['VERIFIED', 'ESTIMATED']).optional(),
  rmbPrice: z.number().positive().max(100_000).optional(),
  finalSellingPriceBdt: z.number().positive().max(1_000_000).optional(),
  sizes: z.array(z.string().min(1).max(30)).min(1).max(20).optional(),
  colors: z.array(z.string().min(1).max(40)).min(1).max(20).optional(),
  imageUrls: z.array(z.string().url()).min(1).max(10).optional(),
  status: z.enum(['PENDING_REVIEW', 'APPROVED', 'REJECTED']).optional(),
  rejectionReason: z.string().max(500).nullable().optional(),
});

// ---------- Dashboard & Status ----------
r.get(
  '/sourcing/stats',
  ...requirePermission('products:read'),
  asyncHandler(async (_req, res) => {
    res.json(await getAgentDashboardStats());
  }),
);

// ---------- Config & Pause/Resume ----------
r.patch(
  '/sourcing/config',
  ...requirePermission('products:write'),
  asyncHandler(async (req, res) => {
    const patch = configPatchSchema.parse(req.body);
    await getOrCreateAgentConfig();
    const updated = await prisma.sourcingAgentConfig.update({
      where: { id: 1 },
      data: {
        ...patch,
        ...(patch.categoryMapJson === null ? { categoryMapJson: undefined } : {}),
      },
    });
    await audit(uid(req), 'sourcing.config.update', 'SourcingAgentConfig', '1', patch as never);
    res.json({ config: updated });
  }),
);

r.post(
  '/sourcing/pause',
  ...requirePermission('products:write'),
  asyncHandler(async (req, res) => {
    await getOrCreateAgentConfig();
    const config = await prisma.sourcingAgentConfig.update({ where: { id: 1 }, data: { isPaused: true } });
    await audit(uid(req), 'sourcing.pause', 'SourcingAgentConfig', '1');
    res.json({ config });
  }),
);

r.post(
  '/sourcing/resume',
  ...requirePermission('products:write'),
  asyncHandler(async (req, res) => {
    await getOrCreateAgentConfig();
    const config = await prisma.sourcingAgentConfig.update({ where: { id: 1 }, data: { isPaused: false } });
    await audit(uid(req), 'sourcing.resume', 'SourcingAgentConfig', '1');
    res.json({ config });
  }),
);

// ---------- Trigger Run (Manual / Structured Import / External Cron) ----------
r.post(
  '/sourcing/run',
  ...requirePermission('products:write'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        products: z.array(importProductSchema).max(50).optional(),
      })
      .parse(req.body ?? {});

    const result = await triggerSourcingRun({
      triggerType: body.products?.length ? 'IMPORT' : 'MANUAL',
      actorUserId: uid(req),
      importedProducts: body.products?.map((p) => ({
        ...p,
        sourceGoodsId: p.sourceGoodsId ?? null,
      })),
    });
    await audit(uid(req), 'sourcing.run.trigger', 'SourcingRun', result.runId ?? undefined);
    res.status(201).json(result);
  }),
);

// External cron webhook (e.g. GitHub Actions / Render Cron Job) using shared secret
r.post(
  '/sourcing/cron-trigger',
  asyncHandler(async (req, res) => {
    if (!env.SOURCING_CRON_SECRET) throw badRequest('SOURCING_CRON_SECRET is not configured');
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${env.SOURCING_CRON_SECRET}`) {
      res.status(401).json({ error: 'Unauthorized cron trigger' });
      return;
    }
    const result = await triggerSourcingRun({ triggerType: 'SCHEDULED' });
    res.json(result);
  }),
);

// Trigger GitHub Actions cloud Playwright worker silently in the background
r.post(
  '/sourcing/trigger-github',
  ...requirePermission('products:write'),
  asyncHandler(async (req, res) => {
    const token = process.env.GITHUB_WORKFLOW_TOKEN?.trim();
    if (!token) {
      throw badRequest('GITHUB_WORKFLOW_TOKEN is not configured in Render environment variables.');
    }

    const ghRes = await fetch(
      'https://api.github.com/repos/ashiq33/e-commerce/actions/workflows/sourcing-agent-cron.yml/dispatches',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
          'User-Agent': 'lavish-things-api',
        },
        body: JSON.stringify({ ref: 'main' }),
      },
    );

    if (!ghRes.ok) {
      const errText = await ghRes.text().catch(() => '');
      res.status(502).json({
        error: `GitHub dispatch failed (HTTP ${ghRes.status}): ${errText.slice(0, 200)}`,
      });
      return;
    }

    await audit(uid(req), 'sourcing.github.dispatch', 'SourcingAgentConfig', '1');
    res.status(202).json({
      triggered: true,
      message: 'Sourcing run started in the background on GitHub Actions. New candidates will appear here in ~1 minute.',
    });
  }),
);

// ---------- Candidates Review Queue ----------
r.get(
  '/sourcing/candidates',
  ...requirePermission('products:read'),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const categoryKey =
      typeof req.query.categoryKey === 'string' && req.query.categoryKey ? req.query.categoryKey : undefined;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50)));

    const items = await prisma.sourcingCandidate.findMany({
      where: {
        ...(status ? { status: status as never } : {}),
        ...(categoryKey ? { categoryKey: categoryKey as never } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    res.json({ items });
  }),
);

r.patch(
  '/sourcing/candidates/:id',
  ...requirePermission('products:write'),
  asyncHandler(async (req, res) => {
    const patch = candidatePatchSchema.parse(req.body);
    const existing = await prisma.sourcingCandidate.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound('Candidate not found');

    const config = await getOrCreateAgentConfig();
    const rmbPrice = patch.rmbPrice ?? Number(existing.rmbPrice);
    const weightKg = patch.weightKg ?? Number(existing.weightKg);
    const pricing = calculateProductPricing(rmbPrice, weightKg, {
      rmbToBdtRate: Number(config.rmbToBdtRate),
      shippingPerKgBdt: Number(config.shippingPerKgBdt),
      markupPercent: Number(config.markupPercent),
    });

    // Respect manual final price override if provided; otherwise use exact formula
    const finalSellingPriceBdt =
      patch.finalSellingPriceBdt !== undefined
        ? Math.ceil(patch.finalSellingPriceBdt)
        : pricing.finalSellingPriceBdt;
    const profitAmountBdt =
      patch.finalSellingPriceBdt !== undefined
        ? Math.round((finalSellingPriceBdt - pricing.totalLandedCostBdt) * 100) / 100
        : pricing.profitAmountBdt;

    const updated = await prisma.sourcingCandidate.update({
      where: { id: existing.id },
      data: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.shortDescription !== undefined ? { shortDescription: patch.shortDescription } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.categoryKey !== undefined ? { categoryKey: patch.categoryKey } : {}),
        ...(patch.weightStatus !== undefined ? { weightStatus: patch.weightStatus } : {}),
        ...(patch.sizes !== undefined ? { sizesJson: patch.sizes } : {}),
        ...(patch.colors !== undefined ? { colorsJson: patch.colors } : {}),
        ...(patch.imageUrls !== undefined ? { imageUrlsJson: patch.imageUrls } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.rejectionReason !== undefined ? { rejectionReason: patch.rejectionReason } : {}),
        rmbPrice: pricing.rmbPrice,
        productCostBdt: pricing.productCostBdt,
        weightKg: pricing.weightKg,
        shippingCostBdt: pricing.shippingCostBdt,
        totalLandedCostBdt: pricing.totalLandedCostBdt,
        profitAmountBdt,
        rawSellingPriceBdt: pricing.rawSellingPriceBdt,
        finalSellingPriceBdt,
      },
    });
    res.json({ item: updated });
  }),
);

r.post(
  '/sourcing/candidates/:id/publish',
  ...requirePermission('products:write'),
  asyncHandler(async (req, res) => {
    const result = await publishCandidate(req.params.id, uid(req));
    if (!result.success) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  }),
);

r.post(
  '/sourcing/candidates/publish-approved',
  ...requirePermission('products:write'),
  asyncHandler(async (req, res) => {
    const approved = await prisma.sourcingCandidate.findMany({
      where: { status: 'APPROVED' },
      select: { id: true },
      take: 50,
    });
    let uploaded = 0;
    let failed = 0;
    const errors: Array<{ id: string; error?: string }> = [];

    for (const c of approved) {
      const r = await publishCandidate(c.id, uid(req));
      if (r.success) uploaded += 1;
      else {
        failed += 1;
        errors.push({ id: c.id, error: r.error });
      }
    }
    res.json({ uploaded, failed, total: approved.length, errors });
  }),
);

export default r;
