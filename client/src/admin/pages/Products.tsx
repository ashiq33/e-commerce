import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Img } from '@/components/Img';
import { Pagination } from '@/components/Pagination';
import { Button, Input, Select } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatBDT } from '@/lib/format';
import { useCan } from '../AdminApp';
import { ConfirmButton, Notice, PageHeader, StatusPill, Table, Td } from '../components/kit';
import { useLookups } from '../lookups';

interface Row { id: string; name: string; sku: string; status: string; isFeatured: boolean; isNewArrival: boolean; category: string; brand: string | null; currentPrice: string; image: string | null; variantCount: number; totalStock: number }

export default function Products() {
  const qc = useQueryClient();
  const can = useCan();
  const { data: lk } = useLookups();
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('');
  const [categoryId, setCat] = useState('');
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState('');
  const list = useQuery({ queryKey: ['admin', 'products', term, status, categoryId, page], queryFn: () => api<{ items: Row[]; pages: number; page: number; total: number }>('/admin/products', { query: { q: term, status, categoryId, page, limit: 20 } }), placeholderData: (p) => p });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin', 'products'] }); qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }); };
  const flags = useMutation({ mutationFn: (v: { id: string; body: Record<string, unknown> }) => api(`/admin/products/${v.id}/flags`, { method: 'PATCH', body: v.body }), onSuccess: () => { setMsg(''); refresh(); }, onError: (e) => setMsg(errorMessage(e)) });
  const del = useMutation({ mutationFn: (id: string) => api<{ archived: boolean }>(`/admin/products/${id}`, { method: 'DELETE' }), onSuccess: (r) => { setMsg(r.archived ? 'This product has past orders, so it was archived instead of deleted. Delete it from Archived to remove it permanently.' : 'Product deleted permanently.'); refresh(); }, onError: (e) => setMsg(errorMessage(e)) });

  return (
    <>
      <PageHeader title="Products" sub={list.data ? `${list.data.total} products` : undefined}>{can('products:write') && <Link to="/admin/products/new" className="inline-flex h-9 items-center gap-2 bg-charcoal px-4 text-sm text-ivory hover:bg-gold-dark"><Plus className="h-4 w-4" /> New product</Link>}</PageHeader>
      <Notice kind={msg.startsWith('Product deleted') || msg.startsWith('This product') ? 'success' : 'error'}>{msg}</Notice>
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); setPage(1); }}>
        <Input className="max-w-xs" placeholder="Name or SKU" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
        <Select className="w-40" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="ACTIVE">Published</option><option value="DRAFT">Draft</option><option value="ARCHIVED">Archived</option></Select>
        <Select className="w-52" aria-label="Category" value={categoryId} onChange={(e) => { setCat(e.target.value); setPage(1); }}><option value="">All categories</option>{lk?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Button type="submit">Search</Button>
      </form>
      <Table head={['', 'Product', 'Category', 'Price', 'Stock', 'Status', 'Featured', '']} empty={list.isLoading ? 'Loading…' : list.data?.items.length === 0 ? 'No products yet. Click “New product” to add your first one.' : undefined}>
        {list.data?.items.map((p) => (
          <tr key={p.id}>
            <Td className="w-14"><div className="h-14 w-11 overflow-hidden bg-beige"><Img src={p.image} alt="" width={90} /></div></Td>
            <Td><Link className="font-medium underline" to={`/admin/products/${p.id}`}>{p.name}</Link><br /><span className="text-xs text-charcoal/60">{p.sku} · {p.variantCount} variant{p.variantCount === 1 ? '' : 's'}{p.brand ? ` · ${p.brand}` : ''}</span></Td>
            <Td className="text-xs">{p.category}</Td><Td>{formatBDT(p.currentPrice)}</Td>
            <Td className={p.totalStock === 0 ? 'font-semibold text-red-700' : ''}>{p.totalStock}</Td>
            <Td><StatusPill status={p.status} /></Td>
            <Td><input type="checkbox" aria-label={`Featured: ${p.name}`} checked={p.isFeatured} disabled={!can('products:write')} onChange={(e) => flags.mutate({ id: p.id, body: { isFeatured: e.target.checked } })} /></Td>
            <Td className="whitespace-nowrap text-right">
              {can('products:write') && <Button size="sm" variant="ghost" onClick={() => flags.mutate({ id: p.id, body: { status: p.status === 'ACTIVE' ? 'DRAFT' : 'ACTIVE' } })}>{p.status === 'ACTIVE' ? 'Unpublish' : 'Publish'}</Button>}
              {can('products:delete') && (
                <ConfirmButton
                  label={p.status === 'ARCHIVED' ? 'Delete permanently' : 'Delete'}
                  message={
                    p.status === 'ARCHIVED'
                      ? `Permanently delete “${p.name}”? Past orders will keep their item details, but this product and its images will be removed forever.`
                      : `Delete “${p.name}”? Products with past orders are archived instead.`
                  }
                  onConfirm={() => del.mutate(p.id)}
                />
              )}
            </Td>
          </tr>
        ))}
      </Table>
      <Pagination page={list.data?.page ?? 1} pages={list.data?.pages ?? 1} onChange={setPage} />
    </>
  );
}
