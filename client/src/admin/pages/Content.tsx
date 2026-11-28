import { useCan } from '../AdminApp';
import { CrudManager } from '../components/CrudManager';
import { fromLocalInput, PageHeader, StatusPill, toLocalInput } from '../components/kit';
import { formatBDT } from '@/lib/format';

export default function Content() {
  const w = useCan()('settings:write');
  return (
    <>
      <PageHeader title="Banners, navigation & coupons" />
      <CrudManager title="Homepage banners" path="banners" listKey="banners" canEdit={w}
        columns={[{ label: 'Title', render: (r) => r.title }, { label: 'Placement', render: (r) => r.placement }, { label: 'Link', render: (r) => r.linkUrl ?? '—' }, { label: 'Active', render: (r) => (r.isActive ? 'Yes' : 'No') }]}
        fields={[{ name: 'title', label: 'Title', type: 'text' }, { name: 'subtitle', label: 'Subtitle', type: 'text' }, { name: 'imageUrl', label: 'Image', type: 'image' }, { name: 'linkUrl', label: 'Link (e.g. /offers)', type: 'text' }, { name: 'buttonLabel', label: 'Button label', type: 'text' }, { name: 'placement', label: 'Placement', type: 'select', options: [{ value: 'HERO', label: 'Hero (top of home page; first active one is used)' }, { value: 'PROMO', label: 'Promo tile' }] }, { name: 'sortOrder', label: 'Order (lowest first)', type: 'number' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]}
        defaults={{ title: '', subtitle: '', imageUrl: '', linkUrl: '', buttonLabel: '', placement: 'HERO', sortOrder: 0, isActive: true }}
        toForm={(r) => ({ ...r, subtitle: r.subtitle ?? '', imageUrl: r.imageUrl ?? '', imagePublicId: r.imagePublicId ?? '', linkUrl: r.linkUrl ?? '', buttonLabel: r.buttonLabel ?? '' })}
        toPayload={(f) => ({ title: f.title, subtitle: f.subtitle || null, imageUrl: f.imageUrl || null, imagePublicId: f.imageUrl ? f.imagePublicId || null : null, linkUrl: f.linkUrl || null, buttonLabel: f.buttonLabel || null, placement: f.placement, sortOrder: Number(f.sortOrder) || 0, isActive: !!f.isActive })} />

      <CrudManager title="Navigation links" path="nav-links" listKey="links" canEdit={w}
        columns={[{ label: 'Label', render: (r) => r.label }, { label: 'Link', render: (r) => r.href }, { label: 'Order', render: (r) => r.sortOrder }, { label: 'Active', render: (r) => (r.isActive ? 'Yes' : 'No') }]}
        fields={[{ name: 'label', label: 'Label', type: 'text' }, { name: 'href', label: 'Link (e.g. /offers)', type: 'text', help: 'Main categories appear in the menu automatically (Categories & sizes).' }, { name: 'sortOrder', label: 'Order (lowest first)', type: 'number' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]}
        defaults={{ label: '', href: '/', sortOrder: 0, isActive: true }}
        toPayload={(f) => ({ label: f.label, href: f.href, sortOrder: Number(f.sortOrder) || 0, isActive: !!f.isActive })} />

      <CrudManager title="Coupons" path="coupons" listKey="coupons" canEdit={w} deleteMessage="Delete this coupon? Past orders keep the code."
        columns={[{ label: 'Code', render: (r) => <strong>{r.code}</strong> }, { label: 'Discount', render: (r) => (r.type === 'PERCENT' ? `${Number(r.value)}%` : formatBDT(r.value)) }, { label: 'Min order', render: (r) => (r.minOrder ? formatBDT(r.minOrder) : '—') }, { label: 'Used', render: (r) => `${r.usedCount}${r.maxUses ? ' / ' + r.maxUses : ''}` }, { label: 'Status', render: (r) => <StatusPill status={r.isActive ? 'ACTIVE' : 'ARCHIVED'} /> }]}
        fields={[{ name: 'code', label: 'Code', type: 'text' }, { name: 'type', label: 'Type', type: 'select', options: [{ value: 'PERCENT', label: 'Percent off' }, { value: 'FIXED', label: 'Fixed amount (৳) off' }] }, { name: 'value', label: 'Value (percent, or ৳)', type: 'text' }, { name: 'minOrder', label: 'Minimum order (৳, optional)', type: 'text' }, { name: 'maxUses', label: 'Maximum uses (optional)', type: 'number' }, { name: 'startsAt', label: 'Starts (optional)', type: 'datetime' }, { name: 'expiresAt', label: 'Expires (optional)', type: 'datetime' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]}
        defaults={{ code: '', type: 'PERCENT', value: '10', minOrder: '', maxUses: '', startsAt: '', expiresAt: '', isActive: true }}
        toForm={(r) => ({ code: r.code, type: r.type, value: r.value, minOrder: r.minOrder ?? '', maxUses: r.maxUses ?? '', startsAt: toLocalInput(r.startsAt), expiresAt: toLocalInput(r.expiresAt), isActive: r.isActive })}
        toPayload={(f) => ({ code: f.code, type: f.type, value: f.value, minOrder: f.minOrder === '' ? null : f.minOrder, maxUses: f.maxUses === '' ? null : Number(f.maxUses), startsAt: fromLocalInput(f.startsAt), expiresAt: fromLocalInput(f.expiresAt), isActive: !!f.isActive })} />
    </>
  );
}
