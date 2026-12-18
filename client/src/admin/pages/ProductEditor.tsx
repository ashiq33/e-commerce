import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Img } from '@/components/Img';
import { Button, Input, Label, Select, Textarea } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { Card, ImageUploader, Notice, PageHeader } from '../components/kit';
import { useLookups } from '../lookups';

interface VariantRow { key: string; id?: string; sizeLabel: string; colorId: string; price: string; stock: string; isActive: boolean }
interface ImageRow { key: string; id?: string; url: string; publicId: string; alt: string; colorId: string; isNew?: boolean }
interface ServerProduct {
  id: string; name: string; slug: string; sku: string; categoryId?: string; description: string; shortDescription: string; regularPrice: string; salePrice: string | null; status: string; isFeatured: boolean; isNewArrival: boolean; isPreOrder: boolean; weightGrams: number | null; tags: string[]; seoTitle: string | null; seoDescription: string | null;
  brand: { id: string } | null; category: { id: string };
  images: { id: string; url: string; publicId: string; alt: string | null; colorId: string | null }[];
  variants: { id: string; sizeLabel: string | null; color: { id: string } | null; priceOverride: string | null; stock: number; isActive: boolean }[];
}

let n = 0;
const uid = () => `k${++n}`;
const blankVariant = (): VariantRow => ({ key: uid(), sizeLabel: '', colorId: '', price: '', stock: '0', isActive: true });

export default function ProductEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: lk } = useLookups();
  const existing = useQuery({ queryKey: ['admin', 'product', id], queryFn: () => api<{ product: ServerProduct }>(`/admin/products/${id}`).then((r) => r.product), enabled: !!id });

  const [f, setF] = useState({ name: '', slug: '', sku: '', categoryId: '', brandId: '', shortDescription: '', description: '', regularPrice: '', salePrice: '', status: 'DRAFT', isFeatured: false, isNewArrival: false, isPreOrder: false, weightGrams: '', tags: '', seoTitle: '', seoDescription: '' });
  const [variants, setVariants] = useState<VariantRow[]>([{ ...blankVariant() }]);
  const [images, setImages] = useState<ImageRow[]>([]);
  const [preset, setPreset] = useState('');
  const [genColors, setGenColors] = useState<string[]>([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    const p = existing.data;
    if (!p) return;
    setF({ name: p.name, slug: p.slug, sku: p.sku, categoryId: p.category.id, brandId: p.brand?.id ?? '', shortDescription: p.shortDescription, description: p.description, regularPrice: p.regularPrice, salePrice: p.salePrice ?? '', status: p.status, isFeatured: p.isFeatured, isNewArrival: p.isNewArrival, isPreOrder: p.isPreOrder, weightGrams: p.weightGrams?.toString() ?? '', tags: p.tags.join(', '), seoTitle: p.seoTitle ?? '', seoDescription: p.seoDescription ?? '' });
    setVariants(p.variants.map((v) => ({ key: uid(), id: v.id, sizeLabel: v.sizeLabel ?? '', colorId: v.color?.id ?? '', price: v.priceOverride ?? '', stock: String(v.stock), isActive: v.isActive })));
    setImages(p.images.map((i) => ({ key: uid(), id: i.id, url: i.url, publicId: i.publicId, alt: i.alt ?? '', colorId: i.colorId ?? '' })));
  }, [existing.data]);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const setVar = (key: string, patch: Partial<VariantRow>) => setVariants((vs) => vs.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  const move = <T,>(arr: T[], i: number, d: number): T[] => { const j = i + d; if (j < 0 || j >= arr.length) return arr; const c = [...arr]; [c[i], c[j]] = [c[j], c[i]]; return c; };

  const generate = () => {
    const sys = lk?.sizeSystems.find((s) => s.id === preset);
    if (!sys) return;
    const colorList = genColors.length ? genColors : [''];
    const have = new Set(variants.map((v) => `${v.sizeLabel.toLowerCase()}|${v.colorId}`));
    const add: VariantRow[] = [];
    for (const c of colorList) for (const label of sys.options) if (!have.has(`${label.toLowerCase()}|${c}`)) add.push({ ...blankVariant(), sizeLabel: label, colorId: c });
    const base = variants.length === 1 && !variants[0].sizeLabel && !variants[0].colorId && !variants[0].id && variants[0].stock === '0' ? [] : variants;
    setVariants([...base, ...add]);
  };

  const removeImage = async (img: ImageRow) => {
    setImages((p) => p.filter((x) => x.key !== img.key));
    if (img.isNew) await api('/admin/uploads', { method: 'DELETE', body: { publicId: img.publicId } }).catch(() => undefined);
  };

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        name: f.name.trim(), slug: f.slug.trim() || undefined, sku: f.sku.trim() || undefined, categoryId: f.categoryId, brandId: f.brandId || null,
        shortDescription: f.shortDescription, description: f.description, regularPrice: f.regularPrice, salePrice: f.salePrice === '' ? null : f.salePrice,
        status: f.status, isFeatured: f.isFeatured, isNewArrival: f.isNewArrival, isPreOrder: f.isPreOrder, weightGrams: f.weightGrams === '' ? null : Number(f.weightGrams),
        tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean), seoTitle: f.seoTitle || null, seoDescription: f.seoDescription || null,
        variants: variants.map((v) => ({ id: v.id, sizeLabel: v.sizeLabel.trim() || null, colorId: v.colorId || null, price: v.price === '' ? null : v.price, stock: Number(v.stock || 0), isActive: v.isActive })),
        images: images.map((i) => ({ id: i.id, url: i.url, publicId: i.publicId, alt: i.alt || null, colorId: i.colorId || null })),
      };
      return id ? api(`/admin/products/${id}`, { method: 'PUT', body: payload }) : api('/admin/products', { method: 'POST', body: payload });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'products'] }); qc.invalidateQueries({ queryKey: ['admin', 'product', id] }); qc.invalidateQueries({ queryKey: ['admin', 'inventory'] }); nav('/admin/products'); },
    onError: (e) => setErr(errorMessage(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!f.name.trim()) return setErr('Enter a product name.');
    if (!f.categoryId) return setErr('Choose a category.');
    if (f.regularPrice === '' || Number.isNaN(Number(f.regularPrice))) return setErr('Enter the regular price in Taka.');
    if (variants.some((v) => v.stock !== '' && (!Number.isInteger(Number(v.stock)) || Number(v.stock) < 0))) return setErr('Stock must be a whole number, 0 or more.');
    save.mutate();
  };

  if (id && existing.isLoading) return <p>Loading…</p>;
  if (id && existing.isError) return <Notice>Product not found.</Notice>;

  const colorOpts = lk?.colors ?? [];
  return (
    <form onSubmit={submit} className="max-w-5xl">
      <PageHeader title={id ? 'Edit product' : 'New product'}><Link to="/admin/products" className="text-sm underline">← Products</Link><Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save product'}</Button></PageHeader>
      <Notice>{err}</Notice>

      <div className="space-y-6">
        <Card>
          <h2 className="mb-4 font-sans text-base font-semibold">Basics</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label htmlFor="name">Product name</Label><Input id="name" value={f.name} onChange={(e) => set('name', e.target.value)} required /></div>
            <div><Label htmlFor="cat">Category</Label><Select id="cat" value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}><option value="">Select…</option>{lk?.categories.filter((c) => !c.parentId).flatMap((c) => [<option key={c.id} value={c.id}>{c.name}</option>, ...(lk.categories.filter((s) => s.parentId === c.id).map((s) => <option key={s.id} value={s.id}>— {s.name}</option>))])}</Select></div>
            <div><Label htmlFor="brand">Brand</Label><Select id="brand" value={f.brandId} onChange={(e) => set('brandId', e.target.value)}><option value="">No brand</option>{lk?.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></div>
            <div><Label htmlFor="sku">SKU</Label><Input id="sku" value={f.sku} onChange={(e) => set('sku', e.target.value)} placeholder="Leave empty to generate" /></div>
            <div><Label htmlFor="slug">URL slug</Label><Input id="slug" value={f.slug} onChange={(e) => set('slug', e.target.value)} placeholder="Generated from the name" /></div>
            <div><Label htmlFor="rp">Regular price (৳)</Label><Input id="rp" inputMode="decimal" value={f.regularPrice} onChange={(e) => set('regularPrice', e.target.value)} required /></div>
            <div><Label htmlFor="sp">Discounted price (৳)</Label><Input id="sp" inputMode="decimal" value={f.salePrice} onChange={(e) => set('salePrice', e.target.value)} placeholder="Optional" /></div>
            <div className="sm:col-span-2"><Label htmlFor="short">Short description</Label><Input id="short" value={f.shortDescription} onChange={(e) => set('shortDescription', e.target.value)} /></div>
            <div className="sm:col-span-2"><Label htmlFor="desc">Description</Label><Textarea id="desc" className="min-h-[140px]" value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
            <div><Label htmlFor="tags">Tags (comma separated)</Label><Input id="tags" value={f.tags} onChange={(e) => set('tags', e.target.value)} /></div>
            <div><Label htmlFor="w">Weight (grams, optional)</Label><Input id="w" inputMode="numeric" value={f.weightGrams} onChange={(e) => set('weightGrams', e.target.value.replace(/\D/g, ''))} /></div>
            <div><Label htmlFor="status">Status</Label><Select id="status" value={f.status} onChange={(e) => set('status', e.target.value)}><option value="DRAFT">Draft (hidden)</option><option value="ACTIVE">Published</option><option value="ARCHIVED">Archived (hidden)</option></Select></div>
            <div className="flex flex-wrap items-end gap-5 pb-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={f.isFeatured} onChange={(e) => set('isFeatured', e.target.checked)} /> Featured</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={f.isNewArrival} onChange={(e) => set('isNewArrival', e.target.checked)} /> New arrival</label>
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={f.isPreOrder} onChange={(e) => set('isPreOrder', e.target.checked)} /> Pre-order (50% advance)</label>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-1 font-sans text-base font-semibold">Sizes, colors & stock</h2>
          <p className="mb-4 text-xs text-charcoal/60">Each row is one variant with its own stock. Type any size value (S, 41, Medium, One Size…) or generate rows from a preset. A product with no sizes or colors needs just one row with the stock.</p>
          <div className="mb-4 grid gap-3 border border-dashed border-charcoal/20 p-3 sm:grid-cols-[200px_1fr_auto]">
            <div><Label htmlFor="preset">Size preset</Label><Select id="preset" value={preset} onChange={(e) => setPreset(e.target.value)}><option value="">Choose…</option>{lk?.sizeSystems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>
            <div><Label>Colors (optional)</Label><div className="flex flex-wrap gap-3 text-sm">{colorOpts.map((c) => <label key={c.id} className="flex items-center gap-1"><input type="checkbox" checked={genColors.includes(c.id)} onChange={(e) => setGenColors((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} /><span className="inline-block h-3 w-3 border" style={{ background: c.hex }} /> {c.name}</label>)}{colorOpts.length === 0 && <span className="text-xs text-charcoal/50">Add colors under Categories & sizes.</span>}</div></div>
            <div className="flex items-end"><Button variant="outline" disabled={!preset} onClick={generate}>Generate rows</Button></div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs uppercase text-charcoal/60"><tr><th className="pb-1">Size</th><th>Color</th><th>Price override (৳)</th><th>Stock</th><th>Active</th><th /></tr></thead>
              <tbody>
                {variants.map((v, i) => (
                  <tr key={v.key} className="border-t border-charcoal/10">
                    <td className="py-1 pr-2"><Input aria-label="Size" value={v.sizeLabel} onChange={(e) => setVar(v.key, { sizeLabel: e.target.value })} placeholder="none" className="h-9" /></td>
                    <td className="pr-2"><Select aria-label="Color" value={v.colorId} onChange={(e) => setVar(v.key, { colorId: e.target.value })} className="h-9"><option value="">none</option>{colorOpts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></td>
                    <td className="pr-2"><Input aria-label="Price override" inputMode="decimal" value={v.price} onChange={(e) => setVar(v.key, { price: e.target.value })} placeholder="same as product" className="h-9" /></td>
                    <td className="pr-2"><Input aria-label="Stock" type="number" min={0} value={v.stock} onChange={(e) => setVar(v.key, { stock: e.target.value })} className="h-9 w-24" /></td>
                    <td><input type="checkbox" aria-label="Active" checked={v.isActive} onChange={(e) => setVar(v.key, { isActive: e.target.checked })} /></td>
                    <td className="whitespace-nowrap text-right"><button type="button" aria-label="Move up" className="p-1" onClick={() => setVariants((a) => move(a, i, -1))}><ArrowUp className="h-4 w-4" /></button><button type="button" aria-label="Move down" className="p-1" onClick={() => setVariants((a) => move(a, i, 1))}><ArrowDown className="h-4 w-4" /></button><button type="button" aria-label="Remove variant" className="p-1 text-red-700" onClick={() => setVariants((a) => (a.length > 1 ? a.filter((x) => x.key !== v.key) : a))}><Trash2 className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setVariants((a) => [...a, blankVariant()])}>Add variant row</Button>
          {id && <p className="mt-2 text-xs text-charcoal/50">Changing a stock number here is recorded in the stock history as an adjustment.</p>}
        </Card>

        <Card>
          <h2 className="mb-4 font-sans text-base font-semibold">Images</h2>
          <ImageUploader onUploaded={(u) => setImages((p) => [...p, ...u.map((x) => ({ key: uid(), url: x.url, publicId: x.publicId, alt: '', colorId: '', isNew: true }))])} />
          <p className="mt-2 text-xs text-charcoal/60">The first image is the main photo. Assign an image to a color so it shows when that color is selected. Tick <strong>Size chart</strong> to show an image under Description instead of the main slider.</p>
          <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {images.map((im, i) => (
              <li key={im.key} className="space-y-1.5 border border-charcoal/10 p-2">
                <div className="aspect-[3/4] overflow-hidden bg-beige"><Img src={im.url} alt={im.alt} width={240} /></div>
                <Select aria-label="Image color" className="h-8 text-xs" value={im.colorId} onChange={(e) => setImages((p) => p.map((x) => (x.key === im.key ? { ...x, colorId: e.target.value } : x)))}><option value="">All colors</option>{colorOpts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-charcoal/80">
                  <input
                    type="checkbox"
                    checked={/\bsize\b/i.test(im.alt)}
                    onChange={(e) => setImages((p) => p.map((x) => (x.key === im.key ? { ...x, alt: e.target.checked ? 'Size chart' : '' } : x)))}
                  />
                  <span>Size chart</span>
                </label>
                <div className="flex justify-between"><span><button type="button" aria-label="Move earlier" className="p-1" onClick={() => setImages((a) => move(a, i, -1))}><ArrowUp className="h-4 w-4" /></button><button type="button" aria-label="Move later" className="p-1" onClick={() => setImages((a) => move(a, i, 1))}><ArrowDown className="h-4 w-4" /></button></span><button type="button" aria-label="Remove image" className="p-1 text-red-700" onClick={() => removeImage(im)}><Trash2 className="h-4 w-4" /></button></div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-4 font-sans text-base font-semibold">Search engine listing</h2>
          <div className="grid gap-4"><div><Label htmlFor="st">SEO title</Label><Input id="st" value={f.seoTitle} onChange={(e) => set('seoTitle', e.target.value)} /></div><div><Label htmlFor="sd">SEO description</Label><Textarea id="sd" value={f.seoDescription} onChange={(e) => set('seoDescription', e.target.value)} /></div></div>
        </Card>
      </div>
      <div className="mt-6 flex justify-end gap-2"><Link to="/admin/products" className="inline-flex h-11 items-center border border-charcoal px-6 text-sm">Cancel</Link><Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save product'}</Button></div>
    </form>
  );
}
