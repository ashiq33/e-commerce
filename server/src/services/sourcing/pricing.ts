export const DEFAULT_PRICING_CONFIG = {
  rmbToBdtRate: 20,
  shippingPerKgBdt: 900,
  markupPercent: 45,
} as const;

export interface PricingConfig {
  rmbToBdtRate?: number;
  shippingPerKgBdt?: number;
  markupPercent?: number;
}

export interface PricingBreakdown {
  rmbPrice: number;
  rmbToBdtRate: number;
  productCostBdt: number;
  weightKg: number;
  shippingPerKgBdt: number;
  shippingCostBdt: number;
  totalLandedCostBdt: number;
  markupPercent: number;
  profitAmountBdt: number;
  rawSellingPriceBdt: number;
  finalSellingPriceBdt: number;
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function calculateProductPricing(
  rmbPrice: number,
  weightKg: number,
  config: PricingConfig = {},
): PricingBreakdown {
  if (!Number.isFinite(rmbPrice) || rmbPrice < 0) {
    throw new Error(`Invalid RMB price: ${rmbPrice}`);
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    throw new Error(`Invalid shipping weight (KG): ${weightKg}`);
  }

  const rmbToBdtRate = config.rmbToBdtRate ?? DEFAULT_PRICING_CONFIG.rmbToBdtRate;
  const shippingPerKgBdt = config.shippingPerKgBdt ?? DEFAULT_PRICING_CONFIG.shippingPerKgBdt;
  const markupPercent = config.markupPercent ?? DEFAULT_PRICING_CONFIG.markupPercent;

  const SCALE = 10_000;
  const productCostBdt = round2((Math.round(rmbPrice * SCALE) * rmbToBdtRate) / SCALE);
  const shippingCostBdt = round2((Math.round(weightKg * SCALE) * shippingPerKgBdt) / SCALE);
  const totalLandedCostBdt = round2(productCostBdt + shippingCostBdt);

  const landedCents = Math.round(totalLandedCostBdt * 100);
  const profitCents = Math.round((landedCents * markupPercent) / 100);
  const profitAmountBdt = profitCents / 100;
  const rawCents = landedCents + profitCents;
  const rawSellingPriceBdt = rawCents / 100;
  const finalSellingPriceBdt = Math.ceil(rawCents / 100);

  return {
    rmbPrice: round2(rmbPrice),
    rmbToBdtRate,
    productCostBdt,
    weightKg: Math.round(weightKg * 1000) / 1000,
    shippingPerKgBdt,
    shippingCostBdt,
    totalLandedCostBdt,
    markupPercent,
    profitAmountBdt,
    rawSellingPriceBdt,
    finalSellingPriceBdt,
  };
}
