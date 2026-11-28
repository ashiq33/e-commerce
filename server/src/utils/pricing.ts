import { Prisma } from '@prisma/client';
import { D, money } from './money';

type Dec = Prisma.Decimal;

/** Selling price of one variant: variant override > product sale price > product regular price. */
export function effectiveUnitPrice(a: { variantPrice?: Dec | null; salePrice?: Dec | null; regularPrice: Dec }): Dec {
  return a.variantPrice ?? a.salePrice ?? a.regularPrice;
}

export interface CouponRule {
  type: 'PERCENT' | 'FIXED';
  value: Dec;
}
export interface DeliveryRule {
  dhaka: Dec;
  outside: Dec;
  freeThreshold: Dec; // 0 = free delivery disabled
}

export function computeTotals(input: {
  lines: { unitPrice: Dec; quantity: number }[];
  coupon?: CouponRule | null;
  isDhaka: boolean;
  delivery: DeliveryRule;
}) {
  const subtotal = money(input.lines.reduce((sum, l) => sum.plus(l.unitPrice.times(l.quantity)), D(0)));

  let discount = D(0);
  if (input.coupon) {
    discount =
      input.coupon.type === 'PERCENT' ? subtotal.times(input.coupon.value).dividedBy(100) : input.coupon.value;
    if (discount.gt(subtotal)) discount = subtotal;
    discount = money(discount);
  }

  const afterDiscount = subtotal.minus(discount);
  const free = input.delivery.freeThreshold.gt(0) && afterDiscount.gte(input.delivery.freeThreshold);
  const deliveryCharge = subtotal.isZero() || free ? D(0) : money(input.isDhaka ? input.delivery.dhaka : input.delivery.outside);
  const total = money(afterDiscount.plus(deliveryCharge));

  return { subtotal, discount, deliveryCharge, total };
}
