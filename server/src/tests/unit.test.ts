import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from '../utils/csv';
import { formatBDT } from '../utils/money';
import { normalizeBdPhone } from '../utils/phone';
import { computeTotals, effectiveUnitPrice } from '../utils/pricing';
import { slugify } from '../utils/slug';
import { generateOrderNumber, TRANSITIONS } from '../services/orders';
import { tokenize } from '../services/search';
import { productInputSchema } from '../validators';

const D = (v: string | number) => new Prisma.Decimal(v);

describe('money', () => {
  it('formats taka with lakh grouping', () => {
    expect(formatBDT(850)).toBe('৳850');
    expect(formatBDT('1250')).toBe('৳1,250');
    expect(formatBDT(100000)).toBe('৳1,00,000');
    expect(formatBDT('12345678.5')).toBe('৳1,23,45,678.50');
  });
  it('does not suffer from float error', () => {
    const t = computeTotals({ lines: [{ unitPrice: D('0.1'), quantity: 3 }], isDhaka: true, delivery: { dhaka: D(0), outside: D(0), freeThreshold: D(0) } });
    expect(t.subtotal.toString()).toBe('0.3');
  });
});

describe('pricing', () => {
  const delivery = { dhaka: D(60), outside: D(120), freeThreshold: D(3000) };
  it('variant price beats sale price beats regular price', () => {
    expect(effectiveUnitPrice({ variantPrice: D(1250), salePrice: D(1200), regularPrice: D(1350) }).toString()).toBe('1250');
    expect(effectiveUnitPrice({ salePrice: D(1200), regularPrice: D(1350) }).toString()).toBe('1200');
    expect(effectiveUnitPrice({ regularPrice: D(1350) }).toString()).toBe('1350');
  });
  it('charges Dhaka vs outside delivery', () => {
    const lines = [{ unitPrice: D(850), quantity: 2 }];
    expect(computeTotals({ lines, isDhaka: true, delivery }).total.toString()).toBe('1760');
    expect(computeTotals({ lines, isDhaka: false, delivery }).total.toString()).toBe('1820');
  });
  it('gives free delivery at the threshold (after discount)', () => {
    const lines = [{ unitPrice: D(1500), quantity: 2 }];
    expect(computeTotals({ lines, isDhaka: false, delivery }).deliveryCharge.toString()).toBe('0');
    const withCoupon = computeTotals({ lines, coupon: { type: 'PERCENT', value: D(10) }, isDhaka: false, delivery });
    expect(withCoupon.discount.toString()).toBe('300');
    expect(withCoupon.deliveryCharge.toString()).toBe('120'); // 2700 < 3000
    expect(withCoupon.total.toString()).toBe('2820');
  });
  it('never discounts below zero', () => {
    const t = computeTotals({ lines: [{ unitPrice: D(500), quantity: 1 }], coupon: { type: 'FIXED', value: D(900) }, isDhaka: true, delivery });
    expect(t.discount.toString()).toBe('500');
  });
});

describe('helpers', () => {
  it('normalises Bangladeshi phones', () => {
    expect(normalizeBdPhone('+8801712-345678')).toBe('01712345678');
    expect(normalizeBdPhone('8801812345678')).toBe('01812345678');
    expect(normalizeBdPhone('12345')).toBeNull();
  });
  it('blocks CSV formula injection', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(toCsv([['a', 'b']])).toContain('a,b');
  });
  it('slugifies', () => expect(slugify("Men's Clothing")).toBe('men-s-clothing'));
  it('tokenizes search input', () => expect(tokenize('Nkie  SHOS!')).toEqual(['nkie', 'shos']));
  it('generates well-formed order numbers', () => expect(generateOrderNumber()).toMatch(/^LT-\d{6}-[A-Z2-9]{6}$/));
});

describe('order status rules', () => {
  it('does not allow leaving final states', () => {
    expect(TRANSITIONS.CANCELLED).toEqual([]);
    expect(TRANSITIONS.RETURNED).toEqual([]);
    expect(TRANSITIONS.PENDING).toContain('CONFIRMED');
    expect(TRANSITIONS.DELIVERED).toEqual(['RETURNED']);
  });
});

describe('product validation', () => {
  const base = { name: 'Test Shirt', categoryId: 'c1', regularPrice: '1200', variants: [{ sizeLabel: 'M', stock: 3 }] };
  it('accepts custom sizes and a no-size product', () => {
    expect(productInputSchema.safeParse(base).success).toBe(true);
    expect(productInputSchema.safeParse({ ...base, variants: [{ stock: 5 }] }).success).toBe(true);
  });
  it('rejects a sale price above the regular price and duplicate variants', () => {
    expect(productInputSchema.safeParse({ ...base, salePrice: '1300' }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...base, variants: [{ sizeLabel: 'M', stock: 1 }, { sizeLabel: 'm', stock: 2 }] }).success).toBe(false);
  });
  it('rejects fractions of a paisa and negative stock', () => {
    expect(productInputSchema.safeParse({ ...base, regularPrice: '10.555' }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...base, variants: [{ sizeLabel: 'M', stock: -1 }] }).success).toBe(false);
  });
});
