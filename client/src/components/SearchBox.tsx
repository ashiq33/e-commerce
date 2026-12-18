import { useQuery } from '@tanstack/react-query';
import { Clock, Search, TrendingUp, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDebounce } from '@/hooks/useDebounce';
import { useRecentSearches } from '@/hooks/useRecent';
import { useTypewriter } from '@/hooks/useTypewriter';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { CardProduct } from '@/types';
import { Img } from './Img';
import { PriceTag } from './PriceTag';

const DEFAULT_HINTS = [
  'Search products, brands, SKU…',
  'Search "Shirts"…',
  'Search "Handbags"…',
  'Search "Sneakers"…',
  'Search "Evening Clutch"…',
];

export function SearchBox({ className, onDone }: { className?: string; onDone?: () => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = useDebounce(text.trim(), 250);
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const { recent, addRecent, clearRecent } = useRecentSearches();

  const { data: brands } = useQuery({
    queryKey: ['brands'],
    queryFn: () => api<{ brands: { id: string; name: string }[] }>('/brands').then((r) => r.brands),
    staleTime: 10 * 60_000,
  });

  const searchHints = useMemo(() => {
    const brandHints = (brands ?? []).slice(0, 8).map((b) => `Search "${b.name}"…`);
    return brandHints.length ? ['Search products, brands, SKU…', ...brandHints, ...DEFAULT_HINTS.slice(1)] : DEFAULT_HINTS;
  }, [brands]);

  const placeholder = useTypewriter(searchHints, { active: !text });

  const suggest = useQuery({
    queryKey: ['suggest', q],
    queryFn: () => api<{ items: CardProduct[] }>('/search/suggest', { query: { q } }).then((r) => r.items),
    enabled: q.length >= 2,
    staleTime: 60_000,
  });
  const popular = useQuery({ queryKey: ['popular-searches'], queryFn: () => api<{ terms: string[] }>('/search/popular').then((r) => r.terms), enabled: open && text.length < 2, staleTime: 5 * 60_000 });

  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  useEffect(() => setActive(-1), [q]);

  const items = suggest.data ?? [];
  const goSearch = (term: string) => {
    if (!term.trim()) return;
    addRecent(term);
    setOpen(false);
    setText('');
    nav(`/search?q=${encodeURIComponent(term.trim())}`);
    onDone?.();
  };
  const goProduct = (p: CardProduct) => {
    addRecent(text || p.name);
    setOpen(false);
    setText('');
    nav(`/product/${p.slug}`);
    onDone?.();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
    else if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'Enter') { e.preventDefault(); active >= 0 && items[active] ? goProduct(items[active]) : goSearch(text); }
  };

  const showPanel = open && (text.trim().length >= 2 || recent.length > 0 || (popular.data?.length ?? 0) > 0);

  return (
    <div ref={box} className={cn('relative', className)} role="search">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal/50" />
      <input
        value={text}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        placeholder={placeholder || 'Search products, brands, SKU…'}
        aria-label="Search products"
        aria-autocomplete="list"
        aria-expanded={showPanel}
        className="h-10 w-full border border-charcoal/20 bg-white pl-9 pr-8 text-sm focus-visible:border-gold"
      />
      {text && (
        <button type="button" aria-label="Clear search" onClick={() => { setText(''); setOpen(true); }} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-charcoal/50 hover:text-charcoal">
          <X className="h-4 w-4" />
        </button>
      )}

      {showPanel && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[70vh] overflow-auto border border-charcoal/10 bg-white shadow-xl sm:min-w-[420px]">
          {text.trim().length >= 2 ? (
            <>
              {suggest.isFetching && items.length === 0 && <p className="p-4 text-sm text-charcoal/60">Searching…</p>}
              {!suggest.isFetching && items.length === 0 && <p className="p-4 text-sm text-charcoal/60">No matches for “{text}”. Try a different spelling or browse categories.</p>}
              <ul role="listbox">
                {items.map((p, i) => (
                  <li key={p.id} role="option" aria-selected={i === active}>
                    <button type="button" onClick={() => goProduct(p)} onMouseEnter={() => setActive(i)} className={cn('flex w-full items-center gap-3 p-3 text-left', i === active && 'bg-beige')}>
                      <div className="h-14 w-11 shrink-0 overflow-hidden bg-beige"><Img src={p.image} alt="" width={90} /></div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{p.name}</p>
                        <p className="truncate text-xs text-charcoal/60">{[p.brand, p.category?.name].filter(Boolean).join(' · ')}</p>
                        {p.sizes.length > 0 && <p className="truncate text-[11px] text-charcoal/50">Sizes: {p.sizes.filter((s) => s.inStock).map((s) => s.label).join(', ') || 'sold out'}</p>}
                      </div>
                      <div className="text-right">
                        <PriceTag price={p.price} regularPrice={p.regularPrice} className="text-sm" />
                        {p.relevance !== undefined && <p className="text-[10px] text-charcoal/40" title="Search match">{Math.round(p.relevance * 100)}% match</p>}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
              {items.length > 0 && (
                <button type="button" onClick={() => goSearch(text)} className="w-full border-t border-charcoal/10 p-3 text-center text-sm underline-offset-4 hover:underline">
                  See all results for “{text}”
                </button>
              )}
            </>
          ) : (
            <div className="space-y-4 p-4">
              {recent.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs uppercase tracking-widest text-charcoal/50">
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Recent</span>
                    <button type="button" onClick={clearRecent} className="normal-case underline">Clear</button>
                  </div>
                  <div className="flex flex-wrap gap-2">{recent.map((t) => <button key={t} type="button" onClick={() => goSearch(t)} className="border border-charcoal/20 px-3 py-1 text-sm hover:bg-beige">{t}</button>)}</div>
                </div>
              )}
              {(popular.data?.length ?? 0) > 0 && (
                <div>
                  <p className="mb-2 flex items-center gap-1 text-xs uppercase tracking-widest text-charcoal/50"><TrendingUp className="h-3 w-3" /> Popular</p>
                  <div className="flex flex-wrap gap-2">{popular.data!.map((t) => <button key={t} type="button" onClick={() => goSearch(t)} className="border border-charcoal/20 px-3 py-1 text-sm hover:bg-beige">{t}</button>)}</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
