import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from 'playwright';

export type SourcingCategoryKey =
  | 'WOMENS_CLOTHING'
  | 'WOMENS_SHOES'
  | 'WOMENS_ACCESSORIES'
  | 'MENS_CLOTHING'
  | 'MENS_SHOES'
  | 'MENS_ACCESSORIES';

export const SOURCING_CATEGORIES: readonly SourcingCategoryKey[] = [
  'WOMENS_CLOTHING',
  'WOMENS_SHOES',
  'WOMENS_ACCESSORIES',
  'MENS_CLOTHING',
  'MENS_SHOES',
  'MENS_ACCESSORIES',
] as const;

export const CATEGORY_SEARCH_QUERIES: Record<SourcingCategoryKey, string[]> = {
  WOMENS_CLOTHING: ['女装 时尚 连衣裙', '女装 衬衫 上衣', '女装 休闲裤 牛仔裤'],
  WOMENS_SHOES: ['女鞋 运动鞋 休闲鞋', '女鞋 凉鞋 单鞋', '女鞋 高跟鞋 乐福鞋'],
  WOMENS_ACCESSORIES: ['女包 斜挎包 手提包', '女士 太阳镜 丝巾', '饰品 项链 耳环 女'],
  MENS_CLOTHING: ['男装 短袖 衬衫', '男装 休闲裤 牛仔裤', '男装 夹克 卫衣'],
  MENS_SHOES: ['男鞋 运动鞋 跑鞋', '男鞋 休闲鞋 板鞋', '男鞋 乐福鞋 凉鞋'],
  MENS_ACCESSORIES: ['男包 钱包 腰带', '男士 太阳镜 帽子', '男士 手表 配饰'],
};

export interface DiscoveredProduct {
  sourceUrl: string;
  sourceGoodsId: string | null;
  categoryKey: SourcingCategoryKey;
  sourceTitle: string;
  sourceDescription: string;
  rmbPrice: number;
  supplierWeightGrams?: number | null;
  sizes: string[];
  colors: string[];
  imageUrls: string[];
}

export interface ScrapeResult {
  products: DiscoveredProduct[];
  authExpired: boolean;
  rateLimitedCount: number;
  soldOutSkipped: number;
  duplicateSkipped: number;
  message?: string;
}

export function allocateCategoryQuotas(total: number, rotationIndex: number): Record<SourcingCategoryKey, number> {
  const count = SOURCING_CATEGORIES.length;
  const base = Math.floor(total / count);
  const remainder = total % count;
  const startOffset = ((rotationIndex % count) + count) % count;

  const quotas = {} as Record<SourcingCategoryKey, number>;
  for (let i = 0; i < count; i++) quotas[SOURCING_CATEGORIES[i]] = base;
  for (let r = 0; r < remainder; r++) quotas[SOURCING_CATEGORIES[(startOffset + r) % count]] += 1;
  return quotas;
}

export function extractGoodsId(url: string): string | null {
  try {
    const u = new URL(url);
    const id = u.searchParams.get('goods_id') || u.searchParams.get('goodsId');
    return id && /^\d+$/.test(id) ? id : null;
  } catch {
    const m = url.match(/goods_id=(\d+)/i);
    return m?.[1] ?? null;
  }
}

export function hashUrl(url: string): string {
  return createHash('sha256').update(url.trim().split('?')[0].toLowerCase()).digest('hex');
}

function detectBaseOrigin(storageStatePath: string): string {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.resolve(storageStatePath), 'utf8')) as {
      cookies?: Array<{ domain?: string }>;
    };
    const domains = (parsed.cookies ?? []).map((c) => c.domain ?? '');
    if (domains.some((d) => d.includes('yangkeduo.com'))) return 'https://mobile.yangkeduo.com';
    if (domains.some((d) => d.includes('pinduoduo.com'))) return 'https://mobile.pinduoduo.com';
  } catch {
    // Fall through to default
  }
  return 'https://mobile.yangkeduo.com';
}

function loadHistorySet(historyPath: string): Set<string> {
  try {
    if (!fs.existsSync(historyPath)) return new Set();
    const data = JSON.parse(fs.readFileSync(historyPath, 'utf8')) as { keys?: string[] };
    return new Set(Array.isArray(data.keys) ? data.keys : []);
  } catch {
    return new Set();
  }
}

export function saveHistoryKeys(historyPath: string, keys: Set<string>) {
  const dir = path.dirname(path.resolve(historyPath));
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(historyPath, JSON.stringify({ updatedAt: new Date().toISOString(), keys: [...keys] }, null, 2));
}

async function isAuthOrCaptchaPage(page: Page): Promise<boolean> {
  const url = page.url();
  if (/psnl_verification|login\.html|verify|captcha/i.test(url)) return true;
  const text = await page.textContent('body').catch(() => '') ?? '';
  return /请登录|安全验证|滑块验证|验证码/.test(text.slice(0, 3000));
}

async function isBusyPage(page: Page): Promise<boolean> {
  const text = await page.textContent('body').catch(() => '') ?? '';
  return /系统繁忙|网络繁忙|请稍后再试/.test(text.slice(0, 2000));
}

/**
 * Discovers up to `targetCount` real, in-stock, unique fashion products across
 * all 6 categories using the authenticated Playwright session.
 * Never bypasses login/CAPTCHA gates.
 */
export async function runPinduoduoDiscovery(opts: {
  storageStatePath: string;
  historyPath: string;
  quotas: Record<SourcingCategoryKey, number>;
  headless: boolean;
  delayMs: number;
  maxDetailFetchesPerCategory: number;
}): Promise<ScrapeResult> {
  const baseOrigin = detectBaseOrigin(opts.storageStatePath);
  const history = loadHistorySet(opts.historyPath);
  const products: DiscoveredProduct[] = [];
  let rateLimitedCount = 0;
  let soldOutSkipped = 0;
  let duplicateSkipped = 0;

  const browser = await chromium.launch({ headless: opts.headless });
  try {
    const context = await browser.newContext({
      storageState: path.resolve(opts.storageStatePath),
      locale: 'zh-CN',
      viewport: { width: 430, height: 844 },
    });

    const page = await context.newPage();

    // Quick session health check on homepage
    await page.goto(`${baseOrigin}/index.html`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForTimeout(opts.delayMs);
    if (await isAuthOrCaptchaPage(page)) {
      return {
        products: [],
        authExpired: true,
        rateLimitedCount,
        soldOutSkipped,
        duplicateSkipped,
        message: 'AWAITING_AUTH: Pinduoduo session expired or requested verification. Refresh PINDUODUO_STORAGE_STATE secret.',
      };
    }

    for (const [categoryKey, quota] of Object.entries(opts.quotas) as [SourcingCategoryKey, number][]) {
      if (quota <= 0) continue;
      const queries = CATEGORY_SEARCH_QUERIES[categoryKey];
      let catFound = 0;
      let detailAttempts = 0;

      for (const query of queries) {
        if (catFound >= quota) break;

        const searchUrl = `${baseOrigin}/search_result.html?search_key=${encodeURIComponent(query)}`;
        await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await page.waitForTimeout(opts.delayMs);

        if (await isAuthOrCaptchaPage(page)) {
          return {
            products,
            authExpired: true,
            rateLimitedCount,
            soldOutSkipped,
            duplicateSkipped,
            message: `AWAITING_AUTH: Pinduoduo requested verification during ${categoryKey}. Refresh PINDUODUO_STORAGE_STATE secret.`,
          };
        }

        if (await isBusyPage(page)) {
          rateLimitedCount += 1;
          await page.waitForTimeout(opts.delayMs * 2);
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined);
          await page.waitForTimeout(opts.delayMs);
          if (await isBusyPage(page)) continue;
        }

        const cards = await page.evaluate((origin) => {
          const anchors = Array.from(document.querySelectorAll('a[href*="goods_id="]'));
          return anchors.slice(0, 24).map((el) => {
            const href = el.getAttribute('href') || '';
            const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
            const img = el.querySelector('img')?.getAttribute('src') || '';
            const priceMatch = text.match(/[¥￥]\s*(\d+(?:\.\d{1,2})?)/);
            return {
              url: href.startsWith('http') ? href : `${origin}/${href.replace(/^\/+/, '')}`,
              title: text.slice(0, 160),
              rmbPrice: priceMatch ? Number(priceMatch[1]) : 0,
              imageUrl: img,
            };
          });
        }, baseOrigin);

        for (const card of cards) {
          if (catFound >= quota || detailAttempts >= opts.maxDetailFetchesPerCategory) break;
          if (!card.rmbPrice || card.rmbPrice <= 0 || !card.imageUrl || !card.title) continue;

          const goodsId = extractGoodsId(card.url);
          const dedupeKey = goodsId ? `goods:${goodsId}` : `url:${hashUrl(card.url)}`;
          const imgKey = `img:${hashUrl(card.imageUrl)}`;
          if (history.has(dedupeKey) || history.has(imgKey)) {
            duplicateSkipped += 1;
            continue;
          }

          detailAttempts += 1;
          await page.waitForTimeout(opts.delayMs);
          await page.goto(card.url, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined);
          await page.waitForTimeout(1000);

          if (await isAuthOrCaptchaPage(page)) {
            return {
              products,
              authExpired: true,
              rateLimitedCount,
              soldOutSkipped,
              duplicateSkipped,
              message: 'AWAITING_AUTH: Verification requested while inspecting product detail page.',
            };
          }

          const bodyText = (await page.textContent('body').catch(() => '')) ?? '';
          if (/商品已售罄|已售罄|已下架/.test(bodyText)) {
            soldOutSkipped += 1;
            continue;
          }

          // Parse weight in grams if supplier explicitly states it (e.g. 500g / 0.5kg)
          const gramMatch = bodyText.match(/(?:重量|净重|毛重)[^\d]{0,8}(\d{2,5})\s*(?:g|克)/i);
          const kgMatch = bodyText.match(/(?:重量|净重|毛重)[^\d]{0,8}(\d+(?:\.\d{1,2})?)\s*(?:kg|千克|公斤)/i);
          const supplierWeightGrams = gramMatch
            ? Number(gramMatch[1])
            : kgMatch
              ? Math.round(Number(kgMatch[1]) * 1000)
              : null;

          const detailImages = await page.evaluate(() => {
            const imgs = Array.from(document.querySelectorAll('img[src*="pddpic.com"]'));
            return [...new Set(imgs.map((i) => i.getAttribute('src') || '').filter(Boolean))].slice(0, 6);
          });

          const images = detailImages.length ? detailImages : [card.imageUrl];
          products.push({
            sourceUrl: card.url,
            sourceGoodsId: goodsId,
            categoryKey,
            sourceTitle: card.title,
            sourceDescription: card.title,
            rmbPrice: card.rmbPrice,
            supplierWeightGrams,
            sizes: categoryKey.includes('SHOES')
              ? ['38', '39', '40', '41', '42']
              : categoryKey.includes('CLOTHING')
                ? ['S', 'M', 'L', 'XL']
                : ['Standard'],
            colors: ['Default'],
            imageUrls: images,
          });

          history.add(dedupeKey);
          history.add(imgKey);
          catFound += 1;
        }
      }
    }

    saveHistoryKeys(opts.historyPath, history);
    await context.close();

    return {
      products,
      authExpired: false,
      rateLimitedCount,
      soldOutSkipped,
      duplicateSkipped,
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}
