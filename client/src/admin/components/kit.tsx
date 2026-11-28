import { X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Input, Label, Select, Textarea } from '@/components/ui';
import { uploadImages, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

export const PageHeader = ({ title, children, sub }: { title: string; sub?: string; children?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="font-sans text-2xl font-semibold">{title}</h1>{sub && <p className="text-sm text-charcoal/60">{sub}</p>}</div>
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </div>
);

export const Card = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn('border border-charcoal/10 bg-white p-4 sm:p-5', className)}>{children}</div>;

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-charcoal/50 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={cn('my-8 w-full bg-ivory p-6 shadow-xl', wide ? 'max-w-3xl' : 'max-w-lg')}>
        <div className="mb-4 flex items-center justify-between"><h2 className="font-sans text-lg font-semibold">{title}</h2><button onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

export const Notice = ({ kind = 'error', children }: { kind?: 'error' | 'success'; children: ReactNode }) =>
  children ? <p role={kind === 'error' ? 'alert' : 'status'} className={cn('mb-3 border px-3 py-2 text-sm', kind === 'error' ? 'border-red-300 bg-red-50 text-red-800' : 'border-green-300 bg-green-50 text-green-800')}>{children}</p> : null;

export const Table = ({ head, children, empty }: { head: string[]; children: ReactNode; empty?: string }) => (
  <div className="overflow-x-auto border border-charcoal/10 bg-white">
    <table className="w-full min-w-[640px] text-left text-sm">
      <thead className="bg-beige/60 text-xs uppercase tracking-wider text-charcoal/70"><tr>{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-charcoal/10">{children}</tbody>
    </table>
    {empty && <p className="p-6 text-center text-sm text-charcoal/60">{empty}</p>}
  </div>
);
export const Td = ({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) => <td className={cn('px-3 py-2 align-middle', className)} {...p} />;

export const StatusPill = ({ status }: { status: string }) => {
  const color: Record<string, string> = { PENDING: 'bg-yellow-100 text-yellow-900', CONFIRMED: 'bg-blue-100 text-blue-900', PROCESSING: 'bg-indigo-100 text-indigo-900', SHIPPED: 'bg-purple-100 text-purple-900', DELIVERED: 'bg-green-100 text-green-900', CANCELLED: 'bg-red-100 text-red-900', RETURNED: 'bg-orange-100 text-orange-900', PAID: 'bg-green-100 text-green-900', UNPAID: 'bg-yellow-100 text-yellow-900', FAILED: 'bg-red-100 text-red-900', REFUNDED: 'bg-orange-100 text-orange-900', ACTIVE: 'bg-green-100 text-green-900', DRAFT: 'bg-gray-200 text-gray-800', ARCHIVED: 'bg-gray-300 text-gray-700' };
  return <span className={cn('inline-block px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide', color[status] ?? 'bg-gray-100')}>{status}</span>;
};

export function ImageUploader({ onUploaded, multiple = true, folder = 'products', label = 'Upload images' }: { onUploaded: (imgs: { url: string; publicId: string }[]) => void; multiple?: boolean; folder?: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <div>
      <label className={cn('inline-flex h-10 cursor-pointer items-center border border-charcoal px-4 text-sm hover:bg-charcoal hover:text-ivory', busy && 'pointer-events-none opacity-50')}>
        {busy ? 'Uploading…' : label}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple={multiple} className="sr-only" onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (!files.length) return;
          setBusy(true); setErr('');
          try { onUploaded(await uploadImages(files, folder)); } catch (x) { setErr(errorMessage(x)); } finally { setBusy(false); }
        }} />
      </label>
      {err && <p role="alert" className="mt-1 text-xs text-red-700">{err}</p>}
    </div>
  );
}

// ---------- generic add / edit / delete table for simple resources ----------
export interface Field {
  name: string;
  label: string;
  type: 'text' | 'number' | 'checkbox' | 'select' | 'color' | 'datetime' | 'lines' | 'textarea' | 'image';
  options?: { value: string; label: string }[];
  help?: string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export function FieldInputs({ fields, form, setForm }: { fields: Field[]; form: Row; setForm: (f: Row) => void }) {
  const set = (k: string, v: unknown) => setForm({ ...form, [k]: v });
  return (
    <div className="grid gap-4">
      {fields.map((f) => (
        <div key={f.name}>
          {f.type === 'checkbox' ? (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form[f.name]} onChange={(e) => set(f.name, e.target.checked)} /> {f.label}</label>
          ) : (
            <>
              <Label htmlFor={f.name}>{f.label}</Label>
              {f.type === 'select' ? <Select id={f.name} value={form[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
                : f.type === 'textarea' || f.type === 'lines' ? <Textarea id={f.name} value={form[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} />
                : f.type === 'color' ? <input id={f.name} type="color" value={form[f.name] || '#111111'} onChange={(e) => set(f.name, e.target.value)} className="h-10 w-20 border border-charcoal/30" />
                : f.type === 'image' ? (
                  <div className="flex items-center gap-3">
                    {form[f.name] && <img src={form[f.name]} alt="" className="h-16 w-16 object-cover" />}
                    <ImageUploader multiple={false} folder="content" label={form[f.name] ? 'Replace image' : 'Upload image'} onUploaded={(i) => setForm({ ...form, [f.name]: i[0].url, imagePublicId: i[0].publicId })} />
                    {form[f.name] && <button type="button" className="text-xs underline" onClick={() => setForm({ ...form, [f.name]: '', imagePublicId: '' })}>Remove</button>}
                  </div>
                ) : <Input id={f.name} type={f.type === 'number' ? 'number' : f.type === 'datetime' ? 'datetime-local' : 'text'} value={form[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} />}
              {f.help && <p className="mt-1 text-xs text-charcoal/50">{f.help}</p>}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export const toLocalInput = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
export const fromLocalInput = (v?: string) => (v ? new Date(v).toISOString() : null);

export function ConfirmButton({ label, message, onConfirm, className }: { label: string; message: string; onConfirm: () => void; className?: string }) {
  return <Button variant="ghost" size="sm" className={cn('text-red-700', className)} onClick={() => window.confirm(message) && onConfirm()}>{label}</Button>;
}
