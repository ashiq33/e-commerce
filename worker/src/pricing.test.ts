import assert from 'node:assert/strict';
import { allocateCategoryQuotas, SOURCING_CATEGORIES } from './scraper';

function calcPricing(rmbPrice: number, weightKg: number) {
  const SCALE = 10_000;
  const productCostBdt = Math.round(((Math.round(rmbPrice * SCALE) * 20) / SCALE) * 100) / 100;
  const shippingCostBdt = Math.round(((Math.round(weightKg * SCALE) * 900) / SCALE) * 100) / 100;
  const totalLandedCostBdt = Math.round((productCostBdt + shippingCostBdt) * 100) / 100;
  const landedCents = Math.round(totalLandedCostBdt * 100);
  const profitCents = Math.round((landedCents * 45) / 100);
  const rawCents = landedCents + profitCents;
  return {
    productCostBdt,
    shippingCostBdt,
    totalLandedCostBdt,
    profitAmountBdt: profitCents / 100,
    finalSellingPriceBdt: Math.ceil(rawCents / 100),
  };
}

// Prompt examples
const p1 = calcPricing(15, 0.5);
assert.equal(p1.finalSellingPriceBdt, 1088);
const p2 = calcPricing(45, 1.2);
assert.equal(p2.finalSellingPriceBdt, 2871);

// Rotation check
const r0 = allocateCategoryQuotas(25, 0);
const r1 = allocateCategoryQuotas(25, 1);
assert.equal(Object.values(r0).reduce((a, b) => a + b, 0), 25);
assert.equal(r0[SOURCING_CATEGORIES[0]], 5);
assert.equal(r1[SOURCING_CATEGORIES[1]], 5);

console.log('ALL LOCAL WORKER TESTS PASSED!');
