import { useQuery } from '@tanstack/react-query';
import { Check, Minus, Plus, Star, Truck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Img } from '@/components/Img';
import { PriceTag } from '@/components/PriceTag';
import { ProductGrid } from '@/components/ProductCard';
import { Badge, Button, Skeleton } from '@/components/ui';
import { useCart } from '@/context/CartContext';
import { useSettings } from '@/hooks/queries';
import { readViewed, rememberViewed } from '@/hooks/useRecent';
import { api } from '@/lib/api';
import { cloudinaryUrl } from '@/lib/cloudinary';
import { formatBDT } from '@/lib/format';
import { useSeo } from '@/lib/seo';
import { cn } from '@/lib/utils';
import type { CardProduct, ProductDetail as Product } from '@/types';

function Zoomable({ src, alt }: { src: string | null; alt: string }) {
  const [zoom, setZoom] = useState(false);
  const [origin, setOrigin] = useState('50% 50%');
  if (!src) return <div className="aspect-[3/4] w-full"><Img src={null} alt={alt} /></div>;
  return (
    <div
      className={cn('relative aspect-[3/4] w-full overflow-hidden bg-beige', zoom ? 'cursor-zoom-out' : 'cursor-zoom-in')}
      onClick={() => setZoom((z) => !z)}
      onMouseLeave={() => setZoom(false)}
      onMouseEnter={() => window.matchMedia('(hover: hover)').matches && setZoom(true)}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
      }}
    >
      <img src={cloudinaryUrl(src, 1000)} alt={alt} className="h-full w-full object-cover transition-transform duration-200" style={{ transform: zoom ? 'scale(2.2)' : 'scale(1)', transformOrigin: origin }} />
    </div>
  );
}

export default function ProductDetail() {
  const { slug = '' } = useParams();
  const nav = useNavigate();
  const { add } = useCart();
  const { data: settings } = useSettings();

  const { data: product, isLoading, isError } = useQuery({
    queryKey: ['product', slug],
    queryFn: () => api<{ product: Product }>(`/products/${slug}`).then((r) => r.product),
  });
  const related = useQuery({ queryKey: ['related', slug], queryFn: () => api<{ items: CardProduct[] }>(`/products/${slug}/related`).then((r) => r.items), enabled: !!product });
  const reviews = useQuery({
    queryKey: ['reviews', slug],
    queryFn: () => api<{ average: number | null; count: number; reviews: { id: string; rating: number; title: string | null; body: string; author: string }[] }>(`/products/${slug}/reviews`),
    enabled: !!product,
  });

  const [colorId, setColorId] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [imgIdx, setImgIdx] = useState(0);
  const [added, setAdded] = useState(false);
  const [tab, setTab] = useState<'description' | 'specs' | 'delivery'>('description');
  const [viewed, setViewed] = useState(() => readViewed());

  useEffect(() => {
    if (!product) return;
    setSize(null); setQty(1); setImgIdx(0); setAdded(false);
    const firstAvail = product.variants.find((v) => v.available)?.color?.id ?? product.colors[0]?.id ?? null;
    setColorId(firstAvail);
    rememberViewed({ slug: product.slug, name: product.name, image: product.images[0]?.url ?? null });
    setViewed(readViewed().filter((v) => v.slug !== product.slug));
  }, [product]);

  const hasSizes = !!product?.variants.some((v) => v.sizeLabel);
  const hasColors = (product?.colors.length ?? 0) > 0;

  const sizes = useMemo(() => {
    if (!product) return [];
    const order: string[] = [];
    for (const v of product.variants) if (v.sizeLabel && !order.includes(v.sizeLabel)) order.push(v.sizeLabel);
    return order.map((label) => ({ label, variant: product.variants.find((v) => v.sizeLabel === label && (!hasColors || v.color?.id === colorId)) }));
  }, [product, colorId, hasColors]);

  const variant = useMemo(() => {
    if (!product) return undefined;
    return product.variants.find((v) => (!hasSizes || v.sizeLabel === size) && (!hasColors || v.color?.id === colorId));
  }, [product, size, colorId, hasSizes, hasColors]);

  const images = useMemo(() => {
    if (!product) return [];
    const forColor = product.images.filter((i) => i.colorId === colorId);
    return forColor.length ? forColor : product.images;
  }, [product, colorId]);
  useEffect(() => setImgIdx(0), [colorId]);

  const needsSize = hasSizes && !size;
  const price = variant?.price ?? product?.currentPrice ?? '0';
  const maxQty = product?.isPreOrder ? 20 : Math.max(1, Math.min(variant?.stock ?? 1, 20));

  useSeo({
    title: product ? product.seoTitle || `${product.name} | ${settings?.storeName ?? 'Lavish Things'}` : 'Product',
    description: product ? product.seoDescription || product.shortDescription || product.description.slice(0, 155) : undefined,
    image: product?.images[0]?.url,
    type: 'product',
    path: `/product/${slug}`,
    jsonLd: product && {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      sku: product.sku,
      description: product.shortDescription || product.description.slice(0, 300),
      image: product.images.map((i) => i.url),
      brand: product.brand ? { '@type': 'Brand', name: product.brand.name } : undefined,
      aggregateRating: reviews.data?.count ? { '@type': 'AggregateRating', ratingValue: reviews.data.average, reviewCount: reviews.data.count } : undefined,
      offers: { '@type': 'Offer', priceCurrency: 'BDT', price: product.currentPrice, availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' },
    },
  });

  if (isLoading) return <div className="container-x grid gap-10 py-10 md:grid-cols-2"><Skeleton className="aspect-[3/4]" /><div className="space-y-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-6 w-1/4" /><Skeleton className="h-40" /></div></div>;
  if (isError || !product) return <div className="container-x py-24 text-center"><h1 className="text-3xl">Product not found</h1><Link to="/products" className="mt-4 inline-block underline">Browse all products</Link></div>;

  const addToCart = (go: 'stay' | 'buy') => {
    if (!variant || !variant.available) return;
    if (go === 'buy') return nav(`/checkout?buy=${variant.id}&qty=${qty}`);
    add(variant.id, qty);
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  };

  const stockText = !variant
    ? (needsSize ? 'Select a size' : 'Unavailable')
    : product.isPreOrder
      ? 'Pre-order (50% advance via bKash)'
      : variant.stock === 0
        ? 'Out of stock'
        : variant.stock <= 5
          ? `Only ${variant.stock} left`
          : 'In stock';

  return (
    <div className="container-x py-8">
      <nav className="mb-6 text-xs text-charcoal/60" aria-label="Breadcrumb">
        <Link to="/" className="hover:underline">Home</Link> / {product.category.parent && <><Link to={`/category/${product.category.parent.slug}`} className="hover:underline">{product.category.parent.name}</Link> / </>}
        <Link to={`/category/${product.category.slug}`} className="hover:underline">{product.category.name}</Link>
      </nav>

      <div className="grid gap-10 md:grid-cols-2">
        <div>
          <Zoomable src={images[imgIdx]?.url ?? null} alt={images[imgIdx]?.alt || product.name} />
          {images.length > 1 && (
            <ul className="mt-3 flex gap-2 overflow-x-auto">
              {images.map((im, i) => (
                <li key={im.id}>
                  <button onClick={() => setImgIdx(i)} aria-label={`Show image ${i + 1}`} className={cn('h-20 w-16 shrink-0 overflow-hidden border-2', i === imgIdx ? 'border-gold' : 'border-transparent')}><Img src={im.url} alt="" width={120} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            {product.brand && <p className="text-xs uppercase tracking-widest text-charcoal/50">{product.brand.name}</p>}
            {product.isPreOrder && <Badge className="bg-charcoal text-gold">Pre-Order</Badge>}
          </div>
          <h1 className="mt-1 text-4xl font-semibold">{product.name}</h1>
          <p className="mt-1 text-xs text-charcoal/50">SKU: {variant?.sku ?? product.sku}</p>
          {reviews.data && reviews.data.count > 0 && <p className="mt-2 flex items-center gap-1 text-sm"><Star className="h-4 w-4 fill-gold text-gold" /> {reviews.data.average} <span className="text-charcoal/50">({reviews.data.count})</span></p>}

          <div className="mt-4 flex items-center gap-3">
            <PriceTag price={price} regularPrice={variant ? undefined : product.regularPrice} large />
            {product.discountPercent > 0 && <><span className="text-charcoal/50 line-through">{formatBDT(product.regularPrice)}</span><Badge className="bg-gold text-charcoal">Save {product.discountPercent}%</Badge></>}
          </div>
          {product.isPreOrder && (
            <p className="mt-3 border border-gold/50 bg-beige/60 px-3 py-2 text-xs text-charcoal">
              Pre-order item: 50% advance payment via bKash is required at checkout; the remaining 50% is payable as Cash on Delivery.
            </p>
          )}
          {product.shortDescription && <p className="mt-4 text-sm text-charcoal/80">{product.shortDescription}</p>}

          {hasColors && (
            <div className="mt-6">
              <p className="mb-2 text-xs uppercase tracking-widest">Color: <span className="font-semibold">{product.colors.find((c) => c.id === colorId)?.name}</span></p>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((c) => {
                  const anyAvail = product.variants.some((v) => v.color?.id === c.id && v.available);
                  return (
                    <button key={c.id} onClick={() => { setColorId(c.id); setSize(null); setQty(1); }} aria-label={c.name} aria-pressed={c.id === colorId} title={c.name + (anyAvail ? '' : ' (sold out)')}
                      className={cn('h-9 w-9 rounded-full border-2 p-0.5', c.id === colorId ? 'border-gold' : 'border-charcoal/20', !anyAvail && 'opacity-40')}>
                      <span className="block h-full w-full rounded-full border border-charcoal/10" style={{ background: c.hex }} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {hasSizes && (
            <div className="mt-6">
              <p className="mb-2 text-xs uppercase tracking-widest">Size{size && <>: <span className="font-semibold">{size}</span></>}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
                {sizes.map(({ label, variant: v }) => {
                  const ok = !!v?.available;
                  return (
                    <button key={label} role="radio" aria-checked={label === size} disabled={!ok} onClick={() => { setSize(label); setQty(1); }}
                      className={cn('min-w-12 border px-3 py-2 text-sm', label === size ? 'border-charcoal bg-charcoal text-ivory' : 'border-charcoal/30 hover:border-charcoal', !ok && 'cursor-not-allowed border-charcoal/10 text-charcoal/30 line-through hover:border-charcoal/10')}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <p className={cn('mt-4 text-sm', product.isPreOrder ? 'text-gold-dark font-medium' : variant?.stock === 0 || !variant ? 'text-charcoal/60' : variant.stock <= 5 ? 'text-orange-700' : 'text-green-700')} aria-live="polite">{stockText}</p>

          <div className="mt-4 flex items-center gap-4">
            <div className="flex items-center border border-charcoal/30">
              <button className="p-3" aria-label="Decrease quantity" onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="h-4 w-4" /></button>
              <span className="w-10 text-center text-sm" aria-live="polite">{qty}</span>
              <button className="p-3" aria-label="Increase quantity" onClick={() => setQty((q) => Math.min(maxQty, q + 1))}><Plus className="h-4 w-4" /></button>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Button size="lg" className="flex-1" disabled={!variant?.available} onClick={() => addToCart('stay')}>{added ? <><Check className="h-4 w-4" /> Added to cart</> : needsSize ? 'Select a size' : product.isPreOrder ? 'Pre-order now' : 'Add to cart'}</Button>
            <Button size="lg" variant="gold" className="flex-1" disabled={!variant?.available} onClick={() => addToCart('buy')}>Buy now</Button>
          </div>
          {added && <p className="mt-3 text-sm"><Link to="/cart" className="underline">View cart</Link></p>}

          <div className="mt-8 border-t border-charcoal/10 pt-4">
            <div className="flex gap-6 text-sm" role="tablist">
              {(['description', 'specs', 'delivery'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('border-b-2 pb-2 capitalize', tab === t ? 'border-gold' : 'border-transparent text-charcoal/60')}>{t === 'specs' ? 'Specifications' : t === 'delivery' ? 'Delivery' : 'Description'}</button>
              ))}
            </div>
            <div className="mt-4 text-sm leading-relaxed text-charcoal/80" role="tabpanel">
              {tab === 'description' && <p className="whitespace-pre-line">{product.description || product.shortDescription || 'No description yet.'}</p>}
              {tab === 'specs' && (
                <dl className="grid grid-cols-[120px_1fr] gap-y-2">
                  <dt className="text-charcoal/50">SKU</dt><dd>{product.sku}</dd>
                  {product.brand && <><dt className="text-charcoal/50">Brand</dt><dd>{product.brand.name}</dd></>}
                  <dt className="text-charcoal/50">Category</dt><dd>{product.category.name}</dd>
                  {hasSizes && <><dt className="text-charcoal/50">Sizes</dt><dd>{[...new Set(product.variants.map((v) => v.sizeLabel))].join(', ')}</dd></>}
                  {hasColors && <><dt className="text-charcoal/50">Colors</dt><dd>{product.colors.map((c) => c.name).join(', ')}</dd></>}
                  {product.weightGrams && <><dt className="text-charcoal/50">Weight</dt><dd>{product.weightGrams} g</dd></>}
                  {product.tags.length > 0 && <><dt className="text-charcoal/50">Tags</dt><dd>{product.tags.join(', ')}</dd></>}
                </dl>
              )}
              {tab === 'delivery' && (
                <div className="space-y-2">
                  <p className="flex items-center gap-2"><Truck className="h-4 w-4" /> Delivery across Bangladesh from Chittagong.</p>
                  {settings && <p>Inside Chittagong {formatBDT(settings.deliveryChargeDhaka)} · Outside Chittagong {formatBDT(settings.deliveryChargeOutside)}{Number(settings.freeDeliveryThreshold) > 0 && <> · Free on orders over {formatBDT(settings.freeDeliveryThreshold)}</>}</p>}
                  <p>{product.isPreOrder ? 'Pre-order items require 50% advance payment via bKash and remaining 50% Cash on Delivery.' : 'In-stock items can be paid via Cash on Delivery or bKash.'}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {reviews.data && reviews.data.reviews.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-6 text-3xl">Customer reviews</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {reviews.data.reviews.map((r) => (
              <div key={r.id} className="bg-white p-5">
                <p className="flex gap-0.5 text-gold">{Array.from({ length: r.rating }).map((_, i) => <Star key={i} className="h-4 w-4 fill-current" />)}</p>
                {r.title && <p className="mt-2 font-medium">{r.title}</p>}
                <p className="mt-1 text-sm">{r.body}</p>
                <p className="mt-2 text-xs text-charcoal/50">{r.author}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {(related.data?.length ?? 0) > 0 && (
        <section className="mt-16">
          <h2 className="mb-6 text-3xl">You may also like</h2>
          <ProductGrid items={related.data!.slice(0, 4)} />
          {related.data!.length > 4 && <><h3 className="mb-4 mt-12 text-2xl">Similar products</h3><ProductGrid items={related.data!.slice(4, 8)} /></>}
        </section>
      )}

      {viewed.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-4 text-2xl">Recently viewed</h2>
          <ul className="flex gap-4 overflow-x-auto pb-2">
            {viewed.slice(0, 8).map((v) => (
              <li key={v.slug} className="w-32 shrink-0">
                <Link to={`/product/${v.slug}`}><div className="aspect-[3/4] overflow-hidden bg-beige"><Img src={v.image} alt={v.name} width={200} /></div><p className="mt-1 line-clamp-2 text-xs">{v.name}</p></Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
