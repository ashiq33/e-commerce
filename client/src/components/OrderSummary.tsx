import { formatBDT } from '@/lib/format';
import type { CartPreview } from '@/types';

export function OrderSummary({ preview }: { preview: CartPreview }) {
  const free = Number(preview.freeDeliveryThreshold) > 0;
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatBDT(preview.subtotal)}</dd></div>
      {Number(preview.discount) > 0 && <div className="flex justify-between text-green-700"><dt>Discount{preview.couponCode ? ` (${preview.couponCode})` : ''}</dt><dd>-{formatBDT(preview.discount)}</dd></div>}
      <div className="flex justify-between"><dt>Delivery</dt><dd>{Number(preview.deliveryCharge) === 0 ? 'Free' : formatBDT(preview.deliveryCharge)}</dd></div>
      {free && Number(preview.deliveryCharge) > 0 && <p className="text-xs text-charcoal/60">Free delivery on orders over {formatBDT(preview.freeDeliveryThreshold)}</p>}
      <div className="flex justify-between border-t border-charcoal/20 pt-3 text-base font-semibold"><dt>Total</dt><dd>{formatBDT(preview.total)}</dd></div>
      {preview.hasPreOrder && (
        <>
          <div className="flex justify-between text-gold-dark font-medium"><dt>50% Advance (bKash)</dt><dd>{formatBDT(preview.advanceAmount)}</dd></div>
          <div className="flex justify-between text-charcoal/70"><dt>Due on Delivery (COD)</dt><dd>{formatBDT(preview.dueAmount)}</dd></div>
        </>
      )}
    </dl>
  );
}
