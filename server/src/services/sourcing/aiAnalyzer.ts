import { env } from '../../config/env';
import type { RawSourcedProduct } from './pinduoduoConnector';
import { estimateProductWeight, type SourcingCategoryKey, type WeightStatus } from './weightEstimator';

const PROTECTED_BRANDS = [
  'nike', 'adidas', 'puma', 'reebok', 'gucci', 'louis vuitton', 'lv ', 'chanel', 'dior',
  'prada', 'balenciaga', 'versace', 'rolex', 'supreme', 'off-white', 'jordan', 'new balance',
  'yeezy', 'hermes', 'burberry', 'fendi', 'zara', '耐克', '阿迪达斯', '古驰', '香奈儿',
];

export interface AnalyzedProduct {
  title: string;
  shortDescription: string;
  description: string;
  categoryKey: SourcingCategoryKey;
  weightKg: number;
  weightStatus: WeightStatus;
  weightBasis: string;
  sizes: string[];
  colors: string[];
  tags: string[];
  rejected: boolean;
  rejectionReason?: string;
}

export function detectCounterfeitRisk(text: string): string | null {
  const lower = text.toLowerCase();
  for (const brand of PROTECTED_BRANDS) {
    if (lower.includes(brand)) {
      return `Potential trademarked brand (${brand.trim()}). Authenticity and resale authorization must be verified before listing.`;
    }
  }
  return null;
}

function cleanEnglishTitleFallback(raw: string, categoryKey: SourcingCategoryKey): string {
  const cleaned = raw
    .replace(/[¥￥]\s*\d+(?:\.\d{1,2})?/g, '')
    .replace(/[\u4e00-\u9fff]+/g, ' ')
    .replace(/[^\w\s&'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length >= 8) {
    return cleaned
      .slice(0, 120)
      .split(' ')
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
      .join(' ');
  }

  const labelMap: Record<SourcingCategoryKey, string> = {
    WOMENS_CLOTHING: "Women's Contemporary Fashion Piece",
    WOMENS_SHOES: "Women's Everyday Comfort Footwear",
    WOMENS_ACCESSORIES: "Women's Modern Fashion Accessory",
    MENS_CLOTHING: "Men's Everyday Essential Apparel",
    MENS_SHOES: "Men's Casual Streetwear Footwear",
    MENS_ACCESSORIES: "Men's Classic Style Accessory",
  };
  return labelMap[categoryKey];
}

function buildFallbackDescription(title: string, sizes: string[], colors: string[]): { short: string; full: string } {
  const short = `${title} — curated modern fashion piece available in ${sizes.length} size option${sizes.length === 1 ? '' : 's'} and ${colors.length} color${colors.length === 1 ? '' : 's'}.`;
  const full = [
    `${title} brings versatile everyday styling designed for comfort and durability.`,
    `Available sizes: ${sizes.join(', ')}.`,
    `Available colors: ${colors.join(', ')}.`,
    'Care tip: Follow standard garment/footwear care instructions for long-lasting wear.',
  ].join('\n\n');
  return { short, full };
}

/**
 * Vision-capable AI analyzer (Gemini or OpenAI REST API via environment variables).
 * Falls back cleanly to deterministic normalization + weight estimator when no API key is configured.
 */
export async function analyzeSourcedProduct(raw: RawSourcedProduct): Promise<AnalyzedProduct> {
  const combined = `${raw.sourceTitle} ${raw.sourceDescription}`;
  const brandFlag = detectCounterfeitRisk(combined);
  if (brandFlag) {
    const w = estimateProductWeight({
      title: raw.sourceTitle,
      description: raw.sourceDescription,
      categoryKey: raw.categoryKey,
      supplierWeightGrams: raw.supplierWeightGrams,
    });
    return {
      title: cleanEnglishTitleFallback(raw.sourceTitle, raw.categoryKey),
      shortDescription: '',
      description: '',
      categoryKey: raw.categoryKey,
      weightKg: w.weightKg,
      weightStatus: w.weightStatus,
      weightBasis: w.basis,
      sizes: raw.sizes.length ? raw.sizes : ['Standard'],
      colors: raw.colors.length ? raw.colors : ['Default'],
      tags: ['pre-order', 'imported'],
      rejected: true,
      rejectionReason: brandFlag,
    };
  }

  let aiResult: {
    title?: string;
    shortDescription?: string;
    description?: string;
    estimatedWeightKg?: number;
    tags?: string[];
  } | null = null;

  if (env.SOURCING_AI_API_KEY && env.SOURCING_AI_PROVIDER === 'gemini') {
    try {
      const model = env.SOURCING_AI_MODEL ?? 'gemini-2.0-flash';
      const prompt = [
        'Analyze this e-commerce product for an international fashion store (Lavish Things).',
        'Return STRICT JSON with keys: title (clean searchable English title, max 100 chars), shortDescription (1 sentence), description (professional customer-friendly English, 2-3 short paragraphs, no hype), estimatedWeightKg (realistic shipping weight in KG including light packaging), tags (array of 3-5 lowercase tags).',
        `Category: ${raw.categoryKey}`,
        `Supplier Title: ${raw.sourceTitle}`,
        `Supplier Description: ${raw.sourceDescription}`,
        `RMB Price: ${raw.rmbPrice}`,
        `Sizes: ${raw.sizes.join(', ')}`,
        `Colors: ${raw.colors.join(', ')}`,
      ].join('\n');

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(env.SOURCING_AI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
          }),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) aiResult = JSON.parse(text);
      }
    } catch (err) {
      console.warn('Gemini AI analysis fallback triggered:', err instanceof Error ? err.message : err);
    }
  } else if (env.SOURCING_AI_API_KEY && env.SOURCING_AI_PROVIDER === 'openai') {
    try {
      const model = env.SOURCING_AI_MODEL ?? 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.SOURCING_AI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Return strict JSON with keys: title, shortDescription, description, estimatedWeightKg (number), tags (string array). Write clean English suitable for an international fashion store.',
            },
            {
              role: 'user',
              content: JSON.stringify({
                categoryKey: raw.categoryKey,
                sourceTitle: raw.sourceTitle,
                sourceDescription: raw.sourceDescription,
                rmbPrice: raw.rmbPrice,
                sizes: raw.sizes,
                colors: raw.colors,
              }),
            },
          ],
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = json.choices?.[0]?.message?.content;
        if (text) aiResult = JSON.parse(text);
      }
    } catch (err) {
      console.warn('OpenAI analysis fallback triggered:', err instanceof Error ? err.message : err);
    }
  }

  const sizes = raw.sizes.length ? raw.sizes : ['Standard'];
  const colors = raw.colors.length ? raw.colors : ['Default'];
  const title = (aiResult?.title?.trim() || cleanEnglishTitleFallback(raw.sourceTitle, raw.categoryKey)).slice(0, 180);
  const fallbackDesc = buildFallbackDescription(title, sizes, colors);
  const weight = estimateProductWeight({
    title: `${title} ${raw.sourceTitle}`,
    description: `${raw.sourceDescription} ${aiResult?.description ?? ''}`,
    categoryKey: raw.categoryKey,
    supplierWeightGrams: raw.supplierWeightGrams,
    aiEstimatedWeightKg: aiResult?.estimatedWeightKg ?? null,
  });

  return {
    title,
    shortDescription: (aiResult?.shortDescription?.trim() || fallbackDesc.short).slice(0, 480),
    description: (aiResult?.description?.trim() || fallbackDesc.full).slice(0, 9500),
    categoryKey: raw.categoryKey,
    weightKg: weight.weightKg,
    weightStatus: weight.weightStatus,
    weightBasis: weight.basis,
    sizes,
    colors,
    tags: Array.from(new Set([...(aiResult?.tags ?? []), 'pre-order', 'sourced-pdd'])).slice(0, 15),
    rejected: false,
  };
}
