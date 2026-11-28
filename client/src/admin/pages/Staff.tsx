import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Input, Label, Select } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { api, errorMessage } from '@/lib/api';
import { Modal, Notice, PageHeader, StatusPill, Table, Td } from '../components/kit';

interface U { id: string; name: string; email: string; isActive: boolean; role: { name: string; label: string } }
const ROLES = [['SUPER_ADMIN', 'Super Admin'], ['ADMIN', 'Admin'], ['ORDER_MANAGER', 'Order Manager'], ['INVENTORY_MANAGER', 'Inventory Manager']];

export default function Staff() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'staff'], queryFn: () => api<{ users: U[] }>('/admin/users').then((r) => r.users) });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'ORDER_MANAGER' });
  const [msg, setMsg] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'staff'] });
  const create = useMutation({ mutationFn: () => api('/admin/users', { method: 'POST', body: form }), onSuccess: () => { setOpen(false); setForm({ name: '', email: '', password: '', role: 'ORDER_MANAGER' }); refresh(); } });
  const patch = useMutation({ mutationFn: (v: { id: string; body: Record<string, unknown> }) => api(`/admin/users/${v.id}`, { method: 'PATCH', body: v.body }), onSuccess: () => { setMsg(''); refresh(); }, onError: (e) => setMsg(errorMessage(e)) });

  return (
    <>
      <PageHeader title="Staff accounts" sub="Super Admin only. Roles decide which sections each person can open."><Button onClick={() => setOpen(true)}>Add staff member</Button></PageHeader>
      <Notice>{msg}</Notice>
      <Table head={['Name', 'Email', 'Role', 'Status', '']} empty={isLoading ? 'Loading…' : undefined}>
        {data?.map((u) => (
          <tr key={u.id}>
            <Td>{u.name}{u.id === user?.id && <span className="ml-2 text-xs text-charcoal/50">(you)</span>}</Td><Td>{u.email}</Td>
            <Td><Select aria-label={`Role of ${u.name}`} className="h-9 w-48" value={u.role.name} disabled={u.id === user?.id} onChange={(e) => patch.mutate({ id: u.id, body: { role: e.target.value } })}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Td>
            <Td><StatusPill status={u.isActive ? 'ACTIVE' : 'ARCHIVED'} /></Td>
            <Td className="whitespace-nowrap text-right">
              <Button size="sm" variant="ghost" onClick={() => { const p = window.prompt(`New password for ${u.name} (min 8 characters, letters and numbers):`); if (p) patch.mutate({ id: u.id, body: { password: p } }); }}>Reset password</Button>
              {u.id !== user?.id && <Button size="sm" variant="ghost" onClick={() => patch.mutate({ id: u.id, body: { isActive: !u.isActive } })}>{u.isActive ? 'Disable' : 'Enable'}</Button>}
            </Td>
          </tr>
        ))}
      </Table>
      {open && (
        <Modal title="Add staff member" onClose={() => setOpen(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <div><Label htmlFor="n">Name</Label><Input id="n" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><Label htmlFor="e">Email</Label><Input id="e" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
            <div><Label htmlFor="p">Temporary password</Label><Input id="p" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /><p className="mt-1 text-xs text-charcoal/50">Min 8 characters with letters and numbers. Share it securely.</p></div>
            <div><Label htmlFor="r">Role</Label><Select id="r" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
            {create.isError && <Notice>{errorMessage(create.error)}</Notice>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={create.isPending}>Create</Button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
