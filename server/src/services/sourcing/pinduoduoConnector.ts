import type { SourcingCategoryKey } from './weightEstimator';
import { extractPinduoduoGoodsId } from './duplicateCheck';

export interface RawSourcedProduct {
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
  rating?: number | null;
  reviewCount?: number | null;
  salesText?: string | null;
}

export interface PinduoduoDiscoveryResult {
  products: RawSourcedProduct[];
  authRequired: boolean;
  message?: string;
}

export const CATEGORY_SEARCH_QUERIES: Record<SourcingCategoryKey, string[]> = {
  WOMENS_CLOTHING: ['女装 时尚 连衣裙', '女装 衬衫 上衣', '女装 牛仔裤 休闲'],
  WOMENS_SHOES: ['女鞋 休闲运动鞋', '女鞋 凉鞋 单鞋', '女鞋 高跟鞋 乐福鞋'],
  WOMENS_ACCESSORIES: ['女包 斜挎包 手提包', '女性 太阳镜 丝巾', '饰品 耳环 项链 女'],
  MENS_CLOTHING: ['男装 短袖 衬衫', '男装 休闲裤 牛仔裤', '男装 夹克 卫衣'],
  MENS_SHOES: ['男鞋 运动鞋 跑鞋', '男鞋 休闲鞋 板鞋', '男鞋 凉鞋 乐福鞋'],
  MENS_ACCESSORIES: ['男包 钱包 腰带', '男士 太阳镜 帽子', '男士 手表 配饰'],
};

/**
 * Auth-respecting Pinduoduo connector.
 *
 * - Strictly complies with website access requirements: NEVER bypasses CAPTCHA,
 *   login verification, or anti-bot restrictions.
 * - Uses Playwright when installed and a valid authenticated `storageState` JSON
 *   file is supplied via `SOURCING_PINDUODUO_STORAGE_STATE`.
 * - If authentication/CAPTCHA is encountered, stops immediately and returns
 *   `authRequired: true` so the admin can refresh the session cleanly.
 */
export async function discoverFromPinduoduo(input: {
  quotas: Record<SourcingCategoryKey, number>;
  storageStatePath?: string;
}): Promise<PinduoduoDiscoveryResult> {
  if (!input.storageStatePath) {
    return {
      products: [],
      authRequired: true,
      message:
        'Pinduoduo browser session not configured. Set SOURCING_PINDUODUO_STORAGE_STATE to a valid Playwright storageState JSON file after signing in manually, or use the Structured Import queue in the dashboard.',
    };
  }

  let playwright: { chromium: { launch: (opts: { headless: boolean }) => Promise<unknown> } };
  try {
    // Dynamic import so the core server still builds/runs on Render without Chromium.
    playwright = (await import('playwright' as string)) as typeof playwright;
  } catch {
    return {
      products: [],
      authRequired: false,
      message:
        'Playwright is not installed in this runtime. Run the sourcing worker locally or on a Playwright-enabled container (`npm i playwright && npx playwright install chromium`).',
    };
  }

  const browser = (await playwright.chromium.launch({ headless: true })) as {
    newContext: (opts: { storageState: string; userAgent?: string; locale?: string }) => Promise<{
      newPage: () => Promise<{
        goto: (url: string, opts?: { waitUntil?: string; timeout?: number }) => Promise<void>;
        url: () => string;
        content: () => Promise<string>;
        evaluate: <T>(fn: () => T) => Promise<T>;
        close: () => Promise<void>;
      }>;
      close: () => Promise<void>;
    }>;
    close: () => Promise<void>;
  };

  const collected: RawSourcedProduct[] = [];
  try {
    const context = await browser.newContext({
      storageState: input.storageStatePath,
      locale: 'zh-CN',
    });

    for (const [catKey, quota] of Object.entries(input.quotas) as [SourcingCategoryKey, number][]) {
      if (quota <= 0) continue;
      const queries = CATEGORY_SEARCH_QUERIES[catKey];
      const query = queries[0];
      const page = await context.newPage();

      try {
        const searchUrl = `https://mobile.pinduoduo.com/search_result.html?search_key=${encodeURIComponent(query)}`;
        await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        const currentUrl = page.url();
        const html = await page.content();

        // Respect verification & login walls immediately — never bypass.
        if (
          /psnl_verification|login\.html|verify|captcha/i.test(currentUrl) ||
          /请登录|安全验证|滑块验证|验证码/.test(html.slice(0, 4000))
        ) {
          await page.close();
          await context.close();
          return {
            products: collected,
            authRequired: true,
            message: `Pinduoduo requested login or human verification on ${catKey}. Please sign in manually and refresh SOURCING_PINDUODUO_STORAGE_STATE.`,
          };
        }

        const extracted = await page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll('a[href*="goods_id="]'));
          return cards.slice(0, 20).map((el) => {
            const href = el.getAttribute('href') || '';
            const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
            const img = el.querySelector('img')?.getAttribute('src') || '';
            const priceMatch = text.match(/[¥￥]\s*(\d+(?:\.\d{1,2})?)/);
            return {
              url: href.startsWith('http') ? href : `https://mobile.pinduoduo.com/${href.replace(/^\/+/, '')}`,
              title: text.slice(0, 140),
              rmbPrice: priceMatch ? Number(priceMatch[1]) : 0,
              imageUrl: img,
            };
          });
        });

        for (const item of extracted) {
          if (!item.rmbPrice || item.rmbPrice <= 0 || !item.imageUrl || !item.title) continue;
          if (collected.filter((p) => p.categoryKey === catKey).length >= quota * 2) break;
          collected.push({
            sourceUrl: item.url,
            sourceGoodsId: extractPinduoduoGoodsId(item.url),
            categoryKey: catKey,
            sourceTitle: item.title,
            sourceDescription: item.title,
            rmbPrice: item.rmbPrice,
            sizes: catKey.includes('SHOES') ? ['38', '39', '40', '41', '42'] : catKey.includes('CLOTHING') ? ['S', 'M', 'L', 'XL'] : ['Standard'],
            colors: ['Default'],
            imageUrls: [item.imageUrl],
          });
        }
      } finally {
        await page.close().catch(() => undefined);
      }
    }

    await context.close();
    return { products: collected, authRequired: false };
  } finally {
    await browser.close().catch(() => undefined);
  }
}
