import { formatBDT, formatDate, STATUS_LABELS } from '@/lib/format';
import type { TrackedOrder } from '@/types';
import { Img } from './Img';

export function OrderDetails({ order }: { order: TrackedOrder }) {
  return (
    <div className="space-y-6 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="font-display text-2xl">{order.orderNumber}</p><p className="text-xs text-charcoal/60">Placed {formatDate(order.createdAt)}</p></div>
        <div className="text-right text-sm"><p className="font-semibold">{STATUS_LABELS[order.status] ?? order.status}</p><p className="text-xs text-charcoal/60">Payment: {order.paymentMethod === 'COD' ? 'Cash on delivery' : order.paymentMethod} · {order.paymentStatus.toLowerCase()}</p></div>
      </div>
      <ol className="space-y-2 border-l-2 border-gold/50 pl-4">
        {order.timeline.map((t, i) => <li key={i} className="text-sm"><span className="font-medium">{STATUS_LABELS[t.status] ?? t.status}</span> <span className="text-xs text-charcoal/50">· {formatDate(t.at)}</span></li>)}
      </ol>
      <ul className="divide-y divide-charcoal/10">
        {order.items.map((i, idx) => (
          <li key={idx} className="flex gap-3 py-3 text-sm">
            <div className="h-16 w-12 shrink-0 overflow-hidden bg-beige"><Img src={i.imageUrl} alt="" width={100} /></div>
            <div className="flex-1"><p>{i.productName} × {i.quantity}</p><p className="text-xs text-charcoal/60">{[i.sizeLabel, i.colorName].filter(Boolean).join(' · ')}</p></div>
            <p>{formatBDT(i.lineTotal)}</p>
          </li>
        ))}
      </ul>
      <dl className="space-y-1 text-sm">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatBDT(order.subtotal)}</dd></div>
        {Number(order.discount) > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>-{formatBDT(order.discount)}</dd></div>}
        <div className="flex justify-between"><dt>Delivery</dt><dd>{formatBDT(order.deliveryCharge)}</dd></div>
        <div className="flex justify-between border-t pt-2 font-semibold"><dt>Total</dt><dd>{formatBDT(order.total)}</dd></div>
      </dl>
      <p className="text-xs text-charcoal/60">Delivering to {order.upazila}, {order.district}, {order.division}</p>
    </div>
  );
}
