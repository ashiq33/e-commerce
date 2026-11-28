import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pagination } from '@/components/Pagination';
import { Button, Input, Select } from '@/components/ui';
import { api, downloadFile, errorMessage } from '@/lib/api';
import { formatBDT, formatDate } from '@/lib/format';
import { Notice, PageHeader, StatusPill, Table, Td } from '../components/kit';
import { useCan } from '../AdminApp';

interface Row { id: string; orderNumber: string; createdAt: string; customerName: string; phone: string; district: string; status: string; paymentMethod: string; paymentStatus: string; itemCount: number; total: string }
const STATUSES = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'];

export default function Orders() {
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [err, setErr] = useState('');
  const can = useCan();
  const filters = { q: sp.get('q') ?? undefined, status: sp.get('status') ?? undefined, paymentMethod: sp.get('paymentMethod') ?? undefined, paymentStatus: sp.get('paymentStatus') ?? undefined, from: sp.get('from') ?? undefined, to: sp.get('to') ?? undefined, customerId: sp.get('customerId') ?? undefined };
  const page = Number(sp.get('page') ?? 1) || 1;
  const { data, isLoading, isError } = useQuery({ queryKey: ['admin', 'orders', filters, page], queryFn: () => api<{ items: Row[]; total: number; pages: number; page: number }>('/admin/orders', { query: { ...filters, page, limit: 20 } }), placeholderData: (p) => p });

  const set = (k: string, v?: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); if (k !== 'page') n.delete('page'); setSp(n); };

  return (
    <>
      <PageHeader title="Orders" sub={data ? `${data.total} orders` : undefined}>
        <Button variant="outline" size="sm" onClick={() => downloadFile('/admin/orders/export.csv', filters as Record<string, string | undefined>, 'orders.csv').catch((e) => setErr(errorMessage(e)))}><Download className="h-4 w-4" /> Export CSV</Button>
      </PageHeader>
      <Notice>{err}</Notice>
      <form className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-7" onSubmit={(e) => { e.preventDefault(); set('q', q.trim() || undefined); }}>
        <Input className="lg:col-span-2" placeholder="Order no., name, phone, email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
        <Select aria-label="Status" value={filters.status ?? ''} onChange={(e) => set('status', e.target.value || undefined)}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
        <Select aria-label="Payment method" value={filters.paymentMethod ?? ''} onChange={(e) => set('paymentMethod', e.target.value || undefined)}><option value="">All payments</option>{['COD', 'BKASH', 'NAGAD', 'ONLINE'].map((s) => <option key={s}>{s}</option>)}</Select>
        <Select aria-label="Payment status" value={filters.paymentStatus ?? ''} onChange={(e) => set('paymentStatus', e.target.value || undefined)}><option value="">Any payment status</option>{['UNPAID', 'PAID', 'FAILED', 'REFUNDED'].map((s) => <option key={s}>{s}</option>)}</Select>
        <Input type="date" aria-label="From date" value={filters.from ?? ''} onChange={(e) => set('from', e.target.value || undefined)} />
        <Input type="date" aria-label="To date" value={filters.to ?? ''} onChange={(e) => set('to', e.target.value || undefined)} />
        <Button type="submit" size="sm" className="sm:col-span-1">Search</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => { setQ(''); setSp(new URLSearchParams()); }}>Reset</Button>
      </form>
      {isError && <Notice>Could not load orders.</Notice>}
      <Table head={['Order', 'Date', 'Customer', 'Items', 'Total', 'Payment', 'Status']} empty={isLoading ? 'Loading…' : data?.items.length === 0 ? 'No orders match.' : undefined}>
        {data?.items.map((o) => (
          <tr key={o.id} className="hover:bg-beige/30">
            <Td><Link to={`/admin/orders/${o.id}`} className="font-medium underline">{o.orderNumber}</Link></Td>
            <Td className="whitespace-nowrap text-xs">{formatDate(o.createdAt)}</Td>
            <Td>{o.customerName}<br /><span className="text-xs text-charcoal/60">{o.phone} · {o.district}</span></Td>
            <Td>{o.itemCount}</Td>
            <Td className="whitespace-nowrap">{formatBDT(o.total)}</Td>
            <Td className="text-xs">{o.paymentMethod}<br /><StatusPill status={o.paymentStatus} /></Td>
            <Td><StatusPill status={o.status} /></Td>
          </tr>
        ))}
      </Table>
      <Pagination page={data?.page ?? 1} pages={data?.pages ?? 1} onChange={(p) => set('page', String(p))} />
      {!can('orders:write') && <p className="mt-3 text-xs text-charcoal/50">You have view-only access to orders.</p>}
    </>
  );
}
