import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type LaunchOptions, type Page } from 'playwright';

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

function parseProxyConfig(proxyUrl?: string): LaunchOptions['proxy'] | undefined {
  const raw = (proxyUrl ?? '').trim();
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    const server = `${u.protocol}//${u.hostname}${u.port ? `:${u.port}` : ''}`;
    const proxy: NonNullable<LaunchOptions['proxy']> = { server };
    if (u.username) proxy.username = decodeURIComponent(u.username);
    if (u.password) proxy.password = decodeURIComponent(u.password);
    console.log(`Proxy enabled: ${u.hostname}${u.port ? `:${u.port}` : ''} (credentials hidden)`);
    return proxy;
  } catch {
    console.warn('PROXY_URL is set but could not be parsed as a valid URL; continuing without proxy.');
    return undefined;
  }
}

function classifyFashionCategory(title: string): SourcingCategoryKey | null {
  const t = title.toLowerCase();

  // Skip clearly non-fashion items often shown in generic feeds
  if (
    /纸巾|抽纸|洗衣液|洗发水|牙膏|沐浴露|零食|饼干|牛肉|牛奶|咖啡|茶叶|手机壳|充电器|数据线|耳机|鼠标|键盘|锅|碗|毛巾|被子|床单|猫粮|狗粮|拖把|垃圾袋|口罩/.test(
      t
    )
  ) {
    return null;
  }

  const isMen = /男|男士|男装|男鞋|男包|商务|男生/.test(t);
  const isWomen = /女|女士|女装|女鞋|女包|连衣裙|半身裙|裙|蕾丝|高跟|丝巾|耳环|项链|小姐姐/.test(t);

  const isShoes = /鞋|靴|运动鞋|跑鞋|板鞋|休闲鞋|凉鞋|单鞋|高跟鞋|乐福鞋|拖鞋|老爹鞋|皮鞋|shoe|sneaker|boot|sandal/.test(t);
  const isAccessories =
    /包|斜挎包|手提包|背包|双肩包|钱包|卡包|腰带|皮带|墨镜|太阳镜|眼镜|帽|鸭舌帽|渔夫帽|丝巾|围巾|项链|耳环|手链|手镯|手表|发夹|发箍|饰品|bag|belt|watch|sunglass|scarf|hat|cap/.test(
      t
    );
  const isClothing =
    /衣|裤|裙|衫|外套|夹克|卫衣|毛衣|针织|牛仔|衬衫|短袖|长袖|t恤|吊带|汉服|套装|西装|羽绒|风衣|马甲|短裤|长裤|哈伦裤|阔腿裤|dress|shirt|jacket|hoodie|jeans|pants|coat|top|skirt/.test(
      t
    );

  if (isShoes) return isMen && !isWomen ? 'MENS_SHOES' : 'WOMENS_SHOES';
  if (isAccessories) return isMen && !isWomen ? 'MENS_ACCESSORIES' : 'WOMENS_ACCESSORIES';
  if (isClothing) return isMen && !isWomen ? 'MENS_CLOTHING' : 'WOMENS_CLOTHING';

  return null;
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
  const text = (await page.textContent('body').catch(() => '')) ?? '';
  return /请登录|安全验证|滑块验证|验证码/.test(text.slice(0, 3000));
}

async function isBusyPage(page: Page): Promise<boolean> {
  const text = (await page.textContent('body').catch(() => '')) ?? '';
  return /系统繁忙|网络繁忙|请稍后再试/.test(text.slice(0, 2000));
}

/**
 * Discovers up to `targetCount` real, in-stock, unique fashion products from the
 * authenticated homepage feed (`index.html`), avoiding datacenter-flagged search pages.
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
  const proxy = parseProxyConfig(process.env.PROXY_URL);
  const targetTotal = Math.max(
    1,
    Object.values(opts.quotas).reduce((sum, n) => sum + n, 0)
  );
  const maxDetailAttempts = Math.min(80, targetTotal * 3);

  const history = loadHistorySet(opts.historyPath);
  const products: DiscoveredProduct[] = [];
  let rateLimitedCount = 0;
  let soldOutSkipped = 0;
  let duplicateSkipped = 0;

  const browser = await chromium.launch({
    headless: opts.headless,
    ...(proxy ? { proxy } : {}),
  });

  try {
    const context = await browser.newContext({
      storageState: path.resolve(opts.storageStatePath),
      locale: 'zh-CN',
      viewport: { width: 430, height: 844 },
    });

    const page = await context.newPage();

    console.log(`Opening authenticated feed: ${baseOrigin}/index.html`);
    await page.goto(`${baseOrigin}/index.html`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForTimeout(opts.delayMs);

    if (await isAuthOrCaptchaPage(page)) {
      return {
        products: [],
        authExpired: true,
        rateLimitedCount,
        soldOutSkipped,
        duplicateSkipped,
        message: 'AWAITING_AUTH: Pinduoduo session expired or requested verification on homepage. Refresh PINDUODUO_STORAGE_STATE secret.',
      };
    }

    if (await isBusyPage(page)) {
      rateLimitedCount += 1;
      await page.waitForTimeout(opts.delayMs * 2);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined);
      await page.waitForTimeout(opts.delayMs);
    }

    // Gently scroll down the authenticated feed to load product cards
    const seenUrls = new Set<string>();
    const feedCards: Array<{
      url: string;
      title: string;
      rmbPrice: number;
      imageUrl: string;
      categoryKey: SourcingCategoryKey;
    }> = [];
    let rawUniqueCards = 0;

    for (let step = 0; step < 10; step++) {
      const batch = await page.evaluate((origin) => {
        const anchors = Array.from(document.querySelectorAll('a[href*="goods_id="]'));
        return anchors.map((el) => {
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

      for (const card of batch) {
        if (!card.url || seenUrls.has(card.url)) continue;
        seenUrls.add(card.url);
        rawUniqueCards += 1;

        if (!card.rmbPrice || card.rmbPrice <= 0 || !card.imageUrl || !card.title) continue;
        const categoryKey = classifyFashionCategory(card.title);
        if (!categoryKey) continue;

        feedCards.push({ ...card, categoryKey });
      }

      if (feedCards.length >= targetTotal * 2) break;
      await page.evaluate(() => window.scrollBy(0, 900)).catch(() => undefined);
      await page.waitForTimeout(1200);
    }

    console.log(
      `Homepage feed scanned: ${rawUniqueCards} unique cards found, ${feedCards.length} matched fashion categories.`
    );

    if (feedCards.length === 0) {
      return {
        products: [],
        authExpired: false,
        rateLimitedCount,
        soldOutSkipped,
        duplicateSkipped,
        message: `Homepage feed loaded (${rawUniqueCards} raw cards) but 0 fashion items matched.`,
      };
    }

    let detailAttempts = 0;
    for (const card of feedCards) {
      if (products.length >= targetTotal || detailAttempts >= maxDetailAttempts) break;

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
        if (products.length > 0) saveHistoryKeys(opts.historyPath, history);
        return {
          products,
          authExpired: true,
          rateLimitedCount,
          soldOutSkipped,
          duplicateSkipped,
          message: `AWAITING_AUTH: Verification requested on product detail page (collected ${products.length} before stop).`,
        };
      }

      const bodyText = (await page.textContent('body').catch(() => '')) ?? '';
      if (/商品已售罄|已售罄|已下架/.test(bodyText)) {
        soldOutSkipped += 1;
        continue;
      }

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
        categoryKey: card.categoryKey,
        sourceTitle: card.title,
        sourceDescription: card.title,
        rmbPrice: card.rmbPrice,
        supplierWeightGrams,
        sizes: card.categoryKey.includes('SHOES')
          ? ['38', '39', '40', '41', '42']
          : card.categoryKey.includes('CLOTHING')
            ? ['S', 'M', 'L', 'XL']
            : ['Standard'],
        colors: ['Default'],
        imageUrls: images,
      });

      history.add(dedupeKey);
      history.add(imgKey);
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
