import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useCan } from '../AdminApp';
import { CrudManager } from '../components/CrudManager';
import { ConfirmButton, FieldInputs, Modal, Notice, PageHeader, Table, Td, type Field } from '../components/kit';

interface Cat { id: string; name: string; slug: string; description: string | null; parentId: string | null; imageUrl: string | null; imagePublicId: string | null; sortOrder: number; isActive: boolean; showInNav: boolean; _count: { products: number } }

function Categories({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api<{ categories: Cat[] }>('/admin/categories').then((r) => r.categories) });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editing, setEditing] = useState<{ id?: string; form: Record<string, any> } | null>(null);
  const [msg, setMsg] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin', 'categories'] }); qc.invalidateQueries({ queryKey: ['admin-lookups'] }); };

  const fields: Field[] = [
    { name: 'name', label: 'Name', type: 'text' },
    { name: 'parentId', label: 'Parent category (leave empty for a main category)', type: 'select', options: [{ value: '', label: 'None – main category' }, ...(data ?? []).filter((c) => !c.parentId && c.id !== editing?.id).map((c) => ({ value: c.id, label: c.name }))] },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'imageUrl', label: 'Image', type: 'image' },
    { name: 'isActive', label: 'Visible in the shop', type: 'checkbox' },
    { name: 'showInNav', label: 'Show in the navigation menu', type: 'checkbox' },
  ];
  const save = useMutation({
    mutationFn: () => {
      const f = editing!.form;
      const body = { name: f.name, description: f.description || null, parentId: f.parentId || null, imageUrl: f.imageUrl || null, imagePublicId: f.imageUrl ? f.imagePublicId || null : null, isActive: !!f.isActive, showInNav: !!f.showInNav };
      return editing!.id ? api(`/admin/categories/${editing!.id}`, { method: 'PUT', body }) : api('/admin/categories', { method: 'POST', body });
    },
    onSuccess: () => { setEditing(null); refresh(); },
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/admin/categories/${id}`, { method: 'DELETE' }), onSuccess: () => { setMsg(''); refresh(); }, onError: (e) => setMsg(errorMessage(e)) });
  const reorder = useMutation({ mutationFn: (ids: string[]) => api('/admin/categories/reorder', { method: 'PUT', body: { ids } }), onSuccess: refresh, onError: (e) => setMsg(errorMessage(e)) });

  // Show each main category followed by its sub-categories
  const ordered = (() => {
    const all = data ?? [];
    const mains = all.filter((c) => !c.parentId);
    return mains.flatMap((m) => [m, ...all.filter((c) => c.parentId === m.id)]);
  })();
  const move = (c: Cat, d: -1 | 1) => {
    const group = ordered.filter((x) => x.parentId === c.parentId);
    const i = group.findIndex((x) => x.id === c.id);
    const j = i + d;
    if (j < 0 || j >= group.length) return;
    [group[i], group[j]] = [group[j], group[i]];
    const rest = (data ?? []).filter((x) => x.parentId !== c.parentId);
    reorder.mutate([...rest, ...group].map((x) => x.id)); // server stores the position in this list as sortOrder
  };

  return (
    <section className="mb-10">
      <div className="mb-3 flex items-center justify-between"><h2 className="font-sans text-lg font-semibold">Categories</h2>{canEdit && <Button size="sm" onClick={() => setEditing({ form: { name: '', parentId: '', description: '', imageUrl: '', isActive: true, showInNav: true } })}>Add category</Button>}</div>
      <Notice>{msg}</Notice>
      <Table head={['Name', 'Products', 'Visible', 'Order', '']} empty={isLoading ? 'Loading…' : (data?.length ?? 0) === 0 ? 'No categories yet.' : undefined}>
        {ordered.map((c) => (
          <tr key={c.id}>
            <Td className={c.parentId ? 'pl-8' : 'font-medium'}>{c.parentId ? '— ' : ''}{c.name}</Td><Td>{c._count.products}</Td><Td>{c.isActive ? 'Yes' : 'Hidden'}{c.showInNav ? '' : ' (not in menu)'}</Td>
            <Td>{canEdit && <><button aria-label="Move up" className="p-1" onClick={() => move(c, -1)}><ArrowUp className="h-4 w-4" /></button><button aria-label="Move down" className="p-1" onClick={() => move(c, 1)}><ArrowDown className="h-4 w-4" /></button></>}</Td>
            <Td className="whitespace-nowrap text-right">{canEdit && <><Button variant="ghost" size="sm" onClick={() => setEditing({ id: c.id, form: { name: c.name, parentId: c.parentId ?? '', description: c.description ?? '', imageUrl: c.imageUrl ?? '', imagePublicId: c.imagePublicId ?? '', isActive: c.isActive, showInNav: c.showInNav } })}>Edit</Button><ConfirmButton label="Delete" message={`Delete “${c.name}”?`} onConfirm={() => del.mutate(c.id)} /></>}</Td>
          </tr>
        ))}
      </Table>
      {editing && (
        <Modal title={editing.id ? 'Edit category' : 'Add category'} onClose={() => setEditing(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <FieldInputs fields={fields} form={editing.form} setForm={(f) => setEditing({ ...editing, form: f })} />
            {save.isError && <Notice>{errorMessage(save.error)}</Notice>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" disabled={save.isPending}>Save</Button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}

export default function Catalog() {
  const can = useCan();
  const w = can('catalog:write');
  return (
    <>
      <PageHeader title="Categories, brands, colors & sizes" />
      <Categories canEdit={w} />
      <CrudManager title="Brands" path="brands" listKey="brands" canEdit={w} columns={[{ label: 'Name', render: (r) => r.name }, { label: 'Products', render: (r) => r._count?.products ?? 0 }]} fields={[{ name: 'name', label: 'Brand name', type: 'text' }]} defaults={{ name: '' }} toPayload={(f) => ({ name: f.name })} deleteMessage="Delete this brand? Its products stay, without a brand." />
      <CrudManager title="Colors" path="colors" listKey="colors" canEdit={w} columns={[{ label: 'Color', render: (r) => <span className="flex items-center gap-2"><span className="inline-block h-4 w-4 border" style={{ background: r.hex }} />{r.name}</span> }, { label: 'Hex', render: (r) => r.hex }]} fields={[{ name: 'name', label: 'Color name', type: 'text' }, { name: 'hex', label: 'Color', type: 'color' }]} defaults={{ name: '', hex: '#111111' }} toPayload={(f) => ({ name: f.name, hex: f.hex })} />
      <CrudManager title="Size systems" path="size-systems" listKey="sizeSystems" canEdit={w} columns={[{ label: 'Name', render: (r) => r.name }, { label: 'Sizes (in order)', render: (r) => (r.options as string[]).join(', ') }]} fields={[{ name: 'name', label: 'Name (e.g. Clothing, Shoes)', type: 'text' }, { name: 'description', label: 'Description', type: 'text' }, { name: 'options', label: 'Sizes – one per line, in display order', type: 'lines', help: 'These are shortcuts for the product form. You can still type any custom size on a product.' }]} defaults={{ name: '', description: '', options: '' }} toForm={(r) => ({ name: r.name, description: r.description ?? '', options: (r.options as string[]).join('\n') })} toPayload={(f) => ({ name: f.name, description: f.description || null, options: String(f.options).split('\n').map((s) => s.trim()).filter(Boolean) })} />
    </>
  );
}
