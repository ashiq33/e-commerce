import type { SourcingCategoryKey } from './weightEstimator';

export const SOURCING_CATEGORIES: readonly SourcingCategoryKey[] = [
  'WOMENS_CLOTHING',
  'WOMENS_SHOES',
  'WOMENS_ACCESSORIES',
  'MENS_CLOTHING',
  'MENS_SHOES',
  'MENS_ACCESSORIES',
] as const;

export const CATEGORY_LABELS: Record<SourcingCategoryKey, string> = {
  WOMENS_CLOTHING: "Women's Clothing",
  WOMENS_SHOES: "Women's Shoes",
  WOMENS_ACCESSORIES: "Women's Accessories",
  MENS_CLOTHING: "Men's Clothing",
  MENS_SHOES: "Men's Shoes",
  MENS_ACCESSORIES: "Men's Accessories",
};

export const DEFAULT_CATEGORY_SLUG_MAP: Record<SourcingCategoryKey, string> = {
  WOMENS_CLOTHING: 'women-s-clothing',
  WOMENS_SHOES: 'women-s-shoes-footwear',
  WOMENS_ACCESSORIES: 'fashion-accessories',
  MENS_CLOTHING: 'men-s-clothing',
  MENS_SHOES: 'shoes-footwear',
  MENS_ACCESSORIES: 'fashion-accessories',
};

export function allocateCategoryQuotas(
  total: number,
  rotationIndex: number,
): Record<SourcingCategoryKey, number> {
  const count = SOURCING_CATEGORIES.length;
  const base = Math.floor(total / count);
  const remainder = total % count;
  const startOffset = ((rotationIndex % count) + count) % count;

  const quotas = {} as Record<SourcingCategoryKey, number>;
  for (let i = 0; i < count; i++) {
    quotas[SOURCING_CATEGORIES[i]] = base;
  }
  for (let r = 0; r < remainder; r++) {
    const idx = (startOffset + r) % count;
    quotas[SOURCING_CATEGORIES[idx]] += 1;
  }
  return quotas;
}
