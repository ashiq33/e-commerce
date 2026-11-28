import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pagination } from '@/components/Pagination';
import { Button, Input, Label, Select } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useCan } from '../AdminApp';
import { Modal, Notice, PageHeader, Table, Td } from '../components/kit';

interface Item { variantId: string; sku: string; productId: string; productName: string; sizeLabel: string | null; color: string | null; isActive: boolean; quantity: number }
interface Tx { id: string; createdAt: string; productName: string; variantLabel: string | null; sku: string; type: string; previousQty: number; newQty: number; change: number; reason: string; admin: string | null; orderNumber: string | null }

export default function Inventory() {
  const qc = useQueryClient();
  const can = useCan();
  const [sp, setSp] = useSearchParams();
  const filter = (sp.get('filter') as 'all' | 'low' | 'out') ?? 'all';
  const [tab, setTab] = useState<'stock' | 'history'>('stock');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [adj, setAdj] = useState<Item | null>(null);
  const [form, setForm] = useState({ mode: 'add', quantity: '1', reason: '' });

  const stock = useQuery({ queryKey: ['admin', 'inventory', filter, term, page], queryFn: () => api<{ items: Item[]; pages: number; page: number; lowStockThreshold: number }>('/admin/inventory', { query: { filter, q: term, page } }), enabled: tab === 'stock', placeholderData: (p) => p });
  const hist = useQuery({ queryKey: ['admin', 'inventory-tx', page], queryFn: () => api<{ items: Tx[]; pages: number; page: number }>('/admin/inventory/transactions', { query: { page } }), enabled: tab === 'history' });
  const adjust = useMutation({
    mutationFn: () => api('/admin/inventory/adjust', { method: 'POST', body: { variantId: adj!.variantId, mode: form.mode, quantity: Number(form.quantity), reason: form.reason } }),
    onSuccess: () => { setAdj(null); qc.invalidateQueries({ queryKey: ['admin', 'inventory'] }); qc.invalidateQueries({ queryKey: ['admin', 'inventory-tx'] }); qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }); },
  });

  return (
    <>
      <PageHeader title="Inventory" sub={stock.data ? `Low-stock threshold: ${stock.data.lowStockThreshold} (change in Store settings)` : undefined} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Button size="sm" variant={tab === 'stock' ? 'default' : 'outline'} onClick={() => { setTab('stock'); setPage(1); }}>Current stock</Button>
        <Button size="sm" variant={tab === 'history' ? 'default' : 'outline'} onClick={() => { setTab('history'); setPage(1); }}>Stock history</Button>
      </div>

      {tab === 'stock' ? (
        <>
          <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); setPage(1); }}>
            <Input className="max-w-xs" placeholder="Product name or SKU" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search inventory" />
            <Select className="w-44" aria-label="Filter" value={filter} onChange={(e) => { const n = new URLSearchParams(sp); e.target.value === 'all' ? n.delete('filter') : n.set('filter', e.target.value); setSp(n); setPage(1); }}><option value="all">All variants</option><option value="low">Low stock</option><option value="out">Out of stock</option></Select>
            <Button type="submit">Search</Button>
          </form>
          <Table head={['Product', 'Variant', 'SKU', 'In stock', '']} empty={stock.isLoading ? 'Loading…' : stock.data?.items.length === 0 ? 'Nothing matches.' : undefined}>
            {stock.data?.items.map((i) => (
              <tr key={i.variantId}>
                <Td>{i.productName}</Td><Td>{[i.sizeLabel, i.color].filter(Boolean).join(' / ') || 'Standard'}{!i.isActive && <span className="ml-2 text-xs text-charcoal/50">(disabled)</span>}</Td><Td className="text-xs">{i.sku}</Td>
                <Td className={i.quantity === 0 ? 'font-semibold text-red-700' : i.quantity <= (stock.data?.lowStockThreshold ?? 5) ? 'font-semibold text-orange-700' : ''}>{i.quantity}</Td>
                <Td className="text-right">{can('inventory:write') && <Button size="sm" variant="outline" onClick={() => { setAdj(i); setForm({ mode: 'add', quantity: '1', reason: '' }); }}>Adjust</Button>}</Td>
              </tr>
            ))}
          </Table>
          <Pagination page={stock.data?.page ?? 1} pages={stock.data?.pages ?? 1} onChange={setPage} />
        </>
      ) : (
        <>
          <Table head={['When', 'Product', 'Type', 'Before', 'Change', 'After', 'Reason', 'By']} empty={hist.isLoading ? 'Loading…' : hist.data?.items.length === 0 ? 'No stock movements yet.' : undefined}>
            {hist.data?.items.map((t) => (
              <tr key={t.id}><Td className="whitespace-nowrap text-xs">{formatDate(t.createdAt)}</Td><Td>{t.productName}<br /><span className="text-xs text-charcoal/60">{t.variantLabel ?? t.sku}</span></Td><Td className="text-xs">{t.type.replace('_', ' ')}</Td><Td>{t.previousQty}</Td><Td className={t.change < 0 ? 'text-red-700' : 'text-green-700'}>{t.change > 0 ? '+' : ''}{t.change}</Td><Td>{t.newQty}</Td><Td className="text-xs">{t.reason}{t.orderNumber ? ` (${t.orderNumber})` : ''}</Td><Td className="text-xs">{t.admin ?? '—'}</Td></tr>
            ))}
          </Table>
          <Pagination page={hist.data?.page ?? 1} pages={hist.data?.pages ?? 1} onChange={setPage} />
        </>
      )}

      {adj && (
        <Modal title={`Adjust stock – ${adj.productName} ${[adj.sizeLabel, adj.color].filter(Boolean).join(' / ')}`} onClose={() => setAdj(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); adjust.mutate(); }}>
            <p className="text-sm">Current stock: <strong>{adj.quantity}</strong></p>
            <div><Label htmlFor="mode">Action</Label><Select id="mode" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}><option value="add">Stock in (add)</option><option value="remove">Stock out (remove)</option><option value="set">Set exact quantity</option></Select></div>
            <div><Label htmlFor="qty">Quantity</Label><Input id="qty" type="number" min={0} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required /></div>
            <div><Label htmlFor="reason">Reason</Label><Input id="reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. New delivery, damaged, stock count" required minLength={3} /></div>
            {adjust.isError && <Notice>{errorMessage(adjust.error)}</Notice>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setAdj(null)}>Cancel</Button><Button type="submit" disabled={adjust.isPending}>Save</Button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
