import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, Select, Textarea } from '@/components/ui';
import { API_BASE, api, errorMessage } from '@/lib/api';
import { formatBDT, formatDate } from '@/lib/format';
import { useCan } from '../AdminApp';
import { Card, Notice, PageHeader, StatusPill } from '../components/kit';

// Mirrors the server's allowed moves (server/src/services/orders.ts); the server enforces them too.
const NEXT: Record<string, string[]> = { PENDING: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['PROCESSING', 'SHIPPED', 'CANCELLED'], PROCESSING: ['SHIPPED', 'CANCELLED'], SHIPPED: ['DELIVERED', 'RETURNED', 'CANCELLED'], DELIVERED: ['RETURNED'], CANCELLED: [], RETURNED: [] };

interface Order {
  id: string; orderNumber: string; status: string; paymentMethod: string; paymentStatus: string; createdAt: string; customerName: string; phone: string; email: string | null;
  division: string; district: string; upazila: string; address: string; instructions: string | null; subtotal: string; discount: string; deliveryCharge: string; total: string; couponCode: string | null;
  stockDeducted: boolean; internalNotes: string | null;
  items: { id: string; productName: string; sku: string; sizeLabel: string | null; colorName: string | null; unitPrice: string; quantity: number; lineTotal: string }[];
  history: { id: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string; user: { name: string } | null }[];
  user: { id: string; name: string } | null;
}

export default function OrderDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const can = useCan();
  const { data, isLoading, isError } = useQuery({ queryKey: ['admin', 'order', id], queryFn: () => api<{ order: Order }>(`/admin/orders/${id}`).then((r) => r.order) });
  const [note, setNote] = useState('');
  const [internal, setInternal] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => setInternal(data?.internalNotes ?? ''), [data?.internalNotes]);

  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin', 'order', id] }); qc.invalidateQueries({ queryKey: ['admin', 'orders'] }); qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }); };
  const status = useMutation({ mutationFn: (s: string) => api(`/admin/orders/${id}/status`, { method: 'PATCH', body: { status: s, note: note || undefined } }), onSuccess: () => { setNote(''); setMsg(''); refresh(); }, onError: (e) => setMsg(errorMessage(e)) });
  const pay = useMutation({ mutationFn: (s: string) => api(`/admin/orders/${id}/payment`, { method: 'PATCH', body: { paymentStatus: s } }), onSuccess: () => { setMsg(''); refresh(); }, onError: (e) => setMsg(errorMessage(e)) });
  const saveNotes = useMutation({ mutationFn: () => api(`/admin/orders/${id}/notes`, { method: 'PATCH', body: { internalNotes: internal } }), onSuccess: () => { setMsg('Notes saved.'); refresh(); }, onError: (e) => setMsg(errorMessage(e)) });

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <Notice>Order not found.</Notice>;
  const o = data;
  const w = can('orders:write');

  return (
    <>
      <PageHeader title={`Order ${o.orderNumber}`} sub={`Placed ${formatDate(o.createdAt)}`}>
        <a href={`${API_BASE}/admin/orders/${o.id}/invoice`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 border border-charcoal px-4 text-sm hover:bg-charcoal hover:text-ivory"><Printer className="h-4 w-4" /> Print invoice</a>
        <Link to="/admin/orders" className="text-sm underline">← All orders</Link>
      </PageHeader>
      <Notice kind={msg === 'Notes saved.' ? 'success' : 'error'}>{msg}</Notice>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <h2 className="mb-3 font-sans text-base font-semibold">Items</h2>
            <ul className="divide-y divide-charcoal/10 text-sm">
              {o.items.map((i) => <li key={i.id} className="flex justify-between gap-3 py-2"><span>{i.productName} × {i.quantity}<br /><span className="text-xs text-charcoal/60">{i.sku}{i.sizeLabel ? ` · ${i.sizeLabel}` : ''}{i.colorName ? ` · ${i.colorName}` : ''} · {formatBDT(i.unitPrice)} each</span></span><span>{formatBDT(i.lineTotal)}</span></li>)}
            </ul>
            <dl className="mt-3 space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatBDT(o.subtotal)}</dd></div>
              <div className="flex justify-between"><dt>Discount{o.couponCode ? ` (${o.couponCode})` : ''}</dt><dd>-{formatBDT(o.discount)}</dd></div>
              <div className="flex justify-between"><dt>Delivery</dt><dd>{formatBDT(o.deliveryCharge)}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Total</dt><dd>{formatBDT(o.total)}</dd></div>
            </dl>
          </Card>
          <Card>
            <h2 className="mb-3 font-sans text-base font-semibold">History</h2>
            <ol className="space-y-2 text-sm">{o.history.map((h) => <li key={h.id}><StatusPill status={h.toStatus} /> <span className="text-xs text-charcoal/60">{formatDate(h.createdAt)}{h.user ? ` · ${h.user.name}` : ''}{h.note ? ` · ${h.note}` : ''}</span></li>)}</ol>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-3 font-sans text-base font-semibold">Status</h2>
            <p className="mb-3"><StatusPill status={o.status} /> <span className="ml-2 text-xs text-charcoal/60">{o.stockDeducted ? 'Stock deducted' : 'Stock not deducted'}</span></p>
            {w && NEXT[o.status].length > 0 ? (
              <div className="space-y-2">
                <Textarea placeholder="Optional note for the history" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[60px]" />
                <div className="flex flex-wrap gap-2">{NEXT[o.status].map((s) => <Button key={s} size="sm" variant={s === 'CANCELLED' || s === 'RETURNED' ? 'outline' : 'default'} disabled={status.isPending} onClick={() => (s !== 'CANCELLED' && s !== 'RETURNED') || window.confirm(`Mark this order as ${s.toLowerCase()}? Stock will be restored if it was deducted.`) ? status.mutate(s) : undefined}>Mark {s.toLowerCase()}</Button>)}</div>
              </div>
            ) : <p className="text-xs text-charcoal/60">{w ? 'This order is final.' : 'View only.'}</p>}
          </Card>
          <Card>
            <h2 className="mb-3 font-sans text-base font-semibold">Payment</h2>
            <p className="mb-2 text-sm">{o.paymentMethod === 'COD' ? 'Cash on delivery' : o.paymentMethod} · <StatusPill status={o.paymentStatus} /></p>
            {w && <Select aria-label="Payment status" value={o.paymentStatus} onChange={(e) => pay.mutate(e.target.value)} disabled={pay.isPending}>{['UNPAID', 'PAID', 'FAILED', 'REFUNDED'].map((s) => <option key={s}>{s}</option>)}</Select>}
          </Card>
          <Card>
            <h2 className="mb-3 font-sans text-base font-semibold">Customer</h2>
            <p className="text-sm">{o.customerName}<br />{o.phone}{o.email && <><br />{o.email}</>}<br />{o.address}, {o.upazila}, {o.district}, {o.division}</p>
            {o.instructions && <p className="mt-2 text-xs text-charcoal/70">Note: {o.instructions}</p>}
            {o.user && <Link to={`/admin/orders?customerId=${o.user.id}`} className="mt-2 inline-block text-xs underline">All orders by this customer</Link>}
          </Card>
          <Card>
            <h2 className="mb-3 font-sans text-base font-semibold">Internal notes</h2>
            <Textarea value={internal} onChange={(e) => setInternal(e.target.value)} disabled={!w} />
            {w && <Button size="sm" className="mt-2" onClick={() => saveNotes.mutate()} disabled={saveNotes.isPending}>Save notes</Button>}
          </Card>
        </div>
      </div>
    </>
  );
}
