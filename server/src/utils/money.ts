import { Prisma } from '@prisma/client';

// All money is handled as Prisma.Decimal (decimal.js). Never use JS floats for prices.
export const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
export const money = (d: Prisma.Decimal) => d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/** Formats as Bangladeshi Taka with lakh/crore grouping: ৳1,250 | ৳1,00,000 | ৳850.50 */
export function formatBDT(value: Prisma.Decimal.Value): string {
  const n = money(D(value));
  const [intPart, frac] = n.toFixed(2).split('.');
  let sign = '';
  let head = intPart;
  if (head.startsWith('-')) {
    sign = '-';
    head = head.slice(1);
  }
  const grouped = head.length > 3 ? head.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + head.slice(-3) : head;
  return `${sign}৳${grouped}${frac === '00' ? '' : '.' + frac}`;
}
