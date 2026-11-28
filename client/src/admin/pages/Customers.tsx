import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pagination } from '@/components/Pagination';
import { Button, Input } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatBDT, formatDate } from '@/lib/format';
import { useCan } from '../AdminApp';
import { Modal, Notice, PageHeader, StatusPill, Table, Td } from '../components/kit';

interface Cust { id: string; name: string; email: string | null; phone: string | null; isActive: boolean; createdAt: string; orderCount: number; totalPurchase: string }
interface Detail { customer: Cust & { addresses: { id: string; address: string; district: string; upazila: string; division: string }[] }; orders: { id: string; orderNumber: string; status: string; total: string; createdAt: string }[] }

export default function Customers() {
  const qc = useQueryClient();
  const can = useCan();
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const list = useQuery({ queryKey: ['admin', 'customers', term, page], queryFn: () => api<{ items: Cust[]; pages: number; page: number; total: number }>('/admin/customers', { query: { q: term, page } }), placeholderData: (p) => p });
  const detail = useQuery({ queryKey: ['admin', 'customer', open], queryFn: () => api<Detail>(`/admin/customers/${open}`), enabled: !!open });
  const toggle = useMutation({ mutationFn: (v: { id: string; isActive: boolean }) => api(`/admin/customers/${v.id}`, { method: 'PATCH', body: { isActive: v.isActive } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'customers'] }); qc.invalidateQueries({ queryKey: ['admin', 'customer'] }); }, onError: (e) => setErr(errorMessage(e)) });

  return (
    <>
      <PageHeader title="Customers" sub={list.data ? `${list.data.total} registered customers (guest checkouts appear in Orders)` : undefined} />
      <Notice>{err}</Notice>
      <form className="mb-4 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); setPage(1); }}><Input placeholder="Name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" /><Button type="submit">Search</Button></form>
      <Table head={['Customer', 'Contact', 'Joined', 'Orders', 'Total purchases', 'Status']} empty={list.isLoading ? 'Loading…' : list.data?.items.length === 0 ? 'No customers found.' : undefined}>
        {list.data?.items.map((c) => (
          <tr key={c.id} className="hover:bg-beige/30">
            <Td><button className="font-medium underline" onClick={() => setOpen(c.id)}>{c.name}</button></Td>
            <Td className="text-xs">{c.phone}<br />{c.email}</Td>
            <Td className="text-xs">{formatDate(c.createdAt)}</Td><Td>{c.orderCount}</Td><Td>{formatBDT(c.totalPurchase)}</Td>
            <Td><StatusPill status={c.isActive ? 'ACTIVE' : 'ARCHIVED'} /></Td>
          </tr>
        ))}
      </Table>
      <Pagination page={list.data?.page ?? 1} pages={list.data?.pages ?? 1} onChange={setPage} />
      {open && (
        <Modal title="Customer" onClose={() => setOpen(null)} wide>
          {detail.isLoading ? <p>Loading…</p> : detail.data && (
            <div className="space-y-4 text-sm">
              <p><strong>{detail.data.customer.name}</strong><br />{detail.data.customer.phone} {detail.data.customer.email}</p>
              {detail.data.customer.addresses.length > 0 && <div><p className="mb-1 text-xs uppercase text-charcoal/60">Saved addresses</p>{detail.data.customer.addresses.map((a) => <p key={a.id}>{a.address}, {a.upazila}, {a.district}, {a.division}</p>)}</div>}
              <div><p className="mb-1 text-xs uppercase text-charcoal/60">Order history</p>{detail.data.orders.length === 0 ? <p className="text-charcoal/60">No orders.</p> : <ul className="divide-y">{detail.data.orders.map((o) => <li key={o.id} className="flex items-center justify-between py-1.5"><Link className="underline" to={`/admin/orders/${o.id}`}>{o.orderNumber}</Link><span>{formatDate(o.createdAt)}</span><StatusPill status={o.status} /><span>{formatBDT(o.total)}</span></li>)}</ul>}</div>
              {can('customers:write') && <Button variant="outline" size="sm" onClick={() => toggle.mutate({ id: detail.data!.customer.id, isActive: !detail.data!.customer.isActive })}>{detail.data.customer.isActive ? 'Disable account' : 'Enable account'}</Button>}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
