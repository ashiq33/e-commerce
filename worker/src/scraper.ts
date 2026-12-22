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

interface RawFeedCard {
  goodsId: string;
  url: string;
  title: string;
  rmbPrice: number;
  imageUrl: string;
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

function safePath(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.origin}${u.pathname}`;
  } catch {
    return rawUrl.split('?')[0];
  }
}

function normalizePddPrice(item: Record<string, unknown>): number {
  const fenCandidates = [
    item.min_group_price,
    item.group_price,
    item.min_on_sale_group_price,
    item.min_normal_price,
    item.normal_price,
    item.price,
  ];
  for (const raw of fenCandidates) {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      // Pinduoduo JSON APIs return prices in fen (cents), e.g. 4480 -> ¥44.80
      return Number.isInteger(raw) && raw >= 100 ? raw / 100 : raw;
    }
    if (typeof raw === 'string') {
      const m = raw.match(/(\d+(?:\.\d{1,2})?)/);
      if (m) {
        const val = Number(m[1]);
        if (val > 0) return raw.includes('.') ? val : val >= 100 ? val / 100 : val;
      }
    }
  }
  return 0;
}

function collectGoodsFromJson(
  node: unknown,
  baseOrigin: string,
  out: Map<string, RawFeedCard>,
  depth = 0
) {
  if (depth > 8 || node == null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const entry of node) collectGoodsFromJson(entry, baseOrigin, out, depth + 1);
    return;
  }

  const obj = node as Record<string, unknown>;
  const rawId = obj.goods_id ?? obj.goodsId;
  const goodsId =
    typeof rawId === 'number' || typeof rawId === 'string'
      ? String(rawId).trim()
      : '';

  if (/^\d{6,}$/.test(goodsId) && !out.has(goodsId)) {
    const title = String(obj.goods_name ?? obj.short_name ?? obj.title ?? '').trim();
    const img = String(
      obj.hd_thumb_url ?? obj.thumb_url ?? obj.image_url ?? obj.hd_url ?? obj.pic_url ?? ''
    ).trim();
    const rmbPrice = normalizePddPrice(obj);

    if (title && img && rmbPrice > 0) {
      const fullImg = img.startsWith('//') ? `https:${img}` : img;
      out.set(goodsId, {
        goodsId,
        url: `${baseOrigin}/goods.html?goods_id=${goodsId}`,
        title: title.slice(0, 160),
        rmbPrice,
        imageUrl: fullImg,
      });
    }
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectGoodsFromJson(val, baseOrigin, out, depth + 1);
    }
  }
}

function classifyFashionCategory(title: string): SourcingCategoryKey | null {
  const t = title.toLowerCase();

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
 * authenticated homepage feed (`index.html`), intercepting Pinduoduo's JSON feed
 * payloads plus DOM fallback. Never bypasses login/CAPTCHA gates.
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

    // Capture product cards directly from Pinduoduo's JSON feed responses
    const jsonCards = new Map<string, RawFeedCard>();
    let jsonResponseCount = 0;
    const responseHandler = async (res: import('playwright').Response) => {
      try {
        const ct = res.headers()['content-type'] || '';
        if (!ct.includes('json')) return;
        jsonResponseCount += 1;
        const body = await res.json().catch(() => null);
        if (body) collectGoodsFromJson(body, baseOrigin, jsonCards);
      } catch {
        // Ignore unreadable/streamed responses
      }
    };
    page.on('response', responseHandler);

    console.log(`Opening authenticated feed: ${baseOrigin}/index.html`);
    await page.goto(`${baseOrigin}/index.html`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
    await page.waitForTimeout(opts.delayMs);

    console.log(`Page loaded: ${safePath(page.url())} | Title: ${(await page.title().catch(() => '')).slice(0, 80)}`);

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

    // Gently scroll down to trigger more feed JSON pages
    for (let step = 0; step < 10; step++) {
      if (jsonCards.size >= targetTotal * 4) break;
      await page.evaluate(() => window.scrollBy(0, 1000)).catch(() => undefined);
      await page.waitForTimeout(1200);
    }

    // DOM fallback (anchors or data-goods-id)
    const domCards = await page.evaluate((origin) => {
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

    const allCards = new Map<string, RawFeedCard>(jsonCards);
    for (const card of domCards) {
      const gid = extractGoodsId(card.url);
      if (gid && !allCards.has(gid) && card.rmbPrice > 0 && card.imageUrl && card.title) {
        allCards.set(gid, { goodsId: gid, ...card });
      }
    }

    const fashionCards: Array<RawFeedCard & { categoryKey: SourcingCategoryKey }> = [];
    for (const card of allCards.values()) {
      const categoryKey = classifyFashionCategory(card.title);
      if (categoryKey) fashionCards.push({ ...card, categoryKey });
    }

    console.log(
      `Feed stats: JSON responses=${jsonResponseCount}, JSON goods=${jsonCards.size}, DOM anchors=${domCards.length}, total unique=${allCards.size}, fashion matched=${fashionCards.length}`
    );

    if (allCards.size === 0) {
      const snippet = ((await page.textContent('body').catch(() => '')) ?? '').replace(/\s+/g, ' ').trim().slice(0, 220);
      console.log(`Body snippet: ${snippet || '(empty)'}`);
      return {
        products: [],
        authExpired: false,
        rateLimitedCount,
        soldOutSkipped,
        duplicateSkipped,
        message: 'Homepage feed returned 0 goods from both JSON API and DOM.',
      };
    }

    if (fashionCards.length === 0) {
      return {
        products: [],
        authExpired: false,
        rateLimitedCount,
        soldOutSkipped,
        duplicateSkipped,
        message: `Homepage feed loaded (${allCards.size} goods) but 0 matched fashion categories.`,
      };
    }

    page.off('response', responseHandler);

    let detailAttempts = 0;
    for (const card of fashionCards) {
      if (products.length >= targetTotal || detailAttempts >= maxDetailAttempts) break;

      const dedupeKey = `goods:${card.goodsId}`;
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
        sourceGoodsId: card.goodsId,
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
