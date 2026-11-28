import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { ConfirmButton, FieldInputs, Modal, Notice, Table, Td, type Field } from './kit';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

interface Props {
  title: string;
  path: string; // e.g. "brands" -> /admin/brands
  listKey: string; // key of the array in the JSON response
  columns: { label: string; render: (r: Row) => ReactNode }[];
  fields: Field[];
  defaults: Row;
  toForm?: (r: Row) => Row;
  toPayload: (f: Row) => unknown;
  canEdit: boolean;
  deleteMessage?: string;
}

export function CrudManager({ title, path, listKey, columns, fields, defaults, toForm, toPayload, canEdit, deleteMessage }: Props) {
  const qc = useQueryClient();
  const key = ['admin', path];
  const { data, isLoading, isError } = useQuery({ queryKey: key, queryFn: () => api<Record<string, Row[]>>(`/admin/${path}`).then((r) => r[listKey]) });
  const [editing, setEditing] = useState<{ id?: string; form: Row } | null>(null);
  const [msg, setMsg] = useState('');

  const save = useMutation({
    mutationFn: () => api(`/admin/${path}${editing?.id ? '/' + editing.id : ''}`, { method: editing?.id ? 'PUT' : 'POST', body: toPayload(editing!.form) }),
    onSuccess: () => { setEditing(null); setMsg(''); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['admin-lookups'] }); },
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`/admin/${path}/${id}`, { method: 'DELETE' }),
    onSuccess: () => { setMsg(''); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['admin-lookups'] }); },
    onError: (e) => setMsg(errorMessage(e)),
  });

  return (
    <section className="mb-10">
      <div className="mb-3 flex items-center justify-between"><h2 className="font-sans text-lg font-semibold">{title}</h2>{canEdit && <Button size="sm" onClick={() => setEditing({ form: { ...defaults } })}>Add</Button>}</div>
      <Notice>{msg}</Notice>
      {isError && <Notice>Could not load {title.toLowerCase()}.</Notice>}
      <Table head={[...columns.map((c) => c.label), ...(canEdit ? [''] : [])]} empty={!isLoading && (data?.length ?? 0) === 0 ? `No ${title.toLowerCase()} yet.` : isLoading ? 'Loading…' : undefined}>
        {data?.map((r) => (
          <tr key={r.id}>
            {columns.map((c) => <Td key={c.label}>{c.render(r)}</Td>)}
            {canEdit && <Td className="whitespace-nowrap text-right"><Button variant="ghost" size="sm" onClick={() => setEditing({ id: r.id, form: toForm ? toForm(r) : { ...r } })}>Edit</Button><ConfirmButton label="Delete" message={deleteMessage ?? 'Delete this item?'} onConfirm={() => del.mutate(r.id)} /></Td>}
          </tr>
        ))}
      </Table>
      {editing && (
        <Modal title={`${editing.id ? 'Edit' : 'Add'} – ${title}`} onClose={() => setEditing(null)}>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
            <FieldInputs fields={fields} form={editing.form} setForm={(f) => setEditing({ ...editing, form: f })} />
            {save.isError && <Notice>{errorMessage(save.error)}</Notice>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}
