import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Input, Label, Textarea } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { Card, ImageUploader, Notice, PageHeader } from '../components/kit';

type S = Record<string, string | boolean | null>;
const TEXT = ['storeName', 'tagline', 'email', 'phone', 'whatsapp', 'address', 'bkashNumber', 'nagadNumber', 'rocketNumber', 'bankDetails', 'cardInstructions', 'facebookUrl', 'instagramUrl', 'youtubeUrl', 'tiktokUrl', 'announcementText', 'deliveryChargeDhaka', 'deliveryChargeOutside', 'freeDeliveryThreshold', 'lowStockThreshold', 'seoTitle', 'seoDescription', 'ogImageUrl', 'gaMeasurementId', 'fbPixelId'];

export default function Settings() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api<{ settings: S }>('/admin/settings').then((r) => r.settings) });
  const [f, setF] = useState<S>({});
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  useEffect(() => { if (data) setF(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v ?? '']))); }, [data]);
  const set = (k: string, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  const str = (k: string) => String(f[k] ?? '');

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        announcementActive: !!f.announcementActive,
        cardPaymentEnabled: !!f.cardPaymentEnabled,
        logoUrl: str('logoUrl') || null,
        logoPublicId: str('logoPublicId') || null,
        faviconUrl: str('faviconUrl') || null,
      };
      for (const k of TEXT) body[k] = k === 'lowStockThreshold' ? Number(f[k]) : str(k);
      return api('/admin/settings', { method: 'PUT', body });
    },
    onSuccess: () => { setMsg({ kind: 'success', text: 'Settings saved.' }); qc.invalidateQueries({ queryKey: ['admin', 'settings'] }); qc.invalidateQueries({ queryKey: ['settings'] }); qc.invalidateQueries({ queryKey: ['checkout-config'] }); },
    onError: (e) => setMsg({ kind: 'error', text: errorMessage(e) }),
  });

  const T = ({ k, label, type = 'text', help }: { k: string; label: string; type?: string; help?: string }) => (
    <div><Label htmlFor={k}>{label}</Label><Input id={k} type={type} value={str(k)} onChange={(e) => set(k, e.target.value)} />{help && <p className="mt-1 text-xs text-charcoal/50">{help}</p>}</div>
  );
  if (!data) return <p>Loading...</p>;

  return (
    <form noValidate className="max-w-4xl space-y-6" onSubmit={(e) => { e.preventDefault(); setMsg(null); save.mutate(); }}>
      <PageHeader title="Store settings"><Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving...' : 'Save settings'}</Button></PageHeader>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <Card>
        <h2 className="mb-4 font-sans text-base font-semibold">Store</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {T({ k: 'storeName', label: 'Store name' })}{T({ k: 'tagline', label: 'Tagline' })}{T({ k: 'email', label: 'Email', type: 'email' })}{T({ k: 'phone', label: 'Phone' })}{T({ k: 'whatsapp', label: 'WhatsApp' })}
          <div className="sm:col-span-2"><Label htmlFor="address">Store address</Label><Textarea id="address" value={str('address')} onChange={(e) => set('address', e.target.value)} /></div>
          <div><Label>Logo</Label><div className="flex items-center gap-3">{str('logoUrl') && <img src={str('logoUrl')} alt="" className="h-10" />}<ImageUploader multiple={false} onUploaded={(i) => { set('logoUrl', i[0].url); set('logoPublicId', i[0].publicId); }} />{str('logoUrl') && <button type="button" className="text-xs underline" onClick={() => { set('logoUrl', ''); set('logoPublicId', ''); }}>Remove</button>}</div></div>
          <div><Label>Favicon</Label><div className="flex items-center gap-3">{str('faviconUrl') && <img src={str('faviconUrl')} alt="" className="h-8 w-8" />}<ImageUploader multiple={false} onUploaded={(i) => set('faviconUrl', i[0].url)} /></div></div>
        </div>
      </Card>
      <Card>
        <h2 className="mb-4 font-sans text-base font-semibold">Social media</h2>
        <div className="grid gap-4 sm:grid-cols-2">{T({ k: 'facebookUrl', label: 'Facebook page URL' })}{T({ k: 'instagramUrl', label: 'Instagram URL' })}{T({ k: 'youtubeUrl', label: 'YouTube URL' })}{T({ k: 'tiktokUrl', label: 'TikTok URL' })}</div>
      </Card>
      <Card>
        <h2 className="mb-4 font-sans text-base font-semibold">Announcement bar</h2>
        <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.announcementActive} onChange={(e) => set('announcementActive', e.target.checked)} /> Show announcement bar</label>
        {T({ k: 'announcementText', label: 'Announcement text' })}
      </Card>
      <Card>
        <h2 className="mb-4 font-sans text-base font-semibold">Delivery, payments & stock</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {T({ k: 'deliveryChargeDhaka', label: 'Delivery charge inside Chittagong (৳)' })}{T({ k: 'deliveryChargeOutside', label: 'Delivery charge outside Chittagong (৳)' })}
          {T({ k: 'bkashNumber', label: 'bKash Number', help: 'Shown at checkout when using manual bKash TrxID.' })}
          {T({ k: 'nagadNumber', label: 'Nagad Number', help: 'Shown at checkout for Nagad payments.' })}
          {T({ k: 'rocketNumber', label: 'Rocket Number', help: 'Shown at checkout for Rocket payments.' })}
          {T({ k: 'freeDeliveryThreshold', label: 'Free delivery threshold (৳)', help: 'Orders at or above this amount (after discount) get free delivery. 0 turns it off.' })}
          {T({ k: 'lowStockThreshold', label: 'Low-stock alert at or below', type: 'number' })}
          <div className="sm:col-span-2">
            <Label htmlFor="bankDetails">Bank Transfer Details</Label>
            <Textarea id="bankDetails" placeholder="Bank name, Account name, Account number, Branch / Routing no." value={str('bankDetails')} onChange={(e) => set('bankDetails', e.target.value)} />
          </div>
          <div className="sm:col-span-2 space-y-2 border-t border-charcoal/10 pt-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={!!f.cardPaymentEnabled} onChange={(e) => set('cardPaymentEnabled', e.target.checked)} />
              Enable Visa / Mastercard payment option
            </label>
            <Label htmlFor="cardInstructions">Visa / Mastercard payment instructions</Label>
            <Textarea id="cardInstructions" placeholder="e.g. Payment link or card instructions shown at checkout" value={str('cardInstructions')} onChange={(e) => set('cardInstructions', e.target.value)} />
          </div>
        </div>
        <p className="mt-3 text-xs text-charcoal/50">All prices are shown in Bangladeshi Taka (৳).</p>
      </Card>
      <Card>
        <h2 className="mb-4 font-sans text-base font-semibold">SEO & tracking</h2>
        <div className="grid gap-4">{T({ k: 'seoTitle', label: 'Home page title' })}<div><Label htmlFor="sd">Home page description</Label><Textarea id="sd" value={str('seoDescription')} onChange={(e) => set('seoDescription', e.target.value)} /></div>{T({ k: 'ogImageUrl', label: 'Social sharing image URL' })}<div className="grid gap-4 sm:grid-cols-2">{T({ k: 'gaMeasurementId', label: 'Google Analytics ID', help: 'Looks like G-XXXXXXXXXX' })}{T({ k: 'fbPixelId', label: 'Facebook Pixel ID', help: 'Numbers only' })}</div></div>
      </Card>
    </form>
  );
}
