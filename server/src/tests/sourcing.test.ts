import { describe, expect, it } from 'vitest';
import { allocateCategoryQuotas, SOURCING_CATEGORIES } from '../services/sourcing/allocator';
import { detectCounterfeitRisk } from '../services/sourcing/aiAnalyzer';
import {
  buildVariationFingerprint,
  extractPinduoduoGoodsId,
  hashImageUrl,
  tokenJaccardSimilarity,
} from '../services/sourcing/duplicateCheck';
import { calculateProductPricing } from '../services/sourcing/pricing';
import { estimateProductWeight } from '../services/sourcing/weightEstimator';

describe('Sourcing Agent Pricing Engine', () => {
  it('matches prompt example 1: ¥15 at 0.50 KG -> ৳1,088', () => {
    const p = calculateProductPricing(15, 0.5);
    expect(p.productCostBdt).toBe(300);
    expect(p.shippingCostBdt).toBe(450);
    expect(p.totalLandedCostBdt).toBe(750);
    expect(p.profitAmountBdt).toBe(337.5);
    expect(p.rawSellingPriceBdt).toBe(1087.5);
    expect(p.finalSellingPriceBdt).toBe(1088);
  });

  it('matches prompt example 2 (sneakers): ¥45 at 1.20 KG -> ৳2,871', () => {
    const p = calculateProductPricing(45, 1.2);
    expect(p.productCostBdt).toBe(900);
    expect(p.shippingCostBdt).toBe(1080);
    expect(p.totalLandedCostBdt).toBe(1980);
    expect(p.profitAmountBdt).toBe(891);
    expect(p.rawSellingPriceBdt).toBe(2871);
    expect(p.finalSellingPriceBdt).toBe(2871);
  });

  it('matches every shipping weight tier from 0.20 KG to 2.00 KG', () => {
    const expected: Array<[number, number]> = [
      [0.2, 180],
      [0.3, 270],
      [0.4, 360],
      [0.5, 450],
      [0.6, 540],
      [0.75, 675],
      [0.8, 720],
      [1.0, 900],
      [1.2, 1080],
      [1.5, 1350],
      [2.0, 1800],
    ];
    for (const [kg, bdt] of expected) {
      expect(calculateProductPricing(10, kg).shippingCostBdt).toBe(bdt);
    }
  });
});

describe('Weight Estimator', () => {
  it('prefers verified supplier weight when available', () => {
    const res = estimateProductWeight({
      title: 'Cotton T-shirt',
      categoryKey: 'MENS_CLOTHING',
      supplierWeightGrams: 265,
    });
    expect(res.weightStatus).toBe('VERIFIED');
    expect(res.weightKg).toBe(0.265);
  });

  it('assigns realistic lower weight to accessories and t-shirts than sneakers', () => {
    const ring = estimateProductWeight({ title: 'Minimalist gold necklace', categoryKey: 'WOMENS_ACCESSORIES' });
    const tee = estimateProductWeight({ title: 'Summer Cotton T-Shirt', categoryKey: 'MENS_CLOTHING' });
    const jeans = estimateProductWeight({ title: 'Slim Fit Denim Jeans', categoryKey: 'MENS_CLOTHING' });
    const sneaker = estimateProductWeight({ title: 'Chunky Dad Sneaker', categoryKey: 'MENS_SHOES' });

    expect(ring.weightStatus).toBe('ESTIMATED');
    expect(ring.weightKg).toBeLessThan(tee.weightKg);
    expect(tee.weightKg).toBeLessThan(jeans.weightKg);
    expect(jeans.weightKg).toBeLessThan(sneaker.weightKg);
  });
});

describe('Category Allocation & Rotation', () => {
  it('allocates 25 products across all 6 categories and rotates remainder across runs', () => {
    const r0 = allocateCategoryQuotas(25, 0);
    const r1 = allocateCategoryQuotas(25, 1);

    expect(Object.values(r0).reduce((a, b) => a + b, 0)).toBe(25);
    expect(Object.values(r1).reduce((a, b) => a + b, 0)).toBe(25);
    expect(r0[SOURCING_CATEGORIES[0]]).toBe(5);
    expect(r1[SOURCING_CATEGORIES[1]]).toBe(5);
    expect(r1[SOURCING_CATEGORIES[0]]).toBe(4);
  });
});

describe('Duplicate Prevention & Trademark Screening', () => {
  it('extracts Pinduoduo goods_id and normalizes image hashes', () => {
    expect(extractPinduoduoGoodsId('https://mobile.pinduoduo.com/goods.html?goods_id=1234567890&refer=abc')).toBe('1234567890');
    expect(hashImageUrl('https://img.pddpic.com/a.jpg?w=800')).toBe(hashImageUrl('https://img.pddpic.com/a.jpg?w=400'));
    expect(buildVariationFingerprint(['M', 'S'], ['Black'])).toBe(buildVariationFingerprint(['s', 'm'], ['black']));
    expect(tokenJaccardSimilarity('Men Casual Running Sneaker', 'Casual Running Sneaker Men')).toBe(1);
  });

  it('flags protected trademark brands for review/rejection', () => {
    expect(detectCounterfeitRisk('Nike Air Max Style Running Shoe')).not.toBeNull();
    expect(detectCounterfeitRisk('Minimalist Breathable Mesh Running Shoe')).toBeNull();
  });
});
