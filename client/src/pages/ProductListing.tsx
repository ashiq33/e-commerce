import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Pagination } from '@/components/Pagination';
import { ProductGrid } from '@/components/ProductCard';
import { Button, Input, Label, Select } from '@/components/ui';
import { useCategories, useProducts, useSettings } from '@/hooks/queries';
import { useSeo } from '@/lib/seo';
import { cn } from '@/lib/utils';

type Mode = 'all' | 'category' | 'search' | 'new' | 'offers';

export default function ProductListing({ mode }: { mode: Mode }) {
  const { slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const { data: cats } = useCategories();
  const { data: settings } = useSettings();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const q = sp.get('q') ?? '';
  const page = Number(sp.get('page') ?? 1) || 1;
  const sort = sp.get('sort') ?? (mode === 'search' ? 'relevance' : 'newest');
  const [minPrice, setMin] = useState(sp.get('minPrice') ?? '');
  const [maxPrice, setMax] = useState(sp.get('maxPrice') ?? '');
  useEffect(() => { setMin(sp.get('minPrice') ?? ''); setMax(sp.get('maxPrice') ?? ''); }, [sp]);

  const activeCat = mode === 'category' ? slug : sp.get('category') ?? undefined;
  const catName = (() => {
    for (const c of cats ?? []) {
      if (c.slug === activeCat) return c.name;
      const sub = c.children?.find((x) => x.slug === activeCat);
      if (sub) return sub.name;
    }
    return undefined;
  })();

  const query = {
    q: mode === 'search' ? q : undefined,
    category: activeCat,
    brand: sp.get('brand') ?? undefined,
    size: sp.get('size') ?? undefined,
    color: sp.get('color') ?? undefined,
    minPrice: sp.get('minPrice') ?? undefined,
    maxPrice: sp.get('maxPrice') ?? undefined,
    isNew: mode === 'new' ? true : undefined,
    onSale: mode === 'offers' || sp.get('onSale') === 'true' ? true : undefined,
    inStock: sp.get('inStock') === 'true' ? true : undefined,
    sort,
    page,
    limit: 12,
  };
  const { data, isLoading, isFetching, isError } = useProducts(query as Record<string, string | number | boolean | undefined>, mode !== 'search' || q.length > 0);

  const title = mode === 'search' ? `Results for “${q}”` : mode === 'new' ? 'New Arrivals' : mode === 'offers' ? 'Special Offers' : mode === 'category' ? catName ?? 'Collection' : 'All Products';
  useSeo({ title: `${title} | ${settings?.storeName ?? 'Lavish Things'}`, description: `Shop ${title.toLowerCase()} at ${settings?.storeName ?? 'Lavish Things'}.`, noindex: mode === 'search' });

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (!('page' in patch)) next.delete('page');
    setSp(next);
  };

  const filters = (
    <div className="space-y-6 text-sm">
      {mode !== 'category' && (cats?.length ?? 0) > 0 && (
        <div>
          <Label>Category</Label>
          <Select value={activeCat ?? ''} onChange={(e) => update({ category: e.target.value || undefined })}>
            <option value="">All categories</option>
            {cats!.flatMap((c) => [<option key={c.id} value={c.slug}>{c.name}</option>, ...(c.children ?? []).map((s) => <option key={s.id} value={s.slug}>— {s.name}</option>)])}
          </Select>
        </div>
      )}
      {mode === 'category' && (
        <div>
          <Label>Browse</Label>
          <ul className="space-y-1">
            {cats?.filter((c) => c.slug === slug || c.children?.some((x) => x.slug === slug)).flatMap((c) => [
              <li key={c.id}><Link className={cn('hover:text-gold-dark', c.slug === slug && 'font-semibold')} to={`/category/${c.slug}`}>All {c.name}</Link></li>,
              ...(c.children ?? []).map((s) => <li key={s.id} className="pl-3"><Link className={cn('hover:text-gold-dark', s.slug === slug && 'font-semibold')} to={`/category/${s.slug}`}>{s.name}</Link></li>),
            ])}
          </ul>
        </div>
      )}
      <div>
        <Label>Price (৳)</Label>
        <div className="flex items-center gap-2">
          <Input inputMode="numeric" placeholder="Min" value={minPrice} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} onBlur={() => update({ minPrice: minPrice || undefined })} />
          <span>–</span>
          <Input inputMode="numeric" placeholder="Max" value={maxPrice} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} onBlur={() => update({ maxPrice: maxPrice || undefined })} />
        </div>
      </div>
      <div>
        <Label>Size</Label>
        <Input placeholder="e.g. M, 41, Large" defaultValue={sp.get('size') ?? ''} onKeyDown={(e) => e.key === 'Enter' && update({ size: (e.target as HTMLInputElement).value.trim() || undefined })} onBlur={(e) => update({ size: e.target.value.trim() || undefined })} />
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={sp.get('inStock') === 'true'} onChange={(e) => update({ inStock: e.target.checked ? 'true' : undefined })} /> In stock only</label>
      {mode !== 'offers' && <label className="flex items-center gap-2"><input type="checkbox" checked={sp.get('onSale') === 'true'} onChange={(e) => update({ onSale: e.target.checked ? 'true' : undefined })} /> On sale</label>}
      <Button variant="outline" size="sm" onClick={() => { setSp(mode === 'search' ? new URLSearchParams({ q }) : new URLSearchParams()); }}>Clear filters</Button>
    </div>
  );

  return (
    <div className="container-x py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold">{title}</h1>
          {data && <p className="mt-1 text-sm text-charcoal/60">{data.total} {data.total === 1 ? 'product' : 'products'}</p>}
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setFiltersOpen((v) => !v)}><SlidersHorizontal className="h-4 w-4" /> Filters</Button>
          <Select aria-label="Sort" className="w-48" value={sort} onChange={(e) => update({ sort: e.target.value })}>
            {mode === 'search' && <option value="relevance">Most relevant</option>}
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </Select>
        </div>
      </div>

      <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
        <aside className={cn('lg:block', filtersOpen ? 'block' : 'hidden')}>{filters}</aside>
        <div className={cn(isFetching && !isLoading && 'opacity-60 transition-opacity')}>
          {isError ? (
            <p className="py-12 text-center text-red-700">We couldn’t load products. Please try again.</p>
          ) : mode === 'search' && !q ? (
            <p className="py-12 text-center text-charcoal/60">Type something in the search box to find products.</p>
          ) : (
            <>
              <ProductGrid items={data?.items} loading={isLoading} empty={mode === 'search' ? `No products matched “${q}”. Check the spelling or try a broader word like “shoes”.` : 'No products match these filters.'} />
              <Pagination page={data?.page ?? 1} pages={data?.pages ?? 1} onChange={(p) => { update({ page: String(p) }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
