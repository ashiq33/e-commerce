import { describe, expect, it } from 'vitest';
import { cloudinaryUrl } from './cloudinary';
import { formatBDT } from './format';

describe('formatBDT', () => {
  it('formats with lakh grouping and trims .00', () => {
    expect(formatBDT('850.00')).toBe('৳850');
    expect(formatBDT('1250')).toBe('৳1,250');
    expect(formatBDT('100000.00')).toBe('৳1,00,000');
    expect(formatBDT('2500.5')).toBe('৳2,500.50');
    expect(formatBDT(null)).toBe('');
  });
});

describe('cloudinaryUrl', () => {
  it('adds auto format/quality/width only to Cloudinary URLs', () => {
    expect(cloudinaryUrl('https://res.cloudinary.com/demo/image/upload/v1/a.jpg', 400)).toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_400,c_limit/v1/a.jpg');
    expect(cloudinaryUrl('https://example.com/a.jpg', 400)).toBe('https://example.com/a.jpg');
  });
});
